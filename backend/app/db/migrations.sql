-- 1. users
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    client_token TEXT NOT NULL UNIQUE,
    nickname TEXT NOT NULL CHECK (length(trim(nickname)) >= 1),
    avatar_type TEXT NOT NULL DEFAULT 'preset' CHECK (avatar_type IN ('preset', 'upload', 'badge')),
    avatar_value TEXT NOT NULL DEFAULT 'chef-blue',
    total_points INTEGER NOT NULL DEFAULT 0 CHECK (total_points >= 0),
    uploads_count INTEGER NOT NULL DEFAULT 0 CHECK (uploads_count >= 0),
    canonical_wins INTEGER NOT NULL DEFAULT 0 CHECK (canonical_wins >= 0),
    glare_fills_count INTEGER NOT NULL DEFAULT 0 CHECK (glare_fills_count >= 0),
    corrections_count INTEGER NOT NULL DEFAULT 0 CHECK (corrections_count >= 0),
    verifications_count INTEGER NOT NULL DEFAULT 0 CHECK (verifications_count >= 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- 2. photo_submissions (created before menu_slots so menu_slots.canonical_submission_id FK has zero circularity)
CREATE TABLE IF NOT EXISTS photo_submissions (
    id TEXT PRIMARY KEY,
    week_key TEXT NOT NULL,
    meal_slot TEXT NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner')),
    user_id TEXT NOT NULL REFERENCES users(id),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed')),
    original_path TEXT NOT NULL,
    cropped_path TEXT NOT NULL,
    thumb_path TEXT NOT NULL,
    crop_box_json TEXT NULL,
    sha256 TEXT NOT NULL,
    dhash TEXT NOT NULL,
    is_near_duplicate INTEGER NOT NULL DEFAULT 0 CHECK (is_near_duplicate IN (0, 1)),
    duplicate_of_submission_id TEXT NULL REFERENCES photo_submissions(id) ON DELETE SET NULL,
    dhash_distance INTEGER NULL CHECK (dhash_distance IS NULL OR dhash_distance >= 0),
    width INTEGER NOT NULL CHECK (width > 0),
    height INTEGER NOT NULL CHECK (height > 0),
    file_size INTEGER NOT NULL CHECK (file_size >= 0),
    clarity_score REAL NOT NULL DEFAULT 0.0 CHECK (clarity_score >= 0.0 AND clarity_score <= 100.0),
    clarity_breakdown_json TEXT NOT NULL DEFAULT '{}',
    clarity_grade TEXT NOT NULL DEFAULT 'blurry' CHECK (clarity_grade IN ('ultra', 'hd', 'fair', 'blurry')),
    ocr_confidence REAL NOT NULL DEFAULT 0.0 CHECK (ocr_confidence >= 0.0 AND ocr_confidence <= 1.0),
    parsed_title TEXT NULL,
    parsed_date_range TEXT NULL,
    parsed_items_json TEXT NOT NULL DEFAULT '[]',
    glare_cells_json TEXT NOT NULL DEFAULT '[]',
    visual_match_score REAL NOT NULL DEFAULT 0.0 CHECK (visual_match_score >= 0.0 AND visual_match_score <= 100.0),
    item_match_ratio REAL NOT NULL DEFAULT 0.0 CHECK (item_match_ratio >= 0.0 AND item_match_ratio <= 1.0),
    diff_summary_json TEXT NOT NULL DEFAULT '{}',
    is_canonical INTEGER NOT NULL DEFAULT 0 CHECK (is_canonical IN (0, 1)),
    is_marked_incomplete INTEGER NOT NULL DEFAULT 0 CHECK (is_marked_incomplete IN (0, 1)),
    points_awarded INTEGER NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
    created_at TEXT NOT NULL,
    confirmed_at TEXT NULL,
    CHECK (is_canonical = 0 OR status = 'confirmed'),
    CHECK (status = 'draft' OR confirmed_at IS NOT NULL)
);

-- 3. menu_slots
CREATE TABLE IF NOT EXISTS menu_slots (
    id TEXT PRIMARY KEY,
    week_key TEXT NOT NULL,
    meal_slot TEXT NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner')),
    sheet_title TEXT NULL,
    date_range_text TEXT NULL,
    canonical_submission_id TEXT NULL REFERENCES photo_submissions(id) ON DELETE SET NULL,
    canonical_clarity_score REAL NOT NULL DEFAULT 0.0 CHECK (canonical_clarity_score >= 0.0 AND canonical_clarity_score <= 100.0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (week_key, meal_slot)
);

-- 4. dish_items
CREATE TABLE IF NOT EXISTS dish_items (
    id TEXT PRIMARY KEY,
    week_key TEXT NOT NULL,
    meal_slot TEXT NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner')),
    day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 1 AND 5),
    category TEXT NOT NULL,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    price_yuan REAL NULL CHECK (price_yuan IS NULL OR price_yuan >= 0.0),
    tags_json TEXT NOT NULL DEFAULT '[]',
    sort_order INTEGER NOT NULL DEFAULT 0,
    source_submission_id TEXT NULL REFERENCES photo_submissions(id) ON DELETE SET NULL,
    last_editor_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
    ocr_confidence REAL NOT NULL DEFAULT 1.0 CHECK (ocr_confidence >= 0.0 AND ocr_confidence <= 1.0),
    needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1)),
    review_reason TEXT NULL CHECK (review_reason IS NULL OR review_reason IN ('glare', 'low_confidence', 'empty_cell')),
    confirm_count INTEGER NOT NULL DEFAULT 1 CHECK (confirm_count >= 0),
    craving_count INTEGER NOT NULL DEFAULT 0 CHECK (craving_count >= 0),
    is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- 5. dish_confirmations
