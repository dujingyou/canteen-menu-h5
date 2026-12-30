"""Application configuration and frozen domain/storage/vision constants."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import os
from pathlib import Path
from types import MappingProxyType
from zoneinfo import ZoneInfo

# Repository / project root (/home/antigravity in workspace, /app in Docker)
PROJECT_ROOT = Path(__file__).resolve().parents[2]

# Canonical meal slots
MEAL_SLOTS: tuple[str, ...] = ("breakfast", "lunch", "dinner")

# Office timezone & meal slot suggestion cutoffs (Asia/Shanghai minutes since midnight)
DEFAULT_TIMEZONE = "Asia/Shanghai"
BREAKFAST_CUTOFF_MINUTES = 9 * 60 + 30  # 09:30 -> < 570 suggests breakfast
LUNCH_CUTOFF_MINUTES = 14 * 60          # 14:00 -> 570..839 suggests lunch, >= 840 suggests dinner

# Image upload, decode, crop & WebP normalization constants
MAX_MENU_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB
MAX_AVATAR_UPLOAD_BYTES = 5 * 1024 * 1024  # 5 MB
MIN_MENU_DIM_PX = 300
MIN_MENU_CROP_DIM_PX = 120
LOW_RES_MENU_WIDTH_PX = 900
MAX_MENU_DISPLAY_DIM_PX = 2560
THUMB_MAX_DIM_PX = 480
AVATAR_SIZE_PX = 256
MIN_AVATAR_DIM_PX = 32
MIN_AVATAR_CROP_DIM_PX = 16
MAX_IMAGE_PIXELS = 40_000_000
MAX_IMAGE_DIMENSION = 16_000
ALLOWED_IMAGE_FORMATS: tuple[str, ...] = ("JPEG", "PNG", "WEBP")

# Canonical 6 achievement badges: badge_code -> (Chinese name, description)
BADGE_DEFINITIONS: MappingProxyType[str, tuple[str, str]] = MappingProxyType(
    {
        "first_upload_hero": ("周一抢鲜官", "抢沙发首发本周食堂菜单"),
        "hd_hunter": ("高清猎手", "上传清晰度 ≥90 的极清菜单基准图"),
        "dual_verifier": ("双图验证官", "上传多角度照片参与双图交叉比对"),
        "fog_breaker": ("破雾之眼", "补全亚克力反光或模糊待核对菜品格"),
        "eagle_proofreader": ("火眼校对师", "纠错或补充菜品信息提升菜单准确度"),
        "canteen_guardian": ("食堂守护者", "累计多次完成菜单整表交叉核对"),
    }
)


def _parse_int_env(name: str, default: int, *, minimum: int | None = None, maximum: int | None = None) -> int:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        value = int(raw.strip())
    except ValueError as exc:
        raise ValueError(f"Environment variable {name} must be an integer, got {raw!r}") from exc
    if minimum is not None and value < minimum:
        raise ValueError(f"Environment variable {name} must be >= {minimum}, got {value}")
    if maximum is not None and value > maximum:
        raise ValueError(f"Environment variable {name} must be <= {maximum}, got {value}")
    return value


@dataclass(frozen=True)
class Settings:
    # Server & runtime paths
    host: str = "0.0.0.0"
    port: int = 8080
    data_dir: Path = PROJECT_ROOT / "data"
    frontend_dist_dir: Path = PROJECT_ROOT / "frontend" / "dist"
    timezone: str = DEFAULT_TIMEZONE
    db_busy_timeout_ms: int = 5000
    log_level: str = "INFO"

    # Upload, validation & WebP normalization limits
    menu_max_upload_bytes: int = MAX_MENU_UPLOAD_BYTES
    menu_min_width: int = MIN_MENU_DIM_PX
    menu_min_height: int = MIN_MENU_DIM_PX
    menu_min_crop_width: int = MIN_MENU_CROP_DIM_PX
    menu_min_crop_height: int = MIN_MENU_CROP_DIM_PX
    menu_max_image_pixels: int = MAX_IMAGE_PIXELS
    menu_max_image_dimension: int = MAX_IMAGE_DIMENSION
    menu_max_saved_dimension: int = MAX_MENU_DISPLAY_DIM_PX
    menu_thumb_max_width: int = THUMB_MAX_DIM_PX
    menu_webp_quality: int = 88
    menu_crop_webp_quality: int = 90
    menu_thumb_webp_quality: int = 80
    menu_low_res_tip_width: int = LOW_RES_MENU_WIDTH_PX
    avatar_max_upload_bytes: int = MAX_AVATAR_UPLOAD_BYTES
    avatar_min_width: int = MIN_AVATAR_DIM_PX
    avatar_min_height: int = MIN_AVATAR_DIM_PX
    avatar_min_crop_width: int = MIN_AVATAR_CROP_DIM_PX
    avatar_min_crop_height: int = MIN_AVATAR_CROP_DIM_PX
    avatar_output_size: int = AVATAR_SIZE_PX
    avatar_webp_quality: int = 85
    allowed_image_formats: tuple[str, ...] = ALLOWED_IMAGE_FORMATS
    nickname_min_length: int = 1
    nickname_max_length: int = 5
    max_past_weeks: int = 2

    # Clarity scoring, dHash anti-farming, glare & offline RapidOCR parameters
    clarity_weight_resolution: float = 0.20
    clarity_weight_sharpness: float = 0.35
    clarity_weight_gradient: float = 0.15
    clarity_weight_contrast: float = 0.15
    clarity_weight_exposure: float = 0.15
    clarity_blank_cap: float = 15.0
    clarity_grade_ultra: float = 85.0
    clarity_grade_hd: float = 70.0
    clarity_grade_fair: float = 55.0
    clarity_upgrade_delta: float = 0.5
    clarity_ultra_bonus_threshold: float = 90.0
    dhash_near_duplicate_threshold: int = 5
    visual_similarity_size: int = 64
    ocr_use_cls: bool = False
    ocr_det_limit_side_len: int = 1280
    ocr_det_limit_type: str = "max"
    ocr_det_thresh: float = 0.2
    ocr_det_box_thresh: float = 0.3
    ocr_det_unclip_ratio: float = 1.8
    ocr_text_score: float = 0.3
    ocr_upscale_min_width: int = 1400
    ocr_low_confidence_threshold: float = 0.65
    glare_hsv_v_p95_threshold: float = 215.0

    # Points ledger, caps, badges & office meal slot cutoffs
    points_first_upload: int = 50
    points_clarity_upgrade: int = 30
    points_ultra_hd_bonus: int = 10
    points_compare_upload: int = 15
    points_glare_fill: int = 8
    points_dish_edit: int = 5
    points_dish_edit_sheet_cap: int = 40
    points_cross_verify: int = 10
    badge_guardian_min_verifications: int = 3
    breakfast_cutoff_minutes: int = BREAKFAST_CUTOFF_MINUTES
    lunch_cutoff_minutes: int = LUNCH_CUTOFF_MINUTES

    @property
    def db_path(self) -> Path:
        return self.data_dir / "canteen.db"

    @property
    def uploads_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def menus_upload_dir(self) -> Path:
        return self.uploads_dir / "menus"

    @property
    def avatars_upload_dir(self) -> Path:
        return self.uploads_dir / "avatars"

    @property
    def tzinfo(self) -> ZoneInfo:
        return ZoneInfo(self.timezone)


def load_settings() -> Settings:
    """Read environment variables fresh and return an immutable Settings instance."""
    host = (os.environ.get("HOST") or "0.0.0.0").strip()
    port = _parse_int_env("PORT", 8080, minimum=1, maximum=65535)

    data_dir_raw = os.environ.get("DATA_DIR")
    data_dir = Path(data_dir_raw).expanduser().resolve() if data_dir_raw and data_dir_raw.strip() else (PROJECT_ROOT / "data")

    frontend_dist_raw = os.environ.get("FRONTEND_DIST_DIR")
    frontend_dist_dir = (
        Path(frontend_dist_raw).expanduser().resolve()
        if frontend_dist_raw and frontend_dist_raw.strip()
        else (PROJECT_ROOT / "frontend" / "dist")
    )

    # Only honor explicit APP_TIMEZONE so a host TZ=UTC never shifts Chinese office weeks.
    timezone = (os.environ.get("APP_TIMEZONE") or DEFAULT_TIMEZONE).strip()
    ZoneInfo(timezone)  # fail fast on invalid IANA timezone name

    db_busy_timeout_ms = _parse_int_env("DB_BUSY_TIMEOUT_MS", 5000, minimum=100, maximum=60000)
    log_level = (os.environ.get("LOG_LEVEL") or "INFO").strip().upper()

    return Settings(
        host=host,
        port=port,
        data_dir=data_dir,
        frontend_dist_dir=frontend_dist_dir,
        timezone=timezone,
        db_busy_timeout_ms=db_busy_timeout_ms,
        log_level=log_level,
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached Settings for runtime use."""
    return load_settings()


def clear_settings_cache() -> None:
    """Clear the cached Settings singleton (for test isolation)."""
    get_settings.cache_clear()
