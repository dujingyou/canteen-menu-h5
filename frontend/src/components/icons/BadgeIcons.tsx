import type { BadgeCode } from "../../types";

interface BadgeEmblemProps {
  code: BadgeCode | string;
  size?: number;
  className?: string;
}

export function BadgeEmblem({ code, size = 20, className }: BadgeEmblemProps) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className,
    "aria-hidden": true,
  };

  switch (code) {
    case "first_upload_hero":
      return (
        <svg {...common}>
          <path d="M5 21V4" />
          <path d="M5 4h11l-2 4 2 4H5" />
        </svg>
      );
    case "hd_hunter":
      return (
        <svg {...common}>
          <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
          <circle cx="12" cy="12" r="3.5" />
          <circle cx="12" cy="12" r="0.8" fill="currentColor" />
        </svg>
      );
    case "dual_verifier":
      return (
        <svg {...common}>
          <rect x="3" y="6" width="12" height="12" rx="2" />
          <path d="M9 6V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-2" />
          <path d="M7 12l2 2 3.5-3.5" />
        </svg>
      );
    case "fog_breaker":
      return (
        <svg {...common}>
          <path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6z" />
          <circle cx="12" cy="12" r="2.8" />
          <path d="M12 2v2M19 5l-1.4 1.4M5 5l1.4 1.4" />
        </svg>
      );
    case "eagle_proofreader":
      return (
        <svg {...common}>
          <rect x="4" y="3" width="12" height="16" rx="2" />
          <path d="M8 8h4M8 12h4" />
          <circle cx="16.5" cy="16.5" r="3" />
          <path d="M19 19l2 2" />
        </svg>
      );
    case "canteen_guardian":
    default:
      return (
        <svg {...common}>
          <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" />
          <path d="M9.5 12.2l1.8 1.8 3.6-3.8" />
        </svg>
      );
  }
}
