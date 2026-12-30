import type {
  ClarityGrade,
  DayOfWeek,
  DiffEntry,
  DishItemDTO,
  MealSlot,
  ReviewReason,
} from "../types";
import { MEAL_SLOT_META } from "../constants/gamification";
import { getDayShortLabel } from "./week";

export function formatPriceYuan(priceYuan: number | null | undefined): string | null {
  if (priceYuan == null || Number.isNaN(priceYuan)) {
    return null;
  }
  const rounded = Math.round(priceYuan * 10) / 10;
  return Number.isInteger(rounded) ? `¥${rounded}` : `¥${rounded.toFixed(1)}`;
}

export function getClarityGradeMeta(grade: ClarityGrade): {
  label: string;
  tone: "green" | "brand" | "gold" | "amber";
} {
  switch (grade) {
    case "ultra":
      return { label: "极清", tone: "green" };
    case "hd":
      return { label: "高清", tone: "brand" };
    case "fair":
      return { label: "可用", tone: "gold" };
    case "blurry":
    default:
      return { label: "偏模糊", tone: "amber" };
  }
}

export function getReviewReasonLabel(reason: ReviewReason | null | undefined): string {
  switch (reason) {
    case "glare":
      return "反光遮挡";
    case "low_confidence":
      return "低置信度";
    case "empty_cell":
      return "空缺待补";
    default:
      return "待核对";
  }
}

export function formatRelativeTime(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const time = Date.parse(isoString);
  if (Number.isNaN(time)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (diffSec < 60) return "刚刚";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}小时前`;
  const d = new Date(time);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${m}/${day} ${hh}:${mm}`;
}

export function formatDiffEntry(entry: DiffEntry): string {
  if (typeof entry === "string") return entry;
  const dayText = entry.dayOfWeek ? `${getDayShortLabel(entry.dayOfWeek)} ` : "";
  const catText = entry.category ? `[${entry.category}] ` : "";
  const oldN = entry.oldName ?? entry.beforeName;
  const newN = entry.newName ?? entry.afterName;
  if (oldN && newN && oldN !== newN) {
    return `${dayText}${catText}${oldN} -> ${newN}`;
  }
  const name = newN ?? entry.name ?? oldN ?? "未命名菜品";
  const price = formatPriceYuan(
    entry.newPriceYuan ?? entry.afterPriceYuan ?? entry.priceYuan
  );
  return `${dayText}${catText}${name}${price ? ` ${price}` : ""}`;
}

export function groupDishesByCategory(
  dishes: DishItemDTO[]
): Array<{ category: string; items: DishItemDTO[] }> {
  const order: string[] = [];
  const map = new Map<string, DishItemDTO[]>();
  const sorted = [...dishes].sort((a, b) => a.sortOrder - b.sortOrder);
  for (const dish of sorted) {
    const cat = dish.category?.trim() || "其他";
    if (!map.has(cat)) {
      order.push(cat);
      map.set(cat, []);
    }
    map.get(cat)!.push(dish);
  }
  return order.map((category) => ({
    category,
    items: map.get(category) ?? [],
  }));
}

export function buildPlainTextMenu(params: {
  sheetTitle?: string | null;
  weekLabel: string;
  dayOfWeek: DayOfWeek;
  dateStr?: string;
  mealSlot: MealSlot;
  dishes: DishItemDTO[];
  isDemo?: boolean;
}): string {
  const meal = MEAL_SLOT_META[params.mealSlot];
  const dayLabel = getDayShortLabel(params.dayOfWeek);
  const datePart = params.dateStr ? ` ${params.dateStr}` : "";
  const headerPrefix = params.isDemo ? "【示例演示】" : "";
  const title = params.sheetTitle || "公司食堂餐单";
  const lines: string[] = [
    `${headerPrefix}${title}`,
    `${dayLabel}${datePart} · ${meal.fullLabel} (${params.weekLabel})`,
    "------------------------",
  ];
  const groups = groupDishesByCategory(params.dishes);
  for (const group of groups) {
    const names = group.items
      .map((item) => {
        const price = formatPriceYuan(item.priceYuan);
        const glare = item.needsReview ? "(待补盲)" : "";
        return `${item.name}${price ? ` ${price}` : ""}${glare}`;
      })
      .join(" / ");
    lines.push(`【${group.category}】${names}`);
  }
  return lines.join("\n");
}

export function getActionTypeLabel(actionType: string): string {
  switch (actionType) {
    case "first_upload":
      return "首发上传";
    case "clarity_upgrade":
      return "刷新清晰基准";
    case "compare_upload":
      return "双图比对上传";
    case "glare_fill":
      return "反光补盲";
    case "quick_edit":
      return "快捷校对";
    case "canonical_rollback":
      return "基准图回退";
    case "cross_verify":
      return "交叉核对";
    default:
      return "菜单贡献";
  }
}
