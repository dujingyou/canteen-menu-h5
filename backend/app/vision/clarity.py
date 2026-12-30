"""5-dimension objective clarity scoring for photographed paper canteen menus (0..100)."""

from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

from app.schemas import ClarityBreakdown, ClarityGrade, clarity_grade_for_score


@dataclass(frozen=True)
class ClarityResult:
    score: float
    grade: ClarityGrade
    breakdown: ClarityBreakdown
    tips: list[str] = field(default_factory=list)


def _clamp(value: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return float(max(lo, min(hi, value)))


def score_image_clarity(img_bgr: np.ndarray) -> ClarityResult:
    """Compute a 5-dimension clarity score (0..100) for a paper menu image.

    Weights:
    - resolution: 20%
    - sharpness (Laplacian variance): 35%
    - gradient (Sobel edge energy): 15%
    - contrast (P98 - P02): 15%
    - exposure (glare/underexposure penalty): 15%

    Solid/blank images (very low contrast & Laplacian variance) are capped at <= 15.0.
    """
    if img_bgr is None or img_bgr.size == 0 or img_bgr.ndim < 2:
        breakdown = ClarityBreakdown(
            resolution=0.0, sharpness=0.0, gradient=0.0, contrast=0.0, exposure=0.0,
            glare_ratio=0.0, tips=["图片为空或无法解析"],
        )
        return ClarityResult(score=0.0, grade="blurry", breakdown=breakdown, tips=breakdown.tips)

    h, w = img_bgr.shape[:2]
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY) if img_bgr.ndim == 3 else img_bgr
    hsv = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2HSV) if img_bgr.ndim == 3 else None

    # 1. Resolution score (20%): 1200x1600+ (~1.92MP) scores ~100
    megapixels = (w * h) / 1_000_000.0
    width_factor = _clamp((w / 1200.0) * 100.0)
    mp_factor = _clamp((megapixels / 1.8) * 100.0)
    res_score = _clamp(0.55 * width_factor + 0.45 * mp_factor)

    # Downscale giant images for consistent texture/sharpness scoring
    scale = 1.0
    max_side = max(w, h)
    if max_side > 1600:
        scale = 1600.0 / max_side
        eval_gray = cv2.resize(gray, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)
    else:
        eval_gray = gray

    # 2. Sharpness via Laplacian variance (35%)
    lap_var = float(cv2.Laplacian(eval_gray, cv2.CV_64F).var())
    # Log-like smooth mapping: 20 -> ~20, 120 -> ~65, 350 -> ~88, 700+ -> 100
    if lap_var <= 0:
        sharp_score = 0.0
    else:
        sharp_score = _clamp((np.log1p(lap_var) / np.log1p(650.0)) * 100.0)

    # 3. Gradient energy via Sobel magnitude mean (15%)
    gx = cv2.Sobel(eval_gray, cv2.CV_64F, 1, 0, ksize=3)
    gy = cv2.Sobel(eval_gray, cv2.CV_64F, 0, 1, ksize=3)
    grad_mag = np.sqrt(gx * gx + gy * gy)
    grad_mean = float(np.mean(grad_mag))
    grad_score = _clamp((grad_mean / 42.0) * 100.0)

    # 4. Contrast via P98 - P02 (15%)
    p02, p98 = np.percentile(eval_gray, [2, 98])
    contrast_span = float(p98 - p02)
    contrast_score = _clamp((contrast_span / 185.0) * 100.0)

    # 5. Exposure & glare penalty (15%)
    if hsv is not None:
        v_chan = hsv[:, :, 2]
        s_chan = hsv[:, :, 1]
        # Specular glare on acrylic: very bright & low saturation
        glare_mask = (v_chan >= 242) & (s_chan <= 35)
        glare_ratio = float(np.mean(glare_mask))
    else:
        glare_ratio = float(np.mean(eval_gray >= 248))

    dark_ratio = float(np.mean(eval_gray <= 25))
    mean_lum = float(np.mean(eval_gray))
    lum_penalty = 0.0
    if mean_lum < 75:
        lum_penalty = (75.0 - mean_lum) * 0.8
    elif mean_lum > 235:
        lum_penalty = (mean_lum - 235.0) * 2.0

    # Slight natural white-paper highlight allowance (<= 8% before stronger penalty)
    effective_glare_pen = max(0.0, glare_ratio - 0.04) * 180.0
    effective_dark_pen = max(0.0, dark_ratio - 0.08) * 120.0
    exposure_score = _clamp(100.0 - effective_glare_pen - effective_dark_pen - lum_penalty)

    total = (
        0.20 * res_score
        + 0.35 * sharp_score
        + 0.15 * grad_score
        + 0.15 * contrast_score
        + 0.15 * exposure_score
    )

    tips: list[str] = []
    # Blank / solid / no-text cap <= 15
    if contrast_span < 18.0 or (lap_var < 8.0 and grad_mean < 4.0):
        total = min(total, 15.0)
        tips.append("未检测到清晰文字内容，请对准纸质菜单拍摄")
    else:
        if w < 900:
            tips.append("分辨率偏低，建议微信发图勾选「原图」或近拍单张")
        if sharp_score < 60:
            tips.append("画面略模糊，建议稳住手机重新对焦拍摄")
        if glare_ratio > 0.18:
            tips.append("检测到较强反光，建议略微斜角避开亚克力反光带")
        if mean_lum < 90:
            tips.append("光线偏暗，建议在明亮处拍摄")

    total = round(_clamp(total), 1)
    grade = clarity_grade_for_score(total)
    breakdown = ClarityBreakdown(
        resolution=round(res_score, 1),
        sharpness=round(sharp_score, 1),
        gradient=round(grad_score, 1),
        contrast=round(contrast_score, 1),
        exposure=round(exposure_score, 1),
        glare_ratio=round(min(1.0, max(0.0, glare_ratio)), 4),
        tips=tips,
    )
    return ClarityResult(score=total, grade=grade, breakdown=breakdown, tips=tips)
