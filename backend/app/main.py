"""FastAPI single-port (8080) entrypoint serving /api/*, /uploads/*, and built H5 frontend/dist."""

from __future__ import annotations

from contextlib import asynccontextmanager
import json
from pathlib import Path

from fastapi import Body, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.config import MEAL_SLOTS, get_settings
from app.db.database import get_database
from app.db.week_utils import get_week_context, now_utc_iso, validate_week_key
from app.schemas import (
    CanonicalRollbackRequest,
    CanonicalRollbackResponse,
    CropBox,
    DishCraveResponse,
    DishQuickEditRequest,
    DishQuickEditResponse,
    HealthResponse,
    LeaderboardResponse,
    LeaderboardScope,
    SlotSubmissionsResponse,
    SubmissionAnalyzeResponse,
    SubmissionConfirmRequest,
    SubmissionConfirmResponse,
    UserMeResponse,
    UserProfileUpdateRequest,
    UserResponse,
    WeekMenuResponse,
)
from app.services.canteen_service import CanteenService, ServiceError
from app.services.demo_service import build_demo_week_menu
from app.storage.image_store import ImageStorageError, ImageStore
from app.vision.ocr_engine import get_ocr_engine


def _validate_meal_slot(meal_slot: str) -> str:
    slot = (meal_slot or "").strip().lower()
    if slot not in MEAL_SLOTS:
        raise HTTPException(status_code=400, detail=f"无效的餐段: {meal_slot!r}（可选 breakfast/lunch/dinner）")
    return slot


def _parse_crop_box(raw: str | None) -> CropBox | None:
    if raw is None or not raw.strip():
        return None
    try:
        data = json.loads(raw)
        return CropBox.model_validate(data)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"cropBox 格式无效: {exc}") from exc


