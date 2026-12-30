"""Core canteen business services: users, menus, atomic submission analyze/confirm, rollback, cravings & leaderboard."""

from __future__ import annotations

import json
import secrets
from typing import Any

import cv2
import numpy as np

from app.config import BADGE_DEFINITIONS, MEAL_SLOTS, Settings, get_settings
from app.db.database import Database, get_database
from app.db.repositories import (
    DishRepository,
    LeaderboardRepository,
    LedgerAndBadgeRepository,
    MenuRepository,
    SubmissionRepository,
    UserRepository,
)
from app.db.week_utils import get_week_context, office_date_str
from app.schemas import (
    BadgeInfoDTO,
    CanonicalRollbackRequest,
    CanonicalRollbackResponse,
    CropBox,
    DishCraveResponse,
    DishQuickEditRequest,
    DishQuickEditResponse,
    DuplicateWarningDTO,
    LeaderboardEntryDTO,
    LeaderboardResponse,
    LeaderboardScope,
    MenuSlotDTO,
    MyRankDTO,
    PointsBreakdownItemDTO,
    SlotSubmissionsResponse,
    SubmissionAnalyzeResponse,
    SubmissionConfirmRequest,
    SubmissionConfirmResponse,
    UserBadgeDTO,
    UserDTO,
    UserMeResponse,
    UserProfileUpdateRequest,
    WeekMenuResponse,
    WeekSlotsMap,
)
from app.services.mappers import badge_info, map_dish, map_revision, map_submission, map_user, safe_json_loads
from app.storage.image_store import ImageStore
from app.vision.clarity import score_image_clarity
from app.vision.matcher import (
    compute_dhash,
    compute_sha256,
    compute_visual_similarity,
    dhash_hamming_distance,
)
from app.vision.menu_diff import compute_dish_diff, non_destructive_merge, normalize_dish_name
from app.vision.ocr_engine import get_ocr_engine
from app.vision.table_parser import is_excluded_recurring_dish, parse_menu_image


