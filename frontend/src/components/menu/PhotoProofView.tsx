import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";
import { apiClient } from "../../api/client";
import type {
  DayOfWeek,
  DishItemDTO,
  MealSlotMenuDTO,
  SubmissionSummaryDTO,
  WeekKey,
} from "../../types";
import { formatPriceYuan, formatRelativeTime } from "../../utils/format";
import { getDayShortLabel } from "../../utils/week";
import {
  IconClose,
  IconHistory,
  IconReset,
  IconRotateCcw,
} from "../icons";
import { UserAvatar } from "../profile/UserAvatar";
import { ClarityCard } from "../upload/ClarityCard";
import { CurtainCompare } from "../upload/CurtainCompare";

interface PhotoProofViewProps {
  weekKey: WeekKey;
  slotMenu: MealSlotMenuDTO;
  selectedDay: DayOfWeek;
  isDemo: boolean;
  onSelectDish: (dish: DishItemDTO) => void;
  onCanonicalChanged: () => Promise<void>;
  onToast: (message: string) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function PhotoProofView({
  weekKey,
  slotMenu,
  selectedDay,
  isDemo,
  onSelectDish,
  onCanonicalChanged,
  onToast,
}: PhotoProofViewProps) {
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [imgError, setImgError] = useState(false);
  const [viewMode, setViewMode] = useState<"single" | "compare">("single");
  const [submissions, setSubmissions] = useState<SubmissionSummaryDTO[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [compareTargetId, setCompareTargetId] = useState<string | null>(null);
  const [rollbackTarget, setRollbackTarget] =
    useState<SubmissionSummaryDTO | null>(null);
  const [markPreviousIncomplete, setMarkPreviousIncomplete] = useState(true);
  const [rollbackReason, setRollbackReason] = useState("");
  const [rollingBack, setRollingBack] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, startX: 0, startY: 0, originX: 0, originY: 0 });
  const pinchRef = useRef<{ active: boolean; dist0: number; scale0: number }>({
    active: false,
    dist0: 0,
    scale0: 1,
  });

  const canonical = slotMenu.canonicalSubmission;

  const loadSubmissions = useCallback(async () => {
    if (isDemo) {
      setSubmissions(canonical ? [canonical] : []);
      return;
    }
    setLoadingHistory(true);
    try {
      const res = await apiClient.getSlotSubmissions(weekKey, slotMenu.mealSlot);
      setSubmissions(res.submissions);
      const secondary = res.submissions.find((s) => !s.isCanonical);
      setCompareTargetId(secondary?.id ?? null);
    } catch {
      if (canonical) setSubmissions([canonical]);
    } finally {
      setLoadingHistory(false);
    }
  }, [canonical, isDemo, slotMenu.mealSlot, weekKey]);

