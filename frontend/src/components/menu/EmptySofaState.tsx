import type { MealSlot } from "../../types";
import { MEAL_SLOT_META } from "../../constants/gamification";
import { IconCamera } from "../icons";

interface EmptySofaStateProps {
  mealSlot: MealSlot;
  weekLabel: string;
  onStartUpload: () => void;
  onEnterDemo: () => void;
}

export function EmptySofaState({
  mealSlot,
  weekLabel,
  onStartUpload,
  onEnterDemo,
}: EmptySofaStateProps) {
  const meal = MEAL_SLOT_META[mealSlot];

  return (
    <div className="px-3 py-4">
      <section
        data-testid="empty-sofa-card"
        className="cf-card p-5 text-center"
      >
        <div
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tabular-nums"
          style={{
            backgroundColor: "var(--cf-brand-soft)",
            color: "var(--cf-brand)",
          }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: "var(--cf-brand)" }}
          />
          <span>
            本周{meal.shortLabel}虚位以待 · 首发 +50 分
          </span>
        </div>

        <div
          className="w-14 h-14 mx-auto my-3.5 rounded-[12px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] flex items-center justify-center"
          style={{ color: "var(--cf-brand)" }}
        >
          <IconCamera size={28} />
        </div>

        <h2 className="text-[15px] font-bold text-[var(--cf-ink)]">
          抢沙发 · 周一抢鲜官虚位以待
        </h2>
        <p className="text-[12px] text-[var(--cf-ink-muted)] mt-1.5 leading-relaxed">
          周期 {weekLabel} 暂无{meal.fullLabel}菜单。拍摄食堂纸质菜单表，本地离线识别生成在线清单，立即解锁{" "}
          <strong className="text-[var(--cf-ink)]">「周一抢鲜官」</strong> 勋章并获得{" "}
          <strong className="tabular-nums text-[var(--cf-brand)]">+50</strong>{" "}
          贡献分。
        </p>

        <div className="mt-4 space-y-2">
          <button
            type="button"
            data-testid="empty-sofa-upload-btn"
            onClick={onStartUpload}
            className="w-full h-[40px] rounded-[8px] text-[13px] font-semibold text-white cursor-pointer transition-opacity hover:opacity-95"
            style={{ backgroundColor: "var(--cf-brand)" }}
          >
            拍照上传{meal.shortLabel}单（+50 分）
          </button>

          <button
            type="button"
            data-testid="demo-toggle-btn"
            onClick={onEnterDemo}
            className="w-full h-[36px] rounded-[8px] border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[12px] font-medium text-[var(--cf-ink-muted)] cursor-pointer hover:bg-[var(--cf-surface-subtle)]"
          >
            先逛逛示例菜单（演示模式）
          </button>
        </div>
      </section>
    </div>
  );
}
