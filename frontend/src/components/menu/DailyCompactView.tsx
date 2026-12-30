import type { DayOfWeek, DishItemDTO, MealSlotMenuDTO } from "../../types";
import { MEAL_SLOT_META } from "../../constants/gamification";
import { formatPriceYuan, groupDishesByCategory } from "../../utils/format";
import { getDayShortLabel } from "../../utils/week";
import { IconAlertTriangle, IconCheckCircle, IconThumbUp } from "../icons";

interface DailyCompactViewProps {
  slotMenu: MealSlotMenuDTO;
  selectedDay: DayOfWeek;
  isDemo: boolean;
  onSelectDish: (dish: DishItemDTO) => void;
  onToggleCrave: (dish: DishItemDTO) => void;
  onJumpToPhotoProof: () => void;
  onJumpToGlareFilter: () => void;
  onSharePoster?: () => void;
}

export function DailyCompactView({
  slotMenu,
  selectedDay,
  isDemo,
  onSelectDish,
  onToggleCrave,
  onJumpToPhotoProof,
  onJumpToGlareFilter,
  onSharePoster,
}: DailyCompactViewProps) {
  const dayDishes = slotMenu.dishes.filter((d) => d.dayOfWeek === selectedDay);
  const groups = groupDishesByCategory(dayDishes);
  const glareCount = dayDishes.filter((d) => d.needsReview).length;
  const canonical = slotMenu.canonicalSubmission;
  const mealMeta = MEAL_SLOT_META[slotMenu.mealSlot];

  const renderDishTile = (dish: DishItemDTO, compactHeight = false) => {
    const priceText = formatPriceYuan(dish.priceYuan);
    const isLongName = dish.name.length > 11;

    const tileBg = dish.needsReview
      ? "var(--cf-amber-soft)"
      : dish.userCraved
        ? "var(--cf-brand-soft)"
        : "var(--cf-surface-subtle)";
    const tileBorder = dish.needsReview
      ? "var(--cf-amber-border)"
      : dish.userCraved
        ? "var(--cf-brand-border)"
        : "var(--cf-border)";

    return (
      <div
        key={dish.id}
        role="button"
        tabIndex={0}
        data-testid="dish-chip"
        data-dish-id={dish.id}
        onClick={() => onSelectDish(dish)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelectDish(dish);
          }
        }}
        className={`${compactHeight ? "h-[28px]" : "h-[30px]"} ${
          !compactHeight && isLongName ? "col-span-2" : ""
        } px-2 rounded-[6px] border flex items-center justify-between gap-1 cursor-pointer transition-colors min-w-0`}
        style={{
          backgroundColor: tileBg,
          borderColor: tileBorder,
        }}
      >
        <div className="flex items-center gap-1 min-w-0">
          {dish.needsReview ? (
            <span
              className="w-[4px] h-[4px] rounded-full shrink-0"
              style={{ backgroundColor: "var(--cf-amber)" }}
              aria-hidden={true}
            />
          ) : dish.confirmCount >= 2 ? (
            <span
              className="w-[4px] h-[4px] rounded-full shrink-0"
              style={{ backgroundColor: "var(--cf-green)" }}
              aria-hidden={true}
            />
          ) : null}
          <span
            className="text-[12.5px] font-medium truncate leading-tight"
            style={{
              color: dish.needsReview ? "var(--cf-amber)" : "var(--cf-ink)",
            }}
          >
            {dish.name}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {priceText && (
            <span
              data-testid="dish-price-tag"
              className="px-1 py-[1px] rounded-[4px] text-[10.5px] font-semibold tabular-nums leading-none"
              style={{
                backgroundColor: "var(--cf-gold-soft)",
                color: "var(--cf-gold)",
              }}
            >
              {priceText}
            </span>
          )}

          {dish.needsReview ? (
            <span
              data-testid="dish-glare-badge"
              className="text-[10px] font-semibold leading-none px-1 py-0.5 rounded-[3px]"
              style={{ color: "var(--cf-amber)" }}
            >
              补盲
            </span>
          ) : (
            <button
              type="button"
              aria-label={`想吃 ${dish.name}`}
              aria-pressed={dish.userCraved}
              onClick={(e) => {
                e.stopPropagation();
                onToggleCrave(dish);
              }}
              className="h-[22px] px-1 rounded-[4px] inline-flex items-center gap-0.5 text-[10.5px] tabular-nums cursor-pointer"
              style={{
                color: dish.userCraved
                  ? "var(--cf-brand)"
                  : "var(--cf-ink-muted)",
                fontWeight: dish.userCraved ? 600 : 500,
                opacity: isDemo ? 0.6 : 1,
              }}
            >
              <IconThumbUp size={11} filled={dish.userCraved} />
              {dish.cravingCount > 0 && <span>{dish.cravingCount}</span>}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="daily-compact-view"
      className="px-2.5 py-1.5 space-y-1.5"
    >
      {/* Compact 28px Meta / Provenance Bar */}
      <div
        data-testid="provenance-bar"
        className="h-[28px] px-2.5 rounded-[8px] bg-[var(--cf-surface)] border border-[var(--cf-border)] flex items-center justify-between gap-2 text-[11px]"
      >
        <button
          type="button"
          onClick={onJumpToPhotoProof}
          className="flex items-center gap-1.5 min-w-0 cursor-pointer text-left"
        >
          <span className="font-semibold text-[var(--cf-ink)] tabular-nums shrink-0">
            {getDayShortLabel(selectedDay)} {dayDishes.length}道
          </span>
          {canonical && (
            <>
              <span className="text-[var(--cf-border-strong)]">·</span>
              <span className="text-[var(--cf-ink-muted)] shrink-0">
                清晰度{" "}
                <strong className="tabular-nums text-[var(--cf-brand)]">
                  {canonical.clarityScore.toFixed(1)}
                </strong>
              </span>
              <span className="text-[var(--cf-border-strong)]">·</span>
              <span className="text-[var(--cf-ink-muted)] truncate">
                基准:{canonical.uploader.nickname}
              </span>
            </>
          )}
        </button>

        {glareCount > 0 ? (
          <button
            type="button"
            onClick={onJumpToGlareFilter}
            className="h-[20px] px-1.5 rounded-[4px] border text-[10.5px] font-semibold inline-flex items-center gap-0.5 shrink-0 cursor-pointer tabular-nums"
            style={{
              backgroundColor: "var(--cf-amber-soft)",
              borderColor: "var(--cf-amber-border)",
              color: "var(--cf-amber)",
            }}
          >
            <IconAlertTriangle size={11} />
            <span>{glareCount}项待补盲</span>
          </button>
        ) : (
          <span
            className="h-[20px] px-1.5 rounded-[4px] text-[10.5px] font-semibold inline-flex items-center gap-0.5 shrink-0"
            style={{
              backgroundColor: "var(--cf-green-soft)",
              color: "var(--cf-green)",
            }}
          >
            <IconCheckCircle size={11} />
            <span>已核验</span>
          </span>
        )}
      </div>

      {/* Unified High-Density Institutional Ledger Card */}
      {groups.length === 0 ? (
        <div className="cf-card p-6 text-center text-[12px] text-[var(--cf-ink-muted)]">
          {getDayShortLabel(selectedDay)} 暂无已识别菜品，点击其他工作日或前往校对补充。
        </div>
      ) : (
        <div className="cf-card cf-pop-in divide-y divide-[var(--cf-border)] overflow-hidden">
          {groups.map((group, groupIndex) => {
            // Single-item inline 36px row optimization (e.g., 水果 / 铁板烧 / 蔬果沙拉 / 麻辣烫)
            if (group.items.length === 1) {
              const singleDish = group.items[0];
              return (
                <div
                  key={group.category}
                  data-testid="category-card"
                  className="h-[36px] px-2.5 flex items-center gap-2"
                >
                  <div className="w-[60px] shrink-0 flex items-center gap-1.5">
                    <span
                      className="w-[2.5px] h-[10px] rounded-full shrink-0"
                      style={{ backgroundColor: "var(--cf-brand)" }}
                    />
                    <span className="text-[11px] font-bold text-[var(--cf-ink)] truncate">
                      {group.category}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    {renderDishTile(singleDish, true)}
                  </div>
                </div>
              );
            }

            // Multi-item 2-column compact tile grid
            return (
              <div key={group.category} data-testid="category-card">
                <div className="h-[22px] px-2.5 pt-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-[2.5px] h-[10px] rounded-full shrink-0"
                      style={{ backgroundColor: "var(--cf-brand)" }}
                    />
                    <span className="text-[11px] font-bold text-[var(--cf-ink)] truncate">
                      {group.category}
                    </span>
                    <span className="text-[10.5px] tabular-nums text-[var(--cf-ink-muted)]">
                      {group.items.length}
                    </span>
                  </div>
                  {groupIndex === 0 && (
                    <span className="text-[10px] text-[var(--cf-ink-muted)] shrink-0">
                      {mealMeta.pricingLabel}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-[5px] px-2.5 pt-1 pb-2">
                  {group.items.map((dish) => renderDishTile(dish, false))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-col items-center gap-0.5 pt-0.5 leading-tight text-[10.5px] text-[var(--cf-ink-muted)]">
        <div className="flex items-center justify-center gap-2">
          <span>点击菜品查看/纠错 · 左右滑动切视图</span>
          {onSharePoster && (
            <button
              type="button"
              data-testid="daily-share-poster-btn"
              onClick={onSharePoster}
              className="font-semibold underline cursor-pointer"
              style={{ color: "var(--cf-brand)" }}
            >
              生成分享图(含二维码)
            </button>
          )}
        </div>
        <span className="text-[10px] opacity-80">
          点右上角「···」收藏，饭点一键打开
        </span>
      </div>
    </div>
  );
}
