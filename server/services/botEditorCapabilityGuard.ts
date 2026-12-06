import type { NextFunction, Request, RequestHandler, Response } from "express";
import {
  isEditorCapabilityEnabled,
  isOpinionArticleType,
  isProtectedArticleId,
  type NashrEditorCapability,
} from "@shared/botEditorCapabilities";
import { BotDraftError, type BotIdentity } from "./botDraftsService";
import { runAsMcpEditorActor } from "./mcp/editorActor";

type GuardedRequest = Request & { bot?: BotIdentity };

/** هوية نشر سبق غير الشخصية: التوكن المسمّى nashr-sabq في BOT_DRAFTS_API_TOKENS. */
export function isNashrPrincipal(bot: BotIdentity | null | undefined): boolean {
  return bot?.name === "nashr-sabq" && !bot.personal;
}

const DISABLED_MESSAGE = "هذه القدرة معطّلة مؤقتاً من إعدادات الخادم";

/** يرمي 403 إن عُطّلت القدرة بمفتاح الإيقاف السريع. للخدمات التي تُستدعى بعد المصادقة. */
export function assertEditorCapability(capability: NashrEditorCapability): void {
  if (!isEditorCapabilityEnabled(capability)) {
    throw new BotDraftError(403, "capability_disabled", DISABLED_MESSAGE, { capability });
  }
}

/**
 * صلاحية الدور المطلوبة لكل قدرة حين يستعملها حساب بوت عبر الموصل (MCP).
 * المسارات الحصرية كانت تثق بتوكن نشر سبق وحده؛ لحساب البوت يُفحص دوره هنا لكل مسار،
 * فوق منح الموصل في صفحة «صلاحيات البوتات». article.push غير مدرجة: التنبيه يبقى لنشر سبق.
 */
export const MCP_EDITOR_CAPABILITY_PERMISSIONS: Partial<Record<NashrEditorCapability, readonly string[]>> = {
  "article.read": ["articles.view"],
  "article.revision": ["articles.edit_any"],
  // الترجمة تنشر المادة الإنجليزية مباشرة، فتتطلب صلاحية النشر أيضًا.
  "article.translate": ["articles.edit_any", "articles.publish"],
  "article.unpublish": ["articles.unpublish"],
  "media.search": ["media.view"],
  "media.delete": ["media.delete"],
  "image.generate": ["articles.generate_images"],
  "image.generate_gpt": ["articles.generate_images"],
  "image.edit": ["articles.generate_images"],
  // توليد الغلاف يحفظ الصورة على المادة، فهو تحرير أيضًا.
  "image.cover": ["articles.generate_images", "articles.edit_any"],
  "ai.titles": ["articles.ai_generate"],
  "ai.proofread": ["articles.ai_generate"],
  "ai.compare_headlines": ["articles.ai_generate"],
  "opinion.read": ["opinion.view"],
  "opinion.edit": ["opinion.edit_any"],
  "opinion.edit_published": ["opinion.edit_any"],
  "opinion.image": ["opinion.edit_any"],
  "opinion.lifecycle": ["opinion.publish"],
};

type PermissionCheck = (userId: string, code: string) => Promise<boolean>;
let permissionCheck: PermissionCheck = async (userId, code) => {
  const { userHasPermission } = await import("../rbac");
  return userHasPermission(userId, code as Parameters<typeof userHasPermission>[1]);
};
/** للاختبارات فقط. */
export function _setPermissionCheckForTests(fn: PermissionCheck) { permissionCheck = fn; }

/** طلب جسر موصل تحقق منه setupAuth (رمز لمرة واحدة) ويحمل هوية حساب البوت الشخصية. */
function mcpBridgePersonal(req: GuardedRequest) {
  const bridged = (req as GuardedRequest & { sabqMcpBridge?: { userId: string } }).sabqMcpBridge;
  const personal = req.bot?.personal;
  return bridged && personal && personal.userId === bridged.userId ? personal : null;
}

/**
 * يحرس مساراً بقدرة. غير nashr: المسار المخصّص يعطي 403، والمسار المشترك
 * (shared) يمرّر للمعالج القديم عبر next("router") كما كان.
 * استثناء: حساب بوت عبر الموصل يدخل المسار المخصّص إن سمح دوره بالقدرة (لا التوكن الشخصي المباشر).
 */
