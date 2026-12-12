from fastapi import FastAPI, APIRouter, Depends, HTTPException, status, UploadFile, File, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pymongo.errors import AutoReconnect, NetworkTimeout, ServerSelectionTimeoutError
import os
import logging
from pathlib import Path
from typing import List, Optional
import uuid
from datetime import datetime, timezone, timedelta
import secrets
import string
import hashlib
import random
import json
from copy import deepcopy
from contextlib import asynccontextmanager

from models import (
    UserCreate, UserLogin, UserResponse, UserUpdate, UserInDB,
    GroupCreate, GroupResponse, GroupInDB, GroupRole, GroupRoleUpdate, GroupArchiveUpdate,
    GroupQuestionConfig, GroupQuestionCategoriesUpdate, GroupQuestionHistoryUpdate,
    GlobalQuestionSetUpdate, PersonCreate, PersonSettingsUpdate, PersonEntryCreate, PersonEntryUpdate,
    QuestionResponse, QuestionInDB, QuestionStatus,
    UserQuestionProgress, NextQuestionResponse,
    Token
)
from auth import (
    get_password_hash, verify_password, create_access_token, decode_access_token
)
from question_priority import aggregate_question_priority, priority_key

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')
with open(ROOT_DIR / "parent_question_set.json", encoding="utf-8") as parent_set_file:
    PARENT_QUESTION_SET = json.load(parent_set_file)

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
mongo_timeout_ms = int(os.getenv("MONGO_SERVER_SELECTION_TIMEOUT_MS", "3000"))
client = AsyncIOMotorClient(mongo_url, serverSelectionTimeoutMS=mongo_timeout_ms)
db = client[os.environ['DB_NAME']]

# Collections
users_collection = db.users
groups_collection = db.groups
questions_collection = db.questions
user_questions_collection = db.user_questions
invites_collection = db.group_invites
global_question_sets_collection = db.global_question_sets
people_collection = db.people

DEFAULT_PERSON_TEMPLATE = [
    {"id": "state", "label": "Состояние"},
    {"id": "health", "label": "Здоровье"},
    {"id": "relationships", "label": "Отношения"},
    {"id": "money-freedom", "label": "Деньги и свобода"},
    {"id": "brightness", "label": "Яркость"},
    {"id": "self-development", "label": "Саморазвитие"},
    {"id": "summary", "label": "Итоговое резюме"},
]

MAIN_ADMIN_EMAILS = {"info@biz-vip.ru"}

APP_BASE_PATH = os.getenv("APP_BASE_PATH", "/DeepTalk").strip() or "/DeepTalk"
if not APP_BASE_PATH.startswith("/"):
    APP_BASE_PATH = f"/{APP_BASE_PATH}"
APP_BASE_PATH = APP_BASE_PATH.rstrip("/")
PUBLIC_APP_URL = os.getenv("PUBLIC_APP_URL", "").rstrip("/")

@asynccontextmanager
async def app_lifespan(_app):
    try:
        await people_collection.create_index(
            [("owner_id", 1), ("updated_at", -1)],
            name="people_owner_updated",
        )
    except Exception:
        logging.exception("Could not create the private people index")
    yield

# Create the main app
app = FastAPI(lifespan=app_lifespan)


@app.exception_handler(ServerSelectionTimeoutError)
@app.exception_handler(NetworkTimeout)
@app.exception_handler(AutoReconnect)
async def database_unavailable_handler(request: Request, exc: Exception):
    logging.exception("MongoDB is unavailable while handling %s", request.url.path)
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"detail": "Сервис временно недоступен. Попробуйте ещё раз через несколько секунд."},
    )

# Security
security = HTTPBearer()

# CORS
cors_origins = os.getenv("CORS_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Helper function to get current user
async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)) -> UserInDB:
    token = credentials.credentials
    user_id = decode_access_token(token)
    
    if user_id is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication credentials"
        )
    
    user = await users_collection.find_one({"id": user_id})
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found"
        )
    
    return UserInDB(**user)

# Helper function to generate invite code
def generate_invite_code(length: int = 8) -> str:
    """Generate a random invite code"""
    characters = string.ascii_uppercase + string.digits
    return ''.join(secrets.choice(characters) for _ in range(length))

def normalize_member_roles(group: dict) -> dict:
    """Backfill and validate member roles for old and new group documents."""
    member_ids = list(dict.fromkeys(group.get("member_ids", [])))
    raw_roles = group.get("member_roles") or {}
    valid_roles = {GroupRole.HOST.value, GroupRole.PARTICIPANT.value}
    normalized = {}

    for member_id in member_ids:
        raw_role = raw_roles.get(member_id)
        if raw_role in valid_roles:
            normalized[member_id] = raw_role
        elif member_id == group.get("creator_id"):
            normalized[member_id] = GroupRole.HOST.value
        else:
            normalized[member_id] = GroupRole.PARTICIPANT.value

    creator_id = group.get("creator_id")
    if creator_id in normalized and GroupRole.HOST.value not in normalized.values():
        normalized[creator_id] = GroupRole.HOST.value

    return normalized


