export type MealSlot = "breakfast" | "lunch" | "dinner";

/** Workweek days rendered in the menu (Monday = 1 .. Friday = 5) */
export type DayOfWeek = 1 | 2 | 3 | 4 | 5;

/** Full ISO-8601 weekday returned by server (Monday = 1 .. Sunday = 7) */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

/** ISO-8601 week key in Asia/Shanghai, format "YYYY-Www" e.g. "2026-W52" */
export type WeekKey = string;

/** Clarity grade thresholds: >=85 ultra, >=70 hd, >=55 fair, <55 blurry */
export type ClarityGrade = "ultra" | "hd" | "fair" | "blurry";

export interface ClarityBreakdown {
  resolution: number;
  sharpness: number;
  gradient: number;
  contrast: number;
  exposure: number;
  glareRatio: number;
  tips: string[];
}

export type ReviewReason =
  | "glare"
  | "low_confidence"
  | "empty_cell"
  | (string & {});

export type AvatarType = "preset" | "upload" | "badge";

export type BadgeCode =
  | "first_upload_hero"
  | "hd_hunter"
  | "dual_verifier"
  | "fog_breaker"
  | "eagle_proofreader"
  | "canteen_guardian";

export type PointReasonCode =
  | "FIRST_UPLOAD"
  | "CLARITY_UPGRADE"
  | "ULTRA_HD_BONUS"
  | "COMPARE_UPLOAD"
  | "GLARE_FILL"
  | "DISH_EDIT"
  | "CROSS_VERIFY";

/** Normalized 0..1 crop rectangle sent as JSON string in multipart/form-data */
export interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ThemeAccent = "finance" | "ink";
export type StyleViewIndex = 0 | 1 | 2 | 3;
export type BottomTab = "menu" | "upload" | "leaderboard" | "profile";

export interface ApiErrorData {
  status: number;
  message: string;
  code?: string;
  existingSubmissionId?: string;
  fieldErrors?: Array<{ field: string; message: string }>;
  raw?: unknown;
}
