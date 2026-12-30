# Project: 共享公司食堂菜单 H5 (Company Canteen Menu H5)

> **Status**: Active Implementation (Approved by User — Zero Further User Interviews)
> **Original Request**: `/home/antigravity/.agents/teamwork/ORIGINAL_REQUEST.md`
> **Approved Plan Reference**: `/home/antigravity/.agents/teamwork/orchestrator_1/IMPLEMENTATION_PLAN.md`
> **Real Menu Photo Fixture**: `/home/antigravity/upload/a14d4415-3ae2-433d-b7b7-1b29c6f00460/photo-20261224-113956-g0k4bz.jpg`
> **Clean Financial UI Prototype Reference**: `/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/ec3e0170-8640-403d-a612-b7a8148b589f/canteen_h5_style_preview.html`

---

## Architecture

### Core Principles (Non-Negotiable User Directives)
1. **Out-of-the-Box Full-Stack Single-Port Integration (零手动对接、开箱即用)**:
   - Frontend (`frontend/dist`), all REST APIs (`/api/*`), local 100% offline RapidOCR (`rapidocr-onnxruntime`, PP-OCRv4 ONNX bundled inside wheel, zero external API keys, zero internet downloads), SQLite WAL database (`/app/data/canteen.db`), and local image storage (`/app/data/uploads/{menus,avatars}/`) are served from **a single FastAPI + Uvicorn process on port `8080`** inside a single Docker container.
   - **100% Mainland China No-VPN Self-Hosted**: Zero Google Fonts, zero overseas CDNs (`unpkg`, `jsdelivr`, `cdnjs`, etc.), zero external HTTP requests at runtime.
   - Ready-to-import **Sealos China (`cloud.sealos.run`)** zero-config deployment package (`Dockerfile`, `docker-compose.yml`, `deploy/sealos-app.yaml`) and step-by-step Chinese guide `DEPLOY_CN.md`.
2. **Clean Financial / Institutional Visual Style (精简金融风)**:
   - Minimal pure white header `#FFFFFF` + `1px solid #E4E8F0` bottom border (NO gradients, NO glow decorations; keep only title, week/date switcher, search button, minimal top-right avatar/theme toggle, and compact Breakfast/Lunch/Dinner segmented control).
   - Light cloud-gray canvas `#F4F6F9`, pure white `1px`-bordered cards `#FFFFFF` (`#E4E8F0`).
   - Primary accent `#1B4F9C` (Financial Blue) with user-switchable `#0F2942` (Deep Ink Blue) theme option in top-right / profile settings.
   - Semantic tokens: Champagne gold price tags `#9A6B2F` on `#FBF6EC`, verified green `#157347` on `#EDF7F1`, glare/review amber `#B45309` on `#FEF7EC`, primary ink `#0F2942`, secondary slate `#5B6B82`.
   - Unified thin-line vector SVG icons (`stroke-width: 1.75`) across the entire site + `font-variant-numeric: tabular-nums`; **remove screenfuls of Emojis**.
3. **View 1 (`今日清单`) High-Density One-Screen Layout (`390×844`)**:
   - Compress vertical padding of top nav, segmented control, weekday strip, and underline view tabs.
   - Inside View 1 cards, use compact category headers + **2-column / flowing compact dish grid or refined compact chip layout** (each item cleanly displays dish name, optional compact champagne-gold price tag, and lightweight like/verify/glare indicator) so all categories and dishes of a typical meal fit as completely as possible within a single `390×844` mobile screen at a glance — avoiding tall single-dish-per-row lists requiring 3–4 screens of scrolling.
   - Clicking/tapping any dish opens/expands a lightweight detail/action popover or bottom sheet (full info, crave/like toggle, cross-verify, quick correction).

### Tech Stack
- **Backend**: Python 3.12 (`uv` `.venv` at `/home/antigravity/backend/.venv`), FastAPI, Uvicorn, Pydantic v2, `sqlite3` (WAL mode, `PRAGMA foreign_keys = ON`, `busy_timeout = 5000`), `opencv-python-headless`, `rapidocr-onnxruntime` (installed with `--no-deps` + explicit headless deps: `onnxruntime`, `pillow`, `numpy`, `pyclipper`, `shapely`, `pyyaml`, `tqdm`), `pytest`, `httpx`.
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS (`pnpm`), Vitest + React Testing Library.
- **E2E Testing**: Python Playwright `1.65.2` (reusing preinstalled `/opt/ms-playwright/chromium-1255`) + Pillow CJK synthetic menu fixture generator (`NotoSansCJK`) + real sample photo fixture.