def normalize_member_role_permissions(group: dict, normalized_roles: dict) -> dict:
    """Keep role delegation explicit while preserving access for legacy hosts."""
    raw_permissions = group.get("member_role_permissions") or {}
    raw_roles = group.get("member_roles") or {}
    creator_id = group.get("creator_id")
    normalized = {}

    for member_id, role in normalized_roles.items():
        if role != GroupRole.HOST.value:
            continue
        if member_id == creator_id:
            normalized[member_id] = True
        elif member_id in raw_permissions:
            normalized[member_id] = bool(raw_permissions[member_id])
        else:
            # Before this permission existed every host could manage roles.
            normalized[member_id] = raw_roles.get(member_id) == GroupRole.HOST.value

    return normalized


def can_manage_member_roles(group: dict, member_id: str) -> bool:
    return (
        group.get("member_roles", {}).get(member_id) == GroupRole.HOST.value
        and bool(group.get("member_role_permissions", {}).get(member_id))
    )

async def ensure_group_roles(group: dict) -> dict:
    """Persist normalized roles when a group was created before roles existed."""
    normalized_roles = normalize_member_roles(group)
    normalized_permissions = normalize_member_role_permissions(group, normalized_roles)
    updates = {}
    if group.get("member_roles") != normalized_roles:
        updates["member_roles"] = normalized_roles
    if group.get("member_role_permissions") != normalized_permissions:
        updates["member_role_permissions"] = normalized_permissions
    if updates:
        await groups_collection.update_one(
            {"id": group["id"]},
            {"$set": updates}
        )
    group["member_roles"] = normalized_roles
    group["member_role_permissions"] = normalized_permissions
    return group

async def build_group_response(group: dict, current_user: UserInDB) -> GroupResponse:
    group = await ensure_group_roles(group)
    member_ids = group.get("member_ids", [])
    members_cursor = users_collection.find({"id": {"$in": member_ids}})
    members = await members_cursor.to_list(100)

    return GroupResponse(
        **group,
        current_user_role=group["member_roles"].get(current_user.id),
        current_user_can_manage_roles=can_manage_member_roles(group, current_user.id),
        members=[UserResponse(**member) for member in members],
        is_archived=current_user.id in group.get("archived_by", []),
        can_delete=group.get("creator_id") == current_user.id,
    )

def build_invite_url(invite_code: str) -> str:
    invite_path = f"{APP_BASE_PATH}/join/{invite_code}"
    if PUBLIC_APP_URL:
        return f"{PUBLIC_APP_URL}/join/{invite_code}"
    return invite_path

def build_default_question_categories(questions: List[dict]) -> List[dict]:
    grouped_questions = {}
    category_order = []

    for question in questions:
        category_name = question["category"]
        if category_name not in grouped_questions:
            grouped_questions[category_name] = []
            category_order.append(category_name)
        grouped_questions[category_name].append(question)

    categories = []
    for category_name in category_order:
        category_id = "category_" + hashlib.sha1(category_name.encode("utf-8")).hexdigest()[:10]
        category_questions = grouped_questions[category_name]
        categories.append({
            "id": category_id,
            "name": category_name,
            "enabled": True,
            "questions": [question["text"] for question in category_questions],
            "questionIds": [question["id"] for question in category_questions],
            "disabledQuestions": [],
        })

    return [{
        "id": "set_base_1",
        "type": "question_set",
        "name": "Базовый набор № 1",
        "enabled": True,
        "subcategories": categories,
    }]


