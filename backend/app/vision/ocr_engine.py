"""100% offline RapidOCR (PP-OCRv4 ONNX) singleton wrapper."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
import threading

import numpy as np

from app.config import get_settings


@dataclass(frozen=True)
class OcrBox:
    """Single detected text region in image pixel coordinates."""

    text: str
    score: float
    points: list[tuple[float, float]]
    x_min: float
    y_min: float
    x_max: float
    y_max: float
    x_center: float
    y_center: float


class OfflineRapidOcrEngine:
    """Thread-safe offline RapidOCR engine using bundled ONNX models (zero network calls)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._engine = None
        self._models: list[str] = []
        self._init_error: str | None = None
        self._ensure_loaded()

    def _ensure_loaded(self) -> None:
        if self._engine is not None:
            return
        with self._lock:
            if self._engine is not None:
                return
            try:
                import rapidocr_onnxruntime as ror

                pkg_dir = Path(ror.__file__).resolve().parent
                models_dir = pkg_dir / "models"
                if models_dir.is_dir():
                    self._models = sorted(p.name for p in models_dir.glob("*.onnx"))

                cfg = get_settings()
                self._engine = ror.RapidOCR(
                    use_cls=cfg.ocr_use_cls,
                    det_limit_side_len=cfg.ocr_det_limit_side_len,
                    det_limit_type=cfg.ocr_det_limit_type,
                    det_thresh=cfg.ocr_det_thresh,
                    det_box_thresh=cfg.ocr_det_box_thresh,
                    det_unclip_ratio=cfg.ocr_det_unclip_ratio,
                    text_score=cfg.ocr_text_score,
                )
                self._init_error = None
            except Exception as exc:  # pragma: no cover - surfaced via health endpoint
                self._init_error = str(exc)
                self._engine = None

    def is_ready(self) -> bool:
        return self._engine is not None

    def model_files(self) -> list[str]:
        return list(self._models)

    @property
    def init_error(self) -> str | None:
        return self._init_error

    def recognize(self, img_bgr: np.ndarray) -> list[OcrBox]:
        """Run offline RapidOCR on a BGR image and return sorted OcrBox entries."""
        self._ensure_loaded()
        if self._engine is None:
            raise RuntimeError(f"Offline RapidOCR is not ready: {self._init_error}")
        if img_bgr is None or img_bgr.size == 0:
            return []

        with self._lock:
            result, _ = self._engine(img_bgr)

        if not result:
            return []

        boxes: list[OcrBox] = []
        for item in result:
            if len(item) < 3:
                continue
            pts_raw, text_raw, score_raw = item[0], item[1], item[2]
            text = str(text_raw).strip()
            if not text:
                continue
            pts = [(float(p[0]), float(p[1])) for p in pts_raw]
            xs = [p[0] for p in pts]
            ys = [p[1] for p in pts]
            x_min, x_max = min(xs), max(xs)
            y_min, y_max = min(ys), max(ys)
            boxes.append(
                OcrBox(
                    text=text,
                    score=float(score_raw),
                    points=pts,
                    x_min=x_min,
                    y_min=y_min,
                    x_max=x_max,
                    y_max=y_max,
                    x_center=(x_min + x_max) * 0.5,
                    y_center=(y_min + y_max) * 0.5,
                )
            )
        boxes.sort(key=lambda b: (b.y_center, b.x_center))
        return boxes


@lru_cache(maxsize=1)
def get_ocr_engine() -> OfflineRapidOcrEngine:
    """Return process-wide singleton offline RapidOCR engine."""
    return OfflineRapidOcrEngine()
