import { resolveLeaderboardUser } from "../../types";
import type { LeaderboardEntryDTO } from "../../types";
import { UserAvatar } from "../profile/UserAvatar";

interface PodiumProps {
  entries: LeaderboardEntryDTO[];
}

export function Podium({ entries }: PodiumProps) {
  const first = entries[0] ?? null;
  const second = entries[1] ?? null;
  const third = entries[2] ?? null;

  const slots = [
    { entry: second, rankLabel: "NO.2", elevated: false, tone: "slate" as const },
    { entry: first, rankLabel: "NO.1", elevated: true, tone: "brand" as const },
    { entry: third, rankLabel: "NO.3", elevated: false, tone: "gold" as const },
  ];

  return (
    <section
      data-testid="leaderboard-podium"
      className="cf-card p-3"
    >
      <div className="grid grid-cols-3 gap-2 items-end">
        {slots.map(({ entry, rankLabel, elevated, tone }) => {
          const borderColor =
            tone === "brand"
              ? "var(--cf-brand)"
              : tone === "gold"
                ? "var(--cf-gold-border)"
                : "var(--cf-border)";
          const bgColor =
            tone === "brand"
              ? "var(--cf-brand-soft)"
              : tone === "gold"
                ? "var(--cf-gold-soft)"
                : "var(--cf-surface-subtle)";
          const rankColor =
            tone === "brand"
              ? "var(--cf-brand)"
              : tone === "gold"
                ? "var(--cf-gold)"
                : "var(--cf-ink-muted)";
          const u = entry ? resolveLeaderboardUser(entry) : null;

          return (
            <div
              key={rankLabel}
              className={`rounded-[9px] border px-2 text-center flex flex-col items-center justify-between ${
                elevated ? "py-3" : "py-2.5"
              }`}
              style={{
                borderColor,
                backgroundColor: bgColor,
                borderWidth: elevated ? 1.5 : 1,
              }}
            >
              <span
                className="text-[10.5px] font-bold tracking-wide tabular-nums"
                style={{ color: rankColor }}
              >
                {rankLabel}
              </span>

              {entry && u ? (
                <>
                  <div className="my-1.5">
                    <UserAvatar
                      avatarType={u.avatarType}
                      avatarValue={u.avatarValue}
                      nickname={u.nickname}
                      size={elevated ? 40 : 34}
                    />
                  </div>
                  <div className="text-[12px] font-semibold text-[var(--cf-ink)] truncate max-w-full">
                    {u.nickname}
                  </div>
                  <div
                    className="mt-0.5 text-[14px] font-bold tabular-nums"
                    style={{ color: rankColor }}
                  >
                    {entry.points}
                    <span className="text-[10px] font-medium ml-0.5">分</span>
                  </div>
                  {entry.badges[0] && (
                    <span className="mt-1 px-1.5 py-0.5 rounded-[4px] bg-white/90 border border-[var(--cf-border)] text-[9.5px] font-medium text-[var(--cf-ink-secondary)] truncate max-w-full">
                      {entry.badges[0].name}
                    </span>
                  )}
                </>
              ) : (
                <div className="py-5 text-[11px] text-[var(--cf-ink-muted)]">
                  虚位以待
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