---

## Code Layout (Exclusive Milestone Ownership)

```text
/home/antigravity/
├── PROJECT.md                          # Project Orchestrator (this file)
├── TEST_INFRA.md                       # E2E Testing Orchestrator
├── TEST_READY.md                       # E2E Testing Orchestrator
├── .gitignore                          # M3 (or M1 baseline)
├── backend/
│   ├── pyproject.toml                  # M1
│   ├── .venv/                          # M1 (shared Python 3.12 env for M1, M2, M3, M5)
│   ├── app/
│   │   ├── __init__.py                 # M1
│   │   ├── config.py                   # M1 (PORT=8080, DATA_DIR, limits, weights)
│   │   ├── schemas.py                  # M1 (frozen Pydantic v2 API/domain models)
│   │   ├── db/                         # M1 (database.py, migrations.sql, repositories.py)
│   │   ├── storage/                    # M1 (image_store.py — EXIF orient, WebP norm, safe paths)
│   │   ├── vision/                     # M2
│   │   │   ├── __init__.py
│   │   │   ├── clarity.py              # 5-dim clarity scoring (0-100) + blank cap <=15
│   │   │   ├── matcher.py              # SHA-256 + 64-bit dHash (<=5) + 64x64 NCC
│   │   │   ├── ocr_engine.py           # 100% offline RapidOCR PP-OCRv4 singleton
│   │   │   ├── table_parser.py         # Crop + Hough deskew + 2x upscale + 6-col K-Means + price regex + glare flags
│   │   │   └── menu_diff.py            # Normalized Chinese Levenshtein diff & non-destructive merge
│   │   ├── services/                   # M3 (user_service, menu_service, submission_service, leaderboard_service, demo_service)
│   │   ├── routes/                     # M3 (health, users, menus, submissions, dishes, leaderboard)
│   │   └── main.py                     # M3 (FastAPI app factory, /api/*, /uploads/*, frontend/dist SPA serving)
│   └── tests/
│       ├── unit/                       # M1 (DB, schema, storage, week helpers)
│       ├── vision/                     # M2 (clarity, dHash, offline RapidOCR, real-photo regression, diff)
│       └── api/                        # M3 (all routes, atomic upgrade, rollback, anti-farming, badges, SPA serving)
├── frontend/                           # M4 (exclusive)
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── index.html                      # Zero external links/fonts
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── index.css                   # Clean Financial design tokens & theme variables
│       ├── types/                      # TypeScript types matching backend/app/schemas.py
│       ├── api/                        # Typed client + local X-User-Token persistence
│       ├── hooks/                      # useProfile, useWeekMenu, useSwipeViews, useThemeAccent
│       ├── components/
│       │   ├── icons/                  # Unified thin-line SVG icon set (no emojis)
│       │   ├── layout/                 # MobileShell, TopBar, WeekdayStrip, ViewTabs, BottomNav, Toast
│       │   ├── menu/                   # SwipeDeck, DailyCompactView, WeeklyMatrixView, PhotoProofView, HotFilterView, DishActionSheet, EmptySofaState, PosterModal
│       │   ├── upload/                 # UploadStudio, RegionCropper, ClarityCard, CurtainCompare, ProofreadGrid, RewardModal
│       │   ├── leaderboard/            # LeaderboardView, Podium, BadgeWall, ActivityFeed
│       │   └── profile/                # ProfileDrawer, AvatarCropper, SvgAvatarPresets, InitialsBadgeBuilder
│       └── __tests__/                  # Vitest + RTL unit/component tests
├── e2e/                                # E2E Testing Track (exclusive)
│   ├── pytest.ini
│   ├── conftest.py                     # Isolated server launcher on ephemeral port + mobile 390x844 Playwright fixture
│   ├── fixtures/                       # Dynamic CJK menu PNG generator + real-photo helpers
│   └── tests/                          # test_tier1_features.py, test_tier2_boundaries.py, test_tier3_combinations.py, test_tier4_workloads.py, test_tier5_adversarial.py
├── deploy/
│   └── sealos-app.yaml                 # M3
├── Dockerfile                          # M3
├── docker-compose.yml                  # M3
├── DEPLOY_CN.md                        # M3
└── data/                               # Runtime SQLite & uploads (gitignored)
```

