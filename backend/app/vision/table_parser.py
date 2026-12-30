"""Deskew, 2x bicubic upscale, header-anchored 6-column K-Means parser, price splitter & glare detector."""

from __future__ import annotations

from dataclasses import dataclass, field
import re
from uuid import uuid4

import cv2
import numpy as np

from app.config import get_settings
from app.schemas import GlareCellDTO, ParsedDishDTO, ReviewReason
from app.vision.ocr_engine import OcrBox, OfflineRapidOcrEngine

_PRICE_SUFFIX_RE = re.compile(r"^(.*?)(\d+(?:\.\d+)?)\s*元\s*$")
_DATE_RANGE_RE = re.compile(
    r"((?:\d{4}年)?\s*\d{1,2}月\d{1,2}日?\s*[-—~至到]{1,4}\s*(?:\d{4}年)?\s*\d{1,2}月\d{1,2}日?)"
)

_WEEKDAY_KEYWORDS: list[tuple[int, tuple[str, ...]]] = [
    (1, ("星期一", "周一", "礼拜一")),
    (2, ("星期二", "周二", "礼拜二")),
    (3, ("星期三", "周三", "礼拜三")),
    (4, ("星期四", "周四", "礼拜四")),
    (5, ("星期五", "周五", "礼拜五")),
]

_KNOWN_CATEGORIES = (
    "热菜", "凉菜", "汤粥", "主食", "小吃", "水果", "铁板烧",
    "蔬果沙拉", "沙拉", "麻辣烫", "面点", "饮品", "小菜", "特色", "菜品",
)

# Fixed daily boilerplate items omitted from the online menu (including OCR fuzzy variants)
_EXCLUDED_RECURRING_RE = re.compile(r"(蔬.{0,2}沙拉|五菜.{0,2}沙拉|益菜沙拉|沙拉条|水果.{0,2}种)")


def is_excluded_recurring_dish(category: str | None, name: str | None) -> bool:
    """Return True for fixed daily boilerplate items (salad / four fruits)."""
    clean_name = re.sub(r"\s+", "", (name or "")).strip()
    clean_cat = re.sub(r"\s+", "", (category or "")).strip()
    if _EXCLUDED_RECURRING_RE.search(clean_name):
        return True
    if ("沙拉" in clean_name or "沙拉" in clean_cat or "沙道" in clean_cat) and len(clean_name) <= 6:
        return True
    if clean_cat in {"水果", "蔬果沙拉", "沙拉"} and clean_name in {
        "水果", "蔬果沙拉", "沙拉", "水果四种", "五菜沙拉", "五菜的沙拉",
    }:
        return True
    return False

_DEFAULT_CATEGORY_BY_SLOT = {
    "breakfast": "面点",
    "lunch": "热菜",
    "dinner": "热菜",
}


@dataclass(frozen=True)
class ParsedMenuResult:
    title: str | None
    date_range_text: str | None
    ocr_confidence: float
    parsed_dishes: list[ParsedDishDTO] = field(default_factory=list)
    glare_cells: list[GlareCellDTO] = field(default_factory=list)
    raw_boxes: list[OcrBox] = field(default_factory=list)


def split_name_and_price(raw_text: str) -> tuple[str, float | None]:
    """Split trailing price such as '木耳拌苦菊5元' -> ('木耳拌苦菊', 5.0)."""
    cleaned = raw_text.strip()
    match = _PRICE_SUFFIX_RE.match(cleaned)
    if match:
        name = match.group(1).strip(" -:：()（）")
        if name:
            try:
                price = float(match.group(2))
                if 0.0 <= price <= 999.0:
                    return name, price
            except ValueError:
                pass
    return cleaned, None


