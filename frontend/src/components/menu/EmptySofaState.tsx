import type { MealSlot } from "../../types";
import { MEAL_SLOT_META } from "../../constants/gamification";
import { IconCamera } from "../icons";

interface EmptySofaStateProps {
  mealSlot: MealSlot;
  weekLabel: string;
  submissionCount?: number;
  onStartUpload: () => void;
  onEnterDemo: () => void;
}

export function EmptySofaState({
  mealSlot,
  weekLabel,
  submissionCount = 0,
  onStartUpload,
  onEnterDemo,
}: EmptySofaStateProps) {
  const meal = MEAL_SLOT_META[mealSlot];
  const count = Math.max(0, Math.min(2, submissionCount));

  const stage =
    count === 0
      ? {
          badge: `本周${meal.shortLabel}待首发 · 0/3 份`,
          title: "抢占沙发 · 成为本周首发",
          desc: `周期 ${weekLabel} 暂无${meal.fullLabel}菜单。拍一张照片即可抢占首发位置，后台自动识别并交叉核对，无需手动校对。`,
          cta: `拍照抢沙发（+50 分）`,
        }
      : count === 1
        ? {
            badge: `已收到 1/3 份 · 还差 2 位`,
            title: "首发已收到 · 邀请第 2 位同学接力",
            desc: `已有 1 位同事上传了${meal.shortLabel}菜单。再有 2 位同事上传，后台将自动完成核对并正式展示菜单。`,
            cta: `我来上传第 2 份`,
          }
        : {
            badge: `已收到 2/3 份 · 就差最后 1 位`,
            title: "马上解锁 · 补齐最后 1 份即可发布",
            desc: `已有 2 位同事完成上传，再拍 1 张照片，系统将立即自动核对并向全员展示本周${meal.shortLabel}菜单。`,
            cta: `补齐最后 1 份，解锁菜单`,
          };

  return (
    <div className="px-3 py-4">
      <section
        data-testid="empty-sofa-card"
        className="cf-card p-5 text-center"
      >
        <div
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold tabular-nums"
          style={{
            backgroundColor: count === 2 ? "var(--cf-green-soft)" : "var(--cf-brand-soft)",
            color: count === 2 ? "var(--cf-green)" : "var(--cf-brand)",
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: count === 2 ? "var(--cf-green)" : "var(--cf-brand)" }}
          />
          <span>{stage.badge}</span>
        </div>

        {/* 3-slot consensus progress bar */}
        <div className="max-w-[210px] mx-auto mt-3.5 grid grid-cols-3 gap-1.5">
          {[1, 2, 3].map((step) => {
            const done = count >= step;
            return (
              <div
                key={step}
                className="h-2 rounded-full transition-colors"
                style={{
                  backgroundColor: done
                    ? "var(--cf-brand)"
                    : "var(--cf-surface-muted)",
                }}
              />
            );
          })}
        </div>

        <div
          className="w-14 h-14 mx-auto my-3.5 rounded-[14px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] flex items-center justify-center"
          style={{ color: count === 2 ? "var(--cf-green)" : "var(--cf-brand)" }}
        >
          <IconCamera size={28} />
        </div>

        <h2 className="text-[15px] font-bold text-[var(--cf-ink)]">
          {stage.title}
        </h2>
        <p className="text-[12px] text-[var(--cf-ink-muted)] mt-1.5 leading-relaxed">
          {stage.desc}
        </p>

        <div className="mt-4 space-y-2">
          <button
            type="button"
            data-testid="empty-sofa-upload-btn"
            onClick={onStartUpload}
            className="w-full h-[42px] rounded-full text-[13px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-95"
            style={{
              backgroundColor: count === 2 ? "var(--cf-green)" : "var(--cf-brand)",
            }}
          >
            {stage.cta}
          </button>

          <button
            type="button"
            data-testid="demo-toggle-btn"
            onClick={onEnterDemo}
            className="w-full h-[36px] rounded-full border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[12px] font-medium text-[var(--cf-ink-muted)] cursor-pointer hover:bg-[var(--cf-surface-subtle)]"
          >
            先看示例菜单（演示模式）
          </button>
        </div>
      </section>
    </div>
  );
}
