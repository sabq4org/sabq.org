import { describe, expect, it } from "vitest";
import { pickLatestArchiver, UNNAMED_STAFF_LABEL } from "../../shared/articleArchiver";

const names = new Map([
  ["u1", "أحمد سرور"],
  ["u2", "شاكر الحارثي"],
  ["u3", ""],
]);

describe("pickLatestArchiver", () => {
  it("يختار أحدث من أرشف عند أكثر من أرشفة للمادة نفسها", () => {
    const result = pickLatestArchiver([
      { articleId: "a", actorId: "u1", botName: null, at: "2026-12-01T10:00:00Z" },
      { articleId: "a", actorId: "u2", botName: null, at: "2026-12-05T10:00:00Z" },
    ], names);
    expect(result.a).toMatchObject({ name: "شاكر الحارثي", kind: "user" });
  });

  it("يسمي البوت من metadata.actorName ويترجم nashr-sabq", () => {
    const result = pickLatestArchiver([
      { articleId: "b", actorId: null, botName: "nashr-sabq", at: new Date("2026-12-05T09:00:00Z") },
    ], names);
    expect(result.b).toEqual({ name: "نشر سبق", kind: "bot", at: "2026-12-05T09:00:00.000Z" });
  });

  it("لا يعرض البريد عند غياب الاسم", () => {
    const result = pickLatestArchiver([
      { articleId: "c", actorId: "u3", botName: null, at: "2026-12-05T09:00:00Z" },
      { articleId: "c", actorId: null, botName: null, at: "2026-12-05T09:00:01Z" },
    ], names);
    expect(result.c).toMatchObject({ name: UNNAMED_STAFF_LABEL, kind: "user" });
  });

  it("المادة بلا أي سجل أرشفة مسمّى لا تظهر", () => {
    expect(pickLatestArchiver([{ articleId: "d", actorId: null, botName: null, at: "2026-12-05T09:00:00Z" }], names)).toEqual({});
  });
});

describe("pickLatestArchiver — أرشفة أحدث بلا منفّذ معروف", () => {
  it("لا ينسب الأرشفة الحالية إلى من أرشف في مرة سابقة", () => {
    const result = pickLatestArchiver([
      { articleId: "e", actorId: "u1", botName: null, at: "2026-12-01T10:00:00Z" },
      { articleId: "e", actorId: null, botName: null, at: "2026-12-05T10:00:00Z" },
    ], names);
    expect(result.e).toBeUndefined();
  });

  it("يأخذ المنفّذ المسمّى من سجلات العملية نفسها (خلال دقيقة)", () => {
    const result = pickLatestArchiver([
      { articleId: "f", actorId: "u1", botName: null, at: "2026-12-05T10:00:00Z" },
      { articleId: "f", actorId: null, botName: null, at: "2026-12-05T10:00:02Z" },
    ], names);
    expect(result.f).toMatchObject({ name: "أحمد سرور", kind: "user" });
  });
});
