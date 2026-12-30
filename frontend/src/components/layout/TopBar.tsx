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
  user: UserDTO | null;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onSelectMeal: (slot: MealSlot) => void;
  onOpenProfile: () => void;
}

export function TopBar({
  weekLabel,
  selectedMeal,
  showMealBar,
  breakfastEmpty,
  canGoPrev = true,
  canGoNext = false,
  user,
  onPrevWeek,
  onNextWeek,
  onSelectMeal,
  onOpenProfile,
}: TopBarProps) {
  return (
    <header
      data-testid="top-bar"
      className="cf-glass-bar border-b"
      style={showMealBar ? { borderBottomWidth: 0 } : undefined}
    >
      {/* Row 1: 40px minimal white bar */}
      <div className="h-[40px] px-3 flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[15px] font-bold tracking-tight text-[var(--cf-ink)] shrink-0">
            食堂餐单
          </span>
          <div className="h-[24px] px-0.5 rounded-[6px] bg-[var(--cf-surface-muted)] border border-[var(--cf-border)] inline-flex items-center gap-0.5">
            <button
              type="button"
              data-testid="week-prev-btn"
              aria-label="上一周"
              disabled={!canGoPrev}
              title={canGoPrev ? "查看上一周菜单" : "最多仅支持查看近两周历史菜单"}
              onClick={onPrevWeek}
              className="w-5 h-5 flex items-center justify-center rounded-[4px] text-[var(--cf-ink-muted)] hover:text-[var(--cf-ink)] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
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
              className="w-5 h-5 flex items-center justify-center rounded-[4px] text-[var(--cf-ink-muted)] hover:text-[var(--cf-ink)] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
            >
              <IconChevronRight size={12} />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid="profile-avatar-btn"
            aria-label="打开个人资料"
            onClick={onOpenProfile}
            className="h-7 pl-0.5 pr-2 rounded-full border border-[var(--cf-border)] bg-[var(--cf-surface)] inline-flex items-center gap-1 cursor-pointer hover:border-[var(--cf-border-strong)] transition-colors"
          >
            <UserAvatar
              avatarType={user?.avatarType}
              avatarValue={user?.avatarValue}
              nickname={user?.nickname ?? "同事"}
              size={22}
            />
            <span className="text-[11px] font-medium max-w-[72px] truncate text-[var(--cf-ink-secondary)]">
              {user?.nickname ?? "同事"}
            </span>
          </button>
        </div>
      </div>

      {/* Row 2: 34px compact meal segmented control */}
      {showMealBar && (
        <div className="h-[34px] px-3 pb-1.5 flex items-center">
          <div className="w-full h-[28px] p-[2px] rounded-[7px] bg-[var(--cf-surface-muted)] grid grid-cols-3 gap-0.5">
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
                  className="h-[24px] rounded-[5px] text-[12px] leading-none flex items-center justify-center gap-1 cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? "var(--cf-surface)" : "transparent",
                    color: active ? "var(--cf-brand)" : "var(--cf-ink-muted)",
                    fontWeight: active ? 600 : 500,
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
