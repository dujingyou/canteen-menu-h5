import type { ActivityFeedItemDTO } from "../../types";
import { MEAL_SLOT_META } from "../../constants/gamification";
import { formatRelativeTime, getActionTypeLabel } from "../../utils/format";
import { UserAvatar } from "../profile/UserAvatar";

interface ActivityFeedProps {
  activities: ActivityFeedItemDTO[];
}

export function ActivityFeed({ activities }: ActivityFeedProps) {
  return (
    <section data-testid="activity-feed" className="cf-card p-3 space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-[12.5px] font-bold text-[var(--cf-ink)]">
          最新贡献动态
        </h3>
        <span className="text-[11px] text-[var(--cf-ink-muted)]">
          积分累计永不倒扣
        </span>
      </div>

      {activities.length === 0 ? (
        <div className="py-5 text-center text-[12px] text-[var(--cf-ink-muted)]">
          暂无近期贡献动态，上传本周菜单即可登上动态榜
        </div>
      ) : (
        <div className="divide-y divide-[var(--cf-border)]">
          {activities.map((item) => {
            const mealLabel = MEAL_SLOT_META[item.mealSlot]?.shortLabel ?? item.mealSlot;
            const actionLabel = item.summary || getActionTypeLabel(item.actionType);
            return (
              <div
                key={item.id}
                className="py-2 first:pt-0.5 last:pb-0.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <UserAvatar
                    avatarType={item.user.avatarType}
                    avatarValue={item.user.avatarValue}
                    nickname={item.user.nickname}
                    size={24}
                  />
                  <div className="min-w-0">
                    <div className="text-[11.5px] text-[var(--cf-ink)] truncate">
                      <strong className="font-semibold">
                        {item.user.nickname}
                      </strong>{" "}
                      <span className="text-[var(--cf-ink-secondary)]">
                        {actionLabel}
                      </span>
                      <span className="text-[var(--cf-ink-muted)]">
                        {" "}
                        · {mealLabel}
                      </span>
                    </div>
                    <div className="text-[10.5px] tabular-nums text-[var(--cf-ink-muted)] truncate">
                      {formatRelativeTime(item.createdAt)}
                      {item.note ? ` · ${item.note}` : ""}
                    </div>
                  </div>
                </div>

                {item.pointsAwarded > 0 && (
                  <span
                    className="px-1.5 py-0.5 rounded-[4px] text-[11px] font-bold tabular-nums shrink-0"
                    style={{
                      backgroundColor: "var(--cf-brand-soft)",
                      color: "var(--cf-brand)",
                    }}
                  >
                    +{item.pointsAwarded}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
