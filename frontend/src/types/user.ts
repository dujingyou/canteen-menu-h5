import type { AvatarType, BadgeCode } from "./common";

export interface BadgeDTO {
  code: BadgeCode | (string & {});
  name: string;
  description: string;
  unlockedAt?: string | null;
}

export interface UploaderSummaryDTO {
  id: string;
  nickname: string;
  avatarType: AvatarType;
  avatarValue: string;
}

export interface UserDTO extends UploaderSummaryDTO {
  totalPoints: number;
  weeklyPoints?: number;
  uploadsCount: number;
  canonicalWins: number;
  glareFillsCount: number;
  correctionsCount: number;
  verificationsCount: number;
  badges?: BadgeDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface UserMeResponse {
  user: UserDTO;
  clientToken?: string;
}

export interface PatchUserRequest {
  nickname?: string;
  avatarType?: AvatarType;
  avatarValue?: string;
}

export interface PatchUserResponse {
  user: UserDTO;
}

export interface AvatarUploadResponse {
  user: UserDTO;
}

export interface BadgeAvatarConfig {
  initials: string;
  bg: string;
  fg: string;
}
