import type {
  ClarityBreakdown,
  ClarityGrade,
  DayOfWeek,
  IsoWeekday,
  MealSlot,
  ReviewReason,
  WeekKey,
} from "./common";
import type { UploaderSummaryDTO, UserDTO } from "./user";

export interface DishItemDTO {
  id: string;
  weekKey: WeekKey;
  mealSlot: MealSlot;
  dayOfWeek: DayOfWeek;
  category: string;
  name: string;
  priceYuan: number | null;
  tags: string[];
  sortOrder: number;
  ocrConfidence: number | null;
  needsReview: boolean;
  reviewReason: ReviewReason | null;
  confirmCount: number;
  cravingCount: number;
  userCraved: boolean;
  sourceSubmissionId: string | null;
  lastEditorNickname: string | null;
  updatedAt: string;
}

export interface SubmissionSummaryDTO {
  id: string;
  weekKey: WeekKey;
  mealSlot: MealSlot;
  status: "draft" | "confirmed";
  uploader: UploaderSummaryDTO;
  originalUrl: string;
  croppedUrl: string;
  thumbUrl: string;
  width: number;
  height: number;
  clarityScore: number;
  clarityGrade: ClarityGrade;
  clarityBreakdown: ClarityBreakdown;
  ocrConfidence: number;
  parsedTitle: string | null;
  parsedDateRange: string | null;
  isCanonical: boolean;
  isMarkedIncomplete: boolean;
  pointsAwarded: number;
  createdAt: string;
  confirmedAt: string | null;
}

export interface RevisionItemDTO {
  id: string;
  weekKey: WeekKey;
  mealSlot: MealSlot;
  actionType: string;
  actorNickname?: string;
  user?: UploaderSummaryDTO;
  submissionId?: string | null;
  note?: string | null;
  pointsAwarded: number;
  diffSummary?: Record<string, unknown> | null;
  createdAt: string;
}

export interface MealSlotMenuDTO {
  mealSlot: MealSlot;
  hasMenu: boolean;
  sheetTitle: string | null;
  dateRangeText: string | null;
  canonicalSubmission: SubmissionSummaryDTO | null;
  submissionCount: number;
  glarePendingCount: number;
  dishes: DishItemDTO[];
  topCravingsToday: DishItemDTO[];
}

export interface WeekMenuResponse {
  weekKey: WeekKey;
  weekStartDate: string;
  weekEndDate: string;
  label: string;
  isCurrentWeek: boolean;
  todayDayOfWeek: IsoWeekday;
  isWeekend: boolean;
  suggestedMealSlot: MealSlot;
  isDemo?: boolean;
  canGoPrev?: boolean;
  canGoNext?: boolean;
  nextWeekHasMenu?: boolean;
  slots: Record<MealSlot, MealSlotMenuDTO>;
  recentRevisions: RevisionItemDTO[];
}

export interface SubmissionsListResponse {
  weekKey: WeekKey;
  mealSlot: MealSlot;
  submissions: SubmissionSummaryDTO[];
}

export interface SetCanonicalRequest {
  markPreviousIncomplete?: boolean;
  reason?: string;
}

export interface SetCanonicalResponse {
  canonicalSubmission: SubmissionSummaryDTO;
  submissions: SubmissionSummaryDTO[];
}

export interface CraveDishResponse {
  dishId: string;
  cravingCount: number;
  userCraved: boolean;
  topCravingsToday: DishItemDTO[];
}

export interface QuickEditDishRequest {
  name?: string;
  priceYuan?: number | null;
  clearPrice?: boolean;
  category?: string;
  confirmOnly?: boolean;
  note?: string;
}

export interface QuickEditDishResponse {
  dish: DishItemDTO;
  pointsAwarded: number;
  user: UserDTO;
}
