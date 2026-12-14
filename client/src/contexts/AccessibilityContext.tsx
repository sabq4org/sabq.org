import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { useResolvedLanguage } from "@/hooks/useResolvedLanguage";
import { apiRequest, apiUrl } from "@/lib/queryClient";
import {
  DEFAULT_READING_SETTINGS,
  isDefaultReadingSettings,
  sameReadingSettings,
  sanitizeReadingSettings,
  type FontSize,
  type LineSpacing,
  type ReadingSettings,
  type SpeechRate,
} from "@shared/readingSettings";

export type { FontSize, LineSpacing, SpeechRate } from "@shared/readingSettings";

/** Where the reader's choice lives: this device only, or also their account. */
export type ReadingSyncState = "device" | "saving" | "saved" | "error";

type AccessibilityProviderProps = {
  children: React.ReactNode;
  defaultSettings?: Partial<ReadingSettings>;
};

type AccessibilityProviderState = {
  settings: ReadingSettings;
  setFontSize: (size: FontSize) => void;
  setLineSpacing: (spacing: LineSpacing) => void;
  setSpeechRate: (rate: SpeechRate) => void;
  setReadingRuler: (enabled: boolean) => void;
  setHighContrast: (enabled: boolean) => void;
  setReduceMotion: (enabled: boolean) => void;
  setReadingMode: (enabled: boolean) => void;
  resetSettings: () => void;
  syncState: ReadingSyncState;
  /** Usage beacon for the settings window (panel opened, theme changed, listen). */
  trackUsage: (eventType: "panel" | "theme" | "listen", eventAction: string, eventValue?: string) => void;
};

const STORAGE_NAME = "accessibility-settings";

// Literal class names: Tailwind keeps only the classes it can find written out
// in source, so these must never be built with a template string.
const FONT_CLASS: Record<FontSize, string> = {
  small: "font-small",
  normal: "font-normal",
  large: "font-large",
  "x-large": "font-x-large",
  "xx-large": "font-xx-large",
};
const LINE_CLASS: Record<LineSpacing, string> = {
  normal: "line-normal",
  comfy: "line-comfy",
  wide: "line-wide",
};

const AccessibilityContext = createContext<AccessibilityProviderState | undefined>(undefined);

function readStoredSettings(defaults?: Partial<ReadingSettings>): ReadingSettings {
  const base = { ...DEFAULT_READING_SETTINGS, ...defaults };
  if (typeof window === "undefined") return base;
  const stored = localStorage.getItem(STORAGE_NAME);
  if (!stored) return base;
  try {
    return sanitizeReadingSettings({ ...base, ...JSON.parse(stored) });
  } catch {
    return base;
  }
}

