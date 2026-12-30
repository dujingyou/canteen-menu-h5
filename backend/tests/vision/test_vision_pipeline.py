"""Vision unit tests + real cafeteria photo offline RapidOCR regression."""

from pathlib import Path

import cv2
import numpy as np

from app.vision.clarity import score_image_clarity
from app.vision.matcher import compute_dhash, compute_sha256, compute_visual_similarity, dhash_hamming_distance
from app.vision.menu_diff import compute_dish_diff, non_destructive_merge, normalize_dish_name
from app.vision.ocr_engine import get_ocr_engine
from app.vision.table_parser import parse_menu_image, split_name_and_price

REAL_PHOTO = Path("/home/antigravity/upload/a14d4415-3ae2-433d-b7b7-1b29c6f00460/photo-20261224-113956-g0k4bz.jpg")


def test_split_name_and_price():
    assert split_name_and_price("木耳拌苦菊5元") == ("木耳拌苦菊", 5.0)
    assert split_name_and_price("酱牛肉15元") == ("酱牛肉", 15.0)
    assert split_name_and_price("面条/饺子6元") == ("面条/饺子", 6.0)
    assert split_name_and_price("香辣羊小腿") == ("香辣羊小腿", None)


def test_clarity_blank_cap_and_blur_ordering():
    blank = np.full((600, 800, 3), 255, dtype=np.uint8)
    assert score_image_clarity(blank).score <= 15.0

    # Synthetic crisp document with high-contrast text-like rectangles
    sharp = np.full((900, 1200, 3), 245, dtype=np.uint8)
    for y in range(60, 840, 48):
        for x in range(40, 1140, 180):
            cv2.rectangle(sharp, (x, y), (x + 120, y + 18), (25, 25, 25), -1)
    blurry = cv2.GaussianBlur(sharp, (15, 15), 5.0)
    assert score_image_clarity(sharp).score > score_image_clarity(blurry).score


def test_dhash_and_similarity():
    img = np.full((400, 400, 3), 240, dtype=np.uint8)
    cv2.rectangle(img, (40, 40), (220, 180), (30, 30, 30), -1)
    cv2.circle(img, (300, 280), 60, (80, 80, 80), -1)

    h1 = compute_dhash(img)
    h2 = compute_dhash(cv2.GaussianBlur(img, (3, 3), 0.8))
    assert dhash_hamming_distance(h1, h2) <= 5
    assert compute_visual_similarity(img, img) > 99.0
    assert len(compute_sha256(b"hello")) == 64


def test_diff_and_non_destructive_merge():
    canonical = [
        {"id": "d1", "day_of_week": 1, "category": "热菜", "name": "香辣羊小腿", "price_yuan": None, "needs_review": False},
        {"id": "d2", "day_of_week": 1, "category": "热菜", "name": "模糊菜品", "price_yuan": 5.0, "needs_review": True},
        {"id": "d3", "day_of_week": 2, "category": "热菜", "name": "酱龙骨", "price_yuan": None, "needs_review": False},
    ]
    candidate = [
        {"id": "d1", "day_of_week": 1, "category": "热菜", "name": "香辣羊小腿", "price_yuan": None, "needs_review": False},
        {"id": "d2", "day_of_week": 1, "category": "热菜", "name": "番茄炒蛋", "price_yuan": 5.0, "needs_review": False},
        {"id": None, "day_of_week": 1, "category": "主食", "name": "酥皮蛋挞", "price_yuan": None, "needs_review": False},
    ]
    diff = compute_dish_diff(canonical, candidate)
    assert diff.item_match_ratio > 0
    assert normalize_dish_name(" 香辣 羊小腿 ") == "香辣羊小腿"

    plan = non_destructive_merge(canonical, candidate)
    # d3 must NOT be deleted; d2 is a glare fill; 酥皮蛋挞 is inserted
    assert len(plan.to_insert) == 1
    assert plan.glare_fill_count == 1
    assert "d1" in plan.confirmed_ids


def test_real_cafeteria_photo_offline_ocr():
    assert REAL_PHOTO.is_file(), f"Missing real sample photo: {REAL_PHOTO}"
    img = cv2.imread(str(REAL_PHOTO))
    assert img is not None

    engine = get_ocr_engine()
    assert engine.is_ready()
    assert len(engine.model_files()) >= 3

    # Upper half = Lunch buffet sheet
    h, w = img.shape[:2]
    upper = img[int(h * 0.08):int(h * 0.49), int(w * 0.06):int(w * 0.86)]
    res = parse_menu_image(upper, "lunch", engine)
    assert res.ocr_confidence > 0.5
    assert len(res.parsed_dishes) >= 20
    assert res.title is not None and ("新华" in res.title or "餐单" in res.title)
