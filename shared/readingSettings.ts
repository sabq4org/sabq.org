/**
 * «إعدادات القراءة» the reader picks in the accessibility panel. Stored in
 * localStorage on every device, and in user_preferences.reading_settings for
 * signed-in readers so the choice follows them to another browser or the app
 * (GET/PUT /api/me/reading-settings and /api/v1/me/reading-settings).
 */
export const FONT_SIZES = ["small", "normal", "large", "x-large", "xx-large"] as const;
export type FontSize = (typeof FONT_SIZES)[number];

export const LINE_SPACINGS = ["normal", "comfy", "wide"] as const;
export type LineSpacing = (typeof LINE_SPACINGS)[number];

export const SPEECH_RATES = [0.75, 1, 1.25, 1.5] as const;
export type SpeechRate = (typeof SPEECH_RATES)[number];

export type ReadingSettings = {
  fontSize: FontSize;
  lineSpacing: LineSpacing;
  speechRate: SpeechRate;
  readingRuler: boolean;
  highContrast: boolean;
  reduceMotion: boolean;
  readingMode: boolean;
};

export const DEFAULT_READING_SETTINGS: ReadingSettings = {
  fontSize: "normal",
  lineSpacing: "normal",
  speechRate: 1,
  readingRuler: false,
  highContrast: false,
  reduceMotion: false,
  readingMode: false,
};

function pick<T>(list: readonly T[], value: unknown, fallback: T): T {
  return list.includes(value as T) ? (value as T) : fallback;
}

function bool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Keeps only known keys and values; anything else falls back to the default. */
export function sanitizeReadingSettings(input: unknown): ReadingSettings {
  const d = DEFAULT_READING_SETTINGS;
  if (!input || typeof input !== "object") return { ...d };
  const v = input as Record<string, unknown>;
  return {
    fontSize: pick(FONT_SIZES, v.fontSize, d.fontSize),
    lineSpacing: pick(LINE_SPACINGS, v.lineSpacing, d.lineSpacing),
    speechRate: pick(SPEECH_RATES, typeof v.speechRate === "string" ? Number(v.speechRate) : v.speechRate, d.speechRate),
    readingRuler: bool(v.readingRuler, d.readingRuler),
    highContrast: bool(v.highContrast, d.highContrast),
    reduceMotion: bool(v.reduceMotion, d.reduceMotion),
    readingMode: bool(v.readingMode, d.readingMode),
  };
}

export function sameReadingSettings(a: ReadingSettings, b: ReadingSettings): boolean {
  return (Object.keys(DEFAULT_READING_SETTINGS) as (keyof ReadingSettings)[]).every((k) => a[k] === b[k]);
}

export function isDefaultReadingSettings(s: ReadingSettings): boolean {
  return sameReadingSettings(s, DEFAULT_READING_SETTINGS);
}

export type ReadingSettingsValidation =
  | { ok: true; patch: Partial<ReadingSettings> }
  | { ok: false; field: string };

/**
 * Strict check for a save request: every key must be known and every value
 * allowed, or the whole request is refused (REVIEW.md A4). Keys left out keep
 * their saved value, so an app can send just the one it changed.
 */
export function validateReadingSettingsPatch(input: unknown): ReadingSettingsValidation {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, field: "settings" };
  const patch: Partial<ReadingSettings> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    switch (key) {
      case "fontSize":
        if (!FONT_SIZES.includes(value as FontSize)) return { ok: false, field: key };
        patch.fontSize = value as FontSize;
        break;
      case "lineSpacing":
        if (!LINE_SPACINGS.includes(value as LineSpacing)) return { ok: false, field: key };
        patch.lineSpacing = value as LineSpacing;
        break;
      case "speechRate": {
        const rate = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
        if (!SPEECH_RATES.includes(rate as SpeechRate)) return { ok: false, field: key };
        patch.speechRate = rate as SpeechRate;
        break;
      }
      case "readingRuler":
      case "highContrast":
      case "reduceMotion":
      case "readingMode":
        if (typeof value !== "boolean") return { ok: false, field: key };
        patch[key] = value;
        break;
      default:
        return { ok: false, field: key };
    }
  }
  return { ok: true, patch };
}
