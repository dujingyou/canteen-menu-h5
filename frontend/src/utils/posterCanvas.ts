import QRCode from "qrcode";
import type { DayOfWeek, DishItemDTO, MealSlot, ThemeAccent } from "../types";
import { MEAL_SLOT_META } from "../constants/gamification";
import { formatPriceYuan, getClarityGradeMeta, groupDishesByCategory } from "./format";
import { getDayShortLabel } from "./week";

export interface PosterInput {
  sheetTitle: string | null;
  weekKey: string;
  weekLabel: string;
  dayOfWeek: DayOfWeek;
  dateStr: string;
  mealSlot: MealSlot;
  dishes: DishItemDTO[];
  clarityScore: number | null;
  clarityGrade: "ultra" | "hd" | "fair" | "blurry" | null;
  uploaderNickname: string | null;
  contributorNames?: string[];
  contributorCount?: number;
  confirmTotal: number;
  isDemo: boolean;
  accent: ThemeAccent;
  shareUrl?: string;
  qrLabel?: string;
}

export interface PosterLayoutResult {
  width: number;
  height: number;
  cardTop: number;
  cardHeight: number;
  groups: Array<{
    category: string;
    items: DishItemDTO[];
    rows: number;
  }>;
}

const POSTER_WIDTH = 750;
const CARD_MARGIN = 32;
const HEADER_HEIGHT = 204;
const DEMO_BAR_HEIGHT = 48;
const CATEGORY_HEADER_H = 48;
const DISH_ROW_H = 56;
const CATEGORY_GAP = 26;
const FOOTER_HEIGHT = 172;
const MIN_POSTER_HEIGHT = 1140;

const SYSTEM_FONT =
  '"PingFang SC", "HarmonyOS Sans SC", "Hiragino Sans GB", "Microsoft YaHei", -apple-system, sans-serif';

