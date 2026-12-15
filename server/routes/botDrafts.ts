import { botDraftImageInput } from "../services/mcp/botDraftImageInput";
import { bridgeBotIdentity } from "../services/mcp/botApiIdentity";
// ----------------------------------------------------------------------------
// «مسودات البوتات» — Bot Drafts API (HTTP فقط؛ البيانات في botDraftsService)
//
// POST  /api/internal/bot-drafts        إنشاء مسودة عربية (status=draft دائماً)
// POST  /api/internal/bot-drafts/images رفع صورة غلاف إلى R2 / media.sabq.org (forceR2)
// GET   /api/internal/bot-drafts/by-public-id/:publicId  خبر منشور من رابطه العام /article/<x>
// GET   /api/internal/bot-drafts/:id    حالة المسودة + معرّفها + رابط التحرير (أو أي خبر منشور، قراءة)
// PATCH /api/internal/bot-drafts/:id    تحديث مسودة بوت (draft) أو أي خبر منشور
// POST  /api/internal/bot-drafts/:id/regenerate-extras  إعادة توليد الموجز والكلمات وSEO
// PATCH /api/internal/bot-drafts/:id/ready     draft → ready_to_publish (لا نشر)
// POST  /api/internal/bot-drafts/:id/publish  نشر فوري لجسم فارغ
// POST  /api/internal/bot-drafts/:id/schedule جدولة بجسم { publishAt }
// PATCH /api/internal/bot-drafts/:id/schedule تغيير موعد مادة مجدولة
// DELETE /api/internal/bot-drafts/:id/schedule إلغاء الجدولة والعودة إلى draft
// POST  /api/internal/bot-drafts/:id/archive  أرشفة ناعمة لمادة منشورة (لا حذف نهائي)
// POST  /api/internal/bot-drafts/:id/restore  استعادة مادة مؤرشفة إلى draft (لا نشر)
// PATCH /api/internal/bot-drafts/:id/visibility مميز / عاجل / إخفاء الرئيسية
//
// المصادقة: Authorization: Bearer <token> من BOT_DRAFTS_API_TOKENS (لكل بوت اسم
// وتوكن). المسار تحت /api/internal/* فهو معفى من CSRF ومن محدد الكتابة العام
// (server/csrf.ts + server/index.ts) — لذلك له محدد خاص هنا بمفتاح اسم البوت.
// جسم الإنشاء والتحديث لا يكتب الحالة: الحقول الممنوعة تُرفض بـ 422.
// التوثيق: docs/systems/editorial/BOT_DRAFTS_API.md
// ----------------------------------------------------------------------------

import { Router, type NextFunction, type Request, type Response } from "express";
import { choicesFor, listPublisherChoices } from "../services/publisherOnBehalfService";
import { z } from "zod";
import { botNewsEditor } from "./botNewsEditor";
import rateLimit from "express-rate-limit";
import multer from "multer";
import {
  BOT_DRAFTS_BASE_PATH,
  BOT_DRAFTS_IMAGES_PATH,
  BOT_DRAFTS_IMAGE_FIELD,
  BOT_DRAFTS_IMAGE_MAX_BYTES,
  BOT_DRAFTS_IMAGE_MIME_TYPES,
  BOT_DRAFTS_IMAGE_PURPOSE,
  BOT_DRAFT_VISIBILITY_FIELDS,
  botDraftArchiveSchema,
  botDraftCreateSchema,
  botDraftPublishSchema,
  botDraftRegenerateExtrasSchema,
  botDraftVerdictSchema,
  botDraftReadySchema,
  botDraftRestoreSchema,
  botDraftScheduleSchema,
  botDraftUnscheduleSchema,
  botDraftUpdateSchema,
  botDraftVisibilitySchema,
  findForbiddenBotDraftFields,
  parseBotDraftPublishAt,
  type BotDraftErrorBody,
  type BotDraftImageUploadResponse,
} from "@shared/botDrafts";
import { isNewsImageR2DeliveryUrl, newsImageStorageService } from "../services/newsImageStorageService";
import { verifyImageMagicBytes } from "../utils/imageVerify";
import {
  BotDraftError,
  authenticateBotToken,
  assertPersonalCapability,
  createBotDraft,
  archiveBotDraft,
  findPublishedArticleByPublicId,
  getBotDraft,
  getBotDraftHistory,
  getBotDraftPublishOperation,
  isBotDraftsConfigured,
  markBotDraftReady,
  normalizeBotDraftPublicId,
  publishBotDraft,
  recordBotReviewerVerdict,
  regenerateBotDraftExtras,
  rescheduleBotDraft,
  restoreBotDraft,
  scheduleBotDraft,
  unscheduleBotDraft,
  updateBotDraft,
  updateBotDraftVisibility,
  type BotIdentity,
  botAllowedPublishers,
  setBotArticlePublisher,
  personalOwnershipWhere,
} from "../services/botDraftsService";
import { isLegacyNashr } from "../services/botEditorLegacyAudit";
import { NASHR_ACTION_CAPABILITY, isLegacyLifecycleBody, nashrArticleScope, runNashrAction } from "../services/botEditorLifecycle";
import { assertEditorCapability, blockProtectedWrite } from "../services/botEditorCapabilityGuard";