  useEffect(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
    setImgError(false);
    setViewMode("single");
    void loadSubmissions();
  }, [loadSubmissions]);

  const applyZoom = (nextScale: number) => {
    const clamped = clamp(nextScale, 1, 3);
    setScale(clamped);
    if (clamped <= 1) {
      setPan({ x: 0, y: 0 });
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (scale <= 1) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    panDragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!panDragRef.current.active || scale <= 1 || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const maxX = ((scale - 1) * (rect.width || 340)) / 2;
    const maxY = ((scale - 1) * (rect.height || 240)) / 2;
    const nextX = clamp(
      panDragRef.current.originX + (e.clientX - panDragRef.current.startX),
      -maxX,
      maxX
    );
    const nextY = clamp(
      panDragRef.current.originY + (e.clientY - panDragRef.current.startY),
      -maxY,
      maxY
    );
    setPan({ x: nextX, y: nextY });
  };

  const handlePointerUp = () => {
    panDragRef.current.active = false;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = {
        active: true,
        dist0: Math.hypot(dx, dy) || 1,
        scale0: scale,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pinchRef.current.active && e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist1 = Math.hypot(dx, dy);
      const next = clamp(
        pinchRef.current.scale0 * (dist1 / pinchRef.current.dist0),
        1,
        3
      );
      setScale(next);
    }
  };

  const handleTouchEnd = () => {
    pinchRef.current.active = false;
  };

  const handleConfirmRollback = async () => {
    if (!rollbackTarget) return;
    if (isDemo) {
      onToast("示例模式不可变更基准图");
      return;
    }
    setRollingBack(true);
    try {
      const res = await apiClient.setCanonicalSubmission(
        weekKey,
        slotMenu.mealSlot,
        rollbackTarget.id,
        {
          markPreviousIncomplete,
          reason: rollbackReason.trim() || undefined,
        }
      );
      setSubmissions(res.submissions);
      setRollbackTarget(null);
      setRollbackReason("");
      setHistoryOpen(false);
      await onCanonicalChanged();
      onToast("已切换当前最清晰基准图");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "基准图回退失败");
    } finally {
      setRollingBack(false);
    }
  };

  const compareTarget =
    submissions.find((s) => s.id === compareTargetId) ??
    submissions.find((s) => !s.isCanonical) ??
    null;

  const dayDishes = slotMenu.dishes.filter((d) => d.dayOfWeek === selectedDay);

  if (!canonical) {
    return (
      <div data-testid="photo-proof-view" className="px-2.5 py-3">
        <div className="cf-card p-6 text-center text-[12px] text-[var(--cf-ink-muted)]">
          当前餐段暂无原图记录
        </div>
      </div>
    );
  }

  return (
    <div data-testid="photo-proof-view" className="px-2.5 py-2 space-y-2.5">
      {/* Card 1: Canonical Photo Zoom / Curtain Compare */}
      <section className="cf-card p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[12.5px] font-bold text-[var(--cf-ink)]">
              当前最清晰基准原图
            </div>
            <div className="text-[11px] text-[var(--cf-ink-muted)] truncate">
              上传者：{canonical.uploader.nickname} ·{" "}
              {formatRelativeTime(canonical.confirmedAt ?? canonical.createdAt)}
            </div>
          </div>

          <button
            type="button"
            data-testid="version-history-btn"
            onClick={() => setHistoryOpen(true)}
            className="h-[28px] px-2.5 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[11px] font-semibold text-[var(--cf-ink-secondary)] inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <IconHistory size={13} />
            <span className="tabular-nums">
              版本历史 ({Math.max(submissions.length, slotMenu.submissionCount)})
            </span>
          </button>
        </div>

        {/* Mode switch when >= 2 submissions exist */}
        {compareTarget && (
          <div className="grid grid-cols-2 p-[2px] rounded-[7px] bg-[var(--cf-surface-muted)]">
            <button
              type="button"
              onClick={() => setViewMode("single")}
              className="h-[26px] rounded-[5px] text-[11.5px] cursor-pointer transition-colors"
              style={{
                backgroundColor:
                  viewMode === "single" ? "var(--cf-surface)" : "transparent",
                color:
                  viewMode === "single"
                    ? "var(--cf-brand)"
                    : "var(--cf-ink-muted)",
                fontWeight: viewMode === "single" ? 600 : 500,
              }}
            >
              单图缩放核对
            </button>
            <button
              type="button"
              onClick={() => setViewMode("compare")}
              className="h-[26px] rounded-[5px] text-[11.5px] cursor-pointer transition-colors"
              style={{
                backgroundColor:
                  viewMode === "compare" ? "var(--cf-surface)" : "transparent",
                color:
                  viewMode === "compare"
                    ? "var(--cf-brand)"
                    : "var(--cf-ink-muted)",
                fontWeight: viewMode === "compare" ? 600 : 500,
              }}
            >
              历史版本拉帘对比
            </button>
          </div>
        )}

        {viewMode === "compare" && compareTarget ? (
          <CurtainCompare
            leftImageUrl={canonical.croppedUrl || canonical.originalUrl}
            rightImageUrl={compareTarget.croppedUrl || compareTarget.originalUrl}
            leftLabel={`基准 · ${canonical.uploader.nickname}`}
            rightLabel={`历史 · ${compareTarget.uploader.nickname}`}
            leftScore={canonical.clarityScore}
            rightScore={compareTarget.clarityScore}
          />
        ) : (
          <div className="space-y-2">
            <div
              ref={stageRef}
              data-testid="photo-zoom-stage"
              data-swipe-ignore="true"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
              className="relative h-[230px] rounded-[8px] border border-[var(--cf-border)] bg-[#EEF1F6] overflow-hidden select-none flex items-center justify-center"
              style={{
                touchAction: scale > 1 ? "none" : "pan-y",
                cursor: scale > 1 ? "grab" : "default",
              }}
            >
              {imgError ? (
                <div className="text-center p-4 space-y-2">
                  <div className="text-[12px] text-[var(--cf-ink-muted)]">
                    原图加载失败
                  </div>
                  <button
                    type="button"
                    onClick={() => setImgError(false)}
                    className="px-3 py-1 rounded-[6px] border border-[var(--cf-border)] bg-white text-[11.5px] font-medium text-[var(--cf-brand)] cursor-pointer"
                  >
                    重试加载
                  </button>
                </div>
              ) : !(canonical.croppedUrl || canonical.originalUrl) ? (
                <div className="text-center px-6 py-8 space-y-1.5">
                  <div className="text-[12.5px] font-semibold text-[var(--cf-ink-secondary)]">
                    示例演示模式暂不含实拍原图
                  </div>
                  <div className="text-[11px] text-[var(--cf-ink-muted)]">
                    上传本周真实菜单照片后，可在此双指放大核对原图
                  </div>
                </div>
              ) : (
                <img
                  src={canonical.croppedUrl || canonical.originalUrl}
                  alt="最清晰基准原图"
                  draggable={false}
                  onError={() => setImgError(true)}
                  className="max-w-full max-h-full object-contain transition-transform duration-150"
                  style={{
                    transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${scale})`,
                  }}
                />
              )}
            </div>

            {/* Zoom preset controls */}
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
                当前缩放 {scale.toFixed(1)}x
              </span>
              <div className="flex items-center gap-1">
                {[1, 1.5, 2].map((z) => (
                  <button
                    key={z}
                    type="button"
                    data-testid={`zoom-btn-${z}x`}
                    onClick={() => applyZoom(z)}
                    className="h-[26px] px-2 rounded-[6px] border text-[11px] tabular-nums cursor-pointer"
                    style={{
                      backgroundColor:
                        Math.abs(scale - z) < 0.05
                          ? "var(--cf-brand)"
                          : "var(--cf-surface)",
                      borderColor:
                        Math.abs(scale - z) < 0.05
                          ? "var(--cf-brand)"
                          : "var(--cf-border)",
                      color:
                        Math.abs(scale - z) < 0.05
                          ? "#FFFFFF"
                          : "var(--cf-ink-secondary)",
                      fontWeight: Math.abs(scale - z) < 0.05 ? 600 : 500,
                    }}
                  >
                    {z}x
                  </button>
                ))}
                <button
                  type="button"
                  data-testid="zoom-reset-btn"
                  aria-label="重置缩放"
                  onClick={() => {
                    setScale(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="h-[26px] px-2 rounded-[6px] border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[11px] text-[var(--cf-ink-secondary)] inline-flex items-center gap-0.5 cursor-pointer"
                >
                  <IconReset size={12} />
                  <span>重置</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Card 2: 5-Axis Clarity Breakdown */}
      <ClarityCard
        clarityScore={canonical.clarityScore}
        clarityGrade={canonical.clarityGrade}
        breakdown={canonical.clarityBreakdown}
        width={canonical.width}
        height={canonical.height}
      />

      {/* Card 3: Synchronized Structured Dishes */}
      <section className="cf-card p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-bold text-[var(--cf-ink)]">
            同步对照 · {getDayShortLabel(selectedDay)}结构化菜品
          </span>
          <span className="text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
            共 {dayDishes.length} 道（点击纠错）
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {dayDishes.map((dish) => {
            const price = formatPriceYuan(dish.priceYuan);
            return (
              <button
                key={dish.id}
                type="button"
                onClick={() => onSelectDish(dish)}
                className="px-2 py-1 rounded-[6px] border text-[11.5px] inline-flex items-center gap-1 cursor-pointer"
                style={{
                  backgroundColor: dish.needsReview
                    ? "var(--cf-amber-soft)"
                    : "var(--cf-surface-subtle)",
                  borderColor: dish.needsReview
                    ? "var(--cf-amber-border)"
                    : "var(--cf-border)",
                  color: dish.needsReview ? "var(--cf-amber)" : "var(--cf-ink)",
                }}
              >
                <span>{dish.name}</span>
                {price && (
                  <span
                    className="font-semibold tabular-nums text-[10.5px]"
                    style={{ color: "var(--cf-gold)" }}
                  >
                    {price}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Version History Drawer Modal */}
      {historyOpen && (
        <div
          data-testid="version-history-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="原图版本历史与残缺回退"
          className="fixed inset-0 z-50 bg-[#0F2942]/40 flex items-end justify-center"
          onClick={() => {
            setHistoryOpen(false);
            setRollbackTarget(null);
          }}
        >
          <div
            className="w-full max-w-[430px] max-h-[80vh] rounded-t-[14px] bg-[var(--cf-surface)] border-t border-[var(--cf-border)] shadow-[var(--cf-shadow-sheet)] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--cf-border)] flex items-center justify-between">
              <div>
                <h3 className="text-[14px] font-bold text-[var(--cf-ink)]">
                  原图版本历史与回退
                </h3>
                <p className="text-[11px] text-[var(--cf-ink-muted)]">
                  如当前基准图存在裁切残缺，可一键回退至历史清晰版本
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭历史抽屉"
                onClick={() => {
                  setHistoryOpen(false);
                  setRollbackTarget(null);
                }}
                className="w-7 h-7 rounded-[6px] flex items-center justify-center text-[var(--cf-ink-muted)] hover:bg-[var(--cf-surface-muted)] cursor-pointer"
              >
                <IconClose size={15} />
              </button>
            </div>

            <div className="p-3 overflow-y-auto space-y-2">
              {loadingHistory ? (
                <div className="py-6 text-center text-[12px] text-[var(--cf-ink-muted)]">
                  正在加载版本记录…
                </div>
              ) : (
                submissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded-[9px] border p-2.5 space-y-2"
                    style={{
                      backgroundColor: sub.isCanonical
                        ? "var(--cf-brand-soft)"
                        : "var(--cf-surface)",
                      borderColor: sub.isCanonical
                        ? "var(--cf-brand-border)"
                        : "var(--cf-border)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar
                          avatarType={sub.uploader.avatarType}
                          avatarValue={sub.uploader.avatarValue}
                          nickname={sub.uploader.nickname}
                          size={28}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[12.5px] font-semibold text-[var(--cf-ink)] truncate">
                              {sub.uploader.nickname}
                            </span>
                            {sub.isCanonical && (
                              <span
                                className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-semibold text-white shrink-0"
                                style={{ backgroundColor: "var(--cf-brand)" }}
                              >
                                当前基准
                              </span>
                            )}
                            {sub.isMarkedIncomplete && (
                              <span
                                className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-semibold shrink-0"
                                style={{
                                  backgroundColor: "var(--cf-danger-soft)",
                                  color: "var(--cf-danger)",
                                }}
                              >
                                已标记残缺
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
                            清晰度 {sub.clarityScore.toFixed(1)} · {sub.width}×
                            {sub.height}px
                          </div>
                        </div>
                      </div>

                      {!sub.isCanonical && (
                        <button
                          type="button"
                          disabled={isDemo}
                          data-testid={`rollback-btn-${sub.id}`}
                          onClick={() => setRollbackTarget(sub)}
                          className="h-[28px] px-2.5 rounded-[6px] border border-[var(--cf-border)] bg-white text-[11.5px] font-semibold text-[var(--cf-brand)] inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <IconRotateCcw size={12} />
                          <span>{isDemo ? "示例不可变更" : "设为基准"}</span>
                        </button>
                      )}
                    </div>

                    {rollbackTarget?.id === sub.id && (
                      <div className="pt-2 border-t border-[var(--cf-border)] space-y-2">
                        <label className="flex items-center gap-2 text-[11.5px] text-[var(--cf-ink-secondary)] cursor-pointer">
                          <input
                            type="checkbox"
                            data-testid="rollback-incomplete-checkbox"
                            checked={markPreviousIncomplete}
                            onChange={(e) =>
                              setMarkPreviousIncomplete(e.target.checked)
                            }
                            className="accent-[var(--cf-brand)]"
                          />
                          <span>同时将旧基准图标记为「残缺图」</span>
                        </label>
                        <input
                          type="text"
                          value={rollbackReason}
                          onChange={(e) => setRollbackReason(e.target.value)}
                          placeholder="可选说明（如：新图漏拍周五列）"
                          className="w-full h-[30px] px-2 rounded-[6px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[11.5px] text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setRollbackTarget(null)}
                            className="h-[28px] px-2.5 rounded-[6px] border border-[var(--cf-border)] text-[11.5px] text-[var(--cf-ink-muted)] cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            disabled={rollingBack}
                            data-testid="rollback-confirm-btn"
                            onClick={() => void handleConfirmRollback()}
                            className="h-[28px] px-3 rounded-[6px] text-[11.5px] font-semibold text-white cursor-pointer disabled:opacity-50"
                            style={{ backgroundColor: "var(--cf-brand)" }}
                          >
                            {rollingBack ? "切换中…" : "确认回退基准"}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
