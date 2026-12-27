import hashlib
import json
import re
import unicodedata
import uuid

from fastapi import HTTPException


LIBRARY_ID = re.compile(r"library_[0-9a-f]{32}$")
PRESET_IDS = ("set_base_1", "set_for_parents")
BASE_SET_IDS = frozenset((PRESET_IDS[0], "set_default"))


def preset_library_id(user_id: str, preset_id: str) -> str:
    return "library_" + uuid.uuid5(uuid.NAMESPACE_URL, f"deeptalk/{user_id}/{preset_id}").hex


def text_history_key(qid: str, text: str) -> str:
    normalized = " ".join(unicodedata.normalize("NFC", text).split())
    return "text:" + json.dumps([f"qid:{qid}", normalized], ensure_ascii=False, separators=(",", ":"))


def question_ids(category: dict) -> list:
    stored = category.get("questionIds") or []
    return [
        (stored[index] if index < len(stored) and stored[index] else f"{category['id']}_{index}")
        for index in range(len(category.get("questions", [])))
    ]


def catalog_content(item: dict) -> dict:
    return {
        "id": item["id"],
        "type": "question_set",
        "name": item["name"],
        "subcategories": [{
            "id": category["id"],
            "name": category["name"],
            "questions": category["questions"],
            "questionIds": question_ids(category),
        } for category in item.get("subcategories", [])],
    }


def legacy_identity(item: dict) -> str:
    encoded = json.dumps(catalog_content(item), sort_keys=True, ensure_ascii=False).encode()
    return hashlib.sha256(encoded).hexdigest()


def is_base_preset(item: dict, base: dict) -> bool:
    if item.get("id") not in BASE_SET_IDS or not item.get("subcategories"):
        return False
    # The original name and stable question IDs must match, not just the number of questions.
    return catalog_content({**item, "id": base["id"]}) == catalog_content(base)


def visible_identity(item: dict) -> tuple:
    return (item["name"].strip(), tuple(
        (category["name"].strip(), tuple(question.strip() for question in category["questions"]))
        for category in item["subcategories"]
    ))


def unique_library_rows(rows: list) -> list:
    by_content = {}
    for row in rows:
        identity = visible_identity(row["question_set"])
        if identity not in by_content:
            by_content[identity] = {**row, "group_ids": list(dict.fromkeys(row["group_ids"]))}
            continue
        first = by_content[identity]
        first["group_ids"] = list(dict.fromkeys(first["group_ids"] + row["group_ids"]))
        # Keep original keys for explicit edits and deletion, without rewriting stored sets.
        first.setdefault("copies", []).append(row)
    return list(by_content.values())


def legacy_sets(categories: list) -> list:
    sets = [item for item in categories if isinstance(item.get("subcategories"), list)]
    flat = [item for item in categories if "questions" in item and "subcategories" not in item]
    return ([{"id": "set_default", "name": "Базовый набор № 1", "enabled": True,
              "subcategories": flat}] if flat else []) + sets


def stabilize_history(history: dict, categories: list) -> dict:
    aliases = {}
    for item in legacy_sets(categories):
        for category in item["subcategories"]:
            for index, (text, qid) in enumerate(zip(category.get("questions", []), question_ids(category))):
                aliases.setdefault(f"{category['id']}_{index}", []).extend((f"qid:{qid}", text_history_key(qid, text)))
    return {
        status: list(dict.fromkeys(
            item for key in history.get(status, []) for item in aliases.get(key, [key])
        ))
        for status in ("used", "skipped")
    }


