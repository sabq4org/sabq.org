/**
 * جسر الموصلات ← استوديو البوتات: أدوات الموصل المسموحة لبوت تظهر في محادثته
 * كأدوات قراءة (تعمل وحدها) أو أدوات تنفيذ (بطاقة «نفّذ» في agent_studio_actions).
 * الشروط كلها معًا: الموصل يعمل، البوت مختار له، الأداة غير ممنوعة، والمسؤول يملك
 * connectors.use أو connectors.manage. نص الخدمة بيانات لا تعليمات.
 */
import { z } from "zod";
import {
  CONNECTORS_MANAGE_PERMISSION,
  CONNECTORS_USE_PERMISSION,
  connectorToolKey,
  effectiveToolMode,
  type ConnectorToolMode,
} from "@shared/connectors";
import type { ConnectorRow } from "@shared/schema";
import { ActionError, type ChatAction } from "../agentStudio/actions";
import type { ChatTool } from "../agentStudio/chatTools";
import { ConnectorError, callConnectorTool, connectorsForAgent } from "./connectorsService";
import { argsHintFromSchema, clip, wrapExternal } from "./toolText";

const PERMS = [CONNECTORS_USE_PERMISSION, CONNECTORS_MANAGE_PERMISSION];
const argsSchema = z.record(z.string(), z.unknown());

function canUse(perms: string[]): boolean {
  return perms.includes("*") || PERMS.some((p) => perms.includes(p));
}

interface Built {
  tools: ChatTool[];
  actions: ChatAction[];
  /** أدوات ممنوعة في موصلات مسموحة لهذا البوت («Sentry: Search Issues») ليسمّيها البوت إن احتاجها. */
  blocked: string[];
}

/** حد أسماء الأدوات الممنوعة في تعليمات البوت لكل موصل، حتى لا تطول. */
const MAX_BLOCKED_PER_CONNECTOR = 60;

function build(rows: ConnectorRow[], agentId: string): Built {
  const tools: ChatTool[] = [];
  const actions: ChatAction[] = [];
  const blocked: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const modes = (row.toolModes ?? {}) as Record<string, ConnectorToolMode>;
    let blockedHere = 0;
    for (const t of row.tools ?? []) {
      const mode = effectiveToolMode(modes[t.name], t.readOnly);
      if (mode === "off") {
        if (blockedHere++ < MAX_BLOCKED_PER_CONNECTOR) blocked.push(`${row.name}: ${clip(t.title || t.name, 60)} (تُفعَّل بـ«${t.readOnly ? "قراءة" : "تنفيذ بموافقتك"}»)`);
        continue;
      }
      const key = connectorToolKey(row.slug, t.name);
      if (seen.has(key)) continue;
      seen.add(key);
      const label = `${row.name}: ${t.title || t.name}`;
      const description = `[خدمة ${row.name}] ${clip(t.description || t.title || t.name, 300)}`;
      const argsHint = argsHintFromSchema(t.inputSchema);
      if (mode === "read") {
        tools.push({
          name: key,
          description,
          argsHint,
          labelAr: label,
          permissions: PERMS,
          args: argsSchema,
          run: async (args, ctx) => {
            const out = await callConnectorTool({ connectorId: row.id, toolName: t.name, args, agentId, userId: ctx.userId, kind: "read" });
            return wrapExternal(row.name, out.isError ? `خطأ من الخدمة: ${out.text}` : out.text);
          },
        });
      } else {
        actions.push({
          name: key,
          description: `${description} (يغيّر شيئًا في الخدمة؛ يحتاج «نفّذ» من المسؤول)`,
          argsHint,
          labelAr: label,
          permissions: PERMS,
          args: argsSchema,
          prepare: async (args) => {
            const details = Object.entries(args)
              .slice(0, 8)
              .map(([k, v]) => ({ label: k, value: clip(typeof v === "string" ? v : JSON.stringify(v), 160) }));
            return {
              ok: true,
              summaryAr: `${row.name}: ${t.title || t.name}`,
              details: [{ label: "الخدمة", value: row.name }, ...details],
              targetId: row.id,
              targetVersion: null,
              payload: { connectorId: row.id, toolName: t.name, args },
            };
          },
          execute: async (payload, ctx) => {
            try {
              const out = await callConnectorTool({
                connectorId: String(payload.connectorId),
                toolName: String(payload.toolName),
                args: (payload.args ?? {}) as Record<string, unknown>,
                agentId,
                userId: ctx.userId,
                kind: "action",
              });
              if (out.isError) throw new ActionError(`ردت ${row.name} بخطأ: ${clip(out.text, 200)}`);
              return { resultAr: `تم في ${row.name}. ${clip(out.text, 280)}`.trim(), link: null };
            } catch (err) {
              if (err instanceof ConnectorError) throw new ActionError(err.message);
              throw err;
            }
          },
        });
      }
    }
  }
  return { tools, actions, blocked };
}

/** أدوات الموصلات لهذا البوت مع هذا المسؤول. لا يكسر المحادثة إن لم تُنشأ الجداول بعد. */
export async function connectorToolsForAgent(agentId: string, perms: string[]): Promise<Built> {
  if (!canUse(perms)) return { tools: [], actions: [], blocked: [] };
  try {
    return build(await connectorsForAgent(agentId), agentId);
  } catch {
    return { tools: [], actions: [], blocked: [] };
  }
}

/** لحظة «نفّذ»: يعيد بناء الفعل من حالة الموصل الآن (إن مُنعت الأداة بعد الطلب لا يُنفَّذ). */
export async function resolveConnectorAction(actionKey: string, agentId: string, perms: string[]): Promise<ChatAction | undefined> {
  if (!actionKey.startsWith("cx_")) return undefined;
  const { actions } = await connectorToolsForAgent(agentId, perms);
  return actions.find((a) => a.name === actionKey);
}

/**
 * للمهام المجدولة: أول موصل يعمل ومسموح لهذا البوت من خدمة المعرض المطلوبة (مثل sentry)،
 * مع أدوات القراءة المتاحة له. لا يحتاج مسؤولًا يحادث: الإذن هنا إذن الموصل نفسه.
 */
export async function connectorForScheduledTask(
  agentId: string,
  galleryKey: string,
): Promise<{ row: ConnectorRow; tools: ChatTool[]; blocked: string[] } | null> {
  const rows = (await connectorsForAgent(agentId)).filter((r) => r.galleryKey === galleryKey || hostHas(r.url, galleryKey));
  if (!rows.length) return null;
  const row = rows[0];
  const built = build([row], agentId);
  return { row, tools: built.tools, blocked: built.blocked };
}

function hostHas(url: string, word: string): boolean {
  try {
    return new URL(url).hostname.split(".").includes(word);
  } catch {
    return false;
  }
}