---

## Feature Inventory

Every feature from `ORIGINAL_REQUEST.md`, `IMPLEMENTATION_PLAN.md`, and the 3 Final Approved User Directives is mapped to its implementing and verifying milestones:

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| F1 | ISO Week & Workweek Model | `YYYY-Www` (`Asia/Shanghai`), Mon–Fri workdays, week prev/next navigation, weekend fallback recap/Monday countdown | M1, M3, M4 | ORIGINAL_REQUEST, PLAN |
| F2 | 3 Independent Meal Slots | `breakfast`, `lunch`, `dinner` independent canonical photo, clarity score, history, dishes, revisions | M1, M3, M4 | ORIGINAL_REQUEST, PLAN |
| F3 | Clean Financial Style + Accent Toggle | Pure white `#FFFFFF` 1px header (no gradients/glows), `#F4F6F9` canvas, `#1B4F9C` / switchable `#0F2942`, `#9A6B2F` price, `#157347` verified, `#B45309` glare, thin-line SVG icons, `tabular-nums`, zero emojis | M4 | Final Directive #2 |
| F4 | View 1 High-Density One-Screen Layout (`390×844`) | Compact top nav/weekday strip + compact category headers + 2-column/flowing compact dish grid/chips with price & verify/like indicator; tap opens detail/like/edit sheet; fits typical meal in ~1 screen | M4 | Final Directive #3 |
| F5 | 4 Swipeable Views + Edge Guard | Left/right swipe (`24px` edge guard, axis-lock, `data-swipe-ignore`) + underline tabs: ① 今日清单 ② 周表总览 ③ 原图拉帘核对 ④ 热榜筛选 | M4 | ORIGINAL_REQUEST, PLAN |
| F6 | View 2: 6-Column Weekly Matrix | 1:1 digitized 6-column table (`品种 × 周一~周五`), today `#EFF5FC` highlight, tap any cell to inspect/like/correct | M4 | ORIGINAL_REQUEST, PLAN |
| F7 | View 3: Original Photo Proof & Curtain Compare | Pinch/zoom/pan canonical photo + 5-axis tabular-nums clarity breakdown + version history drawer + 1-tap incomplete-photo rollback + synchronized structured dishes | M3, M4 | ORIGINAL_REQUEST, PLAN |
| F8 | View 4: Hot Ranking, Filter, Copy & Local Poster | Today's Top Cravings heatbar, cross-week keyword search, category & glare-review filters, plain-text copy, local Canvas Clean Financial poster PNG | M3, M4 | PLAN |
| F9 | Empty "抢沙发" State & Isolated Demo Mode | Missing meal slot shows `+50分` "抢沙发 · 周一抢鲜官虚位以待" card + subtle watermarked demo preview (`GET /api/menus/demo`), never pollutes real DB/points | M3, M4 | ORIGINAL_REQUEST, PLAN |
| F10 | Multi-Table Region Cropper & Upload | Built-in visual cropper (全图 / 上半张·午餐 / 下半张·晚餐 / 自由四角) + `<900px` resolution tip + EXIF orient + format/size validation | M1, M2, M4 | ORIGINAL_REQUEST, PLAN |
| F11 | 100% Offline RapidOCR (PP-OCRv4 ONNX) | Local CPU RapidOCR with bundled `.onnx` models, tuned params (`use_cls=False, det_limit_side_len=1280, det_box_thresh=0.3, text_score=0.3`), zero network calls | M2 | Final Directive #1, PLAN |
| F12 | 6-Column K-Means Table Parser, Price Split & Glare Flagging | Hough deskew + 2× bicubic upscale (`<1400px`, no aggressive CLAHE) + title/date/meal extraction + 6-col K-Means + merged category inheritance + `(\d+)元` price split + `needs_review` (`glare`/`low_confidence`/`empty_cell`) | M2 | ORIGINAL_REQUEST, PLAN |
| F13 | 5-Dimension Clarity Scoring Engine | Objective 0–100 score: resolution (20%), Laplacian variance (35%), zero-sum Sobel (15%), contrast `P98-P02` (15%), glare/exposure (15%); blank/solid cap `<= 15` | M2 | ORIGINAL_REQUEST, PLAN |
| F14 | SHA-256 Exact & 64-bit dHash Anti-Farming | Exact SHA-256 rejected (`409`); dHash Hamming distance `<= 5` flagged as near-duplicate (0 upload points, still allows text verification) | M1, M2, M3 | ORIGINAL_REQUEST, PLAN |
| F15 | Non-Destructive Canonical Upgrade & History Rollback | Higher clarity upgrades canonical image atomically WITHOUT overwriting human-verified dishes; diffs shown for review; history rollback marks incomplete photos | M2, M3, M4 | ORIGINAL_REQUEST, PLAN |
| F16 | 10-Second Proofread Grid & Glare Blind-Spot Fill | Amber-highlighted glare/low-conf cells prioritized at top; curtain/side-by-side compare against canonical; dish-level diff (`added/modified/removed/confirmed/glare_filled`); `+8分/格` glare fill bonus | M2, M3, M4 | ORIGINAL_REQUEST, PLAN |
| F17 | Craving Votes ("想吃") & Community Confirmations | Toggleable 1-vote-per-user/device craving counter + Today Top 3 + per-dish `confirm_count` (`N人已核对`) + revision audit log | M1, M3, M4 | PLAN |
| F18 | Login-Free Local Profile (Nickname + 3-Mode Avatar) | Auto-persisted `X-User-Token` (no cross-device recovery code); nickname (2–16 chars) + 3 avatar modes (photo upload & WebP 256×256 crop, thin-line SVG presets, initials/color badge) | M1, M3, M4 | ORIGINAL_REQUEST, PLAN |
| F19 | Tiered Points Ledger, Dual Leaderboards & 6 Badges | Non-deductible idempotent ledger (+50 first, +30 upgrade, +10 >=90, +15 compare, +8 glare fill, +5 edit capped +40/sheet, whitespace no-op, +10 daily confirm), Weekly/All-Time podium, My Rank bar, 6 badges (`周一抢鲜官`/`高清猎手`/`双图验证官`/`破雾之眼`/`火眼校对师`/`食堂守护者`), live feed | M3, M4 | ORIGINAL_REQUEST, PLAN |
| F20 | Single-Port `8080` App, Zero External Requests & Sealos CN Deploy | FastAPI serves built `frontend/dist` + `/api/*` + `/uploads/*` on port `8080`; `Dockerfile` (headless RapidOCR), `docker-compose.yml`, `deploy/sealos-app.yaml`, `DEPLOY_CN.md`; Playwright zero-external-request verification | M3, M5 | Final Directive #1, PLAN |

