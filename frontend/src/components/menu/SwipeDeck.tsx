import type React from "react";
import type { StyleViewIndex } from "../../types";
import { useSwipeViews } from "../../hooks/useSwipeViews";

interface SwipeDeckProps {
  activeIndex: StyleViewIndex;
  enabled: boolean;
  onChangeIndex: (next: StyleViewIndex) => void;
  slides: [React.ReactNode, React.ReactNode, React.ReactNode, React.ReactNode];
}

export function SwipeDeck({
  activeIndex,
  enabled,
  onChangeIndex,
  slides,
}: SwipeDeckProps) {
  const { dragOffsetPx, isDragging, handlers } = useSwipeViews({
    viewIndex: activeIndex,
    viewCount: 4,
    enabled,
    onChangeIndex: (next) => onChangeIndex(next as StyleViewIndex),
  });

  return (
    <div
      data-testid="swipe-deck"
      className="w-full overflow-hidden relative"
      {...handlers}
    >
      <div
        className="flex items-start will-change-transform"
        style={{
          touchAction: "pan-y",
          transform: `translate3d(calc(${-activeIndex * 100}% + ${dragOffsetPx}px), 0, 0)`,
          transition: isDragging
            ? "none"
            : "transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {slides.map((slide, idx) => {
          const isActive = idx === activeIndex;
          const collapseInactive = !isActive && !isDragging;
          return (
            <section
              key={idx}
              aria-hidden={!isActive}
              className={`w-full min-w-full shrink-0 ${
                collapseInactive
                  ? "max-h-0 overflow-hidden pointer-events-none"
                  : ""
              }`}
            >
              {slide}
            </section>
          );
        })}
      </div>
    </div>
  );
}