export function computePosterLayout(input: PosterInput): PosterLayoutResult {
  const grouped = groupDishesByCategory(input.dishes);
  const groups = grouped.map((g) => {
    const rows = Math.max(1, Math.ceil(g.items.length / 2));
    return { category: g.category, items: g.items, rows };
  });

  let bodyHeight = 28;
  for (const g of groups) {
    bodyHeight += CATEGORY_HEADER_H + g.rows * DISH_ROW_H + CATEGORY_GAP;
  }
  if (groups.length === 0) {
    bodyHeight += 150;
  }
  const demoExtra = input.isDemo ? DEMO_BAR_HEIGHT : 0;
  const rawCardHeight = HEADER_HEIGHT + demoExtra + bodyHeight + FOOTER_HEIGHT;
  const height = Math.max(MIN_POSTER_HEIGHT, rawCardHeight + CARD_MARGIN * 2);
  const cardHeight = height - CARD_MARGIN * 2;

  return {
    width: POSTER_WIDTH,
    height,
    cardTop: CARD_MARGIN,
    cardHeight,
    groups,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  if (typeof ctx.roundRect === "function") {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

function drawAmbientBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string
): void {
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
}

export function renderPosterToDataUrl(input: PosterInput): string | null {
  const canvas = document.createElement("canvas");
  const layout = computePosterLayout(input);
  canvas.width = layout.width;
  canvas.height = layout.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const brand = input.accent === "ink" ? "#0F2942" : "#1D4ED8";
  const brandTint = input.accent === "ink" ? "rgba(15, 41, 66, 0.08)" : "rgba(29, 78, 216, 0.08)";
  const cardX = CARD_MARGIN;
  const cardY = layout.cardTop;
  const cardW = layout.width - CARD_MARGIN * 2;
  const cardH = layout.cardHeight;

  // Soft Apple Liquid Glass ambient mesh backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, layout.width, layout.height);
  bgGrad.addColorStop(0, "#EBF2FB");
  bgGrad.addColorStop(0.5, "#F2F5FA");
  bgGrad.addColorStop(1, "#EAEFF8");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, layout.width, layout.height);

  drawAmbientBlob(ctx, layout.width * 0.12, layout.height * 0.06, 360, "rgba(96, 165, 250, 0.30)");
  drawAmbientBlob(ctx, layout.width * 0.92, layout.height * 0.18, 340, "rgba(129, 140, 248, 0.24)");
  drawAmbientBlob(ctx, layout.width * 0.15, layout.height * 0.88, 360, "rgba(52, 211, 153, 0.16)");
  drawAmbientBlob(ctx, layout.width * 0.86, layout.height * 0.92, 320, "rgba(56, 189, 248, 0.24)");

  // Floating frosted glass main card with soft shadow
  ctx.save();
  ctx.shadowColor = "rgba(15, 41, 66, 0.10)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 18;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
  ctx.fill();
  ctx.restore();

  // Crisp optical white rim on the glass card
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  const rimGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  rimGrad.addColorStop(0, "rgba(255, 255, 255, 0.96)");
  rimGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.55)");
  rimGrad.addColorStop(1, "rgba(255, 255, 255, 0.88)");
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Clip inner elements cleanly to the rounded glass card
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.clip();

  // Soft top header wash
  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + HEADER_HEIGHT);
  headerGrad.addColorStop(0, "rgba(255, 255, 255, 0.92)");
  headerGrad.addColorStop(1, input.accent === "ink" ? "rgba(226, 232, 240, 0.45)" : "rgba(219, 234, 254, 0.48)");
  ctx.fillStyle = headerGrad;
  ctx.fillRect(cardX, cardY, cardW, HEADER_HEIGHT);

  const padX = cardX + 44;
  let cursorY = cardY + 56;

  // Brand eyebrow capsule
  const titleText = input.sheetTitle || "公司食堂共享菜单";
  ctx.font = `600 18px ${SYSTEM_FONT}`;
  const titleW = Math.min(360, ctx.measureText(titleText).width + 30);
  drawRoundedRect(ctx, padX, cursorY - 26, titleW, 38, 19);
  ctx.fillStyle = brandTint;
  ctx.fill();
  ctx.fillStyle = brand;
  ctx.fillText(truncateText(ctx, titleText, 330), padX + 15, cursorY - 1);

  // Right clarity pill (soft green frosted capsule)
  if (input.clarityScore != null && input.clarityGrade) {
    const gradeMeta = getClarityGradeMeta(input.clarityGrade);
    const pillText = `清晰 ${input.clarityScore.toFixed(0)} · ${gradeMeta.label}`;
    ctx.font = `600 17px ${SYSTEM_FONT}`;
    const pillW = Math.min(200, ctx.measureText(pillText).width + 28);
    const pillX = cardX + cardW - 44 - pillW;
    drawRoundedRect(ctx, pillX, cursorY - 26, pillW, 38, 19);
    ctx.fillStyle = "rgba(22, 163, 74, 0.10)";
    ctx.fill();
    ctx.fillStyle = "#15803D";
    ctx.fillText(pillText, pillX + 14, cursorY - 1);
  }

  // Editorial date + meal headline
  cursorY += 62;
  const dayLabel = getDayShortLabel(input.dayOfWeek);
  const mealMeta = MEAL_SLOT_META[input.mealSlot];
  ctx.fillStyle = "#0F2942";
  ctx.font = `700 42px ${SYSTEM_FONT}`;
  ctx.fillText(`${dayLabel} · ${mealMeta.fullLabel}`, padX, cursorY);

  cursorY += 42;
  ctx.fillStyle = "#64748B";
  ctx.font = `500 20px ${SYSTEM_FONT}`;
  ctx.fillText(
    `${input.dateStr}  ·  ${input.weekLabel}  ·  共 ${input.dishes.length} 道`,
    padX,
    cursorY
  );

  // Optional demo pill bar
  cursorY = cardY + HEADER_HEIGHT;
  if (input.isDemo) {
    drawRoundedRect(ctx, padX, cursorY + 4, cardW - 88, 38, 19);
    ctx.fillStyle = "rgba(217, 119, 6, 0.10)";
    ctx.fill();
    ctx.fillStyle = "#B45309";
    ctx.font = `600 18px ${SYSTEM_FONT}`;
    ctx.fillText("示例演示模式 · 非本周真实餐单", padX + 18, cursorY + 29);
    cursorY += DEMO_BAR_HEIGHT;
  }

  cursorY += 32;

  // Categories and smooth borderless 2-column dish pills
  const innerW = cardW - 88;
  const colGap = 18;
  const colW = (innerW - colGap) / 2;

  if (layout.groups.length === 0) {
    drawRoundedRect(ctx, padX, cursorY, innerW, 120, 24);
    ctx.fillStyle = "rgba(241, 245, 249, 0.8)";
    ctx.fill();
    ctx.fillStyle = "#64748B";
    ctx.font = `500 22px ${SYSTEM_FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("当日暂无已发布菜品", cardX + cardW / 2, cursorY + 68);
    ctx.textAlign = "left";
  } else {
    for (const group of layout.groups) {
      // Soft category title with small circular dot (no rigid vertical bar)
      ctx.beginPath();
      ctx.arc(padX + 6, cursorY - 6, 5, 0, Math.PI * 2);
      ctx.fillStyle = brand;
      ctx.fill();

      ctx.fillStyle = "#0F2942";
      ctx.font = `700 22px ${SYSTEM_FONT}`;
      ctx.fillText(group.category, padX + 20, cursorY + 2);

      const catW = ctx.measureText(group.category).width;
      ctx.fillStyle = "#94A3B8";
      ctx.font = `500 18px ${SYSTEM_FONT}`;
      ctx.fillText(`${group.items.length}`, padX + 20 + catW + 12, cursorY + 2);

      cursorY += CATEGORY_HEADER_H - 16;

      for (let i = 0; i < group.items.length; i += 1) {
        const item = group.items[i];
        const col = i % 2;
        const row = Math.floor(i / 2);
        const cellX = padX + col * (colW + colGap);
        const cellY = cursorY + row * DISH_ROW_H;

        drawRoundedRect(ctx, cellX, cellY, colW, DISH_ROW_H - 12, 16);
        ctx.fillStyle = item.needsReview
          ? "rgba(254, 243, 199, 0.72)"
          : item.userCraved
            ? "rgba(219, 234, 254, 0.72)"
            : "rgba(241, 245, 249, 0.78)";
        ctx.fill();

        const priceText = formatPriceYuan(item.priceYuan);
        let rightReserved = 18;
        if (priceText) {
          ctx.font = `600 17px ${SYSTEM_FONT}`;
          const pW = ctx.measureText(priceText).width + 18;
          const pX = cellX + colW - pW - 10;
          drawRoundedRect(ctx, pX, cellY + 7, pW, 30, 15);
          ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
          ctx.fill();
          ctx.fillStyle = "#9A6B2F";
          ctx.fillText(priceText, pX + 9, cellY + 28);
          rightReserved = pW + 24;
        }

        ctx.fillStyle = item.needsReview ? "#B45309" : "#1E293B";
        ctx.font = `500 20px ${SYSTEM_FONT}`;
        const label = truncateText(ctx, item.name, colW - rightReserved - 18);
        ctx.fillText(label, cellX + 16, cellY + 29);
      }

      cursorY += group.rows * DISH_ROW_H + CATEGORY_GAP;
    }
  }

  // Soft floating footer panel with embedded offline QR code
  const footerPadX = cardX + 28;
  const footerPadBottom = 24;
  const footerH = FOOTER_HEIGHT - footerPadBottom - 10;
  const footerY = cardY + cardH - footerH - footerPadBottom;
  const footerW = cardW - 56;

  drawRoundedRect(ctx, footerPadX, footerY, footerW, footerH, 24);
  const footGrad = ctx.createLinearGradient(footerPadX, footerY, footerPadX + footerW, footerY + footerH);
  footGrad.addColorStop(0, "rgba(241, 245, 249, 0.88)");
  footGrad.addColorStop(1, input.accent === "ink" ? "rgba(226, 232, 240, 0.72)" : "rgba(219, 234, 254, 0.65)");
  ctx.fillStyle = footGrad;
  ctx.fill();

  const shareUrl =
    input.shareUrl ||
    (typeof window !== "undefined" ? window.location.origin : "");

  // Left brand + scan CTA
  const textX = footerPadX + 26;
  ctx.fillStyle = "#0F2942";
  ctx.font = `700 23px ${SYSTEM_FONT}`;
  ctx.fillText("食堂共享菜单", textX, footerY + 46);

  ctx.fillStyle = "#64748B";
  ctx.font = `500 17px ${SYSTEM_FONT}`;
  const names = (input.contributorNames ?? []).filter(Boolean);
  const count = input.contributorCount ?? names.length;
  let subText = "每天打开手机，一眼看清吃什么";
  if (names.length === 1 && count <= 1) {
    subText = `感谢「${names[0]}」首发`;
  } else if (names.length >= 2) {
    const pioneer = names[0];
    const others = names.slice(1);
    const otherCount = Math.max(others.length, count - 1);
    subText =
      otherCount === 1
        ? `感谢「${pioneer}」首发，${others[0]} 上传校对`
        : `感谢「${pioneer}」首发，${others[0]} 等 ${otherCount} 人上传校对`;
  } else if (input.uploaderNickname) {
    subText = `感谢「${input.uploaderNickname}」首发`;
  }
  ctx.fillText(truncateText(ctx, subText, footerW - 180), textX, footerY + 78);

  ctx.fillStyle = brand;
  ctx.font = `600 17px ${SYSTEM_FONT}`;
  ctx.fillText("长按识别二维码 · 查看本周餐单", textX, footerY + 110);

  // Right crisp rounded QR card with clear label (今日菜单 / 每周菜单)
  if (shareUrl) {
    try {
      const qr = QRCode.create(shareUrl, { errorCorrectionLevel: "M" });
      const moduleCount = qr.modules.size;
      const qrBoxW = 114;
      const qrLabelText = input.qrLabel || "今日菜单";
      const qrLabelH = 22;
      const qrBoxH = 114 + qrLabelH;
      const qrPad = 9;
      const qrBoxX = footerPadX + footerW - 14 - qrBoxW;
      const qrBoxY = footerY + (footerH - qrBoxH) / 2;

      ctx.save();
      ctx.shadowColor = "rgba(15, 41, 66, 0.08)";
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 6;
      drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxW, qrBoxH, 16);
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.restore();

      const drawSize = qrBoxW - qrPad * 2;
      const cellSize = drawSize / moduleCount;
      ctx.fillStyle = "#0F2942";
      for (let r = 0; r < moduleCount; r += 1) {
        for (let c = 0; c < moduleCount; c += 1) {
          if (qr.modules.get(r, c)) {
            ctx.fillRect(
              qrBoxX + qrPad + c * cellSize,
              qrBoxY + qrPad + r * cellSize,
              Math.ceil(cellSize),
              Math.ceil(cellSize)
            );
          }
        }
      }

      // Label directly beneath QR code
      ctx.fillStyle = brand;
      ctx.font = `700 13px ${SYSTEM_FONT}`;
      ctx.textAlign = "center";
      ctx.fillText(qrLabelText, qrBoxX + qrBoxW / 2, qrBoxY + qrBoxW + 13);
      ctx.textAlign = "left";
    } catch {
      // Fallback silently if QR encoding ever fails
    }
  }

  ctx.restore();

  return canvas.toDataURL("image/png");
}
