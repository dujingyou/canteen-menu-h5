import type {
  DayOfWeek,
  MealSlot,
  PointReasonCode,
  ReviewReason,
  WeekKey,
} from "./common";
import type { SubmissionSummaryDTO } from "./menu";
import type { BadgeDTO, UserDTO } from "./user";

export interface DuplicateWarningDTO {
  type: "near_duplicate";
  matchedSubmissionId: string;
  hammingDistance: number;
  message: string;
}

export interface ParsedDishDraftDTO {
  tempId: string;
  dayOfWeek: DayOfWeek;
  category: string;
  name: string;
  priceYuan: number | null;
  ocrConfidence: number;
  needsReview: boolean;
  reviewReason: ReviewReason | null;
  tags: string[];
}

export interface GlareCellDTO {
  dayOfWeek: DayOfWeek;
  category: string;
  reason: ReviewReason;
  ocrConfidence: number;
}

export interface DiffItemRecord {
  dishId?: string | null;
  existingDishId?: string | null;
  tempId?: string | null;
  dayOfWeek?: DayOfWeek;
  category?: string;
  name?: string;
  oldName?: string | null;
  newName?: string | null;
  beforeName?: string;
  afterName?: string;
  priceYuan?: number | null;
  oldPriceYuan?: number | null;
  newPriceYuan?: number | null;
  beforePriceYuan?: number | null;
  afterPriceYuan?: number | null;
  similarity?: number | null;
  wasNeedsReview?: boolean;
  reason?: string | null;
}

export type DiffEntry = DiffItemRecord | string;

export interface DiffSummaryDTO {
  added: DiffEntry[];
  modified: DiffEntry[];
  removed: DiffEntry[];
  confirmed: DiffEntry[];
  glareFilled: DiffEntry[];
}

export interface AnalyzeSubmissionResponse {
  draftId: string;
  weekKey: WeekKey;
  mealSlot: MealSlot;
  submission: SubmissionSummaryDTO;
  duplicateWarning: DuplicateWarningDTO | null;
  lowResTip: string | null;
  willUpgradeCanonical: boolean;
  currentCanonical: SubmissionSummaryDTO | null;
  visualMatchScore: number;
  parsedDishes: ParsedDishDraftDTO[];
  glareCells: GlareCellDTO[];
  diffSummary: DiffSummaryDTO;
}

export interface ConfirmDishInput {
  id: string | null;
  dayOfWeek: DayOfWeek;
  category: string;
  name: string;
  priceYuan: number | null;
  tags: string[];
  needsReview: boolean;
  reviewReason: ReviewReason | null;
  sortOrder?: number | null;
}

export type ApplyDiffMode = "merge" | "confirm_only";

export interface ConfirmSubmissionRequest {
  sheetTitle?: string | null;
  dateRangeText?: string | null;
  dishes: ConfirmDishInput[];
  confirmedDishIds: string[];
  applyDiffMode: ApplyDiffMode;
  note?: string | null;
}

export interface PointBreakdownItemDTO {
  reasonCode: PointReasonCode | (string & {});
  label: string;
  points: number;
}

export interface ConfirmSubmissionResponse {
  submission: SubmissionSummaryDTO;
  canonicalUpgraded: boolean;
  previousClarityScore: number | null;
  pointsBreakdown: PointBreakdownItemDTO[];
  totalPointsAwarded: number;
  newBadges: BadgeDTO[];
  user: UserDTO;
}