def _deskew_image(img_bgr: np.ndarray) -> np.ndarray:
    """Gentle Hough-line deskew capped to ±8 degrees (no aggressive CLAHE)."""
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY) if img_bgr.ndim == 3 else img_bgr
    edges = cv2.Canny(gray, 50, 150, apertureSize=3)
    lines = cv2.HoughLinesP(
        edges, 1, np.pi / 180.0, threshold=100,
        minLineLength=max(60, int(gray.shape[1] * 0.2)),
        maxLineGap=20,
    )
    if lines is None or len(lines) == 0:
        return img_bgr

    angles: list[float] = []
    for line in np.asarray(lines).reshape(-1, 4):
        x1, y1, x2, y2 = int(line[0]), int(line[1]), int(line[2]), int(line[3])
        dx, dy = x2 - x1, y2 - y1
        if abs(dx) < 20:
            continue
        angle = np.degrees(np.arctan2(dy, dx))
        if -8.0 <= angle <= 8.0:
            angles.append(float(angle))

    if len(angles) < 3:
        return img_bgr
    median_angle = float(np.median(angles))
    if abs(median_angle) < 0.35:
        return img_bgr

    h, w = img_bgr.shape[:2]
    center = (w * 0.5, h * 0.5)
    mat = cv2.getRotationMatrix2D(center, median_angle, 1.0)
    return cv2.warpAffine(
        img_bgr, mat, (w, h),
        flags=cv2.INTER_CUBIC,
        borderMode=cv2.BORDER_REPLICATE,
    )


def _prepare_for_ocr(img_bgr: np.ndarray) -> np.ndarray:
    cfg = get_settings()
    deskewed = _deskew_image(img_bgr)
    h, w = deskewed.shape[:2]
    if w < cfg.ocr_upscale_min_width and w > 0:
        scale = min(2.0, cfg.ocr_upscale_min_width / float(w))
        if scale > 1.15:
            deskewed = cv2.resize(
                deskewed,
                (int(round(w * scale)), int(round(h * scale))),
                interpolation=cv2.INTER_CUBIC,
            )
    elif max(w, h) > 1440:
        scale = 1440.0 / float(max(w, h))
        deskewed = cv2.resize(
            deskewed,
            (int(round(w * scale)), int(round(h * scale))),
            interpolation=cv2.INTER_AREA,
        )
    return deskewed


def _match_weekday(text: str) -> int | None:
    t = text.replace(" ", "")
    for day_id, kws in _WEEKDAY_KEYWORDS:
        if any(kw in t for kw in kws):
            return day_id
    return None


def _match_category(text: str) -> str | None:
    compact = re.sub(r"[\s:：·•\-_]+", "", text)
    if not compact:
        return None
    for cat in _KNOWN_CATEGORIES:
        if compact == cat or (len(compact) <= 5 and cat in compact):
            return cat
    return None


def _is_box_glare(img_hsv: np.ndarray | None, box: OcrBox, threshold: float) -> bool:
    if img_hsv is None:
        return False
    h, w = img_hsv.shape[:2]
    x1 = max(0, min(w - 1, int(box.x_min)))
    x2 = max(x1 + 1, min(w, int(box.x_max)))
    y1 = max(0, min(h - 1, int(box.y_min)))
    y2 = max(y1 + 1, min(h, int(box.y_max)))
    patch_v = img_hsv[y1:y2, x1:x2, 2]
    patch_s = img_hsv[y1:y2, x1:x2, 1]
    if patch_v.size == 0:
        return False
    v_p95 = float(np.percentile(patch_v, 95))
    s_med = float(np.median(patch_s))
    return v_p95 >= threshold and s_med <= 45.0


def _cluster_1d_kmeans(values: list[float], k: int = 6) -> list[float]:
    if not values:
        return []
    arr = np.array(sorted(values), dtype=np.float32)
    if len(arr) <= k:
        return [float(v) for v in arr]
    centers = np.linspace(float(arr.min()), float(arr.max()), k, dtype=np.float32)
    for _ in range(15):
        dists = np.abs(arr[:, None] - centers[None, :])
        labels = np.argmin(dists, axis=1)
        new_centers = centers.copy()
        for idx in range(k):
            mask = labels == idx
            if np.any(mask):
                new_centers[idx] = float(arr[mask].mean())
        if np.allclose(new_centers, centers, atol=0.5):
            break
        centers = new_centers
    return sorted(float(c) for c in centers)


