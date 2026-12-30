"""End-to-end API integration tests (isolated temp DATA_DIR & SQLite WAL)."""

from __future__ import annotations

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image, ImageDraw
import pytest

from app.config import clear_settings_cache
from app.db.database import clear_database_cache
from app.main import create_app


def _make_menu_png(seed_offset: int = 0) -> bytes:
    img = Image.new("RGB", (1000, 700), (250, 248, 244))
    draw = ImageDraw.Draw(img)
    for y in range(90, 620, 60):
        draw.line([(40, y), (960, y)], fill=(60, 60, 60), width=2)
    for x in range(40, 961, 150):
        draw.line([(x, 90), (x, 620)], fill=(60, 60, 60), width=2)
    # Add distinct contrast pattern based on seed_offset so SHA-256 & dHash differ when requested
    draw.rectangle([50 + seed_offset * 80, 110, 140 + seed_offset * 80, 170], fill=(30, 30, 30))
    draw.rectangle([200, 200 + (seed_offset % 3) * 40, 320, 250 + (seed_offset % 3) * 40], fill=(50, 50, 50))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DATA_DIR", str(tmp_path / "data"))
    clear_settings_cache()
    clear_database_cache()
    app = create_app()
    with TestClient(app) as c:
        yield c
    clear_settings_cache()
    clear_database_cache()


def test_health_and_demo_and_spa(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["dbReady"] is True
    assert body["ocrReady"] is True
    assert len(body["offlineModels"]) >= 3

    d = client.get("/api/menus/demo")
    assert d.status_code == 200
    assert d.json()["isDemo"] is True
    assert d.json()["slots"]["lunch"]["hasMenu"] is True

    # SPA index served at /
    spa = client.get("/")
    assert spa.status_code == 200
    assert "text/html" in spa.headers.get("content-type", "")


def test_full_contribution_lifecycle(client: TestClient, monkeypatch):
    monkeypatch.setenv("PUBLISH_THRESHOLD", "1")
    monkeypatch.setenv("MIN_DISHES_FOR_VALID_MENU", "0")
    # 1. Create User A & update profile
    u_res = client.post("/api/users/me")
    assert u_res.status_code == 200
    token_a = u_res.json()["clientToken"]
    headers_a = {"X-User-Token": token_a}

    p_res = client.patch(
        "/api/users/me",
        headers=headers_a,
        json={"nickname": "陈明", "avatarType": "preset", "avatarValue": "chef-blue"},
    )
    assert p_res.status_code == 200
    assert p_res.json()["user"]["nickname"] == "陈明"

    # 2. Analyze first photo for lunch
    img1 = _make_menu_png(0)
    a1 = client.post(
        "/api/submissions/analyze",
        headers=headers_a,
        data={"mealSlot": "lunch"},
        files={"file": ("menu1.png", img1, "image/png")},
    )
    assert a1.status_code == 200
    draft1 = a1.json()
    assert draft1["willUpgradeCanonical"] is True

    # 3. Confirm first upload (+50 points, unlocks first_upload_hero)
    c1 = client.post(
        f"/api/submissions/{draft1['draftId']}/confirm",
        headers=headers_a,
        json={
            "sheetTitle": "测试自助餐单",
            "dateRangeText": "12月21日--12月25日",
            "dishes": [
                {"dayOfWeek": 1, "category": "热菜", "name": "香辣羊小腿", "priceYuan": None},
                {"dayOfWeek": 1, "category": "热菜", "name": "反光遮挡格", "priceYuan": None, "needsReview": True, "reviewReason": "glare"},
            ],
        },
    )
    assert c1.status_code == 200
    assert c1.json()["canonicalUpgraded"] is True
    assert c1.json()["totalPointsAwarded"] >= 50
    assert any(b["code"] == "first_upload_hero" for b in c1.json()["newBadges"])

    # 4. Exact SHA-256 duplicate rejected with 409
    dup = client.post(
        "/api/submissions/analyze",
        headers=headers_a,
        data={"mealSlot": "lunch"},
        files={"file": ("menu1_copy.png", img1, "image/png")},
    )
    assert dup.status_code == 409
    assert dup.json()["code"] == "EXACT_DUPLICATE"

    # 5. Fetch week menu, toggle craving, and resolve glare dish via quick-edit
    wk = client.get("/api/menus/week", headers=headers_a).json()
    lunch_dishes = wk["slots"]["lunch"]["dishes"]
    assert len(lunch_dishes) == 2
    dish_id = lunch_dishes[0]["id"]
    glare_id = lunch_dishes[1]["id"]

    cr = client.post(f"/api/dishes/{dish_id}/crave", headers=headers_a)
    assert cr.status_code == 200
    assert cr.json()["cravingCount"] == 1
    assert cr.json()["userCraved"] is True

    qe = client.post(
        f"/api/dishes/{glare_id}/quick-edit",
        headers=headers_a,
        json={"name": "糖醋里脊", "priceYuan": 12.0},
    )
    assert qe.status_code == 200
    assert qe.json()["dish"]["name"] == "糖醋里脊"
    assert qe.json()["dish"]["needsReview"] is False
    assert qe.json()["pointsAwarded"] == 8

    # 6. Leaderboard reflects points & user
    lb = client.get("/api/leaderboard?scope=week", headers=headers_a)
    assert lb.status_code == 200
    assert lb.json()["entries"][0]["nickname"] == "陈明"
    assert lb.json()["myRank"]["rank"] == 1

    # 7. Upload path traversal blocked (never leaks SQLite header)
    trav = client.get("/uploads/%2e%2e/canteen.db")
    assert trav.status_code in (400, 404)
    assert b"SQLite format" not in trav.content
