"""Frozen Pydantic v2 API and domain contracts (camelCase wire serialization)."""

from __future__ import annotations

import math
import re
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, field_validator, model_validator
from pydantic.alias_generators import to_camel

from app.db.week_utils import validate_week_key

_PRESET_AVATAR_RE = re.compile(r"\A[a-z0-9][a-z0-9_-]{0,47}\Z")
_UPLOAD_AVATAR_RE = re.compile(r"\A/uploads/avatars/[A-Za-z0-9_-]+\.webp\Z")
_FORBIDDEN_AVATAR_TOKENS = ("javascript:", "vbscript:", "data:", "<", ">", "..", "\x00", "\\")


def _contains_control_chars(value: str) -> bool:
    return any(ord(ch) < 32 or ord(ch) == 127 for ch in value)


def _strip_clean_text(value: str, *, field_name: str, min_len: int, max_len: int) -> str:
    if not isinstance(value, str):
        raise ValueError(f"{field_name} must be a string")
    if _contains_control_chars(value):
        raise ValueError(f"{field_name} must not contain control characters")
    cleaned = value.strip()
    if len(cleaned) < min_len or len(cleaned) > max_len:
        raise ValueError(f"{field_name} length must be between {min_len} and {max_len}")
    return cleaned


def _validate_optional_price(value: float | None) -> float | None:
    if value is None:
        return None
    if not math.isfinite(value):
        raise ValueError("priceYuan must be finite")
    if value < 0.0 or value > 999.0:
        raise ValueError("priceYuan must be between 0 and 999")
    return float(value)


def _validate_tags(tags: list[str]) -> list[str]:
    if len(tags) > 8:
        raise ValueError("tags may contain at most 8 items")
    cleaned: list[str] = []
    for tag in tags:
        cleaned.append(_strip_clean_text(tag, field_name="tag", min_len=1, max_len=20))
    return cleaned


