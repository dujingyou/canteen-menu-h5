/**
 * 2027 Mainland China statutory holidays (法定节假日) and helper utilities.
 * Used to automatically hide weekends and official holiday dates in both
 * the daily weekday strip and the weekly overview matrix.
 *
 * Note: Exact adjusted holiday ranges follow the State Council annual pattern;
 * update individual dates here if official final notice shifts any day.
 */
export const CN_HOLIDAYS_2027: Readonly<Record<string, string>> = {
  // 元旦 (New Year's Day)
  "2027-01-01": "元旦",
  // 春节 (Spring Festival - 2027-02-06 is Lunar New Year's Day)
  "2027-02-05": "除夕",
  "2027-02-06": "春节",
  "2027-02-07": "春节",
  "2027-02-08": "春节",
  "2027-02-09": "春节",
  "2027-02-10": "春节",
  "2027-02-11": "春节",
  // 清明节 (Qingming Festival)
  "2027-04-05": "清明",
  // 劳动节 (Labor Day)
  "2027-05-01": "劳动节",
  "2027-05-02": "劳动节",
  "2027-05-03": "劳动节",
  // 端午节 (Dragon Boat Festival - 2027-06-09)
  "2027-06-09": "端午",
  // 中秋节 (Mid-Autumn Festival - 2027-09-15)
  "2027-09-15": "中秋",
  // 国庆节 (National Day)
  "2027-10-01": "国庆",
  "2027-10-02": "国庆",
  "2027-10-03": "国庆",
  "2027-10-04": "国庆",
  "2027-10-05": "国庆",
  "2027-10-06": "国庆",
  "2027-10-07": "国庆",
};

/**
 * Return holiday name if `isoDate` (YYYY-MM-DD) is a statutory holiday, else null.
 */
export function getHolidayName(isoDate: string | undefined | null): string | null {
  if (!isoDate) return null;
  return CN_HOLIDAYS_2027[isoDate] ?? null;
}

/**
 * Return true if the given day object is a weekday and NOT a 2027 statutory holiday.
 */
export function isWorkdayInfo(day: { dayOfWeek: number; isoDate?: string; date?: string }): boolean {
  if (day.dayOfWeek < 1 || day.dayOfWeek > 5) return false;
  const iso = day.isoDate ?? day.date ?? "";
  return !getHolidayName(iso);
}

/**
 * Filter a week's days array to actual working days (excluding weekends & 2027 holidays).
 * Falls back to Mon-Fri if every day in a week is a holiday (e.g. Spring Festival week).
 */
export function filterWorkdays<T extends { dayOfWeek: number; isoDate?: string; date?: string }>(
  days: T[]
): T[] {
  const workdays = days.filter(isWorkdayInfo);
  return workdays.length > 0 ? workdays : days.filter((d) => d.dayOfWeek >= 1 && d.dayOfWeek <= 5);
}