def normalize_global_parent_set(question_set: dict) -> dict:
    if question_set.get("id") != PARENT_QUESTION_SET["id"]:
        raise HTTPException(status_code=400, detail="Можно редактировать только общий набор для родителей")

    name = str(question_set.get("name", "")).strip()
    subcategories = question_set.get("subcategories")
    if not name or len(name) > 120:
        raise HTTPException(status_code=400, detail="Название набора должно содержать от 1 до 120 символов")
    if not isinstance(subcategories, list) or not 1 <= len(subcategories) <= 100:
        raise HTTPException(status_code=400, detail="В общем наборе должна остаться хотя бы одна категория")

    normalized_categories = []
    seen_category_ids = set()
    total_questions = 0
    for category in subcategories:
        if not isinstance(category, dict):
            raise HTTPException(status_code=400, detail="Проверьте структуру категорий")
        category_id = str(category.get("id", "")).strip()
        category_name = str(category.get("name", "")).strip()
        questions = category.get("questions")
        question_ids = category.get("questionIds")
        if not category_id or category_id in seen_category_ids or len(category_name) > 120 or not category_name:
            raise HTTPException(status_code=400, detail="Проверьте названия и идентификаторы категорий")
        if not isinstance(questions, list) or not questions:
            raise HTTPException(status_code=400, detail="В каждой категории должен остаться хотя бы один вопрос")
        if not isinstance(question_ids, list) or len(question_ids) != len(questions):
            raise HTTPException(status_code=400, detail="Не удалось сохранить идентификаторы вопросов")

        normalized_questions = []
        normalized_ids = []
        seen_question_ids = set()
        for question, question_id in zip(questions, question_ids):
            if not isinstance(question, str) or not isinstance(question_id, str):
                raise HTTPException(status_code=400, detail="Текст вопроса и его идентификатор должны быть строками")
            question_text = question.strip()
            stable_id = str(question_id).strip()
            if not question_text or len(question_text) > 2000 or not stable_id or stable_id in seen_question_ids:
                raise HTTPException(status_code=400, detail="Проверьте текст и идентификаторы вопросов")
            normalized_questions.append(question_text)
            normalized_ids.append(stable_id)
            seen_question_ids.add(stable_id)

        total_questions += len(normalized_questions)
        if total_questions > 1000:
            raise HTTPException(status_code=400, detail="В общем наборе не может быть больше 1000 вопросов")
        seen_category_ids.add(category_id)
        normalized_categories.append({
            "id": category_id,
            "name": category_name,
            "enabled": True,
            "questions": normalized_questions,
            "questionIds": normalized_ids,
            "disabledQuestions": [],
        })

    return {
        "id": PARENT_QUESTION_SET["id"],
        "type": "question_set",
        "name": name,
        "enabled": False,
        "subcategories": normalized_categories,
    }


async def get_global_parent_question_set() -> dict:
    saved = await global_question_sets_collection.find_one({"id": PARENT_QUESTION_SET["id"]})
    if not saved:
        return deepcopy(PARENT_QUESTION_SET)
    saved.pop("_id", None)
    return saved


def include_global_question_sets(categories: List[dict], global_set: Optional[dict] = None) -> List[dict]:
    """Expose shared sets to every conversation without enabling them by default."""
    global_set = global_set or PARENT_QUESTION_SET
    result = list(categories or [])
    existing_index = next(
        (index for index, item in enumerate(result) if item.get("id") == global_set["id"]),
        None,
    )
    if existing_index is None:
        result.append(deepcopy(global_set))
    else:
        existing = result[existing_index]
        parent_set = {
            **deepcopy(global_set),
            "enabled": existing.get("enabled", False),
            "subcategories": [],
        }
        existing_subcategories = {
            item.get("id"): item for item in existing.get("subcategories", [])
        }
        for canonical in global_set["subcategories"]:
            prior = existing_subcategories.get(canonical["id"], {})
            prior_ids = prior.get("questionIds", [])
            prior_disabled = set(prior.get("disabledQuestions", []))
            disabled_ids = {
                question_id for index, question_id in enumerate(prior_ids)
                if index in prior_disabled
            }
            disabled_indices = [
                index for index, question_id in enumerate(canonical.get("questionIds", []))
                if question_id in disabled_ids
            ]
            if not prior_ids:
                disabled_indices = [
                    index for index in prior.get("disabledQuestions", [])
                    if isinstance(index, int) and 0 <= index < len(canonical["questions"])
                ]
            parent_set["subcategories"].append({
                **canonical,
                "enabled": prior.get("enabled", canonical["enabled"]),
                "disabledQuestions": disabled_indices,
            })
        result[existing_index] = parent_set
    return result

def normalize_question_history(history: Optional[dict]) -> dict:
    if not history:
        return {"used": [], "skipped": []}
    return {
        "used": list(history.get("used", [])),
        "skipped": list(history.get("skipped", [])),
    }


async def get_member_question_priority(member_ids: List[str]) -> dict:
    """Count prior completions and skips among the current conversation members."""
    if not member_ids:
        return {}

    progress = await user_questions_collection.find({
        "$or": [
            {"user_id": {"$in": member_ids}},
            {"answered_with_users": {"$in": member_ids}},
        ],
        "status": {"$in": [QuestionStatus.COMPLETED.value, QuestionStatus.SKIPPED.value]},
    }).to_list(10000)
    return aggregate_question_priority(progress, member_ids=member_ids)


def get_discussion_member_ids(group: dict) -> List[str]:
    return list(group.get("member_ids", []))


async def get_group_for_member(group_id: str, current_user: UserInDB) -> dict:
    group = await groups_collection.find_one({"id": group_id})
    if not group or current_user.id not in group.get("member_ids", []):
        raise HTTPException(status_code=403, detail="Not a member of this group")
    return await ensure_group_roles(group)