import { authenticatePublisherToken } from "../services/botPublisherTokenService";
import { getUserRoleNames, userHasPermission } from "../rbac";
import { canAccessBotDraftAdminReport, defaultBotDraftReportFilters, getBotDraftAdminReport, findBotDraftDuplicates } from "../services/botDraftReportingService";

const router = Router();
// Authentication failures are bounded too; internal routes bypass the global limiter.
router.use(BOT_DRAFTS_BASE_PATH, rateLimit({
  windowMs: 60_000, limit: () => Number(process.env.BOT_DRAFTS_FAILED_RATE_LIMIT) || 120, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false,
  validate: { xForwardedForHeader: false },
}));

type BotRequest = Request & { bot?: BotIdentity };

function sendError(res: Response, status: number, body: BotDraftErrorBody): void {
  res.status(status).json(body);
}

async function requireBotToken(req: BotRequest, res: Response, next: NextFunction) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    if ((req as Request & { sabqMcpBridge?: unknown }).sabqMcpBridge) {
      const resolved = await bridgeBotIdentity(req, "drafts");
      if ("code" in resolved) return res.status(403).json(resolved);
      req.bot = resolved.identity;
      return blockProtectedWrite(req, res, next);
    }
    const raw = /^Bearer\s+(.+)$/i.exec(req.headers.authorization?.trim() ?? "")?.[1]?.trim();
    if (raw?.startsWith("botpub_")) {
      const personal = await authenticatePublisherToken(raw);
      if (personal) {
        req.bot = { name: `publisher-${personal.userId}`, personal };
        return blockProtectedWrite(req, res, next);
      }
    } else {
      if (!isBotDraftsConfigured()) {
        return sendError(res, 503, { code: "not_configured", message: "واجهة مسودات البوتات غير مفعّلة على هذا الخادم" });
      }
      const legacy = authenticateBotToken(req.headers.authorization);
      if (legacy) { req.bot = legacy; return blockProtectedWrite(req, res, next); }
    }
    res.setHeader("WWW-Authenticate", 'Bearer realm="sabq-bot-drafts"');
    return sendError(res, 401, { code: "unauthorized", message: "توكن غير صالح أو منتهي أو ملغى" });
  } catch (error) {
    console.error("[BotDrafts] personal authentication unavailable");
    sendError(res, 503, { code: "server_error", message: "خدمة التحقق من الربط غير متاحة مؤقتًا" });
  }
}

async function mayViewPublishingReport(userId: string): Promise<boolean> {
  const [roles, audit] = await Promise.all([getUserRoleNames(userId), userHasPermission(userId, "system.view_audit")]);
  return canAccessBotDraftAdminReport(roles, audit);
}

async function requirePersonalBotAdmin(req: BotRequest, res: Response, next: NextFunction) {
  if (!req.bot?.personal) return sendError(res, 403, { code: "forbidden_action", message: "يتطلب هذا المسار توكن مستخدم شخصي" });
  try {
    assertPersonalCapability(req.bot, "read");
    if (!(await mayViewPublishingReport(req.bot.personal.userId))) {
      return sendError(res, 403, { code: "forbidden_action", message: "هذه الخدمة لمسؤول النظام فقط" });
    }
    next();
  } catch (error) { handleError(res, error, "admin-authorize"); }
}

function requirePersonalBotRead(req: BotRequest, res: Response, next: NextFunction) {
  try {
    if (!req.bot?.personal) return sendError(res, 403, { code: "forbidden_action", message: "يتطلب هذا المسار توكن مستخدم شخصي" });
    assertPersonalCapability(req.bot, "read");
    next();
  } catch (error) { handleError(res, error, "duplicate-authorize"); }
}

