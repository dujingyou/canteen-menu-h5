/**
 * 2027 Mainland China statutory holidays (法定节假日) and helper utilities.
 * Used to automatically hide weekends and official holiday dates in both
 * the daily weekday strip and the weekly overview matrix.
 *
 * Note: Exact adjusted holiday ranges follow the State Council annual pattern;
 * update individual dates here if official final notice shifts any day.
 */
export const CN_HOLIDAYS_2027: Readonly<Record<string, string>> = {
  // 元旦：1月1日（周五）至3日（周日）放假，共3天
  "2027-01-01": "元旦",
  "2027-01-02": "元旦",
  "2027-01-03": "元旦",
  // 春节：2月5日（除夕、周五）至13日（正月初八、周六）放假调休，共9天
  "2027-02-05": "除夕",
  "2027-02-06": "春节",
  "2027-02-07": "春节",
  "2027-02-08": "春节",
  "2027-02-09": "春节",
  "2027-02-10": "春节",
  "2027-02-11": "春节",
  "2027-02-12": "春节",
  "2027-02-13": "春节",
  // 清明节：4月3日（周六）至5日（周一）放假，共3天
  "2027-04-03": "清明",
  "2027-04-04": "清明",
  "2027-04-05": "清明",
  // 劳动节：5月1日（周六）至5日（周三）放假调休，共5天
  "2027-05-01": "劳动节",
  "2027-05-02": "劳动节",
  "2027-05-03": "劳动节",
  "2027-05-04": "劳动节",
  "2027-05-05": "劳动节",
  // 端午节：6月9日（周三）放假，共1天
  "2027-06-09": "端午",
  // 中秋节：9月15日（周三）放假，共1天
  "2027-09-15": "中秋",
  // 国庆节：10月1日（周五）至7日（周四）放假调休，共7天
  "2027-10-01": "国庆",
  "2027-10-02": "国庆",
  "2027-10-03": "国庆",
  "2027-10-04": "国庆",
  "2027-10-05": "国庆",
  "2027-10-06": "国庆",
  "2027-10-07": "国庆",
};

/**
 * 2027 official makeup workdays (调休补班) from the State Council notice (2026-11-05):
 * - 1月31日（周日）、2月14日（周日）上班（春节）
 * - 5月8日（周六）上班（劳动节）
 * - 9月26日（周日）、10月9日（周六）上班（国庆节）
 */
export const CN_MAKEUP_WORKDAYS_2027: Readonly<Record<string, string>> = {
  "2027-01-31": "补班",
  "2027-02-14": "补班",
  "2027-05-08": "补班",
  "2027-09-26": "补班",
  "2027-10-09": "补班",
};

/**
 * Return holiday name if `isoDate` (YYYY-MM-DD) is a statutory holiday, else null.
 */
export function getHolidayName(isoDate: string | undefined | null): string | null {
  if (!isoDate) return null;
  return CN_HOLIDAYS_2027[isoDate] ?? null;
}

/**
 * Return true if `isoDate` (YYYY-MM-DD) is a makeup workday (调休补班).
 */
export function isMakeupWorkday(isoDate: string | undefined | null): boolean {
  if (!isoDate) return false;
  return isoDate in CN_MAKEUP_WORKDAYS_2027;
}

/**
 * Return true if the given day object is a working day (Mon-Fri non-holiday OR makeup weekend).
 */
export function isWorkdayInfo(day: { dayOfWeek: number; isoDate?: string; date?: string }): boolean {
  const iso = day.isoDate ?? day.date ?? "";
  if (isMakeupWorkday(iso)) return true;
  if (day.dayOfWeek < 1 || day.dayOfWeek > 5) return false;
  return !getHolidayName(iso);
}

/**
 * Filter a week's days array to actual working days (excluding weekends & 2027 holidays,
 * while keeping makeup weekends). Falls back to Mon-Fri if every day is a holiday.
 */
export function filterWorkdays<T extends { dayOfWeek: number; isoDate?: string; date?: string }>(
  days: T[]
): T[] {
  const workdays = days.filter(isWorkdayInfo);
  return workdays.length > 0 ? workdays : days.filter((d) => d.dayOfWeek >= 1 && d.dayOfWeek <= 5);
}

const ALL_WEEKDAY_LABELS = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"] as const;

export interface ActiveDayItem {
  dayOfWeek: number;
  shortLabel: string;
  dayNumber: string;
  dateStr: string;
  isoDate: string;
  isMakeup?: boolean;
}

/**
 * Dynamically build active working days for the given ISO week starting at `weekStartDate` (YYYY-MM-DD).
 * - Normal week -> 5 days (Mon-Fri)
 * - Holiday week (e.g. New Year's Day on Friday) -> 4 days (Mon-Thu)
 * - Makeup workday week (调休补班 on Sat/Sun) -> 6 days (including Sat or Sun marked isMakeup=true)
 */
export function getActiveDaysForWeek(weekStartDate: string): ActiveDayItem[] {
  const parts = weekStartDate.split("-").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return [];
  const startMs = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const allDays: ActiveDayItem[] = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(startMs + i * 86400000);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    const isoDate = `${y}-${m}-${day}`;
    const dow = i + 1;
    const makeup = isMakeupWorkday(isoDate);
    if (makeup || (dow <= 5 && !getHolidayName(isoDate))) {
      allDays.push({
        dayOfWeek: dow,
        shortLabel: ALL_WEEKDAY_LABELS[i],
        dayNumber: day,
        dateStr: `${m}/${day}`,
        isoDate,
        isMakeup: makeup,
      });
    }
  }
  return allDays;
}