export function requireEditorCap(capability: NashrEditorCapability, options: { shared?: boolean } = {}): RequestHandler {
  return async (req: GuardedRequest, res: Response, next: NextFunction) => {
    if (!isNashrPrincipal(req.bot)) {
      if (options.shared) return next("router");
      const personal = mcpBridgePersonal(req);
      const required = MCP_EDITOR_CAPABILITY_PERMISSIONS[capability];
      if (!personal || !required) {
        return res.status(403).json({ code: "forbidden_action", message: "هذه العملية مخصصة لبوت نشر سبق" });
      }
      if (!isEditorCapabilityEnabled(capability)) {
        return res.status(403).json({ code: "capability_disabled", message: DISABLED_MESSAGE, details: { capability } });
      }
      try {
        for (const code of required) {
          if (!(await permissionCheck(personal.userId, code))) {
            return res.status(403).json({ code: "forbidden_action", message: "دور حساب البوت لا يسمح بهذه العملية", details: { capability, required: code } });
          }
        }
      } catch {
        return res.status(503).json({ code: "server_error", message: "تعذّر التحقق من صلاحيات الحساب" });
      }
      return runAsMcpEditorActor({ userId: personal.userId, name: personal.name?.trim() || personal.label?.trim() || personal.userId }, () => next());
    }
    if (!isEditorCapabilityEnabled(capability)) {
      return res.status(403).json({ code: "capability_disabled", message: DISABLED_MESSAGE, details: { capability } });
    }
    return next();
  };
}

export const PROTECTED_ARTICLE_MESSAGE = "هذه المادة محمية من تعديل البوتات. الكتابة عليها من اللوحة فقط";

/** طبقة الخدمة: عمق دفاعي إضافي خلف حارس المسار. */
export function assertNotProtected(articleId: string): void {
  if (isProtectedArticleId(articleId)) {
    throw new BotDraftError(423, "protected_article", PROTECTED_ARTICLE_MESSAGE, { articleId });
  }
}

/**
 * يُستدعى من requireBotToken بعد ضبط req.bot: أي كتابة (غير GET/HEAD) على مادة
 * محمية ترجع 423 لكل هويات البوت (nashr وgrok-bot والشخصية). القراءة مسموحة.
 * محاولة الحجب تُسجَّل. (لا يصلح router.param: يعمل قبل المصادقة.)
 */
export async function blockProtectedWrite(req: GuardedRequest, res: Response, next: NextFunction) {
  const id = req.params?.id;
  if (!id || req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  if (!isProtectedArticleId(id)) return next();
  try {
    const { recordBotEditorOperation } = await import("./botEditorOperationsAudit");
    await recordBotEditorOperation({
      actorId: null,
      operation: "protected_write_blocked",
      outcome: "failed",
      metadata: { articleId: id, method: req.method, principal: req.bot?.name ?? "unknown" },
    });
  } catch {
    // السجل لا يعطّل الرفض.
  }
  return res.status(423).json({ code: "protected_article", message: PROTECTED_ARTICLE_MESSAGE });
}

const NEWS_TYPES = new Set(["news", "infographic"]);
const OPINION_STATE_OPERATIONS = new Set(["archive", "restore", "unpublish"]);

/**
 * نوع المادة المسموح لمحرر نشر سبق. الأخبار والإنفوجرافيك كما كانت. المقالات الرأيية (العربية فقط) تتطلب
 * القدرة opinion.lifecycle: analysis وcolumn بدورة الخبر كاملة، وopinion بالأرشفة والاستعادة وسحب النشر فقط
 * لأن تحريرها وجدولتها ونشرها تمر بمكتب الرأي (/opinion/drafts).
 */
export function assertNashrArticleType(language: "ar" | "en", articleType: unknown, operation: string): void {
  // تحرير مقال رأي «منشور» عبر PATCH /opinion/published/:id فقط (قدرة مستقلة قابلة للإيقاف).
  if (operation === "edit_published_opinion") {
    if (language === "ar" && articleType === "opinion") {
      assertEditorCapability("opinion.edit_published");
      return;
    }
    throw new BotDraftError(403, "forbidden_action", "هذا المسار لمقالات الرأي المنشورة فقط؛ بقية الأنواع تُحرَّر عبر PATCH /:id", { articleType, operation });
  }
  if (typeof articleType === "string" && NEWS_TYPES.has(articleType)) return;
  if (language === "ar" && isOpinionArticleType(articleType)) {
    assertEditorCapability("opinion.lifecycle");
    if (articleType === "opinion" && !OPINION_STATE_OPERATIONS.has(operation)) {
      throw new BotDraftError(403, "forbidden_action", "مقالات الرأي تُحرَّر وتُجدوَل وتُنشر عبر مسارات مكتب الرأي /opinion/drafts، والمنشور منها عبر PATCH /opinion/published/:id", { articleType, operation });
    }
    return;
  }
  throw new BotDraftError(403, "forbidden_action", "نوع المادة غير مدعوم");
}
