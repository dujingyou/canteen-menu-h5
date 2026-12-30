import type { DayOfWeek, IsoWeekday } from "../../types";
import type { WorkdayInfo } from "../../utils/week";

interface WeekdayStripDay extends WorkdayInfo {
  isMakeup?: boolean;
}

interface WeekdayStripProps {
  days: WeekdayStripDay[];
  selectedDay: DayOfWeek;
  isCurrentWeek: boolean;
  todayDayOfWeek: IsoWeekday;
  onSelectDay: (day: DayOfWeek) => void;
}

export function WeekdayStrip({
  days,
  selectedDay,
  isCurrentWeek,
  todayDayOfWeek,
  onSelectDay,
}: WeekdayStripProps) {
  return (
    <div className="h-[30px] px-3 pb-1.5 bg-[var(--cf-surface)] flex items-center">
      <div
        className="w-full grid gap-1"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, days.length)}, minmax(0, 1fr))`,
        }}
      >
        {days.map((day) => {
          const isToday = isCurrentWeek && day.dayOfWeek === todayDayOfWeek;
          const isActive = selectedDay === day.dayOfWeek;
          const label = isToday
            ? `${day.shortLabel}·今`
            : day.isMakeup
              ? `${day.shortLabel}·班`
              : `${day.shortLabel} ${day.dayNumber}`;

          return (
            <button
              key={day.isoDate || day.dayOfWeek}
              type="button"
              data-testid={`weekday-${day.dayOfWeek}`}
              aria-pressed={isActive}
              onClick={() => onSelectDay(Math.min(5, Math.max(1, day.dayOfWeek)) as DayOfWeek)}
              className="h-[24px] rounded-[6px] text-[10.5px] tabular-nums leading-none flex items-center justify-center cursor-pointer transition-colors whitespace-nowrap px-0.5"
              style={{
                backgroundColor: isActive
                  ? "var(--cf-brand)"
                  : day.isMakeup
                    ? "var(--cf-amber-soft)"
                    : "var(--cf-surface-muted)",
                color: isActive
                  ? "#FFFFFF"
                  : day.isMakeup
                    ? "var(--cf-amber)"
                    : "var(--cf-ink-secondary)",
                fontWeight: isActive || isToday || day.isMakeup ? 600 : 500,
                border:
                  isToday && !isActive
                    ? "1px solid var(--cf-brand-border)"
                    : "1px solid transparent",
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
