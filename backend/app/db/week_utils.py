"""ISO-8601 week key & Asia/Shanghai office calendar/meal-slot utilities."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
import re
from typing import Literal
from zoneinfo import ZoneInfo

from app.config import BREAKFAST_CUTOFF_MINUTES, DEFAULT_TIMEZONE, LUNCH_CUTOFF_MINUTES

MealSlot = Literal["breakfast", "lunch", "dinner"]

OFFICE_TZ = ZoneInfo(DEFAULT_TIMEZONE)
WEEK_KEY_RE = re.compile(r"\A(\d{4})-W(\d{2})\Z")
MIN_ISO_YEAR = 1970
MAX_ISO_YEAR = 2100
EN_DASH = "\u2013"  # "–"


def now_office(now: datetime | None = None) -> datetime:
    """Return current or given datetime normalized to Asia/Shanghai office timezone.

    Naive datetimes are interpreted as office-local time for ergonomic deterministic testing;
    timezone-aware datetimes are accurately converted to Asia/Shanghai.
    """
    if now is None:
        return datetime.now(OFFICE_TZ)
    if now.tzinfo is None:
        return now.replace(tzinfo=OFFICE_TZ)
    return now.astimezone(OFFICE_TZ)


def now_utc_iso(now: datetime | None = None) -> str:
    """Return UTC ISO-8601 string with Z suffix (YYYY-MM-DDTHH:MM:SSZ)."""
    if now is None:
        dt_utc = datetime.now(timezone.utc)
    elif now.tzinfo is None:
        dt_utc = now.replace(tzinfo=OFFICE_TZ).astimezone(timezone.utc)
    else:
        dt_utc = now.astimezone(timezone.utc)
    return dt_utc.strftime("%Y-%m-%dT%H:%M:%SZ")


def office_date_str(now: datetime | None = None) -> str:
    """Return YYYY-MM-DD calendar date in Asia/Shanghai."""
    return now_office(now).date().isoformat()


def parse_week_key(week_key: str) -> tuple[int, int]:
    """Parse and strictly validate an ISO-8601 week key (YYYY-Www)."""
    if not isinstance(week_key, str):
        raise ValueError(f"Invalid ISO week key: {week_key!r}")
    match = WEEK_KEY_RE.match(week_key)
    if match is None:
        raise ValueError(f"Invalid ISO week key: {week_key!r}")
    year = int(match.group(1))
    week = int(match.group(2))
    if year < MIN_ISO_YEAR or year > MAX_ISO_YEAR:
        raise ValueError(f"Invalid ISO week key: {week_key!r}")
    try:
        date.fromisocalendar(year, week, 1)
    except ValueError as exc:
        raise ValueError(f"Invalid ISO week key: {week_key!r}") from exc
    return year, week


def validate_week_key(week_key: str) -> str:
    """Validate an ISO-8601 week key and return it unchanged."""
    parse_week_key(week_key)
    return week_key


def format_week_key(d: date | datetime) -> str:
    """Format a date or datetime (converted to Asia/Shanghai) into YYYY-Www."""
    # Check datetime BEFORE date because datetime is a subclass of date in Python.
    if isinstance(d, datetime):
        target = now_office(d).date()
    elif isinstance(d, date):
        target = d
    else:
        raise TypeError(f"Expected date or datetime, got {type(d).__name__}")
    iso = target.isocalendar()
    return f"{iso.year:04d}-W{iso.week:02d}"


def current_week_key(now: datetime | None = None) -> str:
    """Return the current ISO-8601 week key in Asia/Shanghai."""
    return format_week_key(now_office(now).date())


def week_bounds(week_key: str) -> tuple[date, date]:
    """Return (Monday, Friday) workweek date bounds for an ISO week key."""
    year, week = parse_week_key(week_key)
    monday = date.fromisocalendar(year, week, 1)
    friday = date.fromisocalendar(year, week, 5)
    return monday, friday


def week_label(week_key: str) -> str:
    """Return compact workweek display label using en-dash, e.g. '12/21–12/25'."""
    monday, friday = week_bounds(week_key)
    return f"{monday:%m/%d}{EN_DASH}{friday:%m/%d}"


def prev_week_key(week_key: str) -> str:
    """Return the ISO week key immediately preceding week_key."""
    monday, _ = week_bounds(week_key)
    return format_week_key(monday - timedelta(days=7))


def next_week_key(week_key: str) -> str:
    """Return the ISO week key immediately following week_key."""
    monday, _ = week_bounds(week_key)
    return format_week_key(monday + timedelta(days=7))


def today_day_of_week(now: datetime | None = None) -> int:
    """Return ISO weekday in Asia/Shanghai (1=Monday .. 7=Sunday)."""
    return now_office(now).isoweekday()


def is_weekend(now: datetime | None = None) -> bool:
    """Return True if Asia/Shanghai local day is Saturday (6) or Sunday (7)."""
    return today_day_of_week(now) >= 6


def effective_workday(day_of_week: int) -> int:
    """Map ISO weekday 1..7 to canteen workday 1..5 (Sat/Sun fallback to Friday=5)."""
    if not isinstance(day_of_week, int) or isinstance(day_of_week, bool) or not (1 <= day_of_week <= 7):
        raise ValueError(f"day_of_week must be an integer between 1 and 7, got {day_of_week!r}")
    return day_of_week if day_of_week <= 5 else 5


def suggested_meal_slot(now: datetime | None = None) -> MealSlot:
    """Suggest meal slot based on Asia/Shanghai clock:
    - < 09:30 (< 570 mins): 'breakfast'
    - 09:30..13:59 (570..839 mins): 'lunch'
    - >= 14:00 (>= 840 mins): 'dinner'
    """
    dt = now_office(now)
    mins = dt.hour * 60 + dt.minute
    if mins < BREAKFAST_CUTOFF_MINUTES:
        return "breakfast"
    if mins < LUNCH_CUTOFF_MINUTES:
        return "lunch"
    return "dinner"


@dataclass(frozen=True)
class WeekContext:
    week_key: str
    week_start_date: str
    week_end_date: str
    label: str
    is_current_week: bool
    today_day_of_week: int
    effective_workday: int
    is_weekend: bool
    suggested_meal_slot: MealSlot
    prev_week_key: str
    next_week_key: str
    office_date: str


def get_week_context(week_key: str | None = None, now: datetime | None = None) -> WeekContext:
    """Build complete calendar/workweek context for a requested or current week."""
    office_now = now_office(now)
    current_wk = current_week_key(office_now)
    target_wk = current_wk if week_key is None else validate_week_key(week_key)
    monday, friday = week_bounds(target_wk)
    dow = office_now.isoweekday()
    return WeekContext(
        week_key=target_wk,
        week_start_date=monday.isoformat(),
        week_end_date=friday.isoformat(),
        label=f"{monday:%m/%d}{EN_DASH}{friday:%m/%d}",
        is_current_week=(target_wk == current_wk),
        today_day_of_week=dow,
        effective_workday=effective_workday(dow),
        is_weekend=(dow >= 6),
        suggested_meal_slot=suggested_meal_slot(office_now),
        prev_week_key=prev_week_key(target_wk),
        next_week_key=next_week_key(target_wk),
        office_date=office_now.date().isoformat(),
    )
