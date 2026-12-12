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
