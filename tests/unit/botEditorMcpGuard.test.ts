import { beforeEach, describe, expect, it, vi } from "vitest";

const inserted = vi.hoisted(() => [] as Array<Record<string, unknown>>);
vi.mock("../../server/db", () => ({ db: { insert: () => ({ values: async (v: Record<string, unknown>) => { inserted.push(v); } }) } }));
vi.mock("../../server/services/botDraftsService", () => ({
  BotDraftError: class extends Error {},
  resolveBotAuthorId: async () => "sabq-newspaper",
}));

import type { Request, Response } from "express";
import { MCP_EDITOR_CAPABILITY_PERMISSIONS, _setPermissionCheckForTests, requireEditorCap } from "../../server/services/botEditorCapabilityGuard";
import { currentMcpEditorActor } from "../../server/services/mcp/editorActor";
import { recordBotEditorOperation } from "../../server/services/botEditorOperationsAudit";
import { resolveEditorActorId } from "../../server/services/botEditorActorId";

const personal = { userId: "bot-1", tokenId: "t1", email: "", name: "مكتب سبق", expiresAt: new Date(), capabilities: ["read" as const] };
function reqOf(opts: { bridge?: boolean; nashr?: boolean; userId?: string }) {
  const r = { bot: opts.nashr ? { name: "nashr-sabq" } : { name: "publisher-bot-1", personal: { ...personal, userId: opts.userId ?? "bot-1" } } } as Record<string, unknown>;
  if (opts.bridge) r.sabqMcpBridge = { userId: "bot-1", botName: "x" };
  return r as unknown as Request;
}
function resOf() {
  const out: { status?: number; body?: Record<string, unknown> } = {};
  const res = { status(code: number) { out.status = code; return res; }, json(body: Record<string, unknown>) { out.body = body; return res; } };
  return { res: res as unknown as Response, out };
}
async function run(cap: Parameters<typeof requireEditorCap>[0], req: Request) {
  const { res, out } = resOf();
  let actor: ReturnType<typeof currentMcpEditorActor> | "none" = "none";
  let nextCalled = false;
  await requireEditorCap(cap)(req, res, () => { nextCalled = true; actor = currentMcpEditorActor(); });
  return { out, nextCalled, actor };
}

let granted: Set<string>;
beforeEach(() => {
  inserted.length = 0;
  granted = new Set(["articles.view", "articles.generate_images", "opinion.view"]);
  _setPermissionCheckForTests(async (_u, code) => granted.has(code));
});

describe("المسارات الحصرية لحساب بوت عبر الموصل", () => {
  it("نشر سبق القديم يمر كما كان دون فحص دور", async () => {
    const r = await run("article.push", reqOf({ nashr: true }));
    expect(r.nextCalled).toBe(true);
    expect(r.actor).toBeUndefined();
  });

  it("التوكن الشخصي المباشر (بلا جسر) يبقى مرفوضًا", async () => {
    const r = await run("article.read", reqOf({}));
    expect(r.nextCalled).toBe(false);
    expect(r.out.status).toBe(403);
  });

  it("حساب الجسر يمر فقط إن سمح دوره بالقدرة، ويحمل هويته الفعلية", async () => {
    const ok = await run("image.edit", reqOf({ bridge: true }));
    expect(ok.nextCalled).toBe(true);
    expect(ok.actor).toEqual({ userId: "bot-1", name: "مكتب سبق" });
    const denied = await run("opinion.lifecycle", reqOf({ bridge: true }));
    expect(denied.nextCalled).toBe(false);
    expect(denied.out).toMatchObject({ status: 403, body: { details: { required: "opinion.publish" } } });
  });

  it("كل قدرة مفتوحة للموصل لها صلاحية دور، والتنبيه (push) غير مفتوح", async () => {
    expect(MCP_EDITOR_CAPABILITY_PERMISSIONS["article.push"]).toBeUndefined();
    granted = new Set(["*never*"]);
    const push = await run("article.push", reqOf({ bridge: true }));
    expect(push.out.status).toBe(403);
    for (const required of Object.values(MCP_EDITOR_CAPABILITY_PERMISSIONS)) expect(required!.length).toBeGreaterThan(0);
    expect(MCP_EDITOR_CAPABILITY_PERMISSIONS["article.translate"]).toContain("articles.publish");
    expect(MCP_EDITOR_CAPABILITY_PERMISSIONS["image.cover"]).toContain("articles.edit_any");
  });

  it("جسر بهوية لا تطابق صاحب الرمز يُرفض", async () => {
    const r = await run("article.read", reqOf({ bridge: true, userId: "someone-else" }));
    expect(r.out.status).toBe(403);
  });

  it("سجل العمليات والفاعل في الخدمات = حساب البوت الفعلي داخل سياق الموصل", async () => {
    const req = reqOf({ bridge: true });
    const { res } = resOf();
    await requireEditorCap("article.read")(req, res, async () => {
      await recordBotEditorOperation({ actorId: null, operation: "read_article", outcome: "succeeded" });
      expect(await resolveEditorActorId()).toBe("bot-1");
    });
    expect(inserted[0]).toMatchObject({ actorId: "bot-1", metadata: { actorName: "مكتب سبق", channel: "mcp" } });
    await recordBotEditorOperation({ actorId: null, operation: "read_article", outcome: "succeeded" });
    expect(inserted[1]).toMatchObject({ actorId: null, metadata: { actorName: "نشر سبق" } });
    expect(await resolveEditorActorId()).toBe("sabq-newspaper");
  });
});
