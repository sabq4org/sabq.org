import { describe, expect, it, vi } from "vitest";
vi.mock("../../server/db", () => ({ db: {} }));
import { canAccessBotDraftAdminReport, riyadhDayWindow, titleSimilarity } from "../../server/services/botDraftReportingService";

describe("Bot Drafts reporting and duplicate safety", () => {
  it("requires a system-admin tier role and the live audit permission", () => {
    expect(canAccessBotDraftAdminReport(["system_admin"], true)).toBe(true);
    expect(canAccessBotDraftAdminReport(["system.admin"], true)).toBe(true);
    expect(canAccessBotDraftAdminReport(["admin"], true)).toBe(false);
    expect(canAccessBotDraftAdminReport(["system_admin"], false)).toBe(false);
    expect(canAccessBotDraftAdminReport(["reader", "publisher"], true)).toBe(false);
  });

  it("uses the Riyadh calendar day, not the server UTC day", () => {
    const { from, to } = riyadhDayWindow(new Date("2026-12-12T22:30:00.000Z"));
    expect(from.toISOString()).toBe("2026-12-12T21:00:00.000Z");
    expect(to.toISOString()).toBe("2026-12-13T21:00:00.000Z");
  });

  it("scores normalized Arabic title overlap without exposing article content", () => {
    expect(titleSimilarity("مجلس الوزراء يعتمد القرار الجديد", "مجلس الوزراء يعتمد القرار الجديد")).toBe(1);
    expect(titleSimilarity("مجلس الوزراء يعتمد القرار الجديد", "مجلس الوزراء يناقش القرار")).toBeGreaterThan(0.3);
    expect(titleSimilarity("مجلس الوزراء", "نتيجة المباراة اليوم")).toBe(0);
  });
});
