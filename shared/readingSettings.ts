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
