import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { trackEvent } from "./api/client";
import type { BottomTab, DishItemDTO, MealSlot, StyleViewIndex } from "./types";
import { useProfile } from "./hooks/useProfile";
import { useThemeAccent } from "./hooks/useThemeAccent";
import { useWeekMenu } from "./hooks/useWeekMenu";
import { parseIsoWeekKey } from "./utils/week";
import { IconAlertTriangle, IconCalendar } from "./components/icons";
import { BottomNav } from "./components/layout/BottomNav";
import { BroadcastChannelBar } from "./components/layout/BroadcastChannelBar";
import { MobileShell } from "./components/layout/MobileShell";
import { PasscodeGate, isGateUnlockedLocally } from "./components/layout/PasscodeGate";
import { ShareSiteModal } from "./components/layout/ShareSiteModal";
import { Toast } from "./components/layout/Toast";
import { TopBar } from "./components/layout/TopBar";
import { WeekdayStrip } from "./components/layout/WeekdayStrip";
import { MEAL_SLOT_META } from "./constants/gamification";
import { getActiveDaysForWeek } from "./constants/holidays2027";
import { DailyCompactView } from "./components/menu/DailyCompactView";
import { DishActionSheet } from "./components/menu/DishActionSheet";
import { EmptySofaState } from "./components/menu/EmptySofaState";
import { HotFilterView } from "./components/menu/HotFilterView";
import { PhotoProofView } from "./components/menu/PhotoProofView";
import { PosterModal } from "./components/menu/PosterModal";
import { SwipeDeck } from "./components/menu/SwipeDeck";
import { WeeklyMatrixView } from "./components/menu/WeeklyMatrixView";
import { UploadStudio } from "./components/upload/UploadStudio";
import { LeaderboardView } from "./components/leaderboard/LeaderboardView";
import { ProfileDrawer } from "./components/profile/ProfileDrawer";

const DEMO_WATERMARK_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='96'%3E%3Ctext x='18' y='56' fill='%23B45309' fill-opacity='0.06' font-size='14' font-family='sans-serif' transform='rotate(-18 80 48)'%3E%E7%A4%BA%E4%BE%8B%E9%A2%84%E8%A7%88%3C/text%3E%3C/svg%3E";

