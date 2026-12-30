import { useCallback, useEffect, useState } from "react";
import { apiClient, ApiClientError } from "../../api/client";
import { resolveLeaderboardUser } from "../../types";
import type {
  LeaderboardResponse,
  LeaderboardScope,
  UserDTO,
  WeekKey,
} from "../../types";
import { UserAvatar } from "../profile/UserAvatar";

interface LeaderboardViewProps {
  weekKey: WeekKey;
  currentUser: UserDTO | null;
}

const ORDER_LABELS = ["第 1 位 · 首发", "第 2 位 · 校对", "第 3 位 · 校对", "第 4 位 · 补充", "第 5 位 · 补充"];

export function LeaderboardView({
  weekKey,
  currentUser,
}: LeaderboardViewProps) {
  const [scope, setScope] = useState<LeaderboardScope>("week");
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBoard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getLeaderboard(
        scope,
        scope === "week" ? weekKey : undefined
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "榜单加载失败，请稍后重试"
      );
    } finally {
      setLoading(false);
    }
  }, [scope, weekKey]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const topEntries = (data?.entries ?? []).slice(0, 5);
  const latestActivities = (data?.recentActivities ?? []).slice(0, 5);

  return (
    <div data-testid="leaderboard-view" className="px-3 py-2.5 space-y-2.5">
      {/* Compact Scope Switcher */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex p-[3px] rounded-full bg-[var(--cf-surface-muted)]">
          <button
            type="button"
            data-testid="board-scope-week"
            onClick={() => setScope("week")}
            className="h-[28px] px-3.5 rounded-full text-[12px] cursor-pointer transition-colors"
            style={{
              backgroundColor: scope === "week" ? "var(--cf-surface)" : "transparent",
              color: scope === "week" ? "var(--cf-brand)" : "var(--cf-ink-muted)",
              fontWeight: scope === "week" ? 700 : 500,
              boxShadow: scope === "week" ? "var(--cf-shadow-seg)" : "none",
            }}
          >
            本周
          </button>
          <button
            type="button"
            data-testid="board-scope-all"
            onClick={() => setScope("all")}
            className="h-[28px] px-3.5 rounded-full text-[12px] cursor-pointer transition-colors"
            style={{
              backgroundColor: scope === "all" ? "var(--cf-surface)" : "transparent",
              color: scope === "all" ? "var(--cf-brand)" : "var(--cf-ink-muted)",
              fontWeight: scope === "all" ? 700 : 500,
              boxShadow: scope === "all" ? "var(--cf-shadow-seg)" : "none",
            }}
          >
            总榜
          </button>
        </div>

        <span className="text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
          {data ? `${data.entries.length} 人参与` : "加载中…"}
        </span>
      </div>

      {/* Compact My Rank Pill */}
      {data?.myRank && (
        <div
          data-testid="leaderboard-my-rank"
          className="cf-card px-3 py-2 flex items-center justify-between text-[12px]"
        >
          <span className="font-semibold text-[var(--cf-ink)]">
            {data.myRank.rank != null ? `我 · 第 ${data.myRank.rank} 名` : "我 · 暂未上榜"}
          </span>
          <span className="text-[11.5px] tabular-nums font-bold text-[var(--cf-brand)]">
            {data.myRank.points} 分
          </span>
        </div>
      )}

      {error ? (
        <div className="cf-card p-5 text-center space-y-2">
          <div className="text-[12.5px] text-[var(--cf-danger)]">{error}</div>
          <button
            type="button"
            onClick={() => void loadBoard()}
            className="h-[32px] px-4 rounded-full text-[12px] font-semibold text-white cursor-pointer"
            style={{ backgroundColor: "var(--cf-brand)" }}
          >
            重新加载
          </button>
        </div>
      ) : loading && !data ? (
        <div className="cf-card p-6 text-center text-[12px] text-[var(--cf-ink-muted)]">
          正在加载榜单…
        </div>
      ) : (
        <>
          {/* Compact Top Contributors (Fits inside 1 screen) */}
          <section className="cf-card overflow-hidden">
            <div className="px-3 py-2 border-b border-[var(--cf-border)] flex items-center justify-between">
              <h2 className="text-[12.5px] font-bold text-[var(--cf-ink)]">
                {scope === "week" ? "本周上传贡献" : "历史贡献榜"}
              </h2>
              <span className="text-[10.5px] text-[var(--cf-ink-muted)]">
                首发 + 校对
              </span>
            </div>

            {topEntries.length === 0 ? (
              <div className="py-7 text-center text-[12px] text-[var(--cf-ink-muted)]">
                暂无上传记录，快来抢占本周第 1 位
              </div>
            ) : (
              <div className="divide-y divide-[var(--cf-border)]">
                {topEntries.map((entry, idx) => {
                  const u = resolveLeaderboardUser(entry);
                  const isMe = entry.isCurrentUser || u.id === currentUser?.id;
                  const roleTag = ORDER_LABELS[idx] ?? `第 ${entry.rank} 位`;
                  return (
                    <div
                      key={u.id}
                      className="px-3 py-2.5 flex items-center justify-between gap-2"
                      style={{
                        backgroundColor: isMe ? "var(--cf-brand-soft)" : "transparent",
                      }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-5 text-center text-[13px] font-bold tabular-nums shrink-0"
                          style={{
                            color: idx < 3 ? "var(--cf-brand)" : "var(--cf-ink-muted)",
                          }}
                        >
                          {entry.rank}
                        </span>
                        <UserAvatar
                          avatarType={u.avatarType}
                          avatarValue={u.avatarValue}
                          nickname={u.nickname}
                          size={30}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[12.5px] font-semibold text-[var(--cf-ink)] truncate">
                              {u.nickname}
                            </span>
                            {isMe && (
                              <span
                                className="px-1.5 rounded-full text-[9.5px] font-semibold text-white shrink-0"
                                style={{ backgroundColor: "var(--cf-brand)" }}
                              >
                                我
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] text-[var(--cf-ink-muted)] truncate">
                            {scope === "week" ? roleTag : `累计上传 ${entry.uploadsCount} 次`}
                          </div>
                        </div>
                      </div>

                      <span className="text-[13px] font-bold tabular-nums text-[var(--cf-brand)] shrink-0">
                        {entry.points} 分
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Compact Recent Upload Timeline (Max 5 lines) */}
          {latestActivities.length > 0 && (
            <section className="cf-card p-3 space-y-1.5">
              <h3 className="text-[12px] font-bold text-[var(--cf-ink)]">
                最近动态
              </h3>
              <div className="space-y-1">
                {latestActivities.map((act, i) => (
                  <div
                    key={act.id ?? i}
                    className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--cf-ink-secondary)]"
                  >
                    <span className="truncate">
                      <strong className="text-[var(--cf-ink)] font-semibold">
                        {act.user.nickname}
                      </strong>{" "}
                      {act.summary || "参与了上传校对"}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <p className="text-center text-[10.5px] text-[var(--cf-ink-muted)] pt-0.5">
            满 3 份自动核对发布 · 满 5 份停止上传
          </p>
        </>
      )}
    </div>
  );
}
