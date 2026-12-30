"""Unit tests for secure local image decoding, EXIF orientation, WebP storage, and path containment."""

from __future__ import annotations

import io
from pathlib import Path

from PIL import Image
import pytest

from app.schemas import CropBox
import app.storage.image_store as image_store_mod
from app.storage.image_store import (
    FileTooLargeError,
    ImageStore,
    ImageTooSmallError,
    InvalidCropBoxError,
    InvalidImageError,
    UnsafeUploadPathError,
    UploadNotFoundError,
    resolve_upload_path,
    save_avatar_image,
    save_menu_images,
)

REAL_CANTEEN_PHOTO = Path(
    "/home/antigravity/upload/a14d4415-3ae2-433d-b7b7-1b29c6f00460/photo-20261224-113956-g0k4bz.jpg"
)


def _encode_image(
    size: tuple[int, int],
    fmt: str,
    *,
    mode: str = "RGB",
    color: tuple[int, ...] = (180, 120, 60),
    exif_bytes: bytes | None = None,
) -> bytes:
    img = Image.new(mode, size, color)
    buf = io.BytesIO()
    save_kwargs = {"format": fmt}
    if exif_bytes is not None:
        save_kwargs["exif"] = exif_bytes
    img.save(buf, **save_kwargs)
    return buf.getvalue()


def test_menu_upload_jpeg_png_rgba_and_webp(tmp_path: Path) -> None:
    uploads = tmp_path / "uploads"

    # 1. JPEG >= 900px uncropped -> reuses original_path for cropped_path, no low_res_tip
    jpg_bytes = _encode_image((1200, 900), "JPEG", color=(40, 80, 120))
    res_jpg = save_menu_images(jpg_bytes, uploads)
    assert res_jpg.original_path == res_jpg.cropped_path
    assert res_jpg.original_url == f"/uploads/{res_jpg.original_path}"
    assert res_jpg.cropped_url == res_jpg.original_url
    assert res_jpg.thumb_url.startswith("/uploads/menus/")
    assert res_jpg.width == 1200 and res_jpg.height == 900
    assert res_jpg.low_res_tip is None
    assert (uploads / res_jpg.original_path).is_file()
    assert (uploads / res_jpg.thumb_path).is_file()

    # 2. PNG with RGBA transparency -> composited onto pure white (255, 255, 255), NOT black
    rgba_img = Image.new("RGBA", (600, 600), (0, 0, 0, 0))
    # Draw solid blue center square
    for y in range(250, 350):
        for x in range(250, 350):
            rgba_img.putpixel((x, y), (20, 80, 180, 255))
    buf = io.BytesIO()
    rgba_img.save(buf, format="PNG")
    res_png = save_menu_images(buf.getvalue(), uploads)
    assert res_png.low_res_tip is not None  # width 600 < 900 triggers low_res_tip
    assert res_png.cropped_rgb.mode == "RGB"
    assert res_png.cropped_rgb.getpixel((5, 5)) == (255, 255, 255)
    assert res_png.cropped_rgb.getpixel((300, 300)) == (20, 80, 180)

    # 3. WebP input
    webp_bytes = _encode_image((950, 700), "WEBP", color=(100, 150, 200))
    res_webp = save_menu_images(webp_bytes, uploads)
    assert res_webp.width == 950 and res_webp.height == 700
    assert res_webp.low_res_tip is None


