import { useEffect, useState } from "react";
import type { DishItemDTO, QuickEditDishRequest } from "../../types";
import { DEFAULT_CATEGORIES, MEAL_SLOT_META } from "../../constants/gamification";
import { formatPriceYuan, getReviewReasonLabel } from "../../utils/format";
import { getDayShortLabel } from "../../utils/week";
import {
  IconAlertTriangle,
  IconCheckCircle,
  IconClose,
  IconEdit,
  IconThumbUp,
} from "../icons";

interface DishActionSheetProps {
  dish: DishItemDTO | null;
  isDemo: boolean;
  onClose: () => void;
  onToggleCrave: (dish: DishItemDTO) => void;
  onQuickEdit: (
    dish: DishItemDTO,
    payload: QuickEditDishRequest
  ) => Promise<unknown>;
  onJumpToUploadForGlare: (dish: DishItemDTO) => void;
}

export function DishActionSheet({
  dish,
  isDemo,
  onClose,
  onToggleCrave,
  onQuickEdit,
  onJumpToUploadForGlare,
}: DishActionSheetProps) {
  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("热菜");
  const [priceText, setPriceText] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmedLocal, setConfirmedLocal] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!dish) return;
    setName(dish.name);
    setCategory(dish.category || "热菜");
    setPriceText(dish.priceYuan != null ? String(dish.priceYuan) : "");
    setEditOpen(dish.needsReview);
    setConfirmedLocal(false);
    setErrorMsg(null);
  }, [dish]);

  useEffect(() => {
    if (!dish) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dish, onClose]);

  if (!dish) return null;

  const priceLabel = formatPriceYuan(dish.priceYuan);
  const mealMeta = MEAL_SLOT_META[dish.mealSlot];

  const handleConfirmOnly = async () => {
    if (isDemo || confirming || confirmedLocal) return;
    setConfirming(true);
    setErrorMsg(null);
    try {
      await onQuickEdit(dish, { confirmOnly: true });
      setConfirmedLocal(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "核对请求失败");
    } finally {
      setConfirming(false);
    }
  };

  const handleSubmitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo || saving) return;
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > 60) {
      setErrorMsg("菜品名称需为 1–60 个字符");
      return;
    }
    let priceYuan: number | null = null;
    if (priceText.trim() !== "") {
      const parsed = Number(priceText.trim());
      if (Number.isNaN(parsed) || parsed < 0 || parsed > 999) {
        setErrorMsg("请输入有效的价格数字");
        return;
      }
      priceYuan = Math.round(parsed * 10) / 10;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const clearPrice = dish.priceYuan != null && priceYuan === null;
      await onQuickEdit(dish, {
        name: trimmed,
        category: category.trim() || dish.category,
        priceYuan,
        ...(clearPrice ? { clearPrice: true } : {}),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "保存失败，请重试");
    } finally {
      setSaving(false);
    }
  };

  const categoryChoices = Array.from(
    new Set([...DEFAULT_CATEGORIES, dish.category || "热菜"])
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="菜品详情与快捷操作"
      onClick={onClose}
      className="cf-glass-scrim fixed inset-0 z-50 flex items-end justify-center"
    >
      <div
        data-testid="dish-action-sheet"
        onClick={(e) => e.stopPropagation()}
        className="cf-sheet-up cf-glass-sheet w-full max-w-[430px] rounded-t-[20px] pb-[max(16px,env(safe-area-inset-bottom))]"
      >
        {/* Top Handle & Header */}
        <div className="px-4 pt-3 pb-2.5 border-b border-[var(--cf-border)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2 py-0.5 rounded-[5px] bg-[var(--cf-surface-muted)] text-[11px] font-semibold text-[var(--cf-ink-secondary)]">
                {dish.category}
              </span>
              <span className="text-[11px] text-[var(--cf-ink-muted)]">
                {getDayShortLabel(dish.dayOfWeek)} · {mealMeta.shortLabel}
              </span>
              {dish.needsReview ? (
                <span
                  className="px-1.5 py-0.5 rounded-[4px] text-[10.5px] font-semibold inline-flex items-center gap-0.5"
                  style={{
                    backgroundColor: "var(--cf-amber-soft)",
                    color: "var(--cf-amber)",
                  }}
                >
                  <IconAlertTriangle size={11} />
                  <span>{getReviewReasonLabel(dish.reviewReason)}</span>
                </span>
              ) : (
                <span
                  className="px-1.5 py-0.5 rounded-[4px] text-[10.5px] font-semibold inline-flex items-center gap-0.5 tabular-nums"
                  style={{
                    backgroundColor: "var(--cf-green-soft)",
                    color: "var(--cf-green)",
                  }}
                >
                  <IconCheckCircle size={11} />
                  <span>已核验 · {dish.confirmCount}人</span>
                </span>
              )}
            </div>

            <button
              type="button"
              aria-label="关闭弹窗"
              onClick={onClose}
              className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--cf-ink-muted)] hover:bg-[var(--cf-surface-muted)] cursor-pointer shrink-0"
            >
              <IconClose size={15} />
            </button>
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2">
            <h3 className="text-[16px] font-bold text-[var(--cf-ink)] leading-snug">
              {dish.name}
            </h3>
            {priceLabel && (
              <span
                className="px-2 py-0.5 rounded-[6px] text-[15px] font-bold tabular-nums shrink-0"
                style={{
                  backgroundColor: "var(--cf-gold-soft)",
                  color: "var(--cf-gold)",
                }}
              >
                {priceLabel}
              </span>
            )}
          </div>

          <div className="mt-1 text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
            {dish.lastEditorNickname
              ? `最近编辑：${dish.lastEditorNickname} · `
              : ""}
            {dish.ocrConfidence != null
              ? `识别置信度 ${Math.round(dish.ocrConfidence * 100)}% · `
              : ""}
            {dish.confirmCount} 人已核对
          </div>
        </div>

        {/* Primary Action Row */}
        <div className="px-4 pt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="dish-crave-btn"
            onClick={() => onToggleCrave(dish)}
            className="h-[40px] rounded-[8px] border text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors tabular-nums"
            style={{
              backgroundColor: dish.userCraved
                ? "var(--cf-brand)"
                : "var(--cf-surface)",
              borderColor: dish.userCraved
                ? "var(--cf-brand)"
                : "var(--cf-border)",
              color: dish.userCraved ? "#FFFFFF" : "var(--cf-ink)",
            }}
          >
            <IconThumbUp size={15} filled={dish.userCraved} />
            <span>
              {dish.userCraved ? "已想吃" : "想吃"} ({dish.cravingCount})
            </span>
          </button>

          <button
            type="button"
            disabled={isDemo || confirming || confirmedLocal}
            data-testid="dish-confirm-btn"
            onClick={() => void handleConfirmOnly()}
            className="h-[40px] rounded-[8px] border text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-55"
            style={{
              backgroundColor: "var(--cf-green-soft)",
              borderColor: "var(--cf-green-border)",
              color: "var(--cf-green)",
            }}
          >
            <IconCheckCircle size={15} />
            <span>
              {confirmedLocal
                ? "已核对"
                : confirming
                  ? "核对中…"
                  : "核对无误 (+1)"}
            </span>
          </button>
        </div>

        {/* Glare Fill Banner */}
        {dish.needsReview && !isDemo && (
          <div
            className="mx-4 mt-2.5 p-2.5 rounded-[8px] border flex items-center justify-between gap-2 text-[11.5px]"
            style={{
              backgroundColor: "var(--cf-amber-soft)",
              borderColor: "var(--cf-amber-border)",
              color: "var(--cf-amber)",
            }}
          >
            <span>原图此处反光/模糊，直接修正或补拍清晰角度可获 +8 分</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onJumpToUploadForGlare(dish);
              }}
              className="px-2.5 py-1 rounded-[6px] text-white font-semibold shrink-0 cursor-pointer"
              style={{ backgroundColor: "var(--cf-amber)" }}
            >
              去补拍
            </button>
          </div>
        )}

        {/* Demo Mode Guard Notice */}
        {isDemo ? (
          <p className="px-4 pt-3 text-[11.5px] text-[var(--cf-amber)]">
            示例模式仅供展示，不支持真实核对与编辑，不会写入菜单或计入积分。
          </p>
        ) : (
          <div className="px-4 pt-3">
            <button
              type="button"
              onClick={() => setEditOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--cf-brand)] cursor-pointer"
            >
              <IconEdit size={14} />
              <span>
                {editOpen
                  ? "收起快捷纠错"
                  : dish.needsReview
                    ? "直接补盲修正菜名或价格（+8 分）"
                    : "纠错菜名或价格（+5 分/条）"}
              </span>
            </button>

            {editOpen && (
              <form
                data-testid="dish-quick-edit-form"
                onSubmit={(e) => void handleSubmitEdit(e)}
                className="mt-2.5 space-y-2"
              >
                <div>
                  <label className="block text-[11px] font-medium text-[var(--cf-ink-muted)] mb-1">
                    菜品名称
                  </label>
                  <input
                    type="text"
                    value={name}
                    aria-label="编辑菜品名称"
                    onChange={(e) => setName(e.target.value)}
                    className="w-full h-[34px] px-2.5 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[13px] font-medium text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--cf-ink-muted)] mb-1">
                      分类
                    </label>
                    <select
                      value={category}
                      aria-label="编辑菜品分类"
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full h-[34px] px-2 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12.5px] text-[var(--cf-ink)]"
                    >
                      {categoryChoices.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--cf-ink-muted)] mb-1">
                      价格（元，可选）
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-[var(--cf-gold)]">
                        ¥
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={priceText}
                        aria-label="编辑菜品价格"
                        onChange={(e) => setPriceText(e.target.value)}
                        placeholder="自助留空"
                        className="w-full h-[34px] pl-6 pr-2 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12.5px] tabular-nums text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
                      />
                    </div>
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-[11.5px] text-[var(--cf-danger)]">
                    {errorMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={saving}
                  data-testid="dish-quick-edit-submit"
                  className="w-full h-[38px] rounded-[8px] text-[13px] font-semibold text-white cursor-pointer disabled:opacity-50"
                  style={{ backgroundColor: "var(--cf-brand)" }}
                >
                  {saving ? "保存中…" : "保存修正"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
