"""Local offline computer vision, clarity scoring, hashing, RapidOCR & table parsing."""

from app.vision.clarity import ClarityResult, score_image_clarity
from app.vision.matcher import (
    compute_dhash,
    compute_sha256,
    compute_visual_similarity,
    dhash_hamming_distance,
)
from app.vision.menu_diff import (
    DiffResult,
    MergePlan,
    compute_dish_diff,
    non_destructive_merge,
    normalize_dish_name,
)
from app.vision.ocr_engine import OcrBox, OfflineRapidOcrEngine, get_ocr_engine
from app.vision.table_parser import ParsedMenuResult, parse_menu_image, split_name_and_price

__all__ = [
    "ClarityResult",
    "DiffResult",
    "MergePlan",
    "OcrBox",
    "OfflineRapidOcrEngine",
    "ParsedMenuResult",
    "compute_dhash",
    "compute_dish_diff",
    "compute_sha256",
    "compute_visual_similarity",
    "dhash_hamming_distance",
    "get_ocr_engine",
    "non_destructive_merge",
    "normalize_dish_name",
    "parse_menu_image",
    "score_image_clarity",
    "split_name_and_price",
]