function requireUploadCapability(req: BotRequest, res: Response, next: NextFunction) {
  try { assertPersonalCapability(req.bot!, "upload"); next(); }
  catch (error) { handleError(res, error, "upload-authorize"); }
}

// محدد خاص بالبوتات: المسار معفى من محدد الكتابة العام (Railway egress واحد).
const botWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  // يُقرأ عند كل طلب حتى يمكن ضبطه في الاختبارات والبيئات دون إعادة تحميل الوحدة.
  limit: () => Number(process.env.BOT_DRAFTS_WRITE_RATE_LIMIT) || 30,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false, ip: false, keyGeneratorIpFallback: false },
  keyGenerator: (req) => `bot-drafts:${(req as BotRequest).bot?.name ?? "anonymous"}`,
  skip: (req) => req.method === "GET" || req.method === "HEAD",
  handler: (_req, res) =>
    sendError(res, 429, { code: "rate_limited", message: "تجاوزت حد الكتابة للدقيقة — أعد المحاولة بعد قليل" }),
});

// توليد الملحقات نداءا ذكاء اصطناعي لكل طلب: سقف أضيق من محدد الكتابة.
const botExtrasLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: () => Number(process.env.BOT_DRAFTS_EXTRAS_RATE_LIMIT) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  validate: { xForwardedForHeader: false, ip: false, keyGeneratorIpFallback: false },
  keyGenerator: (req) => `bot-drafts-extras:${(req as BotRequest).bot?.name ?? "anonymous"}`,
  handler: (_req, res) =>
    sendError(res, 429, { code: "rate_limited", message: "تجاوزت حد توليد الملحقات للدقيقة — أعد المحاولة بعد قليل" }),
});

function rejectForbiddenFields(req: Request, res: Response, next: NextFunction) {
  rejectListedFields(findForbiddenBotDraftFields(req.body), res, next);
}

/** مسار الظهور يسمح بحقول اللوحة الثلاثة ويرفض بقية قائمة المنع (status، الإسناد، …). */
function rejectNonVisibilityForbiddenFields(req: Request, res: Response, next: NextFunction) {
  const allowed = new Set<string>(BOT_DRAFT_VISIBILITY_FIELDS);
  const forbidden = findForbiddenBotDraftFields(req.body).filter((field) => !allowed.has(field));
  rejectListedFields(forbidden, res, next);
}

function rejectListedFields(forbidden: string[], res: Response, next: NextFunction) {
  if (forbidden.length > 0) {
    return sendError(res, 422, {
      code: "forbidden_fields",
      message: "هذه الحقول ليست من صلاحيات البوت — الحالة والنشر والإسناد من اللوحة فقط",
      details: { fields: forbidden },
    });
  }
  next();
}

function handleError(res: Response, error: unknown, action: string): void {
  if (error instanceof BotDraftError) {
    return sendError(res, error.httpStatus, { code: error.code, message: error.message, details: error.details });
  }
  console.error(`[BotDrafts] ${action} failed:`, error);
  sendError(res, 500, { code: "server_error", message: "خطأ داخلي" });
}

function requestContext(req: Request) {
  return { ip: req.ip, userAgent: (req as Request & { sabqMcpBridge?: unknown }).sabqMcpBridge ? "MCP bridge" : req.get("user-agent") };
}

async function forNashr(req: BotRequest, res: Response, action: Parameters<typeof runNashrAction>[1], label: string): Promise<boolean> {
  if (!req.bot || !isLegacyNashr(req.bot)) return false;
  try { assertEditorCapability(NASHR_ACTION_CAPABILITY[action]); } catch (error) { handleError(res, error, label); return true; }
  if (isLegacyLifecycleBody(action, req.body ?? {})) {
    if (await nashrArticleScope("ar", req.params.id) !== "other") return false;
    sendError(res, 422, { code: "validation_error", message: "updateReason و expectedUpdatedAt مطلوبان للمواد التي لم ينشئها البوت" });
    return true;
  }
  try {
    res.json(await runNashrAction("ar", action, req.params.id, req.body ?? {}));
  } catch (error) {
    handleError(res, error, label);
  }
  return true;
}

const botImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: BOT_DRAFTS_IMAGE_MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    if ((BOT_DRAFTS_IMAGE_MIME_TYPES as readonly string[]).includes(file.mimetype.toLowerCase())) {
      cb(null, true);
      return;
    }
    cb(new Error("نوع الملف غير مسموح. الأنواع المسموحة: JPEG, PNG, WEBP, GIF"));
  },
});

