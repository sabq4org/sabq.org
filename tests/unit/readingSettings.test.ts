import { describe, expect, it } from "vitest";
import { DEFAULT_READING_SETTINGS, isDefaultReadingSettings, sameReadingSettings, sanitizeReadingSettings, validateReadingSettingsPatch } from "../../shared/readingSettings";
import { listenMinutes, speechChunks } from "../../client/src/lib/speechChunks";
import { parseAccessibilityEvent } from "../../shared/accessibilityTelemetry";

describe("sanitizeReadingSettings", () => {
  it("keeps known values and drops unknown keys", () => {
    const out = sanitizeReadingSettings({ fontSize: "xx-large", lineSpacing: "wide", speechRate: 1.25, readingRuler: true, evil: "<script>" });
    expect(out).toEqual({ ...DEFAULT_READING_SETTINGS, fontSize: "xx-large", lineSpacing: "wide", speechRate: 1.25, readingRuler: true });
    expect(out).not.toHaveProperty("evil");
  });

  it("falls back to defaults for bad values, and accepts a speed sent as text", () => {
    expect(sanitizeReadingSettings({ fontSize: "huge", speechRate: 9, highContrast: "yes" })).toEqual(DEFAULT_READING_SETTINGS);
    expect(sanitizeReadingSettings({ speechRate: "0.75" }).speechRate).toBe(0.75);
    expect(sanitizeReadingSettings(null)).toEqual(DEFAULT_READING_SETTINGS);
  });

  it("compares settings by value", () => {
    expect(isDefaultReadingSettings({ ...DEFAULT_READING_SETTINGS })).toBe(true);
    expect(sameReadingSettings(DEFAULT_READING_SETTINGS, { ...DEFAULT_READING_SETTINGS, readingMode: true })).toBe(false);
  });
});

describe("speechChunks", () => {
  it("splits on Arabic and Latin sentence ends and caps long sentences", () => {
    const parts = speechChunks("توقع المركز هطول أمطار. هل تستمر؟ نعم؛ حتى الثلاثاء");
    expect(parts).toEqual(["توقع المركز هطول أمطار.", "هل تستمر؟", "نعم؛", "حتى الثلاثاء"]);
    const long = speechChunks(Array.from({ length: 80 }, () => "كلمة").join(" "));
    expect(long.length).toBeGreaterThan(1);
    expect(long.every((p) => p.length <= 220)).toBe(true);
  });

  it("estimates listening minutes from words and speed", () => {
    const text = Array.from({ length: 280 }, () => "كلمة").join(" ");
    expect(listenMinutes(text, 1)).toBe(2);
    expect(listenMinutes(text, 1.5)).toBe(1);
    expect(listenMinutes("", 1)).toBe(1);
  });
});

describe("accessibility telemetry", () => {
  it("accepts the new reading events", () => {
    expect(parseAccessibilityEvent({ eventType: "lineSpacing", eventAction: "changed", eventValue: "comfy" })?.eventValue).toBe("comfy");
    expect(parseAccessibilityEvent({ eventType: "listen", eventAction: "started" })?.eventType).toBe("listen");
    expect(parseAccessibilityEvent({ eventType: "speechRate", eventAction: "changed", eventValue: "1.5" })?.eventValue).toBe("1.5");
  });
});

describe("validateReadingSettingsPatch", () => {
  it("accepts known keys and values, including a partial patch", () => {
    expect(validateReadingSettingsPatch({ fontSize: "xx-large", speechRate: "1.25" })).toEqual({
      ok: true,
      patch: { fontSize: "xx-large", speechRate: 1.25 },
    });
  });
  it("refuses an unknown key or value instead of dropping it", () => {
    expect(validateReadingSettingsPatch({ fontsize: "large" })).toEqual({ ok: false, field: "fontsize" });
    expect(validateReadingSettingsPatch({ fontSize: "huge" })).toEqual({ ok: false, field: "fontSize" });
    expect(validateReadingSettingsPatch({ readingRuler: "yes" })).toEqual({ ok: false, field: "readingRuler" });
    expect(validateReadingSettingsPatch({ speechRate: "" })).toEqual({ ok: false, field: "speechRate" });
    expect(validateReadingSettingsPatch([])).toEqual({ ok: false, field: "settings" });
  });
});
