"""SQLite WAL connection and transaction engine."""

from __future__ import annotations

from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
import sqlite3
import threading
from typing import Any, Iterator

from app.config import Settings, get_settings

MIGRATIONS_PATH = Path(__file__).with_name("migrations.sql")

EXPECTED_TABLES = frozenset(
    {
        "users",
        "photo_submissions",
        "menu_slots",
        "dish_items",
        "dish_confirmations",
        "dish_cravings",
        "menu_revisions",
        "point_ledger",
        "user_badges",
    }
)

_DATABASE_CACHE: dict[tuple[Path, int], "Database"] = {}
_CACHE_LOCK = threading.Lock()


def utc_now_iso() -> str:
    """Return canonical UTC ISO-8601 timestamp with microsecond precision and Z suffix."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


class Database:
    """Thread-safe SQLite WAL database engine using per-context connections and explicit transactions."""

    def __init__(self, db_path: Path | str, *, busy_timeout_ms: int = 5000) -> None:
        raw = str(db_path).strip()
        if not raw or raw == ":memory:" or raw.startswith("file::memory:"):
            raise ValueError("Database requires a real filesystem path (':memory:' is not supported for WAL mode).")
        if busy_timeout_ms < 0:
            raise ValueError("busy_timeout_ms must be >= 0")
        self._db_path = Path(db_path).expanduser().resolve()
        self._busy_timeout_ms = int(busy_timeout_ms)

    @property
    def db_path(self) -> Path:
        return self._db_path

    @property
    def busy_timeout_ms(self) -> int:
        return self._busy_timeout_ms

    def _connect(self, *, read_only: bool = False) -> sqlite3.Connection:
        conn = sqlite3.connect(
            str(self._db_path),
            timeout=max(self._busy_timeout_ms / 1000.0, 1.0),
            isolation_level=None,  # explicit BEGIN DEFERRED / BEGIN IMMEDIATE control
            check_same_thread=True,
        )
        conn.row_factory = sqlite3.Row
        try:
            conn.execute(f"PRAGMA busy_timeout = {self._busy_timeout_ms}")
            conn.execute("PRAGMA foreign_keys = ON")
            conn.execute("PRAGMA synchronous = NORMAL")
            conn.execute("PRAGMA temp_store = MEMORY")
            if read_only:
                conn.execute("PRAGMA query_only = ON")
        except Exception:
            conn.close()
            raise
        return conn

    def init_db(self) -> None:
        """Create database directory, enable WAL mode, and run idempotent migrations."""
        self._db_path.parent.mkdir(parents=True, exist_ok=True)
        sql = MIGRATIONS_PATH.read_text(encoding="utf-8")
        conn = self._connect(read_only=False)
        try:
            mode_row = conn.execute("PRAGMA journal_mode = WAL").fetchone()
            mode = str(mode_row[0]).lower() if mode_row else ""
            if mode != "wal":
                raise RuntimeError(f"Failed to enable SQLite WAL mode, got journal_mode={mode!r}")
            conn.execute("PRAGMA foreign_keys = ON")
            conn.execute("PRAGMA synchronous = NORMAL")
            conn.executescript(sql)
            # executescript may reset connection state; re-assert pragmas cleanly.
            conn.execute("PRAGMA foreign_keys = ON")
        finally:
            conn.close()

    @contextmanager
    def read_connection(self) -> Iterator[sqlite3.Connection]:
        """Yield a read-only WAL snapshot connection (PRAGMA query_only = ON + BEGIN DEFERRED)."""
        conn = self._connect(read_only=True)
        try:
            conn.execute("BEGIN DEFERRED")
            yield conn
        finally:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            conn.close()

    @contextmanager
    def immediate_transaction(self) -> Iterator[sqlite3.Connection]:
        """Yield a write connection inside an explicit BEGIN IMMEDIATE transaction."""
        conn = self._connect(read_only=False)
        try:
            conn.execute("BEGIN IMMEDIATE")
            yield conn
            if conn.in_transaction:
                conn.execute("COMMIT")
        except BaseException:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()

    def check_ready(self) -> dict[str, Any]:
        """Verify WAL mode, foreign_keys enforcement, and presence of all 9 tables."""
        if not self._db_path.exists():
            return {
                "ready": False,
                "journal_mode": "missing",
                "foreign_keys": False,
                "tables": [],
            }
        with self.read_connection() as conn:
            jm_row = conn.execute("PRAGMA journal_mode").fetchone()
            fk_row = conn.execute("PRAGMA foreign_keys").fetchone()
            table_rows = conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
            ).fetchall()

        journal_mode = str(jm_row[0]).lower() if jm_row else ""
        foreign_keys = bool(fk_row[0]) if fk_row else False
        tables = [str(row["name"]) for row in table_rows]
        ready = (
            journal_mode == "wal"
            and foreign_keys
            and EXPECTED_TABLES.issubset(tables)
        )
        return {
            "ready": ready,
            "journal_mode": journal_mode,
            "foreign_keys": foreign_keys,
            "tables": tables,
        }


def get_database(
    db_path: Path | str | None = None,
    *,
    settings: Settings | None = None,
) -> Database:
    """Return a cached Database instance for the resolved path."""
    cfg = settings or get_settings()
    resolved = Path(db_path).expanduser().resolve() if db_path is not None else cfg.db_path.resolve()
    key = (resolved, cfg.db_busy_timeout_ms)
    with _CACHE_LOCK:
        db = _DATABASE_CACHE.get(key)
        if db is None:
            db = Database(resolved, busy_timeout_ms=cfg.db_busy_timeout_ms)
            _DATABASE_CACHE[key] = db
        return db


def clear_database_cache() -> None:
    """Clear the Database instance cache (for test isolation)."""
    with _CACHE_LOCK:
        _DATABASE_CACHE.clear()