function parseBotImageUpload(req: Request, res: Response, next: NextFunction) {
  botImageUpload.single(BOT_DRAFTS_IMAGE_FIELD)(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      return sendError(res, 400, {
        code: "file_too_large",
        message: "الملف كبير جداً. الحد الأقصى 10MB",
      });
    }
    if (error instanceof multer.MulterError && error.code === "LIMIT_UNEXPECTED_FILE") {
      return sendError(res, 400, {
        code: "validation_error",
        message: `اسم الحقل يجب أن يكون ${BOT_DRAFTS_IMAGE_FIELD}`,
      });
    }
    const message = error instanceof Error ? error.message : "تعذّر قراءة الملف المرفوع";
    return sendError(res, 400, { code: "invalid_image", message });
  });
}

function recoverUploadFilename(originalName: string | undefined): string {
  const raw = originalName?.trim() || "image";
  const recovered = /[À-ÿ]/.test(raw) ? Buffer.from(raw, "latin1").toString("utf8") : raw;
  return recovered.replace(/[/\\]/g, "").slice(0, 180) || "image";
}

async function isAllowedBotDraftImage(buffer: Buffer, claimedMime: string): Promise<boolean> {
  const mime = claimedMime.toLowerCase();
  if (mime === "image/gif") {
    const header = buffer.subarray(0, 6).toString("ascii");
    return header === "GIF87a" || header === "GIF89a";
  }
  const verify = await verifyImageMagicBytes(buffer, mime);
  return verify.ok;
}

router.post(
  BOT_DRAFTS_BASE_PATH,
  requireBotToken,
  botWriteLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    const parsed = botDraftCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, { code: "validation_error", message: "بيانات المسودة غير صالحة", details: parsed.error.flatten() });
    }
    try {
      const draft = await createBotDraft(req.bot!, parsed.data, requestContext(req));
      res.status(201).json(draft);
    } catch (error) {
      handleError(res, error, "create");
    }
  },
);

const handleBotImage = async (req: BotRequest, res: Response) => {
    const file = req.file;
    if (!file) {
      return sendError(res, 400, {
        code: "validation_error",
        message: `لم يتم اختيار ملف. الحقل المطلوب: ${BOT_DRAFTS_IMAGE_FIELD}`,
      });
    }

    const allowed = await isAllowedBotDraftImage(file.buffer, file.mimetype);
    if (!allowed) {
      return sendError(res, 400, {
        code: "invalid_image",
        message: "الملف ليس صورة صالحة (JPEG/PNG/WEBP/GIF)",
      });
    }

    if (!newsImageStorageService.isR2Configured()) {
      return sendError(res, 503, {
        code: "storage_unavailable",
        message: "تخزين R2 لصور الأخبار غير متاح حالياً",
      });
    }

    const filename = recoverUploadFilename(file.originalname);
    try {
      const result = await newsImageStorageService.upload({
        buffer: file.buffer,
        filename,
        mimeType: file.mimetype,
        purpose: BOT_DRAFTS_IMAGE_PURPOSE,
        metadata: { source: "bot-drafts", bot: req.bot!.name },
        rolloutKey: `bot-drafts:${req.bot!.name}:${filename}:${file.size}`,
        forceR2: true,
      });
      if (
        !result.success ||
        result.provider !== "r2" ||
        !isNewsImageR2DeliveryUrl(result.deliveryUrl)
      ) {
        return sendError(res, 502, { code: "upload_failed", message: "تعذّر رفع الصورة إلى R2" });
      }
      const body: BotDraftImageUploadResponse = {
        deliveryUrl: result.deliveryUrl,
        imageId: result.imageId ?? null,
        filename: result.filename ?? filename,
        provider: result.provider ?? null,
        thumbnailUrl: result.thumbnailUrl ?? null,
        width: result.width ?? null,
        height: result.height ?? null,
        purpose: BOT_DRAFTS_IMAGE_PURPOSE,
      };
      res.status(201).json(body);
    } catch (error) {
      handleError(res, error, "upload-image");
    }
  };

router.post(BOT_DRAFTS_IMAGES_PATH, requireBotToken, botWriteLimiter, requireUploadCapability, parseBotImageUpload, handleBotImage);
router.post(BOT_DRAFTS_IMAGES_PATH + "/from-url", requireBotToken, botWriteLimiter, requireUploadCapability, botDraftImageInput, handleBotImage);
router.post(BOT_DRAFTS_IMAGES_PATH + "/inline", requireBotToken, botWriteLimiter, requireUploadCapability, botDraftImageInput, handleBotImage);

