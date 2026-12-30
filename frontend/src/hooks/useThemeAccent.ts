import { useCallback, useEffect, useState } from "react";
import type { ThemeAccent } from "../types";

export const ACCENT_STORAGE_KEY = "canteen_accent_theme";

function readInitialAccent(): ThemeAccent {
  try {
    const saved = localStorage.getItem(ACCENT_STORAGE_KEY);
    if (saved === "ink") return "ink";
  } catch {
    // ignore storage errors
  }
  return "finance";
}

export function useThemeAccent() {
  const [accent, setAccentState] = useState<ThemeAccent>(readInitialAccent);

  useEffect(() => {
    document.documentElement.dataset.accent = accent;
    try {
      localStorage.setItem(ACCENT_STORAGE_KEY, accent);
    } catch {
      // ignore storage errors
    }
  }, [accent]);

  const setAccent = useCallback((next: ThemeAccent) => {
    setAccentState(next);
  }, []);

  const toggleAccent = useCallback(() => {
    setAccentState((prev) => (prev === "finance" ? "ink" : "finance"));
  }, []);

  return { accent, setAccent, toggleAccent };
}