export default function App() {
  const [gateUnlocked, setGateUnlocked] = useState<boolean>(() =>
    isGateUnlockedLocally()
  );
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    if (toastTimerRef.current != null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
    }, 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current != null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const trackedPageViewRef = useRef(false);
  useEffect(() => {
    if (gateUnlocked && !trackedPageViewRef.current) {
      trackedPageViewRef.current = true;
      trackEvent("page_view", { path: window.location.pathname });
    }
  }, [gateUnlocked]);

  const { accent } = useThemeAccent();
  const { user, updateProfile, uploadAvatar, syncUser } = useProfile();

  const {
    weekKey,
    setWeekKey,
    selectedMeal,
    setSelectedMeal,
    selectedDay,
    setSelectedDay,
    initialStyleIndex,
    isDemo,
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
  } = useWeekMenu({ onToast: showToast, onSyncUser: syncUser });

  const [bottomTab, setBottomTab] = useState<BottomTab>("menu");
  const [styleIndex, setStyleIndex] = useState<StyleViewIndex>(initialStyleIndex);
  const [selectedDishId, setSelectedDishId] = useState<string | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [shareSiteOpen, setShareSiteOpen] = useState(false);
  const [uploadJob, setUploadJob] = useState<{
    analyzing: boolean;
    hasDraft: boolean;
    mealSlot: MealSlot;
    elapsedSec: number;
  }>({ analyzing: false, hasDraft: false, mealSlot: "lunch", elapsedSec: 0 });
  const handleUploadStatusChange = useCallback(
    (status: { analyzing: boolean; hasDraft: boolean; mealSlot: MealSlot; elapsedSec: number }) => {
      setUploadJob(status);
    },
    []
  );
  const [wideMatrix, setWideMatrix] = useState(false);
  const [onlyGlareTriggerToken, setOnlyGlareTriggerToken] = useState(0);

  const parsedWeek = useMemo(() => parseIsoWeekKey(weekKey), [weekKey]);
  const weekLabel = weekMenu?.label || parsedWeek.label;
  const activeSlot = weekMenu?.slots?.[selectedMeal] ?? null;
  const breakfastEmpty = Boolean(weekMenu && !weekMenu.slots.breakfast.hasMenu);

  const selectedDish: DishItemDTO | null = useMemo(() => {
    if (!selectedDishId || !activeSlot) return null;
    return activeSlot.dishes.find((d) => d.id === selectedDishId) ?? null;
  }, [selectedDishId, activeSlot]);

  const selectedDayInfo =
    parsedWeek.days.find((d) => d.dayOfWeek === selectedDay) ??
    parsedWeek.days[0];

  const handleStartUploadForMeal = (slot: MealSlot) => {
    if (isDemo) {
      exitDemoMode();
    }
    setSelectedMeal(slot);
    setBottomTab("upload");
  };

  const showMenuChrome = bottomTab === "menu";
  const hasVisibleMenu = Boolean(activeSlot && (activeSlot.hasMenu || isDemo));

  const headerNode = (
    <>
      <TopBar
        weekLabel={weekLabel}
        selectedMeal={selectedMeal}
        showMealBar={showMenuChrome}
        breakfastEmpty={breakfastEmpty}
        canGoPrev={weekMenu?.canGoPrev ?? true}
        canGoNext={weekMenu?.canGoNext ?? false}
        overviewActive={styleIndex !== 0}
        user={user}
        onPrevWeek={() => {
          if (weekMenu?.canGoPrev === false) return;
          navigateWeek(-1);
        }}
        onNextWeek={() => {
          if (!weekMenu?.canGoNext) return;
          navigateWeek(1);
        }}
        onSelectMeal={(slot) => {
          trackEvent("meal_view", { meal: slot });
          setSelectedMeal(slot);
          setSelectedDishId(null);
        }}
        onToggleOverview={() => {
          const next = styleIndex === 0 ? 1 : 0;
          trackEvent("view_style_switch", { index: next });
          setStyleIndex(next);
        }}
        onShareSite={() => {
          trackEvent("poster_open", { source: "topbar_share_site" });
          setShareSiteOpen(true);
        }}
        onOpenProfile={() => setBottomTab("profile")}
      />

      {showMenuChrome && (
        <>
          {styleIndex === 0 ? (
            <WeekdayStrip
              days={getActiveDaysForWeek(parsedWeek.weekStartDate) as typeof parsedWeek.days}
              selectedDay={selectedDay}
              isCurrentWeek={Boolean(weekMenu?.isCurrentWeek)}
              todayDayOfWeek={weekMenu?.todayDayOfWeek ?? 1}
              onSelectDay={setSelectedDay}
            />
          ) : (
            <div className="px-3 py-1.5 cf-glass-bar border-b border-[var(--cf-border)]">
              <div className="grid grid-cols-3 p-[3px] rounded-full bg-[var(--cf-surface-muted)] gap-1">
                {[
                  { idx: 1 as const, label: "周表总览" },
                  { idx: 2 as const, label: "原图预览" },
                  { idx: 3 as const, label: "热榜筛选" },
                ].map((tab) => {
                  const active = styleIndex === tab.idx;
                  return (
                    <button
                      key={tab.idx}
                      type="button"
                      data-testid={`overview-tab-${tab.idx}`}
                      onClick={() => {
                        trackEvent("view_style_switch", { index: tab.idx });
                        setStyleIndex(tab.idx);
                      }}
                      className="h-[30px] rounded-full text-[12.5px] cursor-pointer transition-colors"
                      style={{
                        backgroundColor: active ? "var(--cf-surface)" : "transparent",
                        color: active ? "var(--cf-brand)" : "var(--cf-ink-muted)",
                        fontWeight: active ? 700 : 500,
                        boxShadow: active ? "var(--cf-shadow-seg)" : "none",
                      }}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <BroadcastChannelBar onToast={showToast} />
        </>
      )}

      {showMenuChrome && weekMenu?.isWeekend && !isDemo && (
        <div
          data-testid="weekend-banner"
          className="h-[24px] px-3 flex items-center justify-between text-[11px] border-b border-[var(--cf-brand-border)]"
          style={{
            backgroundColor: "var(--cf-brand-soft)",
            color: "var(--cf-brand)",
          }}
        >
          <span className="inline-flex items-center gap-1 font-medium truncate">
            <IconCalendar size={12} />
            <span>周末休餐 · 当前回顾周五菜单</span>
          </span>
          {weekMenu.canGoNext && (
            <button
              type="button"
              onClick={jumpToNextMonday}
              className="font-semibold underline shrink-0 cursor-pointer"
            >
              查看下周一
            </button>
          )}
        </div>
      )}

      {showMenuChrome && isDemo && (
        <div
          data-testid="demo-mode-banner"
          className="h-[26px] px-3 flex items-center justify-between gap-2 text-[11px] font-medium border-b"
          style={{
            backgroundColor: "var(--cf-amber-soft)",
            borderColor: "var(--cf-amber-border)",
            color: "var(--cf-amber)",
          }}
        >
          <span className="inline-flex items-center gap-1 truncate">
            <IconAlertTriangle size={12} className="shrink-0" />
            <span>示例演示模式 · 非真实餐单（不计数据与积分）</span>
          </span>
          <button
            type="button"
            data-testid="demo-exit-btn"
            onClick={exitDemoMode}
            className="font-semibold underline shrink-0 cursor-pointer"
          >
            退出示例
          </button>
        </div>
      )}
    </>
  );

  if (!gateUnlocked) {
    return <PasscodeGate onUnlocked={() => setGateUnlocked(true)} />;
  }

  return (
    <MobileShell
      wideMode={bottomTab === "menu" && styleIndex === 1 && wideMatrix}
      header={headerNode}
      bottomNav={
        <BottomNav
          activeTab={bottomTab}
          uploadBadge={
            uploadJob.analyzing
              ? "analyzing"
              : uploadJob.hasDraft
                ? "ready"
                : null
          }
          onChangeTab={(tab) => {
            setBottomTab(tab);
            setSelectedDishId(null);
          }}
        />
      }
    >
      {/* Background recognition status bar when user switches to other tabs */}
      {bottomTab !== "upload" && (uploadJob.analyzing || uploadJob.hasDraft) && (
        <button
          type="button"
          data-testid="bg-upload-status-bar"
          onClick={() => setBottomTab("upload")}
          className="w-full px-3 py-2 flex items-center justify-between gap-2 text-[11.5px] font-semibold border-b cursor-pointer"
          style={{
            backgroundColor: uploadJob.analyzing
              ? "var(--cf-brand-soft)"
              : "var(--cf-green-soft)",
            borderColor: uploadJob.analyzing
              ? "var(--cf-brand-border)"
              : "var(--cf-green-border, rgba(22,163,74,0.22))",
            color: uploadJob.analyzing ? "var(--cf-brand)" : "var(--cf-green)",
          }}
        >
          <span className="truncate">
            {uploadJob.analyzing
              ? `正在后台处理${MEAL_SLOT_META[uploadJob.mealSlot].shortLabel}菜单，可放心切换页面`
              : `${MEAL_SLOT_META[uploadJob.mealSlot].shortLabel}菜单已处理完成，点击查看`}
          </span>
          <span className="underline shrink-0">查看</span>
        </button>
      )}
      {/* TAB 1: MENU */}
      {bottomTab === "menu" && (
        <div
          className="flex-1 relative"
          style={
            isDemo
              ? { backgroundImage: `url("${DEMO_WATERMARK_SVG}")` }
              : undefined
          }
        >
          {loading && !weekMenu ? (
            <div className="p-4">
              <div className="cf-card p-6 text-center text-[12px] text-[var(--cf-ink-muted)]">
                正在加载本周餐单…
              </div>
            </div>
          ) : error && !weekMenu ? (
            <div className="p-4">
              <div className="cf-card p-5 text-center space-y-2.5">
                <div className="text-[12.5px] text-[var(--cf-danger)]">
                  {error}
                </div>
                <button
                  type="button"
                  onClick={() => void refresh()}
                  className="h-[34px] px-4 rounded-[8px] text-[12px] font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: "var(--cf-brand)" }}
                >
                  重新加载
                </button>
              </div>
            </div>
          ) : !hasVisibleMenu || !activeSlot ? (
            <EmptySofaState
              mealSlot={selectedMeal}
              weekLabel={weekLabel}
              submissionCount={activeSlot?.submissionCount ?? 0}
              onStartUpload={() => handleStartUploadForMeal(selectedMeal)}
              onEnterDemo={enterDemoMode}
            />
          ) : (
            <SwipeDeck
              activeIndex={styleIndex}
              enabled={
                bottomTab === "menu" &&
                selectedDishId === null &&
                !posterOpen
              }
              onChangeIndex={setStyleIndex}
              slides={[
                <DailyCompactView
                  key="daily"
                  slotMenu={activeSlot}
                  selectedDay={selectedDay}
                  isDemo={isDemo}
                  onSelectDish={(dish) => setSelectedDishId(dish.id)}
                  onToggleCrave={(dish) => void toggleCrave(dish)}
                  onJumpToPhotoProof={() => setStyleIndex(2)}
                  onJumpToGlareFilter={() => {
                    setStyleIndex(3);
                    setOnlyGlareTriggerToken((n) => n + 1);
                  }}
                  onSharePoster={() => {
                    trackEvent("poster_open", { meal: selectedMeal, day: selectedDay });
                    setPosterOpen(true);
                  }}
                />,
                <WeeklyMatrixView
                  key="matrix"
                  slotMenu={activeSlot}
                  days={getActiveDaysForWeek(parsedWeek.weekStartDate) as typeof parsedWeek.days}
                  weekLabel={weekLabel}
                  selectedDay={selectedDay}
                  isCurrentWeek={Boolean(weekMenu?.isCurrentWeek)}
                  todayDayOfWeek={weekMenu?.todayDayOfWeek ?? 1}
                  wideMode={wideMatrix}
                  onToggleWideMode={() => setWideMatrix((w) => !w)}
                  onSelectDish={(dish) => setSelectedDishId(dish.id)}
                />,
                <PhotoProofView
                  key="photo"
                  weekKey={weekMenu?.weekKey ?? weekKey}
                  slotMenu={activeSlot}
                  selectedDay={selectedDay}
                  isDemo={isDemo}
                  onSelectDish={(dish) => setSelectedDishId(dish.id)}
                  onCanonicalChanged={refresh}
                  onToast={showToast}
                />,
                <HotFilterView
                  key="hot"
                  slotMenu={activeSlot}
                  selectedDay={selectedDay}
                  selectedDateStr={selectedDayInfo.dateStr}
                  weekLabel={weekLabel}
                  isDemo={isDemo}
                  focusSearchToken={0}
                  onlyGlareTriggerToken={onlyGlareTriggerToken}
                  onSelectDish={(dish) => setSelectedDishId(dish.id)}
                  onToggleCrave={(dish) => void toggleCrave(dish)}
                  onOpenPoster={() => setPosterOpen(true)}
                  onToast={showToast}
                />,
              ]}
            />
          )}
        </div>
      )}

      {/* Context-aware bottom-right floating Share button (分享今日 / 分享本周) */}
      {showMenuChrome && hasVisibleMenu && (
        <button
          type="button"
          data-testid="floating-share-btn"
          onClick={() => {
            trackEvent("poster_open", {
              mode: styleIndex === 0 ? "daily" : "weekly",
              meal: selectedMeal,
              day: selectedDay,
            });
            setPosterOpen(true);
          }}
          className="cf-spring-press fixed right-4 bottom-[72px] z-20 h-[38px] px-3.5 rounded-full text-[12px] font-semibold text-white inline-flex items-center gap-1.5 shadow-[0_8px_22px_-4px_rgba(29,78,216,0.45)] cursor-pointer"
          style={{ backgroundColor: "var(--cf-brand)" }}
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
            <polyline points="16 6 12 2 8 6" />
            <line x1="12" y1="2" x2="12" y2="15" />
          </svg>
          <span>{styleIndex === 0 ? "分享今日" : "分享本周"}</span>
        </button>
      )}

      {/* TAB 2: UPLOAD STUDIO (kept mounted so background OCR persists across tab switches) */}
      <div className={bottomTab === "upload" ? "block" : "hidden"}>
        <UploadStudio
          weekKey={weekKey}
          initialMealSlot={selectedMeal}
          existingSlotDishes={activeSlot?.dishes ?? []}
          isActive={bottomTab === "upload"}
          onStatusChange={handleUploadStatusChange}
          slotStats={
            weekMenu
              ? {
                  breakfast: {
                    count: weekMenu.slots.breakfast.submissionCount,
                    clarityScore:
                      weekMenu.slots.breakfast.canonicalSubmission?.clarityScore ?? null,
                  },
                  lunch: {
                    count: weekMenu.slots.lunch.submissionCount,
                    clarityScore:
                      weekMenu.slots.lunch.canonicalSubmission?.clarityScore ?? null,
                  },
                  dinner: {
                    count: weekMenu.slots.dinner.submissionCount,
                    clarityScore:
                      weekMenu.slots.dinner.canonicalSubmission?.clarityScore ?? null,
                  },
                }
              : undefined
          }
          onCompleted={({ weekKey: completedWeek, mealSlot: completedMeal, user: updatedUser }) => {
            syncUser(updatedUser);
            setWeekKey(completedWeek);
            setSelectedMeal(completedMeal);
            setBottomTab("menu");
            setStyleIndex(0);
            void refresh();
          }}
          onViewExistingCanonical={(slot) => {
            setSelectedMeal(slot);
            setBottomTab("menu");
            setStyleIndex(2);
          }}
          onToast={showToast}
        />
      </div>

      {/* TAB 3: LEADERBOARD */}
      {bottomTab === "leaderboard" && (
        <LeaderboardView weekKey={weekKey} currentUser={user} />
      )}

      {/* TAB 4: PROFILE */}
      {bottomTab === "profile" && (
        <ProfileDrawer
          user={user}
          onUpdateProfile={updateProfile}
          onUploadAvatar={uploadAvatar}
          onToast={showToast}
        />
      )}

      {/* Dish Detail / Crave / Quick-Edit Bottom Sheet */}
      <DishActionSheet
        dish={selectedDish}
        isDemo={isDemo}
        onClose={() => setSelectedDishId(null)}
        onToggleCrave={(dish) => void toggleCrave(dish)}
        onQuickEdit={(dish, payload) => quickEditDish(dish, payload)}
        onJumpToUploadForGlare={(dish) => handleStartUploadForMeal(dish.mealSlot)}
      />

      {/* Local HTML5 Canvas Poster Modal */}
      {activeSlot && (
        <PosterModal
          open={posterOpen}
          weekKey={weekMenu?.weekKey ?? weekKey}
          weekLabel={weekLabel}
          dayOfWeek={selectedDay}
          dateStr={selectedDayInfo.dateStr}
          slotMenu={activeSlot}
          isDemo={isDemo}
          accent={accent}
          mode={styleIndex === 0 ? "daily" : "weekly"}
          onClose={() => setPosterOpen(false)}
        />
      )}

      <ShareSiteModal
        open={shareSiteOpen}
        onClose={() => setShareSiteOpen(false)}
        onToast={showToast}
      />

      <Toast message={toastMsg} />
    </MobileShell>
  );
}
