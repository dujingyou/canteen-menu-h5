import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { useSwipeViews } from "../hooks/useSwipeViews";

function SwipeHarness({ initialIndex = 0, enabled = true }) {
  const [index, setIndex] = useState(initialIndex);
  const { handlers } = useSwipeViews({
    viewIndex: index,
    viewCount: 4,
    enabled,
    onChangeIndex: setIndex,
  });

  return (
    <div data-testid="deck" {...handlers}>
      <span data-testid="active-index">{index}</span>
      <div data-testid="ignored-zone" data-swipe-ignore="true">
        <span data-testid="ignored-child">Table Scroll</span>
      </div>
      <input data-testid="text-input" type="text" />
    </div>
  );
}

function setViewportWidth(width = 390) {
  Object.defineProperty(window, "innerWidth", {
    writable: true,
    configurable: true,
    value: width,
  });
}

describe("useSwipeViews gesture & keyboard protections", () => {
  it("ignores touch swipes starting inside the 24px left or right edge guard", () => {
    setViewportWidth(390);
    render(<SwipeHarness initialIndex={1} />);
    const deck = screen.getByTestId("deck");

    // Left edge (x = 12 < 24)
    fireEvent.touchStart(deck, { touches: [{ clientX: 12, clientY: 200 }] });
    fireEvent.touchMove(deck, { touches: [{ clientX: 120, clientY: 202 }] });
    fireEvent.touchEnd(deck, { changedTouches: [{ clientX: 120, clientY: 202 }] });
    expect(screen.getByTestId("active-index")).toHaveTextContent("1");

    // Right edge (x = 380 > 390 - 24)
    fireEvent.touchStart(deck, { touches: [{ clientX: 380, clientY: 200 }] });
    fireEvent.touchMove(deck, { touches: [{ clientX: 250, clientY: 202 }] });
    fireEvent.touchEnd(deck, { changedTouches: [{ clientX: 250, clientY: 202 }] });
    expect(screen.getByTestId("active-index")).toHaveTextContent("1");
  });

  it("advances slide on horizontal swipe (|dx| >= 48 and |dx| > |dy| * 1.25)", () => {
    setViewportWidth(390);
    render(<SwipeHarness initialIndex={0} />);
    const deck = screen.getByTestId("deck");

    fireEvent.touchStart(deck, { touches: [{ clientX: 260, clientY: 200 }] });
    fireEvent.touchMove(deck, { touches: [{ clientX: 180, clientY: 210 }] });
    fireEvent.touchEnd(deck, { changedTouches: [{ clientX: 180, clientY: 210 }] });
    expect(screen.getByTestId("active-index")).toHaveTextContent("1");
  });

  it("rejects vertical scroll and short horizontal jitter", () => {
    setViewportWidth(390);
    render(<SwipeHarness initialIndex={1} />);
    const deck = screen.getByTestId("deck");

    // Vertical dominant scroll (dx=-60, dy=90)
    fireEvent.touchStart(deck, { touches: [{ clientX: 220, clientY: 150 }] });
    fireEvent.touchMove(deck, { touches: [{ clientX: 160, clientY: 240 }] });
    fireEvent.touchEnd(deck, { changedTouches: [{ clientX: 160, clientY: 240 }] });
    expect(screen.getByTestId("active-index")).toHaveTextContent("1");

    // Short horizontal jitter (dx=-30 < 48)
    fireEvent.touchStart(deck, { touches: [{ clientX: 220, clientY: 150 }] });
    fireEvent.touchMove(deck, { touches: [{ clientX: 190, clientY: 150 }] });
    fireEvent.touchEnd(deck, { changedTouches: [{ clientX: 190, clientY: 150 }] });
    expect(screen.getByTestId("active-index")).toHaveTextContent("1");
  });

  it("ignores swipes originating inside data-swipe-ignore='true'", () => {
    setViewportWidth(390);
    render(<SwipeHarness initialIndex={1} />);
    const ignoredChild = screen.getByTestId("ignored-child");

    fireEvent.touchStart(ignoredChild, { touches: [{ clientX: 240, clientY: 200 }] });
    fireEvent.touchMove(ignoredChild, { touches: [{ clientX: 120, clientY: 200 }] });
    fireEvent.touchEnd(ignoredChild, { changedTouches: [{ clientX: 120, clientY: 200 }] });
    expect(screen.getByTestId("active-index")).toHaveTextContent("1");
  });

  it("supports keyboard ArrowRight / ArrowLeft and suppresses them inside input elements", () => {
    render(<SwipeHarness initialIndex={0} />);

    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByTestId("active-index")).toHaveTextContent("1");

    const input = screen.getByTestId("text-input");
    input.focus();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByTestId("active-index")).toHaveTextContent("1");

    input.blur();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByTestId("active-index")).toHaveTextContent("0");
  });
});
