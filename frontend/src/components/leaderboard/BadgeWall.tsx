import { useState } from "react";
import { BADGE_DEFINITIONS } from "../../constants/gamification";
import type { BadgeDTO } from "../../types";
import { BadgeEmblem } from "../icons";

interface BadgeWallProps {
  unlockedBadges: BadgeDTO[];
}

export function BadgeWall({ unlockedBadges }: BadgeWallProps) {
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const unlockedSet = new Set(unlockedBadges.map((b) => b.code));
  const selectedDef = BADGE_DEFINITIONS.find((b) => b.code === selectedCode);

  return (
    <section data-testid="badge-wall" className="cf-card p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <h3 className="text-[12.5px] font-bold text-[var(--cf-ink)]">
          贡献勋章墙（6 枚）
        </h3>
        <span className="text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
          已解锁 {unlockedSet.size} / {BADGE_DEFINITIONS.length}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {BADGE_DEFINITIONS.map((def) => {
          const unlocked = unlockedSet.has(def.code);
          const isGold = def.accentTone === "gold";
          const isGreen = def.accentTone === "green";
          const bg = !unlocked
            ? "var(--cf-surface-muted)"
            : isGold
              ? "var(--cf-gold-soft)"
              : isGreen
                ? "var(--cf-green-soft)"
                : "var(--cf-brand-soft)";
          const border = !unlocked
            ? "var(--cf-border)"
            : isGold
              ? "var(--cf-gold-border)"
              : isGreen
                ? "var(--cf-green-border)"
                : "var(--cf-brand-border)";
          const fg = !unlocked
            ? "#94A3B8"
            : isGold
              ? "var(--cf-gold)"
              : isGreen
                ? "var(--cf-green)"
                : "var(--cf-brand)";

          return (
            <button
              key={def.code}
              type="button"
              onClick={() =>
                setSelectedCode((prev) => (prev === def.code ? null : def.code))
              }
              className="p-2 rounded-[8px] border text-center flex flex-col items-center gap-1 cursor-pointer transition-colors"
              style={{
                backgroundColor: unlocked
                  ? "var(--cf-surface)"
                  : "var(--cf-surface-subtle)",
                borderColor:
                  selectedCode === def.code ? "var(--cf-brand)" : border,
                opacity: unlocked ? 1 : 0.72,
              }}
            >
              <div
                className="w-9 h-9 rounded-[8px] border flex items-center justify-center"
                style={{ backgroundColor: bg, borderColor: border, color: fg }}
              >
                <BadgeEmblem code={def.code} size={19} />
              </div>
              <div className="text-[11.5px] font-semibold text-[var(--cf-ink)] leading-tight">
                {def.name}
              </div>
              <span
                className="text-[10px] font-semibold tabular-nums"
                style={{ color: unlocked ? fg : "var(--cf-ink-muted)" }}
              >
                {def.pointTag}
              </span>
            </button>
          );
        })}
      </div>

      {selectedDef && (
        <div className="rounded-[7px] px-2.5 py-2 bg-[var(--cf-surface-subtle)] border border-[var(--cf-border)] text-[11.5px] text-[var(--cf-ink-secondary)]">
          <strong className="text-[var(--cf-ink)]">{selectedDef.name}</strong>：
          {selectedDef.description}
        </div>
      )}
    </section>
  );
}
