import type { MealSlot, UserDTO } from "../../types";
import {
  IconChevronLeft,
  IconChevronRight,
} from "../icons";
import { UserAvatar } from "../profile/UserAvatar";

interface TopBarProps {
  weekLabel: string;
  selectedMeal?: MealSlot;
  showMealBar: boolean;
  breakfastEmpty?: boolean;
  canGoPrev?: boolean;
  canGoNext?: boolean;
  overviewActive?: boolean;
  user: UserDTO | null;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onSelectMeal?: (slot: MealSlot) => void;
  onToggleOverview?: () => void;
  onShareSite?: () => void;
  onOpenProfile: () => void;
}

export function TopBar({
  weekLabel,
  showMealBar,
  canGoPrev = true,
  canGoNext = false,
  overviewActive = false,
  user,
  onPrevWeek,
  onNextWeek,
  onToggleOverview,
  onShareSite,
  onOpenProfile,
}: TopBarProps) {
  return (
    <header
      data-testid="top-bar"
      className="cf-glass-bar border-b"
      style={showMealBar ? { borderBottomWidth: 0 } : undefined}
    >
      {/* Row 1: 44px clean top bar with calendar + 分享网站 + avatar */}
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
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onShareSite && (
            <button
              type="button"
              data-testid="share-site-btn"
              aria-label="分享网站"
              onClick={onShareSite}
              className="h-[26px] px-2 rounded-full border border-[var(--cf-border)] bg-[var(--cf-surface)] inline-flex items-center gap-1 text-[10.5px] font-semibold text-[var(--cf-ink-secondary)] cursor-pointer hover:border-[var(--cf-brand-border)] hover:text-[var(--cf-brand)] transition-colors"
            >
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <path d="M14 14h3v3h-3zM20 14v3M14 20h6M20 20v.01" />
              </svg>
              <span>分享网站</span>
            </button>
          )}
          <button
            type="button"
            data-testid="profile-avatar-btn"
            aria-label="打开个人资料"
            onClick={onOpenProfile}
            className="h-7 px-0.5 rounded-full border border-[var(--cf-border)] bg-[var(--cf-surface)] inline-flex items-center cursor-pointer hover:border-[var(--cf-border-strong)] transition-colors"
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

      {/* Row 2: Unmistakable 今日 / 总览 2-tab switcher (zero chance of getting stuck) */}
      {showMealBar && onToggleOverview && (
        <div className="h-[44px] px-3 pb-2 flex items-center">
          <div className="w-full h-[36px] p-[3px] rounded-full bg-[var(--cf-surface-muted)] grid grid-cols-2 gap-1">
            {[
              { active: !overviewActive, label: "今日菜单", testId: "main-tab-today", targetOverview: false },
              { active: overviewActive, label: "本周总览", testId: "main-tab-overview", targetOverview: true },
            ].map((tab) => (
              <button
                key={tab.testId}
                type="button"
                data-testid={tab.testId}
                aria-pressed={tab.active}
                onClick={() => {
                  if (tab.targetOverview !== overviewActive) {
                    onToggleOverview();
                  }
                }}
                className="h-[30px] rounded-full text-[13px] leading-none flex items-center justify-center cursor-pointer transition-colors"
                style={{
                  backgroundColor: tab.active ? "var(--cf-surface)" : "transparent",
                  color: tab.active ? "var(--cf-brand)" : "var(--cf-ink-muted)",
                  fontWeight: tab.active ? 700 : 500,
                  boxShadow: tab.active ? "var(--cf-shadow-seg)" : "none",
                }}
              >
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
