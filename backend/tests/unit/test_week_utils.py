"""Unit tests for ISO-8601 week key and Asia/Shanghai office calendar/meal-slot utilities."""

from __future__ import annotations

from datetime import date, datetime, timezone

import pytest

from app.db.week_utils import (
    EN_DASH,
    OFFICE_TZ,
    current_week_key,
    effective_workday,
    format_week_key,
    get_week_context,
    is_weekend,
    next_week_key,
    now_office,
    now_utc_iso,
    office_date_str,
    parse_week_key,
    prev_week_key,
    suggested_meal_slot,
    today_day_of_week,
    validate_week_key,
    week_bounds,
    week_label,
)


@pytest.mark.parametrize(
    ("day", "expected_week_key", "expected_label"),
    [
        (date(2025, 12, 28), "2025-W52", f"12/22{EN_DASH}12/26"),
        (date(2025, 12, 29), "2026-W01", f"12/29{EN_DASH}01/02"),
        (date(2026, 1, 1), "2026-W01", f"12/29{EN_DASH}01/02"),
        (date(2026, 12, 24), "2026-W52", f"12/21{EN_DASH}12/25"),
        (date(2026, 12, 31), "2026-W53", f"12/28{EN_DASH}01/01"),
        (date(2027, 1, 1), "2026-W53", f"12/28{EN_DASH}01/01"),
        (date(2027, 1, 3), "2026-W53", f"12/28{EN_DASH}01/01"),
        (date(2027, 1, 4), "2027-W01", f"01/04{EN_DASH}01/08"),
        (date(2020, 12, 31), "2020-W53", f"12/28{EN_DASH}01/01"),
        (date(2023, 1, 1), "2022-W52", f"12/26{EN_DASH}12/30"),
    ],
)
def test_year_boundaries_and_52_53_week_years(
    day: date, expected_week_key: str, expected_label: str
) -> None:
    assert format_week_key(day) == expected_week_key
    assert validate_week_key(expected_week_key) == expected_week_key
    assert week_label(expected_week_key) == expected_label
    assert "\u2013" in week_label(expected_week_key)


def test_utc_to_shanghai_rollover() -> None:
    # 2025-12-28 17:00 UTC == 2025-12-29 01:00 Asia/Shanghai (Monday of 2026-W01)
    utc_dt = datetime(2025, 12, 28, 17, 0, tzinfo=timezone.utc)
    office_dt = now_office(utc_dt)
    assert office_dt.tzinfo == OFFICE_TZ
    assert office_dt.date() == date(2025, 12, 29)
    assert office_dt.hour == 1
    assert format_week_key(utc_dt) == "2026-W01"
    assert current_week_key(utc_dt) == "2026-W01"
    assert office_date_str(utc_dt) == "2025-12-29"
    assert now_utc_iso(utc_dt) == "2025-12-28T17:00:00Z"


@pytest.mark.parametrize(
    "bad_key",
    [
        "2026-W00",
        "2026-W54",
        "2025-W53",
        "2021-W53",
        "2026-W1",
        "2026-w52",
        "2026-W52\n",
        " 2026-W52",
        "2026-W52 ",
        "not-a-week",
        "1969-W01",
        "2101-W01",
        "",
    ],
)
def test_invalid_week_keys_rejected(bad_key: str) -> None:
    with pytest.raises(ValueError, match="Invalid ISO week key"):
        parse_week_key(bad_key)
    with pytest.raises(ValueError, match="Invalid ISO week key"):
        validate_week_key(bad_key)


def test_prev_and_next_week_round_trips() -> None:
    pairs = [
        ("2025-W52", "2026-W01"),
        ("2026-W52", "2026-W53"),
        ("2026-W53", "2027-W01"),
        ("2020-W53", "2021-W01"),
    ]
    for before, after in pairs:
        assert next_week_key(before) == after
        assert prev_week_key(after) == before


def test_week_bounds_monday_to_friday() -> None:
    mon, fri = week_bounds("2026-W52")
    assert mon == date(2026, 12, 21)
    assert fri == date(2026, 12, 25)
    assert mon.isoweekday() == 1
    assert fri.isoweekday() == 5


@pytest.mark.parametrize(
    ("hour", "minute", "expected_slot"),
    [
        (0, 0, "breakfast"),
        (7, 45, "breakfast"),
        (9, 29, "breakfast"),
        (9, 30, "lunch"),
        (12, 0, "lunch"),
        (13, 59, "lunch"),
        (14, 0, "dinner"),
        (18, 30, "dinner"),
        (23, 59, "dinner"),
    ],
)
def test_suggested_meal_slot_minute_exact_boundaries(
    hour: int, minute: int, expected_slot: str
) -> None:
    dt = datetime(2026, 12, 24, hour, minute, tzinfo=OFFICE_TZ)
    assert suggested_meal_slot(dt) == expected_slot
    # Naive datetime is treated as Asia/Shanghai office time
    naive = datetime(2026, 12, 24, hour, minute)
    assert suggested_meal_slot(naive) == expected_slot


def test_workday_and_weekend_fallback() -> None:
    for dow in range(1, 6):
        assert effective_workday(dow) == dow
    assert effective_workday(6) == 5
    assert effective_workday(7) == 5

    for invalid in (0, 8, -1, True, False):
        with pytest.raises(ValueError):
            effective_workday(invalid)  # type: ignore[arg-type]

    friday = datetime(2026, 12, 25, 12, 0, tzinfo=OFFICE_TZ)
    saturday = datetime(2026, 12, 26, 10, 0, tzinfo=OFFICE_TZ)
    sunday = datetime(2026, 12, 27, 15, 0, tzinfo=OFFICE_TZ)

    assert today_day_of_week(friday) == 5
    assert is_weekend(friday) is False
    assert today_day_of_week(saturday) == 6
    assert is_weekend(saturday) is True
    assert today_day_of_week(sunday) == 7
    assert is_weekend(sunday) is True


def test_get_week_context_current_historical_and_weekend() -> None:
    thu_noon = datetime(2026, 12, 24, 12, 0, tzinfo=OFFICE_TZ)
    ctx_curr = get_week_context(now=thu_noon)
    assert ctx_curr.week_key == "2026-W52"
    assert ctx_curr.week_start_date == "2026-12-21"
    assert ctx_curr.week_end_date == "2026-12-25"
    assert ctx_curr.label == f"12/21{EN_DASH}12/25"
    assert ctx_curr.is_current_week is True
    assert ctx_curr.today_day_of_week == 4
    assert ctx_curr.effective_workday == 4
    assert ctx_curr.is_weekend is False
    assert ctx_curr.suggested_meal_slot == "lunch"
    assert ctx_curr.prev_week_key == "2026-W51"
    assert ctx_curr.next_week_key == "2026-W53"
    assert ctx_curr.office_date == "2026-12-24"

    ctx_prev = get_week_context("2026-W51", now=thu_noon)
    assert ctx_prev.is_current_week is False
    assert ctx_prev.week_key == "2026-W51"

    sat_dinner = datetime(2026, 12, 26, 18, 0, tzinfo=OFFICE_TZ)
    ctx_wknd = get_week_context(now=sat_dinner)
    assert ctx_wknd.is_weekend is True
    assert ctx_wknd.today_day_of_week == 6
    assert ctx_wknd.effective_workday == 5
    assert ctx_wknd.suggested_meal_slot == "dinner"