def _infer_column_centers(boxes: list[OcrBox], img_width: int) -> tuple[list[float], float]:
    """Return (6 x-centers for [category, mon..fri], header_y_cutoff)."""
    header_hits: dict[int, OcrBox] = {}
    cat_header: OcrBox | None = None
    for b in boxes:
        if "品种" in b.text or "品类" in b.text or "餐别" in b.text:
            if cat_header is None or b.y_center < cat_header.y_center:
                cat_header = b
        wd = _match_weekday(b.text)
        if wd is not None and wd not in header_hits:
            header_hits[wd] = b

    header_ys = [b.y_center for b in header_hits.values()]
    if cat_header is not None:
        header_ys.append(cat_header.y_center)

    header_y = float(np.median(header_ys)) if header_ys else 0.0

    # Ideal case: found at least 3 weekday headers -> interpolate missing ones cleanly
    if len(header_hits) >= 3:
        xs = sorted((wd, b.x_center) for wd, b in header_hits.items())
        # Linear fit from weekday index (1..5) to x_center
        wd_arr = np.array([p[0] for p in xs], dtype=np.float64)
        x_arr = np.array([p[1] for p in xs], dtype=np.float64)
        slope, intercept = np.polyfit(wd_arr, x_arr, 1)
        if slope > 15:
            day_centers = [float(intercept + slope * d) for d in range(1, 6)]
            cat_x = float(cat_header.x_center) if cat_header is not None else max(0.0, day_centers[0] - slope * 0.9)
            return [cat_x, *day_centers], header_y

    # Fallback: 6-column K-Means on body boxes
    body = [b.x_center for b in boxes if b.y_center > header_y + 10]
    centers = _cluster_1d_kmeans(body, 6)
    if len(centers) == 6:
        return centers, header_y

    # Final uniform fallback across image width
    step = img_width / 6.0
    return [step * (i + 0.5) for i in range(6)], header_y


def _assign_col_index(x_center: float, centers: list[float]) -> int:
    return int(np.argmin([abs(x_center - c) for c in centers]))


