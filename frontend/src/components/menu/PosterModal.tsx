import { useEffect, useState } from "react";
import { apiClient, trackEvent } from "../../api/client";
import type {
  DayOfWeek,
  DishItemDTO,
  MealSlotMenuDTO,
  ThemeAccent,
  WeekKey,
} from "../../types";
import { renderPosterToDataUrl } from "../../utils/posterCanvas";
import { IconClose, IconDownload } from "../icons";

interface PosterModalProps {
  open: boolean;
  weekKey: WeekKey;
  weekLabel: string;
  dayOfWeek: DayOfWeek;
  dateStr: string;
  slotMenu: MealSlotMenuDTO;
  isDemo: boolean;
  accent: ThemeAccent;
  mode?: "daily" | "weekly";
  onClose: () => void;
}

export function PosterModal({
  open,
  weekKey,
  weekLabel,
  dayOfWeek,
  dateStr,
  slotMenu,
  isDemo,
  accent,
  mode = "daily",
  onClose,
}: PosterModalProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const dayDishes: DishItemDTO[] =
      mode === "weekly"
        ? slotMenu.dishes
        : slotMenu.dishes.filter((d) => d.dayOfWeek === dayOfWeek);
    const confirmTotal = dayDishes.reduce((acc, d) => acc + d.confirmCount, 0);
    const qrLabel = mode === "weekly" ? "每周菜单" : "今日菜单";
    const shareUrl =
      typeof window !== "undefined"
        ? mode === "weekly"
          ? `${window.location.origin}/?week=${encodeURIComponent(weekKey)}&view=overview`
          : `${window.location.origin}/?week=${encodeURIComponent(weekKey)}&day=${dayOfWeek}&meal=${slotMenu.mealSlot}`
        : undefined;

    const renderWithContributors = (names: string[], count: number) => {
      if (cancelled) return;
      const generated = renderPosterToDataUrl({
        sheetTitle: mode === "weekly" ? `${weekLabel} 每周菜单汇总` : slotMenu.sheetTitle,
        weekKey,
        weekLabel,
        dayOfWeek,
        dateStr,
        mealSlot: slotMenu.mealSlot,
        dishes: dayDishes,
        clarityScore: slotMenu.canonicalSubmission?.clarityScore ?? null,
        clarityGrade: slotMenu.canonicalSubmission?.clarityGrade ?? null,
        uploaderNickname: slotMenu.canonicalSubmission?.uploader.nickname ?? null,
        contributorNames: names,
        contributorCount: count,
        confirmTotal,
        isDemo,
        accent,
        shareUrl,
        qrLabel,
      });
      if (generated) {
        setDataUrl(generated);
        setError(false);
      } else {
        setDataUrl(null);
        setError(true);
      }
    };

    const canonicalName = slotMenu.canonicalSubmission?.uploader.nickname;
    renderWithContributors(
      canonicalName ? [canonicalName] : [],
      slotMenu.submissionCount || (canonicalName ? 1 : 0)
    );

    if (!isDemo && slotMenu.submissionCount > 1) {
      apiClient
        .getSlotSubmissions(weekKey, slotMenu.mealSlot)
        .then((res) => {
          const uniq: string[] = [];
          for (const sub of res.submissions ?? []) {
            const nick = sub.uploader?.nickname?.trim();
            if (nick && !uniq.includes(nick)) uniq.push(nick);
          }
          if (uniq.length > 0) {
            renderWithContributors(uniq, uniq.length);
          }
        })
        .catch(() => {
          // Keep initial render with canonical uploader
        });
    }

    return () => {
      cancelled = true;
    };
  }, [open, weekKey, weekLabel, dayOfWeek, dateStr, slotMenu, isDemo, accent, mode]);

  if (!open) return null;

  const downloadFilename =
    mode === "weekly"
      ? `canteen-${weekKey}-weekly.png`
      : `canteen-${weekKey}-${slotMenu.mealSlot}-day${dayOfWeek}.png`;

  return (
    <div
      data-testid="poster-modal"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "weekly" ? "分享每周菜单" : "分享今日菜单"}
      onClick={onClose}
      className="cf-glass-scrim fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="cf-pop-in cf-glass-sheet w-full max-w-[368px] max-h-[88vh] rounded-[28px] border border-white/85 flex flex-col overflow-hidden"
      >
        <div className="px-5 pt-4 pb-3 flex items-center justify-between">
          <div>
            <h3 className="text-[15px] font-bold text-[var(--cf-ink)] tracking-tight">
              {mode === "weekly" ? "分享每周菜单" : "分享今日菜单"}
            </h3>
            <p className="text-[11px] text-[var(--cf-ink-muted)] mt-0.5">
              长按图片保存或转发，扫码直达本期菜单
            </p>
          </div>
          <button
            type="button"
            data-testid="poster-close-btn"
            aria-label="关闭日签"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-black/[0.05] text-[var(--cf-ink-muted)] hover:bg-black/[0.09] cursor-pointer"
          >
            <IconClose size={15} />
          </button>
        </div>

        <div className="px-4 pb-2 overflow-y-auto flex-1">
          {error || !dataUrl ? (
            <div className="py-10 text-center text-[12px] text-[var(--cf-ink-muted)]">
              当前环境暂不支持海报渲染
            </div>
          ) : (
            <img
              src={dataUrl}
              alt="今日餐单分享海报"
              data-testid="poster-image"
              draggable={false}
              style={{
                WebkitTouchCallout: "default",
                userSelect: "auto",
                WebkitUserSelect: "auto",
                pointerEvents: "auto",
              }}
              className="w-full h-auto rounded-[20px] shadow-[0_12px_36px_-10px_rgba(15,41,66,0.18)] block"
            />
          )}
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--cf-ink-muted)]">
            微信内可长按海报直接转发或识别
          </span>
          {dataUrl && (
            <a
              href={dataUrl}
              download={downloadFilename}
              data-testid="poster-download-btn"
              onClick={() => trackEvent("poster_download", { weekKey, dayOfWeek, meal: slotMenu.mealSlot })}
              className="h-[36px] px-4 rounded-full text-[12px] font-semibold text-white inline-flex items-center gap-1.5 shadow-[0_6px_16px_-4px_rgba(29,78,216,0.38)] shrink-0"
              style={{ backgroundColor: "var(--cf-brand)" }}
            >
              <IconDownload size={14} />
              <span>保存海报</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
