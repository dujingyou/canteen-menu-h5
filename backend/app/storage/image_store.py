"""Secure local image decode, EXIF transpose, WebP normalization, and safe path resolution."""

from __future__ import annotations

from dataclasses import dataclass
import io
import os
from pathlib import Path
import tempfile
from uuid import uuid4
import warnings

from PIL import Image, ImageFile, ImageOps, UnidentifiedImageError

from app.config import (
    ALLOWED_IMAGE_FORMATS,
    AVATAR_SIZE_PX,
    LOW_RES_MENU_WIDTH_PX,
    MAX_AVATAR_UPLOAD_BYTES,
    MAX_IMAGE_DIMENSION,
    MAX_IMAGE_PIXELS,
    MAX_MENU_DISPLAY_DIM_PX,
    MAX_MENU_UPLOAD_BYTES,
    MIN_AVATAR_CROP_DIM_PX,
    MIN_AVATAR_DIM_PX,
    MIN_MENU_CROP_DIM_PX,
    MIN_MENU_DIM_PX,
    THUMB_MAX_DIM_PX,
    Settings,
    get_settings,
)
from app.schemas import CropBox

# Reject truncated bitstreams globally and guard Pillow decompression bombs.
ImageFile.LOAD_TRUNCATED_IMAGES = False
Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS

ALLOWED_UPLOAD_SUBDIRS = frozenset({"menus", "avatars"})
LOW_RES_TIP_MESSAGE = "建议微信发图勾选「原图」或靠近单张拍摄，识别会更精准"


class ImageStorageError(Exception):
    """Base typed storage exception for deterministic HTTP error mapping."""

    def __init__(self, message: str, *, code: str = "STORAGE_ERROR", status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.code = code
        self.status_code = status_code


class FileTooLargeError(ImageStorageError):
    def __init__(self, message: str = "上传图片体积超出限制") -> None:
        super().__init__(message, code="FILE_TOO_LARGE", status_code=413)


class InvalidImageError(ImageStorageError):
    def __init__(self, message: str = "无效或不受支持的图片格式（仅支持 JPG/PNG/WebP）") -> None:
        super().__init__(message, code="INVALID_IMAGE", status_code=400)


class ImageTooSmallError(ImageStorageError):
    def __init__(self, message: str = "图片分辨率过低") -> None:
        super().__init__(message, code="IMAGE_TOO_SMALL", status_code=400)


class InvalidCropBoxError(ImageStorageError):
    def __init__(self, message: str = "裁切区域无效或过小") -> None:
        super().__init__(message, code="INVALID_CROP_BOX", status_code=400)


class UnsafeUploadPathError(ImageStorageError):
    def __init__(self, message: str = "非法文件路径") -> None:
        super().__init__(message, code="UNSAFE_PATH", status_code=400)


class UploadNotFoundError(ImageStorageError):
    def __init__(self, message: str = "图片文件不存在") -> None:
        super().__init__(message, code="NOT_FOUND", status_code=404)


@dataclass(frozen=True)
class StoredMenuImages:
    file_id: str
    original_path: str
    cropped_path: str
    thumb_path: str
    original_url: str
    cropped_url: str
    thumb_url: str
    original_width: int
    original_height: int
    width: int
    height: int
    file_size: int
    low_res_tip: str | None
    cropped_rgb: Image.Image


@dataclass(frozen=True)
class StoredAvatarImage:
    file_id: str
    relative_path: str
    public_url: str
    width: int
    height: int
    file_size: int


def to_upload_url(relative_path: str) -> str:
    """Convert stored relative upload path ('menus/abc.webp') to public URL ('/uploads/menus/abc.webp')."""
    if relative_path.startswith("/uploads/"):
        return relative_path
    return f"/uploads/{relative_path.lstrip('/')}"


def _to_clean_rgb(img: Image.Image) -> Image.Image:
    """Convert any decoded Pillow image to metadata-free RGB, compositing transparency onto white."""
    has_alpha = (
        img.mode in ("RGBA", "LA")
        or (img.mode == "P" and "transparency" in img.info)
        or "A" in img.getbands()
    )
    if has_alpha:
        rgba = img.convert("RGBA")
        background = Image.new("RGBA", rgba.size, (255, 255, 255, 255))
        composited = Image.alpha_composite(background, rgba)
        rgb = composited.convert("RGB")
    else:
        converted = img.convert("RGB")
        rgb = converted.copy() if converted is img else converted
    rgb.info.clear()
    return rgb


def _is_full_frame(crop_box: CropBox | None) -> bool:
    if crop_box is None:
        return True
    return (
        crop_box.x <= 1e-6
        and crop_box.y <= 1e-6
        and crop_box.w >= 1.0 - 1e-6
        and crop_box.h >= 1.0 - 1e-6
    )


def _compute_crop_rect(orig_w: int, orig_h: int, crop_box: CropBox) -> tuple[int, int, int, int]:
    left = max(0, min(orig_w - 1, round(crop_box.x * orig_w)))
    top = max(0, min(orig_h - 1, round(crop_box.y * orig_h)))
    right = max(left, min(orig_w, round((crop_box.x + crop_box.w) * orig_w)))
    bottom = max(top, min(orig_h, round((crop_box.y + crop_box.h) * orig_h)))
    return left, top, right, bottom


def _atomic_save_webp(img: Image.Image, target_path: Path, *, quality: int, method: int = 4) -> None:
    """Write a metadata-free WebP file atomically using a sibling temporary file + os.replace."""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    clean_img = img.copy()
    clean_img.info.clear()

    fd, tmp_name = tempfile.mkstemp(
        dir=str(target_path.parent),
        prefix=f".{target_path.stem}_",
        suffix=".tmp.webp",
    )
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as handle:
            clean_img.save(handle, format="WEBP", quality=quality, method=method)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp_path, target_path)
    except Exception:
        try:
            tmp_path.unlink(missing_ok=True)
        except OSError:
            pass
        raise


