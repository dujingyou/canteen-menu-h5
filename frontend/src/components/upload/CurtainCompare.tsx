import { useState } from "react";
import { IconMoveHorizontal } from "../icons";

interface CurtainCompareProps {
  leftImageUrl: string;
  rightImageUrl: string;
  leftLabel: string;
  rightLabel: string;
  leftScore?: number;
  rightScore?: number;
  initialPercent?: number;
}

export function CurtainCompare({
  leftImageUrl,
  rightImageUrl,
  leftLabel,
  rightLabel,
  leftScore,
  rightScore,
  initialPercent = 50,
}: CurtainCompareProps) {
  const [mode, setMode] = useState<"curtain" | "split">("curtain");
  const [percent, setPercent] = useState(
    Math.max(0, Math.min(100, initialPercent))
  );

  const handlePercentChange = (next: number) => {
    setPercent(Math.max(0, Math.min(100, Math.round(next))));
  };

  return (
    <div
      data-testid="curtain-compare"
      data-swipe-ignore="true"
      className="space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-semibold text-[var(--cf-ink)]">
          双图清晰度对照
        </span>
        <div className="inline-flex p-[2px] rounded-[7px] bg-[var(--cf-surface-muted)]">
          <button
            type="button"
            data-testid="curtain-mode-slider"
            onClick={() => setMode("curtain")}
            className="h-[24px] px-2.5 rounded-[5px] text-[11px] cursor-pointer transition-colors"
            style={{
              backgroundColor:
                mode === "curtain" ? "var(--cf-surface)" : "transparent",
              color:
                mode === "curtain" ? "var(--cf-brand)" : "var(--cf-ink-muted)",
              fontWeight: mode === "curtain" ? 600 : 500,
              boxShadow: mode === "curtain" ? "var(--cf-shadow-seg)" : "none",
            }}
          >
            拉帘对比
          </button>
          <button
            type="button"
            data-testid="curtain-mode-split"
            onClick={() => setMode("split")}
            className="h-[24px] px-2.5 rounded-[5px] text-[11px] cursor-pointer transition-colors"
            style={{
              backgroundColor:
                mode === "split" ? "var(--cf-surface)" : "transparent",
              color:
                mode === "split" ? "var(--cf-brand)" : "var(--cf-ink-muted)",
              fontWeight: mode === "split" ? 600 : 500,
              boxShadow: mode === "split" ? "var(--cf-shadow-seg)" : "none",
            }}
          >
            左右分屏
          </button>
        </div>
      </div>

      {mode === "curtain" ? (
        <div className="relative w-full h-[220px] rounded-[8px] overflow-hidden border border-[var(--cf-border)] bg-[#EEF1F6] select-none">
          {/* Base (Right / Previous) Image */}
          <img
            src={rightImageUrl}
            alt={rightLabel}
            draggable={false}
            className="absolute inset-0 w-full h-full object-contain"
          />

          {/* Top (Left / Candidate) Clipped Image */}
          <div
            data-testid="curtain-clip-layer"
            className="absolute inset-0 w-full h-full pointer-events-none"
            style={{
              clipPath: `inset(0 ${100 - percent}% 0 0)`,
            }}
          >
            <img
              src={leftImageUrl}
              alt={leftLabel}
              draggable={false}
              className="w-full h-full object-contain"
            />
          </div>

          {/* Left & Right Corner Badges */}
          <div className="absolute top-2 left-2 px-2 py-0.5 rounded-[5px] bg-[#0F2942]/80 text-white text-[10.5px] font-medium tabular-nums pointer-events-none">
            {leftLabel}
            {leftScore != null ? ` ${leftScore.toFixed(1)}` : ""}
          </div>
          <div className="absolute top-2 right-2 px-2 py-0.5 rounded-[5px] bg-[#0F2942]/80 text-white text-[10.5px] font-medium tabular-nums pointer-events-none">
            {rightLabel}
            {rightScore != null ? ` ${rightScore.toFixed(1)}` : ""}
          </div>

          {/* Vertical Divider + Thin-Line SVG Handle */}
          <div
            className="absolute top-0 bottom-0 w-[2px] pointer-events-none"
            style={{
              left: `${percent}%`,
              backgroundColor: "var(--cf-brand)",
            }}
          >
            <div
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-white border-2 flex items-center justify-center shadow-sm"
              style={{
                borderColor: "var(--cf-brand)",
                color: "var(--cf-brand)",
              }}
            >
              <IconMoveHorizontal size={14} />
            </div>
          </div>

          {/* Accessible range overlay */}
          <input
            type="range"
            min={0}
            max={100}
            value={percent}
            data-testid="curtain-range-input"
            aria-label="新旧图片拉帘对比滑块"
            onChange={(e) => handlePercentChange(Number(e.target.value))}
            className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
          />
        </div>
      ) : (
        <div
          data-testid="curtain-split-view"
          className="grid grid-cols-2 gap-2"
        >
          <div className="rounded-[8px] border border-[var(--cf-border)] bg-[#EEF1F6] overflow-hidden">
            <div className="px-2 py-1 bg-[var(--cf-surface)] border-b border-[var(--cf-border)] text-[10.5px] font-semibold text-[var(--cf-brand)] tabular-nums truncate">
              {leftLabel}
              {leftScore != null ? ` · ${leftScore.toFixed(1)}` : ""}
            </div>
            <img
              src={leftImageUrl}
              alt={leftLabel}
              className="w-full h-[170px] object-contain"
            />
          </div>
          <div className="rounded-[8px] border border-[var(--cf-border)] bg-[#EEF1F6] overflow-hidden">
            <div className="px-2 py-1 bg-[var(--cf-surface)] border-b border-[var(--cf-border)] text-[10.5px] font-semibold text-[var(--cf-ink-secondary)] tabular-nums truncate">
              {rightLabel}
              {rightScore != null ? ` · ${rightScore.toFixed(1)}` : ""}
            </div>
            <img
              src={rightImageUrl}
              alt={rightLabel}
              className="w-full h-[170px] object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
