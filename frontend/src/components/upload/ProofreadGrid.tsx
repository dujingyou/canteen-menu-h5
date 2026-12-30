import { useMemo, useState } from "react";
import type {
  AnalyzeSubmissionResponse,
  ConfirmDishInput,
  ConfirmSubmissionRequest,
  DayOfWeek,
  DishItemDTO,
  ReviewReason,
} from "../../types";
import { DEFAULT_CATEGORIES } from "../../constants/gamification";
import { getReviewReasonLabel } from "../../utils/format";
import { getDayShortLabel } from "../../utils/week";
import {
  IconAlertTriangle,
  IconCheck,
  IconPlus,
  IconRotateCcw,
  IconTrash,
} from "../icons";

interface EditableDishRow {
  rowKey: string;
  id: string | null;
  dayOfWeek: DayOfWeek;
  category: string;
  name: string;
  priceText: string;
  tags: string[];
  needsReview: boolean;
  originallyNeedsReview: boolean;
  reviewReason: ReviewReason | null;
  deleted: boolean;
  originalName: string;
  originalPriceText: string;
  originalCategory: string;
}

type DiffBadgeType = "glare_filled" | "added" | "modified" | "removed" | "confirmed";

interface ProofreadGridProps {
  analysis: AnalyzeSubmissionResponse;
  existingCanonicalDishes?: DishItemDTO[];
  submitting: boolean;
  onConfirm: (payload: ConfirmSubmissionRequest) => Promise<void>;
}

const DAYS: DayOfWeek[] = [1, 2, 3, 4, 5];

function normalizeName(name: string): string {
  return name.replace(/\s+/g, "").trim();
}

function buildInitialRows(analysis: AnalyzeSubmissionResponse): EditableDishRow[] {
  const rows: EditableDishRow[] = analysis.parsedDishes.map((d, idx) => ({
    rowKey: d.tempId || `parsed-${idx}`,
    id: null,
    dayOfWeek: d.dayOfWeek,
    category: d.category || "热菜",
    name: d.name,
    priceText: d.priceYuan != null ? String(d.priceYuan) : "",
    tags: d.tags ?? [],
    needsReview: d.needsReview,
    originallyNeedsReview: d.needsReview,
    reviewReason: d.reviewReason,
    deleted: false,
    originalName: d.name,
    originalPriceText: d.priceYuan != null ? String(d.priceYuan) : "",
    originalCategory: d.category || "热菜",
  }));

  // Ensure any glareCells without a matching parsed dish are also surfaced
  for (let i = 0; i < analysis.glareCells.length; i += 1) {
    const gc = analysis.glareCells[i];
    const alreadyExists = rows.some(
      (r) =>
        r.dayOfWeek === gc.dayOfWeek &&
        r.category === gc.category &&
        r.needsReview
    );
    if (!alreadyExists) {
      rows.unshift({
        rowKey: `glare-${i}-${gc.dayOfWeek}-${gc.category}`,
        id: null,
        dayOfWeek: gc.dayOfWeek,
        category: gc.category || "热菜",
        name: "",
        priceText: "",
        tags: [],
        needsReview: true,
        originallyNeedsReview: true,
        reviewReason: gc.reason,
        deleted: false,
        originalName: "",
        originalPriceText: "",
        originalCategory: gc.category || "热菜",
      });
    }
  }

  return rows;
}

