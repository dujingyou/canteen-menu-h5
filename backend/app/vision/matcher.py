"""SHA-256 exact hash, 64-bit dHash perceptual hash & 64x64 NCC visual similarity."""

from __future__ import annotations

import hashlib

import cv2
import numpy as np


def compute_sha256(raw_bytes: bytes) -> str:
    """Return lowercase 64-char SHA-256 hex digest of raw bytes."""
    return hashlib.sha256(raw_bytes).hexdigest()


def compute_dhash(img_bgr: np.ndarray, hash_size: int = 8) -> str:
    """Compute 64-bit difference hash (dHash) returned as 16-char lowercase hex."""
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY) if img_bgr.ndim == 3 else img_bgr
    resized = cv2.resize(gray, (hash_size + 1, hash_size), interpolation=cv2.INTER_AREA)
    diff = resized[:, 1:] > resized[:, :-1]
    bits = diff.flatten()
    value = 0
    for bit in bits:
        value = (value << 1) | int(bool(bit))
    hex_len = (hash_size * hash_size) // 4
    return f"{value:0{hex_len}x}"


def dhash_hamming_distance(h1: str, h2: str) -> int:
    """Return Hamming distance between two equal-length hex hashes."""
    if not h1 or not h2:
        return 64
    v1 = int(h1, 16)
    v2 = int(h2, 16)
    return (v1 ^ v2).bit_count()


def compute_visual_similarity(img1_bgr: np.ndarray, img2_bgr: np.ndarray, size: int = 64) -> float:
    """Compute normalized cross-correlation (NCC) similarity mapped to 0..100."""
    if img1_bgr is None or img2_bgr is None or img1_bgr.size == 0 or img2_bgr.size == 0:
        return 0.0
    g1 = cv2.cvtColor(img1_bgr, cv2.COLOR_BGR2GRAY) if img1_bgr.ndim == 3 else img1_bgr
    g2 = cv2.cvtColor(img2_bgr, cv2.COLOR_BGR2GRAY) if img2_bgr.ndim == 3 else img2_bgr
    r1 = cv2.resize(g1, (size, size), interpolation=cv2.INTER_AREA).astype(np.float32)
    r2 = cv2.resize(g2, (size, size), interpolation=cv2.INTER_AREA).astype(np.float32)
    r1 -= r1.mean()
    r2 -= r2.mean()
    denom = float(np.linalg.norm(r1) * np.linalg.norm(r2))
    if denom < 1e-6:
        return 0.0
    ncc = float(np.sum(r1 * r2) / denom)
    return round(max(0.0, min(100.0, ((ncc + 1.0) * 0.5) * 100.0)), 1)
