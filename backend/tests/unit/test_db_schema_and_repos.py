"""Unit tests for SQLite WAL 9-table schema, integrity constraints, transactions, concurrency, and repositories."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sqlite3

import pytest

from app.db import (
    EXPECTED_TABLES,
    UNSET,
    Database,
    DishRepository,
    LeaderboardRepository,
    LedgerAndBadgeRepository,
    MenuRepository,
    SubmissionRepository,
    UserRepository,
    utc_now_iso,
)


@pytest.fixture()
def db(tmp_path: Path) -> Database:
    database = Database(tmp_path / "canteen_test.db", busy_timeout_ms=5000)
    database.init_db()
    return database


def _create_user(db: Database, token: str, nickname: str) -> dict:
    with db.immediate_transaction() as conn:
        user, _ = UserRepository.get_or_create_by_token(
            conn, token, default_nickname=nickname
        )
        return user


def _create_draft(
    conn: sqlite3.Connection,
    user_id: str,
    *,
    week_key: str = "2026-W52",
    meal_slot: str = "lunch",
    sha256: str = "a" * 64,
    dhash: str = "0123456789abcdef",
    clarity_score: float = 80.0,
    clarity_grade: str = "hd",
) -> dict:
    return SubmissionRepository.create_draft(
        conn,
        week_key=week_key,
        meal_slot=meal_slot,
        user_id=user_id,
        original_path="menus/test_orig.webp",
        cropped_path="menus/test_crop.webp",
        thumb_path="menus/test_thumb.webp",
        crop_box_json=None,
        sha256=sha256,
        dhash=dhash,
        width=1200,
        height=900,
        file_size=123456,
        clarity_score=clarity_score,
        clarity_breakdown_json='{"resolution":80}',
        clarity_grade=clarity_grade,
        ocr_confidence=0.85,
        parsed_title="2026年新华保险大厦自助餐单",
        parsed_date_range="12月21日--12月25日",
    )


def test_wal_pragmas_idempotent_init_and_read_only_guard(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match=":memory:"):
        Database(":memory:")

    db_file = tmp_path / "nested" / "canteen.db"
    database = Database(db_file)
    assert database.check_ready()["ready"] is False

    database.init_db()
    # Second init_db must be 100% idempotent
    database.init_db()

    status = database.check_ready()
    assert status["ready"] is True
    assert status["journal_mode"] == "wal"
    assert status["foreign_keys"] is True
    assert EXPECTED_TABLES.issubset(set(status["tables"]))

    # read_connection sets PRAGMA query_only = ON and rejects writes
    with database.read_connection() as conn:
        with pytest.raises(sqlite3.OperationalError):
            conn.execute(
                """
                INSERT INTO users (id, client_token, nickname, created_at, updated_at)
                VALUES ('u-ro', 'tok-ro', '只读测试', ?, ?)
                """,
                (utc_now_iso(), utc_now_iso()),
            )


def test_schema_integrity_constraints_and_partial_unique_indexes(db: Database) -> None:
    user = _create_user(db, "tok-u1", "王明")

    # 1. status='draft' with is_canonical=1 fails CHECK constraint
    with pytest.raises(sqlite3.IntegrityError):
        with db.immediate_transaction() as conn:
            conn.execute(
                """
                INSERT INTO photo_submissions (
                    id, week_key, meal_slot, user_id, status,
                    original_path, cropped_path, thumb_path, sha256, dhash,
                    width, height, file_size, is_canonical, created_at
                )
                VALUES ('s-bad1', '2026-W52', 'lunch', ?, 'draft',
                        'menus/a.webp', 'menus/a.webp', 'menus/t.webp', 'h1', 'd1',
                        800, 600, 1000, 1, ?)
                """,
                (user["id"], utc_now_iso()),
            )

    # 2. status='confirmed' with confirmed_at=NULL fails CHECK constraint
    with pytest.raises(sqlite3.IntegrityError):
        with db.immediate_transaction() as conn:
            conn.execute(
                """
                INSERT INTO photo_submissions (
                    id, week_key, meal_slot, user_id, status,
                    original_path, cropped_path, thumb_path, sha256, dhash,
                    width, height, file_size, is_canonical, created_at, confirmed_at
                )
                VALUES ('s-bad2', '2026-W52', 'lunch', ?, 'confirmed',
                        'menus/a.webp', 'menus/a.webp', 'menus/t.webp', 'h2', 'd2',
                        800, 600, 1000, 0, ?, NULL)
                """,
                (user["id"], utc_now_iso()),
            )

    # 3. Partial unique canonical index: two canonicals in same (week_key, meal_slot) fail,
    #    while different meal slots succeed.
    with db.immediate_transaction() as conn:
        s_lunch1 = _create_draft(conn, user["id"], meal_slot="lunch", sha256="1" * 64)
        SubmissionRepository.mark_confirmed(conn, s_lunch1["id"], is_canonical=True, points_awarded=50)
        s_dinner1 = _create_draft(conn, user["id"], meal_slot="dinner", sha256="1" * 64)
        # Same sha256 across lunch vs dinner is ALLOWED!
        SubmissionRepository.mark_confirmed(conn, s_dinner1["id"], is_canonical=True, points_awarded=50)

    with pytest.raises(sqlite3.IntegrityError):
        with db.immediate_transaction() as conn:
            s_lunch2 = _create_draft(conn, user["id"], meal_slot="lunch", sha256="2" * 64)
            # Without demoting s_lunch1, second canonical in same slot MUST fail
            SubmissionRepository.mark_confirmed(conn, s_lunch2["id"], is_canonical=True, points_awarded=30)

    # 4. Partial unique confirmed SHA-256 index:
    #    Two drafts with same sha256 are ALLOWED, but confirming duplicate sha256 in same slot FAILS.
    with db.immediate_transaction() as conn:
        draft_a = _create_draft(conn, user["id"], meal_slot="lunch", sha256="1" * 64)
        draft_b = _create_draft(conn, user["id"], meal_slot="lunch", sha256="1" * 64)
        assert draft_a["id"] != draft_b["id"]

    with pytest.raises(sqlite3.IntegrityError):
        with db.immediate_transaction() as conn:
            SubmissionRepository.mark_confirmed(conn, draft_a["id"], is_canonical=False, points_awarded=0)

    # 5. Non-deductible positive points constraint & idempotent award_points
    with pytest.raises(sqlite3.IntegrityError):
        with db.immediate_transaction() as conn:
            conn.execute(
                """
                INSERT INTO point_ledger (
                    id, user_id, week_key, reason_code, points, idempotency_key, created_at
                )
                VALUES ('pl-bad', ?, '2026-W52', 'FIRST_UPLOAD', 0, 'idem-bad', ?)
                """,
                (user["id"], utc_now_iso()),
            )
    with pytest.raises(ValueError, match="positive integer"):
        with db.immediate_transaction() as conn:
            LedgerAndBadgeRepository.award_points(
                conn,
                user_id=user["id"],
                week_key="2026-W52",
                meal_slot="lunch",
                submission_id=None,
                reason_code="FIRST_UPLOAD",
                points=-5,
                idempotency_key="idem-neg",
            )

    # 6. Invalid meal_slot, day_of_week, clarity_score, price_yuan, FK violation
    with pytest.raises(sqlite3.IntegrityError):
        with db.immediate_transaction() as conn:
            _create_draft(conn, "non-existent-user-id", sha256="9" * 64)

    with pytest.raises(sqlite3.IntegrityError):
        with db.immediate_transaction() as conn:
            _create_draft(conn, user["id"], meal_slot="supper", sha256="9" * 64)

    with pytest.raises(sqlite3.IntegrityError):
        with db.immediate_transaction() as conn:
            _create_draft(conn, user["id"], clarity_score=101.0, sha256="9" * 64)

    with pytest.raises(sqlite3.IntegrityError):
        with db.immediate_transaction() as conn:
            DishRepository.create_dish(
                conn,
                week_key="2026-W52",
                meal_slot="lunch",
                day_of_week=6,
                category="热菜",
                name="红烧肉",
                normalized_name="红烧肉",
            )

    with pytest.raises(sqlite3.IntegrityError):
        with db.immediate_transaction() as conn:
            DishRepository.create_dish(
                conn,
                week_key="2026-W52",
                meal_slot="dinner",
                day_of_week=1,
                category="热菜",
                name="酱牛肉",
                normalized_name="酱牛肉",
                price_yuan=-1.0,
            )


def test_immediate_transaction_rollback_atomicity(db: Database) -> None:
    user = _create_user(db, "tok-rb", "原子测试")

    with pytest.raises(RuntimeError, match="simulated failure"):
        with db.immediate_transaction() as conn:
            draft = _create_draft(conn, user["id"], sha256="7" * 64)
            SubmissionRepository.mark_confirmed(conn, draft["id"], is_canonical=True, points_awarded=50)
            MenuRepository.upsert_slot(
                conn,
                week_key="2026-W52",
                meal_slot="lunch",
                sheet_title="测试表",
                canonical_submission_id=draft["id"],
                canonical_clarity_score=80.0,
            )
            DishRepository.create_dish(
                conn,
                week_key="2026-W52",
                meal_slot="lunch",
                day_of_week=1,
                category="热菜",
                name="回滚菜",
                normalized_name="回滚菜",
                source_submission_id=draft["id"],
                initial_confirmer_user_id=user["id"],
            )
            LedgerAndBadgeRepository.award_points(
                conn,
                user_id=user["id"],
                week_key="2026-W52",
                meal_slot="lunch",
                submission_id=draft["id"],
                reason_code="FIRST_UPLOAD",
                points=50,
                idempotency_key="rb-key-1",
            )
            raise RuntimeError("simulated failure")

    with db.read_connection() as conn:
        assert SubmissionRepository.list_confirmed_by_slot(conn, "2026-W52", "lunch") == []
        assert MenuRepository.get_slot(conn, "2026-W52", "lunch") is None
        assert DishRepository.list_active_by_slot(conn, "2026-W52", "lunch") == []
        reloaded = UserRepository.get_by_id(conn, user["id"])
        assert reloaded is not None and reloaded["total_points"] == 0
        assert LedgerAndBadgeRepository.has_idempotency_key(conn, "rb-key-1") is False


def test_multithreaded_begin_immediate_concurrency_stress(db: Database) -> None:
    with db.immediate_transaction() as conn:
        seed_user, _ = UserRepository.get_or_create_by_token(
            conn, "tok-seed", default_nickname="种子用户"
        )
        dish = DishRepository.create_dish(
            conn,
            week_key="2026-W52",
            meal_slot="lunch",
            day_of_week=1,
            category="热菜",
            name="并发测试菜",
            normalized_name="并发测试菜",
            initial_confirmer_user_id=seed_user["id"],
        )

    def worker(idx: int) -> None:
        token = f"tok-thread-{idx}"
        with db.immediate_transaction() as conn:
            u, _ = UserRepository.get_or_create_by_token(
                conn, token, default_nickname=f"同事{idx}"
            )
            # Award twice with same idempotency key; only first should count
            first = LedgerAndBadgeRepository.award_points(
                conn,
                user_id=u["id"],
                week_key="2026-W52",
                meal_slot="lunch",
                submission_id=None,
                reason_code="DISH_EDIT",
                points=5,
                idempotency_key=f"thread-edit:{idx}",
            )
            second = LedgerAndBadgeRepository.award_points(
                conn,
                user_id=u["id"],
                week_key="2026-W52",
                meal_slot="lunch",
                submission_id=None,
                reason_code="DISH_EDIT",
                points=5,
                idempotency_key=f"thread-edit:{idx}",
            )
            assert first is True and second is False

        # Contend on craving toggle for the exact same dish row
        with db.immediate_transaction() as conn:
            res = DishRepository.toggle_craving(conn, dish["id"], f"voter-{idx}")
            assert res is not None and res["user_craved"] is True

    num_threads = 8
    with ThreadPoolExecutor(max_workers=num_threads) as pool:
        futures = [pool.submit(worker, i) for i in range(num_threads)]
        for fut in futures:
            fut.result()

    with db.read_connection() as conn:
        reloaded_dish = DishRepository.get_by_id(conn, dish["id"])
        assert reloaded_dish is not None
        assert reloaded_dish["craving_count"] == num_threads
        weekly = LeaderboardRepository.get_weekly_leaderboard(conn, "2026-W52")
        assert len(weekly) == num_threads
        assert all(entry["points"] == 5 and entry["total_points"] == 5 for entry in weekly)


def test_full_repository_end_to_end_flows(db: Database) -> None:
    # Users: create, idempotent get_or_create, update_profile, increment_stats, list_by_ids
    with db.immediate_transaction() as conn:
        u1, created1 = UserRepository.get_or_create_by_token(conn, "tok-1", default_nickname="小王")
        u1_again, created1_again = UserRepository.get_or_create_by_token(conn, "tok-1", default_nickname="ignored")
        u2, _ = UserRepository.get_or_create_by_token(conn, "tok-2", default_nickname="小陈")
        u3, _ = UserRepository.get_or_create_by_token(conn, "tok-3", default_nickname="小李")
        u4, _ = UserRepository.get_or_create_by_token(conn, "tok-4", default_nickname="零分同事")
        assert created1 is True and created1_again is False
        assert u1["id"] == u1_again["id"]

        updated_u1 = UserRepository.update_profile(
            conn, u1["id"], nickname="王小厨", avatar_type="badge", avatar_value="王"
        )
        assert updated_u1 is not None and updated_u1["nickname"] == "王小厨"
        UserRepository.increment_stats(conn, u1["id"], uploads_delta=1, canonical_wins_delta=1)
        by_ids = UserRepository.list_by_ids(conn, [u1["id"], u2["id"]])
        assert set(by_ids.keys()) == {u1["id"], u2["id"]}
        assert UserRepository.list_by_ids(conn, []) == {}

    # Submissions & promote_canonical rollback + menu_slots UNSET preservation
    with db.immediate_transaction() as conn:
        s1 = _create_draft(conn, u1["id"], sha256="a" * 64, dhash="1111111111111111", clarity_score=76.0, clarity_grade="hd")
        s2 = _create_draft(conn, u2["id"], sha256="b" * 64, dhash="2222222222222222", clarity_score=91.5, clarity_grade="ultra")
        s_draft_only = _create_draft(conn, u3["id"], sha256="c" * 64, dhash="3333333333333333", clarity_score=95.0, clarity_grade="ultra")

        SubmissionRepository.mark_confirmed(conn, s1["id"], is_canonical=True, points_awarded=50)
        MenuRepository.upsert_slot(
            conn,
            week_key="2026-W52",
            meal_slot="lunch",
            sheet_title="2026年新华保险大厦自助餐单",
            date_range_text="12月21日--12月25日",
            canonical_submission_id=s1["id"],
            canonical_clarity_score=76.0,
        )

        # Confirm s2 as higher-clarity canonical (demote s1 first)
        demoted = SubmissionRepository.demote_canonical(conn, "2026-W52", "lunch")
        assert demoted is not None and demoted["id"] == s1["id"]
        SubmissionRepository.mark_confirmed(conn, s2["id"], is_canonical=True, points_awarded=40)
        MenuRepository.upsert_slot(
            conn,
            week_key="2026-W52",
            meal_slot="lunch",
            canonical_submission_id=s2["id"],
            canonical_clarity_score=91.5,
        )
        # Verify UNSET sheet_title and date_range_text were preserved!
        slot_after = MenuRepository.get_slot(conn, "2026-W52", "lunch")
        assert slot_after is not None
        assert slot_after["sheet_title"] == "2026年新华保险大厦自助餐单"
        assert slot_after["date_range_text"] == "12月21日--12月25日"
        assert slot_after["canonical_submission_id"] == s2["id"]

        # Rollback canonical from s2 back to s1, marking s2 incomplete
        promoted, prev = SubmissionRepository.promote_canonical(
            conn, "2026-W52", "lunch", s1["id"], mark_previous_incomplete=True
        )
        assert promoted["id"] == s1["id"] and promoted["is_canonical"] == 1
        assert promoted["is_marked_incomplete"] == 0
        assert prev is not None and prev["id"] == s2["id"] and prev["is_marked_incomplete"] == 1
        assert prev["uploader_nickname"] == "小陈"

        # Promoting unconfirmed draft fails with ValueError
        with pytest.raises(ValueError, match="not confirmed"):
            SubmissionRepository.promote_canonical(conn, "2026-W52", "lunch", s_draft_only["id"])

        counts = SubmissionRepository.count_confirmed_by_slot_for_week(conn, "2026-W52")
        assert counts == {"breakfast": 0, "lunch": 2, "dinner": 0}
        assert SubmissionRepository.find_confirmed_by_sha256(conn, "2026-W52", "lunch", "a" * 64) is not None
        hashes = SubmissionRepository.list_confirmed_hashes_by_slot(conn, "2026-W52", "lunch")
        assert len(hashes) == 2

    # Dishes: create, update (nullable clear vs UNSET), confirmations, cravings, top cravings, search LIKE escape, soft delete
    with db.immediate_transaction() as conn:
        d1 = DishRepository.create_dish(
            conn,
            week_key="2026-W52",
            meal_slot="dinner",
            day_of_week=1,
            category="凉菜",
            name="木耳拌苦菊",
            normalized_name="木耳拌苦菊",
            price_yuan=5.0,
            needs_review=True,
            review_reason="glare",
            last_editor_id=u1["id"],
            initial_confirmer_user_id=u1["id"],
        )
        d2 = DishRepository.create_dish(
            conn,
            week_key="2026-W52",
            meal_slot="dinner",
            day_of_week=1,
            category="热菜",
            name="100%纯手工_红烧肉",
            normalized_name="100%纯手工_红烧肉",
            price_yuan=15.0,
            last_editor_id=u1["id"],
            initial_confirmer_user_id=u1["id"],
        )
        assert d1["confirm_count"] == 1
        assert d1["last_editor_nickname"] == "王小厨"

        # Clear nullable review_reason & price_yuan while preserving UNSET source_submission_id
        d1_updated = DishRepository.update_dish(
            conn,
            d1["id"],
            price_yuan=None,
            needs_review=False,
            review_reason=None,
            last_editor_id=u2["id"],
        )
        assert d1_updated is not None
        assert d1_updated["price_yuan"] is None
        assert d1_updated["needs_review"] is False
        assert d1_updated["review_reason"] is None
        assert d1_updated["last_editor_nickname"] == "小陈"

        # Preserve existing price_yuan when UNSET
        d2_updated = DishRepository.update_dish(conn, d2["id"], sort_order=2)
        assert d2_updated is not None and d2_updated["price_yuan"] == 15.0

        # Idempotent confirmations
        assert DishRepository.add_confirmation(conn, d1["id"], u1["id"]) is False
        assert DishRepository.add_confirmation(conn, d1["id"], u2["id"]) is True
        assert DishRepository.add_confirmations_bulk(conn, [d1["id"], d2["id"]], u3["id"]) == 2
        assert DishRepository.get_by_id(conn, d1["id"])["confirm_count"] == 3  # type: ignore[index]

        # Toggle cravings & top cravings
        t1 = DishRepository.toggle_craving(conn, d1["id"], "v1")
        t2 = DishRepository.toggle_craving(conn, d2["id"], "v1")
        t3 = DishRepository.toggle_craving(conn, d2["id"], "v2")
        assert t1 is not None and t1["craving_count"] == 1 and t1["user_craved"] is True
        assert t2 is not None and t3 is not None and t3["craving_count"] == 2
        top = DishRepository.list_top_cravings(conn, "2026-W52", "dinner", 1, voter_key="v1")
        assert [d["id"] for d in top] == [d2["id"], d1["id"]]
        assert top[0]["user_craved"] is True

        # Untoggle d1 for v1
        t1_off = DishRepository.toggle_craving(conn, d1["id"], "v1")
        assert t1_off is not None and t1_off["craving_count"] == 0 and t1_off["user_craved"] is False

        # LIKE wildcard escaping: '%' and '_' match literally, not every dish
        pct_hits = DishRepository.search_dishes(conn, "100%")
        assert [d["id"] for d in pct_hits] == [d2["id"]]
        under_hits = DishRepository.search_dishes(conn, "手工_")
        assert [d["id"] for d in under_hits] == [d2["id"]]

        # Soft delete prevents craving & removes from active queries
        assert DishRepository.soft_delete_dish(conn, d1["id"], last_editor_id=u2["id"]) is True
        assert DishRepository.toggle_craving(conn, d1["id"], "v1") is None
        assert DishRepository.get_by_id(conn, d1["id"]) is None
        assert DishRepository.get_by_id(conn, d1["id"], include_deleted=True) is not None

    # Points ledger, caps, badges, revisions, weekly & all-time leaderboard + get_user_rank
    with db.immediate_transaction() as conn:
        assert LedgerAndBadgeRepository.award_points(
            conn,
            user_id=u1["id"],
            week_key="2026-W52",
            meal_slot="lunch",
            submission_id=s1["id"],
            reason_code="FIRST_UPLOAD",
            points=50,
            idempotency_key="first:2026-W52:lunch",
        )
        assert LedgerAndBadgeRepository.award_points(
            conn,
            user_id=u2["id"],
            week_key="2026-W52",
            meal_slot="lunch",
            submission_id=None,  # quick-edit with submission_id=None
            reason_code="DISH_EDIT",
            points=5,
            idempotency_key="qe:u2:1",
        )
        assert LedgerAndBadgeRepository.award_points(
            conn,
            user_id=u2["id"],
            week_key="2026-W52",
            meal_slot="lunch",
            submission_id=None,
            reason_code="DISH_EDIT",
            points=5,
            idempotency_key="qe:u2:2",
        )
        assert LedgerAndBadgeRepository.award_points(
            conn,
            user_id=u3["id"],
            week_key="2026-W51",
            meal_slot="dinner",
            submission_id=None,
            reason_code="FIRST_UPLOAD",
            points=50,
            idempotency_key="first:2026-W51:dinner",
        )
        assert LedgerAndBadgeRepository.award_points(
            conn,
            user_id=u3["id"],
            week_key="2026-W52",
            meal_slot="dinner",
            submission_id=None,
            reason_code="CROSS_VERIFY",
            points=10,
            idempotency_key="cv:u3:2026-W52:dinner:2026-12-24",
        )

        # Cap sum includes submission_id=None rows
        assert (
            LedgerAndBadgeRepository.sum_points_for_cap(
                conn,
                user_id=u2["id"],
                week_key="2026-W52",
                meal_slot="lunch",
                reason_code="DISH_EDIT",
            )
            == 10
        )

        assert LedgerAndBadgeRepository.unlock_badge(conn, u1["id"], "first_upload_hero") is True
        assert LedgerAndBadgeRepository.unlock_badge(conn, u1["id"], "first_upload_hero") is False

        MenuRepository.create_revision(
            conn,
            week_key="2026-W52",
            meal_slot="lunch",
            user_id=u1["id"],
            submission_id=s1["id"],
            action_type="first_upload",
            points_awarded=50,
            note="首发午餐",
        )

    with db.read_connection() as conn:
        # Weekly leaderboard for 2026-W52: u1 (50), u3 (10, total=60), u2 (10, total=10)
        weekly = LeaderboardRepository.get_weekly_leaderboard(conn, "2026-W52", limit=2)
        assert [e["user_id"] for e in weekly] == [u1["id"], u3["id"]]
        assert weekly[0]["rank"] == 1 and len(weekly[0]["badges"]) == 1

        # u2 falls outside limit=2, yet get_user_rank still finds exact rank=3!
        u2_rank = LeaderboardRepository.get_user_rank(conn, u2["id"], scope="week", week_key="2026-W52")
        assert u2_rank is not None
        assert u2_rank["rank"] == 3
        assert u2_rank["points"] == 10
        assert u2_rank["points_to_next_rank"] == 0  # tied at 10 with rank 2 (u3)
        assert u2_rank["entry"] is not None

        u1_rank = LeaderboardRepository.get_user_rank(conn, u1["id"], scope="week", week_key="2026-W52")
        assert u1_rank is not None and u1_rank["rank"] == 1 and u1_rank["points_to_next_rank"] == 0

        u3_rank = LeaderboardRepository.get_user_rank(conn, u3["id"], scope="week", week_key="2026-W52")
        assert u3_rank is not None and u3_rank["rank"] == 2 and u3_rank["points_to_next_rank"] == 40

        # 0-point unranked user
        u4_rank = LeaderboardRepository.get_user_rank(conn, u4["id"], scope="week", week_key="2026-W52")
        assert u4_rank is not None and u4_rank["rank"] is None and u4_rank["points"] == 0 and u4_rank["entry"] is None

        # Non-existent user returns None
        assert LeaderboardRepository.get_user_rank(conn, "no-such-user", scope="all") is None

        # All-time leaderboard: u3 (60) > u1 (50) > u2 (10)
        all_time = LeaderboardRepository.get_all_time_leaderboard(conn)
        assert [e["user_id"] for e in all_time] == [u3["id"], u1["id"], u2["id"]]
        assert [e["points"] for e in all_time] == [60, 50, 10]

        acts = LeaderboardRepository.list_recent_activities(conn, week_key="2026-W52")
        assert len(acts) == 1 and acts[0]["user_nickname"] == "王小厨"
