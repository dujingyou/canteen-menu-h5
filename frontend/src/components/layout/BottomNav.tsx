import type { BottomTab } from "../../types";
import { IconCamera, IconMenuList, IconTrophy, IconUser } from "../icons";

interface BottomNavProps {
  activeTab: BottomTab;
  uploadBadge?: "analyzing" | "ready" | null;
  onChangeTab: (tab: BottomTab) => void;
}

const NAV_ITEMS: Array<{
  tab: BottomTab;
  label: string;
  testId: string;
}> = [
  { tab: "menu", label: "餐单", testId: "menu-nav-btn" },
  { tab: "upload", label: "共享上传", testId: "upload-nav-btn" },
  { tab: "leaderboard", label: "贡献榜", testId: "leaderboard-nav-btn" },
  { tab: "profile", label: "我的", testId: "profile-nav-btn" },
];

export function BottomNav({
  activeTab,
  uploadBadge = null,
  onChangeTab,
}: BottomNavProps) {
  const activeIdx = Math.max(
    0,
    NAV_ITEMS.findIndex((i) => i.tab === activeTab)
  );

  const renderIcon = (tab: BottomTab) => {
    switch (tab) {
      case "menu":
        return <IconMenuList size={17} />;
      case "upload":
        return <IconCamera size={17} />;
      case "leaderboard":
        return <IconTrophy size={17} />;
      case "profile":
        return <IconUser size={17} />;
    }
  };

  return (
    <div className="fixed bottom-2.5 left-1/2 -translate-x-1/2 w-full max-w-[404px] px-3 pb-[env(safe-area-inset-bottom)] z-30 pointer-events-none">
      <nav
        aria-label="主导航"
        className="cf-glass-pill relative h-[50px] p-1 grid grid-cols-4 pointer-events-auto"
      >
        {/* Smoothly sliding dark active pill indicator */}
        <span
          aria-hidden="true"
          className="absolute top-1 bottom-1 left-1 rounded-full pointer-events-none"
          style={{
            width: "calc((100% - 8px) / 4)",
            transform: `translateX(${activeIdx * 100}%)`,
            backgroundColor: "var(--cf-ink)",
            transition: "transform 360ms cubic-bezier(0.22, 1, 0.36, 1)",
            boxShadow: "0 3px 10px rgba(15, 41, 66, 0.22)",
          }}
        />

        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.tab;
          const showDot = item.tab === "upload" && !active && uploadBadge != null;
          return (
            <button
              key={item.tab}
              type="button"
              data-testid={item.testId}
              aria-current={active ? "page" : undefined}
              onClick={() => onChangeTab(item.tab)}
              className="cf-spring-press relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-full cursor-pointer"
              style={{
                color: active ? "#FFFFFF" : "var(--cf-ink-muted)",
                fontWeight: active ? 600 : 500,
                transition: "color 240ms ease",
              }}
            >
              <span className="relative inline-flex">
                {renderIcon(item.tab)}
                {showDot && (
                  <span
                    aria-hidden="true"
                    className={`absolute -top-0.5 -right-1 w-2 h-2 rounded-full ${
                      uploadBadge === "analyzing" ? "animate-pulse" : ""
                    }`}
                    style={{
                      backgroundColor:
                        uploadBadge === "ready"
                          ? "var(--cf-green)"
                          : "var(--cf-brand)",
                    }}
                  />
                )}
              </span>
              <span className="text-[10px] leading-none">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
