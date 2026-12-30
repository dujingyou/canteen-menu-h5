import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Polyfill PointerEvent for jsdom
if (typeof window !== "undefined" && typeof window.PointerEvent === "undefined") {
  class MockPointerEvent extends MouseEvent {
    pointerId: number;
    pointerType: string;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 1;
      this.pointerType = params.pointerType ?? "mouse";
    }
  }
  Object.defineProperty(window, "PointerEvent", {
    writable: true,
    configurable: true,
    value: MockPointerEvent,
  });
}

// Polyfill setPointerCapture / releasePointerCapture
if (typeof Element !== "undefined") {
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
}

// Polyfill ResizeObserver
if (typeof window !== "undefined" && typeof window.ResizeObserver === "undefined") {
  class MockResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  Object.defineProperty(window, "ResizeObserver", {
    writable: true,
    configurable: true,
    value: MockResizeObserver,
  });
}

// Polyfill matchMedia
if (typeof window !== "undefined" && typeof window.matchMedia === "undefined") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

// Polyfill URL.createObjectURL & revokeObjectURL
if (typeof URL !== "undefined") {
  URL.createObjectURL = vi.fn(() => "blob:mock-local-image");
  URL.revokeObjectURL = vi.fn();
}

// Polyfill Canvas 2D & toDataURL for local poster rendering tests
if (typeof HTMLCanvasElement !== "undefined") {
  const createMockCtx = () =>
    ({
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      measureText: vi.fn((text: string) => ({ width: text.length * 14 })),
      beginPath: vi.fn(),
      closePath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      roundRect: vi.fn(),
      stroke: vi.fn(),
      fill: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      arc: vi.fn(),
    }) as unknown as CanvasRenderingContext2D;

  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    writable: true,
    configurable: true,
    value: vi.fn(() => createMockCtx()),
  });

  Object.defineProperty(HTMLCanvasElement.prototype, "toDataURL", {
    writable: true,
    configurable: true,
    value: vi.fn(() => "data:image/png;base64,MOCKCLEANFINANCIALPOSTER"),
  });
}

// Polyfill navigator.clipboard
if (typeof navigator !== "undefined" && !navigator.clipboard) {
  Object.defineProperty(navigator, "clipboard", {
    writable: true,
    configurable: true,
    value: {
      writeText: vi.fn().mockResolvedValue(undefined),
    },
  });
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.dataset.accent = "finance";
  vi.restoreAllMocks();
});