def test_real_canteen_photo_with_lunch_and_dinner_crop_boxes(tmp_path: Path) -> None:
    assert REAL_CANTEEN_PHOTO.is_file(), f"Missing real sample photo at {REAL_CANTEEN_PHOTO}"
    raw_bytes = REAL_CANTEEN_PHOTO.read_bytes()
    uploads = tmp_path / "uploads"

    # Upper sheet (Lunch buffet) & lower sheet (Dinner a la carte)
    lunch_crop = CropBox(x=0.02, y=0.02, w=0.96, h=0.45)
    dinner_crop = CropBox(x=0.02, y=0.48, w=0.96, h=0.45)

    res_lunch = save_menu_images(raw_bytes, uploads, crop_box=lunch_crop)
    res_dinner = save_menu_images(raw_bytes, uploads, crop_box=dinner_crop)

    assert res_lunch.original_path != res_lunch.cropped_path
    assert res_dinner.original_path != res_dinner.cropped_path
    assert res_lunch.original_width == 768 and res_lunch.original_height == 1024
    assert res_lunch.width < res_lunch.original_width
    assert res_lunch.height < res_lunch.original_height
    assert res_lunch.low_res_tip is not None  # cropped width < 900px

    # Verify saved WebP files have zero leaked EXIF/XMP metadata
    for rel in (res_lunch.original_path, res_lunch.cropped_path, res_lunch.thumb_path):
        with Image.open(uploads / rel) as saved:
            assert saved.format == "WEBP"
            assert len(saved.getexif()) == 0
            assert "exif" not in saved.info
            assert "xmp" not in saved.info


def test_exif_orientation_6_transposed_before_crop_and_stripped(tmp_path: Path) -> None:
    # Build 400x300 landscape image with distinct top/bottom colors so orientation is verified:
    # Left half red (220, 20, 20), right half blue (20, 20, 220).
    # With Orientation=6 (90° CW), left becomes TOP (height 400, width 300)!
    img = Image.new("RGB", (400, 300), (20, 20, 220))
    for y in range(300):
        for x in range(200):
            img.putpixel((x, y), (220, 20, 20))

    exif = Image.Exif()
    exif[0x0112] = 6  # Orientation: Rotate 90 CW
    exif[0x010F] = "SecretPhoneMake"
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif.tobytes(), quality=95)

    uploads = tmp_path / "uploads"
    # Crop top half in POST-transpose (300x400) space -> should be 300x200 and predominantly RED
    top_half = CropBox(x=0.0, y=0.0, w=1.0, h=0.5)
    res = save_menu_images(buf.getvalue(), uploads, crop_box=top_half)

    assert res.original_width == 300 and res.original_height == 400
    assert res.width == 300 and res.height == 200
    r, g, b = res.cropped_rgb.getpixel((150, 100))
    assert r > 180 and b < 60

    with Image.open(uploads / res.cropped_path) as saved:
        assert saved.size == (300, 200)
        assert len(saved.getexif()) == 0
        assert "exif" not in saved.info