def pool_questions(categories: list, history: dict, priorities: dict) -> list:
    used = set(history.get("used", []))
    skipped = set(history.get("skipped", []))
    used_texts = set()
    skipped_texts = set()
    for keys, texts in ((used, used_texts), (skipped, skipped_texts)):
        for key in tuple(keys):
            if key.startswith("text:"):
                try:
                    identifier, text = json.loads(key[5:])
                    keys.add(identifier)
                    texts.add(text)
                except (TypeError, ValueError):
                    continue
    buckets = {}
    for item in legacy_sets(categories):
        if item.get("enabled") is False:
            continue
        for category in item["subcategories"]:
            if category.get("enabled") is False:
                continue
            disabled = category.get("disabledQuestions") or []
            for index, (text, qid) in enumerate(zip(category.get("questions", []), question_ids(category))):
                key = " ".join(unicodedata.normalize("NFC", text).split())
                bucket = buckets.setdefault(key, {"question": None, "used": key in used_texts, "priority": (0, int(key in skipped_texts))})
                ids = {f"qid:{qid}", f"{category['id']}_{index}"}
                bucket["used"] |= bool(ids & used)
                saved = priorities.get(qid, {})
                counts = (saved.get("completed_count", 0), max(int(bool(ids & skipped)), saved.get("skipped_count", 0)))
                bucket["priority"] = tuple(max(a, b) for a, b in zip(bucket["priority"], counts))
                if index not in disabled and bucket["question"] is None:
                    bucket["question"] = {"id": qid, "text": text, "category": category["name"]}
    return [entry for entry in buckets.values() if entry["question"] and not entry["used"]]


def selection_settings(item: dict) -> dict:
    return {
        "enabled": item.get("enabled", True),
        "subcategories": [{
            "id": category["id"],
            "enabled": category.get("enabled", True),
            "disabledIds": [
                qid for index, qid in enumerate(question_ids(category))
                if index in (category.get("disabledQuestions") or [])
            ],
        } for category in item.get("subcategories", [])],
    }


def apply_selection(item: dict, settings: dict) -> dict:
    prior = {category["id"]: category for category in settings.get("subcategories", [])}
    return {
        **item,
        "enabled": settings.get("enabled", True),
        "subcategories": [{
            **category,
            "enabled": prior.get(category["id"], {}).get("enabled", True),
            "disabledQuestions": [
                index for index, qid in enumerate(question_ids(category))
                if qid in prior.get(category["id"], {}).get("disabledIds", [])
            ],
        } for category in item["subcategories"]],
    }


def validate_catalog_content(item: dict, expected_id: str) -> dict:
    def invalid(detail):
        raise HTTPException(status_code=422, detail=detail)

    def label(value, limit):
        return value.strip() if isinstance(value, str) and 0 < len(value.strip()) <= limit else None

    if item.get("id") != expected_id or not label(item.get("name"), 120):
        invalid("Проверьте название набора.")
    categories = item.get("subcategories")
    if not isinstance(categories, list) or not 1 <= len(categories) <= 100:
        invalid("В наборе должно быть от 1 до 100 категорий.")

    clean = []
    all_category_ids = set()
    all_question_ids = set()
    for category in categories:
        if not isinstance(category, dict):
            invalid("Проверьте структуру категорий.")
        category_id = label(category.get("id"), 120)
        name = label(category.get("name"), 120)
        questions = category.get("questions")
        ids = category.get("questionIds")
        if not category_id or category_id in all_category_ids or not name or not isinstance(questions, list) or not questions:
            invalid("У каждой категории должны быть название и хотя бы один вопрос.")
        if ids is not None and (not isinstance(ids, list) or len(ids) != len(questions)):
            invalid("Не удалось сопоставить вопросы с их идентификаторами.")
        ids = ids or [f"{category_id}_{i}" for i in range(len(questions))]
        texts = []
        stable = []
        for text, key in zip(questions, ids):
            text, key = label(text, 2000), label(key, 160)
            if not text or not key or key in all_question_ids:
                invalid("Проверьте тексты и идентификаторы вопросов.")
            all_question_ids.add(key)
            texts.append(text)
            stable.append(key)
        if len(all_question_ids) > 1000:
            invalid("В одном наборе может быть не более 1000 вопросов.")
        all_category_ids.add(category_id)
        clean.append({"id": category_id, "name": name, "questions": texts, "questionIds": stable})
    return {"id": expected_id, "type": "question_set", "name": item["name"].strip(), "subcategories": clean}
