import { useEffect, useMemo, useRef, useState } from "react";
import type { DayOfWeek, DishItemDTO, MealSlotMenuDTO } from "../../types";
import { buildPlainTextMenu, formatPriceYuan } from "../../utils/format";
import { getDayShortLabel } from "../../utils/week";
import {
  IconAlertTriangle,
  IconClose,
  IconCopy,
  IconSearch,
  IconShareImage,
  IconThumbUp,
} from "../icons";

interface HotFilterViewProps {
  slotMenu: MealSlotMenuDTO;
  selectedDay: DayOfWeek;
  selectedDateStr: string;
  weekLabel: string;
  isDemo: boolean;
  focusSearchToken: number;
  onlyGlareTriggerToken: number;
  onSelectDish: (dish: DishItemDTO) => void;
  onToggleCrave: (dish: DishItemDTO) => void;
  onOpenPoster: () => void;
  onToast: (message: string) => void;
}

export function HotFilterView({
  slotMenu,
  selectedDay,
  selectedDateStr,
  weekLabel,
  isDemo,
  focusSearchToken,
  onlyGlareTriggerToken,
  onSelectDish,
  onToggleCrave,
  onOpenPoster,
  onToast,
}: HotFilterViewProps) {
  const [query, setQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"day" | "week">("day");
  const [selectedCategory, setSelectedCategory] = useState<string>("全部");
  const [glareOnly, setGlareOnly] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (focusSearchToken > 0) {
      setSearchScope("week");
      searchInputRef.current?.focus();
    }
  }, [focusSearchToken]);

  useEffect(() => {
    if (onlyGlareTriggerToken > 0) {
      setGlareOnly(true);
      setSearchScope("day");
    }
  }, [onlyGlareTriggerToken]);

  const dayDishes = useMemo(
    () => slotMenu.dishes.filter((d) => d.dayOfWeek === selectedDay),
    [slotMenu.dishes, selectedDay]
  );

  const topCravings = useMemo(() => {
    const source =
      slotMenu.topCravingsToday && slotMenu.topCravingsToday.length > 0
        ? slotMenu.topCravingsToday
        : [...dayDishes].sort((a, b) => b.cravingCount - a.cravingCount);
    return source.slice(0, 5);
  }, [slotMenu.topCravingsToday, dayDishes]);

  const maxCrave = Math.max(
    1,
    ...topCravings.map((d) => d.cravingCount)
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const d of slotMenu.dishes) {
      if (d.category) set.add(d.category);
    }
    return ["全部", ...Array.from(set)];
  }, [slotMenu.dishes]);

  const effectiveScope = query.trim().length > 0 ? "week" : searchScope;

  const filteredDishes = useMemo(() => {
    const base = effectiveScope === "week" ? slotMenu.dishes : dayDishes;
    const kw = query.trim().toLowerCase();
    return base.filter((d) => {
      if (selectedCategory !== "全部" && d.category !== selectedCategory) {
        return false;
      }
      if (glareOnly && !d.needsReview) {
        return false;
      }
      if (kw) {
        return (
          d.name.toLowerCase().includes(kw) ||
          d.category.toLowerCase().includes(kw)
        );
      }
      return true;
    });
  }, [effectiveScope, slotMenu.dishes, dayDishes, selectedCategory, glareOnly, query]);

  const handleCopyPlainText = async () => {
    const text = buildPlainTextMenu({
      sheetTitle: slotMenu.sheetTitle,
      weekLabel,
      dayOfWeek: selectedDay,
      dateStr: selectedDateStr,
      mealSlot: slotMenu.mealSlot,
      dishes: dayDishes,
      isDemo,
    });
    try {
      await navigator.clipboard.writeText(text);
      onToast("已复制今日纯文字餐单，可直接粘贴到公司群");
    } catch {
      onToast("复制失败，请手动长按复制");
    }
  };

  return (
    <div data-testid="hot-filter-view" className="px-2.5 py-2 space-y-2.5">
      {/* Card 1: Today's Top Cravings Heatbars */}
      <section className="cf-card p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[12.5px] font-bold text-[var(--cf-ink)]">
            {getDayShortLabel(selectedDay)} · 人气推荐 Top 5
          </span>
          <span className="text-[11px] text-[var(--cf-ink-muted)]">
            按想吃票数排序
          </span>
        </div>

        <div data-testid="top-cravings-list" className="space-y-2">
          {topCravings.length === 0 ? (
            <div className="py-4 text-center text-[12px] text-[var(--cf-ink-muted)]">
              暂无想吃投票记录
            </div>
          ) : (
            topCravings.map((dish, idx) => {
              const pct = Math.max(8, Math.round((dish.cravingCount / maxCrave) * 100));
              const price = formatPriceYuan(dish.priceYuan);
              return (
                <div
                  key={dish.id}
                  className="space-y-1 cursor-pointer"
                  onClick={() => onSelectDish(dish)}
                >
                  <div className="flex items-center justify-between gap-2 text-[12px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-5 text-[11px] font-bold tabular-nums shrink-0"
                        style={{
                          color:
                            idx < 3
                              ? "var(--cf-brand)"
                              : "var(--cf-ink-muted)",
                        }}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="font-medium text-[var(--cf-ink)] truncate">
                        {dish.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-[4px] bg-[var(--cf-surface-muted)] text-[10px] text-[var(--cf-ink-muted)] shrink-0">
                        {dish.category}
                      </span>
                      {price && (
                        <span
                          className="px-1 py-0.5 rounded-[4px] text-[10.5px] font-semibold tabular-nums shrink-0"
                          style={{
                            backgroundColor: "var(--cf-gold-soft)",
                            color: "var(--cf-gold)",
                          }}
                        >
                          {price}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleCrave(dish);
                      }}
                      className="inline-flex items-center gap-1 text-[11.5px] tabular-nums shrink-0 cursor-pointer"
                      style={{
                        color: dish.userCraved
                          ? "var(--cf-brand)"
                          : "var(--cf-ink-muted)",
                        fontWeight: dish.userCraved ? 700 : 500,
                      }}
                    >
                      <IconThumbUp size={12} filled={dish.userCraved} />
                      <span>{dish.cravingCount}</span>
                    </button>
                  </div>

                  <div className="h-[4px] w-full rounded-full bg-[var(--cf-surface-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor:
                          idx === 0
                            ? "var(--cf-brand)"
                            : idx < 3
                              ? "var(--cf-gold)"
                              : "var(--cf-border-strong)",
                      }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Card 2: Cross-Week Search & Filters */}
      <section className="cf-card p-3 space-y-2.5">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <IconSearch
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--cf-ink-muted)]"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              data-testid="dish-search-input"
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜菜名、分类或整周菜品（如：带鱼 / 饺子）"
              className="w-full h-[34px] pl-8 pr-7 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[12px] text-[var(--cf-ink)] outline-none focus:border-[var(--cf-brand)]"
            />
            {query && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--cf-ink-muted)] cursor-pointer"
              >
                <IconClose size={13} />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              setSearchScope((prev) => (prev === "day" ? "week" : "day"))
            }
            className="h-[34px] px-2.5 rounded-[7px] border border-[var(--cf-border)] bg-[var(--cf-surface-subtle)] text-[11px] font-semibold text-[var(--cf-ink-secondary)] shrink-0 cursor-pointer"
          >
            {effectiveScope === "week" ? "全周检索" : "仅看当日"}
          </button>
        </div>

        {/* Category & Glare filter chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            data-testid="filter-glare-only-btn"
            aria-pressed={glareOnly}
            onClick={() => setGlareOnly((prev) => !prev)}
            className="h-[26px] px-2 rounded-[6px] border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            style={{
              backgroundColor: glareOnly
                ? "var(--cf-amber)"
                : "var(--cf-amber-soft)",
              borderColor: "var(--cf-amber-border)",
              color: glareOnly ? "#FFFFFF" : "var(--cf-amber)",
            }}
          >
            <IconAlertTriangle size={11} />
            <span>仅看待补盲</span>
          </button>

          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                data-testid={`filter-category-${cat}`}
                onClick={() => setSelectedCategory(cat)}
                className="h-[26px] px-2.5 rounded-[6px] border text-[11px] shrink-0 cursor-pointer transition-colors"
                style={{
                  backgroundColor: active
                    ? "var(--cf-brand)"
                    : "var(--cf-surface)",
                  borderColor: active ? "var(--cf-brand)" : "var(--cf-border)",
                  color: active ? "#FFFFFF" : "var(--cf-ink-secondary)",
                  fontWeight: active ? 600 : 500,
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Filtered Results */}
        <div className="space-y-1.5 max-h-[240px] overflow-y-auto">
          {filteredDishes.length === 0 ? (
            <div className="py-5 text-center text-[12px] text-[var(--cf-ink-muted)]">
              未找到匹配菜品，可切换为「全周检索」或清空筛选
            </div>
          ) : (
            filteredDishes.map((dish) => {
              const price = formatPriceYuan(dish.priceYuan);
              return (
                <button
                  key={dish.id}
                  type="button"
                  onClick={() => onSelectDish(dish)}
                  className="w-full px-2.5 py-2 rounded-[7px] border flex items-center justify-between gap-2 text-left cursor-pointer"
                  style={{
                    backgroundColor: dish.needsReview
                      ? "var(--cf-amber-soft)"
                      : "var(--cf-surface-subtle)",
                    borderColor: dish.needsReview
                      ? "var(--cf-amber-border)"
                      : "var(--cf-border)",
                  }}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {effectiveScope === "week" && (
                      <span className="px-1.5 py-0.5 rounded-[4px] bg-white border border-[var(--cf-border)] text-[10px] font-semibold text-[var(--cf-brand)] shrink-0">
                        {getDayShortLabel(dish.dayOfWeek)}
                      </span>
                    )}
                    <span className="text-[12.5px] font-medium text-[var(--cf-ink)] truncate">
                      {dish.name}
                    </span>
                    <span className="text-[10.5px] text-[var(--cf-ink-muted)] shrink-0">
                      {dish.category}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {price && (
                      <span
                        className="px-1.5 py-0.5 rounded-[4px] text-[10.5px] font-semibold tabular-nums"
                        style={{
                          backgroundColor: "var(--cf-gold-soft)",
                          color: "var(--cf-gold)",
                        }}
                      >
                        {price}
                      </span>
                    )}
                    <span className="text-[11px] tabular-nums text-[var(--cf-ink-muted)]">
                      {dish.cravingCount}票
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* Card 3: Copy Plain Text & Local Canvas Poster */}
      <section className="cf-card p-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="copy-menu-text-btn"
          onClick={() => void handleCopyPlainText()}
          className="h-[38px] rounded-[8px] border border-[var(--cf-border)] bg-[var(--cf-surface)] text-[12px] font-semibold text-[var(--cf-ink)] inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--cf-surface-subtle)]"
        >
          <IconCopy size={14} />
          <span>复制文字餐单</span>
        </button>

        <button
          type="button"
          data-testid="open-poster-btn"
          onClick={onOpenPoster}
          className="h-[38px] rounded-[8px] text-[12px] font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
          style={{ backgroundColor: "var(--cf-brand)" }}
        >
          <IconShareImage size={14} />
          <span>生成金融风日签</span>
        </button>
      </section>
    </div>
  );
}
