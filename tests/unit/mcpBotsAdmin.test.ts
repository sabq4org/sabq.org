import { describe, expect, it, vi } from "vitest";
import { decideMcpOperation, isDeniedMcpPath, makeMcpOperation, parseMcpPolicy, type McpBotPolicy, type McpOperation } from "../../shared/mcpDashboard";
import { buildCatalogView, isMcpManagedBotUserId, isRoleAllowedForBot, mcpBotCreateSchema, mcpBotSaveSchema, normalizeBotSave, operationLabelAr } from "../../shared/mcpBotsAdmin";
import { PERMISSION_CODES } from "../../shared/rbac-constants";
import { TRACK_PERMISSION_CODES } from "../../shared/userAdmin";

const op = (method: string, path: string): McpOperation => makeMcpOperation(method, path)!;
const bot = (over: Partial<McpBotPolicy> = {}): McpBotPolicy => ({
  name: "ب", read: [], write: [], sensitive: [], full: false, domains: {}, deny: [], disabled: false, level: "custom", mascot: null, managed: true, ...over,
});

const LIST = op("GET", "/api/admin/articles");
const CREATE = op("POST", "/api/admin/articles");
const PUBLISH = op("POST", "/api/admin/articles/:id/publish");
const COMMENTS = op("GET", "/api/admin/comments");

describe("منح المجال من صفحة صلاحيات البوتات", () => {
  it("read يفتح قراءة المجال فقط، وwrite يفتح القراءة والكتابة، والحساس لا يُفتح بالمجال", () => {
    expect(decideMcpOperation(bot({ domains: { articles: "read" } }), LIST)).toEqual({ allowed: true, via: "domain" });
    expect(decideMcpOperation(bot({ domains: { articles: "read" } }), CREATE).allowed).toBe(false);
    expect(decideMcpOperation(bot({ domains: { articles: "write" } }), CREATE)).toEqual({ allowed: true, via: "domain" });
    expect(decideMcpOperation(bot({ domains: { articles: "write" } }), PUBLISH)).toEqual({ allowed: false, reason: "sensitive" });
    expect(decideMcpOperation(bot({ domains: { articles: "write" }, sensitive: [PUBLISH.id] }), PUBLISH).allowed).toBe(true);
  });

  it("الاستثناء الصريح يغلب المجال، ولا يغلب «كامل»", () => {
    expect(decideMcpOperation(bot({ domains: { articles: "read" }, deny: [LIST.id] }), LIST).allowed).toBe(false);
    expect(decideMcpOperation(bot({ full: true, level: "full", deny: [LIST.id] }), LIST).allowed).toBe(true);
  });

  it("البوت الموقوف لا يقدر على شيء حتى مع «كامل»", () => {
    expect(decideMcpOperation(bot({ full: true, level: "full", disabled: true }), LIST)).toEqual({ allowed: false, reason: "bot_disabled" });
  });

  it("«قراءة فقط» ترفض أي كتابة حتى لو بقيت في القوائم", () => {
    expect(decideMcpOperation(bot({ level: "read", write: [CREATE.id], sensitive: [PUBLISH.id] }), CREATE)).toEqual({ allowed: false, reason: "read_only" });
    expect(decideMcpOperation(bot({ level: "read", domains: { comments: "read" } }), COMMENTS).allowed).toBe(true);
  });

  it("parse يقرأ الحقول الجديدة بأمان، والسياسة القديمة تبقى تعمل", () => {
    const p = parseMcpPolicy({ enabled: true, bots: { u1: { name: "x", domains: { articles: "write", "BAD KEY": "read", stats: "all" }, deny: ["GET /api/admin/articles"], disabled: true, level: "read", mascot: "zip" }, old: { name: "قديم", read: ["preset:newsroom"] } } });
    expect(p.bots.u1.domains).toEqual({ articles: "write" });
    expect(p.bots.u1.disabled).toBe(true);
    expect(p.bots.u1.level).toBe("read");
    expect(p.bots.u1.mascot).toBe("zip");
    expect(p.bots.old).toMatchObject({ level: "custom", disabled: false, domains: {}, deny: [], managed: false });
    expect(decideMcpOperation(p.bots.old, LIST)).toEqual({ allowed: true, via: "preset" });
  });

  it("صفحة البوتات نفسها خارج كتالوج الموصل", () => {
    expect(isDeniedMcpPath("/api/admin/mcp-bots")).toBe(true);
    expect(isDeniedMcpPath("/api/admin/mcp-bots/:userId/role")).toBe(true);
    expect(makeMcpOperation("PUT", "/api/admin/mcp-bots/:userId")).toBeNull();
  });
});