class ApiBaseModel(BaseModel):
    """Base Pydantic v2 model emitting camelCase JSON while accepting snake_case and camelCase."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
        serialize_by_alias=True,
    )


MealSlot = Literal["breakfast", "lunch", "dinner"]
AvatarType = Literal["preset", "upload", "badge"]
ClarityGrade = Literal["ultra", "hd", "fair", "blurry"]
SubmissionStatus = Literal["draft", "confirmed"]
ReviewReason = Literal["glare", "low_confidence", "empty_cell"]
ApplyDiffMode = Literal["merge", "confirm_only"]
LeaderboardScope = Literal["week", "all"]
DuplicateWarningType = Literal["near_duplicate"]
BadgeCode = Literal[
    "first_upload_hero",
    "hd_hunter",
    "dual_verifier",
    "fog_breaker",
    "eagle_proofreader",
    "canteen_guardian",
]
PointReasonCode = Literal[
    "FIRST_UPLOAD",
    "CLARITY_UPGRADE",
    "ULTRA_HD_BONUS",
    "COMPARE_UPLOAD",
    "GLARE_FILL",
    "DISH_EDIT",
    "CROSS_VERIFY",
]
WeekKeyStr = Annotated[str, AfterValidator(validate_week_key)]


def clarity_grade_for_score(score: float) -> ClarityGrade:
    """Map numeric clarity score (0..100) to canonical ClarityGrade."""
    if score >= 85.0:
        return "ultra"
    if score >= 70.0:
        return "hd"
    if score >= 55.0:
        return "fair"
    return "blurry"


class BadgeInfoDTO(ApiBaseModel):
    code: BadgeCode
    name: str
    description: str


class UserBadgeDTO(BadgeInfoDTO):
    unlocked_at: str


class UploaderBriefDTO(ApiBaseModel):
    id: str
    nickname: str
    avatar_type: AvatarType
    avatar_value: str


class UserDTO(ApiBaseModel):
    id: str
    nickname: str
    avatar_type: AvatarType
    avatar_value: str
    total_points: int = Field(default=0, ge=0)
    uploads_count: int = Field(default=0, ge=0)
    canonical_wins: int = Field(default=0, ge=0)
    glare_fills_count: int = Field(default=0, ge=0)
    corrections_count: int = Field(default=0, ge=0)
    verifications_count: int = Field(default=0, ge=0)
    badges: list[UserBadgeDTO] = Field(default_factory=list)
    created_at: str
    updated_at: str


class UserMeResponse(ApiBaseModel):
    user: UserDTO
    client_token: str


class UserProfileUpdateRequest(ApiBaseModel):
    nickname: str | None = None
    avatar_type: AvatarType | None = None
    avatar_value: str | None = None

    @field_validator("nickname")
    @classmethod
    def _validate_nickname(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _strip_clean_text(v, field_name="nickname", min_len=1, max_len=5)

    @field_validator("avatar_value")
    @classmethod
    def _validate_avatar_value(cls, v: str | None) -> str | None:
        if v is None:
            return None
        cleaned = _strip_clean_text(v, field_name="avatarValue", min_len=1, max_len=256)
        lowered = cleaned.lower()
        for token in _FORBIDDEN_AVATAR_TOKENS:
            if token in lowered:
                raise ValueError(f"avatarValue contains forbidden token {token!r}")
        return cleaned

    @model_validator(mode="after")
    def _validate_avatar_pair(self) -> "UserProfileUpdateRequest":
        if self.avatar_type is not None and self.avatar_value is not None:
            if self.avatar_type == "upload" and not _UPLOAD_AVATAR_RE.match(self.avatar_value):
                raise ValueError("upload avatarValue must match /uploads/avatars/<id>.webp")
            if self.avatar_type == "preset" and not _PRESET_AVATAR_RE.match(self.avatar_value):
                raise ValueError("preset avatarValue must match ^[a-z0-9][a-z0-9_-]{0,47}$")
            if self.avatar_type == "badge" and len(self.avatar_value) > 64:
                raise ValueError("badge avatarValue must be at most 64 characters")
        return self


class UserResponse(ApiBaseModel):
    user: UserDTO


class HealthResponse(ApiBaseModel):
    status: Literal["ok", "degraded"]
    db_ready: bool
    ocr_ready: bool
    offline_models: list[str] = Field(default_factory=list)
    server_time: str
    current_week_key: WeekKeyStr
    current_day_of_week: int = Field(ge=1, le=7)
    suggested_meal_slot: MealSlot


class CropBox(ApiBaseModel):
    x: float
    y: float
    w: float
    h: float

    @model_validator(mode="after")
    def _validate_bounds(self) -> "CropBox":
        for name, val in (("x", self.x), ("y", self.y), ("w", self.w), ("h", self.h)):
            if not math.isfinite(val):
                raise ValueError(f"CropBox.{name} must be finite")
        if not (0.0 <= self.x <= 1.0):
            raise ValueError("CropBox.x must be in [0, 1]")
        if not (0.0 <= self.y <= 1.0):
            raise ValueError("CropBox.y must be in [0, 1]")
        if not (0.0 < self.w <= 1.0):
            raise ValueError("CropBox.w must be in (0, 1]")
        if not (0.0 < self.h <= 1.0):
            raise ValueError("CropBox.h must be in (0, 1]")
        if self.x + self.w > 1.0 + 1e-6:
            raise ValueError("CropBox x + w must be <= 1.0")
        if self.y + self.h > 1.0 + 1e-6:
            raise ValueError("CropBox y + h must be <= 1.0")
        return self


class ClarityBreakdown(ApiBaseModel):
    resolution: float = Field(ge=0.0, le=100.0)
    sharpness: float = Field(ge=0.0, le=100.0)
    gradient: float = Field(ge=0.0, le=100.0)
    contrast: float = Field(ge=0.0, le=100.0)
    exposure: float = Field(ge=0.0, le=100.0)
    glare_ratio: float = Field(default=0.0, ge=0.0, le=1.0)
    tips: list[str] = Field(default_factory=list)


class DishItemDTO(ApiBaseModel):
    id: str
    week_key: WeekKeyStr
    meal_slot: MealSlot
    day_of_week: int = Field(ge=1, le=5)
    category: str
    name: str
    price_yuan: float | None = None
    tags: list[str] = Field(default_factory=list)
    sort_order: int = 0
    ocr_confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    needs_review: bool = False
    review_reason: ReviewReason | None = None
    confirm_count: int = Field(default=1, ge=0)
    craving_count: int = Field(default=0, ge=0)
    user_craved: bool = False
    source_submission_id: str | None = None
    last_editor_nickname: str | None = None
    updated_at: str


class SubmissionSummaryDTO(ApiBaseModel):
    id: str
    week_key: WeekKeyStr
    meal_slot: MealSlot
    status: SubmissionStatus
    uploader: UploaderBriefDTO
    original_url: str
    cropped_url: str
    thumb_url: str
    width: int = Field(gt=0)
    height: int = Field(gt=0)
    clarity_score: float = Field(ge=0.0, le=100.0)
    clarity_grade: ClarityGrade
    clarity_breakdown: ClarityBreakdown
    ocr_confidence: float = Field(ge=0.0, le=1.0)
    parsed_title: str | None = None
    parsed_date_range: str | None = None
    is_canonical: bool = False
    is_marked_incomplete: bool = False
    points_awarded: int = Field(default=0, ge=0)
    created_at: str
    confirmed_at: str | None = None


class MenuRevisionDTO(ApiBaseModel):
    id: str
    week_key: WeekKeyStr
    meal_slot: MealSlot
    user: UploaderBriefDTO
    submission_id: str | None = None
    action_type: str
    diff_summary: dict[str, Any] = Field(default_factory=dict)
    note: str | None = None
    points_awarded: int = Field(default=0, ge=0)
    created_at: str


class MenuSlotDTO(ApiBaseModel):
    meal_slot: MealSlot
    has_menu: bool = False
    sheet_title: str | None = None
    date_range_text: str | None = None
    canonical_submission: SubmissionSummaryDTO | None = None
    submission_count: int = Field(default=0, ge=0)
    glare_pending_count: int = Field(default=0, ge=0)
    dishes: list[DishItemDTO] = Field(default_factory=list)
    top_cravings_today: list[DishItemDTO] = Field(default_factory=list)


class WeekSlotsMap(ApiBaseModel):
    breakfast: MenuSlotDTO
    lunch: MenuSlotDTO
    dinner: MenuSlotDTO


class WeekMenuResponse(ApiBaseModel):
    week_key: WeekKeyStr
    week_start_date: str
    week_end_date: str
    label: str
    is_current_week: bool
    today_day_of_week: int = Field(ge=1, le=7)
    is_weekend: bool
    suggested_meal_slot: MealSlot
    is_demo: bool = False
    can_go_prev: bool = True
    can_go_next: bool = False
    next_week_has_menu: bool = False
    slots: WeekSlotsMap
    recent_revisions: list[MenuRevisionDTO] = Field(default_factory=list)


class SlotSubmissionsResponse(ApiBaseModel):
    week_key: WeekKeyStr
    meal_slot: MealSlot
    submissions: list[SubmissionSummaryDTO] = Field(default_factory=list)


class DuplicateErrorDetail(ApiBaseModel):
    detail: str
    code: Literal["EXACT_DUPLICATE"] = "EXACT_DUPLICATE"
    existing_submission_id: str


class DuplicateWarningDTO(ApiBaseModel):
    type: DuplicateWarningType = "near_duplicate"
    matched_submission_id: str
    hamming_distance: int = Field(ge=0)
    message: str


class ParsedDishDTO(ApiBaseModel):
    temp_id: str
    day_of_week: int = Field(ge=1, le=5)
    category: str
    name: str
    price_yuan: float | None = None
    ocr_confidence: float = Field(ge=0.0, le=1.0)
    needs_review: bool = False
    review_reason: ReviewReason | None = None
    tags: list[str] = Field(default_factory=list)


class GlareCellDTO(ApiBaseModel):
    day_of_week: int = Field(ge=1, le=5)
    category: str
    reason: ReviewReason
    ocr_confidence: float = Field(ge=0.0, le=1.0)


class DiffEntryDTO(ApiBaseModel):
    day_of_week: int = Field(ge=1, le=5)
    category: str
    existing_dish_id: str | None = None
    old_name: str | None = None
    new_name: str | None = None
    old_price_yuan: float | None = None
    new_price_yuan: float | None = None
    similarity: float | None = None
    was_needs_review: bool = False


class DiffSummaryDTO(ApiBaseModel):
    added: list[DiffEntryDTO] = Field(default_factory=list)
    modified: list[DiffEntryDTO] = Field(default_factory=list)
    removed: list[DiffEntryDTO] = Field(default_factory=list)
    confirmed: list[DiffEntryDTO] = Field(default_factory=list)
    glare_filled: list[DiffEntryDTO] = Field(default_factory=list)


class SubmissionAnalyzeResponse(ApiBaseModel):
    draft_id: str
    week_key: WeekKeyStr
    meal_slot: MealSlot
    submission: SubmissionSummaryDTO
    duplicate_warning: DuplicateWarningDTO | None = None
    low_res_tip: str | None = None
    will_upgrade_canonical: bool = False
    current_canonical: SubmissionSummaryDTO | None = None
    visual_match_score: float = Field(default=0.0, ge=0.0, le=100.0)
    parsed_dishes: list[ParsedDishDTO] = Field(default_factory=list)
    glare_cells: list[GlareCellDTO] = Field(default_factory=list)
    diff_summary: DiffSummaryDTO = Field(default_factory=DiffSummaryDTO)


class ConfirmDishInput(ApiBaseModel):
    id: str | None = None
    day_of_week: int = Field(ge=1, le=5)
    category: str
    name: str
    price_yuan: float | None = None
    tags: list[str] = Field(default_factory=list)
    needs_review: bool = False
    review_reason: ReviewReason | None = None
    sort_order: int | None = None

    @field_validator("category")
    @classmethod
    def _validate_category(cls, v: str) -> str:
        return _strip_clean_text(v, field_name="category", min_len=1, max_len=32)

    @field_validator("name")
    @classmethod
    def _validate_name(cls, v: str) -> str:
        return _strip_clean_text(v, field_name="name", min_len=1, max_len=64)

    @field_validator("price_yuan")
    @classmethod
    def _validate_price(cls, v: float | None) -> float | None:
        return _validate_optional_price(v)

    @field_validator("tags")
    @classmethod
    def _validate_tags_field(cls, v: list[str]) -> list[str]:
        return _validate_tags(v)


class SubmissionConfirmRequest(ApiBaseModel):
    sheet_title: str | None = Field(default=None, max_length=120)
    date_range_text: str | None = Field(default=None, max_length=80)
    dishes: list[ConfirmDishInput] = Field(default_factory=list)
    confirmed_dish_ids: list[str] = Field(default_factory=list)
    apply_diff_mode: ApplyDiffMode = "merge"
    note: str | None = Field(default=None, max_length=200)


class PointsBreakdownItemDTO(ApiBaseModel):
    reason_code: PointReasonCode
    label: str
    points: int = Field(gt=0)


class SubmissionConfirmResponse(ApiBaseModel):
    submission: SubmissionSummaryDTO
    canonical_upgraded: bool
    previous_clarity_score: float | None = None
    points_breakdown: list[PointsBreakdownItemDTO] = Field(default_factory=list)
    total_points_awarded: int = Field(ge=0)
    new_badges: list[BadgeInfoDTO] = Field(default_factory=list)
    user: UserDTO


class CanonicalRollbackRequest(ApiBaseModel):
    mark_previous_incomplete: bool = False
    reason: str | None = Field(default=None, max_length=200)


class CanonicalRollbackResponse(ApiBaseModel):
    canonical_submission: SubmissionSummaryDTO
    submissions: list[SubmissionSummaryDTO] = Field(default_factory=list)


class DishCraveResponse(ApiBaseModel):
    dish_id: str
    craving_count: int = Field(ge=0)
    user_craved: bool
    top_cravings_today: list[DishItemDTO] = Field(default_factory=list)


class DishQuickEditRequest(ApiBaseModel):
    name: str | None = None
    price_yuan: float | None = None
    clear_price: bool = False
    category: str | None = None
    confirm_only: bool = False
    note: str | None = Field(default=None, max_length=200)

    @field_validator("name")
    @classmethod
    def _validate_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _strip_clean_text(v, field_name="name", min_len=1, max_len=64)

    @field_validator("category")
    @classmethod
    def _validate_category(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _strip_clean_text(v, field_name="category", min_len=1, max_len=32)

    @field_validator("price_yuan")
    @classmethod
    def _validate_price(cls, v: float | None) -> float | None:
        return _validate_optional_price(v)


class DishQuickEditResponse(ApiBaseModel):
    dish: DishItemDTO
    points_awarded: int = Field(ge=0)
    user: UserDTO


class LeaderboardEntryDTO(ApiBaseModel):
    rank: int = Field(ge=1)
    user_id: str
    nickname: str
    avatar_type: AvatarType
    avatar_value: str
    points: int = Field(ge=0)
    total_points: int = Field(ge=0)
    uploads_count: int = Field(ge=0)
    canonical_wins: int = Field(ge=0)
    glare_fills_count: int = Field(ge=0)
    corrections_count: int = Field(ge=0)
    verifications_count: int = Field(ge=0)
    badges: list[UserBadgeDTO] = Field(default_factory=list)


class MyRankDTO(ApiBaseModel):
    rank: int | None = None
    points: int = Field(ge=0)
    points_to_next_rank: int = Field(ge=0)
    entry: LeaderboardEntryDTO | None = None


class LeaderboardResponse(ApiBaseModel):
    scope: LeaderboardScope
    week_key: WeekKeyStr | None = None
    entries: list[LeaderboardEntryDTO] = Field(default_factory=list)
    my_rank: MyRankDTO | None = None
    recent_activities: list[MenuRevisionDTO] = Field(default_factory=list)