def decode_and_orient_image(
    raw_bytes: bytes,
    *,
    max_bytes: int | None = None,
    max_pixels: int | None = None,
    max_dim: int | None = None,
    allowed_formats: tuple[str, ...] = ALLOWED_IMAGE_FORMATS,
) -> Image.Image:
    """Safely decode JPG/PNG/WebP bytes, block decompression bombs, apply EXIF orientation, and strip metadata."""
    effective_max_bytes = MAX_MENU_UPLOAD_BYTES if max_bytes is None else max_bytes
    effective_max_pixels = MAX_IMAGE_PIXELS if max_pixels is None else max_pixels
    effective_max_dim = MAX_IMAGE_DIMENSION if max_dim is None else max_dim

    if not raw_bytes:
        raise InvalidImageError("图片内容为空")
    if len(raw_bytes) > effective_max_bytes:
        limit_mb = effective_max_bytes / (1024 * 1024)
        raise FileTooLargeError(f"图片大小超过 {limit_mb:.0f}MB 限制")

    prev_max_pixels = Image.MAX_IMAGE_PIXELS
    prev_load_truncated = ImageFile.LOAD_TRUNCATED_IMAGES
    try:
        Image.MAX_IMAGE_PIXELS = effective_max_pixels
        ImageFile.LOAD_TRUNCATED_IMAGES = False

        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw_bytes), formats=allowed_formats) as im:
                if im.format not in allowed_formats:
                    raise InvalidImageError(f"不支持的图片格式: {im.format!r}")

                width, height = im.size
                if width <= 0 or height <= 0:
                    raise InvalidImageError("图片尺寸无效")
                if width > effective_max_dim or height > effective_max_dim:
                    raise InvalidImageError(
                        f"图片单边像素超出限制（最大 {effective_max_dim}px）"
                    )
                if width * height > effective_max_pixels:
                    raise InvalidImageError(
                        f"图片总像素超出限制（最大 {effective_max_pixels} 像素）"
                    )

                if getattr(im, "is_animated", False):
                    im.seek(0)

                im.load()
                oriented = ImageOps.exif_transpose(im)
                return _to_clean_rgb(oriented)
    except ImageStorageError:
        raise
    except (
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
        UnidentifiedImageError,
        OSError,
        ValueError,
        SyntaxError,
    ) as exc:
        raise InvalidImageError(f"图片解析失败或文件已损坏: {exc}") from exc
    finally:
        Image.MAX_IMAGE_PIXELS = prev_max_pixels
        ImageFile.LOAD_TRUNCATED_IMAGES = prev_load_truncated


