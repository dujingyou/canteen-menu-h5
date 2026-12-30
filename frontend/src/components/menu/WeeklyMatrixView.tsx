import { useMemo } from "react";
import type { DayOfWeek, DishItemDTO, IsoWeekday, MealSlotMenuDTO } from "../../types";
import type { WorkdayInfo } from "../../utils/week";

interface WeeklyMatrixViewProps {
  slotMenu: MealSlotMenuDTO;
  days: WorkdayInfo[];
  weekLabel: string;
  selectedDay: DayOfWeek;
  isCurrentWeek: boolean;
  todayDayOfWeek: IsoWeekday;
  wideMode: boolean;
  onToggleWideMode: () => void;
  onSelectDish: (dish: DishItemDTO) => void;
}

export function WeeklyMatrixView({
  slotMenu,
  days,
  weekLabel,
  selectedDay,
  isCurrentWeek,
  todayDayOfWeek,
  wideMode,
  onToggleWideMode,
  onSelectDish,
}: WeeklyMatrixViewProps) {
  const { categories, gridMap } = useMemo(() => {
    const catOrder: string[] = [];
    const map = new Map<string, Map<DayOfWeek, DishItemDTO[]>>();

    const sorted = [...slotMenu.dishes].sort((a, b) => a.sortOrder - b.sortOrder);
    for (const dish of sorted) {
      const cat = dish.category?.trim() || "其他";
      if (!map.has(cat)) {
        catOrder.push(cat);
        map.set(cat, new Map());
      }
      const dayMap = map.get(cat)!;
      if (!dayMap.has(dish.dayOfWeek)) {
        dayMap.set(dish.dayOfWeek, []);
      }
      dayMap.get(dish.dayOfWeek)!.push(dish);
    }
    return { categories: catOrder, gridMap: map };
  }, [slotMenu.dishes]);

  const highlightDay = isCurrentWeek && todayDayOfWeek <= 5
    ? (todayDayOfWeek as DayOfWeek)
    : selectedDay;

  return (
    <div data-testid="weekly-matrix-view" className="px-2.5 py-2">
      <div className="cf-card overflow-hidden">
        <div className="px-3 py-2 border-b border-[var(--cf-border)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[12.5px] font-bold text-[var(--cf-ink)] truncate">
              本周全景总览（{days.length}个工作日）
            </div>
            <div className="text-[10.5px] text-[var(--cf-ink-muted)] truncate">
              {slotMenu.sheetTitle ? `${slotMenu.sheetTitle} · ` : ""}左右滑动查看整周菜单
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
              {weekLabel}
            </span>
            <button
              type="button"
              onClick={onToggleWideMode}
              className="hidden md:inline-flex h-[24px] px-2 rounded-[5px] border border-[var(--cf-border)] text-[11px] font-medium text-[var(--cf-ink-secondary)] hover:bg-[var(--cf-surface-muted)] cursor-pointer"
            >
              {wideMode ? "收起窄屏" : "展开宽表"}
            </button>
          </div>
        </div>

        <div
          data-testid="weekly-matrix-scroll"
          data-swipe-ignore="true"
          className="overflow-x-auto overscroll-x-contain scroll-smooth"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          <table className="w-full border-collapse text-left" style={{ minWidth: `${64 + days.length * 106}px` }}>
            <thead>
              <tr className="border-b border-[var(--cf-border)] bg-[var(--cf-surface-subtle)]">
                <th className="sticky left-0 z-10 w-[58px] px-2 py-2 text-[11px] font-bold text-[var(--cf-ink)] bg-[var(--cf-surface-subtle)] border-r border-[var(--cf-border)]">
                  品种
                </th>
                {days.map((day) => {
                  const isHighlight = day.dayOfWeek === highlightDay;
                  return (
                    <th
                      key={day.dayOfWeek}
                      className="min-w-[106px] px-2 py-2 text-[11px] tabular-nums border-r last:border-r-0 border-[var(--cf-border)]"
                      style={{
                        backgroundColor: isHighlight
                          ? "var(--cf-brand-soft)"
                          : undefined,
                        color: isHighlight
                          ? "var(--cf-brand)"
                          : "var(--cf-ink-secondary)",
                        fontWeight: isHighlight ? 700 : 600,
                      }}
                    >
                      <span>{day.shortLabel}</span>
                      <span className="ml-1 opacity-75">{day.dateStr}</span>
                      {isHighlight && isCurrentWeek && (
                        <span className="ml-1 px-1 py-[1px] rounded text-[9px] font-semibold bg-white/80 text-[var(--cf-brand)]">
                          今天
                        </span>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-[var(--cf-border)]">
              {categories.length === 0 ? (
                <tr>
                  <td
                    colSpan={days.length + 1}
                    className="py-8 text-center text-[12px] text-[var(--cf-ink-muted)]"
                  >
                    本周暂无菜品数据
                  </td>
                </tr>
              ) : (
                categories.map((cat) => {
                  const dayMap = gridMap.get(cat);
                  return (
                    <tr key={cat} className="align-top">
                      <th className="sticky left-0 z-10 w-[58px] px-2 py-2 text-[11px] font-bold text-[var(--cf-ink)] bg-[var(--cf-surface)] border-r border-[var(--cf-border)]">
                        {cat}
                      </th>
                      {days.map((day) => {
                        const cellDishes = dayMap?.get(day.dayOfWeek) ?? [];
                        const isHighlight = day.dayOfWeek === highlightDay;
                        return (
                          <td
                            key={day.dayOfWeek}
                            className="p-1.5 border-r last:border-r-0 border-[var(--cf-border)]"
                            style={{
                              backgroundColor: isHighlight
                                ? "var(--cf-brand-soft)"
                                : undefined,
                            }}
                          >
                            <div className="space-y-1">
                              {cellDishes.length === 0 ? (
                                <span className="block text-[10.5px] text-[var(--cf-ink-muted)] opacity-50 px-1">
                                  -
                                </span>
                              ) : (
                                cellDishes.map((dish) => {
                                  const price: string | null = null;
                                  return (
                                    <button
                                      key={dish.id}
                                      type="button"
                                      data-testid="matrix-cell"
                                      onClick={() => onSelectDish(dish)}
                                      className="w-full text-left px-1.5 py-1 rounded-[5px] border text-[11px] leading-snug cursor-pointer transition-colors"
                                      style={{
                                        backgroundColor: dish.needsReview
                                          ? "var(--cf-amber-soft)"
                                          : "var(--cf-surface)",
                                        borderColor: dish.needsReview
                                          ? "var(--cf-amber-border)"
                                          : "var(--cf-border)",
                                        color: dish.needsReview
                                          ? "var(--cf-amber)"
                                          : "var(--cf-ink)",
                                      }}
                                    >
                                      <span>{dish.name}</span>
                                      {price && (
                                        <span
                                          className="ml-1 font-semibold tabular-nums"
                                          style={{ color: "var(--cf-gold)" }}
                                        >
                                          {price}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
