import { z } from "zod";
import { opinionTicketStatuses } from "./schema";
import {
  STAFF_OPINION_TITLE_MAX,
  STAFF_OPINION_TITLE_MIN,
  normalizeOpinionTitle,
} from "./staffOpinionTitle";

export const BOT_DESK_BASE_PATH = "/api/internal/bot-desk" as const;
export const BOT_DESK_AUDIT_CHANNEL = "bot-desk-api" as const;

export const BOT_DESK_AUTHOR_KINDS = [
  "reporter",
  "opinion_author",
  "angle_writer",
  "other",
  "all",
] as const;

export const BOT_DESK_SOCIAL_PROPOSAL_KINDS = ["author", "agency", "all"] as const;
export type BotDeskSocialProposalKind = (typeof BOT_DESK_SOCIAL_PROPOSAL_KINDS)[number];

const unreadFilterSchema = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((val) => val === true || val === "true" || val === "1")
  .optional();

export const botDeskTicketsQuerySchema = z.object({
  status: z.enum(opinionTicketStatuses).optional(),
  authorKind: z.enum(BOT_DESK_AUTHOR_KINDS).optional(),
  unread: unreadFilterSchema,
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const botDeskTicketReplySchema = z
  .object({
    message: z.string().trim().min(1, "نص الرسالة مطلوب").max(10_000, "الرسالة طويلة جداً"),
    parentMessageId: z.string().trim().min(1).max(128).nullish(),
  })
  .strict();

export const botDeskTicketStatusSchema = z
  .object({
    status: z.enum(opinionTicketStatuses),
  })
  .strict();

export const botDeskSocialPendingQuerySchema = z.object({
  kind: z.enum(BOT_DESK_SOCIAL_PROPOSAL_KINDS).default("all"),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const botDeskSocialRejectSchema = z
  .object({
    reason: z.string().trim().max(1000, "السبب طويل جداً").nullish(),
  })
  .strict();

export const botDeskSocialPublishSchema = z.object({}).strict();

/** حذف تغريدة منشورة من X: سبب اختياري يُحفظ في السجل. */
export const botDeskTweetDeleteSchema = z
  .object({ reason: z.string().trim().max(300).nullish() })
  .strict();

/**
 * تغريدة يطلبها المحرر من «نشر سبق» لخبر منشور، أو تغريدة حرة بلا خبر (نص المحرر
 * وروابطه داخله). تُنشر أو تُحال للمكتب حسب صلاحيته.
 */
const editorTweetTarget = {
  articleId: z.string().trim().min(1).max(128).optional(),
  /** رابط الخبر العام على sabq.org بديلاً عن المعرّف. */
  articleUrl: z.string().trim().min(1).max(2048).optional(),
  includeLink: z.boolean().default(true),
  includeImage: z.boolean().default(true),
  /** صور يرفعها المحرر بدل صورة الخبر (حتى 4). وجودها يتجاوز includeImage. */
  imageUrls: z.array(z.string().trim().url().max(2048)).max(4, "الصور 4 كحد أقصى").optional(),
  /** مصدر النص كما في نموذج الويب: عنوان الخبر، نص المحرر، أو نص مولَّد. */
  textSource: z.enum(["title", "custom", "ai"]).optional(),
  /**
   * فيديو واحد بدل الصور (رابط عام بعد رفعه عبر video-upload-url). يتجاوز
   * includeImage، ولا يجتمع مع imageUrls. ينشر عبر وسيلة Publer فقط.
   */
  videoUrl: z.string().trim().url().max(2048).optional(),
  /**
   * موعد النشر (ISO مع المنطقة الزمنية). غيابه = الآن. صاحب
   * social_publish.schedule تُجدول تغريدته؛ غيره يذهب مقترحه للمكتب بهذا الموعد.
   */
  scheduledAt: z
    .string()
    .datetime({ offset: true, message: "صيغة وقت الجدولة غير صالحة (ISO مع المنطقة الزمنية)" })
    .optional(),
};
/** خبر (معرّف أو رابط) أو نص حر: غياب الخبر = تغريدة حرة بنص المحرر وحده. */
const hasEditorTweetTarget = (v: { articleId?: string; articleUrl?: string; text?: string }) =>
  Boolean(v.articleId || v.articleUrl || v.text?.trim());
const hasOneMediaKind = (v: { videoUrl?: string; imageUrls?: string[] }) =>
  !(v.videoUrl && v.imageUrls && v.imageUrls.length > 0);

export const botDeskEditorTweetSchema = z
  .object({
    ...editorTweetTarget,
    text: z.string().trim().min(1, "نص التغريدة مطلوب").max(25_000, "النص طويل جداً"),
  })
  .strict()
  .refine(hasEditorTweetTarget, { message: "معرّف الخبر أو رابطه أو نص التغريدة مطلوب" })
  .refine(hasOneMediaKind, { message: "اختر فيديو واحدًا أو صورًا، لا الاثنين" });

/** معاينة بلا كتابة: النص اختياري (غيابه = عنوان الخبر). */
export const botDeskEditorTweetPreviewSchema = z
  .object({
    ...editorTweetTarget,
    text: z.string().trim().max(25_000, "النص طويل جداً").optional(),
  })
  .strict()
  .refine(hasEditorTweetTarget, { message: "معرّف الخبر أو رابطه أو نص التغريدة مطلوب" })
  .refine(hasOneMediaKind, { message: "اختر فيديو واحدًا أو صورًا، لا الاثنين" });

export const botDeskSocialScheduleSchema = z
  .object({
    scheduledAt: z
      .string()
      .datetime({ offset: true, message: "صيغة وقت الجدولة غير صالحة (ISO مع المنطقة الزمنية)" }),
  })
  .strict();

/**
 * PATCH /api/internal/bot-desk/social/posts/:id — تعديل نص مقترح النشر الاجتماعي
 * (مسودة أو مجدول) قبل نشره. النص وحده؛ الرابط والصورة والموعد والحالة كما هي.
 */
export const botDeskSocialEditSchema = z
  .object({
    text: z.string().trim().min(1, "نص المنشور مطلوب").max(25_000, "النص طويل جداً"),
  })
  .strict();

/**
 * PATCH /api/internal/bot-desk/opinion/drafts/:id — تعديل نص مقال الرأي و/أو عنوانه
 * (مسودة بانتظار المكتب أو مجدول). لا يغيّر الحالة ولا الموعد. حقل واحد على الأقل.
 * العنوان بقواعد تعديل العنوان في تطبيق الديسك؛ النص بحدود Bot Drafts نفسها.
 */
export const botDeskOpinionEditSchema = z
  .object({
    title: z
      .string()
      .transform(normalizeOpinionTitle)
      .pipe(
        z
          .string()
          .min(STAFF_OPINION_TITLE_MIN, `العنوان قصير جداً (${STAFF_OPINION_TITLE_MIN} أحرف على الأقل)`)
          .max(STAFF_OPINION_TITLE_MAX, `العنوان طويل جداً (${STAFF_OPINION_TITLE_MAX} حرفاً على الأكثر)`),
      )
      .optional(),
    content: z
      .string()
      .trim()
      .min(20, "النص قصير جداً")
      .max(300_000, "النص يتجاوز الحد المسموح")
      .optional(),
    /** html أو text؛ إن غاب يُكتشف من وجود وسوم (مثل Bot Drafts). */
    contentFormat: z.enum(["html", "text"]).optional(),
  })
  .strict()
  .refine((value) => value.title !== undefined || value.content !== undefined, {
    message: "أرسل content أو title (واحد على الأقل)",
  })
  .refine((value) => value.contentFormat === undefined || value.content !== undefined, {
    message: "contentFormat يحتاج content",
  });

export type BotDeskTicketsQuery = z.infer<typeof botDeskTicketsQuerySchema>;
export type BotDeskTicketReplyInput = z.infer<typeof botDeskTicketReplySchema>;
export type BotDeskTicketStatusInput = z.infer<typeof botDeskTicketStatusSchema>;
/**
 * POST /api/internal/bot-desk/opinion/drafts/:id/image — توليد صورة مقال الرأي
 * أو إعادة توليدها (مسودة بانتظار المكتب أو مجدول) دون تغيير الحالة أو الموعد.
 * force=true يعيد التوليد وإن كانت للمقال صورة.
 */
export const botDeskOpinionImageSchema = z
  .object({ force: z.boolean().optional() })
  .strict();

export type BotDeskOpinionImageInput = z.infer<typeof botDeskOpinionImageSchema>;

/** حالة آخر توليد صورة لمقال رأي (system_settings: staff_app.opinion_image:<id>). */
export interface BotDeskOpinionImageJob {
  articleId: string;
  status: "running" | "done" | "failed";
  /** waiting_for_slot: صورة أخرى للحساب نفسه قيد التوليد؛ generating: التوليد جارٍ. */
  step: "waiting_for_slot" | "generating" | "saving" | null;
  force: boolean;
  startedAt: string;
  finishedAt: string | null;
  imageUrl: string | null;
  previousImageUrl: string | null;
  message: string | null;
}

export type BotDeskSocialPendingQuery = z.infer<typeof botDeskSocialPendingQuerySchema>;
export type BotDeskSocialRejectInput = z.infer<typeof botDeskSocialRejectSchema>;
export type BotDeskSocialScheduleInput = z.infer<typeof botDeskSocialScheduleSchema>;
export type BotDeskSocialEditInput = z.infer<typeof botDeskSocialEditSchema>;
export type BotDeskOpinionEditInput = z.infer<typeof botDeskOpinionEditSchema>;

export type BotDeskErrorCode =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation_error"
  | "ticket_closed"
  | "conflict"
  | "rate_limited"
  | "publish_failed"
  | "social_disabled"
  | "video_unavailable"
  | "content_duty_not_ready"
  | "duty_alerts_not_ready"
  | "server_error";

export interface BotDeskErrorBody {
  code: BotDeskErrorCode;
  message: string;
  details?: unknown;
  post?: unknown;
}