def save_menu_images(
    raw_bytes: bytes,
    uploads_root: Path,
    crop_box: CropBox | None = None,
    *,
    max_bytes: int | None = None,
    min_dim: int = MIN_MENU_DIM_PX,
    min_crop_dim: int = MIN_MENU_CROP_DIM_PX,
    low_res_width: int = LOW_RES_MENU_WIDTH_PX,
    max_display_dim: int = MAX_MENU_DISPLAY_DIM_PX,
    thumb_max_dim: int = THUMB_MAX_DIM_PX,
    webp_quality: int = 88,
    crop_webp_quality: int = 90,
    thumb_webp_quality: int = 80,
) -> StoredMenuImages:
    """Validate, EXIF-orient, crop, normalize to metadata-free WebP, and atomically persist menu images."""
    effective_max_bytes = MAX_MENU_UPLOAD_BYTES if max_bytes is None else max_bytes
    rgb = decode_and_orient_image(raw_bytes, max_bytes=effective_max_bytes)

    orig_w, orig_h = rgb.size
    if orig_w < min_dim or orig_h < min_dim:
        raise ImageTooSmallError(
            f"菜单图片分辨率过低，需至少 {min_dim}×{min_dim} 像素（当前 {orig_w}×{orig_h}）"
        )

    is_cropped = not _is_full_frame(crop_box)
    if is_cropped and crop_box is not None:
        left, top, right, bottom = _compute_crop_rect(orig_w, orig_h, crop_box)
        crop_w = right - left
        crop_h = bottom - top
        if crop_w < min_crop_dim or crop_h < min_crop_dim:
            raise InvalidCropBoxError(
                f"裁切区域过小，需至少 {min_crop_dim}×{min_crop_dim} 像素（当前 {crop_w}×{crop_h}）"
            )
        cropped_rgb = rgb.crop((left, top, right, bottom))
        cropped_rgb.info.clear()
    else:
        cropped_rgb = rgb.copy()
        cropped_rgb.info.clear()

    crop_w, crop_h = cropped_rgb.size
    low_res_tip = LOW_RES_TIP_MESSAGE if crop_w < low_res_width else None

    file_id = uuid4().hex
    menus_dir = Path(uploads_root) / "menus"
    menus_dir.mkdir(parents=True, exist_ok=True)

    original_rel = f"menus/{file_id}_orig.webp"
    thumb_rel = f"menus/{file_id}_thumb.webp"
    cropped_rel = f"menus/{file_id}_crop.webp" if is_cropped else original_rel

    orig_file = Path(uploads_root) / original_rel
    crop_file = Path(uploads_root) / cropped_rel
    thumb_file = Path(uploads_root) / thumb_rel

    created_files: list[Path] = []
    try:
        orig_to_save = rgb.copy()
        if orig_to_save.width > max_display_dim or orig_to_save.height > max_display_dim:
            orig_to_save.thumbnail((max_display_dim, max_display_dim), Image.Resampling.LANCZOS)
        _atomic_save_webp(orig_to_save, orig_file, quality=webp_quality)
        created_files.append(orig_file)

        if is_cropped:
            crop_to_save = cropped_rgb.copy()
            if crop_to_save.width > max_display_dim or crop_to_save.height > max_display_dim:
                crop_to_save.thumbnail((max_display_dim, max_display_dim), Image.Resampling.LANCZOS)
            _atomic_save_webp(crop_to_save, crop_file, quality=crop_webp_quality)
            created_files.append(crop_file)

        thumb_img = cropped_rgb.copy()
        thumb_img.thumbnail((thumb_max_dim, thumb_max_dim), Image.Resampling.LANCZOS)
        _atomic_save_webp(thumb_img, thumb_file, quality=thumb_webp_quality)
        created_files.append(thumb_file)
    except Exception:
        for path in created_files:
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass
        raise

    return StoredMenuImages(
        file_id=file_id,
        original_path=original_rel,
        cropped_path=cropped_rel,
        thumb_path=thumb_rel,
        original_url=to_upload_url(original_rel),
        cropped_url=to_upload_url(cropped_rel),
        thumb_url=to_upload_url(thumb_rel),
        original_width=orig_w,
        original_height=orig_h,
        width=crop_w,
        height=crop_h,
        file_size=len(raw_bytes),
        low_res_tip=low_res_tip,
        cropped_rgb=cropped_rgb,
    )