---

## Milestones

| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Backend Core, SQLite WAL Schema, Local Storage & Frozen Contracts | `backend/pyproject.toml`, `.venv`, `backend/app/{config,schemas,db/**,storage/**}`, `backend/tests/unit/**` | none | IN_PROGRESS (`fa09de82e442bfb4f6c2c1d7ad98e22f`) |
| M2 | Vision, Clarity Scoring, dHash, Offline RapidOCR & 6-Col/Glare Parser | `backend/app/vision/**`, `backend/tests/vision/**` (incl. real-photo offline regression) | M1 | PENDING |
| M3 | FastAPI Services, Routes, Atomic Transactions, SPA Hosting & Sealos Packaging | `backend/app/{services/**,routes/**,main.py}`, `backend/tests/api/**`, `Dockerfile`, `docker-compose.yml`, `deploy/sealos-app.yaml`, `DEPLOY_CN.md` | M1, M2 | PENDING |
| M4 | Clean Financial Mobile H5 Frontend (High-Density View 1, 4 Views, Zero External Links) | `frontend/**` (Vitest + production `pnpm build`) | M1 | IN_PROGRESS (`e6776cd0d859ba875446c2d45e8144fd`) |
| E2E | Independent Black-Box E2E Testing Track (Tiers 1–4 Suite + Infra) | `e2e/**`, `TEST_INFRA.md`, `TEST_READY.md` | M1 | IN_PROGRESS (`21829e8373eb3da202cff536b9162a9c`) |
| M5 | Final Milestone: Single-Port `8080` Integration, Tiers 1–4 100% Pass & Tier 5 Adversarial Hardening | Whole project integration, Tiers 1–4 pass, Tier 5 adversarial loop, final audit | M3, M4, E2E | PENDING |