describe("حفظ بوت", () => {
  const input = { name: "بوت", mascot: "zip" as const, level: "custom" as const, disabled: false, domains: { articles: "write" as const }, read: [], write: [CREATE.id], sensitive: [PUBLISH.id], deny: [] };

  it("«يختار أي وكالة» يُحفظ ويبقى عند غيابه من الحفظ", () => {
    const saved = normalizeBotSave(mcpBotSaveSchema.parse({ ...input, anyPublisher: true }), undefined);
    expect(parseMcpPolicy({ enabled: true, bots: { u1: saved } }).bots.u1.anyPublisher).toBe(true);
    expect(normalizeBotSave(input, saved).anyPublisher).toBe(true);
    expect(normalizeBotSave({ ...input, anyPublisher: false }, saved).anyPublisher).toBe(false);
    expect(normalizeBotSave(input, undefined).anyPublisher).toBe(false);
  });

  it("يحفظ أسماء هويات واجهات البوتات ويحافظ عليها عند غيابها من الحفظ", () => {
    const botApis = { social: "nashr-x" };
    const parsed = mcpBotSaveSchema.parse({ ...input, botApis });
    const saved = normalizeBotSave(parsed, undefined);
    expect(parseMcpPolicy({ enabled: true, bots: { u1: saved } }).bots.u1.botApis).toEqual(botApis);
    expect(normalizeBotSave(input, saved).botApis).toEqual(botApis);
    expect(normalizeBotSave({ ...input, botApis: {} }, saved).botApis).toEqual({});
    expect(mcpBotSaveSchema.safeParse({ ...input, botApis: { social: "" } }).success).toBe(false);
    // لا يُقبل ربط المسودات بهوية مشتركة، ويُهمل أي drafts مخزّن سابقًا.
    expect(mcpBotSaveSchema.safeParse({ ...input, botApis: { drafts: "nashr-sabq" } }).success).toBe(false);
    expect(parseMcpPolicy({ enabled: true, bots: { u1: { ...saved, botApis: { drafts: "nashr-sabq" } } } }).bots.u1.botApis).toEqual({});
  });

  it("«قراءة فقط» تُفرغ الكتابة والحساس وتخفض المجالات إلى قراءة", () => {
    const saved = normalizeBotSave({ ...input, level: "read" }, undefined);
    expect(saved).toMatchObject({ level: "read", full: false, write: [], sensitive: [], domains: { articles: "read" } });
  });

  it("«كامل» يضبط full، وتبقى حزم preset القديمة وعلامة managed", () => {
    const prev = bot({ read: ["preset:newsroom", "GET /api/x"], managed: true });
    const saved = normalizeBotSave({ ...input, level: "full", read: [] }, prev);
    expect(saved.full).toBe(true);
    expect(saved.read).toEqual(["preset:newsroom"]);
    expect(saved.managed).toBe(true);
  });

  it("المخطط يرفض معرّفات غير عمليات وأدوار الإدارة العليا غير مسموحة للبوت", () => {
    expect(mcpBotSaveSchema.safeParse({ ...input, write: ["DROP TABLE"] }).success).toBe(false);
    expect(mcpBotSaveSchema.safeParse(input).success).toBe(true);
    expect(mcpBotCreateSchema.safeParse({ name: "س", mascot: "zip", role: "editor", level: "read" }).success).toBe(false);
    expect(isRoleAllowedForBot("admin")).toBe(false);
    expect(isRoleAllowedForBot("system_admin")).toBe(false);
    expect(isRoleAllowedForBot("editor")).toBe(true);
    expect(isRoleAllowedForBot("service_desk_supervisor")).toBe(false);
  });

  it("يقبل حزم preset القديمة في القراءة ويرفض الحقول المجهولة", () => {
    expect(mcpBotSaveSchema.safeParse({ ...input, read: ["preset:newsroom"] }).success).toBe(true);
    expect(mcpBotSaveSchema.safeParse({ ...input, read: ["preset:NEWS ROOM"] }).success).toBe(false);
    expect(mcpBotSaveSchema.safeParse({ ...input, denny: [CREATE.id] }).success).toBe(false);
    expect(mcpBotCreateSchema.safeParse({ name: "س", mascot: "zip", role: "editor", level: "read", extra: 1 }).success).toBe(false);
  });
});

