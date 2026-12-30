import type { DayOfWeek, IsoWeekday } from "../../types";
import type { WorkdayInfo } from "../../utils/week";

interface WeekdayStripProps {
  days: WorkdayInfo[];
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
      <div className="w-full grid grid-cols-5 gap-1">
        {days.map((day) => {
          const isToday = isCurrentWeek && day.dayOfWeek === todayDayOfWeek;
          const isActive = selectedDay === day.dayOfWeek;
          const label = isToday
            ? `${day.shortLabel}·今`
            : `${day.shortLabel} ${day.dayNumber}`;

          return (
            <button
              key={day.dayOfWeek}
              type="button"
              data-testid={`weekday-${day.dayOfWeek}`}
              aria-pressed={isActive}
              onClick={() => onSelectDay(day.dayOfWeek)}
              className="h-[24px] rounded-[6px] text-[11px] tabular-nums leading-none flex items-center justify-center cursor-pointer transition-colors whitespace-nowrap"
              style={{
                backgroundColor: isActive
                  ? "var(--cf-brand)"
                  : "var(--cf-surface-muted)",
                color: isActive ? "#FFFFFF" : "var(--cf-ink-secondary)",
                fontWeight: isActive || isToday ? 600 : 500,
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
