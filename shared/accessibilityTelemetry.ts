/**
 * «إعدادات الوصول» usage beacon: the only event types, actions and values
 * POST /api/accessibility/track accepts. Anything else (scanner probes,
 * toast texts) is dropped so accessibility_events stays a usage measure.
 */
export const ACCESSIBILITY_EVENT_TYPES = [
  "fontSize",
  "highContrast",
  "reduceMotion",
  "readingMode",
  "settings",
  "skipLink",
  "panel",
  "theme",
  "lineSpacing",
  "readingRuler",
  "speechRate",
  "listen",
] as const;
export type AccessibilityEventType = (typeof ACCESSIBILITY_EVENT_TYPES)[number];

const ACTIONS = new Set(["enabled", "disabled", "changed", "clicked", "reset", "opened", "started", "finished"]);
const VALUES = new Set([
  "true", "false", "normal", "large", "x-large", "all",
  "main-content", "main-nav", "footer",
  "desktop", "mobile", "default",
  "system", "light", "dark",
  "small", "xx-large", "comfy", "wide",
  "0.75", "1", "1.25", "1.5",
]);
const LANGUAGES = new Set(["ar", "en", "ur"]);

export type AccessibilityEventInput = {
  eventType: AccessibilityEventType;
  eventAction: string;
  eventValue: string | null;
  language: string;
  pageUrl: string | null;
};

/** Returns a clean event, or null when the body is not a known beacon. */
export function parseAccessibilityEvent(body: unknown): AccessibilityEventInput | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const eventType = b.eventType;
  const eventAction = b.eventAction;
  if (typeof eventType !== "string" || !(ACCESSIBILITY_EVENT_TYPES as readonly string[]).includes(eventType)) return null;
  if (typeof eventAction !== "string" || !ACTIONS.has(eventAction)) return null;
  let eventValue: string | null = null;
  if (b.eventValue !== undefined && b.eventValue !== null) {
    if (typeof b.eventValue !== "string" || !VALUES.has(b.eventValue)) return null;
    eventValue = b.eventValue;
  }
  const language = typeof b.language === "string" && LANGUAGES.has(b.language) ? b.language : "ar";
  let pageUrl: string | null = null;
  if (typeof b.pageUrl === "string" && b.pageUrl.startsWith("/")) {
    pageUrl = b.pageUrl.split(/[?#]/)[0].slice(0, 300);
  }
  return { eventType: eventType as AccessibilityEventType, eventAction, eventValue, language, pageUrl };
}
