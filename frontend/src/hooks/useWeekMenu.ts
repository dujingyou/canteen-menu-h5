import { useCallback, useEffect, useRef, useState } from "react";
import { apiClient, ApiClientError } from "../api/client";
import type {
  DayOfWeek,
  DishItemDTO,
  MealSlot,
  QuickEditDishRequest,
  StyleViewIndex,
  UserDTO,
  WeekKey,
  WeekMenuResponse,
} from "../types";
import {
  clampDayToWorkweek,
  getCurrentShanghaiWeekInfo,
  isValidWeekKey,
  shiftWeekKey,
} from "../utils/week";

interface InitialUrlParams {
  weekKey?: WeekKey;
  day?: DayOfWeek;
  meal?: MealSlot;
  style?: StyleViewIndex;
}

function readInitialUrlParams(): InitialUrlParams {
  if (typeof window === "undefined") return {};
  try {
    const params = new URLSearchParams(window.location.search);
    const out: InitialUrlParams = {};
    const w = params.get("week");
    if (w && isValidWeekKey(w)) out.weekKey = w;
    const d = Number(params.get("day"));
    if (d >= 1 && d <= 5) out.day = d as DayOfWeek;
    const m = params.get("meal");
    if (m === "breakfast" || m === "lunch" || m === "dinner") out.meal = m;
    const s = Number(params.get("style"));
    if (s >= 0 && s <= 3) out.style = s as StyleViewIndex;
    return out;
  } catch {
    return {};
  }
}

export interface UseWeekMenuOptions {
  onToast: (message: string) => void;
  onSyncUser?: (user: UserDTO) => void;
}