---

## Interface Contracts (Frozen Single Source of Truth)

### 1. Auth & Identity Header
- Every mutating or personalized API request sends `X-User-Token: <uuid-or-random-token>` (frontend generates and persists in `localStorage` under `canteen_user_token`).
- `POST /api/users/me`: Creates or returns the user associated with `X-User-Token` (if missing header, generates a new token and returns `{ user, clientToken }`).
- `PATCH /api/users/me`: Body `{ nickname?: string (2..16 chars), avatarType?: "preset"|"upload"|"badge", avatarValue?: string }`.
- `POST /api/users/me/avatar`: `multipart/form-data` with `file` (JPG/PNG/WebP `<=5MB`), optionally `cropBox` JSON `{x,y,w,h}`; validates via Pillow pixel decode, outputs `256×256` WebP under `DATA_DIR/uploads/avatars/<uuid>.webp`, updates `avatar_type="upload"`, `avatar_value="/uploads/avatars/<uuid>.webp"`, returns `{ user }`.

### 2. Core Data Types (JSON CamelCase on API Wire)
- `MealSlot`: `"breakfast" | "lunch" | "dinner"`
- `WeekKey`: `"YYYY-Www"` (ISO-8601 week in `Asia/Shanghai`, e.g., `"2026-W52"`)
- `ClarityBreakdown`: `{ resolution: number, sharpness: number, gradient: number, contrast: number, exposure: number, glareRatio: number, tips: string[] }`
- `ClarityGrade`: `"ultra" | "hd" | "fair" | "blurry"` (`>=85 ultra`, `>=70 hd`, `>=55 fair`, `<55 blurry`)
- `DishItemDTO`:
  ```json
  {
    "id": "uuid",
    "weekKey": "2026-W52",
    "mealSlot": "dinner",
    "dayOfWeek": 1,
    "category": "凉菜",
    "name": "木耳拌苦菊",
    "priceYuan": 5.0,
    "tags": [],
    "sortOrder": 0,
    "ocrConfidence": 0.88,
    "needsReview": false,
    "reviewReason": null,
    "confirmCount": 2,
    "cravingCount": 4,
    "userCraved": false,
    "sourceSubmissionId": "uuid",
    "lastEditorNickname": "小陈",
    "updatedAt": "2026-12-24T04:00:00Z"
  }
  ```
- `SubmissionSummaryDTO`:
  ```json
  {
    "id": "uuid",
    "weekKey": "2026-W52",
    "mealSlot": "lunch",
    "status": "confirmed",
    "uploader": { "id": "uuid", "nickname": "小王", "avatarType": "preset", "avatarValue": "chef-blue" },
    "originalUrl": "/uploads/menus/...",
    "croppedUrl": "/uploads/menus/...",
    "thumbUrl": "/uploads/menus/...",
    "width": 1180,
    "height": 910,
    "clarityScore": 86.4,
    "clarityGrade": "ultra",
    "clarityBreakdown": { "resolution": 80, "sharpness": 90, "gradient": 85, "contrast": 88, "exposure": 87, "glareRatio": 0.02, "tips": [] },
    "ocrConfidence": 0.81,
    "parsedTitle": "2026年新华保险大厦自助餐单",
    "parsedDateRange": "12月21日--12月25日",
    "isCanonical": true,
    "isMarkedIncomplete": false,
    "pointsAwarded": 50,
    "createdAt": "2026-12-24T04:00:00Z",
    "confirmedAt": "2026-12-24T04:01:00Z"
  }
  ```

