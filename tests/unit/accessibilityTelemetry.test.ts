import { describe, expect, it } from "vitest";
import { parseAccessibilityEvent } from "../../shared/accessibilityTelemetry";

describe("parseAccessibilityEvent", () => {
  it("accepts the settings window events", () => {
    expect(parseAccessibilityEvent({ eventType: "fontSize", eventAction: "changed", eventValue: "x-large", language: "ar", pageUrl: "/article/x?utm=1" }))
      .toEqual({ eventType: "fontSize", eventAction: "changed", eventValue: "x-large", language: "ar", pageUrl: "/article/x" });
    expect(parseAccessibilityEvent({ eventType: "panel", eventAction: "opened", eventValue: "mobile", language: "en" })?.eventType).toBe("panel");
    expect(parseAccessibilityEvent({ eventType: "theme", eventAction: "changed", eventValue: "dark", language: "ar" })?.eventValue).toBe("dark");
    expect(parseAccessibilityEvent({ eventType: "skipLink", eventAction: "clicked", eventValue: "main-content", language: "ar" })).not.toBeNull();
  });

  it("drops toast announcements, voice transcripts and scanner probes", () => {
    expect(parseAccessibilityEvent({ eventType: "liveRegion", eventAction: "announced", eventValue: "تم الحفظ", language: "ar" })).toBeNull();
    expect(parseAccessibilityEvent({ eventType: "voiceCommand", eventAction: "executed", eventValue: "افتح الرئيسية", language: "ar" })).toBeNull();
    expect(parseAccessibilityEvent({ eventType: "skipLink AND EXTRACTVALUE(1,CONCAT(0x7e,1))--+", eventAction: "clicked", language: "ar" })).toBeNull();
    expect(parseAccessibilityEvent({ eventType: "highContrast", eventAction: "enabled", eventValue: "true ORDER BY 25-- -", language: "ar" })).toBeNull();
    expect(parseAccessibilityEvent(null)).toBeNull();
  });

  it("defaults unknown language to ar and ignores non-path URLs", () => {
    const e = parseAccessibilityEvent({ eventType: "settings", eventAction: "reset", eventValue: "all", language: "xx", pageUrl: "https://evil.test/" });
    expect(e?.language).toBe("ar");
    expect(e?.pageUrl).toBeNull();
  });
});