export function useWeekMenu({ onToast, onSyncUser }: UseWeekMenuOptions) {
  const initialShanghai = useRef(getCurrentShanghaiWeekInfo());
  const urlParams = useRef(readInitialUrlParams());
  const hasAutoAlignedRef = useRef(false);

  const [weekKey, setWeekKey] = useState<WeekKey>(
    urlParams.current.weekKey ?? initialShanghai.current.weekKey
  );
  const [selectedMeal, setSelectedMeal] = useState<MealSlot>(
    urlParams.current.meal ?? initialShanghai.current.suggestedMealSlot
  );
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(
    urlParams.current.day ?? initialShanghai.current.defaultSelectedDay
  );
  const [isDemo, setIsDemo] = useState(false);
  const [weekMenu, setWeekMenu] = useState<WeekMenuResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMenu = useCallback(
    async (targetWeekKey: WeekKey, demoMode: boolean) => {
      setLoading(true);
      setError(null);
      try {
        const data = demoMode
          ? await apiClient.getDemoMenu()
          : await apiClient.getWeekMenu(targetWeekKey);
        setWeekMenu(data);

        if (!demoMode && !hasAutoAlignedRef.current) {
          hasAutoAlignedRef.current = true;
          if (!urlParams.current.day) {
            setSelectedDay(
              data.isWeekend ? 5 : clampDayToWorkweek(data.todayDayOfWeek)
            );
          }
          if (!urlParams.current.meal && data.suggestedMealSlot) {
            setSelectedMeal(data.suggestedMealSlot);
          }
        }
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 400 || err.status === 422)) {
          onToast("周次格式无效，已切换至本周");
          const currentWk = getCurrentShanghaiWeekInfo().weekKey;
          setWeekKey(currentWk);
          try {
            const fallbackData = await apiClient.getWeekMenu(currentWk);
            setWeekMenu(fallbackData);
          } catch (fallbackErr) {
            setError(
              fallbackErr instanceof ApiClientError
                ? fallbackErr.message
                : "菜单加载失败"
            );
          }
        } else {
          setError(err instanceof ApiClientError ? err.message : "菜单加载失败");
        }
      } finally {
        setLoading(false);
      }
    },
    [onToast]
  );

  useEffect(() => {
    void fetchMenu(weekKey, isDemo);
  }, [weekKey, isDemo, fetchMenu]);

  const navigateWeek = useCallback(
    (delta: number) => {
      setIsDemo(false);
      setWeekKey((prev) => shiftWeekKey(prev, delta));
    },
    []
  );

  const jumpToNextMonday = useCallback(() => {
    setIsDemo(false);
    setWeekKey((prev) => shiftWeekKey(prev, 1));
    setSelectedDay(1);
  }, []);

  const enterDemoMode = useCallback(() => {
    setIsDemo(true);
  }, []);

  const exitDemoMode = useCallback(() => {
    setIsDemo(false);
  }, []);

  const refresh = useCallback(async () => {
    await fetchMenu(weekKey, isDemo);
  }, [fetchMenu, weekKey, isDemo]);

  const toggleCrave = useCallback(
    async (dish: DishItemDTO) => {
      if (isDemo || weekMenu?.isDemo) {
        onToast("示例模式仅供预览，不会计入真实想吃票数");
        return null;
      }

      const prevCraved = dish.userCraved;
      const prevCount = dish.cravingCount;
      const optimisticCraved = !prevCraved;
      const optimisticCount = Math.max(0, prevCount + (optimisticCraved ? 1 : -1));

      setWeekMenu((current) => {
        if (!current) return current;
        const slot = current.slots[dish.mealSlot];
        if (!slot) return current;
        return {
          ...current,
          slots: {
            ...current.slots,
            [dish.mealSlot]: {
              ...slot,
              dishes: slot.dishes.map((d) =>
                d.id === dish.id
                  ? { ...d, userCraved: optimisticCraved, cravingCount: optimisticCount }
                  : d
              ),
            },
          },
        };
      });

      try {
        const res = await apiClient.toggleDishCrave(dish.id);
        setWeekMenu((current) => {
          if (!current) return current;
          const slot = current.slots[dish.mealSlot];
          if (!slot) return current;
          return {
            ...current,
            slots: {
              ...current.slots,
              [dish.mealSlot]: {
                ...slot,
                dishes: slot.dishes.map((d) =>
                  d.id === dish.id
                    ? { ...d, userCraved: res.userCraved, cravingCount: res.cravingCount }
                    : d
                ),
                topCravingsToday:
                  res.topCravingsToday && res.topCravingsToday.length > 0
                    ? res.topCravingsToday
                    : slot.topCravingsToday,
              },
            },
          };
        });
        return res;
      } catch (err) {
        // Revert optimistic update
        setWeekMenu((current) => {
          if (!current) return current;
          const slot = current.slots[dish.mealSlot];
          if (!slot) return current;
          return {
            ...current,
            slots: {
              ...current.slots,
              [dish.mealSlot]: {
                ...slot,
                dishes: slot.dishes.map((d) =>
                  d.id === dish.id
                    ? { ...d, userCraved: prevCraved, cravingCount: prevCount }
                    : d
                ),
              },
            },
          };
        });
        const msg =
          err instanceof ApiClientError && err.status === 404
            ? "该菜品已更新，正在刷新菜单"
            : "网络异常，操作未生效";
        onToast(msg);
        if (err instanceof ApiClientError && err.status === 404) {
          void fetchMenu(weekKey, isDemo);
        }
        return null;
      }
    },
    [isDemo, weekMenu?.isDemo, onToast, fetchMenu, weekKey]
  );

  const quickEditDish = useCallback(
    async (dish: DishItemDTO, payload: QuickEditDishRequest) => {
      if (isDemo || weekMenu?.isDemo) {
        onToast("示例模式不支持真实核对与编辑");
        return null;
      }
      const res = await apiClient.quickEditDish(dish.id, payload);
      setWeekMenu((current) => {
        if (!current) return current;
        const slot = current.slots[dish.mealSlot];
        if (!slot) return current;
        const nextDishes = slot.dishes.map((d) =>
          d.id === res.dish.id ? res.dish : d
        );
        const glarePendingCount = nextDishes.filter((d) => d.needsReview).length;
        return {
          ...current,
          slots: {
            ...current.slots,
            [dish.mealSlot]: {
              ...slot,
              dishes: nextDishes,
              glarePendingCount,
            },
          },
        };
      });
      if (res.user && onSyncUser) {
        onSyncUser(res.user);
      }
      if (res.pointsAwarded > 0) {
        onToast(
          payload.confirmOnly
            ? `核对成功，获得 +${res.pointsAwarded} 贡献分`
            : `修正已保存，获得 +${res.pointsAwarded} 贡献分`
        );
      } else {
        onToast(payload.confirmOnly ? "已记录核对" : "已保存修改");
      }
      return res;
    },
    [isDemo, weekMenu?.isDemo, onToast, onSyncUser]
  );

  return {
    weekKey,
    setWeekKey,
    selectedMeal,
    setSelectedMeal,
    selectedDay,
    setSelectedDay,
    initialStyleIndex: urlParams.current.style ?? (0 as StyleViewIndex),
    isDemo: isDemo || Boolean(weekMenu?.isDemo),
    weekMenu,
    loading,
    error,
    navigateWeek,
    jumpToNextMonday,
    enterDemoMode,
    exitDemoMode,
    refresh,
    toggleCrave,
    quickEditDish,
  };
}
