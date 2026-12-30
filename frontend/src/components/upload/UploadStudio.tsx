import { useEffect, useRef, useState } from "react";
import type React from "react";
import { apiClient, ApiClientError, trackEvent } from "../../api/client";
import type {
  AnalyzeSubmissionResponse,
  ConfirmSubmissionRequest,
  ConfirmSubmissionResponse,
  CropBox,
  DishItemDTO,
  MealSlot,
  UserDTO,
  WeekKey,
} from "../../types";
import { MEAL_SLOT_META } from "../../constants/gamification";
import { parseIsoWeekKey } from "../../utils/week";
import { IconAlertTriangle, IconCamera, IconUpload } from "../icons";
import { ClarityCard } from "./ClarityCard";
import { CurtainCompare } from "./CurtainCompare";
import { ProofreadGrid } from "./ProofreadGrid";
import { CROP_PRESETS, RegionCropper } from "./RegionCropper";
import { RewardModal } from "./RewardModal";
import { compressMenuImage } from "../../utils/imageCompress";

const MAX_SUBMISSIONS_PER_SLOT = 5;
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp)$/i;
const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

interface UploadStudioProps {
  weekKey: WeekKey;
  initialMealSlot: MealSlot;
  existingSlotDishes?: DishItemDTO[];
  slotStats?: Record<MealSlot, { count: number; clarityScore: number | null }>;
  isActive?: boolean;
  onStatusChange?: (status: {
    analyzing: boolean;
    hasDraft: boolean;
    mealSlot: MealSlot;
    elapsedSec: number;
  }) => void;
  onCompleted: (params: {
    weekKey: WeekKey;
    mealSlot: MealSlot;
    user: UserDTO;
  }) => void;
  onViewExistingCanonical: (mealSlot: MealSlot) => void;
  onToast: (message: string) => void;
}

