import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "deeptalk_test")

import server
from fastapi import HTTPException


def test_default_people_template_matches_the_intended_reflection_sections():
    assert [item["label"] for item in server.DEFAULT_PERSON_TEMPLATE] == [
        "Состояние",
        "Здоровье",
        "Отношения",
        "Деньги и свобода",
        "Яркость",
        "Саморазвитие",
        "Другое",
        "Итоговое резюме",
    ]


def test_person_response_never_exposes_database_or_owner_identifiers():
    result = server.public_person({
        "_id": "private-db-id",
        "id": "public-person-id",
        "owner_id": "private-user-id",
        "name": "Аня",
        "entries": [{"id": "entry-1", "created_at": "2026-01-02T10:00:00+00:00"}],
    })

    assert "_id" not in result
    assert "owner_id" not in result
    assert result["entries_count"] == 1
    assert result["last_entry_at"] == "2026-01-02T10:00:00+00:00"


def test_old_template_keeps_custom_sections_and_places_other_before_summary():
    old = [item for item in server.DEFAULT_PERSON_TEMPLATE if item["id"] != "other"]
    old.append({"id": "custom", "label": "Поездки"})
    result = server.public_person({"template_sections": old, "entries": []})
    assert [item["id"] for item in result["template_sections"]][-3:] == ["custom", "other", "summary"]
    assert len(old) == 8
    assert server.card_template(result["template_sections"]) == result["template_sections"]


def test_shared_categories_are_projected_without_rewriting_personal_order():
    shared = [{"id": "music", "label": "Музыка"}]
    personal = [{"id": "pets", "label": "Питомцы"}, *server.DEFAULT_PERSON_TEMPLATE]
    first = server.public_person({"template_sections": personal, "categories_ordered": True}, shared)
    second = server.public_person({}, shared)
    assert first["template_sections"][0]["id"] == "pets"
    assert not any(s["id"] == "pets" for s in second["template_sections"])
    assert [s["id"] for s in second["template_sections"]][-3:] == ["music", "other", "summary"]
    assert server.public_person({})["shared_category_ids"] == []
    assert server.card_template(first["template_sections"], shared, True) == first["template_sections"]


def test_point_creation_and_section_edit_dates_survive_a_round_trip():
    data = server.PersonEntryUpdate.model_validate({"sections": [{
        "id": "brightness", "label": "Яркость", "updated_at": "2026-12-27T10:00:00Z",
        "points": [{"id": "p1", "text": "  Прогулка  ", "created_at": "2026-12-26T10:00:00Z"}],
    }]})
    sections = server.normalize_entry_sections(data.sections)
    result = server.public_person({"entries": [{"id": "card", "created_at": "2026-12-26T09:00:00+00:00", "sections": sections}]})
    assert result["points_count"] == 1
    assert result["last_note_at"] == "2026-12-27T10:00:00+00:00"
    assert sections[0]["points"][0]["created_at"] == "2026-12-26T10:00:00+00:00"
    assert sections[0]["points"][0]["text"] == "Прогулка"


def test_stale_card_update_cannot_overwrite_a_newer_revision(monkeypatch):
    import asyncio

    class Collection:
        async def find_one(self, query):
            return {"entries": [{"id": "card", "updated_at": "new"}]}

        async def update_one(self, query, update, array_filters):
            assert query == {"id": "person", "owner_id": "user", "entries": {"$elemMatch": {"id": "card", "updated_at": None}}}
            return SimpleNamespace(modified_count=0)

    monkeypatch.setattr(server, "people_collection", Collection())
    with pytest.raises(HTTPException) as error:
        asyncio.run(server.update_person_entry("person", "card", server.PersonEntryUpdate(expected_updated_at=None), SimpleNamespace(id="user")))
    assert error.value.status_code == 409


def test_contact_date_uses_last_nonempty_point_not_last_edit_or_deletion():
    person = {"entries": [
        {"created_at": "2026-01-01T00:00:00+00:00", "sections": [
            {"updated_at": "2026-12-27T12:00:00+00:00", "points": [{"text": "Старый тезис"}]},
        ]},
        {"created_at": "2026-01-02T00:00:00+00:00", "sections": [
            {"points": [{"text": "Планы", "created_at": "2026-12-10T00:00:00+00:00"},
                        {"text": " ", "created_at": "2026-12-27T11:00:00+00:00"}]},
        ]},
    ]}
    result = server.public_person(person)
    assert result["last_point_at"] == "2026-12-10T00:00:00+00:00"
    assert result["points_count"] == 2
    assert server.public_person({"entries": []})["last_point_at"] is None


def test_contact_settings_are_optional_and_bounded():
    from models import PersonSettingsUpdate
    from pydantic import ValidationError

    assert PersonSettingsUpdate(contact_interval=None, avatar=None).model_dump(exclude_unset=True) == {
        "avatar": None, "contact_interval": None,
    }
    assert PersonSettingsUpdate(name="Мама").model_dump(exclude_unset=True) == {"name": "Мама"}
    for unit, amount in [("days", 1), ("weeks", 2), ("months", 6), ("years", 1)]:
        interval = {"unit": unit, "amount": amount}
        assert PersonSettingsUpdate(contact_interval=interval).model_dump(mode="json", exclude_unset=True)["contact_interval"] == interval
    for invalid in [{"amount": 0, "unit": "days"}, {"amount": 1, "unit": "hours"},
                    {"amount": 1000, "unit": "years"}, {"amount": 1.5, "unit": "months"}]:
        with pytest.raises(ValidationError):
            PersonSettingsUpdate(contact_interval=invalid)
    for invalid in ["https://example.org/image", "data:image/svg+xml;base64,abc", "data:image/jpeg;base64,abcd",
                    "data:image/jpeg;base64," + "A" * 65536]:
        with pytest.raises(ValidationError):
            PersonSettingsUpdate(avatar=invalid)


