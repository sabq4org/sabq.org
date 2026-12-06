import type { Request } from "express";
import { parseBotDraftTokens, type BotIdentity } from "../botDraftsService";
import { loadBotSocialTokens, type BotSocialIdentity } from "../socialPublishing/botSocialLogic";
import { principalForMcpBridgeRequest } from "../botPublisherTokenService";
import { loadMcpPolicy } from "./store";

export type BridgeIdentityResult<T> = { identity: T } | { code: string; message: string };

/** Called only after setupAuth has consumed the method/path-bound bridge nonce. */
export async function bridgeBotIdentity(req: Request, api: "drafts"): Promise<BridgeIdentityResult<BotIdentity>>;
export async function bridgeBotIdentity(req: Request, api: "social"): Promise<BridgeIdentityResult<BotSocialIdentity>>;
export async function bridgeBotIdentity(req: Request, api: "drafts" | "social"): Promise<BridgeIdentityResult<BotIdentity | BotSocialIdentity>> {
  const bridge = (req as Request & { sabqMcpBridge?: { userId: string; botName: string } }).sabqMcpBridge;
  if (!bridge) return { code: "invalid_bridge", message: "هوية الجسر غير صالحة" };
  const policy = await loadMcpPolicy();
  const bot = policy.bots[bridge.userId];
  if (!policy.enabled || !bot || bot.disabled) return { code: "not_configured_for_bot", message: "البوت غير مفعّل في الموصل" };
  const name = bot.botApis?.[api];
  if (name) {
    const configured = api === "drafts" ? parseBotDraftTokens() : loadBotSocialTokens();
    if (!configured.some((entry) => entry.name === name)) return { code: "unknown_bot_identity", message: "اسم هوية البوت غير موجود في إعدادات الخادم" };
    return { identity: { name } };
  }
  if (api === "social") return { code: "not_configured_for_bot", message: "لم تُضبط هوية النشر الاجتماعي لهذا البوت" };
  const personal = await principalForMcpBridgeRequest(req);
  if (!personal) return { code: "not_configured_for_bot", message: "حساب البوت غير متاح للنشر" };
  return { identity: { name: `publisher-${personal.userId}`, personal } };
}