def create_app() -> FastAPI:
    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        cfg = get_settings()
        db = get_database(settings=cfg)
        db.init_db()
        store = ImageStore(settings=cfg)
        store.ensure_dirs()
        # Warm up offline RapidOCR singleton once at startup
        get_ocr_engine()
        yield

    app = FastAPI(
        title="公司食堂共享菜单 H5 API",
        version="1.0.0",
        lifespan=lifespan,
    )

    @app.exception_handler(ServiceError)
    async def service_error_handler(_req, exc: ServiceError):
        payload = {"detail": exc.message, "code": exc.code, **exc.extra}
        return JSONResponse(status_code=exc.status_code, content=payload)

    @app.exception_handler(ImageStorageError)
    async def storage_error_handler(_req, exc: ImageStorageError):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "code": exc.code},
        )

    @app.exception_handler(ValueError)
    async def value_error_handler(_req, exc: ValueError):
        return JSONResponse(status_code=400, content={"detail": str(exc), "code": "INVALID_INPUT"})

    def _service() -> CanteenService:
        return CanteenService()

    # ---------- Health ----------

    @app.get("/api/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        cfg = get_settings()
        db_status = get_database(settings=cfg).check_ready()
        ocr = get_ocr_engine()
        ctx = get_week_context()
        all_ok = bool(db_status.get("ready")) and ocr.is_ready()
        return HealthResponse(
            status="ok" if all_ok else "degraded",
            db_ready=bool(db_status.get("ready")),
            ocr_ready=ocr.is_ready(),
            offline_models=ocr.model_files(),
            server_time=now_utc_iso(),
            current_week_key=ctx.week_key,
            current_day_of_week=ctx.today_day_of_week,
            suggested_meal_slot=ctx.suggested_meal_slot,
        )

    # ---------- Users ----------

    @app.post("/api/users/me", response_model=UserMeResponse)
    def users_me(x_user_token: str | None = Header(default=None, alias="X-User-Token")) -> UserMeResponse:
        return _service().get_or_create_user(x_user_token)

    @app.patch("/api/users/me", response_model=UserResponse)
    def update_users_me(
        payload: UserProfileUpdateRequest,
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ) -> UserResponse:
        return UserResponse(user=_service().update_user_profile(x_user_token, payload))

    @app.post("/api/users/me/avatar", response_model=UserResponse)
    async def upload_avatar(
        file: UploadFile = File(...),
        crop_box: str | None = Form(default=None, alias="cropBox"),
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ) -> UserResponse:
        raw_bytes = await file.read()
        box = _parse_crop_box(crop_box)
        return UserResponse(user=_service().upload_user_avatar(x_user_token, raw_bytes, crop_box=box))

    # ---------- Menus ----------

    @app.get("/api/menus/week", response_model=WeekMenuResponse)
    def get_week_menu(
        week_key: str | None = Query(default=None, alias="weekKey"),
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ) -> WeekMenuResponse:
        validated = validate_week_key(week_key) if week_key else None
        return _service().get_week_menu(validated, x_user_token)

    @app.get("/api/menus/demo", response_model=WeekMenuResponse)
    def get_demo_menu() -> WeekMenuResponse:
        return build_demo_week_menu()

    @app.get("/api/menus/{week_key}/{meal_slot}/submissions", response_model=SlotSubmissionsResponse)
    def list_submissions(week_key: str, meal_slot: str) -> SlotSubmissionsResponse:
        wk = validate_week_key(week_key)
        slot = _validate_meal_slot(meal_slot)
        return _service().list_slot_submissions(wk, slot)

    @app.post(
        "/api/menus/{week_key}/{meal_slot}/canonical/{submission_id}",
        response_model=CanonicalRollbackResponse,
    )
    def rollback_canonical(
        week_key: str,
        meal_slot: str,
        submission_id: str,
        payload: CanonicalRollbackRequest,
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ) -> CanonicalRollbackResponse:
        wk = validate_week_key(week_key)
        slot = _validate_meal_slot(meal_slot)
        return _service().rollback_canonical(
            client_token=x_user_token,
            week_key=wk,
            meal_slot=slot,
            submission_id=submission_id,
            payload=payload,
        )

    # ---------- Submissions ----------

    @app.post("/api/submissions/analyze", response_model=SubmissionAnalyzeResponse)
    async def analyze_submission(
        file: UploadFile = File(...),
        meal_slot: str = Form(..., alias="mealSlot"),
        week_key: str | None = Form(default=None, alias="weekKey"),
        crop_box: str | None = Form(default=None, alias="cropBox"),
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ) -> SubmissionAnalyzeResponse:
        slot = _validate_meal_slot(meal_slot)
        wk = validate_week_key(week_key) if week_key else None
        box = _parse_crop_box(crop_box)
        raw_bytes = await file.read()
        return _service().analyze_submission(
            client_token=x_user_token,
            raw_bytes=raw_bytes,
            meal_slot=slot,
            week_key=wk,
            crop_box=box,
        )

    @app.post("/api/submissions/{draft_id}/confirm", response_model=SubmissionConfirmResponse)
    def confirm_submission(
        draft_id: str,
        payload: SubmissionConfirmRequest,
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ) -> SubmissionConfirmResponse:
        return _service().confirm_submission(
            client_token=x_user_token,
            draft_id=draft_id,
            payload=payload,
        )

    # ---------- Dishes ----------

    @app.post("/api/dishes/{dish_id}/crave", response_model=DishCraveResponse)
    def toggle_crave(
        dish_id: str,
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ) -> DishCraveResponse:
        return _service().toggle_craving(client_token=x_user_token, dish_id=dish_id)

    @app.post("/api/dishes/{dish_id}/quick-edit", response_model=DishQuickEditResponse)
    def quick_edit_dish(
        dish_id: str,
        payload: DishQuickEditRequest,
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ) -> DishQuickEditResponse:
        return _service().quick_edit_dish(
            client_token=x_user_token,
            dish_id=dish_id,
            payload=payload,
        )

    # ---------- Leaderboard ----------

    @app.get("/api/leaderboard", response_model=LeaderboardResponse)
    def leaderboard(
        scope: LeaderboardScope = Query(default="week"),
        week_key: str | None = Query(default=None, alias="weekKey"),
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ) -> LeaderboardResponse:
        wk = validate_week_key(week_key) if week_key else None
        return _service().get_leaderboard(scope=scope, week_key=wk, client_token=x_user_token)

    # ---------- Community Support (Coffee +1 & Anonymous Feedback) ----------

    @app.get("/api/community/support")
    def get_community_support(
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ):
        voter_key = (x_user_token or "").strip() or "anonymous"
        db = get_database(settings=get_settings())
        with db.read_connection() as conn:
            agg = conn.execute(
                "SELECT COALESCE(SUM(count), 0) AS total, COUNT(*) AS supporters FROM coffee_cheers WHERE count > 0"
            ).fetchone()
            mine = conn.execute(
                "SELECT count FROM coffee_cheers WHERE voter_key = ?", (voter_key,)
            ).fetchone()
            fb_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM feedback_items").fetchone()
        return {
            "totalCheers": int(agg["total"]) if agg else 0,
            "supporterCount": int(agg["supporters"]) if agg else 0,
            "myCheers": int(mine["count"]) if mine else 0,
            "totalFeedbacks": int(fb_cnt["cnt"]) if fb_cnt else 0,
        }

    @app.post("/api/community/coffee")
    def cheer_coffee(
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ):
        voter_key = (x_user_token or "").strip() or "anonymous"
        now_iso = now_utc_iso()
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            conn.execute(
                """
                INSERT INTO coffee_cheers (voter_key, count, updated_at)
                VALUES (?, 1, ?)
                ON CONFLICT(voter_key) DO UPDATE SET
                    count = count + 1,
                    updated_at = excluded.updated_at
                """,
                (voter_key, now_iso),
            )
            agg = conn.execute(
                "SELECT COALESCE(SUM(count), 0) AS total, COUNT(*) AS supporters FROM coffee_cheers WHERE count > 0"
            ).fetchone()
            mine = conn.execute(
                "SELECT count FROM coffee_cheers WHERE voter_key = ?", (voter_key,)
            ).fetchone()
        return {
            "totalCheers": int(agg["total"]) if agg else 0,
            "supporterCount": int(agg["supporters"]) if agg else 0,
            "myCheers": int(mine["count"]) if mine else 0,
        }

    @app.post("/api/community/feedback")
    def submit_feedback(
        payload: dict,
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ):
        from uuid import uuid4
        from app.db.repositories import UserRepository

        raw_content = str(payload.get("content") or "").strip()
        if not raw_content or len(raw_content) > 200:
            raise HTTPException(status_code=400, detail="反馈内容需为 1–200 个字符")
        anonymous = bool(payload.get("anonymous", True))
        now_iso = now_utc_iso()
        fid = str(uuid4())
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            user_id = None
            nickname = None
            if not anonymous and x_user_token and x_user_token.strip():
                user_row = UserRepository.get_by_token(conn, x_user_token.strip())
                if user_row is not None:
                    user_id = str(user_row["id"])
                    nickname = str(user_row["nickname"])
            conn.execute(
                "INSERT INTO feedback_items (id, user_id, nickname, content, created_at) VALUES (?, ?, ?, ?, ?)",
                (fid, user_id, nickname, raw_content, now_iso),
            )
            fb_cnt = conn.execute("SELECT COUNT(*) AS cnt FROM feedback_items").fetchone()
        return {
            "id": fid,
            "totalFeedbacks": int(fb_cnt["cnt"]) if fb_cnt else 0,
            "anonymous": anonymous,
        }

    @app.get("/api/community/feedback")
    def list_feedback():
        db = get_database(settings=get_settings())
        with db.read_connection() as conn:
            rows = conn.execute(
                "SELECT id, nickname, content, created_at FROM feedback_items ORDER BY created_at DESC LIMIT 50"
            ).fetchall()
        return {
            "items": [
                {
                    "id": str(r["id"]),
                    "nickname": str(r["nickname"]) if r["nickname"] else "匿名同事",
                    "content": str(r["content"]),
                    "createdAt": str(r["created_at"]),
                }
                for r in rows
            ]
        }

    # ---------- Timed Broadcast Channel (e.g. 2027 New Year Relay) ----------

    _DEFAULT_PRESET_GREETINGS = [
        "新年快乐",
        "身体健康",
        "工作顺利",
        "万事胜意",
        "吃嘛嘛香",
        "阖家幸福",
    ]

    def _ensure_default_broadcast(conn) -> None:
        cols = {
            str(r["name"])
            for r in conn.execute("PRAGMA table_info(broadcast_channels)").fetchall()
        }
        if "preset_greetings_json" not in cols:
            conn.execute(
                "ALTER TABLE broadcast_channels ADD COLUMN preset_greetings_json TEXT NOT NULL DEFAULT '[]'"
            )
        now_iso = now_utc_iso()
        default_json = json.dumps(_DEFAULT_PRESET_GREETINGS, ensure_ascii=False)
        conn.execute(
            """
            INSERT OR IGNORE INTO broadcast_channels (
                id, title, subtitle, cta_label, start_at, end_at, is_enabled, is_preview, preset_greetings_json, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
            """,
            (
                "new-year-2027",
                "2027 新年快乐",
                "送出新年第一句祝福，和同事一起接龙开年",
                "新年快乐 +1",
                "2027-01-01T00:00:00+08:00",
                "2027-01-03T23:59:59+08:00",
                default_json,
                now_iso,
            ),
        )
        # Backfill empty preset list on existing row
        conn.execute(
            "UPDATE broadcast_channels SET preset_greetings_json = ? WHERE id = ? AND (preset_greetings_json IS NULL OR preset_greetings_json = '' OR preset_greetings_json = '[]')",
            (default_json, "new-year-2027"),
        )

    def _read_presets(row) -> list[str]:
        try:
            raw = row["preset_greetings_json"]
            parsed = json.loads(raw) if raw else []
            if isinstance(parsed, list):
                cleaned = [str(x).strip() for x in parsed if str(x).strip()]
                if cleaned:
                    return cleaned
        except Exception:
            pass
        return list(_DEFAULT_PRESET_GREETINGS)

    def _verify_admin(x_admin_password: str | None) -> None:
        import hmac
        import os

        expected = (os.environ.get("ADMIN_PASSWORD") or "6825").strip()
        provided = (x_admin_password or "").strip()
        if not provided or not hmac.compare_digest(provided, expected):
            raise HTTPException(status_code=403, detail="管理口令不正确")

    @app.get("/api/community/broadcast")
    def get_broadcast_channel(
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ):
        from datetime import datetime
        from zoneinfo import ZoneInfo

        voter_key = (x_user_token or "").strip() or "anonymous"
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            _ensure_default_broadcast(conn)
            row = conn.execute(
                "SELECT * FROM broadcast_channels WHERE is_enabled = 1 ORDER BY updated_at DESC LIMIT 1"
            ).fetchone()
            if row is None:
                return {"active": False, "channel": None, "presetGreetings": []}

            ch_id = str(row["id"])
            presets = _read_presets(row)
            now_sh = datetime.now(ZoneInfo("Asia/Shanghai"))
            try:
                start_dt = datetime.fromisoformat(str(row["start_at"]))
                end_dt = datetime.fromisoformat(str(row["end_at"]))
                in_window = start_dt <= now_sh <= end_dt
            except ValueError:
                in_window = False

            is_preview = bool(row["is_preview"])
            active = in_window or is_preview

            agg = conn.execute(
                "SELECT COALESCE(SUM(count), 0) AS total, COUNT(*) AS supporters FROM broadcast_cheers WHERE channel_id = ? AND count > 0",
                (ch_id,),
            ).fetchone()
            mine = conn.execute(
                "SELECT count FROM broadcast_cheers WHERE channel_id = ? AND voter_key = ?",
                (ch_id, voter_key),
            ).fetchone()
            greetings = conn.execute(
                "SELECT id, nickname, message, created_at FROM broadcast_greetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 30",
                (ch_id,),
            ).fetchall()

        return {
            "active": active,
            "isPreview": is_preview and not in_window,
            "inScheduledWindow": in_window,
            "channel": {
                "id": ch_id,
                "title": str(row["title"]),
                "subtitle": str(row["subtitle"]),
                "ctaLabel": str(row["cta_label"]),
                "startAt": str(row["start_at"]),
                "endAt": str(row["end_at"]),
            },
            "presetGreetings": presets,
            "totalCheers": int(agg["total"]) if agg else 0,
            "supporterCount": int(agg["supporters"]) if agg else 0,
            "myCheers": int(mine["count"]) if mine else 0,
            "greetings": [
                {
                    "id": str(g["id"]),
                    "nickname": str(g["nickname"]) if g["nickname"] else "匿名同事",
                    "message": str(g["message"]),
                    "createdAt": str(g["created_at"]),
                }
                for g in greetings
            ],
        }

    @app.post("/api/community/broadcast/{channel_id}/cheer")
    def cheer_broadcast(
        channel_id: str,
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ):
        voter_key = (x_user_token or "").strip() or "anonymous"
        max_cheers_per_user = 3
        now_iso = now_utc_iso()
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            _ensure_default_broadcast(conn)
            exists = conn.execute("SELECT 1 FROM broadcast_channels WHERE id = ?", (channel_id,)).fetchone()
            if exists is None:
                raise HTTPException(status_code=404, detail="频道不存在")
            cur_row = conn.execute(
                "SELECT count FROM broadcast_cheers WHERE channel_id = ? AND voter_key = ?",
                (channel_id, voter_key),
            ).fetchone()
            if cur_row is not None and int(cur_row["count"]) >= max_cheers_per_user:
                raise HTTPException(
                    status_code=429,
                    detail=f"每人最多点赞 {max_cheers_per_user} 次，心意已收到",
                )
            conn.execute(
                """
                INSERT INTO broadcast_cheers (channel_id, voter_key, count, updated_at)
                VALUES (?, ?, 1, ?)
                ON CONFLICT(channel_id, voter_key) DO UPDATE SET
                    count = count + 1,
                    updated_at = excluded.updated_at
                """,
                (channel_id, voter_key, now_iso),
            )
            agg = conn.execute(
                "SELECT COALESCE(SUM(count), 0) AS total, COUNT(*) AS supporters FROM broadcast_cheers WHERE channel_id = ? AND count > 0",
                (channel_id,),
            ).fetchone()
            mine = conn.execute(
                "SELECT count FROM broadcast_cheers WHERE channel_id = ? AND voter_key = ?",
                (channel_id, voter_key),
            ).fetchone()
        return {
            "totalCheers": int(agg["total"]) if agg else 0,
            "supporterCount": int(agg["supporters"]) if agg else 0,
            "myCheers": int(mine["count"]) if mine else 0,
        }

    @app.post("/api/community/broadcast/{channel_id}/greeting")
    def post_broadcast_greeting(
        channel_id: str,
        payload: dict,
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ):
        from uuid import uuid4
        from app.db.repositories import UserRepository

        msg = str(payload.get("message") or "").strip()
        anonymous = bool(payload.get("anonymous", False))
        voter_key = (x_user_token or "").strip() or "anonymous"
        max_greetings_per_user = 1
        now_iso = now_utc_iso()
        gid = str(uuid4())
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            _ensure_default_broadcast(conn)
            ch_row = conn.execute(
                "SELECT * FROM broadcast_channels WHERE id = ?", (channel_id,)
            ).fetchone()
            if ch_row is None:
                raise HTTPException(status_code=404, detail="频道不存在")
            allowed_presets = _read_presets(ch_row)
            if msg not in allowed_presets:
                raise HTTPException(status_code=400, detail="请从预设祝福语中选择")
            g_cnt_row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM broadcast_greetings WHERE channel_id = ? AND voter_key = ?",
                (channel_id, voter_key),
            ).fetchone()
            if g_cnt_row is not None and int(g_cnt_row["cnt"]) >= max_greetings_per_user:
                raise HTTPException(
                    status_code=429,
                    detail="每人限发 1 条祝福，感谢参与",
                )
            nickname = None
            if not anonymous and x_user_token and x_user_token.strip():
                u = UserRepository.get_by_token(conn, x_user_token.strip())
                if u is not None:
                    nickname = str(u["nickname"])
            conn.execute(
                "INSERT INTO broadcast_greetings (id, channel_id, voter_key, nickname, message, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                (gid, channel_id, voter_key, nickname, msg, now_iso),
            )
        return {
            "greeting": {
                "id": gid,
                "nickname": nickname or "匿名同事",
                "message": msg,
                "createdAt": now_iso,
            }
        }

    # ---------- First-Party Analytics / Ops Telemetry APIs ----------

    _ALLOWED_ANALYTICS_EVENTS = {
        "page_view",
        "gate_unlock",
        "meal_view",
        "view_style_switch",
        "poster_open",
        "poster_download",
        "tip_qr_open",
        "coffee_cheer",
        "upload_analyze",
        "upload_confirm",
        "dish_crave",
        "feedback_submit",
        "broadcast_cheer",
    }

    def _ensure_analytics_table(conn) -> None:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS analytics_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                event_name TEXT NOT NULL,
                event_day TEXT NOT NULL,
                visitor_key TEXT NOT NULL,
                meta_json TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL
            )
            """
        )

    def _record_analytics_event(
        conn,
        event_name: str,
        visitor_key: str,
        meta: dict | None = None,
    ) -> None:
        from datetime import datetime
        from zoneinfo import ZoneInfo

        if event_name not in _ALLOWED_ANALYTICS_EVENTS:
            return
        _ensure_analytics_table(conn)
        now_cn = datetime.now(ZoneInfo("Asia/Shanghai"))
        safe_meta = {}
        if isinstance(meta, dict):
            for k, v in list(meta.items())[:8]:
                sk = str(k)[:24]
                if isinstance(v, (str, int, float, bool)) or v is None:
                    safe_meta[sk] = v[:40] if isinstance(v, str) else v
        conn.execute(
            """
            INSERT INTO analytics_events (event_name, event_day, visitor_key, meta_json, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (
                event_name,
                now_cn.strftime("%Y-%m-%d"),
                (visitor_key or "anon").strip()[:64] or "anon",
                json.dumps(safe_meta, ensure_ascii=False),
                now_cn.isoformat(timespec="seconds"),
            ),
        )

    @app.post("/api/analytics/track")
    def track_analytics_event(
        payload: dict = Body(default_factory=dict),
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ):
        event_name = str(payload.get("event") or "").strip()
        if event_name not in _ALLOWED_ANALYTICS_EVENTS:
            raise HTTPException(status_code=400, detail="无效的埋点事件")
        meta = payload.get("meta") if isinstance(payload.get("meta"), dict) else {}
        visitor_key = (x_user_token or "").strip() or "anon"
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            _record_analytics_event(conn, event_name, visitor_key, meta)
        return {"ok": True}

    # ---------- Admin Management Console APIs ----------

    @app.get("/api/admin/analytics")
    def admin_analytics(
        days: int = 7,
        x_admin_password: str | None = Header(default=None, alias="X-Admin-Password"),
    ):
        from datetime import datetime, timedelta
        from zoneinfo import ZoneInfo

        _verify_admin(x_admin_password)
        span = max(1, min(int(days or 7), 30))
        now_cn = datetime.now(ZoneInfo("Asia/Shanghai")).date()
        day_keys = [(now_cn - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(span - 1, -1, -1)]
        start_day = day_keys[0]
        today_key = day_keys[-1]

        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            _ensure_analytics_table(conn)
            day_rows = conn.execute(
                """
                SELECT
                    event_day,
                    SUM(CASE WHEN event_name = 'page_view' THEN 1 ELSE 0 END) AS pv,
                    COUNT(DISTINCT CASE WHEN event_name = 'page_view' THEN visitor_key END) AS uv,
                    SUM(CASE WHEN event_name IN ('poster_open', 'poster_download') THEN 1 ELSE 0 END) AS shares,
                    SUM(CASE WHEN event_name = 'tip_qr_open' THEN 1 ELSE 0 END) AS tip_clicks
                FROM analytics_events
                WHERE event_day >= ?
                GROUP BY event_day
                """,
                (start_day,),
            ).fetchall()
            day_map = {str(r["event_day"]): dict(r) for r in day_rows}

            total_rows = conn.execute(
                """
                SELECT event_name, COUNT(*) AS cnt
                FROM analytics_events
                GROUP BY event_name
                """
            ).fetchall()
            totals_map = {str(r["event_name"]): int(r["cnt"]) for r in total_rows}

            uv_row = conn.execute(
                "SELECT COUNT(DISTINCT visitor_key) AS cnt FROM analytics_events WHERE event_name = 'page_view'"
            ).fetchone()
            total_uv = int(uv_row["cnt"]) if uv_row else 0

            gate_rows = conn.execute(
                """
                SELECT meta_json FROM analytics_events WHERE event_name = 'gate_unlock'
                """
            ).fetchall()
            gate_8521 = 0
            gate_5636 = 0
            for gr in gate_rows:
                try:
                    m = json.loads(gr["meta_json"] or "{}")
                    if str(m.get("code")) == "8521":
                        gate_8521 += 1
                    elif str(m.get("code")) == "5636":
                        gate_5636 += 1
                except Exception:
                    pass

            meal_rows = conn.execute(
                """
                SELECT meta_json FROM analytics_events WHERE event_name = 'meal_view'
                """
            ).fetchall()
            meal_views = {"breakfast": 0, "lunch": 0, "dinner": 0}
            for mr in meal_rows:
                try:
                    m = json.loads(mr["meta_json"] or "{}")
                    slot = str(m.get("meal") or "")
                    if slot in meal_views:
                        meal_views[slot] += 1
                except Exception:
                    pass

            coffee_row = conn.execute(
                "SELECT COALESCE(SUM(count), 0) AS total FROM coffee_cheers"
            ).fetchone()
            feedback_row = conn.execute("SELECT COUNT(*) AS cnt FROM feedback_items").fetchone()
            upload_row = conn.execute(
                "SELECT COUNT(*) AS cnt FROM photo_submissions WHERE status = 'confirmed'"
            ).fetchone()

        series = []
        sum_pv = 0
        sum_uv = 0
        for dk in day_keys:
            r = day_map.get(dk, {})
            pv = int(r.get("pv") or 0)
            uv = int(r.get("uv") or 0)
            sum_pv += pv
            sum_uv += uv
            series.append(
                {
                    "day": dk,
                    "label": dk[5:],
                    "pv": pv,
                    "uv": uv,
                    "shares": int(r.get("shares") or 0),
                    "tipClicks": int(r.get("tip_clicks") or 0),
                }
            )
        today_item = series[-1] if series else {"pv": 0, "uv": 0, "shares": 0, "tipClicks": 0}

        return {
            "spanDays": span,
            "todayKey": today_key,
            "today": {
                "pv": today_item["pv"],
                "uv": today_item["uv"],
                "shares": today_item["shares"],
                "tipClicks": today_item["tipClicks"],
            },
            "avgDailyPv": round(sum_pv / span, 1),
            "avgDailyUv": round(sum_uv / span, 1),
            "days": series,
            "totals": {
                "pv": totals_map.get("page_view", 0),
                "uv": total_uv,
                "gate8521": gate_8521,
                "gate5636": gate_5636,
                "posterOpen": totals_map.get("poster_open", 0),
                "posterDownload": totals_map.get("poster_download", 0),
                "tipQrOpen": totals_map.get("tip_qr_open", 0),
                "coffeeCheers": int(coffee_row["total"]) if coffee_row else 0,
                "uploadAnalyze": totals_map.get("upload_analyze", 0),
                "uploadConfirm": max(
                    totals_map.get("upload_confirm", 0),
                    int(upload_row["cnt"]) if upload_row else 0,
                ),
                "dishCrave": totals_map.get("dish_crave", 0),
                "feedbackSubmit": max(
                    totals_map.get("feedback_submit", 0),
                    int(feedback_row["cnt"]) if feedback_row else 0,
                ),
                "broadcastCheer": totals_map.get("broadcast_cheer", 0),
            },
            "mealViews": meal_views,
        }

    @app.get("/api/admin/users")
    def admin_users(
        limit: int = 50,
        x_admin_password: str | None = Header(default=None, alias="X-Admin-Password"),
    ):
        _verify_admin(x_admin_password)
        cap = max(1, min(int(limit or 50), 200))
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            _ensure_analytics_table(conn)
            user_rows = conn.execute(
                """
                SELECT id, client_token, nickname, avatar_type, avatar_value,
                       total_points, canonical_wins, glare_fills_count, updated_at, created_at
                FROM users
                ORDER BY updated_at DESC
                LIMIT ?
                """,
                (cap,),
            ).fetchall()

            ev_rows = conn.execute(
                """
                SELECT
                    visitor_key,
                    COUNT(*) AS actions,
                    SUM(CASE WHEN event_name = 'page_view' THEN 1 ELSE 0 END) AS views,
                    SUM(CASE WHEN event_name IN ('poster_open', 'poster_download') THEN 1 ELSE 0 END) AS shares,
                    SUM(CASE WHEN event_name = 'tip_qr_open' THEN 1 ELSE 0 END) AS tip_clicks,
                    SUM(CASE WHEN event_name = 'coffee_cheer' THEN 1 ELSE 0 END) AS coffees,
                    MAX(created_at) AS last_seen
                FROM analytics_events
                GROUP BY visitor_key
                """
            ).fetchall()
            ev_map = {str(r["visitor_key"]): dict(r) for r in ev_rows}

            sub_rows = conn.execute(
                """
                SELECT user_id, COUNT(*) AS uploads
                FROM photo_submissions
                WHERE status = 'confirmed'
                GROUP BY user_id
                """
            ).fetchall()
            sub_map = {str(r["user_id"]): int(r["uploads"]) for r in sub_rows}

        items = []
        for u in user_rows:
            uid = str(u["id"])
            tok = str(u["client_token"])
            ev = ev_map.get(tok) or ev_map.get(uid) or {}
            views = int(ev.get("views") or 0)
            shares = int(ev.get("shares") or 0)
            tip_clicks = int(ev.get("tip_clicks") or 0)
            coffees = int(ev.get("coffees") or 0)
            actions = int(ev.get("actions") or 0)
            uploads = sub_map.get(uid, 0)
            last_active = str(ev.get("last_seen") or u["updated_at"] or u["created_at"])

            tags: list[str] = []
            if uploads >= 1:
                tags.append("上传先锋")
            if shares >= 1:
                tags.append("分享达人")
            if views >= 5:
                tags.append("高频访客")
            if coffees >= 1:
                tags.append("咖啡支持")
            elif tip_clicks >= 1:
                tags.append("赞赏关注")
            if not tags:
                tags.append("普通访客")

            items.append(
                {
                    "id": uid,
                    "nickname": str(u["nickname"]),
                    "avatarType": str(u["avatar_type"] or "upload"),
                    "avatarValue": str(u["avatar_value"] or ""),
                    "totalPoints": int(u["total_points"] or 0),
                    "views": views,
                    "shares": shares,
                    "tipClicks": tip_clicks,
                    "uploads": uploads,
                    "actions": actions,
                    "lastActiveAt": last_active,
                    "tags": tags[:3],
                }
            )

        items.sort(key=lambda x: (x["actions"], x["uploads"], x["totalPoints"]), reverse=True)
        return {"totalUsers": len(items), "users": items}

    @app.get("/api/admin/overview")
    def admin_overview(
        x_admin_password: str | None = Header(default=None, alias="X-Admin-Password"),
    ):
        _verify_admin(x_admin_password)
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            _ensure_default_broadcast(conn)
            ch = conn.execute(
                "SELECT * FROM broadcast_channels ORDER BY updated_at DESC LIMIT 1"
            ).fetchone()
            ch_id = str(ch["id"]) if ch else "new-year-2027"
            agg = conn.execute(
                "SELECT COALESCE(SUM(count), 0) AS total, COUNT(*) AS supporters FROM broadcast_cheers WHERE channel_id = ? AND count > 0",
                (ch_id,),
            ).fetchone()
            coffee_agg = conn.execute(
                "SELECT COALESCE(SUM(count), 0) AS total, COUNT(*) AS supporters FROM coffee_cheers WHERE count > 0"
            ).fetchone()
            greetings = conn.execute(
                "SELECT id, nickname, message, created_at FROM broadcast_greetings WHERE channel_id = ? ORDER BY created_at DESC LIMIT 50",
                (ch_id,),
            ).fetchall()
            feedbacks = conn.execute(
                "SELECT id, nickname, content, created_at FROM feedback_items ORDER BY created_at DESC LIMIT 50"
            ).fetchall()

        return {
            "channel": {
                "id": ch_id,
                "title": str(ch["title"]) if ch else "2027 新年快乐",
                "subtitle": str(ch["subtitle"]) if ch else "",
                "ctaLabel": str(ch["cta_label"]) if ch else "新年快乐 +1",
                "startAt": str(ch["start_at"]) if ch else "2027-01-01T00:00:00+08:00",
                "endAt": str(ch["end_at"]) if ch else "2027-01-03T23:59:59+08:00",
                "isEnabled": bool(ch["is_enabled"]) if ch else True,
                "isPreview": bool(ch["is_preview"]) if ch else True,
                "presetGreetings": _read_presets(ch) if ch else list(_DEFAULT_PRESET_GREETINGS),
            },
            "broadcastCheers": int(agg["total"]) if agg else 0,
            "broadcastSupporters": int(agg["supporters"]) if agg else 0,
            "coffeeTotal": int(coffee_agg["total"]) if coffee_agg else 0,
            "coffeeSupporters": int(coffee_agg["supporters"]) if coffee_agg else 0,
            "greetings": [
                {
                    "id": str(g["id"]),
                    "nickname": str(g["nickname"]) if g["nickname"] else "匿名同事",
                    "message": str(g["message"]),
                    "createdAt": str(g["created_at"]),
                }
                for g in greetings
            ],
            "feedbacks": [
                {
                    "id": str(f["id"]),
                    "nickname": str(f["nickname"]) if f["nickname"] else "匿名同事",
                    "content": str(f["content"]),
                    "createdAt": str(f["created_at"]),
                }
                for f in feedbacks
            ],
        }

    @app.put("/api/admin/broadcast")
    def admin_update_broadcast(
        payload: dict,
        x_admin_password: str | None = Header(default=None, alias="X-Admin-Password"),
    ):
        _verify_admin(x_admin_password)
        ch_id = str(payload.get("id") or "new-year-2027").strip()
        title = str(payload.get("title") or "").strip()
        subtitle = str(payload.get("subtitle") or "").strip()
        cta_label = str(payload.get("ctaLabel") or "新年快乐 +1").strip()
        start_at = str(payload.get("startAt") or "2027-01-01T00:00:00+08:00").strip()
        end_at = str(payload.get("endAt") or "2027-01-03T23:59:59+08:00").strip()
        is_enabled = 1 if payload.get("isEnabled", True) else 0
        is_preview = 1 if payload.get("isPreview", False) else 0
        raw_presets = payload.get("presetGreetings")
        if not title or len(title) > 40:
            raise HTTPException(status_code=400, detail="标题需为 1–40 个字符")
        if not isinstance(raw_presets, list):
            raise HTTPException(status_code=400, detail="预设祝福语需为列表")
        presets = [str(x).strip() for x in raw_presets if str(x).strip()]
        presets = list(dict.fromkeys(presets))
        if not presets or len(presets) > 12 or any(len(p) > 20 for p in presets):
            raise HTTPException(status_code=400, detail="预设祝福语需为 1–12 条，每条不超过 20 字")

        now_iso = now_utc_iso()
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            _ensure_default_broadcast(conn)
            conn.execute(
                """
                INSERT INTO broadcast_channels (
                    id, title, subtitle, cta_label, start_at, end_at, is_enabled, is_preview, preset_greetings_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    title = excluded.title,
                    subtitle = excluded.subtitle,
                    cta_label = excluded.cta_label,
                    start_at = excluded.start_at,
                    end_at = excluded.end_at,
                    is_enabled = excluded.is_enabled,
                    is_preview = excluded.is_preview,
                    preset_greetings_json = excluded.preset_greetings_json,
                    updated_at = excluded.updated_at
                """,
                (
                    ch_id,
                    title,
                    subtitle,
                    cta_label,
                    start_at,
                    end_at,
                    is_enabled,
                    is_preview,
                    json.dumps(presets, ensure_ascii=False),
                    now_iso,
                ),
            )
        return {
            "ok": True,
            "channel": {
                "id": ch_id,
                "title": title,
                "subtitle": subtitle,
                "ctaLabel": cta_label,
                "startAt": start_at,
                "endAt": end_at,
                "isEnabled": bool(is_enabled),
                "isPreview": bool(is_preview),
                "presetGreetings": presets,
            },
        }

    @app.delete("/api/admin/greetings/{greeting_id}")
    def admin_delete_greeting(
        greeting_id: str,
        x_admin_password: str | None = Header(default=None, alias="X-Admin-Password"),
    ):
        _verify_admin(x_admin_password)
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            conn.execute("DELETE FROM broadcast_greetings WHERE id = ?", (greeting_id,))
        return {"ok": True}

    @app.delete("/api/admin/feedback/{feedback_id}")
    def admin_delete_feedback(
        feedback_id: str,
        x_admin_password: str | None = Header(default=None, alias="X-Admin-Password"),
    ):
        _verify_admin(x_admin_password)
        db = get_database(settings=get_settings())
        with db.immediate_transaction() as conn:
            conn.execute("DELETE FROM feedback_items WHERE id = ?", (feedback_id,))
        return {"ok": True}

    # ---------- Internal Access Passcode Gate ----------

    @app.post("/api/gate/verify")
    def verify_gate(
        payload: dict,
        x_user_token: str | None = Header(default=None, alias="X-User-Token"),
    ):
        import hmac
        import os

        raw_codes = (
            os.environ.get("ACCESS_PASSCODES")
            or os.environ.get("ACCESS_PASSCODE")
            or "8521,5636"
        )
        valid_codes = [c.strip() for c in raw_codes.split(",") if c.strip()]
        provided = str(payload.get("code") or "").strip()
        ok = any(hmac.compare_digest(provided, expected) for expected in valid_codes)
        if not ok:
            return JSONResponse(
                status_code=403,
                content={"ok": False, "detail": "暗号不太对哦，再想想工位固话的前 4 位？"},
            )
        try:
            db = get_database(settings=get_settings())
            with db.immediate_transaction() as conn:
                _record_analytics_event(
                    conn,
                    "gate_unlock",
                    (x_user_token or "").strip() or "anon",
                    {"code": provided},
                )
        except Exception:
            pass
        return {"ok": True}

    # ---------- Safe /uploads Static Serving ----------

    @app.get("/uploads/{subpath:path}")
    def serve_upload(subpath: str) -> FileResponse:
        store = ImageStore(settings=get_settings())
        resolved = store.resolve_upload_path(subpath)
        return FileResponse(
            path=str(resolved),
            media_type="image/webp",
            headers={
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "public, max-age=31536000, immutable",
            },
        )

    # ---------- SPA Static Hosting (frontend/dist) ----------

    dist_dir = get_settings().frontend_dist_dir
    if (dist_dir / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=str(dist_dir / "assets")), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path == "api" or full_path.startswith("uploads/") or full_path == "uploads":
            raise HTTPException(status_code=404, detail="Not found")
        cur_dist = get_settings().frontend_dist_dir
        index_file = cur_dist / "index.html"
        if not index_file.is_file():
            return JSONResponse(
                status_code=503,
                content={"detail": "前端产物 frontend/dist 尚未构建"},
            )
        if full_path:
            candidate = (cur_dist / full_path).resolve(strict=False)
            if candidate.is_relative_to(cur_dist.resolve()) and candidate.is_file():
                return FileResponse(path=str(candidate))
        return FileResponse(path=str(index_file), media_type="text/html; charset=utf-8")

    return app


app = create_app()