export function AccessibilityProvider({ children, defaultSettings }: AccessibilityProviderProps) {
  const [location] = useLocation();
  const currentLang = useResolvedLanguage();
  const [settings, setSettings] = useState<ReadingSettings>(() => readStoredSettings(defaultSettings));
  const [syncState, setSyncState] = useState<ReadingSyncState>("device");

  // Signed-in readers keep their choice on the account (same query as useAuth).
  const { data: authUser } = useQuery<{ id?: string } | null>({
    queryKey: ["/api/auth/user"],
    staleTime: 5 * 60 * 1000,
  });
  const userId = authUser?.id ?? null;
  const loadedFor = useRef<string | null>(null);
  const loadingFor = useRef<string | null>(null);
  const lastSaved = useRef<ReadingSettings | null>(null);
  // A failed load is retried (5s, 10s, 20s… up to a minute, and when the
  // browser comes back online); saves wait for the request in flight, then
  // compare the reader's latest choice again.
  const [loadTry, setLoadTry] = useState(0);
  const loadFailures = useRef(0);
  const saving = useRef(false);
  const latest = useRef<ReadingSettings>(settings);
  latest.current = settings;
  const [saveTick, setSaveTick] = useState(0);

  const trackEvent = useCallback(async (eventType: string, eventAction: string, eventValue?: string) => {
    if (typeof window === "undefined") return;
    try {
      await fetch(apiUrl("/api/accessibility/track"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType, eventAction, eventValue, language: currentLang, pageUrl: location }),
      });
    } catch {
      // Tracking is best effort; never disrupt the reader.
    }
  }, [currentLang, location]);

  // On sign-in: the account's saved choice wins; an account with none takes this device's.
  useEffect(() => {
    if (!userId) {
      loadedFor.current = null;
      loadingFor.current = null;
      lastSaved.current = null;
      loadFailures.current = 0;
      setSyncState("device");
      return;
    }
    if (loadedFor.current === userId || loadingFor.current === userId) return;
    loadingFor.current = userId;
    let cancelled = false;
    let retryTimer: number | undefined;
    (async () => {
      try {
        const res = await fetch(apiUrl("/api/me/reading-settings"), { credentials: "include" });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { settings: unknown };
        if (cancelled) return;
        loadedFor.current = userId;
        loadFailures.current = 0;
        if (body.settings) {
          const remote = sanitizeReadingSettings(body.settings);
          lastSaved.current = remote;
          setSettings(remote);
          setSyncState("saved");
        } else {
          // Nothing saved yet: re-run the save effect so this device's choice is uploaded.
          lastSaved.current = null;
          setSettings((current) => ({ ...current }));
        }
      } catch {
        if (cancelled) return;
        setSyncState("error");
        const delay = Math.min(60_000, 5_000 * 2 ** loadFailures.current);
        loadFailures.current += 1;
        retryTimer = window.setTimeout(() => setLoadTry((n) => n + 1), delay);
      } finally {
        if (loadingFor.current === userId) loadingFor.current = null;
      }
    })();
    const onOnline = () => setLoadTry((n) => n + 1);
    window.addEventListener("online", onOnline);
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
      window.removeEventListener("online", onOnline);
      if (loadingFor.current === userId) loadingFor.current = null;
    };
  }, [userId, loadTry]);

  // Save changes to the account, a moment after the reader stops adjusting.
  useEffect(() => {
    if (!userId || loadedFor.current !== userId) return;
    // A save is running: when it ends it bumps saveTick and this runs again.
    if (saving.current) return;
    if (lastSaved.current && sameReadingSettings(lastSaved.current, settings)) return;
    if (!lastSaved.current && isDefaultReadingSettings(settings)) return;
    const timer = window.setTimeout(async () => {
      const sent = latest.current;
      saving.current = true;
      setSyncState("saving");
      try {
        await apiRequest("/api/me/reading-settings", { method: "PUT", body: JSON.stringify({ settings: sent }) });
        lastSaved.current = sent;
        setSyncState("saved");
      } catch {
        setSyncState("error");
      } finally {
        saving.current = false;
        // The reader may have changed something while the request ran.
        if (!sameReadingSettings(sent, latest.current)) setSaveTick((n) => n + 1);
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [settings, userId, saveTick]);

  // Apply settings to <html>
  useEffect(() => {
    const root = document.documentElement;

    root.classList.remove(...Object.values(FONT_CLASS));
    root.classList.add(FONT_CLASS[settings.fontSize]);
    root.setAttribute("data-font-size", settings.fontSize);

    root.classList.remove(...Object.values(LINE_CLASS));
    root.classList.add(LINE_CLASS[settings.lineSpacing]);

    root.classList.toggle("high-contrast", settings.highContrast);
    if (settings.highContrast) root.setAttribute("data-high-contrast", "true");
    else root.removeAttribute("data-high-contrast");

    root.classList.toggle("reduce-motion", settings.reduceMotion);
    if (settings.reduceMotion) root.setAttribute("data-reduce-motion", "true");
    else root.removeAttribute("data-reduce-motion");

    root.classList.toggle("reading-mode", settings.readingMode);
    if (settings.readingMode) {
      root.setAttribute("data-reading-mode", "true");
      // OpenDyslexic is Latin-only: load it for the English edition alone.
      if (currentLang === "en" && !document.fonts.check("16px OpenDyslexic")) {
        const font = new FontFace(
          "OpenDyslexic",
          'url(https://fonts.cdnfonts.com/s/12937/OpenDyslexic-Regular.woff) format("woff")',
        );
        font.load().then((loaded) => document.fonts.add(loaded)).catch(() => {
          // Falls back to the Sabq font.
        });
      }
    } else {
      root.removeAttribute("data-reading-mode");
    }

    localStorage.setItem(STORAGE_NAME, JSON.stringify(settings));
  }, [settings, currentLang]);

  const update = useCallback(<K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K], event: () => void) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
    event();
  }, []);

  const setFontSize = useCallback((v: FontSize) => update("fontSize", v, () => trackEvent("fontSize", "changed", v)), [update, trackEvent]);
  const setLineSpacing = useCallback((v: LineSpacing) => update("lineSpacing", v, () => trackEvent("lineSpacing", "changed", v)), [update, trackEvent]);
  const setSpeechRate = useCallback((v: SpeechRate) => update("speechRate", v, () => trackEvent("speechRate", "changed", String(v))), [update, trackEvent]);
  const setToggle = useCallback((key: "readingRuler" | "highContrast" | "reduceMotion" | "readingMode", v: boolean) => {
    update(key, v, () => trackEvent(key, v ? "enabled" : "disabled", String(v)));
  }, [update, trackEvent]);
  const setReadingRuler = useCallback((v: boolean) => setToggle("readingRuler", v), [setToggle]);
  const setHighContrast = useCallback((v: boolean) => setToggle("highContrast", v), [setToggle]);
  const setReduceMotion = useCallback((v: boolean) => setToggle("reduceMotion", v), [setToggle]);
  const setReadingMode = useCallback((v: boolean) => setToggle("readingMode", v), [setToggle]);

  const resetSettings = useCallback(() => {
    setSettings({ ...DEFAULT_READING_SETTINGS });
    trackEvent("settings", "reset", "all");
  }, [trackEvent]);

  return (
    <AccessibilityContext.Provider
      value={{
        settings,
        setFontSize,
        setLineSpacing,
        setSpeechRate,
        setReadingRuler,
        setHighContrast,
        setReduceMotion,
        setReadingMode,
        resetSettings,
        syncState,
        trackUsage: trackEvent,
      }}
    >
      {children}
    </AccessibilityContext.Provider>
  );
}

export const useAccessibility = () => {
  const context = useContext(AccessibilityContext);
  if (!context) {
    throw new Error("useAccessibility must be used within AccessibilityProvider");
  }
  return context;
};