export function ProofreadGrid({
  analysis,
  existingCanonicalDishes = [],
  submitting,
  onConfirm,
}: ProofreadGridProps) {
  const [sheetTitle, setSheetTitle] = useState(
    analysis.submission.parsedTitle ?? ""
  );
  const [dateRangeText, setDateRangeText] = useState(
    analysis.submission.parsedDateRange ?? ""
  );
  const [note, setNote] = useState("");
  const [dayFilter, setDayFilter] = useState<"all" | DayOfWeek>("all");
  const [rows, setRows] = useState<EditableDishRow[]>(() =>
    buildInitialRows(analysis)
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const canonicalLookup = useMemo(() => {
    const map = new Map<string, DishItemDTO>();
    for (const d of existingCanonicalDishes) {
      const key = `${d.dayOfWeek}::${d.category}::${normalizeName(d.name)}`;
      map.set(key, d);
    }
    return map;
  }, [existingCanonicalDishes]);

  const getDiffStatus = (row: EditableDishRow): DiffBadgeType => {
    if (row.deleted) return "removed";
    if (row.originallyNeedsReview && !row.needsReview && row.name.trim().length > 0) {
      return "glare_filled";
    }
    const key = `${row.dayOfWeek}::${row.category}::${normalizeName(row.name)}`;
    const matched = canonicalLookup.get(key);
    if (matched) {
      const priceNum =
        row.priceText.trim() === "" ? null : Number(row.priceText.trim());
      if (priceNum !== matched.priceYuan) return "modified";
      return "confirmed";
    }
    if (
      normalizeName(row.name) !== normalizeName(row.originalName) ||
      row.priceText !== row.originalPriceText ||
      row.category !== row.originalCategory
    ) {
      return "modified";
    }
    return existingCanonicalDishes.length > 0 ? "added" : "confirmed";
  };

  const renderDiffPill = (status: DiffBadgeType) => {
    switch (status) {
      case "glare_filled":
        return (
          <span
            className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-semibold shrink-0"
            style={{
              backgroundColor: "var(--cf-amber-soft)",
              color: "var(--cf-amber)",
            }}
          >
            补盲
          </span>
        );
      case "added":
        return (
          <span
            className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-semibold shrink-0"
            style={{
              backgroundColor: "var(--cf-brand-soft)",
              color: "var(--cf-brand)",
            }}
          >
            新增
          </span>
        );
      case "modified":
        return (
          <span
            className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-semibold shrink-0"
            style={{
              backgroundColor: "var(--cf-gold-soft)",
              color: "var(--cf-gold)",
            }}
          >
            修正
          </span>
        );
      case "removed":
        return (
          <span
            className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-semibold shrink-0"
            style={{
              backgroundColor: "var(--cf-danger-soft)",
              color: "var(--cf-danger)",
            }}
          >
            删除
          </span>
        );
      case "confirmed":
      default:
        return (
          <span
            className="px-1.5 py-0.5 rounded-[4px] text-[10px] font-semibold shrink-0"
            style={{
              backgroundColor: "var(--cf-green-soft)",
              color: "var(--cf-green)",
            }}
          >
            已核对
          </span>
        );
    }
  };

  const updateRow = (
    rowKey: string,
    patch: Partial<EditableDishRow>
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.rowKey === rowKey ? { ...r, ...patch } : r))
    );
    if (validationError) setValidationError(null);
  };

  const addNewDish = () => {
    const targetDay: DayOfWeek = dayFilter === "all" ? 1 : dayFilter;
    const newRow: EditableDishRow = {
      rowKey: `added-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      id: null,
      dayOfWeek: targetDay,
      category: "热菜",
      name: "",
      priceText: analysis.mealSlot === "dinner" ? "8" : "",
      tags: [],
      needsReview: false,
      originallyNeedsReview: false,
      reviewReason: null,
      deleted: false,
      originalName: "",
      originalPriceText: "",
      originalCategory: "热菜",
    };
    setRows((prev) => [...prev, newRow]);
  };

  const glareRows = useMemo(
    () => rows.filter((r) => !r.deleted && r.needsReview),
    [rows]
  );

  const regularRows = useMemo(() => {
    return rows.filter((r) => {
      if (r.needsReview && !r.deleted) return false;
      if (dayFilter !== "all" && r.dayOfWeek !== dayFilter) return false;
      return true;
    });
  }, [rows, dayFilter]);

  const dayCounts = useMemo(() => {
    const counts: Record<DayOfWeek, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    for (const r of rows) {
      if (!r.deleted) counts[r.dayOfWeek] += 1;
    }
    return counts;
  }, [rows]);

  const handleSubmit = async () => {
    const activeRows = rows.filter((r) => !r.deleted);
    if (activeRows.length === 0) {
      setValidationError("请至少保留 1 道菜品再发布");
      return;
    }

    const confirmDishes: ConfirmDishInput[] = [];
    const confirmedDishIds: string[] = [];

    for (const row of activeRows) {
      const trimmedName = row.name.trim();
      if (trimmedName.length === 0 || trimmedName.length > 60) {
        setValidationError(
          `请检查 ${getDayShortLabel(row.dayOfWeek)}【${row.category}】的菜品名称（1–60 字）`
        );
        return;
      }

      let priceYuan: number | null = null;
      if (row.priceText.trim() !== "") {
        const parsed = Number(row.priceText.trim());
        if (Number.isNaN(parsed) || parsed < 0 || parsed > 999) {
          setValidationError(`菜品「${trimmedName}」价格格式有误`);
          return;
        }
        priceYuan = Math.round(parsed * 10) / 10;
      }

      const matched = canonicalLookup.get(
        `${row.dayOfWeek}::${row.category}::${normalizeName(trimmedName)}`
      );
      if (matched) {
        confirmedDishIds.push(matched.id);
      }

      confirmDishes.push({
        id: row.id ?? matched?.id ?? null,
        dayOfWeek: row.dayOfWeek,
        category: row.category.trim() || "热菜",
        name: trimmedName,
        priceYuan,
        tags: row.tags,
        needsReview: row.needsReview,
        reviewReason: row.needsReview ? row.reviewReason : null,
      });
    }

    setValidationError(null);
    await onConfirm({
      sheetTitle: sheetTitle.trim() || null,
      dateRangeText: dateRangeText.trim() || null,
      dishes: confirmDishes,
      confirmedDishIds: Array.from(new Set(confirmedDishIds)),
      applyDiffMode: "merge",
      note: note.trim() || null,
    });
  };

  const categories = useMemo(() => {
    const set = new Set<string>(DEFAULT_CATEGORIES);
    for (const r of rows) {
      if (r.category) set.add(r.category);
    }
    return Array.from(set);
  }, [rows]);

  return (
    <div data-testid="proofread-grid" className="space-y-2.5">
      {/* Sheet Metadata Inputs */}
      <div className="cf-card p-3 space-y-2">
        <div className="text-[12px] font-bold text-[var(--cf-ink)]">
          餐单标题与日期校对
        </div>
        <div className="grid grid-cols-1 gap-2">
          <input
            type="text"
            value={sheetTitle}
            onChange={(e) => setSheetTitle(e.target.value)}
            placeholder="餐单标题（如：2026年新华保险大厦自助餐单）"
            className="w-full h-[34px] px-2.5 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12.5px] font-medium text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
          />
          <input
            type="text"
            value={dateRangeText}
            onChange={(e) => setDateRangeText(e.target.value)}
            placeholder="日期范围（如：12月21日--12月25日）"
            className="w-full h-[32px] px-2.5 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12px] text-[var(--cf-ink-secondary)] outline-none focus:border-[var(--cf-brand)]"
          />
        </div>
      </div>

      {/* Priority Glare / Low-Confidence Queue Pinned at Top */}
      {glareRows.length > 0 && (
        <section
          data-testid="proofread-glare-section"
          className="rounded-[10px] border p-3 space-y-2"
          style={{
            backgroundColor: "var(--cf-amber-soft)",
            borderColor: "var(--cf-amber-border)",
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-1.5 text-[12px] font-bold"
              style={{ color: "var(--cf-amber)" }}
            >
              <IconAlertTriangle size={14} />
              <span>
                反光/待核对置顶（{glareRows.length} 项 · 补盲 +8 分/格）
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {glareRows.map((row) => (
              <div
                key={row.rowKey}
                data-testid="proofread-row"
                data-glare="true"
                className="rounded-[8px] bg-white border border-[var(--cf-amber-border)] p-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-[var(--cf-ink-secondary)]">
                    {getDayShortLabel(row.dayOfWeek)} · {row.category}
                  </span>
                  <span
                    className="px-1.5 py-0.5 rounded-[4px] font-semibold text-[10px]"
                    style={{
                      backgroundColor: "var(--cf-amber-soft)",
                      color: "var(--cf-amber)",
                    }}
                  >
                    {getReviewReasonLabel(row.reviewReason)}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={row.name}
                    aria-label="补盲菜品名称"
                    onChange={(e) =>
                      updateRow(row.rowKey, { name: e.target.value })
                    }
                    placeholder="输入清晰菜品名"
                    className="flex-1 min-w-0 h-[32px] px-2 rounded-[6px] border border-[var(--cf-border)] text-[12.5px] font-medium text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
                  />
                  <div className="relative w-[68px] shrink-0">
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-[var(--cf-gold)] font-semibold">
                      ¥
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={row.priceText}
                      aria-label="补盲菜品价格"
                      onChange={(e) =>
                        updateRow(row.rowKey, { priceText: e.target.value })
                      }
                      placeholder="可选"
                      className="w-full h-[32px] pl-5 pr-1.5 rounded-[6px] border border-[var(--cf-border)] text-[12px] tabular-nums text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateRow(row.rowKey, {
                        needsReview: false,
                        reviewReason: null,
                      })
                    }
                    className="h-[32px] px-2.5 rounded-[6px] text-[11px] font-semibold text-white shrink-0 inline-flex items-center gap-1 cursor-pointer"
                    style={{ backgroundColor: "var(--cf-amber)" }}
                  >
                    <IconCheck size={12} />
                    <span>已核清</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Day Filter Tabs + Editable Rows */}
      <section className="cf-card p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[12px] font-bold text-[var(--cf-ink)]">
            10 秒极速校对清单
          </span>
          <button
            type="button"
            data-testid="proofread-add-dish-btn"
            onClick={addNewDish}
            className="h-[26px] px-2 rounded-[6px] border border-[var(--cf-brand-border)] bg-[var(--cf-brand-soft)] text-[var(--cf-brand)] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <IconPlus size={12} />
            <span>添加菜品</span>
          </button>
        </div>

        {/* Day filter strip */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            onClick={() => setDayFilter("all")}
            className="h-[26px] px-2.5 rounded-[6px] text-[11px] tabular-nums shrink-0 cursor-pointer transition-colors"
            style={{
              backgroundColor:
                dayFilter === "all"
                  ? "var(--cf-brand)"
                  : "var(--cf-surface-muted)",
              color:
                dayFilter === "all" ? "#FFFFFF" : "var(--cf-ink-secondary)",
              fontWeight: dayFilter === "all" ? 600 : 500,
            }}
          >
            全部 ({rows.filter((r) => !r.deleted).length})
          </button>
          {DAYS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDayFilter(d)}
              className="h-[26px] px-2 rounded-[6px] text-[11px] tabular-nums shrink-0 cursor-pointer transition-colors"
              style={{
                backgroundColor:
                  dayFilter === d
                    ? "var(--cf-brand)"
                    : "var(--cf-surface-muted)",
                color:
                  dayFilter === d ? "#FFFFFF" : "var(--cf-ink-secondary)",
                fontWeight: dayFilter === d ? 600 : 500,
              }}
            >
              {getDayShortLabel(d)} {dayCounts[d]}
            </button>
          ))}
        </div>

        {/* Rows */}
        <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
          {regularRows.length === 0 ? (
            <div className="py-6 text-center text-[12px] text-[var(--cf-ink-muted)]">
              当前筛选下暂无菜品，可点击右上角「添加菜品」
            </div>
          ) : (
            regularRows.map((row) => {
              const status = getDiffStatus(row);
              return (
                <div
                  key={row.rowKey}
                  data-testid="proofread-row"
                  className={`rounded-[7px] border p-2 space-y-1.5 ${
                    row.deleted
                      ? "bg-[var(--cf-danger-soft)]/50 border-[var(--cf-danger-border)] opacity-75"
                      : "bg-[var(--cf-surface-subtle)] border-[var(--cf-border)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="星期"
                        value={row.dayOfWeek}
                        disabled={row.deleted}
                        onChange={(e) =>
                          updateRow(row.rowKey, {
                            dayOfWeek: Number(e.target.value) as DayOfWeek,
                          })
                        }
                        className="h-[24px] px-1 rounded-[5px] border border-[var(--cf-border)] bg-white text-[11px] text-[var(--cf-ink-secondary)]"
                      >
                        {DAYS.map((d) => (
                          <option key={d} value={d}>
                            {getDayShortLabel(d)}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label="品类"
                        value={row.category}
                        disabled={row.deleted}
                        onChange={(e) =>
                          updateRow(row.rowKey, { category: e.target.value })
                        }
                        className="h-[24px] px-1 rounded-[5px] border border-[var(--cf-border)] bg-white text-[11px] text-[var(--cf-ink-secondary)]"
                      >
                        {categories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>

                      {renderDiffPill(status)}
                    </div>

                    {row.deleted ? (
                      <button
                        type="button"
                        onClick={() => updateRow(row.rowKey, { deleted: false })}
                        className="text-[11px] font-semibold text-[var(--cf-brand)] inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <IconRotateCcw size={12} />
                        <span>撤销</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        aria-label="删除菜品"
                        onClick={() => updateRow(row.rowKey, { deleted: true })}
                        className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[var(--cf-ink-muted)] hover:text-[var(--cf-danger)] cursor-pointer"
                      >
                        <IconTrash size={13} />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={row.name}
                      disabled={row.deleted}
                      aria-label="菜品名称"
                      onChange={(e) =>
                        updateRow(row.rowKey, { name: e.target.value })
                      }
                      placeholder="菜品名称"
                      className={`flex-1 min-w-0 h-[30px] px-2 rounded-[6px] border border-[var(--cf-border)] bg-white text-[12.5px] font-medium text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)] ${
                        row.deleted ? "line-through" : ""
                      }`}
                    />
                    <div className="relative w-[68px] shrink-0">
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-[var(--cf-gold)] font-semibold">
                        ¥
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={row.priceText}
                        disabled={row.deleted}
                        aria-label="菜品价格"
                        onChange={(e) =>
                          updateRow(row.rowKey, { priceText: e.target.value })
                        }
                        placeholder="无价"
                        className="w-full h-[30px] pl-5 pr-1.5 rounded-[6px] border border-[var(--cf-border)] bg-white text-[12px] tabular-nums text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="可选备注（如：修正周四晚餐反光格子）"
          className="w-full h-[32px] px-2.5 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12px] text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
        />

        {validationError && (
          <p className="text-[11.5px] text-[var(--cf-danger)] bg-[var(--cf-danger-soft)] border border-[var(--cf-danger-border)] rounded-[6px] px-2.5 py-1.5">
            {validationError}
          </p>
        )}

        <button
          type="button"
          disabled={submitting}
          data-testid="proofread-confirm-btn"
          onClick={() => void handleSubmit()}
          className="w-full h-[40px] rounded-[8px] text-[13px] font-semibold text-white cursor-pointer transition-opacity disabled:opacity-50"
          style={{ backgroundColor: "var(--cf-brand)" }}
        >
          {submitting
            ? "正在原子写入并结算积分…"
            : `确认发布并计入贡献（共 ${rows.filter((r) => !r.deleted).length} 道）`}
        </button>
      </section>
    </div>
  );
}