CREATE TABLE IF NOT EXISTS dish_confirmations (
    dish_id TEXT NOT NULL REFERENCES dish_items(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    submission_id TEXT NULL REFERENCES photo_submissions(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (dish_id, user_id)
);

-- 6. dish_cravings
CREATE TABLE IF NOT EXISTS dish_cravings (
    dish_id TEXT NOT NULL REFERENCES dish_items(id) ON DELETE CASCADE,
    voter_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (dish_id, voter_key)
);

-- 7. menu_revisions
CREATE TABLE IF NOT EXISTS menu_revisions (
    id TEXT PRIMARY KEY,
    week_key TEXT NOT NULL,
    meal_slot TEXT NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner')),
    user_id TEXT NOT NULL REFERENCES users(id),
    submission_id TEXT NULL REFERENCES photo_submissions(id) ON DELETE SET NULL,
    action_type TEXT NOT NULL CHECK (length(trim(action_type)) > 0),
    diff_summary_json TEXT NOT NULL DEFAULT '{}',
    note TEXT NULL,
    points_awarded INTEGER NOT NULL DEFAULT 0 CHECK (points_awarded >= 0),
    created_at TEXT NOT NULL
);

-- 8. point_ledger (append-only, strictly positive, non-deductible, idempotent)
CREATE TABLE IF NOT EXISTS point_ledger (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    week_key TEXT NOT NULL,
    meal_slot TEXT NULL CHECK (meal_slot IS NULL OR meal_slot IN ('breakfast', 'lunch', 'dinner')),
    submission_id TEXT NULL REFERENCES photo_submissions(id) ON DELETE SET NULL,
    reason_code TEXT NOT NULL CHECK (length(trim(reason_code)) > 0),
    points INTEGER NOT NULL CHECK (points > 0),
    idempotency_key TEXT NOT NULL UNIQUE,
    meta_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

-- 9. user_badges
CREATE TABLE IF NOT EXISTS user_badges (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    badge_code TEXT NOT NULL CHECK (length(trim(badge_code)) > 0),
    unlocked_at TEXT NOT NULL,
    meta_json TEXT NOT NULL DEFAULT '{}',
    PRIMARY KEY (user_id, badge_code)
);

-- Partial Unique Indexes (Core Domain Invariants)
CREATE UNIQUE INDEX IF NOT EXISTS uq_photo_submissions_canonical
    ON photo_submissions (week_key, meal_slot)
    WHERE is_canonical = 1;

CREATE UNIQUE INDEX IF NOT EXISTS uq_photo_submissions_confirmed_sha256
    ON photo_submissions (week_key, meal_slot, sha256)
    WHERE status = 'confirmed';

-- Secondary Indexes (Covering All M3 Query Patterns)
CREATE INDEX IF NOT EXISTS idx_users_points
    ON users (total_points DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_photo_submissions_slot_status
    ON photo_submissions (week_key, meal_slot, status, is_canonical DESC, clarity_score DESC, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_photo_submissions_slot_sha256
    ON photo_submissions (week_key, meal_slot, sha256);

CREATE INDEX IF NOT EXISTS idx_photo_submissions_user
    ON photo_submissions (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dish_items_slot_day
    ON dish_items (week_key, meal_slot, is_deleted, day_of_week, sort_order);

CREATE INDEX IF NOT EXISTS idx_dish_items_slot_craving
    ON dish_items (week_key, meal_slot, day_of_week, is_deleted, craving_count DESC);

CREATE INDEX IF NOT EXISTS idx_dish_confirmations_user
    ON dish_confirmations (user_id);

CREATE INDEX IF NOT EXISTS idx_dish_cravings_voter
    ON dish_cravings (voter_key, dish_id);

CREATE INDEX IF NOT EXISTS idx_menu_revisions_week_created
    ON menu_revisions (week_key, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_menu_revisions_created
    ON menu_revisions (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_point_ledger_week_user
    ON point_ledger (week_key, user_id);

CREATE INDEX IF NOT EXISTS idx_point_ledger_cap
    ON point_ledger (user_id, week_key, meal_slot, reason_code);

-- 10. coffee_cheers (anonymous/device-keyed "Buy me a coffee +1" counter)
CREATE TABLE IF NOT EXISTS coffee_cheers (
    voter_key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 1 CHECK (count >= 0),
    updated_at TEXT NOT NULL
);

-- 11. feedback_items (optional anonymous suggestions/feedback)
CREATE TABLE IF NOT EXISTS feedback_items (
    id TEXT PRIMARY KEY,
    user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL,
    nickname TEXT NULL,
    content TEXT NOT NULL CHECK (length(trim(content)) >= 1 AND length(content) <= 200),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_feedback_items_created
    ON feedback_items (created_at DESC);

-- 12. broadcast_channels (scheduled holiday/announcement channel shown after passcode gate)
CREATE TABLE IF NOT EXISTS broadcast_channels (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL,
    cta_label TEXT NOT NULL DEFAULT '新年快乐 +1',
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    is_enabled INTEGER NOT NULL DEFAULT 1,
    is_preview INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
);

-- 13. broadcast_cheers (one-tap greeting relay counter)
CREATE TABLE IF NOT EXISTS broadcast_cheers (
    channel_id TEXT NOT NULL REFERENCES broadcast_channels(id) ON DELETE CASCADE,
    voter_key TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 1 CHECK (count >= 0),
    updated_at TEXT NOT NULL,
    PRIMARY KEY (channel_id, voter_key)
);

-- 14. broadcast_greetings (short colleague blessing messages)
CREATE TABLE IF NOT EXISTS broadcast_greetings (
    id TEXT PRIMARY KEY,
    channel_id TEXT NOT NULL REFERENCES broadcast_channels(id) ON DELETE CASCADE,
    voter_key TEXT NOT NULL,
    nickname TEXT NULL,
    message TEXT NOT NULL CHECK (length(trim(message)) >= 1 AND length(message) <= 40),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_broadcast_greetings_channel_created
    ON broadcast_greetings (channel_id, created_at DESC);

-- 15. analytics_events (privacy-friendly first-party telemetry for ops dashboard)
CREATE TABLE IF NOT EXISTS analytics_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_name TEXT NOT NULL,
    event_day TEXT NOT NULL,
    visitor_key TEXT NOT NULL,
    meta_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_analytics_day_event
    ON analytics_events (event_day, event_name);

CREATE INDEX IF NOT EXISTS idx_analytics_event_name
    ON analytics_events (event_name);
