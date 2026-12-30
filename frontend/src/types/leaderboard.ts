import type { MealSlot, WeekKey } from "./common";
import type { BadgeDTO, UploaderSummaryDTO } from "./user";

export type LeaderboardScope = "week" | "all";

/**
 * Matches backend/app/schemas.py LeaderboardEntryDTO (flat fields)
 * while remaining defensively compatible with nested `user`.
 */
export interface LeaderboardEntryDTO {
  rank: number;
  userId?: string;
  nickname?: string;
  avatarType?: UploaderSummaryDTO["avatarType"];
  avatarValue?: string;
  user?: UploaderSummaryDTO;
  points: number;
  totalPoints?: number;
  uploadsCount: number;
  canonicalWins: number;
  glareFillsCount: number;
  correctionsCount: number;
  verificationsCount: number;
  badges: BadgeDTO[];
  isCurrentUser?: boolean;
}

export interface MyRankDTO {
  rank: number | null;
  points: number;
  pointsToNextRank: number;
  entry: LeaderboardEntryDTO | null;
}

export interface ActivityFeedItemDTO {
  id: string;
  weekKey: WeekKey;
  mealSlot: MealSlot;
  actionType: string;
  user: UploaderSummaryDTO;
  submissionId?: string | null;
  diffSummary?: Record<string, unknown> | null;
  note?: string | null;
  summary?: string;
  pointsAwarded: number;
  createdAt: string;
}

export interface LeaderboardResponse {
  scope: LeaderboardScope;
  weekKey: WeekKey | null;
  entries: LeaderboardEntryDTO[];
  myRank: MyRankDTO | null;
  recentActivities: ActivityFeedItemDTO[];
}

export function resolveLeaderboardUser(
  entry: LeaderboardEntryDTO
): UploaderSummaryDTO {
  if (entry.user) {
    return entry.user;
  }
  return {
    id: entry.userId ?? `rank-${entry.rank}`,
    nickname: entry.nickname ?? "同事",
    avatarType: entry.avatarType ?? "preset",
    avatarValue: entry.avatarValue ?? "chef-blue",
  };
}