### 3. REST API Endpoints
- `GET /api/health` → `{ status: "ok", dbReady: true, ocrReady: true, offlineModels: [...], serverTime: "...", currentWeekKey: "YYYY-Www", currentDayOfWeek: 1..7, suggestedMealSlot: "breakfast"|"lunch"|"dinner" }`
- `POST /api/users/me` / `PATCH /api/users/me` / `POST /api/users/me/avatar`
- `GET /api/menus/week?weekKey=YYYY-Www` →
  ```json
  {
    "weekKey": "2026-W52",
    "weekStartDate": "2026-12-21",
    "weekEndDate": "2026-12-25",
    "label": "12/21–12/25",
    "isCurrentWeek": true,
    "todayDayOfWeek": 4,
    "isWeekend": false,
    "suggestedMealSlot": "lunch",
    "slots": {
      "breakfast": { "mealSlot": "breakfast", "hasMenu": false, "sheetTitle": null, "dateRangeText": null, "canonicalSubmission": null, "submissionCount": 0, "glarePendingCount": 0, "dishes": [], "topCravingsToday": [] },
      "lunch": { ... },
      "dinner": { ... }
    },
    "recentRevisions": []
  }
  ```
- `GET /api/menus/demo` → Same shape as `/api/menus/week` with `"isDemo": true` and realistic sample menu data for all 3 slots (breakfast/lunch/dinner, never persisted to real tables).
- `GET /api/menus/{weekKey}/{mealSlot}/submissions` → `{ weekKey, mealSlot, submissions: SubmissionSummaryDTO[] }` (confirmed submissions ordered by `isCanonical DESC, clarityScore DESC, createdAt ASC`).
- `POST /api/submissions/analyze` → `multipart/form-data`:
  - `file` (required image JPG/PNG/WebP `<=15MB`, `>=300×300px`), `weekKey` (optional, default current week), `mealSlot` (`breakfast|lunch|dinner`), `cropBox` (optional JSON `{"x":0,"y":0,"w":1,"h":1}` normalized `0..1`).
  - Validates exact SHA-256 duplicate against confirmed submissions in `(weekKey, mealSlot)` → returns HTTP `409` `{ detail: "该照片已上传过，无需重复上传", code: "EXACT_DUPLICATE", existingSubmissionId }`.
  - Runs EXIF orient, optional crop, 64-bit dHash check (`hamming <= 5` → sets `duplicateWarning: { type: "near_duplicate", matchedSubmissionId, hammingDistance, message }`), 5-dim clarity scoring, offline RapidOCR + 6-col K-Means table parsing + price split + glare flagging, visual match + item diff against current canonical dishes.
  - Persists `draft` row and returns:
    ```json
    {
      "draftId": "uuid",
      "weekKey": "2026-W52",
      "mealSlot": "lunch",
      "submission": { ... },
      "duplicateWarning": null,
      "lowResTip": null,
      "willUpgradeCanonical": true,
      "currentCanonical": null,
      "visualMatchScore": 0.0,
      "parsedDishes": [ { "tempId": "d1", "dayOfWeek": 1, "category": "热菜", "name": "香辣羊小腿", "priceYuan": null, "ocrConfidence": 0.82, "needsReview": false, "reviewReason": null, "tags": [] } ],
      "glareCells": [ { "dayOfWeek": 1, "category": "小吃", "reason": "glare", "ocrConfidence": 0.45 } ],
      "diffSummary": { "added": [], "modified": [], "removed": [], "confirmed": [], "glareFilled": [] }
    }
    ```
