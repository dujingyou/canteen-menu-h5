import { useEffect, useState } from "react";
import { AnimatedNumber } from "./AnimatedNumber";

interface ClarityDialProps {
  score: number;
  size?: number;
  label?: string;
}

/**
 * Radial tick-mark clarity gauge inspired by the NumberFlow circular dial reference.
 * Pure inline SVG + CSS stroke-dashoffset sweep transition (zero external dependencies).
 */
export function ClarityDial({
  score,
  size = 96,
  label = "清晰度",
}: ClarityDialProps) {
  const clamped = Math.max(0, Math.min(100, score));
  const [animatedPct, setAnimatedPct] = useState(0);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setAnimatedPct(clamped);
    });
    return () => cancelAnimationFrame(id);
  }, [clamped]);

  const cx = 60;
  const cy = 60;
  const r = 42;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - animatedPct / 100);

  // Outer tick ring (48 crisp dial ticks)
  const ticks = Array.from({ length: 48 }, (_, i) => {
    const angle = (i / 48) * 360 - 90;
    const rad = (angle * Math.PI) / 180;
    const major = i % 4 === 0;
    const r1 = major ? 50 : 52;
    const r2 = 56;
    return {
      key: i,
      x1: cx + r1 * Math.cos(rad),
      y1: cy + r1 * Math.sin(rad),
      x2: cx + r2 * Math.cos(rad),
      y2: cy + r2 * Math.sin(rad),
      major,
    };
  });

  // Active endpoint dot coordinates
  const endAngle = (animatedPct / 100) * 360 - 90;
  const endRad = (endAngle * Math.PI) / 180;
  const dotX = cx + r * Math.cos(endRad);
  const dotY = cy + r * Math.sin(endRad);

  const ringColor =
    clamped >= 85
      ? "var(--cf-green)"
      : clamped >= 70
        ? "var(--cf-brand)"
        : clamped >= 55
          ? "var(--cf-gold)"
          : "var(--cf-amber)";

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={`${label} ${clamped.toFixed(1)} 分`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        className="overflow-visible"
      >
        {/* Subtle tick marks */}
        {ticks.map((t) => (
          <line
            key={t.key}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke="var(--cf-border-strong)"
            strokeWidth={t.major ? 1.4 : 0.9}
            strokeLinecap="round"
            opacity={t.major ? 0.8 : 0.45}
          />
        ))}

        {/* Track ring */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="var(--cf-surface)"
          stroke="var(--cf-surface-muted)"
          strokeWidth="6.5"
        />

        {/* Animated progress arc */}
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill="none"
          stroke={ringColor}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform={`rotate(-90 ${cx} ${cy})`}
          style={{
            transition: "stroke-dashoffset 680ms cubic-bezier(0.22, 1, 0.36, 1), stroke 300ms ease",
          }}
        />

        {/* Glowing ring endpoint knob */}
        {animatedPct > 2 && (
          <circle
            cx={dotX}
            cy={dotY}
            r="4.2"
            fill="#FFFFFF"
            stroke={ringColor}
            strokeWidth="2.4"
            style={{
              transition: "cx 680ms cubic-bezier(0.22, 1, 0.36, 1), cy 680ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          />
        )}
      </svg>

      {/* Center readout */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <div className="flex items-baseline leading-none text-[var(--cf-ink)]">
          <AnimatedNumber
            value={clamped}
            decimals={clamped >= 100 ? 0 : 1}
            durationMs={680}
            className="text-[18px] font-bold tracking-tight"
          />
          <span className="text-[9.5px] font-semibold text-[var(--cf-ink-muted)] ml-0.5">
            分
          </span>
        </div>
        <span className="text-[9px] text-[var(--cf-ink-muted)] mt-0.5 leading-none">
          {label}
        </span>
      </div>
    </div>
  );
}
