/**
 * صفحة «صلاحيات البوتات» — /api/admin/mcp-bots (صلاحية mcp_bots.manage؛ المسؤولون ضمنيًا).
 * تدير سياسة الموصل (system_settings.mcp_bots_policy) وحسابات البوتات وتوكناتها بلا SQL.
 * هذه المسارات خارج كتالوج الموصل نفسه، فلا يدير بوتٌ البوتات. docs/systems/mcp-connector/SYSTEM.md
 */
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import {
  MCP_BOTS_MANAGE_PERMISSION,
  mcpBotCreateSchema,
  mcpBotRoleSchema,
  mcpBotSaveSchema,
  mcpEnabledSchema,
} from "@shared/mcpBotsAdmin";
import { PERMISSION_CODES } from "@shared/rbac-constants";
import { logActivity, requireAuth, requirePermission } from "../rbac";
import { getMcpCatalog } from "../services/mcp/catalog";
import {
  McpBotsAdminError,
  buildCatalogView,
  createBot,
  loadOverview,
  rotateBotToken,
  saveBot,
  setBotRole,
  setConnectorEnabled,
  stopBot,
} from "../services/mcp/botsAdminService";

const router = Router();
const base = "/api/admin/mcp-bots";
const userIdParam = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

// يبقى الثابت المشترك مطابقًا لرمز الصلاحية في rbac-constants.
const PERMISSION = PERMISSION_CODES.MCP_BOTS_MANAGE;
if (PERMISSION !== MCP_BOTS_MANAGE_PERMISSION) throw new Error("mcp_bots.manage mismatch");

router.use(base, (_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
}, requireAuth, requirePermission(PERMISSION));

function actorId(req: Request): string {
  return (req.user as { id: string }).id;
}

function fail(res: Response, error: unknown): void {
  if (error instanceof McpBotsAdminError) {
    res.status(error.status).json({ code: error.code, message: error.message });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({ code: "INVALID", message: "بيانات غير صالحة", issues: error.issues.slice(0, 5) });
    return;
  }
  // لا نطبع أخطاء القاعدة: قد تحمل قيم توكنات في معاملاتها.
  console.error("[McpBotsAdmin] request failed");
  res.status(500).json({ message: "تعذر تنفيذ العملية" });
}

async function audit(req: Request, action: string, entityId: string, newValue?: Record<string, unknown>): Promise<void> {
  try {
    await logActivity({ userId: actorId(req), action, entityType: "mcp_bot", entityId, ...(newValue ? { newValue } : {}), metadata: { ip: req.ip, userAgent: req.get("user-agent") ?? undefined } });
  } catch {
    console.error("[McpBotsAdmin] audit write failed");
  }
}

router.get(base, async (_req, res) => {
  try {
    res.json(await loadOverview());
  } catch (error) {
    fail(res, error);
  }
});

router.get(`${base}/catalog`, (req, res) => {
  try {
    res.json(buildCatalogView(getMcpCatalog(req.app as never).values()));
  } catch (error) {
    fail(res, error);
  }
});

router.put(`${base}/connector`, async (req, res) => {
  try {
    const { enabled } = mcpEnabledSchema.parse(req.body);
    await setConnectorEnabled(enabled);
    await audit(req, enabled ? "mcp_connector_enabled" : "mcp_connector_disabled", "connector");
    res.json({ ok: true, enabled });
  } catch (error) {
    fail(res, error);
  }
});

router.post(base, async (req, res) => {
  try {
    const input = mcpBotCreateSchema.parse(req.body);
    const created = await createBot(actorId(req), input);
    await audit(req, "mcp_bot_created", created.userId, { name: input.name, role: input.role, level: input.level, tokenPrefix: created.tokenPrefix });
    // التوكن يظهر هنا مرة واحدة فقط ولا يُخزَّن إلا مُجزّأً.
    res.status(201).json(created);
  } catch (error) {
    fail(res, error);
  }
});

router.put(`${base}/:userId`, async (req, res) => {
  try {
    const userId = userIdParam.parse(req.params.userId);
    const input = mcpBotSaveSchema.parse(req.body);
    const saved = await saveBot(userId, input);
    await audit(req, "mcp_bot_updated", userId, {
      level: saved.level,
      disabled: saved.disabled,
      domains: Object.keys(saved.domains).length,
      read: saved.read.length,
      write: saved.write.length,
      sensitive: saved.sensitive.length,
      deny: saved.deny.length,
      manageBots: saved.manageBots,
      anyPublisher: saved.anyPublisher === true,
      socialIdentity: saved.botApis?.social ?? null,
    });
    res.json({ ok: true });
  } catch (error) {
    fail(res, error);
  }
});

router.post(`${base}/:userId/token`, async (req, res) => {
  try {
    const userId = userIdParam.parse(req.params.userId);
    const issued = await rotateBotToken(actorId(req), userId);
    await audit(req, "mcp_bot_token_rotated", userId, { tokenPrefix: issued.tokenPrefix });
    res.json(issued);
  } catch (error) {
    fail(res, error);
  }
});

router.post(`${base}/:userId/stop`, async (req, res) => {
  try {
    const userId = userIdParam.parse(req.params.userId);
    const result = await stopBot(userId);
    await audit(req, "mcp_bot_stopped", userId, result);
    res.json({ ok: true, ...result });
  } catch (error) {
    fail(res, error);
  }
});

router.put(`${base}/:userId/role`, async (req, res) => {
  try {
    const userId = userIdParam.parse(req.params.userId);
    const { role } = mcpBotRoleSchema.parse(req.body);
    await setBotRole(actorId(req), userId, role);
    await audit(req, "mcp_bot_role_changed", userId, { role });
    res.json({ ok: true });
  } catch (error) {
    fail(res, error);
  }
});

export default router;