- `POST /api/submissions/{draftId}/confirm` → JSON body:
  ```json
  {
    "sheetTitle": "2026年新华保险大厦自助餐单",
    "dateRangeText": "12月21日--12月25日",
    "dishes": [ { "id": null, "dayOfWeek": 1, "category": "热菜", "name": "香辣羊小腿", "priceYuan": null, "tags": [], "needsReview": false, "reviewReason": null } ],
    "confirmedDishIds": ["uuid"],
    "applyDiffMode": "merge",
    "note": "修正反光格子"
  }
  ```
  - Executes inside a **single SQLite `BEGIN IMMEDIATE` transaction**:
    1. Re-verifies exact SHA-256 uniqueness (`409` if race occurred).
    2. Marks submission `confirmed`.
    3. If first confirmed submission for slot → `is_canonical = 1`, inserts all dishes, awards `+50` (`FIRST_UPLOAD`, unlocks `first_upload_hero` / `周一抢鲜官`).
    4. If existing canonical exists:
       - If `draft.clarity_score > canonical.clarity_score + 0.5` and NOT `near_duplicate`: upgrades `is_canonical = 1` (demoting previous canonical to `0`), **NON-DESTRUCTIVELY preserving human-verified dishes** while applying user-confirmed additions/modifications/glare-fills; awards `+30` (`CLARITY_UPGRADE`), plus `+10` if `clarity_score >= 90` (`ULTRA_HD_BONUS`, unlocks `hd_hunter` / `高清猎手`).
       - Otherwise keeps current canonical; if NOT `near_duplicate` awards `+15` (`COMPARE_UPLOAD`, unlocks `dual_verifier` / `双图验证官`).
       - Applies verified dish diffs (ignoring whitespace-only edits): `+8` per glare/review cell resolved (`GLARE_FILL`, unlocks `fog_breaker` / `破雾之眼`), `+5` per added/modified dish (`DISH_EDIT`, capped at `+40` per user per `(weekKey, mealSlot)`, unlocks `eagle_proofreader` / `火眼校对师`), `+10` for cross-verification (`CROSS_VERIFY`, max once per user per `(weekKey, mealSlot)` per day, cumulative unlocks `canteen_guardian` / `食堂守护者`).
    5. Inserts `menu_revisions`, `dish_confirmations`, idempotent `point_ledger`, and `user_badges`.
  - Returns `{ submission, canonicalUpgraded, previousClarityScore, pointsBreakdown: [{ reasonCode, label, points }], totalPointsAwarded, newBadges: [{ code, name, description }], user }`.
- `POST /api/menus/{weekKey}/{mealSlot}/canonical/{submissionId}` → JSON body `{ markPreviousIncomplete?: boolean, reason?: string }`. Atomically switches canonical to `submissionId`, optionally marks previous canonical `is_marked_incomplete = 1`, records `menu_revisions` (`action_type="canonical_rollback"`), returns `{ canonicalSubmission, submissions }`.
- `POST /api/dishes/{dishId}/crave` → Toggles user's craving vote on `dishId`, returns `{ dishId, cravingCount, userCraved, topCravingsToday }`.
- `POST /api/dishes/{dishId}/quick-edit` → Lightweight direct edit/verify from View 1/2 dish popover (`{ name?, priceYuan?, category?, confirmOnly?: boolean }`), writes revision + awards eligible edit/confirm points (respecting caps & whitespace no-op), returns `{ dish, pointsAwarded, user }`.
- `GET /api/leaderboard?scope=week|all&weekKey=YYYY-Www` → `{ scope, weekKey, entries: [...], myRank: { rank, points, pointsToNextRank, entry }, recentActivities: [...] }`.
- `GET /uploads/{subpath}` → Safe static image serving with `Path.resolve()` containment check, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=31536000, immutable`.

### 4. Backend Vision Internal Contracts (M2 → M3)
- `app.vision.clarity.score_image_clarity(img_bgr: np.ndarray) -> ClarityResult`
- `app.vision.matcher.compute_sha256(raw_bytes: bytes) -> str`
- `app.vision.matcher.compute_dhash(img_bgr: np.ndarray) -> str` (16-char hex)
- `app.vision.matcher.dhash_hamming_distance(h1: str, h2: str) -> int`
- `app.vision.matcher.compute_visual_similarity(img1_bgr: np.ndarray, img2_bgr: np.ndarray) -> float` (`0..100`)
- `app.vision.ocr_engine.get_ocr_engine() -> OfflineRapidOcrEngine` (methods: `is_ready() -> bool`, `model_files() -> list[str]`, `recognize(img_bgr: np.ndarray) -> list[OcrBox]`)
- `app.vision.table_parser.parse_menu_image(img_bgr: np.ndarray, meal_slot: str, ocr_engine: OfflineRapidOcrEngine) -> ParsedMenuResult`
- `app.vision.menu_diff.compute_dish_diff(canonical_dishes: list[dict], candidate_dishes: list[dict]) -> DiffResult`
- `app.vision.menu_diff.non_destructive_merge(canonical_dishes: list[dict], confirmed_dishes: list[dict]) -> MergePlan`
