import type { MealSlot, UserDTO } from "../../types";
import { MEAL_SLOT_META, MEAL_SLOT_ORDER } from "../../constants/gamification";
import {
  IconChevronLeft,
  IconChevronRight,
} from "../icons";
import { UserAvatar } from "../profile/UserAvatar";

interface TopBarProps {
  weekLabel: string;
  selectedMeal: MealSlot;
  showMealBar: boolean;
  breakfastEmpty: boolean;
  canGoPrev?: boolean;
  canGoNext?: boolean;
  overviewActive?: boolean;
  user: UserDTO | null;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onSelectMeal: (slot: MealSlot) => void;
  onToggleOverview?: () => void;
  onOpenProfile: () => void;
}

export function TopBar({
  weekLabel,
  selectedMeal,
  showMealBar,
  breakfastEmpty,
  canGoPrev = true,
  canGoNext = false,
  overviewActive = false,
  user,
  onPrevWeek,
  onNextWeek,
  onSelectMeal,
  onToggleOverview,
  onOpenProfile,
}: TopBarProps) {
  return (
    <header
      data-testid="top-bar"
      className="cf-glass-bar border-b"
      style={showMealBar ? { borderBottomWidth: 0 } : undefined}
    >
      {/* Row 1: 44px clean top bar with calendar + 总览 pill + avatar */}
      <div className="h-[44px] px-3 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[15px] font-bold tracking-tight text-[var(--cf-ink)] shrink-0">
            食堂餐单
          </span>
          <div className="h-[26px] px-0.5 rounded-full bg-[var(--cf-surface-muted)] border border-[var(--cf-border)] inline-flex items-center gap-0.5">
            <button
              type="button"
              data-testid="week-prev-btn"
              aria-label="上一周"
              disabled={!canGoPrev}
              title={canGoPrev ? "查看上一周菜单" : "最多仅支持查看近两周历史菜单"}
              onClick={onPrevWeek}
              className="w-5 h-5 flex items-center justify-center rounded-full text-[var(--cf-ink-muted)] hover:text-[var(--cf-ink)] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <IconChevronLeft size={12} />
            </button>
            <span
              data-testid="week-label"
              className="text-[11px] font-medium tabular-nums text-[var(--cf-ink-secondary)] px-0.5 whitespace-nowrap"
            >
              {weekLabel}
            </span>
            <button
              type="button"
              data-testid="week-next-btn"
              aria-label="下一周"
              disabled={!canGoNext}
              title={canGoNext ? "查看下一周菜单" : "下一周暂无菜单"}
              onClick={onNextWeek}
              className="w-5 h-5 flex items-center justify-center rounded-full text-[var(--cf-ink-muted)] hover:text-[var(--cf-ink)] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <IconChevronRight size={12} />
            </button>
          </div>

          {showMealBar && onToggleOverview && (
            <button
              type="button"
              data-testid="overview-toggle-btn"
              aria-pressed={overviewActive}
              onClick={onToggleOverview}
              className="h-[26px] px-2.5 rounded-full text-[11.5px] font-semibold inline-flex items-center justify-center cursor-pointer transition-colors shrink-0 border"
              style={{
                backgroundColor: overviewActive
                  ? "var(--cf-brand)"
                  : "var(--cf-brand-soft)",
                borderColor: overviewActive
                  ? "var(--cf-brand)"
                  : "var(--cf-brand-border)",
                color: overviewActive ? "#FFFFFF" : "var(--cf-brand)",
              }}
            >
              {overviewActive ? "今日" : "总览"}
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="profile-avatar-btn"
            aria-label="打开个人资料"
            onClick={onOpenProfile}
            className="h-7 pl-0.5 pr-1.5 rounded-full border border-[var(--cf-border)] bg-[var(--cf-surface)] inline-flex items-center gap-1 cursor-pointer hover:border-[var(--cf-border-strong)] transition-colors"
          >
            <UserAvatar
              avatarType={user?.avatarType}
              avatarValue={user?.avatarValue}
              nickname={user?.nickname ?? "同事"}
              size={22}
            />
          </button>
        </div>
      </div>

      {/* Row 2: Roomier 44px meal segmented control */}
      {showMealBar && (
        <div className="h-[44px] px-3 pb-2 flex items-center">
          <div className="w-full h-[36px] p-[3px] rounded-[11px] bg-[var(--cf-surface-muted)] grid grid-cols-3 gap-1">
            {MEAL_SLOT_ORDER.map((slot) => {
              const meta = MEAL_SLOT_META[slot];
              const active = selectedMeal === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  data-testid={`meal-slot-${slot}`}
                  aria-pressed={active}
                  onClick={() => onSelectMeal(slot)}
                  className="h-[30px] rounded-[8px] text-[13px] leading-none flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? "var(--cf-surface)" : "transparent",
                    color: active ? "var(--cf-brand)" : "var(--cf-ink-muted)",
                    fontWeight: active ? 700 : 500,
                    boxShadow: active ? "var(--cf-shadow-seg)" : "none",
                  }}
                >
                  <span>{meta.shortLabel}</span>
                  {slot === "breakfast" && breakfastEmpty && (
                    <span
                      className="w-[5px] h-[5px] rounded-full shrink-0"
                      style={{ backgroundColor: "var(--cf-amber)" }}
                      aria-hidden={true}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
}
