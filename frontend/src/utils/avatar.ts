import type { BadgeAvatarConfig } from "../types";

const DEFAULT_BG = "#1B4F9C";
const DEFAULT_FG = "#FFFFFF";
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function sanitizeInitials(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/\p{Extended_Pictographic}/gu, "")
    .trim()
    .slice(0, 2);
  if (cleaned.length > 0) return cleaned;
  const fallbackClean = fallback
    .replace(/\p{Extended_Pictographic}/gu, "")
    .trim()
    .slice(0, 1);
  return fallbackClean || "食";
}

export function parseBadgeAvatarValue(
  raw: string,
  fallbackNickname = "食"
): BadgeAvatarConfig {
  const trimmed = (raw || "").trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        initials?: string;
        text?: string;
        bg?: string;
        fg?: string;
      };
      return {
        initials: sanitizeInitials(
          parsed.initials ?? parsed.text ?? "",
          fallbackNickname
        ),
        bg: parsed.bg && HEX_COLOR_RE.test(parsed.bg) ? parsed.bg : DEFAULT_BG,
        fg: parsed.fg && HEX_COLOR_RE.test(parsed.fg) ? parsed.fg : DEFAULT_FG,
      };
    } catch {
      // fall through
    }
  }

  if (trimmed.includes("|")) {
    const parts = trimmed.split("|").map((p) => p.trim());
    if (parts[0] && HEX_COLOR_RE.test(parts[0])) {
      return {
        initials: sanitizeInitials(parts[1] ?? "", fallbackNickname),
        bg: parts[0],
        fg: parts[2] && HEX_COLOR_RE.test(parts[2]) ? parts[2] : DEFAULT_FG,
      };
    }
    return {
      initials: sanitizeInitials(parts[0] ?? "", fallbackNickname),
      bg: parts[1] && HEX_COLOR_RE.test(parts[1]) ? parts[1] : DEFAULT_BG,
      fg: parts[2] && HEX_COLOR_RE.test(parts[2]) ? parts[2] : DEFAULT_FG,
    };
  }

  return {
    initials: sanitizeInitials(trimmed, fallbackNickname),
    bg: DEFAULT_BG,
    fg: DEFAULT_FG,
  };
}

export function serializeBadgeAvatarValue(config: BadgeAvatarConfig): string {
  return JSON.stringify({
    initials: sanitizeInitials(config.initials, "食"),
    bg: HEX_COLOR_RE.test(config.bg) ? config.bg : DEFAULT_BG,
    fg: HEX_COLOR_RE.test(config.fg) ? config.fg : DEFAULT_FG,
  });
}

export function isSafeLocalUploadUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return (
    url.startsWith("/uploads/") ||
    url.startsWith("./uploads/") ||
    url.startsWith("blob:") ||
    url.startsWith("data:image/")
  );
}
