import type { DayOfWeek, IsoWeekday, MealSlot, WeekKey } from "../types";

export interface ShanghaiDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export interface WorkdayInfo {
  dayOfWeek: DayOfWeek;
  shortLabel: string;
  dayNumber: string;
  dateStr: string;
  isoDate: string;
}

export interface ParsedIsoWeek {
  weekKey: WeekKey;
  weekStartDate: string;
  weekEndDate: string;
  label: string;
  days: WorkdayInfo[];
}

const WEEKDAY_SHORT: Record<DayOfWeek, string> = {
  1: "周一",
  2: "周二",
  3: "周三",
  4: "周四",
  5: "周五",
};

const WEEK_KEY_REGEX = /^(\d{4})-W(0[1-9]|[1-4]\d|5[0-3])$/;

export function getDayShortLabel(day: DayOfWeek): string {
  return WEEKDAY_SHORT[day];
}

export function getShanghaiNow(date: Date = new Date()): ShanghaiDateParts {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const map: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== "literal") {
        map[part.type] = Number.parseInt(part.value, 10);
      }
    }
    return {
      year: map.year,
      month: map.month,
      day: map.day,
      hour: map.hour === 24 ? 0 : map.hour,
      minute: map.minute,
    };
  } catch {
    const utcMs = date.getTime() + 8 * 60 * 60 * 1000;
    const d = new Date(utcMs);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
      hour: d.getUTCHours(),
      minute: d.getUTCMinutes(),
    };
  }
}

export function getIsoWeekday(year: number, month: number, day: number): IsoWeekday {
  const d = new Date(Date.UTC(year, month - 1, day));
  const raw = d.getUTCDay();
  return (raw === 0 ? 7 : raw) as IsoWeekday;
}

export function dateToIsoWeekKey(year: number, month: number, day: number): WeekKey {
  const d = new Date(Date.UTC(year, month - 1, day));
  const isoDay = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - isoDay);
  const isoYear = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const diffDays = Math.floor((d.getTime() - yearStart.getTime()) / 86400000);
  const weekNum = Math.floor(diffDays / 7) + 1;
  return `${isoYear}-W${String(weekNum).padStart(2, "0")}`;
}

export function getCurrentShanghaiWeekInfo(date: Date = new Date()): {
  weekKey: WeekKey;
  isoWeekday: IsoWeekday;
  isWeekend: boolean;
  defaultSelectedDay: DayOfWeek;
  suggestedMealSlot: MealSlot;
} {
  const now = getShanghaiNow(date);
  const weekKey = dateToIsoWeekKey(now.year, now.month, now.day);
  const isoWeekday = getIsoWeekday(now.year, now.month, now.day);
  const isWeekend = isoWeekday >= 6;
  const defaultSelectedDay: DayOfWeek = isWeekend ? 5 : (isoWeekday as DayOfWeek);
  const suggestedMealSlot = getSuggestedMealSlot(now.hour, now.minute);
  return {
    weekKey,
    isoWeekday,
    isWeekend,
    defaultSelectedDay,
    suggestedMealSlot,
  };
}

export function getSuggestedMealSlot(hour: number, minute: number): MealSlot {
  const totalMinutes = hour * 60 + minute;
  if (totalMinutes < 9 * 60 + 30) {
    return "breakfast";
  }
  if (totalMinutes < 14 * 60) {
    return "lunch";
  }
  return "dinner";
}

function formatUtcDate(d: Date): {
  isoDate: string;
  mmdd: string;
  dayNumber: string;
} {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return {
    isoDate: `${y}-${m}-${day}`,
    mmdd: `${m}/${day}`,
    dayNumber: day,
  };
}

export function isValidWeekKey(weekKey: string): boolean {
  return WEEK_KEY_REGEX.test(weekKey);
}

export function parseIsoWeekKey(weekKey: WeekKey): ParsedIsoWeek {
  const match = WEEK_KEY_REGEX.exec(weekKey);
  if (!match) {
    const fallback = getCurrentShanghaiWeekInfo().weekKey;
    return parseIsoWeekKey(fallback);
  }
  const isoYear = Number.parseInt(match[1], 10);
  const weekNum = Number.parseInt(match[2], 10);

  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4IsoDay = jan4.getUTCDay() || 7;
  const week1MondayMs = jan4.getTime() - (jan4IsoDay - 1) * 86400000;
  const mondayMs = week1MondayMs + (weekNum - 1) * 7 * 86400000;

  const days: WorkdayInfo[] = [];
  for (let i = 0; i < 5; i += 1) {
    const cur = new Date(mondayMs + i * 86400000);
    const fmt = formatUtcDate(cur);
    const dayOfWeek = (i + 1) as DayOfWeek;
    days.push({
      dayOfWeek,
      shortLabel: WEEKDAY_SHORT[dayOfWeek],
      dayNumber: fmt.dayNumber,
      dateStr: fmt.mmdd,
      isoDate: fmt.isoDate,
    });
  }

  const monday = days[0];
  const friday = days[4];
  const canonicalKey = dateToIsoWeekKey(
    new Date(mondayMs).getUTCFullYear(),
    new Date(mondayMs).getUTCMonth() + 1,
    new Date(mondayMs).getUTCDate()
  );

  return {
    weekKey: canonicalKey,
    weekStartDate: monday.isoDate,
    weekEndDate: friday.isoDate,
    label: `${monday.dateStr}–${friday.dateStr}`,
    days,
  };
}

export function shiftWeekKey(weekKey: WeekKey, deltaWeeks: number): WeekKey {
  const parsed = parseIsoWeekKey(weekKey);
  const [y, m, d] = parsed.weekStartDate.split("-").map((v) => Number.parseInt(v, 10));
  const monday = new Date(Date.UTC(y, m - 1, d));
  monday.setUTCDate(monday.getUTCDate() + deltaWeeks * 7);
  return dateToIsoWeekKey(
    monday.getUTCFullYear(),
    monday.getUTCMonth() + 1,
    monday.getUTCDate()
  );
}

export function clampDayToWorkweek(day: IsoWeekday): DayOfWeek {
  if (day <= 1) return 1;
  if (day >= 5) return 5;
  return day as DayOfWeek;
}
