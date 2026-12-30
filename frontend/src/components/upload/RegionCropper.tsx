import { useEffect, useRef, useState } from "react";
import type React from "react";
import type { CropBox } from "../../types";
import { IconAlertTriangle, IconCrop } from "../icons";

export type CropPresetId = "full" | "upper" | "lower" | "custom";
export type CropDragHandle = "nw" | "ne" | "sw" | "se" | "move";

export const CROP_PRESETS: Record<Exclude<CropPresetId, "custom">, CropBox> = {
  full: { x: 0, y: 0, w: 1, h: 1 },
  upper: { x: 0.02, y: 0.02, w: 0.96, h: 0.5 },
  lower: { x: 0.02, y: 0.48, w: 0.96, h: 0.5 },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

export function normalizeCropBox(box: CropBox, minSize = 0.1): CropBox {
  const safeMin = clamp(minSize, 0.05, 0.5);
  let x = round4(clamp(box.x, 0, 1 - safeMin));
  let y = round4(clamp(box.y, 0, 1 - safeMin));
  let w = round4(clamp(box.w, safeMin, 1 - x));
  let h = round4(clamp(box.h, safeMin, 1 - y));
  if (x + w > 1) w = round4(Math.max(safeMin, 1 - x));
  if (y + h > 1) h = round4(Math.max(safeMin, 1 - y));
  x = round4(clamp(x, 0, 1 - w));
  y = round4(clamp(y, 0, 1 - h));
  return { x, y, w, h };
}

export function applyCropDrag(
  startBox: CropBox,
  handle: CropDragHandle,
  ndx: number,
  ndy: number,
  minSize = 0.1
): CropBox {
  const s = normalizeCropBox(startBox, minSize);
  const right = s.x + s.w;
  const bottom = s.y + s.h;

  if (handle === "move") {
    const x = clamp(s.x + ndx, 0, 1 - s.w);
    const y = clamp(s.y + ndy, 0, 1 - s.h);
    return normalizeCropBox({ x, y, w: s.w, h: s.h }, minSize);
  }

  let x = s.x;
  let y = s.y;
  let w = s.w;
  let h = s.h;

  if (handle === "nw" || handle === "sw") {
    x = clamp(s.x + ndx, 0, right - minSize);
    w = right - x;
  }
  if (handle === "ne" || handle === "se") {
    w = clamp(s.w + ndx, minSize, 1 - s.x);
  }
  if (handle === "nw" || handle === "ne") {
    y = clamp(s.y + ndy, 0, bottom - minSize);
    h = bottom - y;
  }
  if (handle === "sw" || handle === "se") {
    h = clamp(s.h + ndy, minSize, 1 - s.y);
  }

  return normalizeCropBox({ x, y, w, h }, minSize);
}

interface RegionCropperProps {
  imageUrl: string;
  cropBox: CropBox;
  onChange: (next: CropBox) => void;
  imageDimensions?: { width: number; height: number } | null;
}

export function RegionCropper({
  imageUrl,
  cropBox,
  onChange,
  imageDimensions = null,
}: RegionCropperProps) {
  const [preset, setPreset] = useState<CropPresetId>("full");
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  }>(imageDimensions ?? { width: 0, height: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    handle: CropDragHandle;
    startX: number;
    startY: number;
    startBox: CropBox;
  } | null>(null);

  useEffect(() => {
    if (imageDimensions) {
      setNaturalSize(imageDimensions);
    }
  }, [imageDimensions]);

  const effectiveWidth = imageDimensions?.width ?? naturalSize.width;
  const effectiveHeight = imageDimensions?.height ?? naturalSize.height;
  const croppedWidthPx =
    effectiveWidth > 0 ? Math.round(effectiveWidth * cropBox.w) : 0;
  const croppedHeightPx =
    effectiveHeight > 0 ? Math.round(effectiveHeight * cropBox.h) : 0;
  const isLowRes = effectiveWidth > 0 && croppedWidthPx < 900;

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      const stage = stageRef.current;
      if (!drag || !stage) return;
      const rect = stage.getBoundingClientRect();
      const stageW = rect.width || 300;
      const stageH = rect.height || 300;
      const ndx = (e.clientX - drag.startX) / stageW;
      const ndy = (e.clientY - drag.startY) / stageH;
      const next = applyCropDrag(drag.startBox, drag.handle, ndx, ndy, 0.1);
      onChange(next);
    };

    const handleUp = () => {
      dragRef.current = null;
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [onChange]);

  const startDrag = (
    e: React.PointerEvent<HTMLElement>,
    handle: CropDragHandle
  ) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setPreset("custom");
    dragRef.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startBox: cropBox,
    };
  };

  const applyPreset = (id: CropPresetId) => {
    setPreset(id);
    if (id !== "custom") {
      onChange(CROP_PRESETS[id]);
    }
  };

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (imageDimensions) return;
    const img = e.currentTarget;
    if (img.naturalWidth > 0 && img.naturalHeight > 0) {
      setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
    }
  };

  return (
    <div
      className="space-y-2.5"
      data-testid="region-cropper"
      data-swipe-ignore="true"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[var(--cf-ink)]">
          <IconCrop size={14} className="text-[var(--cf-brand)]" />
          <span>框选目标餐单区域</span>
        </div>
        {effectiveWidth > 0 && (
          <span
            data-testid="crop-dimensions-readout"
            className="text-[11px] tabular-nums font-medium text-[var(--cf-ink-muted)]"
          >
            裁切尺寸 {croppedWidthPx}×{croppedHeightPx}px
          </span>
        )}
      </div>

      {/* 4 Presets */}
      <div className="grid grid-cols-4 gap-1.5">
        {(
          [
            { id: "full", label: "全图" },
            { id: "upper", label: "上半张·午餐" },
            { id: "lower", label: "下半张·晚餐" },
            { id: "custom", label: "自由拖动四角" },
          ] as const
        ).map((item) => {
          const active = preset === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`crop-preset-${item.id}`}
              onClick={() => applyPreset(item.id)}
              className="h-[30px] px-1 rounded-[7px] text-[11px] border cursor-pointer transition-colors truncate"
              style={{
                backgroundColor: active
                  ? "var(--cf-brand)"
                  : "var(--cf-surface)",
                borderColor: active ? "var(--cf-brand)" : "var(--cf-border)",
                color: active ? "#FFFFFF" : "var(--cf-ink-secondary)",
                fontWeight: active ? 600 : 500,
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Interactive image stage */}
      <div className="rounded-[8px] border border-[var(--cf-border)] bg-[#EEF1F6] p-1.5 flex justify-center">
        <div
          ref={stageRef}
          className="relative inline-block max-w-full overflow-hidden select-none touch-none rounded-[6px]"
        >
          <img
            src={imageUrl}
            alt="待识别菜单原图"
            draggable={false}
            onLoad={handleImageLoad}
            className="block max-w-full max-h-[340px] w-auto h-auto object-contain"
          />

          {/* Selection box */}
          <div
            onPointerDown={(e) => startDrag(e, "move")}
            className="absolute border-2 border-[var(--cf-brand)] cursor-move touch-none"
            style={{
              left: `${cropBox.x * 100}%`,
              top: `${cropBox.y * 100}%`,
              width: `${cropBox.w * 100}%`,
              height: `${cropBox.h * 100}%`,
              boxShadow: "0 0 0 9999px rgba(15, 41, 66, 0.36)",
            }}
          >
            {/* Subtle 3x3 guide lines */}
            <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3 opacity-35">
              <div className="border-r border-b border-white" />
              <div className="border-r border-b border-white" />
              <div className="border-b border-white" />
              <div className="border-r border-b border-white" />
              <div className="border-r border-b border-white" />
              <div className="border-b border-white" />
              <div className="border-r border-white" />
              <div className="border-r border-white" />
              <div />
            </div>

            {/* 4 Corner Handles */}
            <button
              type="button"
              aria-label="拖动左上角裁切框"
              data-testid="crop-handle-nw"
              onPointerDown={(e) => startDrag(e, "nw")}
              className="absolute -left-3 -top-3 w-7 h-7 flex items-center justify-center cursor-nwse-resize touch-none"
            >
              <span className="w-3.5 h-3.5 rounded-[3px] bg-white border-2 border-[var(--cf-brand)]" />
            </button>

            <button
              type="button"
              aria-label="拖动右上角裁切框"
              data-testid="crop-handle-ne"
              onPointerDown={(e) => startDrag(e, "ne")}
              className="absolute -right-3 -top-3 w-7 h-7 flex items-center justify-center cursor-nesw-resize touch-none"
            >
              <span className="w-3.5 h-3.5 rounded-[3px] bg-white border-2 border-[var(--cf-brand)]" />
            </button>

            <button
              type="button"
              aria-label="拖动左下角裁切框"
              data-testid="crop-handle-sw"
              onPointerDown={(e) => startDrag(e, "sw")}
              className="absolute -left-3 -bottom-3 w-7 h-7 flex items-center justify-center cursor-nesw-resize touch-none"
            >
              <span className="w-3.5 h-3.5 rounded-[3px] bg-white border-2 border-[var(--cf-brand)]" />
            </button>

            <button
              type="button"
              aria-label="拖动右下角裁切框"
              data-testid="crop-handle-se"
              onPointerDown={(e) => startDrag(e, "se")}
              className="absolute -right-3 -bottom-3 w-7 h-7 flex items-center justify-center cursor-nwse-resize touch-none"
            >
              <span className="w-3.5 h-3.5 rounded-[3px] bg-white border-2 border-[var(--cf-brand)]" />
            </button>
          </div>
        </div>
      </div>

      {/* Low-res < 900px warning */}
      {isLowRes && (
        <div
          data-testid="crop-low-res-tip"
          className="rounded-[8px] px-2.5 py-2 border flex items-start gap-1.5 text-[11.5px] leading-snug"
          style={{
            backgroundColor: "var(--cf-amber-soft)",
            borderColor: "var(--cf-amber-border)",
            color: "var(--cf-amber)",
          }}
        >
          <IconAlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>
            裁切宽度仅{" "}
            <strong className="tabular-nums">{croppedWidthPx}px</strong>
            （建议 ≥900px）：建议微信发图勾选「原图」或凑近单张拍摄，识别更精准。
          </span>
        </div>
      )}
    </div>
  );
}
