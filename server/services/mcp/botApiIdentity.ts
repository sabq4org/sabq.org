import type { Request } from "express";
import type { BotIdentity } from "../botDraftsService";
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
  if (api === "social") {
    // حساب إكس واحد للجريدة: الهوية المشتركة هنا فقط، ويضبطها إنسان من صفحة «صلاحيات البوتات».
    const name = bot.botApis?.social;
    if (!name) return { code: "not_configured_for_bot", message: "لم تُضبط هوية النشر الاجتماعي لهذا البوت" };
    if (!loadBotSocialTokens().some((entry) => entry.name === name)) return { code: "unknown_bot_identity", message: "اسم هوية البوت غير موجود في إعدادات الخادم" };
    return { identity: { name } };
  }
  // المسودات دائمًا بحساب البوت نفسه، فتسري عليه صلاحيات دوره. لا هوية «نشر سبق» المشتركة عبر الموصل.
  const personal = await principalForMcpBridgeRequest(req);
  if (!personal) return { code: "not_configured_for_bot", message: "حساب البوت غير متاح للنشر" };
  return { identity: { name: `publisher-${personal.userId}`, personal } };
}
