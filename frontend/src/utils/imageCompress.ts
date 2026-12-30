/**
 * Client-side automatic image compression before upload.
 * Converts oversized photos (e.g. 20MB+) into sharp ~1MB JPEGs suitable for fast OCR
 * without ever rejecting users for large file sizes.
 */

const TARGET_MAX_BYTES = 1.15 * 1024 * 1024; // ~1.15MB target
const MAX_DIMENSION = 1600; // Sharp enough for table OCR, small enough for fast upload

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("无法读取图片内容"));
    img.src = url;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function compressMenuImage(file: File): Promise<File> {
  // Small already-compressed JPEG/WebP under target: skip unnecessary re-encode
  if (
    file.size <= TARGET_MAX_BYTES &&
    (file.type === "image/jpeg" || file.type === "image/webp")
  ) {
    return file;
  }

  // Fallback safely if Canvas API is unavailable (e.g. non-browser test env)
  if (typeof document === "undefined" || typeof URL === "undefined") {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) return file;

    let targetW = srcW;
    let targetH = srcH;
    const longest = Math.max(srcW, srcH);
    if (longest > MAX_DIMENSION) {
      const ratio = MAX_DIMENSION / longest;
      targetW = Math.max(1, Math.round(srcW * ratio));
      targetH = Math.max(1, Math.round(srcH * ratio));
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    // White background so transparent PNGs convert cleanly to JPEG
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const qualities = [0.85, 0.74, 0.64, 0.54];
    let bestBlob: Blob | null = null;
    for (const q of qualities) {
      const blob = await canvasToBlob(canvas, "image/jpeg", q);
      if (!blob) continue;
      bestBlob = blob;
      if (blob.size <= TARGET_MAX_BYTES) break;
    }

    if (!bestBlob) return file;
    const baseName = file.name.replace(/\.[^.]+$/, "") || "menu";
    return new File([bestBlob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
