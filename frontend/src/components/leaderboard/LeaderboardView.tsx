import { useCallback, useEffect, useState } from "react";
import { apiClient, ApiClientError } from "../../api/client";
import { POINT_RULES } from "../../constants/gamification";
import { resolveLeaderboardUser } from "../../types";
import type {
  BadgeDTO,
  LeaderboardResponse,
  LeaderboardScope,
  UserDTO,
  WeekKey,
} from "../../types";
import { UserAvatar } from "../profile/UserAvatar";
import { ActivityFeed } from "./ActivityFeed";
import { BadgeWall } from "./BadgeWall";
import { Podium } from "./Podium";

interface LeaderboardViewProps {
  weekKey: WeekKey;
  currentUser: UserDTO | null;
}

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
        err instanceof ApiClientError ? err.message : "排行榜加载失败，请稍后重试"
      );
    } finally {
      setLoading(false);
    }
  }, [scope, weekKey]);

  useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const unlockedBadges: BadgeDTO[] =
    data?.myRank?.entry?.badges ?? currentUser?.badges ?? [];

  return (
    <div data-testid="leaderboard-view" className="px-3 py-2.5 space-y-2.5">
      {/* Scope Switcher + Summary */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex p-[2px] rounded-[8px] border border-[var(--cf-border)] bg-[var(--cf-surface)]">
          <button
            type="button"
            data-testid="board-scope-week"
            onClick={() => setScope("week")}
            className="h-[28px] px-3 rounded-[6px] text-[12px] cursor-pointer transition-colors"
            style={{
              backgroundColor:
                scope === "week" ? "var(--cf-brand)" : "transparent",
              color: scope === "week" ? "#FFFFFF" : "var(--cf-ink-muted)",
              fontWeight: scope === "week" ? 600 : 500,
            }}
          >
            本周贡献
          </button>
          <button
            type="button"
            data-testid="board-scope-all"
            onClick={() => setScope("all")}
            className="h-[28px] px-3 rounded-[6px] text-[12px] cursor-pointer transition-colors"
            style={{
              backgroundColor:
                scope === "all" ? "var(--cf-brand)" : "transparent",
              color: scope === "all" ? "#FFFFFF" : "var(--cf-ink-muted)",
              fontWeight: scope === "all" ? 600 : 500,
            }}
          >
            历史总榜
          </button>
        </div>

        <span className="text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
          {data ? `${data.entries.length} 位同事上榜` : "加载中…"}
        </span>
      </div>

      {/* Sticky My Rank Bar */}
      {data?.myRank && (
        <div
          data-testid="leaderboard-my-rank"
          className="rounded-[9px] border px-3 py-2 flex items-center justify-between gap-2 text-[12px]"
          style={{
            backgroundColor: "var(--cf-brand-soft)",
            borderColor: "var(--cf-brand-border)",
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-bold tabular-nums text-[var(--cf-brand)]">
              {data.myRank.rank != null
                ? `我的排名 #${data.myRank.rank}`
                : "暂未上榜"}
            </span>
            <span className="text-[var(--cf-ink-secondary)] tabular-nums">
              {data.myRank.points} 分
            </span>
          </div>
          <span className="text-[11px] tabular-nums font-semibold text-[var(--cf-brand)] shrink-0">
            {data.myRank.pointsToNextRank > 0
              ? `距上一名差 ${data.myRank.pointsToNextRank} 分`
              : data.myRank.rank === 1
                ? "当前位居榜首"
                : "上传即可登榜"}
          </span>
        </div>
      )}

      {error ? (
        <div className="cf-card p-5 text-center space-y-2">
          <div className="text-[12.5px] text-[var(--cf-danger)]">{error}</div>
          <button
            type="button"
            onClick={() => void loadBoard()}
            className="h-[32px] px-3 rounded-[7px] text-[12px] font-semibold text-white cursor-pointer"
            style={{ backgroundColor: "var(--cf-brand)" }}
          >
            重新加载
          </button>
        </div>
      ) : loading && !data ? (
        <div className="cf-card p-6 text-center text-[12px] text-[var(--cf-ink-muted)]">
          正在加载贡献榜单…
        </div>
      ) : (
        <>
          <Podium entries={data?.entries ?? []} />

          {/* Ranked List */}
          {data && data.entries.length > 0 && (
            <section className="cf-card divide-y divide-[var(--cf-border)] overflow-hidden">
              {data.entries.map((entry) => {
                const u = resolveLeaderboardUser(entry);
                const isMe = entry.isCurrentUser || u.id === currentUser?.id;
                return (
                  <div
                    key={u.id}
                    className="px-3 py-2.5 flex items-center justify-between gap-2"
                    style={{
                      backgroundColor: isMe
                        ? "var(--cf-brand-soft)"
                        : "var(--cf-surface)",
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-6 text-center text-[12px] font-bold tabular-nums shrink-0"
                        style={{
                          color:
                            entry.rank <= 3
                              ? "var(--cf-brand)"
                              : "var(--cf-ink-muted)",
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
                              className="px-1.5 py-0.2 rounded-[4px] text-[10px] font-semibold text-white shrink-0"
                              style={{ backgroundColor: "var(--cf-brand)" }}
                            >
                              我
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] tabular-nums text-[var(--cf-ink-muted)]">
                          上传 {entry.uploadsCount} · 补盲 {entry.glareFillsCount} ·
                          校对 {entry.correctionsCount}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-[14px] font-bold tabular-nums text-[var(--cf-brand)]">
                        {entry.points}
                      </div>
                      <div className="text-[10px] text-[var(--cf-ink-muted)]">
                        贡献分
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          <BadgeWall unlockedBadges={unlockedBadges} />

          <ActivityFeed activities={data?.recentActivities ?? []} />

          {/* Non-Deductible Points Rules Reference */}
          <section className="cf-card p-3 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-[12.5px] font-bold text-[var(--cf-ink)]">
                阶梯贡献积分规则
              </h3>
              <span className="text-[10.5px] text-[var(--cf-green)] font-semibold">
                只增不减 · 防刷校验
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 text-[11.5px]">
              {POINT_RULES.map((rule) => (
                <div
                  key={rule.reasonCode}
                  className="px-2.5 py-1.5 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--cf-ink)]">
                      {rule.label}
                    </span>
                    <span className="ml-1.5 text-[10.5px] text-[var(--cf-ink-muted)]">
                      {rule.note}
                    </span>
                  </div>
                  <span className="font-bold tabular-nums text-[var(--cf-brand)] shrink-0">
                    {rule.points}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
