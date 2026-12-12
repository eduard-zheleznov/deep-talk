import json
import os
from pathlib import Path
import sys
import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "deeptalk_test")

from server import (
    GlobalQuestionSetUpdate,
    include_global_question_sets,
    normalize_global_parent_set,
    update_global_parent_question_set,
)


def test_parent_question_set_is_global_and_disabled_by_default():
    catalog = json.loads(
        (Path(__file__).resolve().parents[1] / "parent_question_set.json").read_text(encoding="utf-8")
    )

    assert catalog["id"] == "set_for_parents"
    assert catalog["name"] == "Для родителей"
    assert catalog["enabled"] is False
    assert len(catalog["subcategories"]) == 10
    assert [len(category["questions"]) for category in catalog["subcategories"]] == [10] * 10


def test_global_set_is_added_without_changing_base_set_and_preserves_selection():
    base = {"id": "set_default", "type": "question_set", "name": "Базовый набор № 1", "enabled": True}

    result = include_global_question_sets([base])

    assert result[0] == base
    parent_set = result[1]
    assert parent_set["id"] == "set_for_parents"
    assert parent_set["enabled"] is False
    assert len(parent_set["subcategories"]) == 10

    selected = include_global_question_sets([
        base,
        {"id": "set_for_parents", "enabled": True, "subcategories": [
            {"id": parent_set["subcategories"][0]["id"], "enabled": False, "disabledQuestions": [2]}
        ]},
    ])
    saved_parent = selected[1]
    assert saved_parent["enabled"] is True
    assert saved_parent["subcategories"][0]["enabled"] is False
    assert saved_parent["subcategories"][0]["disabledQuestions"] == [2]


def test_global_catalog_content_is_used_while_conversation_selection_is_preserved():
    catalog = json.loads(
        (Path(__file__).resolve().parents[1] / "parent_question_set.json").read_text(encoding="utf-8")
    )
    updated_catalog = {**catalog, "subcategories": [{
        **catalog["subcategories"][0],
        "questions": ["Новый вопрос", *catalog["subcategories"][0]["questions"]],
        "questionIds": ["new-id", *catalog["subcategories"][0]["questionIds"]],
    }]}
    prior = [{
        "id": "set_for_parents",
        "enabled": True,
        "subcategories": [{
            "id": catalog["subcategories"][0]["id"],
            "enabled": False,
            "questionIds": catalog["subcategories"][0]["questionIds"],
            "disabledQuestions": [2],
        }],
    }]

    result = include_global_question_sets(prior, updated_catalog)[0]

    assert result["enabled"] is True
    assert result["subcategories"][0]["questions"][0] == "Новый вопрос"
    assert result["subcategories"][0]["enabled"] is False
    assert result["subcategories"][0]["disabledQuestions"] == [3]


def test_global_catalog_rejects_removing_its_last_category_or_question():
    catalog = json.loads(
        (Path(__file__).resolve().parents[1] / "parent_question_set.json").read_text(encoding="utf-8")
    )
    from fastapi import HTTPException
    with pytest.raises(HTTPException) as error:
        normalize_global_parent_set({**catalog, "subcategories": []})
    assert "категория" in error.value.detail

    one_category = {**catalog, "subcategories": [{**catalog["subcategories"][0], "questions": [], "questionIds": []}]}
    with pytest.raises(HTTPException) as error:
        normalize_global_parent_set(one_category)
    assert "вопрос" in error.value.detail


def test_global_catalog_payload_keeps_only_shared_content():
    catalog = json.loads(
        (Path(__file__).resolve().parents[1] / "parent_question_set.json").read_text(encoding="utf-8")
    )
    catalog["enabled"] = True
    catalog["subcategories"][0]["enabled"] = False
    catalog["subcategories"][0]["disabledQuestions"] = [1]

    saved = normalize_global_parent_set(catalog)

    assert saved["enabled"] is False
    assert saved["subcategories"][0]["enabled"] is True
    assert saved["subcategories"][0]["disabledQuestions"] == []


def test_only_main_admin_can_update_global_catalog(monkeypatch):
    class Collection:
        def __init__(self):
            self.saved = None

        async def update_one(self, query, update, upsert):
            self.saved = (query, update, upsert)

    import asyncio
    from types import SimpleNamespace
    from fastapi import HTTPException
    import server

    catalog = json.loads(
        (Path(__file__).resolve().parents[1] / "parent_question_set.json").read_text(encoding="utf-8")
    )
    collection = Collection()
    monkeypatch.setattr(server, "global_question_sets_collection", collection)
    payload = GlobalQuestionSetUpdate(question_set=catalog)

    with pytest.raises(HTTPException) as error:
        asyncio.run(update_global_parent_question_set(payload, SimpleNamespace(email="someone@example.com")))
    assert error.value.status_code == 403

    response = asyncio.run(update_global_parent_question_set(payload, SimpleNamespace(email="INFO@BIZ-VIP.RU")))
    assert response["question_set"]["id"] == "set_for_parents"
    assert collection.saved[0] == {"id": "set_for_parents"}
    assert collection.saved[2] is True