router.get(`${BOT_DRAFTS_BASE_PATH}/me`, requireBotToken, async (req: BotRequest, res: Response) => {
  const principal = req.bot?.personal;
  if (!principal) return sendError(res, 403, { code: "forbidden_action", message: "يتطلب الربط توكن مستخدم شخصي" });
  res.json({
    user: { id: principal.userId, email: principal.email, name: principal.name },
    tokenId: principal.tokenId, expiresAt: principal.expiresAt, capabilities: principal.capabilities,
  });
});

// «لمن هذا الخبر؟»: الناشرون المسموحون لصاحب التوكن الشخصي (نفس قائمة محرر اللوحة)،
// وكل الناشرين للبوتات المشتركة المسموحة (grok-bot وnashr-sabq افتراضيًا).
router.get(`${BOT_DRAFTS_BASE_PATH}/publishers`, requireBotToken, async (req: BotRequest, res: Response) => {
  try {
    const principal = req.bot?.personal;
    if (principal) {
      const choices = await listPublisherChoices(principal.userId);
      // Reporting access is independent of permission to move an already published story.
      const canViewReport = principal.capabilities.includes("read") &&
        await mayViewPublishingReport(principal.userId).catch(() => false);
      return res.json({ ...choices, canViewReport });
    }
    const allowed = await botAllowedPublishers(req.bot!);
    if (!allowed) return sendError(res, 403, { code: "forbidden_action", message: "هذا البوت لا يملك اختيار الناشر" });
    res.json(await choicesFor(allowed));
  } catch (error) {
    handleError(res, error, "publishers");
  }
});

const reportStatus = z.enum(["draft", "ready_to_publish", "scheduled", "published", "archived"]);
const reportDate = z.string().datetime({ offset: true });
const reportQuery = z.object({
  from: reportDate.optional(), to: reportDate.optional(), agencyId: z.string().trim().min(1).max(128).optional(), editorId: z.string().trim().min(1).max(128).optional(),
  status: reportStatus.optional(), limit: z.coerce.number().int().min(1).max(100).optional(), offset: z.coerce.number().int().min(0).max(10000).optional(),
}).strict();

router.get(`${BOT_DRAFTS_BASE_PATH}/admin/report`, requireBotToken, requirePersonalBotAdmin, async (req: BotRequest, res: Response) => {
  const parsed = reportQuery.safeParse(req.query);
  if (!parsed.success) return sendError(res, 400, { code: "validation_error", message: "فلاتر التقرير غير صالحة" });
  try {
    const defaults = defaultBotDraftReportFilters();
    res.json(await getBotDraftAdminReport({ from: parsed.data.from ? new Date(parsed.data.from) : defaults.from, to: parsed.data.to ? new Date(parsed.data.to) : defaults.to, agencyId: parsed.data.agencyId, editorId: parsed.data.editorId, status: parsed.data.status, limit: parsed.data.limit, offset: parsed.data.offset }));
  } catch (cause) {
    console.error("[BotDrafts] admin report failed", cause);
    sendError(res, 500, { code: "server_error", message: "تعذر قراءة تقرير نشر سبق" });
  }
});

const duplicateBody = z.object({
  title: z.string().trim().min(3).max(300), from: reportDate.optional(), to: reportDate.optional(), agencyId: z.string().trim().min(1).max(128).optional(), excludeId: z.string().trim().min(1).max(128).optional(), limit: z.coerce.number().int().min(1).max(20).optional(),
}).strict();

router.post(`${BOT_DRAFTS_BASE_PATH}/duplicates`, requireBotToken, requirePersonalBotRead, async (req: BotRequest, res: Response) => {
  const parsed = duplicateBody.safeParse(req.body ?? {});
  if (!parsed.success) return sendError(res, 400, { code: "validation_error", message: "العنوان وفلاتر التكرار غير صالحة" });
  try {
    const defaults = defaultBotDraftReportFilters();
    const personal = req.bot!.personal!;
    const now = new Date();
    const isAdmin = await mayViewPublishingReport(personal.userId);
    const items = await findBotDraftDuplicates({ title: parsed.data.title, from: parsed.data.from ? new Date(parsed.data.from) : defaults.from, to: parsed.data.to ? new Date(parsed.data.to) : new Date(now.getTime() + 30 * 86_400_000), agencyId: parsed.data.agencyId, excludeId: parsed.data.excludeId, limit: parsed.data.limit }, isAdmin ? "admin" : "personal", isAdmin ? undefined : personalOwnershipWhere(req.bot));
    res.json({ schemaVersion: 1, scope: isAdmin ? "admin" : "personal", query: { title: parsed.data.title, from: parsed.data.from ?? defaults.from.toISOString(), to: parsed.data.to ?? new Date(now.getTime() + 30 * 86_400_000).toISOString() }, items: isAdmin ? items : items.map(({ agency: _agency, ...item }) => item) });
  } catch (cause) {
    console.error("[BotDrafts] duplicate check failed", cause);
    sendError(res, 500, { code: "server_error", message: "تعذر فحص العناوين المتشابهة" });
  }
});

