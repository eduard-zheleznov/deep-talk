from pydantic import AfterValidator, BaseModel, EmailStr, Field, model_validator
from typing import Annotated, Optional, List, Dict, Any, Literal
from base64 import b64decode
from binascii import Error as Base64Error
from datetime import date, datetime
from enum import Enum

class QuestionStatus(str, Enum):
    NOT_ANSWERED = "not_answered"
    COMPLETED = "completed"
    SKIPPED = "skipped"

class GroupRole(str, Enum):
    HOST = "host"
    PARTICIPANT = "participant"

def validate_avatar(value: str) -> str:
    try:
        data = b64decode(value.split(",", 1)[1], validate=True)
    except Base64Error as error:
        raise ValueError("Некорректное изображение") from error
    if not data.startswith(b"\xff\xd8\xff") or not data.endswith(b"\xff\xd9"):
        raise ValueError("Некорректное изображение")
    return value


Avatar = Annotated[str, Field(max_length=65536, pattern=r"^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$"), AfterValidator(validate_avatar)]


# User Models
class UserBase(BaseModel):
    email: EmailStr
    name: Optional[str] = None
    age: Optional[int] = None
    gender: Optional[str] = None
    phone: Optional[str] = None
    max_messenger: Optional[str] = None
    telegram: Optional[str] = None
    whatsapp: Optional[str] = None
    instagram: Optional[str] = None
    facebook: Optional[str] = None
    vk: Optional[str] = None
    about_me: Optional[str] = None

class UserCreate(UserBase):
    password: str
    secret_question: str
    secret_answer: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserInDB(UserBase):
    id: str
    person_categories: List[Dict[str, str]] = Field(default_factory=list)
    hashed_password: str
    secret_question: str
    hashed_secret_answer: str
    avatar_url: Optional[str] = None
    photos: List[str] = []
    created_at: datetime = Field(default_factory=datetime.utcnow)

class UserResponse(UserBase):
    id: str
    avatar_url: Optional[str] = None
    photos: List[str] = []

class UserUpdate(BaseModel):
    avatar_url: Optional[Avatar] = None
    name: Optional[str] = None
    age: Optional[int] = None
    gender: Optional[str] = None
    phone: Optional[str] = None
    max_messenger: Optional[str] = None
    telegram: Optional[str] = None
    whatsapp: Optional[str] = None
    instagram: Optional[str] = None
    facebook: Optional[str] = None
    vk: Optional[str] = None
    about_me: Optional[str] = None

# Group Models
class GroupBase(BaseModel):
    name: str

class GroupCreate(GroupBase):
    pass

class GroupInDB(GroupBase):
    id: str
    creator_id: str
    member_ids: List[str] = Field(default_factory=list)
    member_roles: Dict[str, GroupRole] = Field(default_factory=dict)
    member_role_permissions: Dict[str, bool] = Field(default_factory=dict)
    archived_by: List[str] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=datetime.utcnow)

class GroupResponse(GroupBase):
    id: str
    creator_id: str
    member_ids: List[str]
    member_roles: Dict[str, GroupRole] = Field(default_factory=dict)
    member_role_permissions: Dict[str, bool] = Field(default_factory=dict)
    current_user_role: Optional[GroupRole] = None
    current_user_can_manage_roles: bool = False
    members: List[UserResponse] = Field(default_factory=list)
    is_archived: bool = False
    can_delete: bool = False

class GroupArchiveUpdate(BaseModel):
    archived: bool

class GroupRoleUpdate(BaseModel):
    role: GroupRole
    can_manage_roles: bool = False

class GroupQuestionConfig(BaseModel):
    categories: List[Dict[str, Any]] = Field(default_factory=list)
    history: Dict[str, List[str]] = Field(
        default_factory=lambda: {"used": [], "skipped": []}
    )
    question_priority: Dict[str, Dict[str, int]] = Field(default_factory=dict)
    stable_history: Optional[Dict[str, List[str]]] = None

class GroupQuestionCategoriesUpdate(BaseModel):
    categories: List[Dict[str, Any]] = Field(default_factory=list)

class GlobalQuestionSetUpdate(BaseModel):
    question_set: Dict[str, Any]

