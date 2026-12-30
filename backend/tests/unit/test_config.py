"""Unit tests for backend configuration, frozen constants, and headless offline environment invariants."""

from __future__ import annotations

import importlib.metadata as md
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import cv2
import numpy as np
from PIL import features as pil_features
import pytest

from app.config import (
    BADGE_DEFINITIONS,
    BREAKFAST_CUTOFF_MINUTES,
    LUNCH_CUTOFF_MINUTES,
    MEAL_SLOTS,
    Settings,
    clear_settings_cache,
    get_settings,
    load_settings,
)


def test_default_settings_and_derived_paths(monkeypatch: pytest.MonkeyPatch) -> None:
    for var in (
        "HOST",
        "PORT",
        "DATA_DIR",
        "FRONTEND_DIST_DIR",
        "APP_TIMEZONE",
        "DB_BUSY_TIMEOUT_MS",
        "LOG_LEVEL",
    ):
        monkeypatch.delenv(var, raising=False)

    # Host TZ=UTC must NOT silently shift office timezone away from Asia/Shanghai.
    monkeypatch.setenv("TZ", "UTC")
    clear_settings_cache()

    settings = load_settings()
    assert isinstance(settings, Settings)
    assert settings.host == "0.0.0.0"
    assert settings.port == 8080
    assert settings.timezone == "Asia/Shanghai"
    assert settings.tzinfo == ZoneInfo("Asia/Shanghai")
    assert settings.db_busy_timeout_ms == 5000
    assert settings.log_level == "INFO"

    assert settings.db_path == settings.data_dir / "canteen.db"
    assert settings.uploads_dir == settings.data_dir / "uploads"
    assert settings.menus_upload_dir == settings.data_dir / "uploads" / "menus"
    assert settings.avatars_upload_dir == settings.data_dir / "uploads" / "avatars"

    # Exact office meal slot cutoffs: 09:30 (570) and 14:00 (840)
    assert settings.breakfast_cutoff_minutes == 570 == BREAKFAST_CUTOFF_MINUTES
    assert settings.lunch_cutoff_minutes == 840 == LUNCH_CUTOFF_MINUTES


def test_env_overrides_and_cache_isolation(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    custom_data = tmp_path / "custom_data"
    custom_dist = tmp_path / "custom_dist"
    monkeypatch.setenv("HOST", "127.0.0.1")
    monkeypatch.setenv("PORT", "9090")
    monkeypatch.setenv("DATA_DIR", str(custom_data))
    monkeypatch.setenv("FRONTEND_DIST_DIR", str(custom_dist))
    monkeypatch.setenv("APP_TIMEZONE", "Asia/Tokyo")
    monkeypatch.setenv("DB_BUSY_TIMEOUT_MS", "8000")
    monkeypatch.setenv("LOG_LEVEL", "debug")

    clear_settings_cache()
    s1 = get_settings()
    assert s1.host == "127.0.0.1"
    assert s1.port == 9090
    assert s1.data_dir == custom_data.resolve()
    assert s1.frontend_dist_dir == custom_dist.resolve()
    assert s1.timezone == "Asia/Tokyo"
    assert s1.db_busy_timeout_ms == 8000
    assert s1.log_level == "DEBUG"

    # Cached instance persists until cleared
    monkeypatch.setenv("PORT", "7070")
    assert get_settings().port == 9090
    clear_settings_cache()
    assert get_settings().port == 7070
    clear_settings_cache()


def test_invalid_env_values_raise(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PORT", "not-a-port")
    with pytest.raises(ValueError, match="PORT"):
        load_settings()

    monkeypatch.setenv("PORT", "70000")
    with pytest.raises(ValueError, match="PORT"):
        load_settings()

    monkeypatch.setenv("PORT", "8080")
    monkeypatch.setenv("APP_TIMEZONE", "Mars/Olympus_Mons")
    with pytest.raises(ZoneInfoNotFoundError):
        load_settings()


def test_clarity_weights_and_domain_constants() -> None:
    s = Settings()
    total_weight = (
        s.clarity_weight_resolution
        + s.clarity_weight_sharpness
        + s.clarity_weight_gradient
        + s.clarity_weight_contrast
        + s.clarity_weight_exposure
    )
    assert total_weight == pytest.approx(1.0)
    assert s.clarity_grade_ultra > s.clarity_grade_hd > s.clarity_grade_fair > s.clarity_blank_cap
    assert MEAL_SLOTS == ("breakfast", "lunch", "dinner")

    expected_badges = {
        "first_upload_hero",
        "hd_hunter",
        "dual_verifier",
        "fog_breaker",
        "eagle_proofreader",
        "canteen_guardian",
    }
    assert set(BADGE_DEFINITIONS.keys()) == expected_badges
    for name, desc in BADGE_DEFINITIONS.values():
        assert len(name) >= 2
        assert len(desc) >= 6

    assert s.points_first_upload == 50
    assert s.points_clarity_upgrade == 30
    assert s.points_ultra_hd_bonus == 10
    assert s.points_compare_upload == 15
    assert s.points_glare_fill == 8
    assert s.points_dish_edit == 5
    assert s.points_dish_edit_sheet_cap == 40
    assert s.points_cross_verify == 10


def test_headless_opencv_webp_and_offline_rapidocr_environment() -> None:
    assert md.version("opencv-python-headless")
    with pytest.raises(md.PackageNotFoundError):
        md.version("opencv-python")

    assert md.version("rapidocr-onnxruntime") == "1.4.4"
    assert pil_features.check("webp") is True
    assert hasattr(cv2, "__version__")

    import rapidocr_onnxruntime
    from rapidocr_onnxruntime import RapidOCR

    models_dir = Path(rapidocr_onnxruntime.__file__).parent / "models"
    onnx_models = sorted(p.name for p in models_dir.glob("*.onnx"))
    assert len(onnx_models) == 3

    engine = RapidOCR(use_cls=False)
    synthetic = np.full((120, 320, 3), 255, dtype=np.uint8)
    cv2.putText(synthetic, "MENU 2026", (20, 75), cv2.FONT_HERSHEY_SIMPLEX, 1.4, (20, 20, 20), 3)
    result, _ = engine(synthetic)
    assert result is not None and len(result) >= 1
