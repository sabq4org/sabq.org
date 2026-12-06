import { describe, expect, it } from "vitest";
import {
  countdownAr,
  displayStatus,
  dueReminder,
  isDuplicatePromise,
  parseExtraction,
  promiseGroup,
  reminderText,
  pickCandidates,
  sanitizeDueDate,
} from "@shared/promiseTracker";

const today = { year: 2026, month: 12, day: 6 };

describe("promise groups and status", () => {
  it("groups by due date in Riyadh days", () => {
    expect(promiseGroup("open", "2026-12-05", today)).toBe("late");
    expect(promiseGroup("open", "2026-12-06", today)).toBe("week");
    expect(promiseGroup("open", "2026-12-13", today)).toBe("week");
    expect(promiseGroup("open", "2026-12-14", today)).toBe("month");
    expect(promiseGroup("postponed", "2027-01-06", today)).toBe("month");
    expect(promiseGroup("open", "2027-01-07", today)).toBe("later");
    expect(promiseGroup("open", null, today)).toBe("undated");
    expect(promiseGroup("fulfilled", "2026-11-01", today)).toBe("done");
  });

  it("late is derived, resolved statuses never become late", () => {
    expect(displayStatus("open", "2026-11-30", today)).toBe("late");
    expect(displayStatus("postponed", "2026-12-01", today)).toBe("late");
    expect(displayStatus("fulfilled", "2026-11-30", today)).toBe("fulfilled");
    expect(displayStatus("open", "2026-12-20", today)).toBe("open");
  });

  it("countdown uses correct Arabic number words", () => {
    expect(countdownAr("2026-12-06", today)).toBe("اليوم");
    expect(countdownAr("2026-12-07", today)).toBe("غدًا");
    expect(countdownAr("2026-12-08", today)).toBe("بعد يومين");
    expect(countdownAr("2026-12-10", today)).toBe("بعد 4 أيام");
    expect(countdownAr("2026-12-20", today)).toBe("بعد 14 يومًا");
    expect(countdownAr("2026-12-05", today)).toBe("فات منذ يوم");
    expect(countdownAr("2026-11-30", today)).toBe("فات منذ 6 أيام");
    expect(countdownAr(null, today)).toBe("بلا موعد");
  });
});

describe("reminders", () => {
  const base = { status: "open" as const, createdAt: "2026-11-01T00:00:00Z", remindersSent: {} as Record<string, string> };

  it("week reminder once within 7 days, then due day, then overdue after 3 days", () => {
    expect(dueReminder({ ...base, dueDate: "2026-12-20" }, today)).toBeNull();
    expect(dueReminder({ ...base, dueDate: "2026-12-13" }, today)).toEqual({ key: "week:2026-12-13", kind: "week" });
    expect(dueReminder({ ...base, dueDate: "2026-12-13", remindersSent: { "week:2026-12-13": "x" } }, today)).toBeNull();
    expect(dueReminder({ ...base, dueDate: "2026-12-06" }, today)).toEqual({ key: "due:2026-12-06", kind: "due" });
    expect(dueReminder({ ...base, dueDate: "2026-12-05" }, today)).toBeNull();
    expect(dueReminder({ ...base, dueDate: "2026-12-03" }, today)).toEqual({ key: "overdue:2026-12-03", kind: "overdue" });
  });

  it("postponing to a new date resets reminders because keys carry the date", () => {
    const sent = { "week:2026-12-08": "x", "due:2026-12-08": "x" };
    expect(dueReminder({ ...base, status: "postponed", dueDate: "2026-12-10", remindersSent: sent }, today)?.key).toBe("week:2026-12-10");
  });

  it("resolved promises are never reminded; open ones every 30 days", () => {
    expect(dueReminder({ ...base, status: "fulfilled", dueDate: "2026-12-06" }, today)).toBeNull();
    expect(dueReminder({ ...base, dueDate: null, createdAt: "2026-11-20T00:00:00Z" }, today)).toBeNull();
    expect(dueReminder({ ...base, dueDate: null, createdAt: "2026-11-01T00:00:00Z" }, today)).toEqual({ key: "open30:1", kind: "open30" });
  });

  it("reminder text names the bot", () => {
    expect(reminderText("week", "النقل: تشغيل الحافلات", "2026-12-10", today).title).toContain("وفيّ");
  });
});