def parse_menu_image(
    img_bgr: np.ndarray,
    meal_slot: str,
    ocr_engine: OfflineRapidOcrEngine,
) -> ParsedMenuResult:
    """Parse a photographed paper canteen menu into structured weekday dishes + glare cells."""
    cfg = get_settings()
    prepared = _prepare_for_ocr(img_bgr)
    boxes = ocr_engine.recognize(prepared)
    if not boxes:
        return ParsedMenuResult(
            title=None, date_range_text=None, ocr_confidence=0.0,
            parsed_dishes=[], glare_cells=[], raw_boxes=[],
        )

    img_hsv = cv2.cvtColor(prepared, cv2.COLOR_BGR2HSV) if prepared.ndim == 3 else None
    h, w = prepared.shape[:2]
    avg_conf = float(np.mean([b.score for b in boxes]))

    col_centers, header_y = _infer_column_centers(boxes, w)

    # Extract title and date range from boxes above header row
    header_limit = header_y - 4.0 if header_y > 0 else h * 0.16
    top_boxes = [b for b in boxes if b.y_center < header_limit]
    title: str | None = None
    date_range_text: str | None = None
    for b in sorted(top_boxes, key=lambda x: x.y_center):
        m_date = _DATE_RANGE_RE.search(b.text)
        if m_date and date_range_text is None:
            date_range_text = re.sub(r"\s+", "", m_date.group(1))
        if title is None and any(k in b.text for k in ("餐单", "食谱", "菜单", "餐厅", "大厦")):
            title = b.text.strip()
        elif title is None and len(b.text.strip()) >= 5 and m_date is None:
            title = b.text.strip()

    # Body boxes below header row
    body_boxes = [
        b for b in boxes
        if b.y_center > (header_y + 6.0 if header_y > 0 else h * 0.10)
    ]
    # Filter out stray header echoes
    body_boxes = [
        b for b in body_boxes
        if _match_weekday(b.text) is None and b.text.strip() not in ("品种", "品类", "餐别")
    ]

    # Collect category anchors from column 0
    cat_anchors: list[tuple[float, str]] = []
    dish_boxes: list[tuple[int, OcrBox]] = []
    for b in body_boxes:
        col_idx = _assign_col_index(b.x_center, col_centers)
        if col_idx == 0:
            matched_cat = _match_category(b.text)
            if matched_cat:
                cat_anchors.append((b.y_center, matched_cat))
            elif len(b.text.strip()) <= 4:
                cat_anchors.append((b.y_center, b.text.strip()))
        else:
            dish_boxes.append((col_idx, b))

    cat_anchors.sort(key=lambda pair: pair[0])
    default_cat = _DEFAULT_CATEGORY_BY_SLOT.get(meal_slot, "热菜")

    def _category_for_y(y: float) -> str:
        if not cat_anchors:
            return default_cat
        # Find nearest vertical interval (category labels sit vertically centered in merged cell)
        best_y, best_cat = min(cat_anchors, key=lambda pair: abs(pair[0] - y))
        _ = best_y
        return best_cat

    parsed_dishes: list[ParsedDishDTO] = []
    glare_cells: list[GlareCellDTO] = []
    seen_glare_keys: set[tuple[int, str, str]] = set()

    dish_boxes.sort(key=lambda pair: (pair[0], pair[1].y_center))
    for day_of_week, b in dish_boxes:
        if not (1 <= day_of_week <= 5):
            continue
        raw_name = b.text.strip()
        if not raw_name or len(raw_name) > 40:
            continue
        # Skip single punctuation/noise tokens
        if re.fullmatch(r"[\W_]+", raw_name):
            continue

        category = _category_for_y(b.y_center)
        clean_name, price_yuan = split_name_and_price(raw_name)
        if not clean_name or is_excluded_recurring_dish(category, clean_name):
            continue

        is_glare = _is_box_glare(img_hsv, b, cfg.glare_hsv_v_p95_threshold)
        low_conf = b.score < cfg.ocr_low_confidence_threshold

        needs_review = False
        review_reason: ReviewReason | None = None
        if is_glare and low_conf:
            needs_review = True
            review_reason = "glare"
        elif low_conf:
            needs_review = True
            review_reason = "low_confidence"
        elif is_glare and b.score < 0.80:
            needs_review = True
            review_reason = "glare"

        parsed_dishes.append(
            ParsedDishDTO(
                temp_id=f"d_{uuid4().hex[:10]}",
                day_of_week=day_of_week,
                category=category,
                name=clean_name,
                price_yuan=price_yuan,
                ocr_confidence=round(max(0.0, min(1.0, b.score)), 3),
                needs_review=needs_review,
                review_reason=review_reason,
                tags=[],
            )
        )
        if needs_review and review_reason is not None:
            g_key = (day_of_week, category, review_reason)
            if g_key not in seen_glare_keys:
                seen_glare_keys.add(g_key)
                glare_cells.append(
                    GlareCellDTO(
                        day_of_week=day_of_week,
                        category=category,
                        reason=review_reason,
                        ocr_confidence=round(max(0.0, min(1.0, b.score)), 3),
                    )
                )

    return ParsedMenuResult(
        title=title,
        date_range_text=date_range_text,
        ocr_confidence=round(max(0.0, min(1.0, avg_conf)), 3),
        parsed_dishes=parsed_dishes,
        glare_cells=glare_cells,
        raw_boxes=boxes,
    )
