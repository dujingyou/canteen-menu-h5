"""Unit tests for frozen Pydantic v2 wire contracts and validation boundaries."""

from __future__ import annotations

import json
import math

from pydantic import ValidationError
import pytest

from app.schemas import (
    BadgeInfoDTO,
    CanonicalRollbackRequest,
    CanonicalRollbackResponse,
    ClarityBreakdown,
    ConfirmDishInput,
    CropBox,
    DiffEntryDTO,
    DiffSummaryDTO,
    DishCraveResponse,
    DishItemDTO,
    DishQuickEditRequest,
    DishQuickEditResponse,
    DuplicateErrorDetail,
    DuplicateWarningDTO,
    GlareCellDTO,
    HealthResponse,
    LeaderboardEntryDTO,
    LeaderboardResponse,
    MenuRevisionDTO,
    MenuSlotDTO,
    MyRankDTO,
    ParsedDishDTO,
    PointsBreakdownItemDTO,
    SlotSubmissionsResponse,
    SubmissionAnalyzeResponse,
    SubmissionConfirmRequest,
    SubmissionConfirmResponse,
    SubmissionSummaryDTO,
    UploaderBriefDTO,
    UserBadgeDTO,
    UserDTO,
    UserMeResponse,
    UserProfileUpdateRequest,
    UserResponse,
    WeekMenuResponse,
    WeekSlotsMap,
    clarity_grade_for_score,
)


def _sample_uploader() -> UploaderBriefDTO:
    return UploaderBriefDTO(
        id="u-1",
        nickname="小王",
        avatar_type="preset",
        avatar_value="chef-blue",
    )


def _sample_user() -> UserDTO:
    return UserDTO(
        id="u-1",
        nickname="小王",
        avatar_type="preset",
        avatar_value="chef-blue",
        total_points=50,
        uploads_count=1,
        canonical_wins=1,
        glare_fills_count=0,
        corrections_count=0,
        verifications_count=0,
        badges=[
            UserBadgeDTO(
                code="first_upload_hero",
                name="周一抢鲜官",
                description="抢沙发首发本周食堂菜单",
                unlocked_at="2026-12-24T04:00:00Z",
            )
        ],
        created_at="2026-12-24T04:00:00Z",
        updated_at="2026-12-24T04:00:00Z",
    )


def _sample_dish() -> DishItemDTO:
    return DishItemDTO(
        id="d-1",
        week_key="2026-W52",
        meal_slot="dinner",
        day_of_week=1,
        category="凉菜",
        name="木耳拌苦菊",
        price_yuan=5.0,
        tags=["清淡"],
        sort_order=0,
        ocr_confidence=0.88,
        needs_review=False,
        review_reason=None,
        confirm_count=2,
        craving_count=4,
        user_craved=False,
        source_submission_id="s-1",
        last_editor_nickname="小陈",
        updated_at="2026-12-24T04:00:00Z",
    )


def _sample_submission() -> SubmissionSummaryDTO:
    return SubmissionSummaryDTO(
        id="s-1",
        week_key="2026-W52",
        meal_slot="lunch",
        status="confirmed",
        uploader=_sample_uploader(),
        original_url="/uploads/menus/abc_orig.webp",
        cropped_url="/uploads/menus/abc_crop.webp",
        thumb_url="/uploads/menus/abc_thumb.webp",
        width=1180,
        height=910,
        clarity_score=86.4,
        clarity_grade="ultra",
        clarity_breakdown=ClarityBreakdown(
            resolution=80.0,
            sharpness=90.0,
            gradient=85.0,
            contrast=88.0,
            exposure=87.0,
            glare_ratio=0.02,
            tips=[],
        ),
        ocr_confidence=0.81,
        parsed_title="2026年新华保险大厦自助餐单",
        parsed_date_range="12月21日--12月25日",
        is_canonical=True,
        is_marked_incomplete=False,
        points_awarded=50,
        created_at="2026-12-24T04:00:00Z",
        confirmed_at="2026-12-24T04:01:00Z",
    )