async def get_group_question_config_data(group: dict) -> dict:
    categories = group.get("question_categories")
    global_parent_set = await get_global_parent_question_set()
    history = normalize_question_history(group.get("question_history"))
    updates = {}

    if categories is None:
        all_questions = await questions_collection.find({}).to_list(1000)
        categories = build_default_question_categories(all_questions)
        updates["question_categories"] = categories

    if group.get("question_history") != history:
        updates["question_history"] = history

    if updates:
        await groups_collection.update_one({"id": group["id"]}, {"$set": updates})
        group.update(updates)

    question_priority = await get_member_question_priority(get_discussion_member_ids(group))
    return {
        "categories": include_global_question_sets(categories, global_parent_set),
        "history": history,
        "question_priority": question_priority,
    }

# ==================== AUTH ENDPOINTS ====================

@api_router.post("/auth/register", response_model=Token)
async def register(user_data: UserCreate):
    """Register a new user"""
    # Check if user exists
    existing_user = await users_collection.find_one({"email": user_data.email})
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )
    
    # Create user
    user_dict = user_data.model_dump(exclude={"password", "secret_answer"})
    user_dict.update({
        "id": str(uuid.uuid4()),
        "hashed_password": get_password_hash(user_data.password),
        "hashed_secret_answer": get_password_hash(user_data.secret_answer),
        "avatar_url": None,
        "photos": [],
        "created_at": datetime.now(timezone.utc).isoformat()
    })
    
    await users_collection.insert_one(user_dict)
    
    # Create access token
    access_token = create_access_token(data={"sub": user_dict["id"]})
    
    return Token(access_token=access_token)

