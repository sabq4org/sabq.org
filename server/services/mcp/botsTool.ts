/**
 * أداة sabq_bots في الموصل: إدارة البوتات من بوت مُنح «يدير البوتات» (manageBots) في صفحة
 * «صلاحيات البوتات». تنفّذ نفس خدمات الصفحة مباشرة (لا عبر الكتالوج، فمسارات /api/admin/mcp-bots
 * تبقى خارجه). بلا قيود بقرار المالك (2026-12-06): يعدّل أي بوت بما فيه نفسه، ويصدر توكنات تصله في الرد.
 * docs/systems/mcp-connector/SYSTEM.md
 */
import { z } from "zod";
import type { McpBotPolicy } from "@shared/mcpDashboard";
import {
  mcpBotCreateSchema,
  mcpBotRoleSchema,
  mcpBotSaveSchema,
  mcpEnabledSchema,
  type McpBotCreate,
  type McpBotSave,
  type McpBotsOverview,
  type McpCatalogView,
} from "@shared/mcpBotsAdmin";

export const MCP_BOTS_ACTIONS = ["overview", "catalog", "create", "save", "role", "stop", "rotate_token", "connector"] as const;
export type McpBotsAction = (typeof MCP_BOTS_ACTIONS)[number];
const READ_ACTIONS: ReadonlySet<McpBotsAction> = new Set(["overview", "catalog"]);

export interface McpBotsAdminDeps {
  overview: () => Promise<McpBotsOverview>;
  catalog: () => McpCatalogView;
  create: (actorId: string, input: McpBotCreate) => Promise<unknown>;
  save: (userId: string, input: McpBotSave) => Promise<McpBotPolicy>;
  role: (actorId: string, userId: string, role: string) => Promise<void>;
  stop: (userId: string) => Promise<{ revoked: number }>;
  rotate: (actorId: string, userId: string) => Promise<unknown>;
  connector: (enabled: boolean) => Promise<void>;
  /** سجل النشاط (activity_logs) باسم حساب البوت. */
  activity: (action: string, entityId: string, newValue?: Record<string, unknown>) => Promise<void>;
}