def test_clarity_grade_boundaries() -> None:
    assert clarity_grade_for_score(100.0) == "ultra"
    assert clarity_grade_for_score(85.0) == "ultra"
    assert clarity_grade_for_score(84.99) == "hd"
    assert clarity_grade_for_score(70.0) == "hd"
    assert clarity_grade_for_score(69.99) == "fair"
    assert clarity_grade_for_score(55.0) == "fair"
    assert clarity_grade_for_score(54.99) == "blurry"
    assert clarity_grade_for_score(0.0) == "blurry"


def test_all_dto_camelcase_keys_match_project_contract() -> None:
    # HealthResponse
    health = HealthResponse(
        status="ok",
        db_ready=True,
        ocr_ready=True,
        offline_models=["ch_PP-OCRv4_det_infer.onnx"],
        server_time="2026-12-24T04:00:00Z",
        current_week_key="2026-W52",
        current_day_of_week=4,
        suggested_meal_slot="lunch",
    )
    assert set(health.model_dump().keys()) == {
        "status",
        "dbReady",
        "ocrReady",
        "offlineModels",
        "serverTime",
        "currentWeekKey",
        "currentDayOfWeek",
        "suggestedMealSlot",
    }

    # UserMeResponse & UserResponse
    user_me = UserMeResponse(user=_sample_user(), client_token="tok-123")
    dumped_me = user_me.model_dump()
    assert set(dumped_me.keys()) == {"user", "clientToken"}
    assert set(dumped_me["user"].keys()) == {
        "id",
        "nickname",
        "avatarType",
        "avatarValue",
        "totalPoints",
        "uploadsCount",
        "canonicalWins",
        "glareFillsCount",
        "correctionsCount",
        "verificationsCount",
        "badges",
        "createdAt",
        "updatedAt",
    }
    assert set(dumped_me["user"]["badges"][0].keys()) == {
        "code",
        "name",
        "description",
        "unlockedAt",
    }
    assert set(UserResponse(user=_sample_user()).model_dump().keys()) == {"user"}

    # DishItemDTO
    dish_dump = _sample_dish().model_dump()
    assert set(dish_dump.keys()) == {
        "id",
        "weekKey",
        "mealSlot",
        "dayOfWeek",
        "category",
        "name",
        "priceYuan",
        "tags",
        "sortOrder",
        "ocrConfidence",
        "needsReview",
        "reviewReason",
        "confirmCount",
        "cravingCount",
        "userCraved",
        "sourceSubmissionId",
        "lastEditorNickname",
        "updatedAt",
    }

    # SubmissionSummaryDTO
    sub = _sample_submission()
    sub_dump = sub.model_dump()
    assert set(sub_dump.keys()) == {
        "id",
        "weekKey",
        "mealSlot",
        "status",
        "uploader",
        "originalUrl",
        "croppedUrl",
        "thumbUrl",
        "width",
        "height",
        "clarityScore",
        "clarityGrade",
        "clarityBreakdown",
        "ocrConfidence",
        "parsedTitle",
        "parsedDateRange",
        "isCanonical",
        "isMarkedIncomplete",
        "pointsAwarded",
        "createdAt",
        "confirmedAt",
    }
    assert set(sub_dump["clarityBreakdown"].keys()) == {
        "resolution",
        "sharpness",
        "gradient",
        "contrast",
        "exposure",
        "glareRatio",
        "tips",
    }
    assert set(sub_dump["uploader"].keys()) == {"id", "nickname", "avatarType", "avatarValue"}

    # WeekMenuResponse
    rev = MenuRevisionDTO(
        id="r-1",
        week_key="2026-W52",
        meal_slot="lunch",
        user=_sample_uploader(),
        submission_id="s-1",
        action_type="first_upload",
        diff_summary={"added": 10},
        note=None,
        points_awarded=50,
        created_at="2026-12-24T04:01:00Z",
    )
    week_resp = WeekMenuResponse(
        week_key="2026-W52",
        week_start_date="2026-12-21",
        week_end_date="2026-12-25",
        label="12/21\u201312/25",
        is_current_week=True,
        today_day_of_week=4,
        is_weekend=False,
        suggested_meal_slot="lunch",
        slots=WeekSlotsMap(
            breakfast=MenuSlotDTO(meal_slot="breakfast"),
            lunch=MenuSlotDTO(
                meal_slot="lunch",
                has_menu=True,
                sheet_title="2026年新华保险大厦自助餐单",
                date_range_text="12月21日--12月25日",
                canonical_submission=sub,
                submission_count=1,
                glare_pending_count=0,
                dishes=[_sample_dish()],
                top_cravings_today=[_sample_dish()],
            ),
            dinner=MenuSlotDTO(meal_slot="dinner"),
        ),
        recent_revisions=[rev],
    )
    wk_dump = json.loads(week_resp.model_dump_json())
    assert set(wk_dump.keys()) == {
        "weekKey",
        "weekStartDate",
        "weekEndDate",
        "label",
        "isCurrentWeek",
        "todayDayOfWeek",
        "isWeekend",
        "suggestedMealSlot",
        "isDemo",
        "canGoPrev",
        "canGoNext",
        "nextWeekHasMenu",
        "slots",
        "recentRevisions",
    }
    assert set(wk_dump["slots"].keys()) == {"breakfast", "lunch", "dinner"}
    assert set(wk_dump["slots"]["lunch"].keys()) == {
        "mealSlot",
        "hasMenu",
        "sheetTitle",
        "dateRangeText",
        "canonicalSubmission",
        "submissionCount",
        "glarePendingCount",
        "dishes",
        "topCravingsToday",
    }
    assert set(wk_dump["recentRevisions"][0].keys()) == {
        "id",
        "weekKey",
        "mealSlot",
        "user",
        "submissionId",
        "actionType",
        "diffSummary",
        "note",
        "pointsAwarded",
        "createdAt",
    }

    # SlotSubmissionsResponse
    slot_subs = SlotSubmissionsResponse(
        week_key="2026-W52", meal_slot="lunch", submissions=[sub]
    )
    assert set(slot_subs.model_dump().keys()) == {"weekKey", "mealSlot", "submissions"}

    # DuplicateErrorDetail (flat 409 JSON)
    dup_err = DuplicateErrorDetail(
        detail="该照片已上传过，无需重复上传",
        existing_submission_id="s-1",
    )
    assert dup_err.model_dump() == {
        "detail": "该照片已上传过，无需重复上传",
        "code": "EXACT_DUPLICATE",
        "existingSubmissionId": "s-1",
    }

    # SubmissionAnalyzeResponse
    analyze = SubmissionAnalyzeResponse(
        draft_id="s-draft",
        week_key="2026-W52",
        meal_slot="lunch",
        submission=sub,
        duplicate_warning=DuplicateWarningDTO(
            matched_submission_id="s-1",
            hamming_distance=3,
            message="疑似重复照片",
        ),
        low_res_tip=None,
        will_upgrade_canonical=False,
        current_canonical=sub,
        visual_match_score=92.5,
        parsed_dishes=[
            ParsedDishDTO(
                temp_id="d1",
                day_of_week=1,
                category="热菜",
                name="香辣羊小腿",
                price_yuan=None,
                ocr_confidence=0.82,
            )
        ],
        glare_cells=[
            GlareCellDTO(
                day_of_week=1,
                category="小吃",
                reason="glare",
                ocr_confidence=0.45,
            )
        ],
        diff_summary=DiffSummaryDTO(
            glare_filled=[
                DiffEntryDTO(
                    day_of_week=1,
                    category="小吃",
                    existing_dish_id="d-9",
                    old_name="??",
                    new_name="红糖糍粑",
                    was_needs_review=True,
                )
            ]
        ),
    )
    an_dump = analyze.model_dump()
    assert set(an_dump.keys()) == {
        "draftId",
        "weekKey",
        "mealSlot",
        "submission",
        "duplicateWarning",
        "lowResTip",
        "willUpgradeCanonical",
        "currentCanonical",
        "visualMatchScore",
        "parsedDishes",
        "glareCells",
        "diffSummary",
    }
    assert set(an_dump["diffSummary"].keys()) == {
        "added",
        "modified",
        "removed",
        "confirmed",
        "glareFilled",
    }

    # SubmissionConfirmResponse
    confirm_resp = SubmissionConfirmResponse(
        submission=sub,
        canonical_upgraded=True,
        previous_clarity_score=71.0,
        points_breakdown=[
            PointsBreakdownItemDTO(reason_code="CLARITY_UPGRADE", label="更清基准图升级", points=30)
        ],
        total_points_awarded=30,
        new_badges=[
            BadgeInfoDTO(code="hd_hunter", name="高清猎手", description="清晰度>=90")
        ],
        user=_sample_user(),
    )
    assert set(confirm_resp.model_dump().keys()) == {
        "submission",
        "canonicalUpgraded",
        "previousClarityScore",
        "pointsBreakdown",
        "totalPointsAwarded",
        "newBadges",
        "user",
    }

    # CanonicalRollbackResponse, DishCraveResponse, DishQuickEditResponse
    rb = CanonicalRollbackResponse(canonical_submission=sub, submissions=[sub])
    assert set(rb.model_dump().keys()) == {"canonicalSubmission", "submissions"}

    crave = DishCraveResponse(
        dish_id="d-1", craving_count=5, user_craved=True, top_cravings_today=[_sample_dish()]
    )
    assert set(crave.model_dump().keys()) == {
        "dishId",
        "cravingCount",
        "userCraved",
        "topCravingsToday",
    }

    qe = DishQuickEditResponse(dish=_sample_dish(), points_awarded=5, user=_sample_user())
    assert set(qe.model_dump().keys()) == {"dish", "pointsAwarded", "user"}

    # LeaderboardResponse
    entry = LeaderboardEntryDTO(
        rank=1,
        user_id="u-1",
        nickname="小王",
        avatar_type="preset",
        avatar_value="chef-blue",
        points=80,
        total_points=120,
        uploads_count=2,
        canonical_wins=1,
        glare_fills_count=1,
        corrections_count=2,
        verifications_count=1,
        badges=[],
    )
    lb = LeaderboardResponse(
        scope="week",
        week_key="2026-W52",
        entries=[entry],
        my_rank=MyRankDTO(rank=1, points=80, points_to_next_rank=0, entry=entry),
        recent_activities=[rev],
    )
    lb_dump = lb.model_dump()
    assert set(lb_dump.keys()) == {
        "scope",
        "weekKey",
        "entries",
        "myRank",
        "recentActivities",
    }
    assert set(lb_dump["myRank"].keys()) == {
        "rank",
        "points",
        "pointsToNextRank",
        "entry",
    }