def save_avatar_image(
    raw_bytes: bytes,
    uploads_root: Path,
    crop_box: CropBox | None = None,
    *,
    max_bytes: int | None = None,
    min_dim: int = MIN_AVATAR_DIM_PX,
    min_crop_dim: int = MIN_AVATAR_CROP_DIM_PX,
    output_size: int = AVATAR_SIZE_PX,
    webp_quality: int = 85,
) -> StoredAvatarImage:
    """Validate, EXIF-orient, center-square-fit or crop to 256×256 WebP, and persist avatar."""
    effective_max_bytes = MAX_AVATAR_UPLOAD_BYTES if max_bytes is None else max_bytes
    rgb = decode_and_orient_image(raw_bytes, max_bytes=effective_max_bytes)

    orig_w, orig_h = rgb.size
    if orig_w < min_dim or orig_h < min_dim:
        raise ImageTooSmallError(
            f"头像图片分辨率过低，需至少 {min_dim}×{min_dim} 像素（当前 {orig_w}×{orig_h}）"
        )

    if crop_box is not None and not _is_full_frame(crop_box):
        left, top, right, bottom = _compute_crop_rect(orig_w, orig_h, crop_box)
        crop_w = right - left
        crop_h = bottom - top
        if crop_w < min_crop_dim or crop_h < min_crop_dim:
            raise InvalidCropBoxError(
                f"头像裁切区域过小，需至少 {min_crop_dim}×{min_crop_dim} 像素（当前 {crop_w}×{crop_h}）"
            )
        source = rgb.crop((left, top, right, bottom))
    else:
        source = rgb

    avatar_img = ImageOps.fit(
        source,
        (output_size, output_size),
        method=Image.Resampling.LANCZOS,
    )
    avatar_img.info.clear()

    file_id = uuid4().hex
    rel_path = f"avatars/{file_id}.webp"
    target_file = Path(uploads_root) / rel_path
    _atomic_save_webp(avatar_img, target_file, quality=webp_quality)

    return StoredAvatarImage(
        file_id=file_id,
        relative_path=rel_path,
        public_url=to_upload_url(rel_path),
        width=output_size,
        height=output_size,
        file_size=len(raw_bytes),
    )


def resolve_upload_path(subpath: str, uploads_root: Path) -> Path:
    """Resolve an upload subpath strictly inside uploads_root/{menus,avatars}/ with symlink/traversal guards."""
    if not isinstance(subpath, str) or not subpath or not subpath.strip():
        raise UnsafeUploadPathError("文件路径不能为空")
    if "\x00" in subpath or "\\" in subpath or ":" in subpath or subpath.startswith("/"):
        raise UnsafeUploadPathError("文件路径包含非法字符")

    parts = subpath.split("/")
    if len(parts) < 2:
        raise UnsafeUploadPathError("文件路径缺少目录前缀")
    if parts[0] not in ALLOWED_UPLOAD_SUBDIRS:
        raise UnsafeUploadPathError(f"不允许访问目录: {parts[0]!r}")

    for seg in parts:
        if not seg or seg in (".", "..") or seg.startswith("."):
            raise UnsafeUploadPathError("路径段非法")

    root = Path(uploads_root).resolve(strict=False)
    raw_target = root.joinpath(*parts)
    resolved = raw_target.resolve(strict=False)

    if resolved == root or not resolved.is_relative_to(root):
        raise UnsafeUploadPathError("路径越界，已拒绝访问")

    if not resolved.exists():
        raise UploadNotFoundError("请求的图片不存在")
    if not resolved.is_file():
        raise UnsafeUploadPathError("目标不是常规文件")

    return resolved


class ImageStore:
    """Convenience service wrapper around local menu/avatar storage bound to a Settings or uploads_root."""

    def __init__(
        self,
        uploads_root: Path | str | None = None,
        *,
        settings: Settings | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._uploads_root = (
            Path(uploads_root).expanduser().resolve()
            if uploads_root is not None
            else self._settings.uploads_dir.resolve()
        )

    @property
    def uploads_root(self) -> Path:
        return self._uploads_root

    def ensure_dirs(self) -> None:
        (self._uploads_root / "menus").mkdir(parents=True, exist_ok=True)
        (self._uploads_root / "avatars").mkdir(parents=True, exist_ok=True)

    def save_menu_images(
        self, raw_bytes: bytes, crop_box: CropBox | None = None
    ) -> StoredMenuImages:
        return save_menu_images(
            raw_bytes,
            self._uploads_root,
            crop_box=crop_box,
            max_bytes=self._settings.menu_max_upload_bytes,
            min_dim=self._settings.menu_min_width,
            min_crop_dim=self._settings.menu_min_crop_width,
            low_res_width=self._settings.menu_low_res_tip_width,
            max_display_dim=self._settings.menu_max_saved_dimension,
            thumb_max_dim=self._settings.menu_thumb_max_width,
            webp_quality=self._settings.menu_webp_quality,
            crop_webp_quality=self._settings.menu_crop_webp_quality,
            thumb_webp_quality=self._settings.menu_thumb_webp_quality,
        )

    def save_avatar_image(
        self, raw_bytes: bytes, crop_box: CropBox | None = None
    ) -> StoredAvatarImage:
        return save_avatar_image(
            raw_bytes,
            self._uploads_root,
            crop_box=crop_box,
            max_bytes=self._settings.avatar_max_upload_bytes,
            min_dim=self._settings.avatar_min_width,
            min_crop_dim=self._settings.avatar_min_crop_width,
            output_size=self._settings.avatar_output_size,
            webp_quality=self._settings.avatar_webp_quality,
        )

    def resolve_upload_path(self, subpath: str) -> Path:
        return resolve_upload_path(subpath, self._uploads_root)