def test_menu_and_avatar_security_and_format_rejections(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    uploads = tmp_path / "uploads"

    # Empty bytes
    with pytest.raises(InvalidImageError):
        save_menu_images(b"", uploads)

    # Oversized menu (>15MB) & avatar (>5MB)
    with pytest.raises(FileTooLargeError):
        save_menu_images(b"\xff" * (15 * 1024 * 1024 + 1), uploads)
    with pytest.raises(FileTooLargeError):
        save_avatar_image(b"\xff" * (5 * 1024 * 1024 + 1), uploads)

    # Too small menu (299x300)
    with pytest.raises(ImageTooSmallError):
        save_menu_images(_encode_image((299, 300), "PNG"), uploads)

    # Too small crop (<120x120)
    with pytest.raises(InvalidCropBoxError):
        save_menu_images(
            _encode_image((400, 400), "PNG"),
            uploads,
            crop_box=CropBox(x=0.0, y=0.0, w=0.25, h=0.25),  # 100x100
        )

    # Disallowed formats & non-image payloads: GIF, BMP, SVG, HTML, PDF
    gif_bytes = _encode_image((400, 400), "GIF")
    bmp_bytes = _encode_image((400, 400), "BMP")
    svg_bytes = b'<svg xmlns="http://www.w3.org/2000/svg" width="500" height="500"></svg>'
    html_bytes = b"<html><body><script>alert(1)</script></body></html>"
    pdf_bytes = b"%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF"
    for payload in (gif_bytes, bmp_bytes, svg_bytes, html_bytes, pdf_bytes):
        with pytest.raises(InvalidImageError):
            save_menu_images(payload, uploads)

    # Truncated JPEG
    valid_jpg = _encode_image((400, 400), "JPEG")
    truncated_jpg = valid_jpg[: len(valid_jpg) // 2]
    with pytest.raises(InvalidImageError):
        save_menu_images(truncated_jpg, uploads)

    # Decompression bomb guard: 400x400 = 160,000 px > 100,000 ceiling.
    # Pillow's built-in 2x grace window (100k..200k) would ONLY warn unless blocked explicitly!
    monkeypatch.setattr(image_store_mod, "MAX_IMAGE_PIXELS", 100_000)
    bomb_png = _encode_image((400, 400), "PNG")
    with pytest.raises(InvalidImageError):
        save_menu_images(bomb_png, uploads)


def test_avatar_upload_non_stretch_small_and_store_wrapper(tmp_path: Path) -> None:
    uploads = tmp_path / "uploads"
    store = ImageStore(uploads)

    # Non-square 600x300: left/right edges black, center 300x300 green -> center fit keeps green without stretching
    wide = Image.new("RGB", (600, 300), (0, 0, 0))
    for y in range(300):
        for x in range(150, 450):
            wide.putpixel((x, y), (30, 180, 60))
    buf = io.BytesIO()
    wide.save(buf, format="PNG")

    av = store.save_avatar_image(buf.getvalue())
    assert av.width == 256 and av.height == 256
    assert av.relative_path.startswith("avatars/") and av.relative_path.endswith(".webp")
    assert av.public_url == f"/uploads/{av.relative_path}"
    with Image.open(uploads / av.relative_path) as saved:
        assert saved.format == "WEBP"
        assert saved.size == (256, 256)
        # Corners must be green (outer black margins were center-cropped off, not squashed in)
        r, g, b = saved.getpixel((5, 5))
        assert g > 140 and r < 60

    # Small 64x64 accepted -> upscaled to 256x256
    small_av = store.save_avatar_image(_encode_image((64, 64), "PNG", color=(50, 90, 200)))
    assert small_av.width == 256 and small_av.height == 256

    # Too small 24x24 rejected
    with pytest.raises(ImageTooSmallError):
        store.save_avatar_image(_encode_image((24, 24), "PNG"))

    # Explicit crop box applied
    cropped_av = save_avatar_image(
        buf.getvalue(), uploads, crop_box=CropBox(x=0.25, y=0.0, w=0.5, h=1.0)
    )
    assert cropped_av.width == 256 and cropped_av.height == 256


def test_resolve_upload_path_containment_and_symlink_escape(tmp_path: Path) -> None:
    uploads = tmp_path / "uploads"
    menu_res = save_menu_images(_encode_image((400, 400), "PNG"), uploads)
    av_res = save_avatar_image(_encode_image((128, 128), "PNG"), uploads)

    assert resolve_upload_path(menu_res.original_path, uploads) == (uploads / menu_res.original_path).resolve()
    assert resolve_upload_path(av_res.relative_path, uploads) == (uploads / av_res.relative_path).resolve()

    # Missing file inside allowed subdir -> UploadNotFoundError (404)
    with pytest.raises(UploadNotFoundError):
        resolve_upload_path("menus/does_not_exist.webp", uploads)

    # Traversal, absolute paths, null bytes, backslashes, dotfiles, disallowed subdirs, directory target
    for bad_path in (
        "",
        "   ",
        "../canteen.db",
        "menus/../../etc/passwd",
        "/etc/passwd",
        "menus/a\x00.webp",
        "menus\\a.webp",
        "menus/.hidden.webp",
        ".hidden",
        "other/a.webp",
        "menus",
        "menus/",
        "menus//a.webp",
        "C:menus/a.webp",
    ):
        with pytest.raises(UnsafeUploadPathError):
            resolve_upload_path(bad_path, uploads)

    # Symlink inside uploads/menus pointing OUTSIDE uploads_root must be rejected!
    secret_file = tmp_path / "secret.txt"
    secret_file.write_text("top-secret", encoding="utf-8")
    evil_link = uploads / "menus" / "escape.webp"
    evil_link.symlink_to(secret_file)
    with pytest.raises(UnsafeUploadPathError):
        resolve_upload_path("menus/escape.webp", uploads)