def test_populate_by_name_camelcase_and_snakecase_roundtrip() -> None:
    req_camel = SubmissionConfirmRequest.model_validate(
        {
            "sheetTitle": "2026年新华保险大厦自助餐单",
            "dateRangeText": "12月21日--12月25日",
            "dishes": [
                {
                    "id": None,
                    "dayOfWeek": 1,
                    "category": " 热菜 ",
                    "name": " 香辣羊小腿 ",
                    "priceYuan": None,
                    "tags": [" 辣 "],
                }
            ],
            "confirmedDishIds": ["d-1"],
            "applyDiffMode": "merge",
            "note": "修正反光格子",
        }
    )
    assert req_camel.dishes[0].category == "热菜"
    assert req_camel.dishes[0].name == "香辣羊小腿"
    assert req_camel.dishes[0].tags == ["辣"]
    assert "sheet_title" in req_camel.model_dump(by_alias=False)
    assert "sheetTitle" in req_camel.model_dump()

    rb = CanonicalRollbackRequest.model_validate({"markPreviousIncomplete": True, "reason": "底部缺失"})
    assert rb.mark_previous_incomplete is True


def test_validation_boundaries() -> None:
    # Nickname boundaries
    assert UserProfileUpdateRequest(nickname="  张三  ").nickname == "张三"
    assert UserProfileUpdateRequest(nickname="林").nickname == "林"
    assert len(UserProfileUpdateRequest(nickname="一二三四五").nickname or "") == 5
    for bad_nick in ("", "   ", "一二三四五六", "bad\nname", "bad\x00name"):
        with pytest.raises(ValidationError):
            UserProfileUpdateRequest(nickname=bad_nick)

    # Avatar value security & format validation
    assert (
        UserProfileUpdateRequest(
            avatar_type="upload", avatar_value="/uploads/avatars/abc123.webp"
        ).avatar_value
        == "/uploads/avatars/abc123.webp"
    )
    assert (
        UserProfileUpdateRequest(
            avatar_type="preset", avatar_value="chef-blue"
        ).avatar_value
        == "chef-blue"
    )
    for bad_type, bad_val in (
        ("preset", "javascript:alert(1)"),
        ("badge", "<script>x</script>"),
        ("upload", "/uploads/menus/evil.webp"),
        ("upload", "/uploads/avatars/../secret.webp"),
        ("preset", "Bad Uppercase"),
    ):
        with pytest.raises(ValidationError):
            UserProfileUpdateRequest(avatar_type=bad_type, avatar_value=bad_val)  # type: ignore[arg-type]

    # CropBox validation
    assert CropBox(x=0.0, y=0.0, w=1.0, h=1.0).w == 1.0
    assert CropBox(x=1 / 3, y=0.0, w=2 / 3, h=1.0).x == pytest.approx(1 / 3)
    for bad_box in (
        {"x": 0.5, "y": 0.0, "w": 0.6, "h": 1.0},
        {"x": 0.0, "y": 0.5, "w": 1.0, "h": 0.6},
        {"x": -0.1, "y": 0.0, "w": 0.5, "h": 0.5},
        {"x": 0.0, "y": 0.0, "w": 0.0, "h": 0.5},
        {"x": math.nan, "y": 0.0, "w": 0.5, "h": 0.5},
        {"x": 0.0, "y": 0.0, "w": math.inf, "h": 0.5},
    ):
        with pytest.raises(ValidationError):
            CropBox(**bad_box)

    # ConfirmDishInput & DishQuickEditRequest
    with pytest.raises(ValidationError):
        ConfirmDishInput(day_of_week=1, category="热菜", name="   ")
    with pytest.raises(ValidationError):
        ConfirmDishInput(day_of_week=6, category="热菜", name="红烧肉")
    with pytest.raises(ValidationError):
        ConfirmDishInput(day_of_week=1, category="热菜", name="红烧肉", price_yuan=-1.0)
    with pytest.raises(ValidationError):
        ConfirmDishInput(day_of_week=1, category="热菜", name="红烧肉", price_yuan=math.nan)
    with pytest.raises(ValidationError):
        ConfirmDishInput(day_of_week=1, category="热菜", name="红烧肉", tags=[f"t{i}" for i in range(9)])
    with pytest.raises(ValidationError):
        DishQuickEditRequest(name="  ")
    with pytest.raises(ValidationError):
        DishQuickEditRequest(price_yuan=1000.0)

    # WeekKey validation on DTOs
    with pytest.raises(ValidationError):
        SlotSubmissionsResponse(week_key="2025-W53", meal_slot="lunch")
