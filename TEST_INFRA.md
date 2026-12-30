# E2E Testing Infrastructure Blueprint (`TEST_INFRA.md`)

> **Project**: 共享公司食堂菜单 H5 (Company Canteen Menu H5)
> **Testing Paradigm**: 100% Genuine, Opaque-Box, Requirement-Driven E2E (Zero backend imports, zero mocked APIs, zero external network access)
> **Scope**: Independent E2E Suite (`e2e/**`) covering Tiers 1–4 across all 20 features (`F1`–`F20`) and all 3 Final User Directives.

---

## 1. Prerequisites & Exact Runner Binary

### Isolated E2E Virtual Environment (`e2e/.venv`)
- **Runner Binary (ALWAYS USE THIS)**:
  ```bash
  /home/antigravity/e2e/.venv/bin/pytest
  ```
- **CRITICAL WARNING**: **NEVER** invoke bare `pytest` on `$PATH` (`/opt/pipx/bin/pytest`). That pipx venv is isolated and lacks `playwright`, `PIL`, and `httpx`.
- **How `e2e/.venv` is built** (inherits pyenv 3.12.16's preinstalled `playwright==1.65.2` + `pillow==13.0.0` with zero Playwright version drift and zero browser downloads):
  ```bash
  uv venv --python /opt/pyenv/versions/3.12.16/bin/python3 --system-site-packages /home/antigravity/e2e/.venv
  uv pip install --python /home/antigravity/e2e/.venv/bin/python pytest httpx
  ```
- **Preinstalled Playwright Browsers**:
  - `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright` (automatically defaulted in `e2e/conftest.py`).
  - Uses preinstalled `chromium-1255` (`Google Chrome for Testing 159.0.8154.6`) with hardened flags `args=["--no-sandbox", "--disable-dev-shm-usage"]`.
- **SUT Runtime Preconditions (for M5 Full Integration)**:
  - Backend venv: `/home/antigravity/backend/.venv/bin/python` (overrideable via `E2E_BACKEND_PYTHON`).
  - Built frontend SPA bundle: `/home/antigravity/frontend/dist/index.html` (overrideable via `E2E_FRONTEND_DIST_DIR`).

---

## 2. `ManagedServer` Isolation & Lifecycle (`e2e/conftest.py`)

`ManagedServer` launches the real FastAPI + Uvicorn server as a decoupled black-box subprocess:
- **Ephemeral TCP Port**: Allocated dynamically via `socket.bind(("127.0.0.1", 0))`.
- **Isolated Runtime Storage**: Each session (`e2e_server`) or isolated test (`fresh_server`) gets a dedicated temporary `DATA_DIR` (`canteen.db` SQLite WAL + `uploads/{menus,avatars}/`).
- **File-Backed Process Logging**: Stdout/stderr redirect to `DATA_DIR/uvicorn.log` (never an unread `subprocess.PIPE`, avoiding 64KB pipe deadlocks under Tier 4 concurrency tests). On early exit or readiness timeout, the tail of `uvicorn.log` is surfaced immediately.
- **Process-Group Cleanup**: Spawned with `start_new_session=True`; torn down via `os.killpg(pgid, SIGTERM)` (10s graceful WAL close window, fallback `SIGKILL`) and waits for port release.
- **Readiness Gate (`GET /api/health`)**: Polls up to `45s` (`E2E_STARTUP_TIMEOUT`), failing fast if Uvicorn exits early, and accepts readiness **only** when `status == "ok"`, `dbReady is True`, and `ocrReady is True`.
- **Environment Sync**: Injects `PORT`, `DATA_DIR`, `TZ=Asia/Shanghai`, `PYTHONUNBUFFERED=1`, and `FRONTEND_DIST_DIR`.
- **Same-Port & Same-`DATA_DIR` Restart (`restart()`)**: Stops and relaunches Uvicorn on the exact same TCP port and `DATA_DIR` so Tier 3 persistence tests verify SQLite WAL rows, `/uploads/*` files, AND browser `localStorage['canteen_user_token']` continuity on the same origin.
- **External Target Override (`E2E_BASE_URL`)**: Set `E2E_BASE_URL=http://127.0.0.1:8080` to run against an already-running single-port server or Docker container (set `E2E_EXTERNAL_ONLY=1` to skip `@pytest.mark.restart` tests).

---

## 3. Dual-Layer Zero-External-Request Enforcement

Mobile Playwright tests run at `390×844`, `has_touch=True`, `is_mobile=True`, `device_scale_factor=2`, `locale="zh-CN"`, `timezone_id="Asia/Shanghai"`.

To strictly verify 100% Mainland China no-VPN compliance (Final User Directive #1), every `mobile_context_factory` context enforces a **dual-layer guard** allowing **ONLY** `127.0.0.1`, `localhost`, `::1`, `data:`, `blob:`, and `about:`:
1. **Layer 1 (`context.route`)**: Immediately aborts any disallowed external request (`fonts.googleapis.com`, `unpkg.com`, `cdn.jsdelivr.net`, etc.) with `blockedbyclient` and records the offending URL.
2. **Layer 2 (`page.on("request")`)**: Passively observes all page/popup requests (including WebSockets) and records any disallowed URL.
3. **Mandatory Teardown Assertion**: Every mobile UI test automatically fails on teardown if `external_requests` is non-empty (plus `tracker.assert_clean()` asserts zero uncaught `pageerror` and zero `console.error`).

---

## 4. Dynamic CJK Synthetic Fixture Engine & Real Photo Fixture (`e2e/fixtures/menu_images.py`)

Pure Python stdlib + Pillow (`PIL`, zero `backend.app` imports, zero Pillow 13 deprecation warnings):
- **CJK Font**: `/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc` (`index=2`, Simplified Chinese `SC`) and `NotoSansCJK-Bold.ttc` (`index=2`), fallback `/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc` (`index=0`).
- **Indoor Paper Palette**: `RGB(218, 216, 210)` matching photographed indoor paper (zero `V > 245` overexposure false penalties).
- **Camera-Framing dHash Separation**:
  - `generate_crisp_menu(...)`: `1600×1100` straight-on high-sharpness 6-column table (`breakfast` / `lunch` / `dinner`), supports `variant_tag`.
  - `generate_blurred_phone_menu(...)`: Asymmetric wall margin + `1.8°` tilt + downscale `900×630` + `GaussianBlur` + JPEG q=55 (`dHash > 5` from crisp; massive sharpness gap for reliable canonical upgrades).
  - `generate_glare_menu(...)`: Opposite wall framing + bright `(255, 255, 253)` specular glare band over target rows (`dHash > 5` from crisp); returns `(jpeg_bytes, occluded_cells)`.
  - `generate_dark_underexposed_menu(...)`: Underexposed dark photo (`brightness=0.32`).
  - `generate_exif_rotated_menu(...)`: Raw `1100×1600` JPEG with EXIF Orientation `6` or `8` (normalizes to `1600×1100`).
  - `generate_wechat_near_duplicate(...)`: `0.85×` + JPEG q=70 re-encoding (different SHA-256, 64-bit `dHash <= 5` across LANCZOS/BILINEAR/BOX).
  - `generate_blank_image`, `generate_tiny_image`, `generate_corrupt_image_bytes`, `generate_avatar_image`, `generate_oversized_payload`, `compute_dhash_reference`, `dhash_hamming`, `write_fixture`.
- **Real Sample Menu Photo Fixture**:
  - Path: `/home/antigravity/upload/a14d4415-3ae2-433d-b7b7-1b29c6f00460/photo-20261224-113956-g0k4bz.jpg` (`768×1024` JPEG).
  - `REAL_LUNCH_CROP_BOX = {"x": 0.12, "y": 0.11, "w": 0.68, "h": 0.39}` (`522×399 px`).
  - `REAL_DINNER_CROP_BOX = {"x": 0.14, "y": 0.60, "w": 0.68, "h": 0.33}` (`522×338 px`).

---

## 5. Complete 4-Tier Test Inventory & Traceability Matrix (`F1`–`F20` + 3 Directives)

| Suite File | Marker | Scope & Covered Features / Directives |
|---|---|---|
| `e2e/tests/test_infra_selfcheck.py` | `selfcheck` | Pre-M3/M4 harness live check: real photo & crop boxes, all synthetic CJK fixtures + dHash separation + EXIF 6/8 + zero Pillow warnings, Playwright `390×844` touch + dual-layer zero-external-request guard (positive & negative). |
| `e2e/tests/test_tier1_features.py` | `tier1` | **Directive #1–#3, F1–F20**: `/api/health` offline models + SPA HTML check; 3-mode avatar & profile (`F18`); 3 independent meal slots & `+50` first upload & DTO contracts & `/uploads/*` headers (`F1, F2, F19, F20`); offline RapidOCR dinner price split vs lunch buffet (`F11, F12`); clarity scoring & glare signals (`F10, F13`); cravings, quick-edit, dual leaderboards, isolated demo (`F9, F16, F17, F19`); `390×844` Clean Financial header audit + `#1B4F9C`↔`#0F2942` toggle + **View 1 high-density one-screen audit** (`F3, F4, F9`); 4 swipeable views (`今日清单`/`周表总览`/`原图核对`/`热榜筛选`) + UI upload/proofread/publish (`F5–F8, F10, F16, F18, F19`). |
| `e2e/tests/test_tier2_boundaries.py` | `tier2` | **F1, F2, F5, F6, F10, F13–F20**: Exact SHA-256 `409` & WeChat dHash near-dup (`F14`); corrupt/tiny/exact-300/oversized/bad-crop validation (`F10, F18`); EXIF 6 & 8 normalization (`F10, F11`); blank clarity cap `<=15`, crisp>dark/blur ranking, `<=0.5` non-upgrade (`F13, F15`); whitespace-only=`0`, `+40` edit cap, daily cross-verify cap, double-confirm safety (`F16, F17, F19`); nickname length `0/1/2/16/17`, ISO year-boundary `2026-W53`/`2027-W01` (`F1, F18`); `/uploads/*` path traversal blocked & stored XSS escaped in API+DOM (`F20`); `24px` left-edge guard, `data-swipe-ignore`, zero horizontal overflow (`F5, F6`). |
| `e2e/tests/test_tier3_combinations.py` | `tier3` | **F3–F8, F10–F12, F15–F20**: Non-destructive canonical upgrade preserving human edits + glare blind-spot fill (`+8`/cell, `破雾之眼`) + incomplete-photo rollback preserving points (`F15, F16, F19`); real canteen photo multi-table crop for Lunch & Dinner with `(\d+)元` prices (`F10–F12`); cross-view UI sync, curtain `[data-swipe-ignore]`, search/copy/local Canvas poster, reload persistence (`F3–F8, F17`); same-port & same-`DATA_DIR` `restart()` persistence across SQLite WAL + `/uploads/*` + `localStorage` (`F18, F20`, `@pytest.mark.restart`). |
| `e2e/tests/test_tier4_workloads.py` | `tier4` | **Directive #1–#3, F1–F20**: Multi-colleague Mon–Fri full collaborative workflow (`A` sofa → `B` upgrade+glare fill → `C` WeChat near-dup+verify → `D` rollback → cravings → dual leaderboards → 4-view UI); SQLite WAL concurrency stress (8-way distinct upload → 1 canonical, 6-way exact-dup race → 1 winner + 409s, 12-way crave → exact 12); dense 5-day 3-slot scale, API latency budgets, View 1 density under full load, exhaustive zero-external-request walkthrough. |

---

## 6. Exact Run Commands

Run from `/home/antigravity`:

### Pre-M3/M4 Self-Verification (Runnable Immediately)
```bash
# 1. Verify full test collection with zero syntax/import errors
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright /home/antigravity/e2e/.venv/bin/pytest -c /home/antigravity/e2e/pytest.ini --collect-only -q

# 2. Run live harness, fixture & zero-external-request self-checks
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright /home/antigravity/e2e/.venv/bin/pytest -c /home/antigravity/e2e/pytest.ini -m selfcheck -v

# 3. Verify 100% opaque-box compliance (zero backend imports)
grep -rnE "from backend|import backend|from app\.|import app\." /home/antigravity/e2e/ || echo "CLEAN: zero backend imports"
```

### M5 Full Integration (After M3 Backend + M4 `frontend/dist` Are Ready)
```bash
# 1. Full Tiers 1-4 suite with isolated ManagedServer (recommended default)
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright /home/antigravity/e2e/.venv/bin/pytest -c /home/antigravity/e2e/pytest.ini -m "tier1 or tier2 or tier3 or tier4" -v

# 2. Against an already-running single-port 8080 server or Docker container
E2E_BASE_URL=http://127.0.0.1:8080 E2E_EXTERNAL_ONLY=1 PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright /home/antigravity/e2e/.venv/bin/pytest -c /home/antigravity/e2e/pytest.ini -m "not restart and not selfcheck" -v

# 3. Run API-only or UI-only subsets
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright /home/antigravity/e2e/.venv/bin/pytest -c /home/antigravity/e2e/pytest.ini -m "api and not selfcheck" -v
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright /home/antigravity/e2e/.venv/bin/pytest -c /home/antigravity/e2e/pytest.ini -m "ui" -v
```