describe("عرض الكتالوج", () => {
  it("يجمع المجالات في أقسام ويضع غير المصنف في «أخرى» دون أن يُسقط شيئًا", () => {
    const view = buildCatalogView([LIST, CREATE, PUBLISH, COMMENTS, op("GET", "/api/admin/zzz-new-thing")]);
    expect(view.total).toBe(5);
    const edit = view.areas.find((a) => a.key === "edit")!;
    expect(edit.domains[0]).toMatchObject({ key: "articles", counts: { read: 1, write: 1, sensitive: 1 } });
    expect(view.areas.find((a) => a.key === "other")!.domains[0].key).toBe("zzz-new-thing");
    expect(view.areas.find((a) => a.key === "people")!.domains[0].private).toBe(true);
    expect(view.areas.flatMap((a) => a.domains.flatMap((d) => d.operations)).length).toBe(5);
  });

  it("وصف عربي لكل عملية", () => {
    expect(operationLabelAr("POST", "/api/admin/articles/:id/publish", "articles")).toBe("نشر · المقالات");
    expect(operationLabelAr("GET", "/api/admin/articles/:id", "articles")).toBe("قراءة عنصر من المقالات");
    expect(operationLabelAr("DELETE", "/api/admin/articles/:id", "articles")).toBe("حذف من المقالات");
  });
});

describe("صلاحية إدارة البوتات", () => {
  it("رمزها معرّف ويظهر في ملف المستخدم ليمنحه المسؤول", () => {
    expect(PERMISSION_CODES.MCP_BOTS_MANAGE).toBe("mcp_bots.manage");
    expect(TRACK_PERMISSION_CODES).toContain("mcp_bots.manage");
  });
});

describe("توكنات البوتات المُدارة للموصل وحده", () => {
  it("يميّز حسابات البوتات التي تنشئها الصفحة", () => {
    expect(isMcpManagedBotUserId("bot-Abc123")).toBe(true);
    expect(isMcpManagedBotUserId("6igZ6HwAQBxxBN5U3MTVq")).toBe(false);
    expect(isMcpManagedBotUserId(null)).toBe(false);
  });
});

describe("أداة sabq_bots لا تغيّر هوية إكس", () => {
  it("تُهمل botApis القادمة من بوت فتبقى القيمة التي ضبطها إنسان", async () => {
    const { prepareBotsAction } = await import("../../server/services/mcp/botsTool");
    const save = vi.fn(async () => ({}));
    const manager = { manageBots: true, disabled: false } as Parameters<typeof prepareBotsAction>[1];
    const bot = { name: "بوت", mascot: "zip", level: "custom", disabled: false, domains: {}, read: [], write: [], sensitive: [], deny: [], botApis: { social: "nashr-x" }, anyPublisher: true };
    const out = prepareBotsAction({ action: "save", userId: "bot-abc", bot, idempotencyKey: "k1" }, manager, "bot-me", { save } as unknown as Parameters<typeof prepareBotsAction>[3]);
    expect(out.kind).toBe("ready");
    if (out.kind === "ready") await out.run();
    expect(save).toHaveBeenCalledTimes(1);
    expect((save.mock.calls[0] as unknown[])[1]).not.toHaveProperty("botApis");
    expect((save.mock.calls[0] as unknown[])[1]).not.toHaveProperty("anyPublisher");
  });
});