const publisherChangeSchema = z.object({ onBehalfPublisherId: z.string().trim().max(64).nullable() }).strict();

// تغيير ناشر مادة في أي حالة (مسودة، مجدولة، منشورة). المنشور يُنقل خصمه.
router.patch(
  `${BOT_DRAFTS_BASE_PATH}/:id/publisher`,
  requireBotToken,
  botWriteLimiter,
  async (req: BotRequest, res: Response) => {
    const parsed = publisherChangeSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "أرسل onBehalfPublisherId: معرّف الناشر، أو null لخبر سبق",
        details: parsed.error.flatten(),
      });
    }
    try {
      res.json(await setBotArticlePublisher(req.bot!, req.params.id, parsed.data.onBehalfPublisherId, requestContext(req)));
    } catch (error) {
      handleError(res, error, "publisher");
    }
  },
);

const HISTORY_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const HISTORY_MAX_IDS = 100;

router.get(`${BOT_DRAFTS_BASE_PATH}/history`, requireBotToken, async (req: BotRequest, res: Response) => {
  if (!req.bot?.personal) {
    return sendError(res, 403, { code: "forbidden_action", message: "يتطلب السجل توكن مستخدم شخصي" });
  }
  const rawIds = req.query.ids;
  if (typeof rawIds !== "string" || !rawIds.trim()) {
    return sendError(res, 400, { code: "validation_error", message: "ids مطلوب" });
  }
  const ids = [...new Set(rawIds.split(",").map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0 || ids.length > HISTORY_MAX_IDS || ids.some((id) => !HISTORY_ID_RE.test(id))) {
    return sendError(res, 400, { code: "validation_error", message: "ids يجب أن تكون حتى 100 معرّف صالح" });
  }
  try {
    const history = await getBotDraftHistory(ids, req.bot!);
    res.json(history);
  } catch (error) {
    handleError(res, error, "history");
  }
});

router.get(`${BOT_DRAFTS_BASE_PATH}/by-public-id/:publicId`, requireBotToken, async (req: BotRequest, res: Response) => {
  const publicId = normalizeBotDraftPublicId(req.params.publicId);
  if (!publicId) {
    return sendError(res, 400, { code: "validation_error", message: "publicId مطلوب وطوله حتى 300 حرف" });
  }
  try {
    const article = await findPublishedArticleByPublicId(publicId, req.bot!);
    if (!article) {
      return sendError(res, 404, { code: "not_found", message: "لا يوجد خبر منشور بهذا الرابط" });
    }
    res.json(article);
  } catch (error) {
    handleError(res, error, "by-public-id");
  }
});

router.use(BOT_DRAFTS_BASE_PATH, botNewsEditor("ar", requireBotToken, botWriteLimiter));

router.get(`${BOT_DRAFTS_BASE_PATH}/:id`, requireBotToken, async (req: BotRequest, res: Response) => {
  const includeContent = req.query.includeContent === undefined
    ? false
    : typeof req.query.includeContent === "string" && req.query.includeContent === "1";
  if (req.query.includeContent !== undefined && (typeof req.query.includeContent !== "string" || req.query.includeContent !== "1")) {
    return sendError(res, 400, { code: "validation_error", message: "includeContent يجب أن يكون 1" });
  }
  try {
    const draft = includeContent
      ? await getBotDraft(req.params.id, req.bot!, { includeContent: true })
      : await getBotDraft(req.params.id, req.bot!);
    if (!draft) {
      return sendError(res, 404, { code: "not_found", message: "المسودة غير موجودة" });
    }
    res.json(draft);
  } catch (error) {
    handleError(res, error, "get");
  }
});

router.patch(
  `${BOT_DRAFTS_BASE_PATH}/:id`,
  requireBotToken,
  botWriteLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    const parsed = botDraftUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, { code: "validation_error", message: "بيانات التحديث غير صالحة", details: parsed.error.flatten() });
    }
    try {
      const draft = await updateBotDraft(req.bot!, req.params.id, parsed.data, requestContext(req));
      res.json(draft);
    } catch (error) {
      handleError(res, error, "update");
    }
  },
);