class QuestionLibraryConversations(BaseModel):
    group_ids: List[str] = Field(default_factory=list, max_length=100)
    disconnect_group_ids: List[str] = Field(default_factory=list, max_length=100)

class PersonCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)

class PersonTemplateSection(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=80)

class ContactSchedule(BaseModel):
    start: date
    weekdays: List[Annotated[int, Field(strict=True, ge=0, le=6)]] = Field(default_factory=list, max_length=7)
    month_mode: Optional[Literal["date", "weekday", "last_weekday", "last_day", "dates"]] = None
    month_days: List[Annotated[int, Field(strict=True, ge=1, le=31)]] = Field(default_factory=list, max_length=31)
    until: Optional[date] = None
    count: Optional[int] = Field(default=None, strict=True, ge=1, le=730)

    @model_validator(mode="after")
    def validate_schedule(self):
        if not 1900 <= self.start.year <= 2100 or (self.until and self.until < self.start):
            raise ValueError("Проверьте даты начала и окончания")
        if self.until and self.count:
            raise ValueError("Укажите дату или число повторений")
        if len(set(self.weekdays)) != len(self.weekdays) or len(set(self.month_days)) != len(self.month_days):
            raise ValueError("Дни не должны повторяться")
        if bool(self.month_days) != (self.month_mode == "dates"):
            raise ValueError("Укажите числа месяца")
        return self


class ContactInterval(BaseModel):
    amount: int = Field(strict=True, ge=1, le=3650)
    unit: Literal["days", "weeks", "months", "years"]
    schedule: Optional[ContactSchedule] = None

    @model_validator(mode="after")
    def validate_length(self):
        if self.amount > {"days": 3650, "weeks": 520, "months": 120, "years": 10}[self.unit]:
            raise ValueError("Слишком большой интервал общения")
        if self.schedule:
            if bool(self.schedule.weekdays) != (self.unit == "weeks"):
                raise ValueError("Проверьте дни недели")
            if bool(self.schedule.month_mode) != (self.unit == "months"):
                raise ValueError("Проверьте правило для месяца")
        return self


class PersonSettingsUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    discussion_topics: Optional[List[str]] = Field(default=None, max_length=100)
    template_sections: Optional[List[PersonTemplateSection]] = Field(default=None, max_length=30)
    share_category_ids: List[str] = Field(default_factory=list, max_length=30)
    contact_interval: Optional[ContactInterval] = None
    avatar: Optional[Avatar] = None

class PersonNotePoint(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    text: str = Field(default="", max_length=3000)
    created_at: Optional[datetime] = None

class PersonNoteSection(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    label: str = Field(min_length=1, max_length=80)
    updated_at: Optional[datetime] = None
    points: List[PersonNotePoint] = Field(default_factory=list, max_length=5000)

class PersonEntryCreate(BaseModel):
    id: Optional[str] = Field(default=None, min_length=1, max_length=64)
    created_at: Optional[datetime] = None

class PersonEntryUpdate(BaseModel):
    sections: List[PersonNoteSection] = Field(default_factory=list, max_length=30)
    expected_updated_at: Optional[str] = None

class GroupQuestionHistoryUpdate(BaseModel):
    history: Dict[str, List[str]] = Field(
        default_factory=lambda: {"used": [], "skipped": []}
    )

class GroupInvite(BaseModel):
    group_id: str
    invite_code: str
    created_at: datetime = Field(default_factory=datetime.utcnow)
    expires_at: Optional[datetime] = None

# Question Models
class QuestionBase(BaseModel):
    text: str
    category: str

class QuestionCreate(QuestionBase):
    pass

class QuestionInDB(QuestionBase):
    id: str

class QuestionResponse(QuestionBase):
    id: str

# User Question Progress
class UserQuestionProgress(BaseModel):
    id: str
    user_id: str
    question_id: str
    status: QuestionStatus
    answered_with_users: List[str] = []  # IDs of users they discussed this with
    answered_at: Optional[datetime] = None

class NextQuestionResponse(BaseModel):
    question: QuestionResponse
    total_questions: int
    answered_count: int
    skipped_count: int

# Token Models
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"

class TokenData(BaseModel):
    user_id: Optional[str] = None
