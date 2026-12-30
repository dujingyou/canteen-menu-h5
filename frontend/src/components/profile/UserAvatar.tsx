import { useState } from "react";
import type { AvatarType } from "../../types";
import { isSafeLocalUploadUrl } from "../../utils/avatar";

/**
 * Simple photo-only avatar component.
 * Displays the user's uploaded photo if present, otherwise a clean neutral placeholder silhouette
 * (no vector food/badge illustrations and no Chinese characters inside the avatar circle).
 */
export function PresetAvatarSvg({
  size = 24,
}: {
  presetId?: string;
  size?: number;
}) {
  const iconSize = Math.max(12, Math.round(size * 0.54));
  return (
    <span
      className="inline-flex items-center justify-center rounded-full shrink-0 border border-[var(--cf-border)]"
      style={{
        width: size,
        height: size,
        backgroundColor: "var(--cf-surface-muted)",
        color: "var(--cf-ink-muted)",
      }}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="8.5" r="3.5" />
        <path d="M5 19.5a7 7 0 0 1 14 0" />
      </svg>
    </span>
  );
}

interface UserAvatarProps {
  avatarType?: AvatarType;
  avatarValue?: string;
  nickname?: string;
  size?: number;
  roundedClass?: string;
  className?: string;
}

export function UserAvatar({
  avatarType = "upload",
  avatarValue = "",
  nickname = "同事",
  size = 24,
  roundedClass = "rounded-full",
  className = "",
}: UserAvatarProps) {
  const [imgBroken, setImgBroken] = useState(false);

  if (avatarType === "upload" && !imgBroken && isSafeLocalUploadUrl(avatarValue)) {
    return (
      <img
        src={avatarValue}
        alt={nickname}
        width={size}
        height={size}
        onError={() => setImgBroken(true)}
        className={`object-cover shrink-0 border border-[var(--cf-border)] ${roundedClass} ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }

  const iconSize = Math.max(12, Math.round(size * 0.54));
  return (
    <span
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 border border-[var(--cf-border)] ${roundedClass} ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: "var(--cf-surface-muted)",
        color: "var(--cf-ink-muted)",
      }}
      aria-label={nickname}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="8.5" r="3.5" />
        <path d="M5 19.5a7 7 0 0 1 14 0" />
      </svg>
    </span>
  );
}