router.post(
  `${BOT_DRAFTS_BASE_PATH}/:id/regenerate-extras`,
  requireBotToken,
  botWriteLimiter,
  botExtrasLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    const parsed = botDraftRegenerateExtrasSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "أرسل جسماً فارغاً أو fields من: summary، keywords، seo",
        details: parsed.error.flatten(),
      });
    }
    try {
      const result = await regenerateBotDraftExtras(req.bot!, req.params.id, parsed.data, requestContext(req));
      res.json(result);
    } catch (error) {
      handleError(res, error, "regenerate-extras");
    }
  },
);

router.patch(
  `${BOT_DRAFTS_BASE_PATH}/:id/ready`,
  requireBotToken,
  botWriteLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    if (await forNashr(req, res, "ready", "ready")) return;
    const parsed = botDraftReadySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "تعليم الجاهزية لا يقبل حقولاً — أرسل جسماً فارغاً",
        details: parsed.error.flatten(),
      });
    }
    try {
      const draft = await markBotDraftReady(req.bot!, req.params.id, requestContext(req));
      res.json(draft);
    } catch (error) {
      handleError(res, error, "ready");
    }
  },
);

router.post(
  `${BOT_DRAFTS_BASE_PATH}/:id/publish`,
  requireBotToken,
  botWriteLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    if (await forNashr(req, res, "publish", "publish")) return;
    const parsed = botDraftPublishSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "النشر الفوري لا يقبل حقولاً — أرسل جسماً فارغاً",
        details: parsed.error.flatten(),
      });
    }
    try {
      const draft = await publishBotDraft(req.bot!, req.params.id, requestContext(req), parsed.data);
      if (parsed.data.operationId && "status" in draft && draft.status === "processing") return res.status(202).json(draft);
      if (parsed.data.operationId && "status" in draft && draft.status === "failed") return res.status(422).json(draft);
      res.json(draft);
    } catch (error) {
      handleError(res, error, "publish");
    }
  },
);

router.get(
  `${BOT_DRAFTS_BASE_PATH}/:id/operations/:operationId`,
  requireBotToken,
  async (req: BotRequest, res: Response) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(req.params.operationId)) {
      return sendError(res, 400, { code: "validation_error", message: "operationId يجب أن يكون UUID صالحاً" });
    }
    try {
      const operation = await getBotDraftPublishOperation(req.bot!, req.params.id, req.params.operationId);
      res.json(operation);
    } catch (error) {
      handleError(res, error, "publish-operation");
    }
  },
);

router.post(
  `${BOT_DRAFTS_BASE_PATH}/:id/verdict`,
  requireBotToken,
  botWriteLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    if (req.bot?.personal) return sendError(res, 403, { code: "forbidden_action", message: "التوكن الشخصي مخصص لإدارة الأخبار، ولا يمنح صلاحية المدقق" });
    const parsed = botDraftVerdictSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "الحكم يحتاج verdict (ok أو minor أو major) وreviewerName",
        details: parsed.error.flatten(),
      });
    }
    try {
      const verdict = req.bot?.name === "nashr-sabq" && !req.bot.personal
        ? await recordBotReviewerVerdict(req.params.id, parsed.data, req.bot)
        : await recordBotReviewerVerdict(req.params.id, parsed.data);
      res.status(201).json(verdict);
    } catch (error) {
      handleError(res, error, "verdict");
    }
  },
);

router.post(
  `${BOT_DRAFTS_BASE_PATH}/:id/schedule`,
  requireBotToken,
  botWriteLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    if (await forNashr(req, res, "schedule", "schedule")) return;
    const parsed = botDraftScheduleSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "الجدولة تتطلب publishAt بصيغة ISO-8601 مع منطقة زمنية",
        details: parsed.error.flatten(),
      });
    }
    const when = parseBotDraftPublishAt(parsed.data.publishAt);
    if (!when.ok) {
      return sendError(res, 400, { code: "validation_error", message: when.message, details: when.details });
    }
    try {
      const draft = await scheduleBotDraft(req.bot!, req.params.id, when.publishAt, requestContext(req));
      res.json(draft);
    } catch (error) {
      handleError(res, error, "schedule");
    }
  },
);

