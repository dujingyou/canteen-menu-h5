"""SQLite repository layer for all 9 domain tables.

Every repository method accepts an active ``sqlite3.Connection`` as its first argument
so service-layer workflows can compose multiple reads or writes inside a single
``Database.read_connection()`` or ``Database.immediate_transaction()``.
"""

from __future__ import annotations

from collections.abc import Sequence
import sqlite3
from typing import Any
from uuid import uuid4

from app.config import MEAL_SLOTS
from app.db.database import utc_now_iso

# Sentinel distinguishing "field omitted from update" from "explicitly set to None".
UNSET: Any = object()


def row_to_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    """Convert a sqlite3.Row to a plain dict (or None)."""
    return dict(row) if row is not None else None


def _escape_like(term: str) -> str:
    """Escape SQL LIKE wildcard characters using backslash as the ESCAPE char."""
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class UserRepository:
    @staticmethod
    def get_by_id(conn: sqlite3.Connection, user_id: str) -> dict[str, Any] | None:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return row_to_dict(row)

    @staticmethod
    def get_by_token(conn: sqlite3.Connection, client_token: str) -> dict[str, Any] | None:
        row = conn.execute(
            "SELECT * FROM users WHERE client_token = ?", (client_token,)
        ).fetchone()
        return row_to_dict(row)

    @staticmethod
    def get_or_create_by_token(
        conn: sqlite3.Connection,
        client_token: str,
        *,
        default_nickname: str,
        avatar_type: str = "preset",
        avatar_value: str = "chef-blue",
    ) -> tuple[dict[str, Any], bool]:
        """Race-safe get-or-create by client_token via INSERT OR IGNORE + SELECT."""
        now = utc_now_iso()
        user_id = str(uuid4())
        cursor = conn.execute(
            """
            INSERT OR IGNORE INTO users (
                id, client_token, nickname, avatar_type, avatar_value,
                created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (user_id, client_token, default_nickname, avatar_type, avatar_value, now, now),
        )
        created = cursor.rowcount == 1
        row = conn.execute(
            "SELECT * FROM users WHERE client_token = ?", (client_token,)
        ).fetchone()
        assert row is not None
        return dict(row), created

    @staticmethod
    def update_profile(
        conn: sqlite3.Connection,
        user_id: str,
        *,
        nickname: str | None = None,
        avatar_type: str | None = None,
        avatar_value: str | None = None,
    ) -> dict[str, Any] | None:
        updates: list[str] = []
        params: list[Any] = []
        if nickname is not None:
            updates.append("nickname = ?")
            params.append(nickname)
        if avatar_type is not None:
            updates.append("avatar_type = ?")
            params.append(avatar_type)
        if avatar_value is not None:
            updates.append("avatar_value = ?")
            params.append(avatar_value)

        if updates:
            updates.append("updated_at = ?")
            params.append(utc_now_iso())
            params.append(user_id)
            conn.execute(
                f"UPDATE users SET {', '.join(updates)} WHERE id = ?",
                params,
            )

        return UserRepository.get_by_id(conn, user_id)

    @staticmethod
    def increment_stats(
        conn: sqlite3.Connection,
        user_id: str,
        *,
        uploads_delta: int = 0,
        canonical_wins_delta: int = 0,
        glare_fills_delta: int = 0,
        corrections_delta: int = 0,
        verifications_delta: int = 0,
    ) -> dict[str, Any] | None:
        """Increment non-point contributor counters only (total_points is owned by award_points)."""
        if any(
            d != 0
            for d in (
                uploads_delta,
                canonical_wins_delta,
                glare_fills_delta,
                corrections_delta,
                verifications_delta,
            )
        ):
            conn.execute(
                """
                UPDATE users
                SET uploads_count = uploads_count + ?,
                    canonical_wins = canonical_wins + ?,
                    glare_fills_count = glare_fills_count + ?,
                    corrections_count = corrections_count + ?,
                    verifications_count = verifications_count + ?,
                    updated_at = ?
                WHERE id = ?
                """,
                (
                    uploads_delta,
                    canonical_wins_delta,
                    glare_fills_delta,
                    corrections_delta,
                    verifications_delta,
                    utc_now_iso(),
                    user_id,
                ),
            )
        return UserRepository.get_by_id(conn, user_id)

    @staticmethod
    def list_by_ids(conn: sqlite3.Connection, user_ids: Sequence[str]) -> dict[str, dict[str, Any]]:
        unique_ids = list(dict.fromkeys(user_ids))
        if not unique_ids:
            return {}
        placeholders = ",".join("?" for _ in unique_ids)
        rows = conn.execute(
            f"SELECT * FROM users WHERE id IN ({placeholders})",
            unique_ids,
        ).fetchall()
        return {str(row["id"]): dict(row) for row in rows}


class MenuRepository:
    @staticmethod
    def get_slot(conn: sqlite3.Connection, week_key: str, meal_slot: str) -> dict[str, Any] | None:
        row = conn.execute(
            "SELECT * FROM menu_slots WHERE week_key = ? AND meal_slot = ?",
            (week_key, meal_slot),
        ).fetchone()
        return row_to_dict(row)

    @staticmethod
    def list_slots_for_week(conn: sqlite3.Connection, week_key: str) -> dict[str, dict[str, Any]]:
        rows = conn.execute(
            "SELECT * FROM menu_slots WHERE week_key = ?",
            (week_key,),
        ).fetchall()
        return {str(row["meal_slot"]): dict(row) for row in rows}

    @staticmethod
    def upsert_slot(
        conn: sqlite3.Connection,
        *,
        week_key: str,
        meal_slot: str,
        sheet_title: Any = UNSET,
        date_range_text: Any = UNSET,
        canonical_submission_id: Any = UNSET,
        canonical_clarity_score: float | None = None,
    ) -> dict[str, Any]:
        """Upsert menu_slots row preserving UNSET columns on conflict."""
        slot_id = f"{week_key}:{meal_slot}"
        now = utc_now_iso()

        insert_sheet_title = None if sheet_title is UNSET else sheet_title
        insert_date_range = None if date_range_text is UNSET else date_range_text
        insert_canonical_id = None if canonical_submission_id is UNSET else canonical_submission_id
        insert_clarity = 0.0 if canonical_clarity_score is None else float(canonical_clarity_score)

        update_clauses: list[str] = ["updated_at = excluded.updated_at"]
        if sheet_title is not UNSET:
            update_clauses.append("sheet_title = excluded.sheet_title")
        if date_range_text is not UNSET:
            update_clauses.append("date_range_text = excluded.date_range_text")
        if canonical_submission_id is not UNSET:
            update_clauses.append("canonical_submission_id = excluded.canonical_submission_id")
        if canonical_clarity_score is not None:
            update_clauses.append("canonical_clarity_score = excluded.canonical_clarity_score")

        conn.execute(
            f"""
            INSERT INTO menu_slots (
                id, week_key, meal_slot, sheet_title, date_range_text,
                canonical_submission_id, canonical_clarity_score, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (week_key, meal_slot) DO UPDATE SET
                {", ".join(update_clauses)}
            """,
            (
                slot_id,
                week_key,
                meal_slot,
                insert_sheet_title,
                insert_date_range,
                insert_canonical_id,
                insert_clarity,
                now,
                now,
            ),
        )
        slot = MenuRepository.get_slot(conn, week_key, meal_slot)
        assert slot is not None
        return slot

    @staticmethod
    def create_revision(
        conn: sqlite3.Connection,
        *,
        week_key: str,
        meal_slot: str,
        user_id: str,
        action_type: str,
        submission_id: str | None = None,
        diff_summary_json: str = "{}",
        note: str | None = None,
        points_awarded: int = 0,
    ) -> dict[str, Any]:
        revision_id = str(uuid4())
        now = utc_now_iso()
        conn.execute(
            """
            INSERT INTO menu_revisions (
                id, week_key, meal_slot, user_id, submission_id,
                action_type, diff_summary_json, note, points_awarded, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                revision_id,
                week_key,
                meal_slot,
                user_id,
                submission_id,
                action_type,
                diff_summary_json,
                note,
                points_awarded,
                now,
            ),
        )
        row = conn.execute(
            """
            SELECT r.*,
                   u.nickname AS user_nickname,
                   u.avatar_type AS user_avatar_type,
                   u.avatar_value AS user_avatar_value
            FROM menu_revisions r
            JOIN users u ON u.id = r.user_id
            WHERE r.id = ?
            """,
            (revision_id,),
        ).fetchone()
        assert row is not None
        return dict(row)

    @staticmethod
    def list_recent_revisions(
        conn: sqlite3.Connection,
        *,
        week_key: str | None = None,
        meal_slot: str | None = None,
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        where_clauses: list[str] = []
        params: list[Any] = []
        if week_key is not None:
            where_clauses.append("r.week_key = ?")
            params.append(week_key)
        if meal_slot is not None:
            where_clauses.append("r.meal_slot = ?")
            params.append(meal_slot)
        where_sql = f"WHERE {' AND '.join(where_clauses)}" if where_clauses else ""
        params.append(limit)
        rows = conn.execute(
            f"""
            SELECT r.*,
                   u.nickname AS user_nickname,
                   u.avatar_type AS user_avatar_type,
                   u.avatar_value AS user_avatar_value
            FROM menu_revisions r
            JOIN users u ON u.id = r.user_id
            {where_sql}
            ORDER BY r.created_at DESC, r.rowid DESC
            LIMIT ?
            """,
            params,
        ).fetchall()
        return [dict(row) for row in rows]


class SubmissionRepository:
    _BASE_SELECT = """
        SELECT s.*,
               u.nickname AS uploader_nickname,
               u.avatar_type AS uploader_avatar_type,
               u.avatar_value AS uploader_avatar_value
        FROM photo_submissions s
        JOIN users u ON u.id = s.user_id
    """

    @staticmethod
    def create_draft(
        conn: sqlite3.Connection,
        *,
        submission_id: str | None = None,
        week_key: str,
        meal_slot: str,
        user_id: str,
        original_path: str,
        cropped_path: str,
        thumb_path: str,
        crop_box_json: str | None,
        sha256: str,
        dhash: str,
        width: int,
        height: int,
        file_size: int,
        clarity_score: float,
        clarity_breakdown_json: str,
        clarity_grade: str,
        ocr_confidence: float,
        parsed_title: str | None = None,
        parsed_date_range: str | None = None,
        parsed_items_json: str = "[]",
        glare_cells_json: str = "[]",
        visual_match_score: float = 0.0,
        item_match_ratio: float = 0.0,
        diff_summary_json: str = "{}",
        is_near_duplicate: bool = False,
        duplicate_of_submission_id: str | None = None,
        dhash_distance: int | None = None,
    ) -> dict[str, Any]:
        sid = submission_id or str(uuid4())
        now = utc_now_iso()
        conn.execute(
            """
            INSERT INTO photo_submissions (
                id, week_key, meal_slot, user_id, status,
                original_path, cropped_path, thumb_path, crop_box_json,
                sha256, dhash, is_near_duplicate, duplicate_of_submission_id, dhash_distance,
                width, height, file_size,
                clarity_score, clarity_breakdown_json, clarity_grade, ocr_confidence,
                parsed_title, parsed_date_range, parsed_items_json, glare_cells_json,
                visual_match_score, item_match_ratio, diff_summary_json,
                is_canonical, is_marked_incomplete, points_awarded,
                created_at, confirmed_at
            )
            VALUES (
                ?, ?, ?, ?, 'draft',
                ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?, ?,
                ?, ?, ?,
                0, 0, 0,
                ?, NULL
            )
            """,
            (
                sid,
                week_key,
                meal_slot,
                user_id,
                original_path,
                cropped_path,
                thumb_path,
                crop_box_json,
                sha256,
                dhash,
                1 if is_near_duplicate else 0,
                duplicate_of_submission_id,
                dhash_distance,
                width,
                height,
                file_size,
                clarity_score,
                clarity_breakdown_json,
                clarity_grade,
                ocr_confidence,
                parsed_title,
                parsed_date_range,
                parsed_items_json,
                glare_cells_json,
                visual_match_score,
                item_match_ratio,
                diff_summary_json,
                now,
            ),
        )
        created = SubmissionRepository.get_by_id(conn, sid)
        assert created is not None
        return created

    @staticmethod
    def get_by_id(conn: sqlite3.Connection, submission_id: str) -> dict[str, Any] | None:
        row = conn.execute(
            f"{SubmissionRepository._BASE_SELECT} WHERE s.id = ?",
            (submission_id,),
        ).fetchone()
        return row_to_dict(row)

    @staticmethod
    def get_canonical(
        conn: sqlite3.Connection, week_key: str, meal_slot: str
    ) -> dict[str, Any] | None:
        row = conn.execute(
            f"""
            {SubmissionRepository._BASE_SELECT}
            WHERE s.week_key = ? AND s.meal_slot = ? AND s.is_canonical = 1
            """,
            (week_key, meal_slot),
        ).fetchone()
        return row_to_dict(row)

    @staticmethod
    def get_canonicals_for_week(
        conn: sqlite3.Connection, week_key: str
    ) -> dict[str, dict[str, Any]]:
        rows = conn.execute(
            f"""
            {SubmissionRepository._BASE_SELECT}
            WHERE s.week_key = ? AND s.is_canonical = 1
            """,
            (week_key,),
        ).fetchall()
        return {str(row["meal_slot"]): dict(row) for row in rows}

    @staticmethod
    def list_confirmed_by_slot(
        conn: sqlite3.Connection, week_key: str, meal_slot: str
    ) -> list[dict[str, Any]]:
        rows = conn.execute(
            f"""
            {SubmissionRepository._BASE_SELECT}
            WHERE s.week_key = ? AND s.meal_slot = ? AND s.status = 'confirmed'
            ORDER BY s.is_canonical DESC, s.clarity_score DESC, s.created_at ASC
            """,
            (week_key, meal_slot),
        ).fetchall()
        return [dict(row) for row in rows]

    @staticmethod
    def count_confirmed_by_slot_for_week(
        conn: sqlite3.Connection, week_key: str
    ) -> dict[str, int]:
        counts: dict[str, int] = {slot: 0 for slot in MEAL_SLOTS}
        rows = conn.execute(
            """
            SELECT meal_slot, COUNT(*) AS cnt
            FROM photo_submissions
            WHERE week_key = ? AND status = 'confirmed'
            GROUP BY meal_slot
            """,
            (week_key,),
        ).fetchall()
        for row in rows:
            counts[str(row["meal_slot"])] = int(row["cnt"])
        return counts

    @staticmethod
    def find_confirmed_by_sha256(
        conn: sqlite3.Connection,
        week_key: str,
        meal_slot: str,
        sha256: str,
        *,
        exclude_id: str | None = None,
    ) -> dict[str, Any] | None:
        if exclude_id is not None:
            row = conn.execute(
                f"""
                {SubmissionRepository._BASE_SELECT}
                WHERE s.week_key = ? AND s.meal_slot = ? AND s.status = 'confirmed'
                  AND s.sha256 = ? AND s.id != ?
                LIMIT 1
                """,
                (week_key, meal_slot, sha256, exclude_id),
            ).fetchone()
        else:
            row = conn.execute(
                f"""
                {SubmissionRepository._BASE_SELECT}
                WHERE s.week_key = ? AND s.meal_slot = ? AND s.status = 'confirmed'
                  AND s.sha256 = ?
                LIMIT 1
                """,
                (week_key, meal_slot, sha256),
            ).fetchone()
        return row_to_dict(row)

    @staticmethod
    def list_confirmed_hashes_by_slot(
        conn: sqlite3.Connection, week_key: str, meal_slot: str
    ) -> list[dict[str, Any]]:
        rows = conn.execute(
            """
            SELECT id, sha256, dhash, clarity_score, is_canonical
            FROM photo_submissions
            WHERE week_key = ? AND meal_slot = ? AND status = 'confirmed'
            ORDER BY is_canonical DESC, clarity_score DESC, created_at ASC
            """,
            (week_key, meal_slot),
        ).fetchall()
        return [dict(row) for row in rows]

    @staticmethod
    def demote_canonical(
        conn: sqlite3.Connection,
        week_key: str,
        meal_slot: str,
        *,
        mark_incomplete: bool = False,
    ) -> dict[str, Any] | None:
        current = SubmissionRepository.get_canonical(conn, week_key, meal_slot)
        if current is None:
            return None
        if mark_incomplete:
            conn.execute(
                """
                UPDATE photo_submissions
                SET is_canonical = 0, is_marked_incomplete = 1
                WHERE id = ?
                """,
                (current["id"],),
            )
        else:
            conn.execute(
                "UPDATE photo_submissions SET is_canonical = 0 WHERE id = ?",
                (current["id"],),
            )
        return SubmissionRepository.get_by_id(conn, str(current["id"]))

    @staticmethod
    def mark_confirmed(
        conn: sqlite3.Connection,
        submission_id: str,
        *,
        is_canonical: bool,
        points_awarded: int,
        parsed_title: Any = UNSET,
        parsed_date_range: Any = UNSET,
        diff_summary_json: str | None = None,
        is_near_duplicate: bool | None = None,
        duplicate_of_submission_id: Any = UNSET,
        dhash_distance: Any = UNSET,
    ) -> dict[str, Any] | None:
        """Transition a draft submission to confirmed inside BEGIN IMMEDIATE.

        If ``is_canonical=True`` and an existing canonical exists for the slot,
        callers must invoke ``demote_canonical()`` before ``mark_confirmed()``.
        """
        now = utc_now_iso()
        updates = [
            "status = 'confirmed'",
            "is_canonical = ?",
            "points_awarded = ?",
            "confirmed_at = ?",
        ]
        params: list[Any] = [1 if is_canonical else 0, int(points_awarded), now]

        if parsed_title is not UNSET:
            updates.append("parsed_title = ?")
            params.append(parsed_title)
        if parsed_date_range is not UNSET:
            updates.append("parsed_date_range = ?")
            params.append(parsed_date_range)
        if diff_summary_json is not None:
            updates.append("diff_summary_json = ?")
            params.append(diff_summary_json)
        if is_near_duplicate is not None:
            updates.append("is_near_duplicate = ?")
            params.append(1 if is_near_duplicate else 0)
        if duplicate_of_submission_id is not UNSET:
            updates.append("duplicate_of_submission_id = ?")
            params.append(duplicate_of_submission_id)
        if dhash_distance is not UNSET:
            updates.append("dhash_distance = ?")
            params.append(dhash_distance)

        params.append(submission_id)
        cursor = conn.execute(
            f"UPDATE photo_submissions SET {', '.join(updates)} WHERE id = ?",
            params,
        )
        if cursor.rowcount == 0:
            return None
        return SubmissionRepository.get_by_id(conn, submission_id)

    @staticmethod
    def promote_canonical(
        conn: sqlite3.Connection,
        week_key: str,
        meal_slot: str,
        target_submission_id: str,
        *,
        mark_previous_incomplete: bool = False,
    ) -> tuple[dict[str, Any], dict[str, Any] | None]:
        """Atomically switch canonical submission for (week_key, meal_slot) inside BEGIN IMMEDIATE."""
        target = SubmissionRepository.get_by_id(conn, target_submission_id)
        if target is None:
            raise ValueError(f"Submission {target_submission_id!r} not found")
        if target["week_key"] != week_key or target["meal_slot"] != meal_slot:
            raise ValueError(
                f"Submission {target_submission_id!r} does not belong to ({week_key}, {meal_slot})"
            )
        if target["status"] != "confirmed":
            raise ValueError(f"Submission {target_submission_id!r} is not confirmed")

        if int(target["is_canonical"]) == 1:
            MenuRepository.upsert_slot(
                conn,
                week_key=week_key,
                meal_slot=meal_slot,
                canonical_submission_id=str(target["id"]),
                canonical_clarity_score=float(target["clarity_score"]),
            )
            return target, None

        previous = SubmissionRepository.demote_canonical(
            conn,
            week_key,
            meal_slot,
            mark_incomplete=mark_previous_incomplete,
        )
        conn.execute(
            """
            UPDATE photo_submissions
            SET is_canonical = 1, is_marked_incomplete = 0
            WHERE id = ?
            """,
            (target_submission_id,),
        )
        MenuRepository.upsert_slot(
            conn,
            week_key=week_key,
            meal_slot=meal_slot,
            canonical_submission_id=target_submission_id,
            canonical_clarity_score=float(target["clarity_score"]),
        )
        promoted = SubmissionRepository.get_by_id(conn, target_submission_id)
        assert promoted is not None
        return promoted, previous


class DishRepository:
    @staticmethod
    def _select_clause(voter_key: str | None) -> tuple[str, list[Any]]:
        if voter_key is not None:
            sql = """
                SELECT d.*,
                       u.nickname AS last_editor_nickname,
                       CASE WHEN dc.voter_key IS NOT NULL THEN 1 ELSE 0 END AS user_craved
                FROM dish_items d
                LEFT JOIN users u ON u.id = d.last_editor_id
                LEFT JOIN dish_cravings dc ON dc.dish_id = d.id AND dc.voter_key = ?
            """
            return sql, [voter_key]
        sql = """
            SELECT d.*,
                   u.nickname AS last_editor_nickname,
                   0 AS user_craved
            FROM dish_items d
            LEFT JOIN users u ON u.id = d.last_editor_id
        """
        return sql, []

    @staticmethod
    def _normalize_row(row: sqlite3.Row | None) -> dict[str, Any] | None:
        if row is None:
            return None
        data = dict(row)
        data["needs_review"] = bool(data["needs_review"])
        data["is_deleted"] = bool(data["is_deleted"])
        data["user_craved"] = bool(data["user_craved"])
        return data

    @staticmethod
    def get_by_id(
        conn: sqlite3.Connection,
        dish_id: str,
        *,
        voter_key: str | None = None,
        include_deleted: bool = False,
    ) -> dict[str, Any] | None:
        select_sql, params = DishRepository._select_clause(voter_key)
        where = "WHERE d.id = ?" if include_deleted else "WHERE d.id = ? AND d.is_deleted = 0"
        params.append(dish_id)
        row = conn.execute(f"{select_sql} {where}", params).fetchone()
        return DishRepository._normalize_row(row)

    @staticmethod
    def list_active_by_slot(
        conn: sqlite3.Connection,
        week_key: str,
        meal_slot: str,
        *,
        day_of_week: int | None = None,
        voter_key: str | None = None,
    ) -> list[dict[str, Any]]:
        select_sql, params = DishRepository._select_clause(voter_key)
        where_clauses = ["d.week_key = ?", "d.meal_slot = ?", "d.is_deleted = 0"]
        params.extend([week_key, meal_slot])
        if day_of_week is not None:
            where_clauses.append("d.day_of_week = ?")
            params.append(day_of_week)
        rows = conn.execute(
            f"""
            {select_sql}
            WHERE {" AND ".join(where_clauses)}
            ORDER BY d.day_of_week ASC, d.sort_order ASC, d.created_at ASC, d.id ASC
            """,
            params,
        ).fetchall()
        return [d for r in rows if (d := DishRepository._normalize_row(r)) is not None]

    @staticmethod
    def list_active_by_week(
        conn: sqlite3.Connection,
        week_key: str,
        *,
        voter_key: str | None = None,
    ) -> list[dict[str, Any]]:
        select_sql, params = DishRepository._select_clause(voter_key)
        params.append(week_key)
        rows = conn.execute(
            f"""
            {select_sql}
            WHERE d.week_key = ? AND d.is_deleted = 0
            ORDER BY d.meal_slot ASC, d.day_of_week ASC, d.sort_order ASC, d.created_at ASC, d.id ASC
            """,
            params,
        ).fetchall()
        return [d for r in rows if (d := DishRepository._normalize_row(r)) is not None]

    @staticmethod
    def list_top_cravings(
        conn: sqlite3.Connection,
        week_key: str,
        meal_slot: str,
        day_of_week: int,
        *,
        limit: int = 3,
        voter_key: str | None = None,
    ) -> list[dict[str, Any]]:
        select_sql, params = DishRepository._select_clause(voter_key)
        params.extend([week_key, meal_slot, day_of_week, limit])
        rows = conn.execute(
            f"""
            {select_sql}
            WHERE d.week_key = ? AND d.meal_slot = ? AND d.day_of_week = ?
              AND d.is_deleted = 0 AND d.craving_count > 0
            ORDER BY d.craving_count DESC, d.confirm_count DESC, d.sort_order ASC, d.id ASC
            LIMIT ?
            """,
            params,
        ).fetchall()
        return [d for r in rows if (d := DishRepository._normalize_row(r)) is not None]

    @staticmethod
    def create_dish(
        conn: sqlite3.Connection,
        *,
        dish_id: str | None = None,
        week_key: str,
        meal_slot: str,
        day_of_week: int,
        category: str,
        name: str,
        normalized_name: str,
        price_yuan: float | None = None,
        tags_json: str = "[]",
        sort_order: int = 0,
        source_submission_id: str | None = None,
        last_editor_id: str | None = None,
        ocr_confidence: float = 1.0,
        needs_review: bool = False,
        review_reason: str | None = None,
        confirm_count: int = 1,
        initial_confirmer_user_id: str | None = None,
    ) -> dict[str, Any]:
        did = dish_id or str(uuid4())
        now = utc_now_iso()
        initial_count = 1 if initial_confirmer_user_id is not None else int(confirm_count)
        conn.execute(
            """
            INSERT INTO dish_items (
                id, week_key, meal_slot, day_of_week, category,
                name, normalized_name, price_yuan, tags_json, sort_order,
                source_submission_id, last_editor_id, ocr_confidence,
                needs_review, review_reason, confirm_count, craving_count,
                is_deleted, created_at, updated_at
            )
            VALUES (
                ?, ?, ?, ?, ?,
                ?, ?, ?, ?, ?,
                ?, ?, ?,
                ?, ?, ?, 0,
                0, ?, ?
            )
            """,
            (
                did,
                week_key,
                meal_slot,
                day_of_week,
                category,
                name,
                normalized_name,
                price_yuan,
                tags_json,
                sort_order,
                source_submission_id,
                last_editor_id,
                ocr_confidence,
                1 if needs_review else 0,
                review_reason,
                initial_count,
                now,
                now,
            ),
        )
        if initial_confirmer_user_id is not None:
            conn.execute(
                """
                INSERT OR IGNORE INTO dish_confirmations (dish_id, user_id, submission_id, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (did, initial_confirmer_user_id, source_submission_id, now),
            )
            conn.execute(
                """
                UPDATE dish_items
                SET confirm_count = (SELECT COUNT(*) FROM dish_confirmations WHERE dish_id = ?)
                WHERE id = ?
                """,
                (did, did),
            )
        created = DishRepository.get_by_id(conn, did)
        assert created is not None
        return created

    @staticmethod
    def update_dish(
        conn: sqlite3.Connection,
        dish_id: str,
        *,
        category: str | None = None,
        name: str | None = None,
        normalized_name: str | None = None,
        price_yuan: Any = UNSET,
        tags_json: str | None = None,
        sort_order: int | None = None,
        ocr_confidence: float | None = None,
        needs_review: bool | None = None,
        review_reason: Any = UNSET,
        source_submission_id: Any = UNSET,
        last_editor_id: str | None = None,
    ) -> dict[str, Any] | None:
        updates: list[str] = []
        params: list[Any] = []

        if category is not None:
            updates.append("category = ?")
            params.append(category)
        if name is not None:
            updates.append("name = ?")
            params.append(name)
        if normalized_name is not None:
            updates.append("normalized_name = ?")
            params.append(normalized_name)
        if price_yuan is not UNSET:
            updates.append("price_yuan = ?")
            params.append(price_yuan)
        if tags_json is not None:
            updates.append("tags_json = ?")
            params.append(tags_json)
        if sort_order is not None:
            updates.append("sort_order = ?")
            params.append(sort_order)
        if ocr_confidence is not None:
            updates.append("ocr_confidence = ?")
            params.append(ocr_confidence)
        if needs_review is not None:
            updates.append("needs_review = ?")
            params.append(1 if needs_review else 0)
        if review_reason is not UNSET:
            updates.append("review_reason = ?")
            params.append(review_reason)
        if source_submission_id is not UNSET:
            updates.append("source_submission_id = ?")
            params.append(source_submission_id)
        if last_editor_id is not None:
            updates.append("last_editor_id = ?")
            params.append(last_editor_id)

        if updates:
            updates.append("updated_at = ?")
            params.append(utc_now_iso())
            params.append(dish_id)
            cursor = conn.execute(
                f"UPDATE dish_items SET {', '.join(updates)} WHERE id = ? AND is_deleted = 0",
                params,
            )
            if cursor.rowcount == 0:
                return None

        return DishRepository.get_by_id(conn, dish_id)

    @staticmethod
    def soft_delete_dish(
        conn: sqlite3.Connection, dish_id: str, *, last_editor_id: str | None = None
    ) -> bool:
        now = utc_now_iso()
        if last_editor_id is not None:
            cursor = conn.execute(
                """
                UPDATE dish_items
                SET is_deleted = 1, last_editor_id = ?, updated_at = ?
                WHERE id = ? AND is_deleted = 0
                """,
                (last_editor_id, now, dish_id),
            )
        else:
            cursor = conn.execute(
                """
                UPDATE dish_items
                SET is_deleted = 1, updated_at = ?
                WHERE id = ? AND is_deleted = 0
                """,
                (now, dish_id),
            )
        return cursor.rowcount == 1

    @staticmethod
    def add_confirmation(
        conn: sqlite3.Connection,
        dish_id: str,
        user_id: str,
        *,
        submission_id: str | None = None,
    ) -> bool:
        """Idempotently record a user's confirmation on dish_id and sync confirm_count."""
        now = utc_now_iso()
        cursor = conn.execute(
            """
            INSERT OR IGNORE INTO dish_confirmations (dish_id, user_id, submission_id, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (dish_id, user_id, submission_id, now),
        )
        if cursor.rowcount == 1:
            conn.execute(
                """
                UPDATE dish_items
                SET confirm_count = (SELECT COUNT(*) FROM dish_confirmations WHERE dish_id = ?),
                    updated_at = ?
                WHERE id = ?
                """,
                (dish_id, now, dish_id),
            )
            return True
        return False

    @staticmethod
    def add_confirmations_bulk(
        conn: sqlite3.Connection,
        dish_ids: Sequence[str],
        user_id: str,
        *,
        submission_id: str | None = None,
    ) -> int:
        unique_ids = list(dict.fromkeys(dish_ids))
        if not unique_ids:
            return 0
        added = 0
        for dish_id in unique_ids:
            if DishRepository.add_confirmation(
                conn, dish_id, user_id, submission_id=submission_id
            ):
                added += 1
        return added

    @staticmethod
    def toggle_craving(
        conn: sqlite3.Connection, dish_id: str, voter_key: str
    ) -> dict[str, Any] | None:
        """Atomically toggle dish_cravings and recompute dish_items.craving_count."""
        dish_row = conn.execute(
            """
            SELECT id, week_key, meal_slot, day_of_week
            FROM dish_items
            WHERE id = ? AND is_deleted = 0
            """,
            (dish_id,),
        ).fetchone()
        if dish_row is None:
            return None

        existing = conn.execute(
            "SELECT 1 FROM dish_cravings WHERE dish_id = ? AND voter_key = ?",
            (dish_id, voter_key),
        ).fetchone()

        now = utc_now_iso()
        if existing is not None:
            conn.execute(
                "DELETE FROM dish_cravings WHERE dish_id = ? AND voter_key = ?",
                (dish_id, voter_key),
            )
            user_craved = False
        else:
            conn.execute(
                "INSERT INTO dish_cravings (dish_id, voter_key, created_at) VALUES (?, ?, ?)",
                (dish_id, voter_key, now),
            )
            user_craved = True

        count_row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM dish_cravings WHERE dish_id = ?",
            (dish_id,),
        ).fetchone()
        craving_count = int(count_row["cnt"]) if count_row is not None else 0

        conn.execute(
            "UPDATE dish_items SET craving_count = ?, updated_at = ? WHERE id = ?",
            (craving_count, now, dish_id),
        )
        return {
            "dish_id": str(dish_row["id"]),
            "craving_count": craving_count,
            "user_craved": user_craved,
            "week_key": str(dish_row["week_key"]),
            "meal_slot": str(dish_row["meal_slot"]),
            "day_of_week": int(dish_row["day_of_week"]),
        }

    @staticmethod
    def search_dishes(
        conn: sqlite3.Connection,
        query: str,
        *,
        week_key: str | None = None,
        meal_slot: str | None = None,
        needs_review_only: bool = False,
        voter_key: str | None = None,
        limit: int = 100,
    ) -> list[dict[str, Any]]:
        select_sql, params = DishRepository._select_clause(voter_key)
        where_clauses = ["d.is_deleted = 0"]

        stripped = query.strip()
        if stripped:
            pattern = f"%{_escape_like(stripped)}%"
            where_clauses.append(
                "(d.name LIKE ? ESCAPE '\\' OR d.normalized_name LIKE ? ESCAPE '\\' OR d.category LIKE ? ESCAPE '\\')"
            )
            params.extend([pattern, pattern, pattern])

        if week_key is not None:
            where_clauses.append("d.week_key = ?")
            params.append(week_key)
        if meal_slot is not None:
            where_clauses.append("d.meal_slot = ?")
            params.append(meal_slot)
        if needs_review_only:
            where_clauses.append("d.needs_review = 1")

        params.append(limit)
        rows = conn.execute(
            f"""
            {select_sql}
            WHERE {" AND ".join(where_clauses)}
            ORDER BY d.week_key DESC, d.meal_slot ASC, d.day_of_week ASC, d.sort_order ASC, d.id ASC
            LIMIT ?
            """,
            params,
        ).fetchall()
        return [d for r in rows if (d := DishRepository._normalize_row(r)) is not None]


class LedgerAndBadgeRepository:
    @staticmethod
    def award_points(
        conn: sqlite3.Connection,
        *,
        user_id: str,
        week_key: str,
        meal_slot: str | None,
        submission_id: str | None,
        reason_code: str,
        points: int,
        idempotency_key: str,
        meta_json: str = "{}",
    ) -> bool:
        """Append positive points idempotently and atomically increment users.total_points."""
        if not isinstance(points, int) or isinstance(points, bool) or points <= 0:
            raise ValueError(f"points must be a positive integer, got {points!r}")

        now = utc_now_iso()
        ledger_id = str(uuid4())
        cursor = conn.execute(
            """
            INSERT OR IGNORE INTO point_ledger (
                id, user_id, week_key, meal_slot, submission_id,
                reason_code, points, idempotency_key, meta_json, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                ledger_id,
                user_id,
                week_key,
                meal_slot,
                submission_id,
                reason_code,
                points,
                idempotency_key,
                meta_json,
                now,
            ),
        )
        if cursor.rowcount == 1:
            conn.execute(
                """
                UPDATE users
                SET total_points = total_points + ?, updated_at = ?
                WHERE id = ?
                """,
                (points, now, user_id),
            )
            return True
        return False

    @staticmethod
    def sum_points_for_cap(
        conn: sqlite3.Connection,
        *,
        user_id: str,
        week_key: str,
        meal_slot: str,
        reason_code: str,
    ) -> int:
        row = conn.execute(
            """
            SELECT COALESCE(SUM(points), 0) AS total
            FROM point_ledger
            WHERE user_id = ? AND week_key = ? AND meal_slot = ? AND reason_code = ?
            """,
            (user_id, week_key, meal_slot, reason_code),
        ).fetchone()
        return int(row["total"]) if row is not None else 0

    @staticmethod
    def has_idempotency_key(conn: sqlite3.Connection, idempotency_key: str) -> bool:
        row = conn.execute(
            "SELECT 1 FROM point_ledger WHERE idempotency_key = ? LIMIT 1",
            (idempotency_key,),
        ).fetchone()
        return row is not None

    @staticmethod
    def list_user_ledger(
        conn: sqlite3.Connection,
        user_id: str,
        *,
        week_key: str | None = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        if week_key is not None:
            rows = conn.execute(
                """
                SELECT * FROM point_ledger
                WHERE user_id = ? AND week_key = ?
                ORDER BY created_at DESC, rowid DESC
                LIMIT ?
                """,
                (user_id, week_key, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT * FROM point_ledger
                WHERE user_id = ?
                ORDER BY created_at DESC, rowid DESC
                LIMIT ?
                """,
                (user_id, limit),
            ).fetchall()
        return [dict(row) for row in rows]

    @staticmethod
    def unlock_badge(
        conn: sqlite3.Connection,
        user_id: str,
        badge_code: str,
        *,
        meta_json: str = "{}",
    ) -> bool:
        now = utc_now_iso()
        cursor = conn.execute(
            """
            INSERT OR IGNORE INTO user_badges (user_id, badge_code, unlocked_at, meta_json)
            VALUES (?, ?, ?, ?)
            """,
            (user_id, badge_code, now, meta_json),
        )
        return cursor.rowcount == 1

    @staticmethod
    def list_user_badges(conn: sqlite3.Connection, user_id: str) -> list[dict[str, Any]]:
        rows = conn.execute(
            """
            SELECT user_id, badge_code, unlocked_at, meta_json
            FROM user_badges
            WHERE user_id = ?
            ORDER BY unlocked_at ASC, badge_code ASC
            """,
            (user_id,),
        ).fetchall()
        return [dict(row) for row in rows]

    @staticmethod
    def list_badges_for_users(
        conn: sqlite3.Connection, user_ids: Sequence[str]
    ) -> dict[str, list[dict[str, Any]]]:
        unique_ids = list(dict.fromkeys(user_ids))
        if not unique_ids:
            return {}
        placeholders = ",".join("?" for _ in unique_ids)
        rows = conn.execute(
            f"""
            SELECT user_id, badge_code, unlocked_at, meta_json
            FROM user_badges
            WHERE user_id IN ({placeholders})
            ORDER BY unlocked_at ASC, badge_code ASC
            """,
            unique_ids,
        ).fetchall()
        grouped: dict[str, list[dict[str, Any]]] = {uid: [] for uid in unique_ids}
        for row in rows:
            grouped[str(row["user_id"])].append(dict(row))
        return grouped


class LeaderboardRepository:
    @staticmethod
    def get_weekly_leaderboard(
        conn: sqlite3.Connection, week_key: str, *, limit: int = 50
    ) -> list[dict[str, Any]]:
        rows = conn.execute(
            """
            SELECT u.id AS user_id,
                   u.nickname,
                   u.avatar_type,
                   u.avatar_value,
                   SUM(pl.points) AS points,
                   u.total_points,
                   u.uploads_count,
                   u.canonical_wins,
                   u.glare_fills_count,
                   u.corrections_count,
                   u.verifications_count
            FROM point_ledger pl
            JOIN users u ON u.id = pl.user_id
            WHERE pl.week_key = ?
            GROUP BY u.id
            HAVING SUM(pl.points) > 0
            ORDER BY points DESC, u.total_points DESC, u.created_at ASC, u.id ASC
            LIMIT ?
            """,
            (week_key, limit),
        ).fetchall()

        user_ids = [str(row["user_id"]) for row in rows]
        badges_map = LedgerAndBadgeRepository.list_badges_for_users(conn, user_ids)

        entries: list[dict[str, Any]] = []
        for idx, row in enumerate(rows, start=1):
            item = dict(row)
            item["rank"] = idx
            item["points"] = int(item["points"])
            item["badges"] = badges_map.get(str(item["user_id"]), [])
            entries.append(item)
        return entries

    @staticmethod
    def get_all_time_leaderboard(
        conn: sqlite3.Connection, *, limit: int = 50
    ) -> list[dict[str, Any]]:
        rows = conn.execute(
            """
            SELECT u.id AS user_id,
                   u.nickname,
                   u.avatar_type,
                   u.avatar_value,
                   u.total_points AS points,
                   u.total_points,
                   u.uploads_count,
                   u.canonical_wins,
                   u.glare_fills_count,
                   u.corrections_count,
                   u.verifications_count
            FROM users u
            WHERE u.total_points > 0
            ORDER BY u.total_points DESC, u.uploads_count DESC, u.created_at ASC, u.id ASC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()

        user_ids = [str(row["user_id"]) for row in rows]
        badges_map = LedgerAndBadgeRepository.list_badges_for_users(conn, user_ids)

        entries: list[dict[str, Any]] = []
        for idx, row in enumerate(rows, start=1):
            item = dict(row)
            item["rank"] = idx
            item["points"] = int(item["points"])
            item["badges"] = badges_map.get(str(item["user_id"]), [])
            entries.append(item)
        return entries

    @staticmethod
    def get_user_rank(
        conn: sqlite3.Connection,
        user_id: str,
        *,
        scope: str = "week",
        week_key: str | None = None,
    ) -> dict[str, Any] | None:
        if scope not in ("week", "all"):
            raise ValueError(f"Invalid leaderboard scope: {scope!r}")
        if scope == "week" and not week_key:
            raise ValueError("week_key is required when scope == 'week'")

        user = UserRepository.get_by_id(conn, user_id)
        if user is None:
            return None

        if scope == "week":
            cte = """
                WITH ranked AS (
                    SELECT u.id AS user_id,
                           u.nickname,
                           u.avatar_type,
                           u.avatar_value,
                           SUM(pl.points) AS points,
                           u.total_points,
                           u.uploads_count,
                           u.canonical_wins,
                           u.glare_fills_count,
                           u.corrections_count,
                           u.verifications_count,
                           ROW_NUMBER() OVER (
                               ORDER BY SUM(pl.points) DESC, u.total_points DESC, u.created_at ASC, u.id ASC
                           ) AS rank
                    FROM point_ledger pl
                    JOIN users u ON u.id = pl.user_id
                    WHERE pl.week_key = ?
                    GROUP BY u.id
                    HAVING SUM(pl.points) > 0
                )
            """
            base_params: list[Any] = [week_key]
        else:
            cte = """
                WITH ranked AS (
                    SELECT u.id AS user_id,
                           u.nickname,
                           u.avatar_type,
                           u.avatar_value,
                           u.total_points AS points,
                           u.total_points,
                           u.uploads_count,
                           u.canonical_wins,
                           u.glare_fills_count,
                           u.corrections_count,
                           u.verifications_count,
                           ROW_NUMBER() OVER (
                               ORDER BY u.total_points DESC, u.uploads_count DESC, u.created_at ASC, u.id ASC
                           ) AS rank
                    FROM users u
                    WHERE u.total_points > 0
                )
            """
            base_params = []

        my_row = conn.execute(
            f"{cte} SELECT * FROM ranked WHERE user_id = ?",
            [*base_params, user_id],
        ).fetchone()

        if my_row is None:
            min_row = conn.execute(
                f"{cte} SELECT MIN(points) AS min_points FROM ranked",
                base_params,
            ).fetchone()
            min_points = (
                int(min_row["min_points"])
                if min_row is not None and min_row["min_points"] is not None
                else 0
            )
            return {
                "rank": None,
                "points": 0,
                "points_to_next_rank": min_points,
                "entry": None,
            }

        entry = dict(my_row)
        rank = int(entry["rank"])
        my_points = int(entry["points"])
        entry["rank"] = rank
        entry["points"] = my_points
        entry["badges"] = LedgerAndBadgeRepository.list_user_badges(conn, user_id)

        if rank == 1:
            points_to_next_rank = 0
        else:
            above_row = conn.execute(
                f"{cte} SELECT points FROM ranked WHERE rank = ?",
                [*base_params, rank - 1],
            ).fetchone()
            above_points = int(above_row["points"]) if above_row is not None else my_points
            points_to_next_rank = max(0, above_points - my_points)

        return {
            "rank": rank,
            "points": my_points,
            "points_to_next_rank": points_to_next_rank,
            "entry": entry,
        }

    @staticmethod
    def list_recent_activities(
        conn: sqlite3.Connection,
        *,
        week_key: str | None = None,
        limit: int = 20,
    ) -> list[dict[str, Any]]:
        return MenuRepository.list_recent_revisions(conn, week_key=week_key, limit=limit)
