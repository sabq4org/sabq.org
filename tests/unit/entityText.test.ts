import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  updates: [] as Array<Record<string, unknown>>,
}));

vi.mock("../../server/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => state.rows }) }) }),
    update: () => ({ set: (values: Record<string, unknown>) => ({ where: async () => { state.updates.push(values); } }) }),
  },
}));
vi.mock("../../server/services/entityPagesService", () => ({ clearEntityPagesCache: vi.fn() }));

import { EntityTextError, parseEntityTextInput, setEntityText } from "../../server/services/entityTextService";
import { makeMcpOperation, findSensitiveBodyKeys } from "../../shared/mcpDashboard";

const LEAD = "وزارة المالية جهة حكومية تتولى إعداد الميزانية العامة للدولة ومتابعة تنفيذها وإدارة المالية العامة في المملكة.";

describe("parseEntityTextInput", () => {
  it("accepts the four text fields and trims them", () => {
    expect(parseEntityTextInput({ lead: `  ${LEAD}  `, position: "وزير المالية", fullTitle: "معالي الأستاذ محمد الجدعان", sourceName: "سعوديبيديا", sourceUrl: "https://saudipedia.com/x" })).toEqual({
      lead: LEAD,
      role: "وزير المالية",
      fullTitle: "معالي الأستاذ محمد الجدعان",
      sourceName: "سعوديبيديا",
      sourceUrl: "https://saudipedia.com/x",
    });
  });

  it("rejects other fields, empty bodies and non-strings", () => {
    for (const body of [{ lead: LEAD, kind: "person" }, { role: "وزير المالية" }, {}, { lead: 5 }, null, [LEAD]]) {
      expect(() => parseEntityTextInput(body), JSON.stringify(body)).toThrow(EntityTextError);
    }
  });

  it("checks the lead length, language, tags and links", () => {
    for (const lead of ["قصير جدا", "أ".repeat(351), "This is an English lead about the Ministry of Finance in Saudi Arabia for test.", `${LEAD} <b>x</b>`, `${LEAD} https://a.sa`]) {
      expect(() => parseEntityTextInput({ lead }), lead.slice(0, 20)).toThrow(EntityTextError);
    }
  });

  it("only takes https source links", () => {
    expect(() => parseEntityTextInput({ sourceName: "واس", sourceUrl: "http://a.sa" })).toThrow(EntityTextError);
    expect(() => parseEntityTextInput({ sourceName: "واس", sourceUrl: "javascript:alert(1)" })).toThrow(EntityTextError);
  });

  it("needs the source name with a new source link", () => {
    expect(() => parseEntityTextInput({ sourceUrl: "https://mof.gov.sa" })).toThrow(/sourceName/);
  });
});

describe("setEntityText", () => {
  beforeEach(() => {
    state.rows = [];
    state.updates = [];
  });

  it("refuses an entity without a page", async () => {
    state.rows = [{ id: "1", slug: "x", metadata: {} }];
    await expect(setEntityText("x", { lead: LEAD })).rejects.toMatchObject({ status: 404 });
    expect(state.updates).toHaveLength(0);
  });

  it("writes only the sent fields and returns the previous values", async () => {
    state.rows = [{ id: "1", slug: "وزارة-المالية", metadata: { page: { kind: "body", role: "جهة حكومية", lead: "قديم" } } }];
    const result = await setEntityText("وزارة-المالية", { lead: LEAD });
    expect(result).toEqual({ slug: "وزارة-المالية", changed: ["lead"], previous: { lead: "قديم" }, current: { lead: LEAD } });
    expect(state.updates).toHaveLength(1);
  });
});

describe("MCP catalog", () => {
  it("exposes the text operation as a plain write with an Arabic name", async () => {
    const op = makeMcpOperation("patch", "/api/admin/entity-pages/:slug");
    expect(op).toMatchObject({ tier: "write", domain: "entity-pages", pathParams: ["slug"] });
    expect(findSensitiveBodyKeys({ lead: LEAD, fullTitle: "x", position: "y", sourceName: "z", sourceUrl: "https://a.sa" })).toEqual([]);
    const { areaOfDomain, operationLabelAr } = await import("../../shared/mcpBotsAdmin");
    expect(areaOfDomain("entity-pages")).toBe("edit");
    expect(operationLabelAr("PATCH", "/api/admin/entity-pages/:slug", "entity-pages")).toBe("تعديل نبذة الكيان ولقبه ومصدره");
  });
});
