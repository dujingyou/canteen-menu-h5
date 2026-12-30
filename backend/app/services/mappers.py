"""Convert SQLite row dicts into frozen Pydantic v2 DTOs."""

from __future__ import annotations

import json
from typing import Any

from app.config import BADGE_DEFINITIONS
from app.schemas import (
    BadgeInfoDTO,
    ClarityBreakdown,
    DishItemDTO,
    MenuRevisionDTO,
    SubmissionSummaryDTO,
    UploaderBriefDTO,
    UserBadgeDTO,
    UserDTO,
)
from app.storage.image_store import to_upload_url


def safe_json_loads(raw: str | None, default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except (ValueError, TypeError):
        return default


def badge_info(code: str) -> BadgeInfoDTO:
    name, desc = BADGE_DEFINITIONS.get(code, (code, ""))
    return BadgeInfoDTO(code=code, name=name, description=desc)  # type: ignore[arg-type]


def map_user_badge(row: dict[str, Any]) -> UserBadgeDTO:
    code = str(row["badge_code"])
    name, desc = BADGE_DEFINITIONS.get(code, (code, ""))
    return UserBadgeDTO(
        code=code,  # type: ignore[arg-type]
        name=name,
        description=desc,
        unlocked_at=str(row["unlocked_at"]),
    )


def map_user(row: dict[str, Any], badges_rows: list[dict[str, Any]] | None = None) -> UserDTO:
    return UserDTO(
        id=str(row["id"]),
        nickname=str(row["nickname"]),
        avatar_type=str(row["avatar_type"]),  # type: ignore[arg-type]
        avatar_value=str(row["avatar_value"]),
        total_points=int(row.get("total_points", 0)),
        uploads_count=int(row.get("uploads_count", 0)),
        canonical_wins=int(row.get("canonical_wins", 0)),
        glare_fills_count=int(row.get("glare_fills_count", 0)),
        corrections_count=int(row.get("corrections_count", 0)),
        verifications_count=int(row.get("verifications_count", 0)),
        badges=[map_user_badge(b) for b in (badges_rows or [])],
        created_at=str(row["created_at"]),
        updated_at=str(row["updated_at"]),
    )


def map_dish(row: dict[str, Any]) -> DishItemDTO:
    tags = safe_json_loads(row.get("tags_json"), [])
    if not isinstance(tags, list):
        tags = []
    return DishItemDTO(
        id=str(row["id"]),
        week_key=str(row["week_key"]),
        meal_slot=str(row["meal_slot"]),  # type: ignore[arg-type]
        day_of_week=int(row["day_of_week"]),
        category=str(row["category"]),
        name=str(row["name"]),
        price_yuan=float(row["price_yuan"]) if row.get("price_yuan") is not None else None,
        tags=[str(t) for t in tags],
        sort_order=int(row.get("sort_order", 0)),
        ocr_confidence=float(row.get("ocr_confidence", 1.0)),
        needs_review=bool(row.get("needs_review", False)),
        review_reason=row.get("review_reason"),
        confirm_count=int(row.get("confirm_count", 1)),
        craving_count=int(row.get("craving_count", 0)),
        user_craved=bool(row.get("user_craved", False)),
        source_submission_id=str(row["source_submission_id"]) if row.get("source_submission_id") else None,
        last_editor_nickname=str(row["last_editor_nickname"]) if row.get("last_editor_nickname") else None,
        updated_at=str(row["updated_at"]),
    )


def map_submission(row: dict[str, Any]) -> SubmissionSummaryDTO:
    bd_raw = safe_json_loads(row.get("clarity_breakdown_json"), {})
    breakdown = ClarityBreakdown(
        resolution=float(bd_raw.get("resolution", 0.0)),
        sharpness=float(bd_raw.get("sharpness", 0.0)),
        gradient=float(bd_raw.get("gradient", 0.0)),
        contrast=float(bd_raw.get("contrast", 0.0)),
        exposure=float(bd_raw.get("exposure", 0.0)),
        glare_ratio=float(bd_raw.get("glareRatio", bd_raw.get("glare_ratio", 0.0))),
        tips=[str(t) for t in (bd_raw.get("tips") or [])],
    )
    uploader = UploaderBriefDTO(
        id=str(row["user_id"]),
        nickname=str(row.get("uploader_nickname") or "同事"),
        avatar_type=str(row.get("uploader_avatar_type") or "preset"),  # type: ignore[arg-type]
        avatar_value=str(row.get("uploader_avatar_value") or "chef-blue"),
    )
    return SubmissionSummaryDTO(
        id=str(row["id"]),
        week_key=str(row["week_key"]),
        meal_slot=str(row["meal_slot"]),  # type: ignore[arg-type]
        status=str(row["status"]),  # type: ignore[arg-type]
        uploader=uploader,
        original_url=to_upload_url(str(row["original_path"])),
        cropped_url=to_upload_url(str(row["cropped_path"])),
        thumb_url=to_upload_url(str(row["thumb_path"])),
        width=max(1, int(row.get("width", 1))),
        height=max(1, int(row.get("height", 1))),
        clarity_score=float(row.get("clarity_score", 0.0)),
        clarity_grade=str(row.get("clarity_grade", "fair")),  # type: ignore[arg-type]
        clarity_breakdown=breakdown,
        ocr_confidence=float(row.get("ocr_confidence", 0.0)),
        parsed_title=row.get("parsed_title"),
        parsed_date_range=row.get("parsed_date_range"),
        is_canonical=bool(row.get("is_canonical", False)),
        is_marked_incomplete=bool(row.get("is_marked_incomplete", False)),
        points_awarded=int(row.get("points_awarded", 0)),
        created_at=str(row["created_at"]),
        confirmed_at=str(row["confirmed_at"]) if row.get("confirmed_at") else None,
    )


def map_revision(row: dict[str, Any]) -> MenuRevisionDTO:
    diff_raw = safe_json_loads(row.get("diff_summary_json"), {})
    if not isinstance(diff_raw, dict):
        diff_raw = {}
    user = UploaderBriefDTO(
        id=str(row["user_id"]),
        nickname=str(row.get("user_nickname") or "同事"),
        avatar_type=str(row.get("user_avatar_type") or "preset"),  # type: ignore[arg-type]
        avatar_value=str(row.get("user_avatar_value") or "chef-blue"),
    )
    return MenuRevisionDTO(
        id=str(row["id"]),
        week_key=str(row["week_key"]),
        meal_slot=str(row["meal_slot"]),  # type: ignore[arg-type]
        user=user,
        submission_id=str(row["submission_id"]) if row.get("submission_id") else None,
        action_type=str(row["action_type"]),
        diff_summary=diff_raw,
        note=row.get("note"),
        points_awarded=int(row.get("points_awarded", 0)),
        created_at=str(row["created_at"]),
    )