router.patch(
  `${BOT_DRAFTS_BASE_PATH}/:id/schedule`,
  requireBotToken,
  botWriteLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    if (await forNashr(req, res, "reschedule", "reschedule")) return;
    const parsed = botDraftScheduleSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "تغيير الموعد يتطلب publishAt بصيغة ISO-8601 مع منطقة زمنية",
        details: parsed.error.flatten(),
      });
    }
    const when = parseBotDraftPublishAt(parsed.data.publishAt);
    if (!when.ok) {
      return sendError(res, 400, { code: "validation_error", message: when.message, details: when.details });
    }
    try {
      const draft = await rescheduleBotDraft(req.bot!, req.params.id, when.publishAt, requestContext(req));
      res.json(draft);
    } catch (error) {
      handleError(res, error, "reschedule");
    }
  },
);

router.delete(
  `${BOT_DRAFTS_BASE_PATH}/:id/schedule`,
  requireBotToken,
  botWriteLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    if (await forNashr(req, res, "unschedule", "unschedule")) return;
    const parsed = botDraftUnscheduleSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "إلغاء الجدولة لا يقبل حقولاً — أرسل جسماً فارغاً",
        details: parsed.error.flatten(),
      });
    }
    try {
      const draft = await unscheduleBotDraft(req.bot!, req.params.id, requestContext(req));
      res.json(draft);
    } catch (error) {
      handleError(res, error, "unschedule");
    }
  },
);

router.post(
  `${BOT_DRAFTS_BASE_PATH}/:id/archive`,
  requireBotToken,
  botWriteLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    const parsed = botDraftArchiveSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "الأرشفة تقبل reason اختيارياً فقط",
        details: parsed.error.flatten(),
      });
    }
    try {
      const draft = await archiveBotDraft(req.bot!, req.params.id, parsed.data, requestContext(req));
      res.json(draft);
    } catch (error) {
      handleError(res, error, "archive");
    }
  },
);

router.post(
  `${BOT_DRAFTS_BASE_PATH}/:id/restore`,
  requireBotToken,
  botWriteLimiter,
  rejectForbiddenFields,
  async (req: BotRequest, res: Response) => {
    const parsed = botDraftRestoreSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "الاستعادة لا تقبل حقولاً — أرسل جسماً فارغاً",
        details: parsed.error.flatten(),
      });
    }
    try {
      const draft = await restoreBotDraft(req.bot!, req.params.id, requestContext(req));
      res.json(draft);
    } catch (error) {
      handleError(res, error, "restore");
    }
  },
);

router.patch(
  `${BOT_DRAFTS_BASE_PATH}/:id/visibility`,
  requireBotToken,
  botWriteLimiter,
  rejectNonVisibilityForbiddenFields,
  async (req: BotRequest, res: Response) => {
    const parsed = botDraftVisibilitySchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return sendError(res, 400, {
        code: "validation_error",
        message: "أرسل isFeatured أو newsType أو hideFromHomepage",
        details: parsed.error.flatten(),
      });
    }
    try {
      const draft = await updateBotDraftVisibility(req.bot!, req.params.id, parsed.data, requestContext(req));
      res.json(draft);
    } catch (error) {
      handleError(res, error, "visibility");
    }
  },
);

// أفعال غير معروفة. المسارات الحقيقية مُسجَّلة أعلاه. DELETE على /:id يبقى 405.
router.all(`${BOT_DRAFTS_BASE_PATH}/:id/:action`, requireBotToken, (_req: Request, res: Response) => {
  sendError(res, 403, {
    code: "forbidden_action",
    message:
      "هذا الفعل غير متاح. النشر POST /publish، الجدولة POST /schedule، تغيير الموعد PATCH /schedule، إلغاء الجدولة DELETE /schedule، الأرشفة POST /archive، الاستعادة POST /restore، الظهور PATCH /visibility، الجاهزية PATCH /ready، الملحقات POST /regenerate-extras",
  });
});
router.all(`${BOT_DRAFTS_BASE_PATH}/:id`, requireBotToken, (_req: Request, res: Response) => {
  res.setHeader("Allow", "GET, PATCH");
  sendError(res, 405, {
    code: "forbidden_action",
    message: "المسموح: GET و PATCH. أرشفة المادة المنشورة عبر POST /archive ولا يوجد حذف نهائي (DELETE /:id مخصص لنشر سبق كأرشفة ناعمة بسبب إلزامي)",
  });
});

export default router;
