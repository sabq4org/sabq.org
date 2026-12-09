/**
 * موصل MCP للوحة التحكم — POST /api/mcp (Streamable HTTP بلا حالة).
 * الدخول: Authorization: Bearer botpub_* لحساب موظف مخصص للبوت (ليس إدارة عليا).
 * الإيقاف الفوري: SABQ_MCP_DISABLED=1، أو enabled=false في system_settings.mcp_bots_policy.
 * docs/systems/mcp-connector/SYSTEM.md
 */
import { loadArticleStatusForMcp } from "../services/mcp/articleStatus";
import { Router, type Request, type Response } from "express";
import { MCP_ENDPOINT_PATH } from "@shared/mcpDashboard";
import { authenticateMcpBotToken } from "../services/botPublisherTokenService";
import { logActivity } from "../rbac";
import { executeBridgeCall } from "../services/mcp/bridge";
import {
  buildCatalogView,
  createBot,
  loadOverview,
  rotateBotToken,
  saveBot,
  setBotRole,
  setConnectorEnabled,
  stopBot,
} from "../services/mcp/botsAdminService";
import { getMcpCatalog } from "../services/mcp/catalog";
import { handleMcpMessage, type McpDeps, type McpPrincipal } from "../services/mcp/server";
import {
  finishIdempotentWrite,
  isSuperuserAccount,
  loadMcpPolicy,
  recordMcpAudit,
  reserveIdempotentWrite,
} from "../services/mcp/store";

const router = Router();

const LIMITS = { read: () => Number(process.env.MCP_READ_RATE_LIMIT) || 60, write: () => Number(process.env.MCP_WRITE_RATE_LIMIT) || 20 };
const windows = new Map<string, { start: number; count: number }>();

/** حد بسيط لكل موظف ونوع في الدقيقة (في ذاكرة كل نسخة). */
function takeRate(userId: string, tier: "read" | "write"): boolean {
  const key = `${userId}:${tier}`;
  const now = Date.now();
  const w = windows.get(key);
  if (!w || now - w.start >= 60_000) {
    windows.set(key, { start: now, count: 1 });
    if (windows.size > 5_000) windows.clear();
    return true;
  }
  w.count += 1;
  return w.count <= LIMITS[tier]();
}

function unauthorized(res: Response, message = "توكن غير صالح أو منتهي أو ملغى") {
  res.setHeader("WWW-Authenticate", 'Bearer realm="sabq-mcp"');
  res.status(401).json({ jsonrpc: "2.0", id: null, error: { code: -32001, message } });
}

router.all(MCP_ENDPOINT_PATH, async (req: Request, res: Response) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (process.env.SABQ_MCP_DISABLED === "1") {
    res.status(503).json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "الموصل مطفأ" } });
    return;
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "Method not allowed" } });
    return;
  }

  const raw = /^Bearer\s+(.+)$/i.exec(req.headers.authorization?.trim() ?? "")?.[1]?.trim();
  if (!raw?.startsWith("botpub_")) return unauthorized(res);

  let principal: McpPrincipal;
  try {
    const personal = await authenticateMcpBotToken(raw);
    if (!personal) return unauthorized(res);
    if (await isSuperuserAccount(personal.userId)) {
      return unauthorized(res, "حسابات الإدارة العليا لا تُستعمل للموصل. أنشئ حساب موظف مخصصًا للبوت.");
    }
    principal = { tokenId: personal.tokenId, userId: personal.userId, name: personal.name ?? personal.userId, tokenPrefix: personal.tokenPrefix ?? "", tokenExpiresAt: personal.expiresAt };
  } catch {
    res.status(503).json({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "خدمة التحقق غير متاحة مؤقتًا" } });
    return;
  }

  const deps: McpDeps = {
    catalog: () => getMcpCatalog(req.app as never),
    policy: loadMcpPolicy,
    execute: executeBridgeCall,
    audit: async (entry) => {
      const policy = await loadMcpPolicy().catch(() => null);
      await recordMcpAudit({
        ...entry,
        userId: principal.userId,
        botName: policy?.bots[principal.userId]?.name ?? principal.name,
        tokenPrefix: principal.tokenPrefix,
      });
    },
    reserveWrite: async (key, operationId) => {
      const policy = await loadMcpPolicy().catch(() => null);
      return reserveIdempotentWrite({
        userId: principal.userId,
        key,
        operationId,
        botName: policy?.bots[principal.userId]?.name ?? principal.name,
        tokenPrefix: principal.tokenPrefix,
      });
    },
    finishWrite: finishIdempotentWrite,
    rateLimit: (tier) => takeRate(principal.userId, tier),
    articleStatus: loadArticleStatusForMcp,
    // تُستعمل فقط لبوت مُنح «يدير البوتات»؛ الفحص في prepareBotsAction.
    bots: {
      overview: loadOverview,
      catalog: () => buildCatalogView(getMcpCatalog(req.app as never).values()),
      create: createBot,
      save: saveBot,
      role: setBotRole,
      stop: stopBot,
      rotate: rotateBotToken,
      connector: setConnectorEnabled,
      activity: async (action, entityId, newValue) => {
        try {
          await logActivity({ userId: principal.userId, action, entityType: "mcp_bot", entityId, ...(newValue ? { newValue } : {}), metadata: { ip: req.ip, userAgent: req.get("user-agent") ?? undefined } });
        } catch {
          console.error("[MCP] bots activity write failed");
        }
      },
    },
  };

  try {
    const reply = await handleMcpMessage(req.body, principal, deps);
    if (reply.body === undefined) {
      res.status(reply.status).end();
      return;
    }
    res.status(reply.status).json(reply.body);
  } catch {
    console.error("[MCP] request failed");
    res.status(500).json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error" } });
  }
});

export default router;