def test_profile_avatar_is_optional_and_uses_the_same_validation():
    from models import UserUpdate
    from pydantic import ValidationError

    assert UserUpdate(name="Имя").model_dump(exclude_unset=True) == {"name": "Имя"}
    assert UserUpdate(avatar_url=None).model_dump(exclude_unset=True) == {"avatar_url": None}
    for invalid in ["https://example.org/1.jpg", "data:image/svg+xml;base64,abc", "data:image/jpeg;base64,abcd"]:
        with pytest.raises(ValidationError):
            UserUpdate(avatar_url=invalid)


def test_contact_schedule_serializes_calendar_days_and_checks_end_conditions():
    from models import PersonSettingsUpdate
    from pydantic import ValidationError

    schedule = {"start": "2026-12-29", "weekdays": [0, 2, 4], "until": "2027-01-01"}
    interval = {"unit": "weeks", "amount": 1, "schedule": schedule}
    data = PersonSettingsUpdate(contact_interval=interval)
    assert data.model_dump(mode="json", exclude_unset=True)["contact_interval"] == interval
    for change in [{"weekdays": []}, {"weekdays": [0, 0]}, {"weekdays": [7]},
                   {"until": "2026-12-24"}, {"count": 3}, {"month_mode": "date"}]:
        with pytest.raises(ValidationError):
            PersonSettingsUpdate(contact_interval={**interval, "schedule": {**schedule, **change}})
    monthly = {"unit": "months", "amount": 1, "schedule": {
        "start": "2026-12-29", "month_mode": "dates", "month_days": [1, 15], "count": 12,
    }}
    assert PersonSettingsUpdate(contact_interval=monthly).model_dump(mode="json", exclude_unset=True)["contact_interval"] == monthly


def test_topics_are_trimmed_deduplicated_and_blank_items_removed():
    assert server.normalize_topics(["  Планы  ", "", "Планы", "Здоровье"]) == ["Планы", "Здоровье"]


def test_template_requires_a_non_empty_label_and_unique_ids():
    from models import PersonTemplateSection

    sections = server.normalize_template([
        PersonTemplateSection(id="one", label="  Отношения  "),
        PersonTemplateSection(id="one", label="Повтор"),
        PersonTemplateSection(id="two", label="  Здоровье "),
    ])
    assert sections == [{"id": "one", "label": "Отношения"}, {"id": "two", "label": "Здоровье"}]

    with pytest.raises(HTTPException) as error:
        server.normalize_template([{"id": "blank", "label": "  "}])
    assert error.value.status_code == 422


def test_entry_sections_keep_individual_trimmed_points():
    from models import PersonEntryUpdate

    data = PersonEntryUpdate.model_validate({
        "sections": [{
            "id": "state",
            "label": "Состояние",
            "points": [{"id": "p1", "text": "  Хорошее настроение  "}, {"id": "p2", "text": ""}],
        }]
    })
    assert server.normalize_entry_sections(data.sections) == [{
        "id": "state",
        "label": "Состояние",
        "points": [{"id": "p1", "text": "Хорошее настроение"}, {"id": "p2", "text": ""}],
    }]


def test_person_lookup_is_scoped_to_the_owner(monkeypatch):
    class Collection:
        query = None

        async def find_one(self, query):
            self.query = query
            return None

    collection = Collection()
    monkeypatch.setattr(server, "people_collection", collection)

    with pytest.raises(HTTPException) as error:
        import asyncio
        asyncio.run(server.owned_person_or_404("person-2", "user-7"))

    assert error.value.status_code == 404
    assert collection.query == {"id": "person-2", "owner_id": "user-7"}


def test_offline_entry_retry_is_idempotent(monkeypatch):
    import asyncio
    from copy import deepcopy
    from datetime import datetime, timezone

    class Collection:
        def __init__(self):
            self.person = {
                "id": "person-1",
                "owner_id": "user-1",
                "template_sections": deepcopy(server.DEFAULT_PERSON_TEMPLATE),
                "entries": [],
            }

        async def find_one(self, query):
            if query == {"id": "person-1", "owner_id": "user-1"}:
                return deepcopy(self.person)
            return None

        async def update_one(self, query, update):
            entry = update["$push"]["entries"]
            if any(item["id"] == entry["id"] for item in self.person["entries"]):
                return SimpleNamespace(modified_count=0)
            self.person["entries"].append(deepcopy(entry))
            return SimpleNamespace(modified_count=1)

    collection = Collection()
    monkeypatch.setattr(server, "people_collection", collection)
    user = SimpleNamespace(id="user-1")
    payload = server.PersonEntryCreate(
        id="offline-entry-1",
        created_at=datetime(2026, 12, 11, 10, 0, tzinfo=timezone.utc),
    )

    first = asyncio.run(server.create_person_entry("person-1", payload, user))
    second = asyncio.run(server.create_person_entry("person-1", payload, user))

    assert first == second
    assert len(collection.person["entries"]) == 1
    assert first["created_at"] == "2026-12-11T10:00:00+00:00"
