import { useCallback, useState } from "react";

const PREFS_STORAGE_KEY = "ecoconnect_prefs";

export const DEFAULT_PREFS = {
  language: "en",
  defaultLocality: "Kukatpally",
  defaultRadiusKm: 20,
  preferredMaterial: "",
  defaultMapLayout: "split",
  showLiveToasts: true,
  highlightUrgent: true,
  compactCards: false,
};

function readStoredPrefs() {
  try {
    const raw = window.sessionStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PREFS,
      ...(parsed && typeof parsed === "object" ? parsed : {}),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function usePreferences() {
  const [prefs, setPrefs] = useState(() => readStoredPrefs());

  const updatePref = useCallback((key, value) => {
    setPrefs((prev) => {
      const next = { ...prev, [key]: value };
      try {
        window.sessionStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota edge cases
      }
      return next;
    });
  }, []);

  const resetPrefs = useCallback(() => {
    const next = { ...DEFAULT_PREFS };
    setPrefs(next);
    try {
      window.sessionStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }, []);

  return { prefs, updatePref, resetPrefs };
}