@api_router.post("/auth/login", response_model=Token)
async def login(credentials: UserLogin):
    """Login user"""
    user = await users_collection.find_one({"email": credentials.email})
    
    if not user or not verify_password(credentials.password, user["hashed_password"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password"
        )
    
    access_token = create_access_token(data={"sub": user["id"]})
    return Token(access_token=access_token)

# ==================== USER/PROFILE ENDPOINTS ====================

@api_router.get("/profile", response_model=UserResponse)
async def get_profile(current_user: UserInDB = Depends(get_current_user)):
    """Get current user profile"""
    return UserResponse(**current_user.model_dump())

@api_router.put("/profile", response_model=UserResponse)
async def update_profile(
    profile_data: UserUpdate,
    current_user: UserInDB = Depends(get_current_user)
):
    """Update user profile"""
    update_data = profile_data.model_dump(exclude_unset=True)
    
    if update_data:
        await users_collection.update_one(
            {"id": current_user.id},
            {"$set": update_data}
        )
    
    updated_user = await users_collection.find_one({"id": current_user.id})
    return UserResponse(**updated_user)

# ==================== PRIVATE PEOPLE NOTES ====================

def public_person(person: dict) -> dict:
    person = {key: value for key, value in person.items() if key not in {"_id", "owner_id"}}
    person["entries_count"] = len(person.get("entries", []))
    person["last_entry_at"] = max(
        (entry.get("created_at", "") for entry in person.get("entries", [])),
        default=None,
    )
    return person

def normalize_topics(topics: list[str]) -> list[str]:
    normalized = []
    for topic in topics:
        value = topic.strip()
        if value and value not in normalized:
            if len(value) > 500:
                raise HTTPException(status_code=422, detail="Тема не должна быть длиннее 500 символов")
            normalized.append(value)
    return normalized

def normalize_template(sections) -> list[dict]:
    normalized = []
    seen_ids = set()
    for section in sections:
        item = section.model_dump() if hasattr(section, "model_dump") else section
        section_id = item["id"].strip()
        label = item["label"].strip()
        if section_id and label and section_id not in seen_ids:
            normalized.append({"id": section_id, "label": label})
            seen_ids.add(section_id)
    if not normalized:
        raise HTTPException(status_code=422, detail="В шаблоне должен остаться хотя бы один раздел")
    return normalized

def normalize_entry_sections(sections) -> list[dict]:
    normalized = []
    for section in sections:
        item = section.model_dump() if hasattr(section, "model_dump") else section
        points = []
        for point in item.get("points", []):
            point_data = point.model_dump() if hasattr(point, "model_dump") else point
            text = point_data.get("text", "").strip()
            points.append({"id": point_data["id"], "text": text})
        normalized.append({"id": item["id"], "label": item["label"].strip(), "points": points})
    return normalized

async def owned_person_or_404(person_id: str, user_id: str) -> dict:
    person = await people_collection.find_one({"id": person_id, "owner_id": user_id})
    if not person:
        raise HTTPException(status_code=404, detail="Человек не найден")
    return person

@api_router.get("/people")
async def list_people(current_user: UserInDB = Depends(get_current_user)):
    people = await people_collection.find({"owner_id": current_user.id}).to_list(500)
    people.sort(key=lambda person: person.get("updated_at", ""), reverse=True)
    return [public_person(person) for person in people]

@api_router.post("/people")
async def create_person(
    person_data: PersonCreate,
    current_user: UserInDB = Depends(get_current_user),
):
    now = datetime.now(timezone.utc).isoformat()
    person = {
        "id": str(uuid.uuid4()),
        "owner_id": current_user.id,
        "name": person_data.name.strip(),
        "discussion_topics": [],
        "template_sections": deepcopy(DEFAULT_PERSON_TEMPLATE),
        "entries": [],
        "created_at": now,
        "updated_at": now,
    }
    if not person["name"]:
        raise HTTPException(status_code=422, detail="Укажите имя")
    await people_collection.insert_one(person)
    return public_person(person)

@api_router.get("/people/{person_id}")
async def get_person(person_id: str, current_user: UserInDB = Depends(get_current_user)):
    return public_person(await owned_person_or_404(person_id, current_user.id))

@api_router.put("/people/{person_id}")
async def update_person(
    person_id: str,
    person_data: PersonSettingsUpdate,
    current_user: UserInDB = Depends(get_current_user),
):
    await owned_person_or_404(person_id, current_user.id)
    updates = person_data.model_dump(exclude_unset=True)
    if any(value is None for key, value in updates.items() if key in {"discussion_topics", "template_sections"}):
        raise HTTPException(status_code=422, detail="Переданы некорректные настройки человека")
    if "name" in updates:
        updates["name"] = updates["name"].strip()
        if not updates["name"]:
            raise HTTPException(status_code=422, detail="Укажите имя")
    if "discussion_topics" in updates:
        updates["discussion_topics"] = normalize_topics(updates["discussion_topics"])
    if "template_sections" in updates:
        updates["template_sections"] = normalize_template(updates["template_sections"])
    updates["updated_at"] = datetime.now(timezone.utc).isoformat()
    await people_collection.update_one(
        {"id": person_id, "owner_id": current_user.id}, {"$set": updates}
    )
    return public_person(await owned_person_or_404(person_id, current_user.id))

@api_router.delete("/people/{person_id}")
async def delete_person(person_id: str, current_user: UserInDB = Depends(get_current_user)):
    result = await people_collection.delete_one({"id": person_id, "owner_id": current_user.id})
    if not result.deleted_count:
        raise HTTPException(status_code=404, detail="Человек не найден")
    return {"status": "deleted"}

@api_router.post("/people/{person_id}/entries")
async def create_person_entry(
    person_id: str,
    entry_data: Optional[PersonEntryCreate] = None,
    current_user: UserInDB = Depends(get_current_user),
):
    person = await owned_person_or_404(person_id, current_user.id)
    requested_id = entry_data.id if entry_data else None
    if requested_id:
        existing = next((entry for entry in person.get("entries", []) if entry.get("id") == requested_id), None)
        if existing:
            return existing
    if len(person.get("entries", [])) >= 500:
        raise HTTPException(status_code=409, detail="Достигнут лимит записей для этого человека")
    created_at = entry_data.created_at if entry_data else None
    if created_at and created_at.tzinfo is None:
        created_at = created_at.replace(tzinfo=timezone.utc)
    now = (created_at or datetime.now(timezone.utc)).astimezone(timezone.utc).isoformat()
    entry = {
        "id": requested_id or str(uuid.uuid4()),
        "created_at": now,
        "sections": [
            {"id": item["id"], "label": item["label"], "points": []}
            for item in person.get("template_sections", DEFAULT_PERSON_TEMPLATE)
        ],
    }
    result = await people_collection.update_one(
        {
            "id": person_id,
            "owner_id": current_user.id,
            **({"entries.id": {"$ne": entry["id"]}} if requested_id else {}),
        },
        {"$push": {"entries": entry}, "$set": {"updated_at": now}},
    )
    if not result.modified_count and requested_id:
        updated_person = await owned_person_or_404(person_id, current_user.id)
        existing = next((item for item in updated_person.get("entries", []) if item.get("id") == requested_id), None)
        if existing:
            return existing
        raise HTTPException(status_code=409, detail="Не удалось сохранить запись. Попробуйте ещё раз.")
    return entry

@api_router.put("/people/{person_id}/entries/{entry_id}")
async def update_person_entry(
    person_id: str,
    entry_id: str,
    entry_data: PersonEntryUpdate,
    current_user: UserInDB = Depends(get_current_user),
):
    person = await owned_person_or_404(person_id, current_user.id)
    if not any(entry.get("id") == entry_id for entry in person.get("entries", [])):
        raise HTTPException(status_code=404, detail="Запись не найдена")
    now = datetime.now(timezone.utc).isoformat()
    await people_collection.update_one(
        {"id": person_id, "owner_id": current_user.id},
        {
            "$set": {
                "entries.$[entry].sections": normalize_entry_sections(entry_data.sections),
                "updated_at": now,
            }
        },
        array_filters=[{"entry.id": entry_id}],
    )
    return {"status": "saved", "updated_at": now}

@api_router.delete("/people/{person_id}/entries/{entry_id}")
async def delete_person_entry(
    person_id: str,
    entry_id: str,
    current_user: UserInDB = Depends(get_current_user),
):
    person = await owned_person_or_404(person_id, current_user.id)
    if not any(entry.get("id") == entry_id for entry in person.get("entries", [])):
        raise HTTPException(status_code=404, detail="Запись не найдена")
    await people_collection.update_one(
        {"id": person_id, "owner_id": current_user.id},
        {
            "$pull": {"entries": {"id": entry_id}},
            "$set": {"updated_at": datetime.now(timezone.utc).isoformat()},
        },
    )
    return {"status": "deleted"}

# ==================== GROUP ENDPOINTS ====================

@api_router.post("/groups", response_model=GroupResponse)
async def create_group(
    group_data: GroupCreate,
    current_user: UserInDB = Depends(get_current_user)
):
    """Create a new group"""
    group_dict = {
        "id": str(uuid.uuid4()),
        "name": group_data.name,
        "creator_id": current_user.id,
        "member_ids": [current_user.id],
        "member_roles": {current_user.id: GroupRole.HOST.value},
        "member_role_permissions": {current_user.id: True},
        "archived_by": [],
        "created_at": datetime.now(timezone.utc).isoformat()
    }
    
    await groups_collection.insert_one(group_dict)
    
    return await build_group_response(group_dict, current_user)

@api_router.get("/groups", response_model=List[GroupResponse])
async def get_user_groups(current_user: UserInDB = Depends(get_current_user)):
    """Get all groups user is member of"""
    groups = await groups_collection.find(
        {"member_ids": current_user.id}
    ).to_list(100)
    
    result = []
    for group in groups:
        result.append(await build_group_response(group, current_user))
    
    return result

@api_router.put("/groups/{group_id}/archive", response_model=GroupResponse)
async def update_group_archive(
    group_id: str,
    payload: GroupArchiveUpdate,
    current_user: UserInDB = Depends(get_current_user),
):
    """Archive or restore a conversation for the current user only."""
    await get_group_for_member(group_id, current_user)
    update = (
        {"$addToSet": {"archived_by": current_user.id}}
        if payload.archived
        else {"$pull": {"archived_by": current_user.id}}
    )
    await groups_collection.update_one({"id": group_id}, update)
    group = await groups_collection.find_one({"id": group_id})
    return await build_group_response(group, current_user)

@api_router.delete("/groups/{group_id}")
async def delete_group(
    group_id: str,
    current_user: UserInDB = Depends(get_current_user),
):
    """Permanently delete an archived conversation owned by the current user."""
    group = await get_group_for_member(group_id, current_user)
    if group.get("creator_id") != current_user.id:
        raise HTTPException(status_code=403, detail="Удалить разговор может только его создатель")
    if current_user.id not in group.get("archived_by", []):
        raise HTTPException(status_code=409, detail="Сначала переместите разговор в архив")

    await invites_collection.delete_many({"group_id": group_id})
    result = await groups_collection.delete_one({"id": group_id, "creator_id": current_user.id})
    if result.deleted_count != 1:
        raise HTTPException(status_code=409, detail="Не удалось удалить разговор")
    return {"success": True}

@api_router.post("/groups/{group_id}/invite")
async def create_invite(
    group_id: str,
    current_user: UserInDB = Depends(get_current_user)
):
    """Generate invite link for group"""
    group = await groups_collection.find_one({"id": group_id})
    
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    
    if current_user.id not in group["member_ids"]:
        raise HTTPException(status_code=403, detail="Not a member of this group")
    
    group = await ensure_group_roles(group)
    
    # Generate invite code
    invite_code = generate_invite_code()
    
    # Check if code already exists, regenerate if needed
    while await invites_collection.find_one({"invite_code": invite_code}):
        invite_code = generate_invite_code()
    
    # Create invite
    invite_dict = {
        "id": str(uuid.uuid4()),
        "group_id": group_id,
        "invite_code": invite_code,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "created_by": current_user.id
    }
    
    await invites_collection.insert_one(invite_dict)
    
    return {"invite_code": invite_code, "invite_url": build_invite_url(invite_code)}

@api_router.post("/groups/join/{invite_code}", response_model=GroupResponse)
async def join_group(
    invite_code: str,
    current_user: UserInDB = Depends(get_current_user)
):
    """Join group using invite code"""
    invite = await invites_collection.find_one({"invite_code": invite_code})
    
    if not invite:
        raise HTTPException(status_code=404, detail="Invalid invite code")
    
    group = await groups_collection.find_one({"id": invite["group_id"]})
    
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    
    group = await ensure_group_roles(group)
    
    # Add user to group if not already member
    if current_user.id not in group["member_ids"]:
        await groups_collection.update_one(
            {"id": group["id"]},
            {
                "$push": {"member_ids": current_user.id},
                "$set": {f"member_roles.{current_user.id}": GroupRole.PARTICIPANT.value}
            }
        )
        group["member_ids"].append(current_user.id)
        group["member_roles"][current_user.id] = GroupRole.PARTICIPANT.value
    
    return await build_group_response(group, current_user)

@api_router.put("/groups/{group_id}/members/{member_id}/role", response_model=GroupResponse)
async def update_group_member_role(
    group_id: str,
    member_id: str,
    role_update: GroupRoleUpdate,
    current_user: UserInDB = Depends(get_current_user)
):
    """Update a member role and optional role-delegation permission."""
    group = await groups_collection.find_one({"id": group_id})
    
    if not group:
        raise HTTPException(status_code=404, detail="Group not found")
    
    if current_user.id not in group["member_ids"]:
        raise HTTPException(status_code=403, detail="Not a member of this group")
    
    group = await ensure_group_roles(group)
    
    if not can_manage_member_roles(group, current_user.id):
        raise HTTPException(status_code=403, detail="Role management permission required")
    
    if member_id not in group["member_ids"]:
        raise HTTPException(status_code=404, detail="Member not found in this group")
    if member_id == group.get("creator_id") and role_update.role != GroupRole.HOST:
        raise HTTPException(status_code=400, detail="Conversation creator must remain an administrator")
    
    updated_roles = dict(group["member_roles"])
    updated_roles[member_id] = role_update.role.value
    updated_permissions = dict(group.get("member_role_permissions", {}))
    if role_update.role == GroupRole.HOST:
        updated_permissions[member_id] = (
            True if member_id == group.get("creator_id") else role_update.can_manage_roles
        )
    else:
        updated_permissions.pop(member_id, None)
    
    if GroupRole.HOST.value not in updated_roles.values():
        raise HTTPException(status_code=400, detail="Group must have at least one host")
    
    await groups_collection.update_one(
        {"id": group_id},
        {"$set": {
            "member_roles": updated_roles,
            "member_role_permissions": updated_permissions,
        }}
    )
    group["member_roles"] = updated_roles
    group["member_role_permissions"] = updated_permissions
    
    return await build_group_response(group, current_user)

@api_router.get("/groups/{group_id}/question-config", response_model=GroupQuestionConfig)
async def get_group_question_config(
    group_id: str,
    current_user: UserInDB = Depends(get_current_user)
):
    """Get per-group categories, question toggles, and discussion history."""
    group = await get_group_for_member(group_id, current_user)
    return GroupQuestionConfig(**await get_group_question_config_data(group))


@api_router.put("/question-sets/parents", response_model=dict)
async def update_global_parent_question_set(
    payload: GlobalQuestionSetUpdate,
    current_user: UserInDB = Depends(get_current_user),
):
    if current_user.email.lower() not in MAIN_ADMIN_EMAILS:
        raise HTTPException(status_code=403, detail="Только главный администратор может менять общий набор")

    question_set = normalize_global_parent_set(payload.question_set)
    await global_question_sets_collection.update_one(
        {"id": question_set["id"]},
        {"$set": question_set},
        upsert=True,
    )
    return {"question_set": question_set}

@api_router.put("/groups/{group_id}/question-categories", response_model=GroupQuestionConfig)
async def update_group_question_categories(
    group_id: str,
    payload: GroupQuestionCategoriesUpdate,
    current_user: UserInDB = Depends(get_current_user)
):
    """Persist category and question selection settings for a group."""
    group = await get_group_for_member(group_id, current_user)
    if group["member_roles"].get(current_user.id) != GroupRole.HOST.value:
        raise HTTPException(status_code=403, detail="Only hosts can manage question settings")
    
    await groups_collection.update_one(
        {"id": group_id},
        {"$set": {"question_categories": payload.categories}}
    )
    group["question_categories"] = payload.categories
    return GroupQuestionConfig(**await get_group_question_config_data(group))

@api_router.put("/groups/{group_id}/question-history", response_model=GroupQuestionConfig)
async def update_group_question_history(
    group_id: str,
    payload: GroupQuestionHistoryUpdate,
    current_user: UserInDB = Depends(get_current_user)
):
    """Persist shared question history for a group discussion."""
    group = await get_group_for_member(group_id, current_user)
    history = normalize_question_history(payload.history)
    await groups_collection.update_one(
        {"id": group_id},
        {"$set": {"question_history": history}}
    )
    group["question_history"] = history
    return GroupQuestionConfig(**await get_group_question_config_data(group))

# ==================== QUESTION ENDPOINTS ====================

@api_router.get("/questions/next/{group_id}", response_model=NextQuestionResponse)
async def get_next_question(
    group_id: str,
    current_user: UserInDB = Depends(get_current_user)
):
    """Get next question for user in group context"""
    # Verify user is member of group
    group = await groups_collection.find_one({"id": group_id})
    if not group or current_user.id not in group["member_ids"]:
        raise HTTPException(status_code=403, detail="Not a member of this group")
    group = await ensure_group_roles(group)
    
    # Keep this compatibility endpoint aligned with the client-side/offline
    # selector: fewer completions first, then fewer skips, random within a tie.
    user_progress = await user_questions_collection.find(
        {"user_id": current_user.id}
    ).to_list(1000)

    # Get all questions
    all_questions = await questions_collection.find({}).to_list(1000)
    question_priority = await get_member_question_priority(get_discussion_member_ids(group))
    if all_questions:
        best_priority = min(
            priority_key(question_priority.get(question["id"], {}))
            for question in all_questions
        )
        best_questions = [
            question for question in all_questions
            if priority_key(question_priority.get(question["id"], {})) == best_priority
        ]
        next_question = random.choice(best_questions)
    else:
        next_question = None
    
    if not next_question:
        raise HTTPException(status_code=404, detail="No questions available")
    
    # Get stats
    total_questions = len(all_questions)
    answered_count = sum(1 for p in user_progress if p["status"] == QuestionStatus.COMPLETED)
    skipped_count = sum(1 for p in user_progress if p["status"] == QuestionStatus.SKIPPED)
    
    return NextQuestionResponse(
        question=QuestionResponse(**next_question),
        total_questions=total_questions,
        answered_count=answered_count,
        skipped_count=skipped_count
    )

@api_router.post("/questions/{question_id}/mark")
async def mark_question(
    question_id: str,
    status: QuestionStatus,
    group_id: Optional[str] = None,
    current_user: UserInDB = Depends(get_current_user)
):
    """Mark question as completed or skipped"""
    group = None
    if group_id:
        group = await groups_collection.find_one({"id": group_id})
        if not group or current_user.id not in group["member_ids"]:
            raise HTTPException(status_code=403, detail="Not a member of this group")
        
        group = await ensure_group_roles(group)
    
    # A completion is permanent for prioritization: a later skip must not
    # downgrade a question that the user has already discussed.
    existing = await user_questions_collection.find_one({
        "user_id": current_user.id,
        "question_id": question_id
    })
    
    requested_status = status.value
    discussed_with = (
        [member_id for member_id in get_discussion_member_ids(group) if member_id != current_user.id]
        if group and requested_status == QuestionStatus.COMPLETED.value
        else []
    )
    if existing:
        next_status = (
            QuestionStatus.COMPLETED.value
            if existing.get("status") == QuestionStatus.COMPLETED.value
            or requested_status == QuestionStatus.COMPLETED.value
            else QuestionStatus.SKIPPED.value
        )
        update = {
            "$set": {
                "status": next_status,
                "answered_at": datetime.now(timezone.utc).isoformat()
            }
        }
        if next_status == QuestionStatus.COMPLETED.value and discussed_with:
            update["$addToSet"] = {"answered_with_users": {"$each": discussed_with}}

        await user_questions_collection.update_one(
            {"id": existing["id"]},
            update,
        )
    else:
        # Create new progress entry
        progress_dict = {
            "id": str(uuid.uuid4()),
            "user_id": current_user.id,
            "question_id": question_id,
            "status": requested_status,
            "answered_with_users": discussed_with,
            "answered_at": datetime.now(timezone.utc).isoformat()
        }
        await user_questions_collection.insert_one(progress_dict)
    
        next_status = requested_status

    return {"success": True, "status": next_status}

# ==================== SEED QUESTIONS ====================

@api_router.post("/admin/seed-questions")
async def seed_questions():
    """Seed initial questions (admin only - remove in production)"""
    from questions_seed import QUESTIONS_DATA
    
    # Check if questions already exist
    existing_count = await questions_collection.count_documents({})
    if existing_count > 0:
        return {"message": f"Questions already seeded ({existing_count} questions)"}
    
    # Seed all questions
    questions_to_insert = []
    for category, questions in QUESTIONS_DATA.items():
        for question_text in questions:
            question_dict = {
                "id": str(uuid.uuid4()),
                "text": question_text,
                "category": category
            }
            questions_to_insert.append(question_dict)
    
    if questions_to_insert:
        await questions_collection.insert_many(questions_to_insert)
    
    return {
        "message": f"Successfully seeded {len(questions_to_insert)} questions across {len(QUESTIONS_DATA)} categories",
        "total_questions": len(questions_to_insert),
        "categories": list(QUESTIONS_DATA.keys())
    }

# Include router in app
app.include_router(api_router)

# Health check
@app.get("/health")
async def health():
    return {"status": "ok"}
