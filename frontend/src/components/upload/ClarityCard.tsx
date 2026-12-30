import type {
  ClarityBreakdown,
  ClarityGrade,
  DuplicateWarningDTO,
} from "../../types";
import { getClarityGradeMeta } from "../../utils/format";
import {
  IconAlertTriangle,
  IconShieldCheck,
  IconSliders,
  IconSparkles,
} from "../icons";
import { ClarityDial } from "../ui/ClarityDial";

interface ClarityCardProps {
  clarityScore: number;
  clarityGrade: ClarityGrade;
  breakdown: ClarityBreakdown;
  width?: number;
  height?: number;
  willUpgradeCanonical?: boolean;
  previousClarityScore?: number | null;
  duplicateWarning?: DuplicateWarningDTO | null;
  lowResTip?: string | null;
  compact?: boolean;
}

const AXES: Array<{
  key: keyof Pick<
    ClarityBreakdown,
    "sharpness" | "resolution" | "gradient" | "contrast" | "exposure"
  >;
  label: string;
  weight: string;
}> = [
  { key: "sharpness", label: "锐度指标", weight: "35%" },
  { key: "resolution", label: "分辨率密度", weight: "20%" },
  { key: "gradient", label: "边缘梯度", weight: "15%" },
  { key: "contrast", label: "纸墨对比度", weight: "15%" },
  { key: "exposure", label: "抗反光曝光", weight: "15%" },
];

export function ClarityCard({
  clarityScore,
  clarityGrade,
  breakdown,
  width,
  height,
  willUpgradeCanonical = false,
  previousClarityScore = null,
  duplicateWarning = null,
  lowResTip = null,
  compact = false,
}: ClarityCardProps) {
  const gradeMeta = getClarityGradeMeta(clarityGrade);
  const pillStyle =
    gradeMeta.tone === "green"
      ? { backgroundColor: "var(--cf-green-soft)", color: "var(--cf-green)" }
      : gradeMeta.tone === "brand"
        ? { backgroundColor: "var(--cf-brand-soft)", color: "var(--cf-brand)" }
        : gradeMeta.tone === "gold"
          ? { backgroundColor: "var(--cf-gold-soft)", color: "var(--cf-gold)" }
          : { backgroundColor: "var(--cf-amber-soft)", color: "var(--cf-amber)" };

  return (
    <div
      data-testid="clarity-card"
      className={`cf-card cf-pop-in ${compact ? "p-2.5" : "p-3"} space-y-2.5`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <IconSliders size={14} className="text-[var(--cf-brand)]" />
          <span className="text-[12.5px] font-bold text-[var(--cf-ink)]">
            五维客观清晰度评估
          </span>
        </div>
        <span
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] text-[11.5px] font-semibold tabular-nums"
          style={pillStyle}
        >
          {clarityScore >= 90 && <IconSparkles size={12} />}
          <span>
            {gradeMeta.label} {clarityScore.toFixed(1)}
          </span>
        </span>
      </div>

      {willUpgradeCanonical && (
        <div
          data-testid="canonical-upgrade-banner"
          className="rounded-[7px] px-2.5 py-2 border flex items-start gap-1.5 text-[11.5px] leading-snug"
          style={{
            backgroundColor: "var(--cf-green-soft)",
            borderColor: "var(--cf-green-border)",
            color: "var(--cf-green)",
          }}
        >
          <IconShieldCheck size={14} className="shrink-0 mt-0.5" />
          <span>
            {previousClarityScore != null ? (
              <>
                画质超越当前基准（
                <strong className="tabular-nums">
                  {previousClarityScore.toFixed(1)} -&gt; {clarityScore.toFixed(1)}
                </strong>
                ）· 非破坏性升级：仅刷新基准图，已人工核对菜品文字绝不被覆盖（+30 分）。
              </>
            ) : (
              <>首发高清晰基准图 · 确认发布后即可抢占本周首发席位（+50 分）。</>
            )}
          </span>
        </div>
      )}

      {duplicateWarning && (
        <div
          data-testid="near-duplicate-warning"
          className="rounded-[7px] px-2.5 py-2 border flex items-start gap-1.5 text-[11.5px] leading-snug"
          style={{
            backgroundColor: "var(--cf-amber-soft)",
            borderColor: "var(--cf-amber-border)",
            color: "var(--cf-amber)",
          }}
        >
          <IconAlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>
            {duplicateWarning.message ||
              `检测到与已有照片高度相似（汉明距离 ${duplicateWarning.hammingDistance}），本次上传不重复计上传分，但仍可通过反光补盲与纠错赚取校对分。`}
          </span>
        </div>
      )}

      {lowResTip && (
        <div
          className="rounded-[7px] px-2.5 py-1.5 border text-[11px]"
          style={{
            backgroundColor: "var(--cf-amber-soft)",
            borderColor: "var(--cf-amber-border)",
            color: "var(--cf-amber)",
          }}
        >
          {lowResTip}
        </div>
      )}

      {/* Radial Tick Dial + 5-Axis Animated Bars */}
      <div className="flex items-center gap-3">
        <ClarityDial score={clarityScore} size={compact ? 82 : 94} label={gradeMeta.label} />
        <div
          data-testid="clarity-breakdown-bars"
          className="flex-1 min-w-0 space-y-1.5"
        >
          {AXES.map((axis) => {
            const val = Math.max(0, Math.min(100, Number(breakdown[axis.key] ?? 0)));
            return (
              <div key={axis.key} className="flex items-center gap-1.5 text-[10.5px]">
                <span className="w-[78px] shrink-0 text-[var(--cf-ink-muted)] truncate">
                  {axis.label}
                </span>
                <div className="flex-1 h-[5px] rounded-full bg-[var(--cf-surface-muted)] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${val}%`,
                      backgroundColor: "var(--cf-brand)",
                      transition: "width 680ms cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                  />
                </div>
                <span className="w-6 text-right font-semibold tabular-nums text-[var(--cf-ink)]">
                  {val.toFixed(0)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Meta footer */}
      <div className="pt-1.5 border-t border-[var(--cf-border)] flex items-center justify-between gap-2 text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
        <span>
          反光占比{" "}
          <strong
            style={{
              color:
                breakdown.glareRatio > 0.05
                  ? "var(--cf-amber)"
                  : "var(--cf-ink-secondary)",
            }}
          >
            {(breakdown.glareRatio * 100).toFixed(1)}%
          </strong>
        </span>
        {width && height ? (
          <span>
            分辨率 {width}×{height}px
          </span>
        ) : null}
      </div>

      {breakdown.tips && breakdown.tips.length > 0 && (
        <ul className="space-y-1 pt-1">
          {breakdown.tips.map((tip, idx) => (
            <li
              key={idx}
              className="text-[11px] px-2 py-1 rounded-[5px]"
              style={{
                backgroundColor: "var(--cf-amber-soft)",
                color: "var(--cf-amber)",
              }}
            >
              提示：{tip}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