describe("parseExtraction", () => {
  const published = { year: 2026, month: 12, day: 6 };
  it("keeps valid promises, downgrades a bad date to open, drops weak or incomplete ones", () => {
    const raw = {
      promises: [
        { what: "تشغيل خدمة الحافلات الترددية", entity: "وزارة النقل", entityKind: "gov", quote: "خلال 45 يومًا", dateType: "estimated", dueDate: "2027-01-20", dateBasis: "6 ديسمبر + 45", confidence: 92 },
        { what: "إطلاق منصة جديدة", entity: "هيئة", quote: "قريبًا", dateType: "explicit", dueDate: "not-a-date", confidence: 70 },
        { what: "شيء", entity: "س", quote: "x", dateType: "open", confidence: 99 },
        { what: "افتتاح فرع جديد للشركة", entity: "شركة", quote: "سنفتتح", dateType: "open", confidence: 20 },
      ],
      followUps: [
        { promiseId: "p1", outcome: "fulfilled" },
        { promiseId: "unknown", outcome: "fulfilled" },
        { promiseId: "p2", outcome: "postponed", newDueDate: "2027-02-01" },
      ],
    };
    const out = parseExtraction(raw, published, new Set(["p1", "p2"]));
    expect(out.promises).toHaveLength(2);
    expect(out.promises[0]).toMatchObject({ dateType: "estimated", dueDate: "2027-01-20", entityKind: "gov" });
    expect(out.promises[1]).toMatchObject({ dateType: "open", dueDate: null });
    expect(out.followUps).toEqual([
      { promiseId: "p1", outcome: "fulfilled", newDueDate: null, note: null },
      { promiseId: "p2", outcome: "postponed", newDueDate: "2027-02-01", note: null },
    ]);
  });

  it("rejects dates far in the past or absurd future", () => {
    expect(sanitizeDueDate("2025-01-01", published)).toBeNull();
    expect(sanitizeDueDate("2040-01-01", published)).toBeNull();
    expect(sanitizeDueDate("2027-02-31", published)).toBeNull();
    expect(sanitizeDueDate("2027-02-29", published)).toBeNull();
    expect(sanitizeDueDate("2028-02-29", published)).toBe("2028-02-29");
    expect(sanitizeDueDate("2027-04-31", published)).toBeNull();
    expect(sanitizeDueDate("2026-12-31", published)).toBe("2026-12-31");
  });

  it("survives garbage", () => {
    expect(parseExtraction(null, published, new Set())).toEqual({ promises: [], followUps: [] });
    expect(parseExtraction({ promises: "x" }, published, new Set())).toEqual({ promises: [], followUps: [] });
  });
});

describe("pickCandidates", () => {
  it("sends only related open promises, never the article's own", () => {
    const open = [
      { id: "a", what: "تشغيل محطة التحلية الجديدة في ينبع", entity: "الهيئة السعودية للمياه", dueDate: "2026-12-10", articleId: "x" },
      { id: "b", what: "إطلاق تطبيق المخالفات المرورية", entity: "الإدارة العامة للمرور", dueDate: null, articleId: "y" },
      { id: "c", what: "تشغيل محطة التحلية الجديدة في ينبع", entity: "الهيئة السعودية للمياه", dueDate: null, articleId: "self" },
    ];
    const got = pickCandidates("محطة التحلية الجديدة في ينبع تدخل الخدمة", "أعلنت الهيئة السعودية للمياه تشغيل المحطة", open, "self");
    expect(got.map((g) => g.id)).toEqual(["a"]);
  });
});

describe("isDuplicatePromise", () => {
  const existing = [{ what: "تشغيل خدمة الحافلات الترددية بين الرياض والخرج", entity: "وزارة النقل والخدمات اللوجستية" }];
  it("drops the same promise re-extracted from a follow-up story", () => {
    expect(isDuplicatePromise({ what: "تشغيل الحافلات الترددية بين الرياض والخرج", entity: "وزارة النقل" }, existing)).toBe(true);
  });
  it("keeps a different promise from the same entity", () => {
    expect(isDuplicatePromise({ what: "إطلاق تطبيق لحجز تذاكر القطار", entity: "وزارة النقل" }, existing)).toBe(false);
  });
});