export const MCP_BOTS_TOOL = {
  name: "sabq_bots",
  title: "إدارة البوتات",
  description:
    "لبوت مُنح «يدير البوتات» فقط: نفس صفحة «صلاحيات البوتات». action: overview (البوتات وأدوارها ونشاطها)، catalog (المجالات والعمليات، area للتصفية)، create (name, mascot, role, level → يرجع توكن البوت الجديد مرة واحدة)، save (userId, bot: الحقول كاملة كما في overview)، role (userId, role)، stop (userId: إيقاف وإلغاء التوكنات)، rotate_token (userId → توكن جديد)، connector (enabled). كل ما عدا overview وcatalog يتطلب idempotencyKey. لا تنفّذ إلا بطلب صريح ممن تخدمه.",
  inputSchema: {
    type: "object",
    properties: {
      action: { type: "string", enum: [...MCP_BOTS_ACTIONS] },
      userId: { type: "string" },
      area: { type: "string", description: "لـcatalog: مفتاح المنطقة" },
      bot: { type: "object", description: "لـsave: name, mascot, level, disabled, domains, read, write, sensitive, deny, manageBots (botApis وanyPublisher يُهملان: تضبطهما الصفحة فقط)" },
      name: { type: "string" },
      mascot: { type: "string" },
      role: { type: "string" },
      level: { type: "string", enum: ["read", "custom", "full"] },
      enabled: { type: "boolean" },
      idempotencyKey: { type: "string", description: "مطلوب لغير القراءة: 8–80 حرفًا" },
    },
    required: ["action"],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
} as const;

const userIdArg = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export type BotsToolOutcome =
  | { kind: "denied"; reason: string; message: string }
  | { kind: "invalid"; message: string }
  | { kind: "ready"; action: McpBotsAction; write: boolean; run: () => Promise<unknown>; target: string };

/** يتحقق من المنح والمعطيات ويجهّز التنفيذ (بلا آثار جانبية حتى تُستدعى run). */
export function prepareBotsAction(args: Record<string, unknown>, bot: McpBotPolicy | undefined, actorId: string, deps: McpBotsAdminDeps): BotsToolOutcome {
  if (!bot || bot.disabled || !bot.manageBots) {
    return { kind: "denied", reason: "manage_bots_not_granted", message: "إدارة البوتات غير ممنوحة لهذا البوت. يفعّلها مسؤول سبق من صفحة «صلاحيات البوتات» (خيار «يدير البوتات»)." };
  }
  const action = args.action as McpBotsAction;
  if (!MCP_BOTS_ACTIONS.includes(action)) return { kind: "invalid", message: `action غير معروف. المسموح: ${MCP_BOTS_ACTIONS.join("، ")}` };
  const write = !READ_ACTIONS.has(action);
  try {
    switch (action) {
      case "overview":
        return { kind: "ready", action, write, target: "all", run: () => deps.overview() };
      case "catalog": {
        const area = typeof args.area === "string" ? args.area : null;
        return {
          kind: "ready", action, write, target: area ?? "all",
          run: async () => {
            const view = deps.catalog();
            if (area) return { total: view.total, areas: view.areas.filter((a) => a.key === area) };
            // بلا منطقة: ملخص المجالات فقط (الكتالوج كاملًا أكبر من حد الرد).
            return { total: view.total, areas: view.areas.map((a) => ({ key: a.key, labelAr: a.labelAr, domains: a.domains.map((d) => ({ key: d.key, labelAr: d.labelAr, counts: d.counts })) })) };
          },
        };
      }
      case "create": {
        const input = mcpBotCreateSchema.parse({ name: args.name, mascot: args.mascot, role: args.role, level: args.level });
        return { kind: "ready", action, write, target: "new", run: () => deps.create(actorId, input) };
      }
      case "save": {
        const userId = userIdArg.parse(args.userId);
        // هوية إكس المشتركة يضبطها إنسان من الصفحة فقط: تُهمل هنا فتبقى القيمة السابقة.
        const { botApis: _humanOnly, anyPublisher: _humanOnlyPublisher, ...input } = mcpBotSaveSchema.parse(args.bot);
        return { kind: "ready", action, write, target: userId, run: () => deps.save(userId, input) };
      }
      case "role": {
        const userId = userIdArg.parse(args.userId);
        const { role } = mcpBotRoleSchema.parse({ role: args.role });
        return { kind: "ready", action, write, target: userId, run: () => deps.role(actorId, userId, role) };
      }
      case "stop": {
        const userId = userIdArg.parse(args.userId);
        return { kind: "ready", action, write, target: userId, run: () => deps.stop(userId) };
      }
      case "rotate_token": {
        const userId = userIdArg.parse(args.userId);
        return { kind: "ready", action, write, target: userId, run: () => deps.rotate(actorId, userId) };
      }
      case "connector": {
        const { enabled } = mcpEnabledSchema.parse({ enabled: args.enabled });
        return { kind: "ready", action, write, target: "connector", run: () => deps.connector(enabled) };
      }
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { kind: "invalid", message: `معطيات غير صالحة: ${error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "?"} ${i.message}`).join("؛ ")}` };
    }
    throw error;
  }
  return { kind: "invalid", message: "action غير معروف" };
}

/** وصف مختصر للتغيير في سجل النشاط (بلا توكنات). */
export function activitySummary(action: McpBotsAction, args: Record<string, unknown>, result: unknown): Record<string, unknown> {
  const r = (result && typeof result === "object" ? result : {}) as Record<string, unknown>;
  switch (action) {
    case "create": return { via: "mcp", name: args.name, role: args.role, level: args.level, userId: r.userId, tokenPrefix: r.tokenPrefix };
    case "rotate_token": return { via: "mcp", tokenPrefix: r.tokenPrefix };
    case "role": return { via: "mcp", role: args.role };
    case "connector": return { via: "mcp", enabled: args.enabled };
    case "stop": return { via: "mcp", ...r };
    case "save": {
      const b = (args.bot ?? {}) as Record<string, unknown>;
      return { via: "mcp", level: b.level, disabled: b.disabled, manageBots: b.manageBots };
    }
    default: return { via: "mcp" };
  }
}

export const BOTS_ACTIVITY_ACTION: Record<McpBotsAction, string | null> = {
  overview: null,
  catalog: null,
  create: "mcp_bot_created",
  save: "mcp_bot_updated",
  role: "mcp_bot_role_changed",
  stop: "mcp_bot_stopped",
  rotate_token: "mcp_bot_token_rotated",
  connector: "mcp_connector_toggled",
};
