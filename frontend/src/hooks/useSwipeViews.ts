import { useCallback, useEffect, useRef, useState } from "react";
import type React from "react";

export interface UseSwipeViewsOptions {
  viewIndex: number;
  viewCount: number;
  enabled: boolean;
  edgeGuardPx?: number;
  axisLockRatio?: number;
  thresholdPx?: number;
  onChangeIndex: (next: number) => void;
}

interface GestureState {
  active: boolean;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  axis: null | "x" | "y";
}

const SWIPE_IGNORE_SELECTOR =
  '[data-swipe-ignore="true"], input, textarea, select, [contenteditable="true"], [role="slider"]';

export function useSwipeViews({
  viewIndex,
  viewCount,
  enabled,
  edgeGuardPx = 24,
  axisLockRatio = 1.25,
  thresholdPx = 48,
  onChangeIndex,
}: UseSwipeViewsOptions) {
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const gestureRef = useRef<GestureState>({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    axis: null,
  });
  const lastTouchTimeRef = useRef(0);

  const shouldStartGesture = useCallback(
    (clientX: number, target: EventTarget | null, containerEl: HTMLElement | null) => {
      if (!enabled) return false;
      const targetEl = target instanceof Element ? target : null;
      if (targetEl?.closest(SWIPE_IGNORE_SELECTOR)) {
        return false;
      }
      const vw =
        typeof window !== "undefined" && window.innerWidth > 0
          ? window.innerWidth
          : 390;
      if (clientX < edgeGuardPx || clientX > vw - edgeGuardPx) {
        return false;
      }
      if (containerEl) {
        const rect = containerEl.getBoundingClientRect();
        if (rect.width > 0) {
          if (
            clientX - rect.left < edgeGuardPx ||
            rect.right - clientX < edgeGuardPx
          ) {
            return false;
          }
        }
      }
      return true;
    },
    [enabled, edgeGuardPx]
  );

  const beginGesture = useCallback(
    (clientX: number, clientY: number, target: EventTarget | null, containerEl: HTMLElement | null) => {
      if (!shouldStartGesture(clientX, target, containerEl)) {
        gestureRef.current.active = false;
        return;
      }
      gestureRef.current = {
        active: true,
        startX: clientX,
        startY: clientY,
        lastX: clientX,
        lastY: clientY,
        axis: null,
      };
    },
    [shouldStartGesture]
  );

  const moveGesture = useCallback(
    (clientX: number, clientY: number) => {
      const g = gestureRef.current;
      if (!g.active) return;

      g.lastX = clientX;
      g.lastY = clientY;
      const dx = clientX - g.startX;
      const dy = clientY - g.startY;

      if (g.axis === null) {
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * axisLockRatio) {
          g.axis = "x";
          setIsDragging(true);
        } else {
          g.axis = "y";
          g.active = false;
          setDragOffsetPx(0);
          setIsDragging(false);
          return;
        }
      }

      if (g.axis === "x") {
        const atLeftEdge = viewIndex === 0 && dx > 0;
        const atRightEdge = viewIndex === viewCount - 1 && dx < 0;
        const damped = atLeftEdge || atRightEdge ? dx * 0.3 : dx;
        setDragOffsetPx(damped);
      }
    },
    [axisLockRatio, viewCount, viewIndex]
  );

  const endGesture = useCallback(
    (endX?: number, endY?: number) => {
      const g = gestureRef.current;
      if (!g.active) {
        setDragOffsetPx(0);
        setIsDragging(false);
        return;
      }

      const finalX = endX ?? g.lastX;
      const finalY = endY ?? g.lastY;
      const dx = finalX - g.startX;
      const dy = finalY - g.startY;
      const isHorizontal =
        (g.axis === "x" || g.axis === null) &&
        Math.abs(dx) >= thresholdPx &&
        Math.abs(dx) > Math.abs(dy) * axisLockRatio;

      g.active = false;
      g.axis = null;
      setDragOffsetPx(0);
      setIsDragging(false);

      if (isHorizontal) {
        if (dx < 0 && viewIndex < viewCount - 1) {
          onChangeIndex(viewIndex + 1);
        } else if (dx > 0 && viewIndex > 0) {
          onChangeIndex(viewIndex - 1);
        }
      }
    },
    [axisLockRatio, onChangeIndex, thresholdPx, viewCount, viewIndex]
  );

  const onTouchStart = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (e.touches.length !== 1) return;
      lastTouchTimeRef.current = Date.now();
      const t = e.touches[0];
      beginGesture(t.clientX, t.clientY, e.target, e.currentTarget);
    },
    [beginGesture]
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      if (!gestureRef.current.active || e.touches.length !== 1) return;
      const t = e.touches[0];
      moveGesture(t.clientX, t.clientY);
    },
    [moveGesture]
  );

  const onTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const t = e.changedTouches[0];
      endGesture(t?.clientX, t?.clientY);
    },
    [endGesture]
  );

  const onTouchCancel = useCallback(() => {
    gestureRef.current.active = false;
    gestureRef.current.axis = null;
    setDragOffsetPx(0);
    setIsDragging(false);
  }, []);

  const onMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      if (Date.now() - lastTouchTimeRef.current < 500) return;
      beginGesture(e.clientX, e.clientY, e.target, e.currentTarget);
    },
    [beginGesture]
  );

  const onMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!gestureRef.current.active) return;
      moveGesture(e.clientX, e.clientY);
    },
    [moveGesture]
  );

  const onMouseUp = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!gestureRef.current.active) return;
      endGesture(e.clientX, e.clientY);
    },
    [endGesture]
  );

  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const activeEl = document.activeElement;
      if (
        activeEl &&
        activeEl.matches(
          'input, textarea, select, [contenteditable="true"], [role="slider"]'
        )
      ) {
        return;
      }
      if (e.key === "ArrowLeft" && viewIndex > 0) {
        e.preventDefault();
        onChangeIndex(viewIndex - 1);
      } else if (e.key === "ArrowRight" && viewIndex < viewCount - 1) {
        e.preventDefault();
        onChangeIndex(viewIndex + 1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, onChangeIndex, viewCount, viewIndex]);

  return {
    dragOffsetPx,
    isDragging,
    handlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
      onMouseDown,
      onMouseMove,
      onMouseUp,
    },
  };
}
