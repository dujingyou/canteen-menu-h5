import type { StyleViewIndex } from "../../types";

const VIEW_TAB_LABELS: Array<{ index: StyleViewIndex; label: string }> = [
  { index: 0, label: "今日清单" },
  { index: 1, label: "周表总览" },
  { index: 2, label: "原图核对" },
  { index: 3, label: "热榜筛选" },
];

interface ViewTabsProps {
  activeIndex: StyleViewIndex;
  onChangeIndex: (index: StyleViewIndex) => void;
}

export function ViewTabs({ activeIndex, onChangeIndex }: ViewTabsProps) {
  return (
    <div
      role="tablist"
      aria-label="菜单视图样式切换"
      className="cf-glass-bar relative h-[32px] grid grid-cols-4 border-t border-b"
    >
      {/* Smoothly sliding underline indicator */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-full"
        style={{
          width: "25%",
          transform: `translateX(${activeIndex * 100}%)`,
          backgroundColor: "var(--cf-brand)",
          transition: "transform 340ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />
      {VIEW_TAB_LABELS.map((tab) => {
        const active = activeIndex === tab.index;
        return (
          <button
            key={tab.index}
            type="button"
            role="tab"
            aria-selected={active}
            data-testid={`view-tab-${tab.index}`}
            onClick={() => onChangeIndex(tab.index)}
            className="h-full text-[12px] leading-none flex items-center justify-center cursor-pointer"
            style={{
              color: active ? "var(--cf-brand)" : "var(--cf-ink-muted)",
              fontWeight: active ? 600 : 500,
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