class ServiceError(Exception):
    """Typed domain error mapped to HTTP status codes in routes."""

    def __init__(self, message: str, *, status_code: int = 400, code: str = "BAD_REQUEST", extra: dict[str, Any] | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.extra = extra or {}


def _load_bgr_from_upload(uploads_root, rel_path: str) -> np.ndarray | None:
    try:
        full_path = uploads_root / rel_path
        if not full_path.is_file():
            return None
        return cv2.imread(str(full_path), cv2.IMREAD_COLOR)
    except Exception:
        return None


def _default_nickname(token: str) -> str:
    return f"食客{token[-2:].upper()}"


def _maybe_unlock_badge(
    conn,
    user_id: str,
    badge_code: str,
    unlocked_list: list[BadgeInfoDTO],
    meta: dict[str, Any] | None = None,
) -> None:
    if LedgerAndBadgeRepository.unlock_badge(
        conn, user_id, badge_code, meta_json=json.dumps(meta or {}, ensure_ascii=False)
    ):
        unlocked_list.append(badge_info(badge_code))


class CanteenService:
    """Unified service facade for FastAPI routes."""

    def __init__(
        self,
        *,
        settings: Settings | None = None,
        db: Database | None = None,
        store: ImageStore | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.db = db or get_database(settings=self.settings)
        self.store = store or ImageStore(settings=self.settings)

    # ---------- Users ----------

    def get_or_create_user(self, client_token: str | None) -> UserMeResponse:
        token = (client_token or "").strip()
        if not token or len(token) < 8:
            token = secrets.token_urlsafe(24)
        with self.db.immediate_transaction() as conn:
            row, _ = UserRepository.get_or_create_by_token(
                conn,
                token,
                default_nickname=_default_nickname(token),
                avatar_type="preset",
                avatar_value="chef-blue",
            )
            badges = LedgerAndBadgeRepository.list_user_badges(conn, str(row["id"]))
            return UserMeResponse(user=map_user(row, badges), client_token=token)

    def require_user(self, conn, client_token: str | None) -> dict[str, Any]:
        token = (client_token or "").strip()
        if not token or len(token) < 8:
            token = secrets.token_urlsafe(24)
        row, _ = UserRepository.get_or_create_by_token(
            conn,
            token,
            default_nickname=_default_nickname(token),
            avatar_type="preset",
            avatar_value="chef-blue",
        )
        return row

    def update_user_profile(self, client_token: str | None, payload: UserProfileUpdateRequest) -> UserDTO:
        with self.db.immediate_transaction() as conn:
            user = self.require_user(conn, client_token)
            updated = UserRepository.update_profile(
                conn,
                str(user["id"]),
                nickname=payload.nickname,
                avatar_type=payload.avatar_type,
                avatar_value=payload.avatar_value,
            )
            assert updated is not None
            badges = LedgerAndBadgeRepository.list_user_badges(conn, str(updated["id"]))
            return map_user(updated, badges)

    def upload_user_avatar(
        self,
        client_token: str | None,
        raw_bytes: bytes,
        crop_box: CropBox | None = None,
    ) -> UserDTO:
        stored = self.store.save_avatar_image(raw_bytes, crop_box=crop_box)
        with self.db.immediate_transaction() as conn:
            user = self.require_user(conn, client_token)
            updated = UserRepository.update_profile(
                conn,
                str(user["id"]),
                avatar_type="upload",
                avatar_value=stored.public_url,
            )
            assert updated is not None
            badges = LedgerAndBadgeRepository.list_user_badges(conn, str(updated["id"]))
            return map_user(updated, badges)

    # ---------- Menus ----------

    def get_week_menu(self, week_key: str | None, client_token: str | None) -> WeekMenuResponse:
        from datetime import date
        from app.db.week_utils import current_week_key, next_week_key, week_bounds

        ctx = get_week_context(week_key)
        cur_wk = current_week_key()
        cur_mon, _ = week_bounds(cur_wk)
        tgt_mon, _ = week_bounds(ctx.week_key)
        week_offset = (tgt_mon - cur_mon).days // 7

        if week_offset < -self.settings.max_past_weeks:
            raise ServiceError(
                f"仅支持查看近 {self.settings.max_past_weeks} 周内的历史菜单",
                status_code=403,
                code="WEEK_OUT_OF_RANGE",
            )

        next_wk = next_week_key(ctx.week_key)
        voter_key = (client_token or "").strip() or None
        with self.db.read_connection() as conn:
            slots_db = MenuRepository.list_slots_for_week(conn, ctx.week_key)
            canonicals = SubmissionRepository.get_canonicals_for_week(conn, ctx.week_key)
            counts = SubmissionRepository.count_confirmed_by_slot_for_week(conn, ctx.week_key)
            revisions_rows = MenuRepository.list_recent_revisions(conn, week_key=ctx.week_key, limit=20)

            next_counts = SubmissionRepository.count_confirmed_by_slot_for_week(conn, next_wk)
            next_week_has_menu = any(v > 0 for v in next_counts.values())
            can_go_prev = week_offset > -self.settings.max_past_weeks
            can_go_next = next_week_has_menu or (week_offset < 0)

            import os
            publish_threshold = max(1, int(os.environ.get("PUBLISH_THRESHOLD", "3")))
            slot_dtos: dict[str, MenuSlotDTO] = {}
            for slot_name in MEAL_SLOTS:
                slot_row = slots_db.get(slot_name)
                canon_row = canonicals.get(slot_name)
                sub_count = counts.get(slot_name, 0)
                is_published = sub_count >= publish_threshold
                dish_rows = (
                    [
                        d
                        for d in DishRepository.list_active_by_slot(
                            conn, ctx.week_key, slot_name, voter_key=voter_key
                        )
                        if not is_excluded_recurring_dish(d.get("category"), d.get("name"))
                    ]
                    if is_published
                    else []
                )
                top_rows = (
                    [
                        d
                        for d in DishRepository.list_top_cravings(
                            conn, ctx.week_key, slot_name, ctx.effective_workday, limit=3, voter_key=voter_key
                        )
                        if not is_excluded_recurring_dish(d.get("category"), d.get("name"))
                    ]
                    if is_published
                    else []
                )
                glare_pending = sum(1 for d in dish_rows if d.get("needs_review"))
                slot_dtos[slot_name] = MenuSlotDTO(
                    meal_slot=slot_name,  # type: ignore[arg-type]
                    has_menu=is_published and (canon_row is not None or len(dish_rows) > 0),
                    sheet_title=slot_row.get("sheet_title") if slot_row else (canon_row.get("parsed_title") if canon_row else None),
                    date_range_text=slot_row.get("date_range_text") if slot_row else (canon_row.get("parsed_date_range") if canon_row else None),
                    canonical_submission=map_submission(canon_row) if (is_published and canon_row) else None,
                    submission_count=sub_count,
                    glare_pending_count=glare_pending,
                    dishes=[map_dish(d) for d in dish_rows],
                    top_cravings_today=[map_dish(d) for d in top_rows],
                )

            return WeekMenuResponse(
                week_key=ctx.week_key,
                week_start_date=ctx.week_start_date,
                week_end_date=ctx.week_end_date,
                label=ctx.label,
                is_current_week=ctx.is_current_week,
                today_day_of_week=ctx.today_day_of_week,
                is_weekend=ctx.is_weekend,
                suggested_meal_slot=ctx.suggested_meal_slot,
                is_demo=False,
                can_go_prev=can_go_prev,
                can_go_next=can_go_next,
                next_week_has_menu=next_week_has_menu,
                slots=WeekSlotsMap(
                    breakfast=slot_dtos["breakfast"],
                    lunch=slot_dtos["lunch"],
                    dinner=slot_dtos["dinner"],
                ),
                recent_revisions=[map_revision(r) for r in revisions_rows],
            )

    def list_slot_submissions(self, week_key: str, meal_slot: str) -> SlotSubmissionsResponse:
        with self.db.read_connection() as conn:
            rows = SubmissionRepository.list_confirmed_by_slot(conn, week_key, meal_slot)
            return SlotSubmissionsResponse(
                week_key=week_key,
                meal_slot=meal_slot,  # type: ignore[arg-type]
                submissions=[map_submission(r) for r in rows],
            )

    # ---------- Submissions ----------

    def analyze_submission(
        self,
        *,
        client_token: str | None,
        raw_bytes: bytes,
        meal_slot: str,
        week_key: str | None = None,
        crop_box: CropBox | None = None,
    ) -> SubmissionAnalyzeResponse:
        ctx = get_week_context(week_key)
        sha = compute_sha256(raw_bytes)

        # Exact SHA-256 duplicate & 5-submission consensus cap checks before heavy OCR
        max_per_slot = 5
        with self.db.read_connection() as conn:
            slot_counts = SubmissionRepository.count_confirmed_by_slot_for_week(conn, ctx.week_key)
            if slot_counts.get(meal_slot, 0) >= max_per_slot:
                raise ServiceError(
                    "本期餐单已有 5 位同事共同校对完成，足够清晰可靠啦，无需重复上传",
                    status_code=409,
                    code="SLOT_CONVERGED",
                )
            existing = SubmissionRepository.find_confirmed_by_sha256(conn, ctx.week_key, meal_slot, sha)
            if existing is not None:
                raise ServiceError(
                    "该照片已上传过，无需重复上传",
                    status_code=409,
                    code="EXACT_DUPLICATE",
                    extra={"existingSubmissionId": str(existing["id"])},
                )

        stored = self.store.save_menu_images(raw_bytes, crop_box=crop_box)
        img_rgb = np.array(stored.cropped_rgb)
        img_bgr = cv2.cvtColor(img_rgb, cv2.COLOR_RGB2BGR)

        clarity = score_image_clarity(img_bgr)
        dhash = compute_dhash(img_bgr)

        ocr_engine = get_ocr_engine()
        parsed = parse_menu_image(img_bgr, meal_slot, ocr_engine)

        # Strict anti-vandalism & authenticity check: reject clothes/scenery/non-menu photos
        import os as _os
        import re as _re_check

        min_dishes = int(_os.environ.get("MIN_DISHES_FOR_VALID_MENU", "5"))
        if min_dishes > 0:
            raw_texts = [
                str(parsed.title or ""),
                str(parsed.date_range_text or ""),
                *[str(d.category or "") for d in parsed.parsed_dishes],
                *[str(d.name or "") for d in parsed.parsed_dishes],
                *[str(getattr(b, "text", "") or "") for b in (parsed.raw_boxes or [])],
            ]
            joined = " ".join(raw_texts)
            total_chars = len(_re_check.sub(r"\s+", "", joined))

            weekday_hits = sum(
                1
                for tokens in (("周一", "星期一"), ("周二", "星期二"), ("周三", "星期三"), ("周四", "星期四"), ("周五", "星期五"))
                if any(t in joined for t in tokens)
            )
            has_weekdays = weekday_hits >= 2
            has_menu_title = any(
                kw in joined for kw in ("菜单", "食谱", "餐单", "餐厅", "食堂", "自助", "晚餐", "午餐")
            )
            cat_hits = sum(
                1
                for kw in ("热菜", "凉菜", "汤粥", "主食", "小吃", "铁板", "麻辣烫", "面点")
                if kw in joined
            )
            has_categories = cat_hits >= 2
            has_date = bool(_re_check.search(r"\d{1,2}\s*月\s*\d{1,2}", joined))
            signal_score = int(has_weekdays) + int(has_menu_title) + int(has_categories) + int(has_date)

            if (
                total_chars < 16
                or len(parsed.parsed_dishes) < min_dishes
                or parsed.ocr_confidence < 0.45
                or signal_score < 2
            ):
                raise ServiceError(
                    "未检测到有效的食堂菜单内容（需包含菜品文字、星期或日期等特征），本次上传已忽略，不计入次数与积分。",
                    status_code=422,
                    code="INVALID_MENU_IMAGE",
                )

        # Reject photos whose OCR-detected date range clearly belongs to another week
        if parsed.date_range_text:
            import re as _re
            from datetime import date as _date, timedelta as _td

            md_matches = _re.findall(r"(\d{1,2})\s*月\s*(\d{1,2})\s*日?", parsed.date_range_text)
            if md_matches:
                try:
                    w_start = _date.fromisoformat(ctx.week_start_date)
                    w_end = _date.fromisoformat(ctx.week_end_date)
                    valid_any = False
                    for m_str, d_str in md_matches[:2]:
                        mm, dd = int(m_str), int(d_str)
                        if 1 <= mm <= 12 and 1 <= dd <= 31:
                            for yr in (w_start.year, w_end.year):
                                try:
                                    cand = _date(yr, mm, dd)
                                    if (w_start - _td(days=2)) <= cand <= (w_end + _td(days=2)):
                                        valid_any = True
                                except ValueError:
                                    pass
                    if not valid_any:
                        raise ServiceError(
                            f"识别到图片日期为「{parsed.date_range_text}」，与当前所选周期「{ctx.label}」不符，已拦截以防误传历史菜单。请先切换顶部周次后再上传。",
                            status_code=422,
                            code="DATE_MISMATCH",
                        )
                except ServiceError:
                    raise
                except Exception:
                    pass

        # Check near-duplicate via dHash, visual similarity & dish-level diff against canonical
        duplicate_warning: DuplicateWarningDTO | None = None
        is_near_dup = False
        dup_of_id: str | None = None
        min_dhash_dist: int | None = None
        visual_match_score = 0.0
        current_canon_row: dict[str, Any] | None = None
        canonical_dishes: list[dict[str, Any]] = []

        with self.db.read_connection() as conn:
            hashes = SubmissionRepository.list_confirmed_hashes_by_slot(conn, ctx.week_key, meal_slot)
            for h_row in hashes:
                dist = dhash_hamming_distance(dhash, str(h_row["dhash"]))
                if min_dhash_dist is None or dist < min_dhash_dist:
                    min_dhash_dist = dist
                if dist <= self.settings.dhash_near_duplicate_threshold and not is_near_dup:
                    is_near_dup = True
                    dup_of_id = str(h_row["id"])
                    duplicate_warning = DuplicateWarningDTO(
                        type="near_duplicate",
                        matched_submission_id=dup_of_id,
                        hamming_distance=dist,
                        message="检测到与已有照片高度相似（疑似复传或压缩图），不重复发放上传分，仍可参与菜品核对赚分。",
                    )
            current_canon_row = SubmissionRepository.get_canonical(conn, ctx.week_key, meal_slot)
            canonical_dishes = DishRepository.list_active_by_slot(conn, ctx.week_key, meal_slot)

        if current_canon_row is not None:
            canon_bgr = _load_bgr_from_upload(self.store.uploads_root, str(current_canon_row["cropped_path"]))
            if canon_bgr is not None:
                visual_match_score = compute_visual_similarity(
                    img_bgr, canon_bgr, size=self.settings.visual_similarity_size
                )

        diff_result = compute_dish_diff(
            canonical_dishes,
            [d.model_dump(by_alias=False) for d in parsed.parsed_dishes],
        )

        will_upgrade = False
        if current_canon_row is None:
            will_upgrade = True
        elif not is_near_dup and clarity.score > float(current_canon_row["clarity_score"]) + self.settings.clarity_upgrade_delta:
            will_upgrade = True

        breakdown_json = json.dumps(clarity.breakdown.model_dump(by_alias=True), ensure_ascii=False)
        parsed_items_json = json.dumps([d.model_dump(by_alias=True) for d in parsed.parsed_dishes], ensure_ascii=False)
        glare_cells_json = json.dumps([g.model_dump(by_alias=True) for g in parsed.glare_cells], ensure_ascii=False)
        diff_json = json.dumps(diff_result.summary.model_dump(by_alias=True), ensure_ascii=False)
        crop_json = json.dumps(crop_box.model_dump(), ensure_ascii=False) if crop_box else None

        with self.db.immediate_transaction() as conn:
            user = self.require_user(conn, client_token)
            draft_row = SubmissionRepository.create_draft(
                conn,
                week_key=ctx.week_key,
                meal_slot=meal_slot,
                user_id=str(user["id"]),
                original_path=stored.original_path,
                cropped_path=stored.cropped_path,
                thumb_path=stored.thumb_path,
                crop_box_json=crop_json,
                sha256=sha,
                dhash=dhash,
                width=stored.width,
                height=stored.height,
                file_size=stored.file_size,
                clarity_score=clarity.score,
                clarity_breakdown_json=breakdown_json,
                clarity_grade=clarity.grade,
                ocr_confidence=parsed.ocr_confidence,
                parsed_title=parsed.title,
                parsed_date_range=parsed.date_range_text,
                parsed_items_json=parsed_items_json,
                glare_cells_json=glare_cells_json,
                visual_match_score=visual_match_score,
                item_match_ratio=diff_result.item_match_ratio,
                diff_summary_json=diff_json,
                is_near_duplicate=is_near_dup,
                duplicate_of_submission_id=dup_of_id,
                dhash_distance=min_dhash_dist,
            )

        return SubmissionAnalyzeResponse(
            draft_id=str(draft_row["id"]),
            week_key=ctx.week_key,
            meal_slot=meal_slot,  # type: ignore[arg-type]
            submission=map_submission(draft_row),
            duplicate_warning=duplicate_warning,
            low_res_tip=stored.low_res_tip,
            will_upgrade_canonical=will_upgrade,
            current_canonical=map_submission(current_canon_row) if current_canon_row else None,
            visual_match_score=visual_match_score,
            parsed_dishes=parsed.parsed_dishes,
            glare_cells=parsed.glare_cells,
            diff_summary=diff_result.summary,
        )

    def confirm_submission(
        self,
        *,
        client_token: str | None,
        draft_id: str,
        payload: SubmissionConfirmRequest,
    ) -> SubmissionConfirmResponse:
        points_breakdown: list[PointsBreakdownItemDTO] = []
        new_badges: list[BadgeInfoDTO] = []
        today_str = office_date_str()

        with self.db.immediate_transaction() as conn:
            user = self.require_user(conn, client_token)
            user_id = str(user["id"])

            draft = SubmissionRepository.get_by_id(conn, draft_id)
            if draft is None:
                raise ServiceError("未找到对应的识别草稿", status_code=404, code="NOT_FOUND")
            if str(draft["user_id"]) != user_id:
                raise ServiceError("无权提交他人的识别草稿", status_code=403, code="FORBIDDEN")
            if draft["status"] == "confirmed":
                raise ServiceError("该草稿已发布，请勿重复提交", status_code=409, code="ALREADY_CONFIRMED")

            week_key = str(draft["week_key"])
            meal_slot = str(draft["meal_slot"])
            sha = str(draft["sha256"])

            # Re-check SHA-256 race inside BEGIN IMMEDIATE
            dup = SubmissionRepository.find_confirmed_by_sha256(conn, week_key, meal_slot, sha, exclude_id=draft_id)
            if dup is not None:
                raise ServiceError(
                    "该照片已上传过，无需重复上传",
                    status_code=409,
                    code="EXACT_DUPLICATE",
                    extra={"existingSubmissionId": str(dup["id"])},
                )

            current_canon = SubmissionRepository.get_canonical(conn, week_key, meal_slot)
            previous_clarity = float(current_canon["clarity_score"]) if current_canon else None
            is_near_dup = bool(draft.get("is_near_duplicate", False))
            draft_clarity = float(draft["clarity_score"])

            def _award(reason_code: str, label: str, pts: int, idem_key: str) -> int:
                if pts <= 0:
                    return 0
                if LedgerAndBadgeRepository.award_points(
                    conn,
                    user_id=user_id,
                    week_key=week_key,
                    meal_slot=meal_slot,
                    submission_id=draft_id,
                    reason_code=reason_code,
                    points=pts,
                    idempotency_key=idem_key,
                ):
                    points_breakdown.append(PointsBreakdownItemDTO(reason_code=reason_code, label=label, points=pts))  # type: ignore[arg-type]
                    return pts
                return 0

            total_points = 0
            canonical_upgraded = False
            glare_fills_delta = 0
            corrections_delta = 0
            verifications_delta = 0
            canonical_wins_delta = 0

            sheet_title = payload.sheet_title or draft.get("parsed_title")
            date_range_text = payload.date_range_text or draft.get("parsed_date_range")

            if current_canon is None:
                # Case 1: First upload for slot
                canonical_upgraded = True
                canonical_wins_delta = 1
                total_points += _award(
                    "FIRST_UPLOAD",
                    "周一抢沙发首发",
                    self.settings.points_first_upload,
                    f"first:{week_key}:{meal_slot}",
                )
                _maybe_unlock_badge(conn, user_id, "first_upload_hero", new_badges, {"weekKey": week_key, "mealSlot": meal_slot})
                if draft_clarity >= self.settings.clarity_ultra_bonus_threshold:
                    total_points += _award(
                        "ULTRA_HD_BONUS",
                        "极清画质奖励（≥90分）",
                        self.settings.points_ultra_hd_bonus,
                        f"ultra:{draft_id}",
                    )
                    _maybe_unlock_badge(conn, user_id, "hd_hunter", new_badges)

                for idx, d_in in enumerate(payload.dishes):
                    if is_excluded_recurring_dish(d_in.category, d_in.name):
                        continue
                    DishRepository.create_dish(
                        conn,
                        week_key=week_key,
                        meal_slot=meal_slot,
                        day_of_week=d_in.day_of_week,
                        category=d_in.category,
                        name=d_in.name,
                        normalized_name=normalize_dish_name(d_in.name),
                        price_yuan=d_in.price_yuan,
                        tags_json=json.dumps(d_in.tags, ensure_ascii=False),
                        sort_order=d_in.sort_order if d_in.sort_order is not None else idx,
                        source_submission_id=draft_id,
                        last_editor_id=user_id,
                        ocr_confidence=1.0 if not d_in.needs_review else 0.5,
                        needs_review=d_in.needs_review,
                        review_reason=d_in.review_reason,
                        initial_confirmer_user_id=user_id,
                    )

                confirmed_sub = SubmissionRepository.mark_confirmed(
                    conn,
                    draft_id,
                    is_canonical=True,
                    points_awarded=total_points,
                    parsed_title=sheet_title,
                    parsed_date_range=date_range_text,
                )
                MenuRepository.upsert_slot(
                    conn,
                    week_key=week_key,
                    meal_slot=meal_slot,
                    sheet_title=sheet_title,
                    date_range_text=date_range_text,
                    canonical_submission_id=draft_id,
                    canonical_clarity_score=draft_clarity,
                )
                action_type = "first_upload"
            else:
                # Case 2: Existing canonical — non-destructive merge
                should_upgrade = (
                    not is_near_dup
                    and draft_clarity > float(current_canon["clarity_score"]) + self.settings.clarity_upgrade_delta
                )
                if should_upgrade:
                    canonical_upgraded = True
                    canonical_wins_delta = 1
                    SubmissionRepository.demote_canonical(conn, week_key, meal_slot, mark_incomplete=False)
                    total_points += _award(
                        "CLARITY_UPGRADE",
                        "画质超越刷新基准",
                        self.settings.points_clarity_upgrade,
                        f"upgrade:{draft_id}",
                    )
                    if draft_clarity >= self.settings.clarity_ultra_bonus_threshold:
                        total_points += _award(
                            "ULTRA_HD_BONUS",
                            "极清画质奖励（≥90分）",
                            self.settings.points_ultra_hd_bonus,
                            f"ultra:{draft_id}",
                        )
                    _maybe_unlock_badge(conn, user_id, "hd_hunter", new_badges)
                elif not is_near_dup:
                    total_points += _award(
                        "COMPARE_UPLOAD",
                        "双图比对贡献",
                        self.settings.points_compare_upload,
                        f"compare:{draft_id}",
                    )
                    _maybe_unlock_badge(conn, user_id, "dual_verifier", new_badges)

                existing_dishes = DishRepository.list_active_by_slot(conn, week_key, meal_slot)
                if payload.apply_diff_mode == "merge" and payload.dishes:
                    plan = non_destructive_merge(
                        existing_dishes,
                        [d.model_dump() for d in payload.dishes],
                    )
                    for item in plan.to_update:
                        DishRepository.update_dish(
                            conn,
                            item["id"],
                            category=item["category"],
                            name=item["name"],
                            normalized_name=item["normalized_name"],
                            price_yuan=item["price_yuan"],
                            tags_json=json.dumps(item["tags"], ensure_ascii=False),
                            needs_review=item["needs_review"],
                            review_reason=item["review_reason"],
                            source_submission_id=draft_id,
                            last_editor_id=user_id,
                        )
                        DishRepository.add_confirmation(conn, item["id"], user_id, submission_id=draft_id)
                        if item.get("is_glare_fill"):
                            glare_fills_delta += 1
                        else:
                            corrections_delta += 1

                    for item in plan.to_insert:
                        DishRepository.create_dish(
                            conn,
                            week_key=week_key,
                            meal_slot=meal_slot,
                            day_of_week=item["day_of_week"],
                            category=item["category"],
                            name=item["name"],
                            normalized_name=item["normalized_name"],
                            price_yuan=item["price_yuan"],
                            tags_json=json.dumps(item["tags"], ensure_ascii=False),
                            sort_order=item["sort_order"],
                            source_submission_id=draft_id,
                            last_editor_id=user_id,
                            ocr_confidence=1.0 if not item["needs_review"] else 0.5,
                            needs_review=item["needs_review"],
                            review_reason=item["review_reason"],
                            initial_confirmer_user_id=user_id,
                        )
                        corrections_delta += 1

                    if plan.confirmed_ids:
                        DishRepository.add_confirmations_bulk(conn, plan.confirmed_ids, user_id, submission_id=draft_id)

                if payload.confirmed_dish_ids:
                    DishRepository.add_confirmations_bulk(conn, payload.confirmed_dish_ids, user_id, submission_id=draft_id)

                if glare_fills_delta > 0:
                    total_points += _award(
                        "GLARE_FILL",
                        f"反光格补盲（{glare_fills_delta}格）",
                        glare_fills_delta * self.settings.points_glare_fill,
                        f"glare:{draft_id}",
                    )
                    _maybe_unlock_badge(conn, user_id, "fog_breaker", new_badges)

                if corrections_delta > 0:
                    used = LedgerAndBadgeRepository.sum_points_for_cap(
                        conn, user_id=user_id, week_key=week_key, meal_slot=meal_slot, reason_code="DISH_EDIT"
                    )
                    remaining = max(0, self.settings.points_dish_edit_sheet_cap - used)
                    edit_pts = min(remaining, corrections_delta * self.settings.points_dish_edit)
                    if edit_pts > 0:
                        total_points += _award(
                            "DISH_EDIT",
                            f"菜品纠错补充（{corrections_delta}项）",
                            edit_pts,
                            f"edit:{draft_id}",
                        )
                        _maybe_unlock_badge(conn, user_id, "eagle_proofreader", new_badges)

                # Daily cross-verify bonus once per user per (week_key, meal_slot) per day
                if payload.confirmed_dish_ids or payload.apply_diff_mode == "confirm_only":
                    cv_pts = _award(
                        "CROSS_VERIFY",
                        "整表交叉核对确认",
                        self.settings.points_cross_verify,
                        f"verify:{user_id}:{week_key}:{meal_slot}:{today_str}",
                    )
                    if cv_pts > 0:
                        total_points += cv_pts
                        verifications_delta += 1

                confirmed_sub = SubmissionRepository.mark_confirmed(
                    conn,
                    draft_id,
                    is_canonical=canonical_upgraded,
                    points_awarded=total_points,
                    parsed_title=sheet_title,
                    parsed_date_range=date_range_text,
                )
                if canonical_upgraded:
                    MenuRepository.upsert_slot(
                        conn,
                        week_key=week_key,
                        meal_slot=meal_slot,
                        sheet_title=sheet_title,
                        date_range_text=date_range_text,
                        canonical_submission_id=draft_id,
                        canonical_clarity_score=draft_clarity,
                    )
                action_type = "clarity_upgrade" if canonical_upgraded else "compare_verify"

            updated_user = UserRepository.increment_stats(
                conn,
                user_id,
                uploads_delta=0 if is_near_dup else 1,
                canonical_wins_delta=canonical_wins_delta,
                glare_fills_delta=glare_fills_delta,
                corrections_delta=corrections_delta,
                verifications_delta=verifications_delta,
            )
            assert updated_user is not None
            if int(updated_user.get("verifications_count", 0)) >= self.settings.badge_guardian_min_verifications:
                _maybe_unlock_badge(conn, user_id, "canteen_guardian", new_badges)

            MenuRepository.create_revision(
                conn,
                week_key=week_key,
                meal_slot=meal_slot,
                user_id=user_id,
                submission_id=draft_id,
                action_type=action_type,
                diff_summary_json=json.dumps(
                    {
                        "canonicalUpgraded": canonical_upgraded,
                        "glareFills": glare_fills_delta,
                        "corrections": corrections_delta,
                        "nearDuplicate": is_near_dup,
                    },
                    ensure_ascii=False,
                ),
                note=payload.note,
                points_awarded=total_points,
            )
            badges = LedgerAndBadgeRepository.list_user_badges(conn, user_id)

        assert confirmed_sub is not None
        return SubmissionConfirmResponse(
            submission=map_submission(confirmed_sub),
            canonical_upgraded=canonical_upgraded,
            previous_clarity_score=previous_clarity,
            points_breakdown=points_breakdown,
            total_points_awarded=total_points,
            new_badges=new_badges,
            user=map_user(updated_user, badges),
        )

    # ---------- Rollback ----------

    def rollback_canonical(
        self,
        *,
        client_token: str | None,
        week_key: str,
        meal_slot: str,
        submission_id: str,
        payload: CanonicalRollbackRequest,
    ) -> CanonicalRollbackResponse:
        with self.db.immediate_transaction() as conn:
            user = self.require_user(conn, client_token)
            try:
                promoted, previous = SubmissionRepository.promote_canonical(
                    conn,
                    week_key,
                    meal_slot,
                    submission_id,
                    mark_previous_incomplete=payload.mark_previous_incomplete,
                )
            except ValueError as exc:
                raise ServiceError(str(exc), status_code=404, code="NOT_FOUND") from exc

            MenuRepository.create_revision(
                conn,
                week_key=week_key,
                meal_slot=meal_slot,
                user_id=str(user["id"]),
                submission_id=submission_id,
                action_type="canonical_rollback",
                diff_summary_json=json.dumps(
                    {
                        "previousCanonicalId": str(previous["id"]) if previous else None,
                        "markedIncomplete": payload.mark_previous_incomplete,
                    },
                    ensure_ascii=False,
                ),
                note=payload.reason or "切换历史基准版本",
                points_awarded=0,
            )
            all_subs = SubmissionRepository.list_confirmed_by_slot(conn, week_key, meal_slot)

        return CanonicalRollbackResponse(
            canonical_submission=map_submission(promoted),
            submissions=[map_submission(s) for s in all_subs],
        )

    # ---------- Dishes ----------

    def toggle_craving(self, *, client_token: str | None, dish_id: str) -> DishCraveResponse:
        voter_key = (client_token or "").strip() or "anonymous"
        with self.db.immediate_transaction() as conn:
            res = DishRepository.toggle_craving(conn, dish_id, voter_key)
            if res is None:
                raise ServiceError("菜品不存在", status_code=404, code="NOT_FOUND")
            top_rows = DishRepository.list_top_cravings(
                conn,
                res["week_key"],
                res["meal_slot"],
                res["day_of_week"],
                limit=3,
                voter_key=voter_key,
            )
        return DishCraveResponse(
            dish_id=res["dish_id"],
            craving_count=res["craving_count"],
            user_craved=res["user_craved"],
            top_cravings_today=[map_dish(r) for r in top_rows],
        )

    def quick_edit_dish(
        self,
        *,
        client_token: str | None,
        dish_id: str,
        payload: DishQuickEditRequest,
    ) -> DishQuickEditResponse:
        points_awarded = 0
        today_str = office_date_str()
        new_badges: list[BadgeInfoDTO] = []

        with self.db.immediate_transaction() as conn:
            user = self.require_user(conn, client_token)
            user_id = str(user["id"])
            existing = DishRepository.get_by_id(conn, dish_id, voter_key=user_id)
            if existing is None:
                raise ServiceError("菜品不存在", status_code=404, code="NOT_FOUND")

            week_key = str(existing["week_key"])
            meal_slot = str(existing["meal_slot"])

            if payload.confirm_only:
                added = DishRepository.add_confirmation(conn, dish_id, user_id)
                if added:
                    if LedgerAndBadgeRepository.award_points(
                        conn,
                        user_id=user_id,
                        week_key=week_key,
                        meal_slot=meal_slot,
                        submission_id=None,
                        reason_code="CROSS_VERIFY",
                        points=self.settings.points_cross_verify,
                        idempotency_key=f"verify:{user_id}:{week_key}:{meal_slot}:{today_str}",
                    ):
                        points_awarded = self.settings.points_cross_verify
                        UserRepository.increment_stats(conn, user_id, verifications_delta=1)
                updated_dish = DishRepository.get_by_id(conn, dish_id, voter_key=user_id)
            else:
                new_name = payload.name if payload.name is not None else str(existing["name"])
                new_norm = normalize_dish_name(new_name)
                old_norm = normalize_dish_name(str(existing["name"]))
                new_cat = payload.category if payload.category is not None else str(existing["category"])
                new_price = None if payload.clear_price else (
                    payload.price_yuan if payload.price_yuan is not None else existing.get("price_yuan")
                )
                was_review = bool(existing.get("needs_review", False))
                changed = (
                    new_norm != old_norm
                    or new_cat != str(existing["category"])
                    or new_price != existing.get("price_yuan")
                    or was_review
                )
                updated_dish = DishRepository.update_dish(
                    conn,
                    dish_id,
                    name=new_name,
                    normalized_name=new_norm,
                    category=new_cat,
                    price_yuan=new_price,
                    needs_review=False,
                    review_reason=None,
                    last_editor_id=user_id,
                )
                DishRepository.add_confirmation(conn, dish_id, user_id)
                if changed:
                    if was_review:
                        if LedgerAndBadgeRepository.award_points(
                            conn,
                            user_id=user_id,
                            week_key=week_key,
                            meal_slot=meal_slot,
                            submission_id=None,
                            reason_code="GLARE_FILL",
                            points=self.settings.points_glare_fill,
                            idempotency_key=f"glare-dish:{user_id}:{dish_id}:{new_norm}",
                        ):
                            points_awarded = self.settings.points_glare_fill
                            UserRepository.increment_stats(conn, user_id, glare_fills_delta=1)
                            _maybe_unlock_badge(conn, user_id, "fog_breaker", new_badges)
                    else:
                        used = LedgerAndBadgeRepository.sum_points_for_cap(
                            conn, user_id=user_id, week_key=week_key, meal_slot=meal_slot, reason_code="DISH_EDIT"
                        )
                        if used < self.settings.points_dish_edit_sheet_cap:
                            pts = min(self.settings.points_dish_edit, self.settings.points_dish_edit_sheet_cap - used)
                            if LedgerAndBadgeRepository.award_points(
                                conn,
                                user_id=user_id,
                                week_key=week_key,
                                meal_slot=meal_slot,
                                submission_id=None,
                                reason_code="DISH_EDIT",
                                points=pts,
                                idempotency_key=f"edit-dish:{user_id}:{dish_id}:{new_norm}:{new_price}",
                            ):
                                points_awarded = pts
                                UserRepository.increment_stats(conn, user_id, corrections_delta=1)
                                _maybe_unlock_badge(conn, user_id, "eagle_proofreader", new_badges)

                    MenuRepository.create_revision(
                        conn,
                        week_key=week_key,
                        meal_slot=meal_slot,
                        user_id=user_id,
                        action_type="glare_fill" if was_review else "dish_edit",
                        diff_summary_json=json.dumps({"dishId": dish_id, "oldName": existing["name"], "newName": new_name}, ensure_ascii=False),
                        note=payload.note,
                        points_awarded=points_awarded,
                    )

            refreshed_user = UserRepository.get_by_id(conn, user_id)
            badges = LedgerAndBadgeRepository.list_user_badges(conn, user_id)

        assert updated_dish is not None and refreshed_user is not None
        return DishQuickEditResponse(
            dish=map_dish(updated_dish),
            points_awarded=points_awarded,
            user=map_user(refreshed_user, badges),
        )

    # ---------- Leaderboard ----------

    def get_leaderboard(
        self,
        *,
        scope: LeaderboardScope,
        week_key: str | None,
        client_token: str | None,
    ) -> LeaderboardResponse:
        ctx = get_week_context(week_key)
        target_week = ctx.week_key if scope == "week" else None

        with self.db.read_connection() as conn:
            if scope == "week":
                raw_entries = LeaderboardRepository.get_weekly_leaderboard(conn, ctx.week_key)
            else:
                raw_entries = LeaderboardRepository.get_all_time_leaderboard(conn)

            entries: list[LeaderboardEntryDTO] = []
            for e in raw_entries:
                badges = [
                    UserBadgeDTO(
                        code=str(b["badge_code"]),  # type: ignore[arg-type]
                        name=BADGE_DEFINITIONS.get(str(b["badge_code"]), (str(b["badge_code"]), ""))[0],
                        description=BADGE_DEFINITIONS.get(str(b["badge_code"]), (str(b["badge_code"]), ""))[1],
                        unlocked_at=str(b["unlocked_at"]),
                    )
                    for b in (e.get("badges") or [])
                ]
                entries.append(
                    LeaderboardEntryDTO(
                        rank=int(e["rank"]),
                        user_id=str(e["user_id"]),
                        nickname=str(e["nickname"]),
                        avatar_type=str(e["avatar_type"]),  # type: ignore[arg-type]
                        avatar_value=str(e["avatar_value"]),
                        points=int(e["points"]),
                        total_points=int(e["total_points"]),
                        uploads_count=int(e["uploads_count"]),
                        canonical_wins=int(e["canonical_wins"]),
                        glare_fills_count=int(e["glare_fills_count"]),
                        corrections_count=int(e["corrections_count"]),
                        verifications_count=int(e["verifications_count"]),
                        badges=badges,
                    )
                )

            my_rank: MyRankDTO | None = None
            token = (client_token or "").strip()
            if token:
                me = UserRepository.get_by_token(conn, token)
                if me is not None:
                    mr = LeaderboardRepository.get_user_rank(
                        conn, str(me["id"]), scope=scope, week_key=target_week
                    )
                    if mr is not None:
                        entry_dto = None
                        if mr.get("entry") is not None:
                            me_e = mr["entry"]
                            me_badges = [
                                UserBadgeDTO(
                                    code=str(b["badge_code"]),  # type: ignore[arg-type]
                                    name=BADGE_DEFINITIONS.get(str(b["badge_code"]), (str(b["badge_code"]), ""))[0],
                                    description=BADGE_DEFINITIONS.get(str(b["badge_code"]), (str(b["badge_code"]), ""))[1],
                                    unlocked_at=str(b["unlocked_at"]),
                                )
                                for b in (me_e.get("badges") or [])
                            ]
                            entry_dto = LeaderboardEntryDTO(
                                rank=int(me_e["rank"]),
                                user_id=str(me_e["user_id"]),
                                nickname=str(me_e["nickname"]),
                                avatar_type=str(me_e["avatar_type"]),  # type: ignore[arg-type]
                                avatar_value=str(me_e["avatar_value"]),
                                points=int(me_e["points"]),
                                total_points=int(me_e["total_points"]),
                                uploads_count=int(me_e["uploads_count"]),
                                canonical_wins=int(me_e["canonical_wins"]),
                                glare_fills_count=int(me_e["glare_fills_count"]),
                                corrections_count=int(me_e["corrections_count"]),
                                verifications_count=int(me_e["verifications_count"]),
                                badges=me_badges,
                            )
                        my_rank = MyRankDTO(
                            rank=mr["rank"],
                            points=int(mr["points"]),
                            points_to_next_rank=int(mr["points_to_next_rank"]),
                            entry=entry_dto,
                        )

            activities = LeaderboardRepository.list_recent_activities(conn, week_key=target_week, limit=20)
            return LeaderboardResponse(
                scope=scope,
                week_key=target_week,
                entries=entries,
                my_rank=my_rank,
                recent_activities=[map_revision(a) for a in activities],
            )
