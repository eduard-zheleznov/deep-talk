import sys
import uuid
from pathlib import Path

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from question_library import (  # noqa: E402
    apply_selection, legacy_identity, pool_questions, preset_library_id, selection_settings,
    stabilize_history, text_history_key, validate_catalog_content,
)


def entry(set_id="set", qid="question", text="A question?"):
    return {
        "id": set_id,
        "name": "Set",
        "subcategories": [{"id": f"category_{set_id}", "name": "Topic", "questions": [text], "questionIds": [qid]}],
    }


def test_preset_addresses_are_deterministic_and_account_scoped():
    first = preset_library_id("account-one", "set_for_parents")
    assert first == preset_library_id("account-one", "set_for_parents")
    assert first != preset_library_id("account-two", "set_for_parents")
    assert uuid.UUID(first[8:]).version == 5


def test_selection_tracks_disabled_question_after_reordering():
    old = entry()
    old["subcategories"][0]["disabledQuestions"] = [0]
    changed = entry(text="Edited differently?")
    changed["subcategories"][0]["questions"].insert(0, "New question?")
    changed["subcategories"][0]["questionIds"].insert(0, "new")

    assert legacy_identity(old) == legacy_identity(entry())
    assert legacy_identity(old) != legacy_identity(changed)
    assert apply_selection(changed, selection_settings(old))["subcategories"][0]["disabledQuestions"] == [1]


def test_pool_deduplicates_and_preserves_legacy_marks_at_edit_time():
    original = entry()
    duplicate = entry("copy", "copy-question", "A  question?")
    assert len(pool_questions([original, duplicate], {}, {})) == 1

    history = stabilize_history({"used": ["category_set_0"]}, [original])
    assert history["used"] == ["qid:question", text_history_key("question", "A question?")]
    assert not pool_questions([duplicate, entry(text="Edited differently?")], history, {})
    assert not pool_questions([duplicate], history, {})


def test_missing_questions_and_mismatched_identifiers_are_rejected():
    bad = entry()
    bad["subcategories"][0]["questionIds"].append("extra")
    with pytest.raises(HTTPException) as exc:
        validate_catalog_content(bad, "set")
    assert exc.value.status_code == 422
