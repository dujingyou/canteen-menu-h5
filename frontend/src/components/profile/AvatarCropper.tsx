import { useEffect, useRef, useState } from "react";
import type React from "react";
import type { CropBox } from "../../types";
import { IconUpload } from "../icons";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT_RE = /\.(jpe?g|png|webp)$/i;
const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

interface AvatarCropperProps {
  uploading?: boolean;
  onUpload: (file: File, cropBox: CropBox) => Promise<void>;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

export function AvatarCropper({ uploading = false, onUpload }: AvatarCropperProps) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ cx: 0.5, cy: 0.5 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startCx: number;
    startCy: number;
  }>({ active: false, startX: 0, startY: 0, startCx: 0.5, startCy: 0.5 });

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const boxSize = round4(clamp(1 / zoom, 0.35, 1));
  const half = boxSize / 2;
  const x = round4(clamp(center.cx - half, 0, 1 - boxSize));
  const y = round4(clamp(center.cy - half, 0, 1 - boxSize));
  const cropBox: CropBox = {
    x,
    y,
    w: round4(Math.min(boxSize, 1 - x)),
    h: round4(Math.min(boxSize, 1 - y)),
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;
    setError(null);

    const mimeOk =
      (selected.type && ALLOWED_MIMES.has(selected.type.toLowerCase())) ||
      (!selected.type && ALLOWED_EXT_RE.test(selected.name));
    if (!mimeOk) {
      setError("仅支持 JPG / PNG / WebP 格式图片");
      return;
    }
    if (selected.size > MAX_AVATAR_BYTES) {
      setError("头像图片需小于 5MB");
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selected);
    setPreviewUrl(URL.createObjectURL(selected));
    setZoom(1);
    setCenter({ cx: 0.5, cy: 0.5 });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startCx: center.cx,
      startCy: center.cy,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const w = rect.width || 220;
    const h = rect.height || 220;
    const dx = (e.clientX - dragRef.current.startX) / w;
    const dy = (e.clientY - dragRef.current.startY) / h;
    setCenter({
      cx: clamp(dragRef.current.startCx + dx, half, 1 - half),
      cy: clamp(dragRef.current.startCy + dy, half, 1 - half),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleSubmit = async () => {
    if (!file) return;
    setError(null);
    try {
      await onUpload(file, cropBox);
    } catch (err) {
      setError(err instanceof Error ? err.message : "头像上传失败");
    }
  };

  return (
    <div className="space-y-3" data-testid="avatar-cropper" data-swipe-ignore="true">
      <label className="flex flex-col items-center justify-center gap-1.5 py-3 px-3 rounded-[8px] border border-dashed border-[var(--cf-border-strong)] bg-[var(--cf-surface-subtle)] cursor-pointer hover:border-[var(--cf-brand)] transition-colors">
        <IconUpload size={18} className="text-[var(--cf-brand)]" />
        <span className="text-[12px] font-semibold text-[var(--cf-ink)]">
          {file ? `已选择：${file.name}` : "从相册选择照片（JPG/PNG/WebP <= 5MB）"}
        </span>
        <span className="text-[10.5px] text-[var(--cf-ink-muted)]">
          上传后自动裁剪为 256×256 WebP 清晰头像
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          data-testid="avatar-file-input"
          onChange={handleFileChange}
          className="sr-only"
        />
      </label>

      {error && (
        <p className="text-[11.5px] text-[var(--cf-danger)] bg-[var(--cf-danger-soft)] border border-[var(--cf-danger-border)] rounded-[6px] px-2.5 py-1.5">
          {error}
        </p>
      )}

      {previewUrl && (
        <div className="space-y-2.5">
          <div
            ref={stageRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative mx-auto w-[210px] h-[210px] rounded-[10px] overflow-hidden border border-[var(--cf-border)] bg-[#EEF1F6] touch-none select-none cursor-move"
          >
            <img
              src={previewUrl}
              alt="头像裁剪预览"
              draggable={false}
              className="w-full h-full object-cover"
            />
            <div
              className="absolute border-2 border-[var(--cf-brand)] rounded-full pointer-events-none"
              style={{
                left: `${cropBox.x * 100}%`,
                top: `${cropBox.y * 100}%`,
                width: `${cropBox.w * 100}%`,
                height: `${cropBox.h * 100}%`,
                boxShadow: "0 0 0 9999px rgba(15, 41, 66, 0.36)",
              }}
            />
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[var(--cf-ink-muted)]">
            <span className="shrink-0">缩放裁切</span>
            <input
              type="range"
              min={1}
              max={2.5}
              step={0.1}
              value={zoom}
              aria-label="头像缩放比例"
              onChange={(e) => setZoom(Number(e.target.value))}
              className="flex-1 accent-[var(--cf-brand)]"
            />
            <span className="tabular-nums w-9 text-right font-semibold text-[var(--cf-ink)]">
              {zoom.toFixed(1)}x
            </span>
          </div>

          <button
            type="button"
            disabled={uploading}
            data-testid="avatar-crop-submit-btn"
            onClick={() => void handleSubmit()}
            className="w-full h-[36px] rounded-[8px] text-[12.5px] font-semibold text-white cursor-pointer transition-opacity disabled:opacity-50"
            style={{ backgroundColor: "var(--cf-brand)" }}
          >
            {uploading ? "上传裁剪中…" : "确认裁剪并上传头像"}
          </button>
        </div>
      )}
    </div>
  );
}
