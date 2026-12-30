import type { IsoWeekday, MealSlot, WeekKey } from "./common";

export interface HealthResponse {
  status: "ok" | (string & {});
  dbReady: boolean;
  ocrReady: boolean;
  offlineModels: string[];
  serverTime: string;
  currentWeekKey: WeekKey;
  currentDayOfWeek: IsoWeekday;
  suggestedMealSlot: MealSlot;
}
