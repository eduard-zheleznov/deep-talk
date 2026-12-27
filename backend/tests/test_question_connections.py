import asyncio
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("MONGO_URL", "mongodb://127.0.0.1:27017")
os.environ.setdefault("DB_NAME", "deeptalk_test")
import server


def base_set():
    return {"id": "set_base_1", "name": "Базовый набор № 1", "enabled": True, "subcategories": [
        {"id": "a", "name": "Тема", "questions": ["Первый?", "Второй?"], "questionIds": ["a1", "a2"]},
    ]}


def test_legacy_preset_keeps_selection_and_history_on_disconnect_and_reconnect():
    base = base_set()
    presets = {base["id"]: base}
    source = server.make_library_preset("me", base)
    key = source["_id"]
    old = {**base, "id": "set_default", "subcategories": [{**base["subcategories"][0], "disabledQuestions": [1]}]}
    group = {"creator_id": "me", "question_categories": [old], "question_history": {"used": ["a_0"]}}
    updates = server.connection_updates(group, source, [source], presets, "me", False)
    setting = updates[f"question_library_settings.{key}"]
    assert setting["enabled"] is False
    assert setting["subcategories"][0]["disabledIds"] == ["a2"]
    group["question_library_settings"] = {key: setting}
    assert not server.library_selection(group, source, presets, "me")["enabled"]
    assert server.connection_updates(group, source, [source], presets, "me", True) == {
        f"question_library_settings.{key}.enabled": True,
    }
    setting["enabled"] = True
    assert server.apply_selection(source["content"], setting)["subcategories"][0]["disabledQuestions"] == [1]
    assert group["question_history"] == {"used": ["a_0"]}


def test_disabling_only_changes_the_selected_set():
    source = {"_id": "own", "content": base_set()}
    group = {"creator_id": "admin", "question_library_settings": {"own": {"enabled": True}, "other": {"enabled": True}}}
    assert server.connection_updates(group, source, [source], {}, "me", False) == {
        "question_library_settings.own.enabled": False,
    }


def test_participant_cannot_detach_and_conflicting_requests_are_rejected(monkeypatch):
    async def owned(key, user_id):
        return {"_id": key, "content": base_set()}

    async def group(group_id, user):
        return {"id": group_id, "member_roles": {user.id: "participant"}}

    monkeypatch.setattr(server, "get_owned_library_set", owned)
    monkeypatch.setattr(server, "get_group_for_member", group)
    user = SimpleNamespace(id="me")
    for attached, code in [([], 403), (["g"], 422)]:
        payload = server.QuestionLibraryConversations(group_ids=attached, disconnect_group_ids=["g"])
        with pytest.raises(HTTPException) as error:
            asyncio.run(server.attach_library_question_set("own", payload, user))
        assert error.value.status_code == code