export function UploadStudio({
  weekKey,
  initialMealSlot,
  existingSlotDishes = [],
  slotStats,
  isActive = true,
  onStatusChange,
  onCompleted,
  onViewExistingCanonical,
  onToast,
}: UploadStudioProps) {
  const [mealSlot, setMealSlot] = useState<MealSlot>(initialMealSlot);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cropBox, setCropBox] = useState<CropBox>(CROP_PRESETS.full);
  const [analyzing, setAnalyzing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [analysis, setAnalysis] = useState<AnalyzeSubmissionResponse | null>(
    null
  );
  const [reward, setReward] = useState<ConfirmSubmissionResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dateConfirmed, setDateConfirmed] = useState(true);
  const [duplicateConflict, setDuplicateConflict] = useState<{
    message: string;
    existingSubmissionId?: string;
  } | null>(null);
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  useEffect(() => {
    if (!analyzing && !analysis) {
      setMealSlot(initialMealSlot);
    }
  }, [initialMealSlot, analyzing, analysis]);

  useEffect(() => {
    if (!analyzing) {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [analyzing]);

  useEffect(() => {
    onStatusChange?.({
      analyzing,
      hasDraft: Boolean(analysis && !reward),
      mealSlot,
      elapsedSec,
    });
  }, [analyzing, analysis, reward, mealSlot, elapsedSec, onStatusChange]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const parsedWeek = parseIsoWeekKey(weekKey);
  const currentSlotStat = slotStats?.[mealSlot] ?? { count: 0, clarityScore: null };
  const isSlotConverged = currentSlotStat.count >= MAX_SUBMISSIONS_PER_SLOT;
  const hasHighClarity =
    currentSlotStat.clarityScore != null && currentSlotStat.clarityScore >= 80;
  const stepIndex = reward || analysis ? 3 : analyzing ? 2 : 1;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setErrorMsg(null);
    setDuplicateConflict(null);
    setAnalysis(null);

    const mimeOk =
      (selected.type && ALLOWED_MIMES.has(selected.type.toLowerCase())) ||
      (!selected.type && ALLOWED_EXT_RE.test(selected.name));
    if (!mimeOk) {
      setErrorMsg("不支持的图片格式，请上传 JPG / PNG / WebP 照片");
      return;
    }

    // Auto-compress oversized photos (e.g. 20MB+) to ~1MB crisp JPEG without erroring
    const processed = await compressMenuImage(selected);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(processed);
    setPreviewUrl(URL.createObjectURL(processed));
    setCropBox(CROP_PRESETS.full);
  };

  const handleAnalyze = async () => {
    if (!file) {
      setErrorMsg("请先选择一张菜单照片");
      return;
    }
    if (!dateConfirmed) {
      setErrorMsg(`请先确认所拍菜单属于周期「${parsedWeek.label}」`);
      return;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    setDuplicateConflict(null);
    try {
      const res = await apiClient.analyzeSubmission({
        file,
        mealSlot,
        weekKey,
        cropBox,
      });
      trackEvent("upload_analyze", { meal: mealSlot, weekKey });

      // Automatically confirm & merge in the background (no tedious manual proofreading)
      const confirmed = await apiClient.confirmSubmission(res.draftId, {
        sheetTitle: res.submission.parsedTitle ?? null,
        dateRangeText: res.submission.parsedDateRange ?? null,
        dishes: res.parsedDishes.map((d, idx) => ({
          id: null,
          dayOfWeek: d.dayOfWeek,
          category: d.category,
          name: d.name,
          priceYuan: d.priceYuan,
          needsReview: d.needsReview,
          reviewReason: d.reviewReason ?? null,
          tags: d.tags ?? [],
          sortOrder: idx,
        })),
        confirmedDishIds: [],
        applyDiffMode: "merge",
      });
      trackEvent("upload_confirm", { meal: mealSlot, weekKey });
      setAnalysis(null);
      setReward(confirmed);
      if (!isActiveRef.current) {
        onToast(`${MEAL_SLOT_META[mealSlot].shortLabel}菜单已自动核对提交，感谢参与！`);
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setDuplicateConflict({
          message: err.message || "该照片已上传过，无需重复上传",
          existingSubmissionId: err.existingSubmissionId,
        });
      } else {
        const msg = err instanceof Error ? err.message : "图片识别失败，请重试";
        setErrorMsg(msg);
        if (err instanceof ApiClientError && err.status === 422) {
          onToast("图片日期与当前周次不符，已拦截");
        }
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirm = async (payload: ConfirmSubmissionRequest) => {
    if (!analysis) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.confirmSubmission(analysis.draftId, payload);
      trackEvent("upload_confirm", { meal: mealSlot, weekKey });
      setReward(res);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        setDuplicateConflict({
          message: err.message || "该照片已上传过，无需重复上传",
          existingSubmissionId: err.existingSubmissionId,
        });
      } else {
        const msg = err instanceof Error ? err.message : "发布失败，请稍后重试";
        setErrorMsg(msg);
        onToast(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetToPick = () => {
    setAnalysis(null);
    setErrorMsg(null);
    setDuplicateConflict(null);
  };

  return (
    <div data-testid="upload-studio" className="px-3 py-2.5 space-y-2.5">
      {/* 2-Step Zero-Friction Progress Strip */}
      <div className="cf-card px-3 py-2 grid grid-cols-2 gap-1.5 text-center text-[11.5px]">
        {[
          { idx: 1, label: "1 选照片上传" },
          { idx: 2, label: "2 后台自动核对" },
        ].map((step) => {
          const active = stepIndex >= step.idx;
          return (
            <div
              key={step.idx}
              className="py-1 rounded-full tabular-nums"
              style={{
                backgroundColor: active
                  ? "var(--cf-brand-soft)"
                  : "transparent",
                color: active ? "var(--cf-brand)" : "var(--cf-ink-muted)",
                fontWeight: stepIndex >= step.idx ? 700 : 500,
              }}
            >
              {step.label}
            </div>
          );
        })}
      </div>

      {/* Step 1 & 2: Target Picker + File Upload + RegionCropper */}
      {!analysis && (
        <section className="cf-card p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-bold text-[var(--cf-ink)]">
                上传菜单照片
              </h2>
              <p className="text-[11px] tabular-nums text-[var(--cf-ink-muted)] mt-0.5">
                目标：{parsedWeek.label} · {MEAL_SLOT_META[mealSlot].shortLabel}
              </p>
            </div>
            <span
              className="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold shrink-0 tabular-nums"
              style={{
                backgroundColor: isSlotConverged
                  ? "var(--cf-green-soft)"
                  : "var(--cf-brand-soft)",
                color: isSlotConverged
                  ? "var(--cf-green)"
                  : "var(--cf-brand)",
              }}
            >
              已传 {Math.min(currentSlotStat.count, MAX_SUBMISSIONS_PER_SLOT)}/{MAX_SUBMISSIONS_PER_SLOT} 份
            </span>
          </div>

          {/* 2-Window Selector: 午餐菜单 & 晚餐菜单 (breakfast removed) */}
          <div className="grid grid-cols-2 p-[3px] rounded-full bg-[var(--cf-surface-muted)] gap-1">
            {[
              {
                key: "lunch" as const,
                label: "午餐菜单",
                count: slotStats?.lunch.count ?? 0,
                active: mealSlot !== "dinner",
              },
              {
                key: "dinner" as const,
                label: "晚餐菜单",
                count: slotStats?.dinner.count ?? 0,
                active: mealSlot === "dinner",
              },
            ].map((s) => (
              <button
                key={s.key}
                type="button"
                data-testid={`sheet-select-${s.key}`}
                onClick={() => setMealSlot(s.key)}
                className="h-[32px] rounded-full text-[12px] flex items-center justify-center gap-1 cursor-pointer transition-colors"
                style={{
                  backgroundColor: s.active ? "var(--cf-surface)" : "transparent",
                  color: s.active ? "var(--cf-brand)" : "var(--cf-ink-muted)",
                  fontWeight: s.active ? 700 : 500,
                  boxShadow: s.active ? "var(--cf-shadow-seg)" : "none",
                }}
              >
                <span>{s.label}</span>
                <span className="text-[10.5px] tabular-nums opacity-75">
                  ({Math.min(s.count, MAX_SUBMISSIONS_PER_SLOT)}/3)
                </span>
              </button>
            ))}
          </div>

          <p className="text-[10.5px] text-[var(--cf-ink-muted)] leading-relaxed px-0.5">
            若照片同时包含午/晚餐，系统会自动一并解析，且不占用另一餐的 3 次名额；非菜单或日期不符的照片将自动忽略，不计次数与积分。
          </p>

          {/* Pre-upload week confirmation toggle */}
          <label className="flex items-center gap-2 px-2.5 py-2 rounded-[10px] bg-[var(--cf-surface-subtle)] text-[11.5px] text-[var(--cf-ink-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dateConfirmed}
              onChange={(e) => {
                setDateConfirmed(e.target.checked);
                if (e.target.checked && errorMsg?.includes("周期")) {
                  setErrorMsg(null);
                }
              }}
              className="accent-[var(--cf-brand)]"
            />
            <span>
              确认所拍照片为 <strong className="text-[var(--cf-ink)] tabular-nums">{parsedWeek.label}</strong> 的当周菜单（防误传上周）
            </span>
          </label>

          {/* Converged State: 5 uploads completed */}
          {isSlotConverged ? (
            <div
              data-testid="slot-converged-card"
              className="rounded-[12px] p-4 border text-center space-y-2.5"
              style={{
                backgroundColor: "var(--cf-green-soft)",
                borderColor: "var(--cf-green-border, rgba(22,163,74,0.22))",
              }}
            >
              <div
                className="text-[13.5px] font-bold"
                style={{ color: "var(--cf-green)" }}
              >
                本期{MEAL_SLOT_META[mealSlot].shortLabel}已校对完成
              </div>
              <p className="text-[11.5px] leading-relaxed text-[var(--cf-ink-secondary)]">
                已有 {MAX_SUBMISSIONS_PER_SLOT} 位同事共同确认，菜单内容已足够清晰可靠，无需重复上传。如需查看或切换其他未上传餐次，请点击上方切换。
              </p>
              <button
                type="button"
                onClick={() => onViewExistingCanonical(mealSlot)}
                className="h-[34px] px-4 rounded-full text-[12px] font-semibold text-white cursor-pointer"
                style={{ backgroundColor: "var(--cf-green)" }}
              >
                查看本期餐单
              </button>
            </div>
          ) : (
            <>
              {/* Gentle quality guidance when canonical photo already exists */}
              {currentSlotStat.count > 0 && (
                <div
                  className="rounded-[10px] px-3 py-2 text-[11.5px] leading-relaxed"
                  style={{
                    backgroundColor: hasHighClarity
                      ? "var(--cf-green-soft)"
                      : "var(--cf-surface-subtle)",
                    color: hasHighClarity
                      ? "var(--cf-green)"
                      : "var(--cf-ink-secondary)",
                  }}
                >
                  {hasHighClarity
                    ? `当前版本清晰度较高（${currentSlotStat.clarityScore?.toFixed(0)} 分），仅在有反光、漏拍或菜品变动时补充即可。`
                    : `已有 ${currentSlotStat.count} 份上传，继续补充更清晰的照片可自动提升识别准确度（最多 ${MAX_SUBMISSIONS_PER_SLOT} 份）。`}
                </div>
              )}

              {/* File Input Dropzone */}
              <label className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-[12px] border border-dashed border-[var(--cf-border-strong)] bg-[var(--cf-surface-subtle)] cursor-pointer hover:border-[var(--cf-brand)] transition-colors">
                <div
                  className="w-9 h-9 rounded-[10px] border border-[var(--cf-border)] bg-white flex items-center justify-center"
                  style={{ color: "var(--cf-brand)" }}
                >
                  {file ? <IconUpload size={18} /> : <IconCamera size={18} />}
                </div>
                <span className="text-[12.5px] font-semibold text-[var(--cf-ink)] text-center">
                  {file ? `更换照片：${file.name}` : "拍照或从相册选择菜单"}
                </span>
                <span className="text-[11px] text-[var(--cf-ink-muted)] text-center">
                  选好后直接识别，如果一张含多餐可手动框选区域
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  data-testid="upload-file-input"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>

              {/* Visual RegionCropper once image selected */}
              {previewUrl && (
                <RegionCropper
                  imageUrl={previewUrl}
                  cropBox={cropBox}
                  onChange={setCropBox}
                />
              )}

              {/* 409 Duplicate or Converged Notice */}
              {duplicateConflict && (
                <div
                  data-testid="exact-duplicate-alert"
                  className="rounded-[10px] p-3 border space-y-2"
                  style={{
                    backgroundColor: "var(--cf-amber-soft)",
                    borderColor: "var(--cf-amber-border)",
                    color: "var(--cf-amber)",
                  }}
                >
                  <div className="flex items-start gap-1.5 text-[12px] font-semibold">
                    <IconAlertTriangle size={15} className="shrink-0 mt-0.5" />
                    <span>{duplicateConflict.message}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onViewExistingCanonical(mealSlot)}
                    className="h-[30px] px-3 rounded-full bg-white border border-[var(--cf-amber-border)] text-[11.5px] font-semibold cursor-pointer"
                    style={{ color: "var(--cf-amber)" }}
                  >
                    查看已有餐单
                  </button>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-[8px] px-2.5 py-2 border border-[var(--cf-danger-border)] bg-[var(--cf-danger-soft)] text-[12px] text-[var(--cf-danger)]">
                  {errorMsg}
                </div>
              )}

              {analyzing ? (
                <div
                  data-testid="upload-analyzing-progress"
                  className="rounded-[12px] border border-[var(--cf-brand-border)] bg-[var(--cf-brand-soft)] p-3.5 text-center space-y-2"
                >
                  <div className="h-1.5 w-full rounded-full bg-white/90 overflow-hidden">
                    <div
                      className="h-full w-2/3 rounded-full animate-pulse"
                      style={{ backgroundColor: "var(--cf-brand)" }}
                    />
                  </div>
                  <div className="text-[12.5px] font-semibold text-[var(--cf-brand)]">
                    正在后台处理中，可放心离开或切换页面
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!file}
                  data-testid="analyze-submit-btn"
                  onClick={() => void handleAnalyze()}
                  className="w-full h-[40px] rounded-full text-[13px] font-semibold text-white cursor-pointer transition-opacity disabled:opacity-45"
                  style={{ backgroundColor: "var(--cf-brand)" }}
                >
                  上传并自动核对
                </button>
              )}
            </>
          )}
        </section>
      )}

      {/* Step 3: ClarityCard + Optional CurtainCompare + ProofreadGrid */}
      {analysis && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[12px] font-semibold text-[var(--cf-ink-secondary)]">
              {MEAL_SLOT_META[analysis.mealSlot].fullLabel} · 识别草稿核对
            </span>
            <button
              type="button"
              onClick={handleResetToPick}
              className="text-[11.5px] font-semibold text-[var(--cf-brand)] underline cursor-pointer"
            >
              重新选图框选
            </button>
          </div>

          <ClarityCard
            clarityScore={analysis.submission.clarityScore}
            clarityGrade={analysis.submission.clarityGrade}
            breakdown={analysis.submission.clarityBreakdown}
            width={analysis.submission.width}
            height={analysis.submission.height}
            willUpgradeCanonical={analysis.willUpgradeCanonical}
            previousClarityScore={analysis.currentCanonical?.clarityScore ?? null}
            duplicateWarning={analysis.duplicateWarning}
            lowResTip={analysis.lowResTip}
            compact
          />

          {analysis.currentCanonical && (
            <div className="cf-card p-3">
              <CurtainCompare
                leftImageUrl={analysis.submission.croppedUrl}
                rightImageUrl={analysis.currentCanonical.croppedUrl}
                leftLabel="本次上传"
                rightLabel="当前基准"
                leftScore={analysis.submission.clarityScore}
                rightScore={analysis.currentCanonical.clarityScore}
              />
            </div>
          )}

          {errorMsg && (
            <div className="rounded-[7px] px-2.5 py-2 border border-[var(--cf-danger-border)] bg-[var(--cf-danger-soft)] text-[12px] text-[var(--cf-danger)]">
              {errorMsg}
            </div>
          )}

          <ProofreadGrid
            analysis={analysis}
            existingCanonicalDishes={existingSlotDishes}
            submitting={submitting}
            onConfirm={handleConfirm}
          />
        </div>
      )}

      {/* Step 4: RewardModal */}
      {reward && (
        <RewardModal
          reward={reward}
          onClose={() => {
            const completedUser = reward.user;
            const targetMeal = reward.submission.mealSlot;
            const targetWeek = reward.submission.weekKey;
            setReward(null);
            setAnalysis(null);
            setFile(null);
            if (previewUrl) URL.revokeObjectURL(previewUrl);
            setPreviewUrl(null);
            onCompleted({
              weekKey: targetWeek,
              mealSlot: targetMeal,
              user: completedUser,
            });
          }}
        />
      )}
    </div>
  );
}
