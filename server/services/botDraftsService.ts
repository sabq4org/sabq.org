// ----------------------------------------------------------------------------
// خدمة «مسودات البوتات» — Bot Drafts (ADR-001: كل استعلامات Drizzle هنا)
//
// تُنشئ وتحدّث وتقرأ مسودات عربية لصالح بوت «نشر سبق» ومهندّس (Grok Bot).
// الإنشاء يبقى `draft`. البوت قد يعلّم الجاهزية، أو ينشر فوراً، أو يجدول.
// الإسناد يبقى حساب «صحيفة سبق» ولا يأتي من جسم الطلب.
// المصادقة: توكن Bearer لكل بوت من BOT_DRAFTS_API_TOKENS (name:token,…).
// التوثيق: docs/systems/editorial/BOT_DRAFTS_API.md
// ----------------------------------------------------------------------------

import crypto from "node:crypto";
import { isLegacyNashr, legacyArabicWrite, recordLegacyArabicAudit } from "./botEditorLegacyAudit";
import { and, eq, gt, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { draftLockBlocksUser, draftLockedMessage } from "@shared/draftLock";
import { db } from "../db";
import { articleEditLocks, articlePublishOperations, articles, categories, enArticles, users } from "@shared/schema";
import { SABQ_NEWSPAPER_ACCOUNT_ID } from "@shared/sabqNewspaper";
import { SYSTEM_ADMIN_TIER_ROLES } from "@shared/rbac-constants";
import { botDraftsPublisherDisplayName } from "@shared/staffNotifications";
import {
  BOT_DRAFT_BODY_IMAGE_LIMIT,
  BOT_DRAFT_EXTRAS,
  BOT_DRAFT_PUBLISHABLE_STATUSES,
  BOT_DRAFT_READY_STATUS,
  BOT_DRAFT_SOURCE,
  BOT_DRAFT_STATUS,
  findDisallowedPublishedContentFields,
  isBotDraftPublishableStatus,
  type BotDraftArchiveInput,
  type BotDraftCreateInput,
  type BotDraftErrorCode,
  type BotDraftExtra,
  type BotDraftRegenerateExtrasInput,
  type BotDraftRegenerateExtrasResponse,
  type BotDraftPublishOperationResponse,
  type BotDraftResponse,
  type BotDraftUpdateInput,
  type BotDraftVisibilityInput,
} from "@shared/botDrafts";
import { resolveUniqueArticleSlug } from "./articleSlugService";
import { arabicSlugFromTitle } from "@shared/arabicSlug";
import { logArticleEvent } from "./articleEventsService";
import { chargePublishInTx, publisherHasUsableCredit, PUBLISHER_NO_CREDITS_MESSAGE } from "./publisherCreditService";
import { allowedPublisherIds, assertCanChoosePublisher, assertPublisherUsable, changeArticlePublisher, PublisherChangeError } from "./publisherOnBehalfService";
import { recordArticleSave } from "./articleHistoryService";
import { matchesArticleVersion } from "./articleWriteVersion";
import {
  clearOtherBreakingArticles,
  clearOtherEnBreakingArticles,
  invalidateClearedBreakingArticles,
  isBreakingNewsType,
  runWithExclusiveBreaking,
  type ClearedBreakingArticle,
} from "./breakingNewsService";
import { generateEnglishSlug } from "../utils/slugTransliterator";
import { sanitizeArticleHtml } from "../utils/sanitizeArticleHtml";
import { cleanBotArticleHtml } from "../utils/botArticleHtml";
import { buildEditorialMetadataUpdate } from "../utils/editorialDatesSql";
import { logActivity, getUserRoleNames } from "../rbac";
import { memoryCache } from "../memoryCache";
import {
  maybePlanPublishedRevision,
  recordArticleRevision,
  botDraftUploadIssue,
  editorDisplayName,
  recordReviewerVerdict,
} from "./publishFirstService";

// ────────────────────────────────────────────────────────────────────
// أخطاء العقد
// ────────────────────────────────────────────────────────────────────

export class BotDraftError extends Error {
  constructor(
    public readonly httpStatus: number,
    public readonly code: BotDraftErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "BotDraftError";
  }
}

// ────────────────────────────────────────────────────────────────────
// التوكنات — BOT_DRAFTS_API_TOKENS="nashr-sabq:<secret>,grok-bot:<secret>"
// ────────────────────────────────────────────────────────────────────

export interface BotIdentity {
  /** اسم البوت كما في متغير البيئة — يُسجَّل في sourceMetadata وسجل الأحداث. */
  name: string;
  personal?: import("@shared/botPublisherTokens").BotPublisherPrincipal;
}

interface BotTokenEntry extends BotIdentity {
  tokenHash: Buffer;
}

const BOT_NAME_RE = /^[a-z0-9][a-z0-9_-]{1,39}$/;
const MIN_TOKEN_LENGTH = 32;

let cachedRaw: string | undefined;
let cachedEntries: BotTokenEntry[] = [];

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

/**
 * يحلّل BOT_DRAFTS_API_TOKENS إلى قائمة (اسم، تجزئة توكن). المدخلات غير الصالحة
 * تُتجاهل مع تحذير واحد لكل تغيير في قيمة المتغير — لا تُطبع قيم التوكنات أبداً.
 */
export function parseBotDraftTokens(raw: string | undefined = process.env.BOT_DRAFTS_API_TOKENS): BotIdentity[] {
  return loadEntries(raw).map((entry) => ({ name: entry.name }));
}

function loadEntries(raw: string | undefined): BotTokenEntry[] {
  if (raw === cachedRaw) return cachedEntries;
  const entries: BotTokenEntry[] = [];
  const seen = new Set<string>();
  for (const chunk of (raw ?? "").split(",")) {
    const item = chunk.trim();
    if (!item) continue;
    const separator = item.indexOf(":");
    if (separator <= 0) {
      console.warn("[BotDrafts] ignoring BOT_DRAFTS_API_TOKENS entry without name:token form");
      continue;
    }
    const name = item.slice(0, separator).trim().toLowerCase();
    const token = item.slice(separator + 1).trim();
    if (!BOT_NAME_RE.test(name)) {
      console.warn("[BotDrafts] ignoring BOT_DRAFTS_API_TOKENS entry with invalid bot name");
      continue;
    }
    if (token.length < MIN_TOKEN_LENGTH) {
      console.warn(`[BotDrafts] ignoring token for "${name}": shorter than ${MIN_TOKEN_LENGTH} chars`);
      continue;
    }
    if (seen.has(name)) {
      console.warn(`[BotDrafts] duplicate bot name "${name}" in BOT_DRAFTS_API_TOKENS — first entry wins`);
      continue;
    }
    seen.add(name);
    entries.push({ name, tokenHash: sha256(token) });
  }
  cachedRaw = raw;
  cachedEntries = entries;
  return entries;
}

export function isBotDraftsConfigured(): boolean {
  return loadEntries(process.env.BOT_DRAFTS_API_TOKENS).length > 0;
}

/**
 * يتحقق من ترويسة Authorization: Bearer <token> ويعيد هوية البوت أو null.
 * المقارنة ثابتة الزمن على تجزئة SHA-256 (أطوال متساوية دائماً)، وتفحص كل
 * المدخلات دون خروج مبكر حتى لا يكشف التوقيت أي البوتات طابق.
 */
export function authenticateBotToken(authorizationHeader: string | undefined): BotIdentity | null {
  if (!authorizationHeader || typeof authorizationHeader !== "string") return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  if (!match) return null;
  const provided = match[1].trim();
  if (provided.length < MIN_TOKEN_LENGTH) return null;
  const providedHash = sha256(provided);
  let matched: BotIdentity | null = null;
  for (const entry of loadEntries(process.env.BOT_DRAFTS_API_TOKENS)) {
    if (crypto.timingSafeEqual(providedHash, entry.tokenHash) && !matched) {
      matched = { name: entry.name };
    }
  }
  return matched;
}

// ────────────────────────────────────────────────────────────────────
// مساعدات نقية (قابلة للاختبار بلا قاعدة)
// ────────────────────────────────────────────────────────────────────

/** نفس منطق `client/src/lib/slug.ts` في لوحة التحكم — يحافظ على العربية. */
export function generateArabicSlug(text: string): string {
  return arabicSlugFromTitle(text);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function decodeHtmlAttr(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

const HTML_TAG_RE = /<\/?[a-z][^>]*>/i;

/**
 * شكل صورة المتن في محرر سبق (عقدة TipTap `image` / `ResizableImage`).
 * المحاذاة وسط والعرض 100% حتى تظهر تحت المتن لا كنص، وتُقرأ في المعاينة
 * والمحرر وصفحة الخبر من `img[src]` + `data-align` + `data-width`.
 */
const BODY_IMAGE_ALT = "صورة";
const BODY_IMAGE_CLASS = "sabq-article-image sabq-image--center";
const BODY_IMAGE_STYLE = "width: 100%; float: none; margin: 1.5rem auto; max-width: 100%; height: auto;";
const MEDIA_SABQ_HOST = "media.sabq.org";

export function canonicalHttpsImageUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed.startsWith("https://") || trimmed.length > 2000 || /\s/.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** وسم `<img>` مطابق لما يحفظه المحرر عند إدراج صورة في المتن. */
export function renderBotDraftBodyImage(src: string, alt = BODY_IMAGE_ALT): string {
  const safeAlt = alt.replace(/[\u0000-\u001F]/g, "").trim().slice(0, 200) || BODY_IMAGE_ALT;
  return (
    `<img src="${escapeHtml(src)}" alt="${escapeHtml(safeAlt)}"` +
    ` data-align="center" data-width="100%" class="${BODY_IMAGE_CLASS}" style="${BODY_IMAGE_STYLE}">`
  );
}

function readAttr(tag: string, name: string): string | null {
  const quoted = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
  if (quoted) return decodeHtmlAttr(quoted[1] ?? quoted[2] ?? "");
  const bare = tag.match(new RegExp(`\\b${name}\\s*=\\s*([^\\s>]+)`, "i"));
  return bare ? decodeHtmlAttr(bare[1]) : null;
}

type ImgTagEnd = { kind: "closed"; end: number } | { kind: "open"; resumeAt: number };

function findImgTagEnd(html: string, start: number): ImgTagEnd {
  let quote: '"' | "'" | null = null;
  for (let j = start + 4; j < html.length; j++) {
    const ch = html[j];
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === ">") return { kind: "closed", end: j };
    // وسم `<img` غير مغلق يبتلع المتن التالي داخل المحلّل (المعاينة وTipTap).
    if (ch === "<") return { kind: "open", resumeAt: j };
  }
  return { kind: "open", resumeAt: html.length };
}

/**
 * يمر على وسوم `<img>` فقط. الوسم غير المغلق يُحذف وتُستأنف القراءة عند الوسم
 * التالي حتى لا يختفي متن الخبر.
 */
function transformImgTags(html: string, onTag: (tag: string) => string): string {
  const lower = html.toLowerCase();
  let out = "";
  let i = 0;
  while (i < html.length) {
    const start = lower.indexOf("<img", i);
    if (start < 0) {
      out += html.slice(i);
      break;
    }
    const boundary = html[start + 4];
    if (boundary && /[a-z0-9]/i.test(boundary)) {
      out += html.slice(i, start + 4);
      i = start + 4;
      continue;
    }
    out += html.slice(i, start);
    const closed = findImgTagEnd(html, start);
    if (closed.kind === "open") {
      i = closed.resumeAt;
      continue;
    }
    out += onTag(html.slice(start, closed.end + 1));
    i = closed.end + 1;
  }
  return out;
}

function httpsSrcFromTag(tag: string): string | null {
  return canonicalHttpsImageUrl(readAttr(tag, "src") ?? "");
}

function rewriteImgTag(tag: string): string {
  const src = httpsSrcFromTag(tag);
  if (!src) return "";
  const alt = readAttr(tag, "alt")?.replace(/[\u0000-\u001F]/g, "").trim();
  return renderBotDraftBodyImage(src, alt || BODY_IMAGE_ALT);
}

/** روابط `src` لصور المتن https بالترتيب، بما فيها المكرر إن تكرر في HTML. */
export function extractBodyImageUrls(html: string | null | undefined): string[] {
  if (!html) return [];
  const urls: string[] = [];
  transformImgTags(html, (tag) => {
    const src = httpsSrcFromTag(tag);
    if (src) urls.push(src);
    return tag;
  });
  return urls;
}

/**
 * يلحق صور `imageUrls` أسفل المتن كعقد `img` مستقلة (لا ألبوم).
 * الرابط الموجود أصلاً في المتن لا يُكرَّر. HTML القائم لا يُعاد كتابته.
 */
export function appendBotDraftBodyImages(html: string, imageUrls: string[] | undefined): string {
  if (!imageUrls?.length) return html;
  const seen = new Set(extractBodyImageUrls(html));
  const blocks: string[] = [];
  for (const raw of imageUrls.slice(0, BOT_DRAFT_BODY_IMAGE_LIMIT)) {
    const src = canonicalHttpsImageUrl(raw);
    if (!src || seen.has(src)) continue;
    seen.add(src);
    blocks.push(renderBotDraftBodyImage(src));
  }
  if (!blocks.length) return html;
  const base = html.trimEnd();
  return base ? `${base}\n${blocks.join("\n")}` : blocks.join("\n");
}

/** فقرة نصية هي رابط media.sabq.org وحده — كانت تظهر كنص خام في المعاينة. */
function standaloneMediaImageUrl(paragraph: string): string | null {
  const trimmed = paragraph.trim();
  if (/\s/.test(trimmed)) return null;
  const src = canonicalHttpsImageUrl(trimmed);
  if (!src) return null;
  try {
    if (new URL(src).hostname !== MEDIA_SABQ_HOST) return null;
  } catch {
    return null;
  }
  return src;
}

/**
 * يحوّل النص الخام إلى فقرات `<p>` (فاصل الفقرة سطر فارغ). HTML يمر بتنقية
 * المحرر ثم تُعاد كتابة كل `<img src="https://…">` مغلق إلى شكل عقدة الصورة
 * في TipTap. `imageUrls` تُلحَق أسفل المتن. `format` يفرض التفسير، وإلا
 * يُكتشف تلقائياً من وجود وسوم.
 */
export function normalizeDraftContent(
  content: string,
  format?: "html" | "text",
  imageUrls?: string[],
  options: { rtl?: boolean } = {},
): string {
  const trimmed = (content ?? "").trim();
  const isHtml = format ? format === "html" : HTML_TAG_RE.test(trimmed);
  if (isHtml) {
    // فقرات فارغة و`text-align: right` لا تُحفظ من البوت (انظر utils/botArticleHtml). rtl=false للإنجليزية.
    const rewritten = transformImgTags(cleanBotArticleHtml(sanitizeArticleHtml(trimmed), options), rewriteImgTag);
    return appendBotDraftBodyImages(rewritten, imageUrls);
  }
  const paragraphs = trimmed
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => {
      const media = standaloneMediaImageUrl(paragraph);
      if (media) return renderBotDraftBodyImage(media);
      return `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`;
    });
  return appendBotDraftBodyImages(paragraphs.join("\n"), imageUrls);
}

function dashboardBaseUrl(): string {
  return (process.env.PUBLIC_SITE_URL || process.env.FRONTEND_URL || "https://sabq.org").replace(/\/+$/, "");
}

export function botDraftEditUrl(articleId: string): string {
  return `${dashboardBaseUrl()}/dashboard/articles/${articleId}/edit`;
}

export function botDraftPreviewUrl(articleId: string): string {
  return `${dashboardBaseUrl()}/dashboard/articles/${articleId}/preview`;
}

/**
 * الرابط العام الذي يفتحه القارئ. `englishSlug` هو المسار النهائي بعد تحويل
 * الرابط العربي 301 (slugRedirect + IndexNow). إن غاب يُستخدم `slug`.
 */
export function botDraftPublicUrl(
  englishSlug: string | null | undefined,
  slug: string | null | undefined,
): string | null {
  const canonical = (englishSlug || "").trim() || (slug || "").trim();
  if (!canonical) return null;
  return `${dashboardBaseUrl()}/article/${encodeURIComponent(canonical)}`;
}

function isoOrNull(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

type ArticleRow = typeof articles.$inferSelect;

/**
 * الحالات التي لا يُعدَّل محتواها من البوت.
 * `published` (أياً كان المصدر) مسموح في `PATCH /:id` ولا يمر من هنا.
 */
export function botDraftContentBlockedMessage(status: string): string {
  if (status === BOT_DRAFT_READY_STATUS) {
    return "المادة جاهزة للنشر ولا يمكن للبوت تعديلها بعد اعتماد المحرر";
  }
  return "المادة لم تعد مسودة ولا يمكن للبوت تعديلها";
}

/** انتقال الجاهزية مسموح من `draft` فقط. */
export function botDraftReadyBlockedMessage(status: string): string {
  if (status === BOT_DRAFT_READY_STATUS) {
    return "المادة جاهزة للنشر بالفعل ولا يمكن للبوت تعديلها";
  }
  return "المادة لم تعد مسودة ولا يمكن تعليمها جاهزة للنشر";
}

/** النشر والجدولة مسموحان من `draft` أو `ready_to_publish` فقط. */
export function botDraftPublishBlockedMessage(status: string): string {
  if (status === "published") return "المادة منشورة بالفعل";
  if (status === "scheduled") return "المادة مجدولة بالفعل";
  if (status === "archived") return "المادة مؤرشفة ولا يمكن نشرها أو جدولتها من البوت";
  return "المادة ليست مسودة أو جاهزة للنشر";
}

/**
 * صف ليس `source=bot` (أو غائب) يُخفى كـ 404. حالة غير قابلة للنشر → 409.
 * القفل يُفحص بعده في الخدمة.
 */
export function botDraftReleaseBlock(
  row: { source?: string | null; status: string } | null,
): { httpStatus: 404 | 409; code: "not_found" | "not_a_draft"; message: string; details?: { status: string } } | null {
  if (!row || row.source !== BOT_DRAFT_SOURCE) {
    return { httpStatus: 404, code: "not_found", message: "المسودة غير موجودة" };
  }
  if (!isBotDraftPublishableStatus(row.status)) {
    return {
      httpStatus: 409,
      code: "not_a_draft",
      message: botDraftPublishBlockedMessage(row.status),
      details: { status: row.status },
    };
  }
  return null;
}

/** نفس أعمدة أول نشر من محرر اللوحة: published + publishedAt + ترتيب الظهور. بلا إسناد. */
export interface BotDraftPublishUpdate {
  status: "published";
  publishType: "instant";
  publishedAt: Date;
  scheduledAt: null;
  updatedAt: Date;
  displayOrder: number;
}

export function buildBotDraftPublishUpdate(
  now: Date,
  existingPublishedAt: Date | string | null | undefined,
): BotDraftPublishUpdate {
  const parsed = existingPublishedAt ? new Date(existingPublishedAt) : now;
  return {
    status: "published",
    publishType: "instant",
    publishedAt: Number.isNaN(parsed.getTime()) ? now : parsed,
    scheduledAt: null,
    updatedAt: now,
    displayOrder: Math.floor(now.getTime() / 1000),
  };
}

/** يدخل صف `status=scheduled` الذي يلتقطه `publishScheduledArticles` بلا فحص صلاحيات لاحق. */
export interface BotDraftScheduleUpdate {
  status: "scheduled";
  publishType: "scheduled";
  scheduledAt: Date;
  updatedAt: Date;
}

export function buildBotDraftScheduleUpdate(publishAt: Date, now: Date): BotDraftScheduleUpdate {
  return {
    status: "scheduled",
    publishType: "scheduled",
    scheduledAt: publishAt,
    updatedAt: now,
  };
}

export type BotDraftLifecycleBlock = {
  httpStatus: 404 | 409;
  code: "not_found" | "not_published" | "not_scheduled" | "not_archived";
  message: string;
  details?: { status: string };
};

/** أرشفة الظهور والتحكم بهما لمادة `source=bot` المنشورة فقط. غيرها 404 أو 409. */
export function botDraftPublishedBlock(
  row: { source?: string | null; status: string } | null,
): BotDraftLifecycleBlock | null {
  if (!row || row.source !== BOT_DRAFT_SOURCE) {
    return { httpStatus: 404, code: "not_found", message: "المسودة غير موجودة" };
  }
  if (row.status !== "published") {
    return {
      httpStatus: 409,
      code: "not_published",
      message:
        row.status === "scheduled"
          ? "المادة مجدولة وليست منشورة. لتغيير الموعد PATCH /schedule ولإلغاء الجدولة DELETE /schedule"
          : "هذا الإجراء يعمل على مادة منشورة فقط",
      details: { status: row.status },
    };
  }
  return null;
}

/** تغيير موعد الجدولة أو إلغاؤها لمادة `source=bot` المجدولة فقط. */
export function botDraftScheduledBlock(
  row: { source?: string | null; status: string } | null,
): BotDraftLifecycleBlock | null {
  if (!row || row.source !== BOT_DRAFT_SOURCE) {
    return { httpStatus: 404, code: "not_found", message: "المسودة غير موجودة" };
  }
  if (row.status !== "scheduled") {
    return {
      httpStatus: 409,
      code: "not_scheduled",
      message:
        row.status === "published"
          ? "المادة منشورة وليست مجدولة. الأرشفة عبر POST /archive"
          : "تعديل الموعد أو إلغاء الجدولة يعمل على مادة مجدولة فقط",
      details: { status: row.status },
    };
  }
  return null;
}

/** استعادة مادة `source=bot` المؤرشفة فقط. غيرها 404 أو 409. */
export function botDraftArchivedBlock(
  row: { source?: string | null; status: string } | null,
): BotDraftLifecycleBlock | null {
  if (!row || row.source !== BOT_DRAFT_SOURCE) {
    return { httpStatus: 404, code: "not_found", message: "المسودة غير موجودة" };
  }
  if (row.status !== "archived") {
    return {
      httpStatus: 409,
      code: "not_archived",
      message: "الاستعادة تعمل على مادة مؤرشفة فقط",
      details: { status: row.status },
    };
  }
  return null;
}

/**
 * أرشفة ناعمة مثل `POST /api/admin/articles/:id/archive`:
 * `status=archived` و`reviewStatus=null`. الصف يبقى ويمكن للمحرر استعادته لمسودة.
 */
export function buildBotDraftArchiveUpdate(
  now: Date,
  reason?: string | null,
): { status: "archived"; reviewStatus: null; updatedAt: Date; reviewNotes?: string } {
  const note = typeof reason === "string" ? reason.trim().slice(0, 1000) : "";
  return {
    status: "archived",
    reviewStatus: null,
    updatedAt: now,
    ...(note ? { reviewNotes: note } : {}),
  };
}

/** يبقي `status=scheduled` ويبدّل `scheduledAt` فقط حتى يلتقط الكرون الموعد الجديد. */
export function buildBotDraftRescheduleUpdate(
  publishAt: Date,
  now: Date,
): { status: "scheduled"; publishType: "scheduled"; scheduledAt: Date; updatedAt: Date } {
  return {
    status: "scheduled",
    publishType: "scheduled",
    scheduledAt: publishAt,
    updatedAt: now,
  };
}

/**
 * إلغاء الجدولة: تعود `draft` قابلة للتعديل. لا حذف، و`scheduledAt` يُصفَّر
 * حتى لا يلتقطها `publishScheduledArticles`.
 */
export function buildBotDraftUnscheduleUpdate(now: Date): {
  status: "draft";
  publishType: "instant";
  scheduledAt: null;
  updatedAt: Date;
} {
  return {
    status: "draft",
    publishType: "instant",
    scheduledAt: null,
    updatedAt: now,
  };
}

/**
 * استعادة المؤرشف مثل `POST /api/admin/articles/:id/restore`: تعود `draft` دائمًا
 * ولو كانت منشورة قبل الأرشفة، فالنشر من جديد قرار صريح. `scheduledAt` يُصفَّر
 * حتى لا يلتقطها `publishScheduledArticles`.
 */
export function buildBotDraftRestoreUpdate(now: Date): {
  status: "draft";
  publishType: "instant";
  scheduledAt: null;
  updatedAt: Date;
} {
  return {
    status: "draft",
    publishType: "instant",
    scheduledAt: null,
    updatedAt: now,
  };
}

export type BotDraftContentEditBlock = {
  httpStatus: 404 | 409;
  code: "not_found" | "not_a_draft";
  message: string;
  details?: { status: string };
};

/**
 * من يجوز له تعديل المحتوى عبر `PATCH /:id` و`POST /:id/regenerate-extras`.
 * مسودة بوت: مسموح. أي خبر منشور، أياً كان مصدره (بوت أو محرر أو وكيل): مسموح.
 * أي صف آخر ليس للبوت (مسودة محرر، مجدول، مؤرشف…): 404 كما في بقية العقد.
 * مؤرشف/محذوف/مجدول/جاهز لصف البوت: 409 `not_a_draft`.
 */
export function botDraftContentEditBlock(
  row: { source?: string | null; status: string } | null,
): BotDraftContentEditBlock | null {
  if (!row) {
    return { httpStatus: 404, code: "not_found", message: "المسودة غير موجودة" };
  }
  if (row.status === "published") return null;
  if (row.source !== BOT_DRAFT_SOURCE) {
    return { httpStatus: 404, code: "not_found", message: "المسودة غير موجودة" };
  }
  if (row.status === BOT_DRAFT_STATUS) return null;
  return {
    httpStatus: 409,
    code: "not_a_draft",
    message: botDraftContentBlockedMessage(row.status),
    details: { status: row.status },
  };
}

/**
 * `true` لمسودة البوت ولأي خبر منشور (بوت أو غيره). الجاهزية والجدولة والأرشفة
 * ومسودات المحرر تبقى `false`.
 */
export function isBotContentEditable(row: { status: string; source?: string | null }): boolean {
  return row.status === "published" || (row.source === BOT_DRAFT_SOURCE && row.status === BOT_DRAFT_STATUS);
}

/**
 * أعمدة تعديل خبر منشور. لا يكتب `status` ولا `publishedAt` ولا `slug` ولا `englishSlug`
 * ولا الإسناد. `editorialModifiedAt` يُدمج ذرياً في `seo_metadata` عندما يتغير حقل
 * ظاهر للقارئ — نفس مساعد `storage.updateArticle` الذي يغذّي `dateModified`.
 * `excerpt` يزامن `aiSummary` ويمسح نقاط الموجز كما يفعل حفظ المحرر.
 * `imageUrls` تُلحق أسفل المتن الجديد إن أُرسل، وإلا أسفل المتن القائم، بلا تكرار.
 * `categoryId` يأتي من `options` بعد التحقق من التصنيف، لا من الجسم مباشرة.
 */
/** كتابة عمود أو تعبير SQL (دمج `editorialModifiedAt`) كما يقبلها `db.update().set()`. */
type ArticleColumnWrite = {
  [Key in keyof typeof articles.$inferInsert]?: (typeof articles.$inferInsert)[Key] | SQL;
};

export function buildPublishedBotContentPatch(
  existing: Pick<ArticleRow, "seo"> & Partial<Pick<ArticleRow, "content" | "categoryId">>,
  input: BotDraftUpdateInput,
  now: Date,
  options: { categoryId?: string } = {},
): ArticleColumnWrite {
  const patch: ArticleColumnWrite = { updatedAt: now };

  if (input.title !== undefined) patch.title = input.title;
  if (input.subtitle !== undefined) patch.subtitle = input.subtitle;
  if (input.content !== undefined) {
    patch.content = normalizeDraftContent(input.content, input.contentFormat, input.imageUrls);
  } else if (input.imageUrls !== undefined) {
    const appended = appendBotDraftBodyImages(existing.content ?? "", input.imageUrls);
    if (appended !== (existing.content ?? "")) patch.content = appended;
  }
  if (options.categoryId && options.categoryId !== existing.categoryId) {
    patch.categoryId = options.categoryId;
  }
  if (input.excerpt !== undefined) {
    const nextSummary = typeof input.excerpt === "string" ? input.excerpt.trim() || null : null;
    patch.excerpt = nextSummary;
    patch.aiSummary = nextSummary;
    patch.aiBullets = null;
    patch.aiBulletsGeneratedAt = null;
  }
  if (input.imageUrl !== undefined) patch.imageUrl = input.imageUrl;
  if (input.infographicBannerUrl !== undefined) patch.infographicBannerUrl = input.infographicBannerUrl;
  if (input.sourceUrl !== undefined) patch.sourceUrl = input.sourceUrl;
  if (input.keywords !== undefined) {
    patch.seo = { ...(existing.seo ?? {}), keywords: input.keywords };
  }
  const seoPatch = buildBotDraftSeoPatch(existing.seo, input);
  if (seoPatch) {
    patch.seo = {
      ...seoPatch,
      ...(input.keywords !== undefined ? { keywords: input.keywords } : {}),
    };
  }
  if (input.riskLabel !== undefined) patch.riskLabel = input.riskLabel;

  const editorialMetadata = buildEditorialMetadataUpdate(patch as Record<string, unknown>, now);
  if (editorialMetadata) patch.seoMetadata = editorialMetadata;

  const guarded = patch as Record<string, unknown>;
  delete guarded.status;
  delete guarded.publishedAt;
  delete guarded.slug;
  delete guarded.englishSlug;
  delete guarded.authorId;
  delete guarded.reporterId;
  delete guarded.scheduledAt;
  delete guarded.draftCreatedAt;
  delete guarded.correctedAt;
  delete guarded.verdictAt;
  return patch;
}

function publishedChangeLabels(input: BotDraftUpdateInput): string[] {
  const labels: string[] = [];
  if (input.title !== undefined) labels.push("العنوان");
  if (input.subtitle !== undefined) labels.push("العنوان الفرعي");
  if (input.content !== undefined || input.contentFormat !== undefined) labels.push("المحتوى");
  if (input.imageUrls !== undefined) labels.push("صور المتن");
  if (input.categoryId !== undefined || input.categorySlug !== undefined) labels.push("التصنيف");
  if (input.excerpt !== undefined) labels.push("الملخص");
  if (input.imageUrl !== undefined) labels.push("الصورة");
  if (input.infographicBannerUrl !== undefined) labels.push("بانر الإنفوجرافيك");
  if (input.sourceUrl !== undefined) labels.push("المصدر");
  if (input.keywords !== undefined) labels.push("الكلمات المفتاحية");
  if (input.seoTitle !== undefined) labels.push("عنوان SEO");
  if (input.seoDescription !== undefined) labels.push("وصف SEO");
  return labels;
}

/**
 * يكتب مفاتيح SEO التي يقرأها الموقع فعلياً (`articles.seo`).
 * غياب الحقل يبقي قيمته، وnull/النص الفارغ يمسحها، حتى لا يضيع keywords أو
 * أي مفاتيح SEO أخرى يملكها المحرر.
 */
export function buildBotDraftSeoPatch(
  existing: ArticleRow["seo"],
  input: Pick<BotDraftUpdateInput, "seoTitle" | "seoDescription">,
): NonNullable<ArticleRow["seo"]> | undefined {
  const hasTitle = input.seoTitle !== undefined;
  const hasDescription = input.seoDescription !== undefined;
  if (!hasTitle && !hasDescription) return undefined;

  const seo = { ...(existing ?? {}) } as NonNullable<ArticleRow["seo"]>;
  if (hasTitle) {
    if (input.seoTitle) seo.metaTitle = input.seoTitle;
    else delete seo.metaTitle;
  }
  if (hasDescription) {
    if (input.seoDescription) seo.metaDescription = input.seoDescription;
    else delete seo.metaDescription;
  }
  return seo;
}

function buildBotDraftCreateSeo(input: BotDraftCreateInput): NonNullable<ArticleRow["seo"]> | undefined {
  const seo: NonNullable<ArticleRow["seo"]> = {};
  if (input.keywords !== undefined) seo.keywords = input.keywords;
  if (input.seoTitle) seo.metaTitle = input.seoTitle;
  if (input.seoDescription) seo.metaDescription = input.seoDescription;
  return Object.keys(seo).length > 0 ? seo : undefined;
}

/** يكتب حقول الظهور التي أرسلها البوت فقط، بلا لمس للحالة أو الإسناد. */
export function buildBotDraftVisibilityUpdate(input: BotDraftVisibilityInput, now: Date): {
  updatedAt: Date;
  isFeatured?: boolean;
  newsType?: "breaking" | "regular";
  hideFromHomepage?: boolean;
} {
  return {
    updatedAt: now,
    ...(input.isFeatured !== undefined ? { isFeatured: input.isFeatured } : {}),
    ...(input.newsType !== undefined ? { newsType: input.newsType } : {}),
    ...(input.hideFromHomepage !== undefined ? { hideFromHomepage: input.hideFromHomepage } : {}),
  };
}

export function toBotDraftResponse(
  row: ArticleRow,
  categorySlug: string | null = null,
  options: { includeContent?: boolean } = {},
): BotDraftResponse {
  const meta = (row.sourceMetadata ?? {}) as NonNullable<ArticleRow["sourceMetadata"]>;
  return {
    id: row.id,
    status: row.status,
    updatable: isBotContentEditable(row),
    title: row.title,
    ...(options.includeContent ? { content: row.content, contentFormat: "html" as const } : {}),
    subtitle: row.subtitle ?? null,
    slug: row.slug,
    excerpt: row.excerpt ?? null,
    seoTitle: row.seo?.metaTitle ?? null,
    seoDescription: row.seo?.metaDescription ?? null,
    categoryId: row.categoryId ?? null,
    categorySlug,
    imageUrl: row.imageUrl ?? null,
    articleType: row.articleType || "news",
    infographicBannerUrl: row.infographicBannerUrl ?? null,
    bodyImageUrls: extractBodyImageUrls(row.content),
    sourceUrl: row.sourceUrl ?? null,
    keywords: Array.isArray(row.seo?.keywords) ? row.seo!.keywords! : [],
    source: row.source,
    riskLabel: row.riskLabel ?? null,
    draftCreatedAt: isoOrNull(row.draftCreatedAt) ?? row.createdAt.toISOString(),
    correctedAt: isoOrNull(row.correctedAt),
    isFeatured: row.isFeatured === true,
    newsType: row.newsType || "regular",
    hideFromHomepage: row.hideFromHomepage === true,
    bot: meta.bot ?? null,
    clientReference: meta.clientReference ?? null,
    notes: [meta.notes, meta.scheduleFailure?.reason].filter(Boolean).join("\n") || null,
    editUrl: botDraftEditUrl(row.id),
    previewUrl: botDraftPreviewUrl(row.id),
    publicUrl: botDraftPublicUrl(row.englishSlug, row.slug),
    publishedAt: isoOrNull(row.publishedAt),
    scheduledAt: isoOrNull(row.scheduledAt),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ────────────────────────────────────────────────────────────────────
// استعلامات مساعدة
// ────────────────────────────────────────────────────────────────────

/**
 * تصنيفات قابلة للإسناد لمسودة بوت.
 * الإنتاج يستخدم `visible` (GET /api/categories، الموبايل، edge SEO).
 * `active` قيمة تاريخية في الـ enum وليست منشورة للعامة، لكن نقبلها حتى لا
 * تُرفض تصنيفات قديمة إن وُجدت. `inactive` تُرفض.
 */
export function isAssignableBotCategoryStatus(status: string | null | undefined): boolean {
  return status === "visible" || status === "active";
}

async function resolveCategory(input: { categoryId?: string; categorySlug?: string }): Promise<{ id: string; slug: string } | null> {
  if (!input.categoryId && !input.categorySlug) return null;
  const condition = input.categoryId
    ? eq(categories.id, input.categoryId)
    : eq(categories.slug, input.categorySlug!);
  const [row] = await db
    .select({ id: categories.id, slug: categories.slug, status: categories.status })
    .from(categories)
    .where(condition)
    .limit(1);
  if (!row || !isAssignableBotCategoryStatus(row.status)) {
    const issue = await botDraftUploadIssue({
      categorySlug: input.categorySlug ?? null,
      categoryResolved: false,
      categoryProvided: true,
    });
    throw new BotDraftError(
      422,
      "category_not_found",
      issue?.message ?? "التصنيف غير موجود أو غير نشط",
      issue?.details ?? {
        categoryId: input.categoryId ?? null,
        categorySlug: input.categorySlug ?? null,
      },
    );
  }
  return { id: row.id, slug: row.slug };
}

async function assertBotSubtitle(subtitle: string | null | undefined): Promise<void> {
  if (subtitle == null || subtitle === "") return;
  const issue = await botDraftUploadIssue({
    subtitle,
    categoryResolved: true,
    categoryProvided: false,
  });
  if (issue) throw new BotDraftError(issue.httpStatus, issue.code, issue.message, issue.details);
}

async function categorySlugFor(categoryId: string | null): Promise<string | null> {
  if (!categoryId) return null;
  const [row] = await db.select({ slug: categories.slug }).from(categories).where(eq(categories.id, categoryId)).limit(1);
  return row?.slug ?? null;
}

/**
 * الحساب الذي تُسند إليه مسودات البوت (`authorId` إلزامي، و`reporterId` نفس الحساب).
 * الافتراضي حساب «صحيفة سبق» — نفس إسناد وكلاء البريد/الواتساب. يمكن تبديله عبر
 * BOT_DRAFTS_AUTHOR_USER_ID لحساب خدمة مخصص.
 */
export async function resolveBotAuthorId(): Promise<string> {
  const configured = (process.env.BOT_DRAFTS_AUTHOR_USER_ID || "").trim() || SABQ_NEWSPAPER_ACCOUNT_ID;
  const [row] = await db.select({ id: users.id, status: users.status }).from(users).where(eq(users.id, configured)).limit(1);
  if (!row || row.status !== "active") {
    throw new BotDraftError(503, "author_not_configured", "حساب إسناد مسودات البوت غير موجود أو غير نشط");
  }
  return row.id;
}

/** إسناد الخادم فقط: المؤلف والمراسل = نفس حساب «صحيفة سبق». البوت لا يرسلهما. */
export function attributionForBotDraftCreate(authorUserId: string): { authorId: string; reporterId: string } {
  return { authorId: authorUserId, reporterId: authorUserId };
}

/** مراسل المسودة فارغ — يُملأ بحساب الإسناد؛ اختيار المحرر لا يُستبدل. */
export function isMissingBotDraftReporter(existingReporterId: string | null | undefined): boolean {
  return existingReporterId == null || existingReporterId === "";
}

/**
 * عند التحديث: املأ المراسل فقط إن كان فارغاً. لا تستبدل اختيار محرر.
 * يعيد المعرّف المراد كتابته، أو undefined إن بقي الاختيار القائم.
 */
export function reporterIdForBotDraftUpdate(
  existingReporterId: string | null | undefined,
  authorUserId: string,
): string | undefined {
  return isMissingBotDraftReporter(existingReporterId) ? authorUserId : undefined;
}

/** Personal tokens never inherit the legacy service token's shared article scope. */
export function personalOwnershipWhere(bot?: BotIdentity): SQL | undefined {
  if (!bot?.personal) return undefined;
  return and(
    sql`${articles.sourceMetadata}->>'publisherUserId' = ${bot.personal.userId}`,
    bot.personal.publisherId
      ? eq(articles.publisherId, bot.personal.publisherId)
      // محرر سبق: خبر سبق، أو خبر ختمه بنفسه لناشر اختاره («لمن هذا الخبر؟»).
      : or(isNull(articles.publisherId), sql`${articles.sourceMetadata}->>'onBehalfPublisherId' = ${articles.publisherId}`),
  );
}

/** البوتات المشتركة التي تختار من كل الناشرين افتراضيًا. */
export const DEFAULT_PUBLISHER_CHOICE_BOTS = ["grok-bot", "nashr-sabq"] as const;

/** يضيف متغير البيئة أسماء إلى الافتراضيات، ولا يستبدلها. */
export function sharedBotsWithPublisherChoice(raw = process.env.BOT_DRAFTS_PUBLISHER_CHOICE_BOTS): Set<string> {
  const names = (raw ?? "").split(",").map((n) => n.trim()).filter(Boolean);
  return new Set([...DEFAULT_PUBLISHER_CHOICE_BOTS, ...names]);
}

/**
 * البوتات المشتركة المسموحة تختار من كل الناشرين، والتوكن الشخصي من قائمة صاحبه،
 * والبوتات المشتركة الأخرى لا تملك الاختيار (null).
 */
export async function botAllowedPublishers(bot: BotIdentity): Promise<"all" | Set<string> | null> {
  if (bot.personal) {
    if (bot.personal.publisherId) return null;
    return allowedPublisherIds(bot.personal.userId);
  }
  return sharedBotsWithPublisherChoice().has(bot.name) ? "all" : null;
}

/**
 * «لمن هذا الخبر؟»: undefined = لم يُرسل، null = خبر سبق، وإلا ناشر يتحقق
 * الخادم أنه مسموح لهذا البوت.
 */
async function resolveBotOnBehalfPublisher(bot: BotIdentity, requested: string | null | undefined): Promise<string | null | undefined> {
  if (requested === undefined) return undefined;
  if (bot.personal?.publisherId) {
    throw new BotDraftError(422, "validation_error", "حسابك مرتبط بوكالة، فأخبارك تُحسب لها تلقائيًا.");
  }
  const allowed = await botAllowedPublishers(bot);
  if (!allowed) throw new BotDraftError(403, "forbidden_action", "هذا البوت لا يملك اختيار الناشر");
  const id = requested?.trim() || null;
  if (!id) return null;
  const check = bot.personal ? await assertCanChoosePublisher(bot.personal.userId, id) : await assertPublisherUsable(id);
  if (!check.ok) throw new BotDraftError(check.httpStatus, check.httpStatus === 422 ? "validation_error" : "forbidden_action", check.message);
  return id;
}

/** قبل النشر أو الجدولة: الناشر الذي ختمه محرر سبق ما زال مسموحًا له وصالحًا. */
async function assertBotOnBehalfStillAllowed(bot: BotIdentity, row: { publisherId: string | null } | null | undefined): Promise<void> {
  if (!bot.personal || bot.personal.publisherId || !row?.publisherId) return;
  const check = await assertCanChoosePublisher(bot.personal.userId, row.publisherId);
  if (!check.ok) throw new BotDraftError(403, "forbidden_action", check.message);
}

export function assertPersonalCapability(bot: BotIdentity, capability: import("@shared/botPublisherTokens").BotPublisherCapability): void {
  if (bot.personal && !bot.personal.capabilities.includes(capability)) {
    throw new BotDraftError(403, "forbidden_action", "حسابك لا يملك صلاحية هذه العملية");
  }
}

/**
 * توكن الناشر الشخصي ينشر الأخبار بإسناد علني إلى حساب صحيفة سبق، لذلك لا
 * يطلب ترخيصاً مهنياً من مستخدم التوكن. يبقى الإعفاء محصوراً في خبر news
 * وبـ byline المؤسسة؛ legacy bot أو أي byline مخصص يمر من بوابة الترخيص القائمة.
 */
export function isPersonalBotNewspaperNews(
  bot: BotIdentity | null | undefined,
  row: Pick<ArticleRow, "articleType" | "authorId" | "reporterId">,
): boolean {
  if (!bot?.personal || (row.articleType !== "news" && row.articleType !== "infographic")) return false;
  return (row.reporterId || row.authorId) === SABQ_NEWSPAPER_ACCOUNT_ID;
}

async function findArticleById(articleId: string, bot?: BotIdentity): Promise<ArticleRow | null> {
  const [row] = await db.select().from(articles).where(and(eq(articles.id, articleId), personalOwnershipWhere(bot))).limit(1);
  return row ?? null;
}

async function findBotArticle(articleId: string, bot?: BotIdentity): Promise<ArticleRow | null> {
  const [row] = await db
    .select()
    .from(articles)
    .where(and(eq(articles.id, articleId), eq(articles.source, BOT_DRAFT_SOURCE), personalOwnershipWhere(bot)))
    .limit(1);
  return row ?? null;
}

/**
 * قفل يمنع البوت: قفل التحرير المؤقت لأي محرر، أو «قفل المسودات» الدائم
 * إلا إن كان صاحب القفل هو صاحب التوكن الشخصي نفسه.
 */
async function findActiveEditLock(
  articleId: string,
  bot?: BotIdentity,
  row?: Pick<ArticleRow, "status" | "draftLockedBy" | "draftLockedByName"> | null,
): Promise<{ userName: string; expiresAt: Date | null; draftLock?: true } | null> {
  // «قفل المسودات»: من صف المادة المحمّل أصلًا، فلا استعلام إضافي
  if (row && draftLockBlocksUser(row, bot?.personal?.userId)) {
    return { userName: row.draftLockedByName || "محرر", expiresAt: null, draftLock: true };
  }
  const [lock] = await db
    .select({ userName: articleEditLocks.userName, expiresAt: articleEditLocks.expiresAt })
    .from(articleEditLocks)
    .where(and(eq(articleEditLocks.articleId, articleId), gt(articleEditLocks.expiresAt, new Date())))
    .limit(1);
  return lock ?? null;
}

function invalidateAdminListCaches(): void {
  // نفس ما يفعله POST /api/admin/articles للمسودات: قوائم اللوحة فقط،
  // بلا purge للـ CDN لأن المسودة لا تصل للقرّاء.
  memoryCache.invalidatePattern("^articles:");
  memoryCache.invalidatePattern("^article:id:");
  memoryCache.invalidatePattern("^article:detail:");
}

export interface BotRequestContext {
  ip?: string;
  userAgent?: string;
}

type PublishOperationRow = typeof articlePublishOperations.$inferSelect;

function publishActorKey(bot: BotIdentity): string {
  return bot.personal ? `personal:${bot.personal.userId}` : `legacy:${bot.name}`;
}

// جسم النشر لم يعد يحمل حقولاً مؤثرة؛ البصمة الجديدة تطابق بصمة الجسم الفارغ القديمة.
// إيصال حُفظ قبل إلغاء بوابة الحساسية بجسم «تجاوز» يُقبل عند إعادة المحاولة بالمعرّف
// والحقول نفسها، حتى لا تتحول إعادة المحاولة عبر النشر إلى 409.
function fingerprintOf(sensitiveOverride: boolean, overrideReason: string | null): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify({ sensitiveOverride, overrideReason }))
    .digest("hex");
}

function publishBodyFingerprint(): string {
  return fingerprintOf(false, null);
}

function legacyOverrideFingerprint(options: { sensitiveOverride?: boolean; overrideReason?: string }): string | null {
  return options.sensitiveOverride === true ? fingerprintOf(true, options.overrideReason ?? "") : null;
}

function operationResponse(row: PublishOperationRow): BotDraftPublishOperationResponse {
  const result: BotDraftPublishOperationResponse = {
    operationId: row.operationId,
    articleId: row.articleId,
    action: "publish",
    status: row.status as BotDraftPublishOperationResponse["status"],
  };
  if (row.response && typeof row.response === "object") result.response = row.response as unknown as BotDraftResponse;
  if (row.error && typeof row.error === "object") {
    const { executionOutcome, ...safeError } = row.error as Record<string, unknown>;
    result.error = safeError as BotDraftPublishOperationResponse["error"];
    if (executionOutcome === "not_applied") result.executionOutcome = "not_applied";
  }
  return result;
}

async function claimPublishOperation(
  bot: BotIdentity,
  articleId: string,
  operationId: string,
  legacy: { sensitiveOverride?: boolean; overrideReason?: string } = {},
): Promise<{ claimed: boolean; row: PublishOperationRow }> {
  const actorKey = publishActorKey(bot);
  const bodyFingerprint = publishBodyFingerprint();
  const [created] = await db
    .insert(articlePublishOperations)
    .values({
      operationId,
      actorKey,
      articleId,
      bodyFingerprint,
      status: "processing",
      claimedAt: new Date(),
    })
    .onConflictDoNothing({ target: [articlePublishOperations.actorKey, articlePublishOperations.articleId, articlePublishOperations.operationId] })
    .returning();
  if (created) return { claimed: true, row: created };

  const [existing] = await db
    .select()
    .from(articlePublishOperations)
    .where(and(
      eq(articlePublishOperations.actorKey, actorKey),
      eq(articlePublishOperations.articleId, articleId),
      eq(articlePublishOperations.operationId, operationId),
    ))
    .limit(1);
  if (!existing) throw new BotDraftError(503, "server_error", "تعذر قراءة نتيجة عملية النشر");
  if (existing.bodyFingerprint !== bodyFingerprint && existing.bodyFingerprint !== legacyOverrideFingerprint(legacy)) {
    throw new BotDraftError(409, "operation_id_collision", "operationId مستخدم لطلب نشر مختلف");
  }
  return { claimed: false, row: existing };
}

async function markPublishOperationFailed(operationId: string, actorKey: string, articleId: string, error: BotDraftError): Promise<void> {
  await db
    .update(articlePublishOperations)
    .set({
      status: "failed",
      error: { code: error.code, message: error.message, details: error.details, executionOutcome: "not_applied" },
      completedAt: new Date(),
    })
    .where(and(
      eq(articlePublishOperations.operationId, operationId),
      eq(articlePublishOperations.actorKey, actorKey),
      eq(articlePublishOperations.articleId, articleId),
      eq(articlePublishOperations.status, "processing"),
    ));
}

async function ensurePublishReceiptPrivileges(tx: any, needsReceipt: boolean): Promise<void> {
  if (!needsReceipt) return;
  if (typeof tx.execute !== "function") return;
  const result = await tx.execute(sql`
    SELECT has_table_privilege(current_user, 'article_publish_operations', 'UPDATE') AS receipt_update
  `);
  const row = (result as any)?.[0] ?? (result as any)?.rows?.[0];
  if (!row || row.receipt_update !== true) {
    throw new BotDraftError(503, "server_error", "صلاحيات سجل النشر غير مكتملة — لم تُكتب المادة");
  }
}

// ────────────────────────────────────────────────────────────────────
// العمليات
// ────────────────────────────────────────────────────────────────────

/** مركز تنبيهات «مكتب سبق» + إشعار: مسودة بوت بانتظار قرار. مرة واحدة لكل مسودة، ولا يؤخّر الرد. */
function notifyDeskOfBotDraft(bot: BotIdentity, row: { id: string; title: string }): void {
  void import("./staffDeskEventsService")
    .then(({ recordBotNewsDraftEvent }) =>
      recordBotNewsDraftEvent({
        articleId: row.id,
        title: row.title,
        botName: bot.personal?.name?.trim() || bot.personal?.label?.trim() || botDraftsPublisherDisplayName(bot.name),
        actorUserId: bot.personal?.userId ?? null,
      }),
    )
    .catch((error) => console.error("[BotDrafts] desk draft event failed:", error));
}

export async function createBotDraft(
  bot: BotIdentity,
  input: BotDraftCreateInput,
  ctx: BotRequestContext = {},
): Promise<BotDraftResponse> {
  assertPersonalCapability(bot, "create");
  await assertBotSubtitle(input.subtitle);
  const { authorId, reporterId } = attributionForBotDraftCreate(await resolveBotAuthorId());
  const category = await resolveCategory(input);
  const slug = await resolveUniqueArticleSlug(generateArabicSlug(input.title) || `bot-${Date.now()}`);
  const now = new Date();
  const normalizedExcerpt = input.excerpt?.trim() || null;
  const onBehalfId = await resolveBotOnBehalfPublisher(bot, input.onBehalfPublisherId);
  const stampedPublisherId = bot.personal?.publisherId ?? onBehalfId ?? null;

  const create = async (executor: typeof db) => {
  const [created] = await executor
    .insert(articles)
    .values({
      title: input.title,
      subtitle: input.subtitle ?? null,
      slug,
      englishSlug: generateEnglishSlug(input.title),
      content: normalizeDraftContent(input.content, input.contentFormat, input.imageUrls),
      excerpt: normalizedExcerpt,
      ...(input.excerpt !== undefined
        ? {
            aiSummary: normalizedExcerpt,
            aiBullets: null,
            aiBulletsGeneratedAt: null,
          }
        : {}),
      imageUrl: input.imageUrl ?? null,
      categoryId: category?.id ?? null,
      authorId,
      reporterId,
      ...(bot.personal ? {
        submitterId: bot.personal.userId,
        publisherId: stampedPublisherId,
        isPublisherNews: Boolean(stampedPublisherId),
        publisherSubmittedAt: stampedPublisherId ? now : null,
      } : stampedPublisherId ? {
        // Grok بطلب المالك: الخبر لناشر اختاره.
        publisherId: stampedPublisherId,
        isPublisherNews: true,
        publisherSubmittedAt: now,
      } : {}),
      articleType: input.infographic ? "infographic" : "news",
      ...(input.infographic ? { infographicType: "image" } : {}),
      infographicBannerUrl: input.infographicBannerUrl ?? null,
      newsType: "regular",
      publishType: "instant",
      status: BOT_DRAFT_STATUS,
      reviewStatus: null,
      scheduledAt: null,
      publishedAt: null,
      source: BOT_DRAFT_SOURCE,
      sourceUrl: input.sourceUrl ?? null,
      riskLabel: input.riskLabel ?? null,
      draftCreatedAt: now,
      sourceMetadata: {
        type: "bot",
        bot: bot.name,
        ...(bot.personal ? {
          publisherUserId: bot.personal.userId,
          publisherTokenId: bot.personal.tokenId,
          publisherOwnerUserId: bot.personal.publisherOwnerUserId,
        } : {}),
        ...(onBehalfId ? { onBehalfPublisherId: onBehalfId } : {}),
        clientReference: input.clientReference,
        notes: input.notes ?? undefined,
        receivedAt: now.toISOString(),
      },
      seo: buildBotDraftCreateSeo(input),
      displayOrder: Math.floor(now.getTime() / 1000),
    })
    .returning();
  return created;
  };
  const row = isLegacyNashr(bot) ? await db.transaction(async tx => {
    const created = await create(tx as unknown as typeof db);
    await recordLegacyArabicAudit(tx, null, created, "created");
    return created;
  }) : await create(db);

  invalidateAdminListCaches();
  await recordEvent(row.id, authorId, "created", `أنشأ البوت «${bot.name}» مسودة`, bot, input.clientReference, ctx, row);
  console.log(`[BotDrafts] created draft ${row.id} by bot=${bot.name}`);
  // بوت لا ينشر بنفسه (توكن البيئة مثل قروك، أو توكن شخصي بلا صلاحية نشر): المسودة
  // تنتظر محرراً، فيُنبَّه المكتب الآن. من يملك النشر ينشر بعد لحظات ويصل إشعار النشر.
  if (!bot.personal || !bot.personal.capabilities.includes("publish")) {
    notifyDeskOfBotDraft(bot, row);
  }
  return toBotDraftResponse(row, category?.slug ?? null);
}

export async function getBotDraft(
  articleId: string,
  bot?: BotIdentity,
  options: { includeContent?: boolean } = {},
): Promise<BotDraftResponse | null> {
  if (bot) assertPersonalCapability(bot, "read");
  // صف البوت بأي حالة، وإلا أي خبر منشور (قراءة فقط؛ التعديل عبر PATCH). غيرهما 404.
  let row = await findBotArticle(articleId, bot);
  if (!row) {
    const any = await findArticleById(articleId, bot);
    row = any?.status === "published" ? any : null;
  }
  if (!row) return null;
  return toBotDraftResponse(row, await categorySlugFor(row.categoryId), options);
}

/** أقصى طول لمعرّف الرابط العام في `GET /by-public-id/:publicId`. */
export const BOT_DRAFT_PUBLIC_ID_MAX_LENGTH = 300;

export interface BotDraftPublicIdLookup {
  id: string;
  status: string;
  title: string;
  slug: string;
  englishSlug: string | null;
  source: string | null;
  categorySlug: string | null;
  publishedAt: string | null;
  updatedAt: string;
  publicUrl: string | null;
  updatable: boolean;
}

/**
 * يطبّع الجزء الأخير من `/article/<x>`: فك ترميز آمن (يبقي النص كما هو إن فشل
 * الفك) ثم قص الفراغات. يعيد null إن فرغ أو تجاوز الحد.
 */
export function normalizeBotDraftPublicId(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  // Express يفك ترميز :publicId مرة واحدة؛ لا نفكّه ثانية حتى لا يتلف slug فيه «%».
  const value = raw.trim();
  if (!value || value.length > BOT_DRAFT_PUBLIC_ID_MAX_LENGTH) return null;
  return value;
}

/**
 * يجد خبراً منشوراً من رابطه العام كما يحلّه `storage.getArticleBySlug`
 * (`slug = x OR english_slug = x`)، مع تفضيل تطابق `english_slug`.
 * التوكن الشخصي يبقى محصوراً في صفوفه.
 */
export async function findPublishedArticleByPublicId(
  publicId: string,
  bot?: BotIdentity,
): Promise<BotDraftPublicIdLookup | null> {
  if (bot) assertPersonalCapability(bot, "read");
  const rows = await db
    .select()
    .from(articles)
    .where(and(
      eq(articles.status, "published"),
      or(eq(articles.englishSlug, publicId), eq(articles.slug, publicId)),
      personalOwnershipWhere(bot),
    ))
    .orderBy(sql`CASE WHEN ${articles.englishSlug} = ${publicId} THEN 0 ELSE 1 END`)
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    title: row.title,
    slug: row.slug,
    englishSlug: row.englishSlug ?? null,
    source: row.source ?? null,
    categorySlug: await categorySlugFor(row.categoryId),
    publishedAt: isoOrNull(row.publishedAt),
    updatedAt: row.updatedAt.toISOString(),
    publicUrl: botDraftPublicUrl(row.englishSlug, row.slug),
    updatable: isBotContentEditable(row),
  };
}

export interface BotDraftHistoryItem {
  id: string;
  status: string;
  publishedAt: string | null;
  publisherName?: string | null;
}

export interface BotDraftHistoryResponse {
  items: BotDraftHistoryItem[];
  canViewPublisherNames: boolean;
}

/**
 * Reads the bounded history projection used by the personal publisher app.
 * Ownership is applied in SQL; a legacy service token cannot call this path.
 * Publisher names come only from the latest published audit event and are
 * selected after checking the current token user's system-admin roles.
 */
export async function getBotDraftHistory(
  ids: string[],
  bot: BotIdentity,
): Promise<BotDraftHistoryResponse> {
  if (!bot.personal) throw new BotDraftError(403, "forbidden_action", "يتطلب السجل توكن مستخدم شخصي");
  assertPersonalCapability(bot, "read");
  const rows = await db
    .select({ id: articles.id, status: articles.status, publishedAt: articles.publishedAt })
    .from(articles)
    .where(and(inArray(articles.id, ids), eq(articles.source, BOT_DRAFT_SOURCE), personalOwnershipWhere(bot)));
  const roles = await getUserRoleNames(bot.personal.userId);
  const canViewPublisherNames = roles.some((role) => SYSTEM_ADMIN_TIER_ROLES.includes(role.trim().toLowerCase()));
  const names = new Map<string, string>();
  const publishedOwnedIds = rows.filter((row) => row.status === "published").map((row) => row.id);
  if (canViewPublisherNames && publishedOwnedIds.length) {
    const events = await db.execute<{
      articleId: string;
      firstName: string | null;
      lastName: string | null;
    }>(sql`
      SELECT a.id AS "articleId",
             u.first_name AS "firstName",
             u.last_name AS "lastName"
      FROM articles a
      LEFT JOIN LATERAL (
        SELECT e.actor_id
        FROM article_events e
        WHERE e.article_id = a.id
          AND e.event_type = 'published'
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT 1
      ) latest_event ON TRUE
      LEFT JOIN users u ON u.id = latest_event.actor_id
      WHERE a.id IN (${sql.join(publishedOwnedIds.map((id) => sql`${id}`), sql`, `)})
    `);
    for (const event of events.rows) {
      const name = [event.firstName, event.lastName].filter(Boolean).join(" ").trim();
      if (name) names.set(event.articleId, name);
    }
  }
  return {
    canViewPublisherNames,
    items: rows.map((row) => ({
      id: row.id,
      status: row.status,
      publishedAt: row.status === "published" ? isoOrNull(row.publishedAt) : null,
      ...(canViewPublisherNames ? { publisherName: names.get(row.id) ?? null } : {}),
    })),
  };
}

/**
 * حارس نسخة داخلي (لا يأتي من جسم الطلب): الحفظ يُكتب فقط إن بقي `updatedAt`
 * كما قُرئ. يستعمله `regenerateBotDraftExtras` حتى لا يكتب ملحقات قديمة فوق
 * عنوان أو متن عُدّل أثناء التوليد.
 */
export interface BotDraftWriteGuard {
  expectedUpdatedAt: Date;
}

function botDraftChangedError(): BotDraftError {
  return new BotDraftError(409, "draft_changed", "تغيّرت المادة أثناء التوليد — لم يُحفظ شيء، أعد الطلب");
}

function sameArticleVersion(actual: Date | string | null | undefined, expected: Date): boolean {
  return actual != null && new Date(actual).getTime() === expected.getTime();
}

function botDraftVersionWhere(guard: BotDraftWriteGuard | undefined): SQL | undefined {
  return guard ? matchesArticleVersion(guard.expectedUpdatedAt) : undefined;
}

export async function updateBotDraft(
  bot: BotIdentity,
  articleId: string,
  input: BotDraftUpdateInput,
  ctx: BotRequestContext = {},
  guard?: BotDraftWriteGuard,
): Promise<BotDraftResponse> {
  assertPersonalCapability(bot, "edit");
  const existing = await findArticleById(articleId, bot);
  const block = botDraftContentEditBlock(existing);
  if (block || !existing) {
    throw new BotDraftError(
      block?.httpStatus ?? 404,
      block?.code ?? "not_found",
      block?.message ?? "المسودة غير موجودة",
      block?.details,
    );
  }
  if (guard && !sameArticleVersion(existing.updatedAt, guard.expectedUpdatedAt)) throw botDraftChangedError();
  await assertBotSubtitle(input.subtitle);
  if (existing.status === "published" && input.onBehalfPublisherId !== undefined) {
    // تغيير ناشر خبر منشور: مسار مستقل ينقل الخصم، ثم يكمل باقي التعديل إن وُجد.
    // الترتيب: تحقق من تغيير الناشر دون كتابة، ثم تعديل المحتوى (قد يرفض 422 أو
    // كلمات محظورة)، ثم نقل الناشر والخصم. فلا يغيّر طلبٌ فاشل الناشرَ أو الأرصدة.
    const { onBehalfPublisherId, ...rest } = input;
    await setBotArticlePublisher(bot, articleId, onBehalfPublisherId, ctx, { dryRun: true });
    if (Object.keys(rest).length > 0) await updateBotDraft(bot, articleId, rest, ctx, guard);
    return setBotArticlePublisher(bot, articleId, onBehalfPublisherId, ctx);
  }
  if (existing.status === "published") {
    const disallowed = findDisallowedPublishedContentFields(input);
    if (disallowed.length > 0) {
      throw new BotDraftError(
        422,
        "forbidden_fields",
        "مرجع البوت (clientReference) والملاحظات (notes) لا يتغيران بعد النشر",
        { fields: disallowed },
      );
    }
  }
  await throwIfEditLocked(articleId, bot, existing);
  const category = await resolveCategory(input);
  if (existing.status === "published") {
    return updatePublishedArticle(bot, existing, input, ctx, category, guard);
  }

  const patch: Partial<typeof articles.$inferInsert> = { updatedAt: new Date() };

  if (input.title !== undefined) patch.title = input.title;
  if (input.subtitle !== undefined) patch.subtitle = input.subtitle;
  if (input.content !== undefined) {
    patch.content = normalizeDraftContent(input.content, input.contentFormat, input.imageUrls);
  } else if (input.imageUrls !== undefined) {
    // إلحاق فقط: لا نعيد كتابة صور ضبطها المحرر (العرض/المحاذاة) داخل المسودة.
    patch.content = appendBotDraftBodyImages(existing.content ?? "", input.imageUrls);
  }
  if (input.excerpt !== undefined) {
    const nextSummary = input.excerpt?.trim() || null;
    patch.excerpt = nextSummary;
    patch.aiSummary = nextSummary;
    patch.aiBullets = null;
    patch.aiBulletsGeneratedAt = null;
  }
  if (input.imageUrl !== undefined) patch.imageUrl = input.imageUrl;
  if (input.infographic !== undefined) {
    patch.articleType = input.infographic ? "infographic" : "news";
    if (input.infographic) patch.infographicType = "image";
  }
  if (input.infographicBannerUrl !== undefined) patch.infographicBannerUrl = input.infographicBannerUrl;
  if (input.sourceUrl !== undefined) patch.sourceUrl = input.sourceUrl;
  if (category) patch.categoryId = category.id;
  if (input.keywords !== undefined) {
    patch.seo = { ...(existing.seo ?? {}), keywords: input.keywords };
  }
  const seoPatch = buildBotDraftSeoPatch(existing.seo, input);
  if (seoPatch) {
    patch.seo = {
      ...seoPatch,
      ...(input.keywords !== undefined ? { keywords: input.keywords } : {}),
    };
  }
  if (input.riskLabel !== undefined) patch.riskLabel = input.riskLabel;
  if (input.clientReference !== undefined || input.notes !== undefined) {
    patch.sourceMetadata = {
      ...(existing.sourceMetadata ?? { type: "bot" }),
      type: "bot",
      ...(input.clientReference !== undefined ? { clientReference: input.clientReference } : {}),
      ...(input.notes !== undefined ? { notes: input.notes ?? undefined } : {}),
    };
  }

  const onBehalfId = await resolveBotOnBehalfPublisher(bot, input.onBehalfPublisherId);
  if (onBehalfId !== undefined && onBehalfId !== (existing.publisherId ?? null)) {
    // نقل خبر من ناشر لا يملكه صاحب التوكن غير مسموح (لا يصل إليه أصلًا عبر الملكية).
    patch.publisherId = onBehalfId;
    patch.isPublisherNews = Boolean(onBehalfId);
    patch.publisherSubmittedAt = onBehalfId ? new Date() : null;
    const metadata: Record<string, unknown> = { ...((patch.sourceMetadata ?? existing.sourceMetadata ?? { type: "bot" }) as Record<string, unknown>), type: "bot" };
    if (onBehalfId) metadata.onBehalfPublisherId = onBehalfId;
    else delete metadata.onBehalfPublisherId;
    patch.sourceMetadata = metadata as typeof patch.sourceMetadata;
  }

  // الحالة والإسناد لا يأتيان من الطلب — حتى لو تسرّبا من مكان ما.
  delete (patch as Record<string, unknown>).status;
  delete (patch as Record<string, unknown>).authorId;
  delete (patch as Record<string, unknown>).reporterId;

  if (isMissingBotDraftReporter(existing.reporterId)) {
    patch.reporterId = await resolveBotAuthorId();
  }

  const [row] = await db
    .update(articles)
    .set(patch)
    .where(and(eq(articles.id, articleId), eq(articles.status, BOT_DRAFT_STATUS), eq(articles.source, BOT_DRAFT_SOURCE), personalOwnershipWhere(bot), botDraftVersionWhere(guard)))
    .returning();
  if (!row) {
    if (guard) throw botDraftChangedError();
    // سباق: تغيّرت الحالة بين القراءة والكتابة
    throw new BotDraftError(409, "not_a_draft", "تغيّرت حالة المادة أثناء التحديث", { status: "unknown" });
  }

  invalidateAdminListCaches();
  const reference = input.clientReference ?? existing.sourceMetadata?.clientReference;
  await recordEvent(row.id, row.authorId, "updated", `حدّث البوت «${bot.name}» المسودة`, bot, reference, ctx, row, existing);
  console.log(`[BotDrafts] updated draft ${row.id} by bot=${bot.name} fields=${Object.keys(input).join(",")}`);
  return toBotDraftResponse(row, category?.slug ?? (await categorySlugFor(row.categoryId)));
}

/**
 * «لمن هذا الخبر؟» لمادة قائمة في أي حالة: مسودة البوت أو المجدولة أو
 * الجاهزة، أو أي خبر منشور (كتعديل المنشور). المنشور يُنقل خصمه: يعود للناشر
 * القديم ويُخصم من الجديد، ويُرفض إن لم يكن للجديد رصيد (قرار المالك 2026-12-01).
 * التوكن الشخصي لمحرر غير مسؤول نظام لا يغيّر ناشر خبر منشور (409 PUBLISHER_LOCKED).
 */
export async function setBotArticlePublisher(
  bot: BotIdentity,
  articleId: string,
  requested: string | null,
  ctx: BotRequestContext = {},
  options: { dryRun?: boolean } = {},
): Promise<BotDraftResponse> {
  assertPersonalCapability(bot, "edit");
  if (bot.personal?.publisherId) {
    throw new BotDraftError(422, "validation_error", "حسابك مرتبط بوكالة، فأخبارك تُحسب لها تلقائيًا.");
  }
  const allowed = await botAllowedPublishers(bot);
  if (!allowed) throw new BotDraftError(403, "forbidden_action", "هذا البوت لا يملك اختيار الناشر");
  const scope = and(
    or(eq(articles.status, "published"), eq(articles.source, BOT_DRAFT_SOURCE)),
    personalOwnershipWhere(bot),
  );
  const [existing] = await db.select().from(articles).where(and(eq(articles.id, articleId), scope)).limit(1);
  if (!existing) throw new BotDraftError(404, "not_found", "المادة غير موجودة");
  if (["archived", "deleted"].includes(existing.status)) {
    throw new BotDraftError(409, "not_a_draft", "المادة مؤرشفة أو محذوفة", { status: existing.status });
  }
  if (!["news", "infographic"].includes(existing.articleType ?? "news")) {
    throw new BotDraftError(422, "validation_error", "الناشر للأخبار والإنفوجرافيك فقط، لا لمقالات الرأي");
  }
  await throwIfEditLocked(articleId, bot, existing);

  let result: Awaited<ReturnType<typeof changeArticlePublisher>>;
  try {
    result = await changeArticlePublisher({
      articleId,
      requested,
      allowed,
      performedBy: bot.personal?.userId ?? null,
      actorLabel: bot.personal ? "نشر سبق" : `بوت ${bot.name}`,
      extraWhere: scope,
      dryRun: options.dryRun,
      extraPatch: (row, publisherId) => {
        if (row.source !== BOT_DRAFT_SOURCE) return {};
        const metadata: Record<string, unknown> = { ...((row.sourceMetadata ?? { type: "bot" }) as Record<string, unknown>), type: "bot" };
        if (publisherId) metadata.onBehalfPublisherId = publisherId;
        else delete metadata.onBehalfPublisherId;
        return {
          sourceMetadata: metadata as typeof row.sourceMetadata,
          ...(row.status !== "published" ? { publisherSubmittedAt: publisherId ? new Date() : null } : {}),
        };
      },
    });
  } catch (error) {
    if (error instanceof PublisherChangeError) {
      const code: BotDraftErrorCode = error.httpStatus === 404 ? "not_found"
        : error.httpStatus === 422 ? "validation_error"
        : error.code === "state_changed" ? "draft_changed"
        : "forbidden_action";
      throw new BotDraftError(error.httpStatus, code, error.message, { reason: error.code });
    }
    throw error;
  }
  const row = result.row;
  if (result.changed) {
    invalidateAdminListCaches();
    if (row.status === "published") {
      const { queueBotDraftPublishedContentEffects } = await import("./botDraftPublishEffects");
      queueBotDraftPublishedContentEffects(row, bot.name);
    }
    await recordEvent(
      row.id,
      row.authorId,
      "updated",
      `غيّر البوت «${bot.name}» ناشر المادة`,
      bot,
      existing.sourceMetadata?.clientReference,
      ctx,
      row,
      existing,
      undefined,
      { changedFields: ["الناشر"], previousPublisherId: result.previousPublisherId, publisherId: row.publisherId },
    );
    console.log(`[BotDrafts] publisher ${result.previousPublisherId ?? "sabq"} -> ${row.publisherId ?? "sabq"} on ${row.id} (${row.status}) by bot=${bot.name}`);
  }
  return toBotDraftResponse(row, await categorySlugFor(row.categoryId));
}

/**
 * تعديل خبر منشور أياً كان مصدره (`source=bot` أو محرر أو وكيل). الحالة وتاريخ
 * النشر والرابط العام والمصدر لا تتغير.
 * لا إشعار دفع ولا IndexNow ولا إعادة نشر — الإبطال فقط مثل حفظ المحرر.
 * تغيير التصنيف مثل `PATCH /api/admin/articles/:id`: الرابط `/article/<englishSlug>`
 * لا يحمل التصنيف فلا تحويل 301، و`invalidateArticleWrite` يمسح أرشيف الأقسام
 * (`^category-articles:`) والقوائم ورابط المقال ويطهّر الحافة.
 */
async function updatePublishedArticle(
  bot: BotIdentity,
  existing: ArticleRow,
  input: BotDraftUpdateInput,
  ctx: BotRequestContext,
  category: { id: string; slug: string } | null,
  guard?: BotDraftWriteGuard,
): Promise<BotDraftResponse> {
  const now = new Date();
  const patch = buildPublishedBotContentPatch(existing, input, now, { categoryId: category?.id });
  const contentPatch: Record<string, unknown> = {};
  if (input.title !== undefined) contentPatch.title = input.title;
  if (input.subtitle !== undefined) contentPatch.subtitle = input.subtitle;
  if (input.excerpt !== undefined) contentPatch.excerpt = patch.excerpt ?? null;
  if (patch.content !== undefined) contentPatch.content = patch.content;
  if (patch.categoryId !== undefined) contentPatch.categoryId = patch.categoryId;
  if (input.imageUrl !== undefined) contentPatch.imageUrl = input.imageUrl;
  if (input.riskLabel !== undefined) contentPatch.riskLabel = input.riskLabel;
  // تعديل خبر منشور: يُمنع فقط ما أدخله هذا التعديل من الكلمات المحظورة.
  const { denyBannedWords } = await import("./publishBannedWordsService");
  const banned = await denyBannedWords({
    userId: bot.personal?.userId ?? null,
    nextStatus: "published",
    content: { ...existing, ...patch },
    previous: existing,
    articleId: existing.id,
    actorLabel: bot.personal ? "نشر سبق" : `bot:${bot.name}`,
    surface: "bot",
  });
  if (banned) {
    throw new BotDraftError(403, "forbidden_action", banned.message, { reason: "banned_word", bannedWords: banned.bannedWords });
  }
  const plan = await maybePlanPublishedRevision({
    existingStatus: existing.status,
    existing,
    patch: contentPatch,
    updateReason: input.updateReason,
    now,
  });
  if (plan) patch.correctedAt = plan.correctedAt;
  const [row] = await db
    .update(articles)
    .set(patch)
    .where(and(eq(articles.id, existing.id), eq(articles.status, "published"), personalOwnershipWhere(bot), botDraftVersionWhere(guard)))
    .returning();
  if (!row) {
    if (guard) throw botDraftChangedError();
    throw new BotDraftError(409, "not_a_draft", "تغيّرت حالة المادة أثناء التحديث", { status: "unknown" });
  }

  const { queueBotDraftPublishedContentEffects } = await import("./botDraftPublishEffects");
  queueBotDraftPublishedContentEffects(row, bot.name);
  if (plan) {
    await recordArticleRevision({
      articleId: row.id,
      editorUserId: bot.personal?.userId ?? row.authorId,
      editorName: bot.personal?.name ?? `بوت ${bot.name}`,
      plan,
    });
  }
  await recordEvent(
    row.id,
    row.authorId,
    "updated",
    `حدّث البوت «${bot.name}» الخبر المنشور`,
    bot,
    existing.sourceMetadata?.clientReference,
    ctx,
    row,
    existing,
    undefined,
    { changedFields: publishedChangeLabels(input), originalSource: existing.source },
  );
  console.log(`[BotDrafts] updated published ${row.id} by bot=${bot.name} fields=${Object.keys(input).join(",")}`);
  return toBotDraftResponse(row, category?.slug ?? (await categorySlugFor(row.categoryId)));
}

// ────────────────────────────────────────────────────────────────────
// إعادة توليد الملحقات (موجز، كلمات مفتاحية، SEO)
// ────────────────────────────────────────────────────────────────────

/** نفس حد زر «توليد SEO»/«التلخيص» في محرر اللوحة (`useArticleAiTools`). */
export const BOT_DRAFT_EXTRAS_MIN_CONTENT_CHARS = 100;

function plainTextOf(html: string | null | undefined): string {
  return (html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** قص عند آخر مسافة قبل الحد حتى لا تنقطع كلمة. */
function clampAtWord(value: string, max: number): string {
  const trimmed = value.replace(/\s+/g, " ").trim();
  if (trimmed.length <= max) return trimmed;
  const cut = trimmed.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).trim();
}

export interface GeneratedBotDraftExtras {
  summary?: string | null;
  seo?: { metaTitle?: string | null; metaDescription?: string | null; keywords?: unknown } | null;
}

/**
 * يحوّل ناتج المولّدات إلى جسم `PATCH` صالح لعقد البوت (نفس حدود botDraftUpdateSchema).
 * الملخص → `excerpt`، كلمات SEO → `keywords`، metaTitle/metaDescription → seoTitle/seoDescription.
 * القيم الفارغة لا تُكتب: إعادة التوليد لا تمسح قيمة قائمة.
 */
export function buildRegeneratedExtrasInput(
  fields: readonly BotDraftExtra[],
  generated: GeneratedBotDraftExtras,
): BotDraftUpdateInput {
  const input: BotDraftUpdateInput = {};
  if (fields.includes("summary")) {
    const summary = clampAtWord(generated.summary ?? "", 1000);
    if (summary) input.excerpt = summary;
  }
  if (fields.includes("keywords") && Array.isArray(generated.seo?.keywords)) {
    const seen = new Set<string>();
    const keywords: string[] = [];
    for (const raw of generated.seo!.keywords as unknown[]) {
      if (typeof raw !== "string") continue;
      const keyword = raw.trim();
      if (!keyword || keyword.length > 60 || seen.has(keyword)) continue;
      seen.add(keyword);
      keywords.push(keyword);
      if (keywords.length === 20) break;
    }
    if (keywords.length) input.keywords = keywords;
  }
  if (fields.includes("seo")) {
    const title = clampAtWord(generated.seo?.metaTitle ?? "", 70);
    const description = clampAtWord(generated.seo?.metaDescription ?? "", 160);
    if (title) input.seoTitle = title;
    if (description) input.seoDescription = description;
  }
  return input;
}

/**
 * يعيد توليد الموجز والكلمات المفتاحية وSEO لمسودة بوت أو لأي خبر منشور.
 * المولّدات نفسها التي يستدعيها زر «الذكاء الشامل» في محرر اللوحة:
 * `summarizeArticle` (POST /api/ai/summarize) و`generateSeoMetadata` (POST /api/seo/generate).
 * الحفظ يمر عبر `updateBotDraft` فيرث القفل والحالة وسجل النسخ وإبطال الكاش.
 * الحفظ مشروط ذرياً بـ`updatedAt` المقروء قبل التوليد: إن عُدّلت المادة أثناءه
 * يرجع `409 draft_changed` بلا كتابة ولا سجل نسخ ولا إبطال كاش.
 */
export async function regenerateBotDraftExtras(
  bot: BotIdentity,
  articleId: string,
  input: BotDraftRegenerateExtrasInput,
  ctx: BotRequestContext = {},
): Promise<BotDraftRegenerateExtrasResponse> {
  assertPersonalCapability(bot, "edit");
  const existing = await findArticleById(articleId, bot);
  const block = botDraftContentEditBlock(existing);
  if (block || !existing) {
    throw new BotDraftError(
      block?.httpStatus ?? 404,
      block?.code ?? "not_found",
      block?.message ?? "المسودة غير موجودة",
      block?.details,
    );
  }
  // قبل نداء الذكاء: لا ندفع كلفة توليد لن يُحفظ.
  await throwIfEditLocked(articleId, bot, existing);

  const content = existing.content ?? "";
  if (plainTextOf(content).length < BOT_DRAFT_EXTRAS_MIN_CONTENT_CHARS) {
    throw new BotDraftError(
      422,
      "content_too_short",
      `المتن أقصر من ${BOT_DRAFT_EXTRAS_MIN_CONTENT_CHARS} حرف — لا يكفي لتوليد الملحقات`,
      { minChars: BOT_DRAFT_EXTRAS_MIN_CONTENT_CHARS },
    );
  }

  const fields = Array.from(new Set(input.fields ?? BOT_DRAFT_EXTRAS));
  const wantsSummary = fields.includes("summary");
  const wantsSeo = fields.includes("keywords") || fields.includes("seo");

  let generated: GeneratedBotDraftExtras;
  let seoProvider: string | undefined;
  let seoModel: string | undefined;
  try {
    const [summary, seo] = await Promise.all([
      wantsSummary
        ? import("../openai").then(({ summarizeArticle, withRetry }) =>
            withRetry(() => summarizeArticle(content), 3, "Summarize"),
          )
        : Promise.resolve(null),
      wantsSeo
        ? import("../seo-generator").then(({ generateSeoMetadata }) =>
            generateSeoMetadata(
              {
                id: existing.id,
                title: existing.title,
                subtitle: existing.subtitle || undefined,
                content,
                excerpt: existing.excerpt || undefined,
              },
              "ar",
            ),
          )
        : Promise.resolve(null),
    ]);
    generated = { summary, seo: seo?.content ?? null };
    seoProvider = seo?.provider;
    seoModel = seo?.model;
  } catch (error) {
    console.error(`[BotDrafts] regenerate-extras ${articleId} by bot=${bot.name} failed:`, error);
    throw new BotDraftError(502, "generation_failed", "تعذر توليد الملحقات — أعد المحاولة بعد قليل");
  }

  const update = buildRegeneratedExtrasInput(fields, generated);
  if (Object.keys(update).length === 0) {
    throw new BotDraftError(502, "generation_failed", "لم يرجع المولّد قيماً صالحة — لم يُحفظ شيء", { fields });
  }

  const draft = await updateBotDraft(bot, articleId, update, ctx, { expectedUpdatedAt: new Date(existing.updatedAt) });
  console.log(`[BotDrafts] regenerated extras ${articleId} by bot=${bot.name} fields=${Object.keys(update).join(",")}`);
  return {
    draft,
    regenerated: {
      fields,
      ...(update.excerpt !== undefined ? { excerpt: update.excerpt ?? undefined } : {}),
      ...(update.keywords !== undefined ? { keywords: update.keywords } : {}),
      ...(update.seoTitle !== undefined ? { seoTitle: update.seoTitle } : {}),
      ...(update.seoDescription !== undefined ? { seoDescription: update.seoDescription } : {}),
      ...(seoProvider ? { seoProvider } : {}),
      ...(seoModel ? { seoModel } : {}),
    },
  };
}

/**
 * تعليم مسودة بوت «جاهزة للنشر». الانتقال الوحيد: draft → ready_to_publish.
 * لا يكتب publishedAt ولا يمر على publishGate. بعد النجاح updatable=false.
 */
export async function markBotDraftReady(
  bot: BotIdentity,
  articleId: string,
  ctx: BotRequestContext = {},
): Promise<BotDraftResponse> {
  assertPersonalCapability(bot, "ready");
  const existing = await findBotArticle(articleId, bot);
  if (!existing) {
    throw new BotDraftError(404, "not_found", "المسودة غير موجودة");
  }
  if (existing.status !== BOT_DRAFT_STATUS) {
    throw new BotDraftError(409, "not_a_draft", botDraftReadyBlockedMessage(existing.status), {
      status: existing.status,
    });
  }
  const lock = await findActiveEditLock(articleId, bot, existing);
  if (lock) throw editLockError(lock);

  const row = await legacyArabicWrite(bot, articleId, "ready", async executor => {
    const [saved] = await executor
    .update(articles)
    .set({ status: BOT_DRAFT_READY_STATUS, updatedAt: new Date() })
    .where(and(eq(articles.id, articleId), eq(articles.status, BOT_DRAFT_STATUS), eq(articles.source, BOT_DRAFT_SOURCE), personalOwnershipWhere(bot)))
    .returning();
    return saved;
  });
  if (!row) {
    throw new BotDraftError(409, "not_a_draft", "تغيّرت حالة المادة أثناء التعليم", { status: "unknown" });
  }

  invalidateAdminListCaches();
  await recordEvent(
    row.id,
    row.authorId,
    "updated",
    `علّم البوت «${bot.name}» المسودة جاهزة للنشر`,
    bot,
    existing.sourceMetadata?.clientReference,
    ctx,
    row,
    existing,
  );
  console.log(`[BotDrafts] marked ready ${row.id} by bot=${bot.name}`);
  // «جاهزة للنشر» تسليم صريح للمحرر: يُنبَّه المكتب إن لم يُنبَّه عند الإنشاء (منع التكرار في الحدث).
  notifyDeskOfBotDraft(bot, row);
  return toBotDraftResponse(row, await categorySlugFor(row.categoryId));
}

function throwIfNotReleasable(row: ArticleRow | null): asserts row is ArticleRow {
  const block = botDraftReleaseBlock(row);
  if (block) {
    throw new BotDraftError(block.httpStatus, block.code, block.message, block.details);
  }
}

function editLockError(lock: { userName: string; expiresAt: Date | null; draftLock?: true }): BotDraftError {
  if (lock.draftLock) {
    return new BotDraftError(409, "locked_by_editor", draftLockedMessage(lock.userName), {
      editor: lock.userName,
      draftLock: true,
    });
  }
  return new BotDraftError(409, "locked_by_editor", "محرر يعمل على المسودة الآن — أعد المحاولة لاحقاً", {
    editor: lock.userName,
    lockExpiresAt: lock.expiresAt?.toISOString() ?? null,
  });
}

async function throwIfEditLocked(
  articleId: string,
  bot?: BotIdentity,
  row?: Pick<ArticleRow, "status" | "draftLockedBy" | "draftLockedByName"> | null,
): Promise<void> {
  const lock = await findActiveEditLock(articleId, bot, row);
  if (lock) throw editLockError(lock);
}

/**
 * بوابة الترخيص نفسها التي يمر بها نشر المحرر. حساب «صحيفة سبق» مؤسسي ومُعفى.
 * لا نستدعي `denyPublish`: ذلك الفحص لجلسة Passport وصلاحية `articles.publish`
 * ونافذة الوكالة. تفويض البوت هو توكن Bearer على صف `source=bot` فقط.
 */
async function assertBotDraftBylineMayPublish(bot: BotIdentity, row: ArticleRow): Promise<void> {
  // الكلمات المحظورة من النشر تسبق كل استثناء: الرسالة نفسها التي في اللوحة.
  const { denyBannedWords } = await import("./publishBannedWordsService");
  const banned = await denyBannedWords({
    userId: bot.personal?.userId ?? null,
    nextStatus: "published",
    content: row,
    articleId: row.id,
    actorLabel: bot.personal ? "نشر سبق" : `bot:${bot.name}`,
    surface: "bot",
    hold: { language: "ar" },
  });
  if (banned) {
    throw new BotDraftError(403, "forbidden_action", banned.message, { reason: "banned_word", held: banned.held, bannedWords: banned.bannedWords });
  }
  if (isPersonalBotNewspaperNews(bot, row)) return;
  const [{ assertMediaLicenseAllowsSubmission }, { resolveContentBylineUserId }] = await Promise.all([
    import("./mediaLicenseService"),
    import("@shared/mediaLicense"),
  ]);
  const bylineUserId = resolveContentBylineUserId({
    articleType: row.articleType,
    authorId: row.authorId,
    reporterId: row.reporterId,
  });
  const gate = await assertMediaLicenseAllowsSubmission(bylineUserId);
  if (!gate.ok) {
    throw new BotDraftError(403, "license_required", gate.message, { licenseCode: gate.code });
  }
}

function releasableWhere(articleId: string, bot: BotIdentity) {
  return and(
    eq(articles.id, articleId),
    eq(articles.source, BOT_DRAFT_SOURCE),
    inArray(articles.status, [...BOT_DRAFT_PUBLISHABLE_STATUSES]),
    personalOwnershipWhere(bot),
  );
}

/**
 * نشر فوري بنفس أعمدة زر «نشر» في اللوحة، ثم إبطال الكاش وIndexNow والتنبيهات.
 * لا يكتب authorId ولا reporterId.
 */
export async function recordBotReviewerVerdict(
  articleId: string,
  input: { verdict: string; reviewerName: string; note?: string | null },
  bot?: BotIdentity,
) {
  const existing = await findBotArticle(articleId);
  if (!existing) throw new BotDraftError(404, "not_found", "المسودة غير موجودة");
  const saved = await recordReviewerVerdict({ articleId, ...input }, !!bot && isLegacyNashr(bot));
  if (!saved.ok) {
    throw new BotDraftError("notFound" in saved && saved.notFound ? 404 : 422, "validation_error", saved.message);
  }
  return {
    articleId,
    verdict: saved.verdict.verdict,
    reviewerName: saved.verdict.reviewerName,
    note: saved.verdict.note,
    verdictAt: saved.verdict.verdictAt.toISOString(),
  };
}

/** رصيد الوكالة منتهٍ: الرسالة نفسها التي تعرضها لوحة الناشر. */
function publisherNoCreditsError(): BotDraftError {
  return new BotDraftError(403, "forbidden_action", PUBLISHER_NO_CREDITS_MESSAGE, { reason: "no_credits" });
}

export async function publishBotDraft(
  bot: BotIdentity,
  articleId: string,
  ctx: BotRequestContext = {},
  options: { operationId?: string; sensitiveOverride?: boolean; overrideReason?: string } = {},
): Promise<BotDraftResponse | BotDraftPublishOperationResponse> {
  assertPersonalCapability(bot, "publish");
  const existing = await findBotArticle(articleId, bot);
  if (!existing) throwIfNotReleasable(existing);
  await assertBotOnBehalfStillAllowed(bot, existing);

  let claimedOperation: PublishOperationRow | undefined;
  if (options.operationId) {
    const claimed = await claimPublishOperation(bot, articleId, options.operationId, options);
    if (!claimed.claimed) return operationResponse(claimed.row);
    claimedOperation = claimed.row;
  }

  const actorKey = publishActorKey(bot);
  let transactionCallbackError: unknown;
  let articleWriteStarted = false;
  let transactionCommitted = false;
  try {
  throwIfNotReleasable(existing);
  await throwIfEditLocked(articleId, bot, existing);
  await assertBotDraftBylineMayPublish(bot, existing);
  const now = new Date();
  let row: ArticleRow;
  let response: BotDraftResponse;
  let publishPatch: (BotDraftPublishUpdate & { englishSlug?: string }) | undefined;
  let alreadyTerminal: BotDraftPublishOperationResponse | undefined;
  let clearedBreaking: ClearedBreakingArticle[] = [];
  await db.transaction(async (tx) => {
    try {
    if (claimedOperation) {
      const [lockedOperation] = await tx
        .select()
        .from(articlePublishOperations)
        .where(eq(articlePublishOperations.id, claimedOperation.id))
        .limit(1)
        .for("update");
      if (!lockedOperation) throw new BotDraftError(503, "server_error", "تعذر قفل نتيجة عملية النشر");
      if (lockedOperation.status !== "processing") {
        alreadyTerminal = operationResponse(lockedOperation);
        return;
      }
    }
    const [lockedArticle] = await tx
      .select()
      .from(articles)
      .where(releasableWhere(articleId, bot))
      .limit(1)
      .for("update");
    if (!lockedArticle) {
      throw new BotDraftError(409, "not_a_draft", "تغيّرت حالة المادة أثناء النشر", { status: "unknown" });
    }
    await throwIfEditLocked(articleId, bot, lockedArticle);
    await assertBotDraftBylineMayPublish(bot, lockedArticle);
    // Check only the writes this operation will perform, after the row lock.
    // This preserves legacy calls before the receipt migration.
    await ensurePublishReceiptPrivileges(tx, Boolean(claimedOperation));
    publishPatch = buildBotDraftPublishUpdate(now, lockedArticle.publishedAt);
    if (!lockedArticle.englishSlug) publishPatch.englishSlug = generateEnglishSlug(lockedArticle.title);
    articleWriteStarted = true;
    const [updated] = await tx.update(articles).set(publishPatch).where(eq(articles.id, articleId)).returning();
    if (!updated) throw new BotDraftError(409, "not_a_draft", "تغيّرت حالة المادة أثناء النشر", { status: "unknown" });
    if (isLegacyNashr(bot)) await recordLegacyArabicAudit(tx, lockedArticle, updated, "published");
    if (isBreakingNewsType(updated.newsType)) {
      clearedBreaking = await clearOtherBreakingArticles(updated.id, tx);
    }
    // خبر وكالة: الخصم داخل معاملة النشر نفسها كما في اللوحة. بلا رصيد تتراجع
    // المعاملة كلها ولا يُنشر الخبر. الخصم اللاحق في آثار النشر يجد «already_charged».
    if (updated.publisherId) {
      const charge = await chargePublishInTx(tx, {
        publisherId: updated.publisherId,
        articleId,
        performedBy: bot.personal?.userId ?? null,
        note: updated.title,
      });
      if (charge === "no_credits") throw publisherNoCreditsError();
    }
    row = updated;
    const [category] = await tx.select({ slug: categories.slug }).from(categories).where(eq(categories.id, row.categoryId ?? "")).limit(1);
    response = toBotDraftResponse(row, category?.slug ?? null);
    if (claimedOperation) {
      const [saved] = await tx
        .update(articlePublishOperations)
        .set({ status: "succeeded", response: response as unknown as Record<string, unknown>, error: null, completedAt: new Date() })
        .where(and(eq(articlePublishOperations.id, claimedOperation.id), eq(articlePublishOperations.status, "processing")))
        .returning();
      if (!saved) throw new BotDraftError(503, "server_error", "تعذر حفظ نتيجة عملية النشر");
    }
    } catch (error) {
      transactionCallbackError = error;
      throw error;
    }
  });
  transactionCommitted = true;
  if (alreadyTerminal) return alreadyTerminal;
  if (clearedBreaking.length > 0) {
    invalidateClearedBreakingArticles(clearedBreaking, `bot-draft-publish-breaking-clear:${bot.name}`);
  }
  invalidateAdminListCaches();
  try {
    const { queueBotDraftPublishEffects } = await import("./botDraftPublishEffects");
    queueBotDraftPublishEffects(row!, bot.name);
  } catch (error) {
    console.error("[BotDrafts] publish effects failed after committed publish:", error);
  }
  await recordEvent(
    row!.id,
    row!.authorId,
    "published",
    `نشر البوت «${bot.name}» الخبر`,
    bot,
    existing.sourceMetadata?.clientReference,
    ctx,
    row!,
    existing,
  );
  console.log(`[BotDrafts] published ${row!.id} by bot=${bot.name}`);
  // مركز تنبيهات «مكتب سبق»: خبر جديد من بوت النشر (نشر سبق أو قروك…) بالناشر والعنوان + إشعار.
  void import("./staffDeskEventsService")
    .then(({ recordPublisherNewsEvent }) =>
      recordPublisherNewsEvent({
        article: row!,
        publisherName: bot.personal?.name?.trim() || bot.personal?.label?.trim() || botDraftsPublisherDisplayName(bot.name),
        publisherUserId: bot.personal?.userId ?? null,
        publisherId: row!.publisherId ?? null,
      }),
    )
    .catch((error) => console.error("[BotDrafts] desk timeline event failed:", error));
  return claimedOperation
    ? { operationId: claimedOperation.operationId, articleId, action: "publish", status: "succeeded", response: response! }
    : response!;
  } catch (error) {
    const rollbackConfirmed = transactionCallbackError !== undefined && error === transactionCallbackError;
    const definitelyPrewrite = !articleWriteStarted && transactionCallbackError === undefined;
    // A BotDraftError from the callback is definitive only when the transaction
    // wrapper returned that same error (and therefore completed ROLLBACK). If
    // rollback/commit transport failed, node-postgres can surface a different
    // error and the receipt must remain processing/unknown.
    const knownBotDraftFailure = !transactionCommitted && error instanceof BotDraftError
      && (transactionCallbackError === undefined || error === transactionCallbackError);
    const definitiveFailure = knownBotDraftFailure
      ? error
      : (claimedOperation && (rollbackConfirmed || definitelyPrewrite)
        ? new BotDraftError(503, "server_error", "فشلت عملية النشر قبل تثبيت الكتابة — لم تُطبّق", { executionOutcome: "not_applied" })
        : null);
    if (claimedOperation && definitiveFailure) {
      try {
        await markPublishOperationFailed(claimedOperation.operationId, actorKey, articleId, definitiveFailure);
      } catch (markError) {
        console.error("[BotDrafts] failed to persist publish failure receipt:", markError);
      }
    }
    throw error;
  }
}

export async function getBotDraftPublishOperation(
  bot: BotIdentity,
  articleId: string,
  operationId: string,
): Promise<BotDraftPublishOperationResponse> {
  assertPersonalCapability(bot, "publish");
  const article = await findBotArticle(articleId, bot);
  if (!article) throw new BotDraftError(404, "not_found", "المسودة غير موجودة");
  const [row] = await db
    .select()
    .from(articlePublishOperations)
    .where(and(
      eq(articlePublishOperations.actorKey, publishActorKey(bot)),
      eq(articlePublishOperations.articleId, articleId),
      eq(articlePublishOperations.operationId, operationId),
    ))
    .limit(1);
  if (!row) throw new BotDraftError(404, "operation_not_found", "عملية النشر غير موجودة");
  return operationResponse(row);
}

/**
 * جدولة: `status=scheduled` و`scheduledAt` حتى يلتقطها ناشر المواد المجدولة
 * (`publishScheduledArticles`) كما لو جدولها محرر. لا نشر فوري.
 */
export async function scheduleBotDraft(
  bot: BotIdentity,
  articleId: string,
  publishAt: Date,
  ctx: BotRequestContext = {},
): Promise<BotDraftResponse> {
  assertPersonalCapability(bot, "schedule");
  if (!(publishAt instanceof Date) || Number.isNaN(publishAt.getTime()) || publishAt.getTime() <= Date.now()) {
    throw new BotDraftError(
      400,
      "validation_error",
      "موعد النشر في الماضي أو اللحظة الحالية. أرسل وقت الرياض بإزاحة +03:00 أو ما يعادله UTC.",
      { publishAt: publishAt instanceof Date && !Number.isNaN(publishAt.getTime()) ? publishAt.toISOString() : null },
    );
  }

  const existing = await findBotArticle(articleId, bot);
  throwIfNotReleasable(existing);
  await throwIfEditLocked(articleId, bot, existing);
  await assertBotDraftBylineMayPublish(bot, existing);
  await assertBotOnBehalfStillAllowed(bot, existing);
  // خبر وكالة بلا رصيد صالح الآن لا يُجدول. الفحص لا يحجز رصيداً؛ الخصم الفعلي عند موعد النشر.
  if (existing!.publisherId) {
    if (!await publisherHasUsableCredit(existing!.publisherId)) throw publisherNoCreditsError();
  }

  const now = new Date();
  const patch: BotDraftScheduleUpdate & { englishSlug?: string } = buildBotDraftScheduleUpdate(publishAt, now);
  if (!existing.englishSlug) {
    patch.englishSlug = generateEnglishSlug(existing.title);
  }

  if (bot.personal) Object.assign(patch, {
    sourceMetadata: { ...existing!.sourceMetadata, publisherTokenId: bot.personal.tokenId, scheduleFailure: undefined },
  });

  const row = await legacyArabicWrite(bot, articleId, "scheduled", async executor => {
    const [saved] = await executor.update(articles).set(patch).where(releasableWhere(articleId, bot)).returning();
    return saved;
  });
  if (!row) {
    throw new BotDraftError(409, "not_a_draft", "تغيّرت حالة المادة أثناء الجدولة", { status: "unknown" });
  }

  invalidateAdminListCaches();
  const { queueBotDraftScheduleEffects } = await import("./botDraftPublishEffects");
  queueBotDraftScheduleEffects(row, bot.name);
  await recordEvent(
    row.id,
    row.authorId,
    "updated",
    `جدول البوت «${bot.name}» النشر`,
    bot,
    existing.sourceMetadata?.clientReference,
    ctx,
    row,
    existing,
  );
  console.log(`[BotDrafts] scheduled ${row.id} by bot=${bot.name} at=${row.scheduledAt?.toISOString?.() ?? ""}`);
  return toBotDraftResponse(row, await categorySlugFor(row.categoryId));
}

function throwLifecycleBlock(block: BotDraftLifecycleBlock | null): void {
  if (!block) return;
  throw new BotDraftError(block.httpStatus, block.code, block.message, block.details);
}

/**
 * أرشفة مادة بوت منشورة. نفس أعمدة أرشفة اللوحة: تختفي من الرئيسية والخلاصات
 * وخرائط الموقع لأن كلها تشترط `status=published`، والصف يبقى قابلاً للاستعادة.
 */
export async function archiveBotDraft(
  bot: BotIdentity,
  articleId: string,
  input: BotDraftArchiveInput = {},
  ctx: BotRequestContext = {},
): Promise<BotDraftResponse> {
  assertPersonalCapability(bot, "archive");
  const existing = await findBotArticle(articleId, bot);
  const archivable = bot.personal && existing && ["draft", "ready_to_publish", "scheduled", "published"].includes(existing.status);
  if (!archivable) throwLifecycleBlock(botDraftPublishedBlock(existing));
  await throwIfEditLocked(articleId, bot, existing);

  const now = new Date();
  const patch = buildBotDraftArchiveUpdate(now, input.reason);
  const [row] = await db
    .update(articles)
    .set(patch)
    .where(and(eq(articles.id, articleId), eq(articles.source, BOT_DRAFT_SOURCE), eq(articles.status, existing!.status), personalOwnershipWhere(bot)))
    .returning();
  if (!row) {
    throw new BotDraftError(409, "not_published", "تغيّرت حالة المادة أثناء الأرشفة", { status: "unknown" });
  }

  invalidateAdminListCaches();
  const { queueBotDraftArchiveEffects } = await import("./botDraftPublishEffects");
  queueBotDraftArchiveEffects(row, bot.name, row.reviewNotes ?? null);
  await recordEvent(
    row.id,
    row.authorId,
    "deleted",
    `أرشف البوت «${bot.name}» الخبر`,
    bot,
    existing!.sourceMetadata?.clientReference,
    ctx,
    row,
    existing!,
    "archived",
    { archiveReason: row.reviewNotes ?? null },
  );
  console.log(`[BotDrafts] archived ${row.id} by bot=${bot.name}`);
  return toBotDraftResponse(row, await categorySlugFor(row.categoryId));
}

/**
 * تغيير `scheduledAt` لمادة مجدولة. نفس تحقق الوقت المستقبلي. لا يعيد إرسال
 * تنبيه الجدولة لأن الحالة لم تنتقل إلى `scheduled` من جديد.
 */
export async function rescheduleBotDraft(
  bot: BotIdentity,
  articleId: string,
  publishAt: Date,
  ctx: BotRequestContext = {},
): Promise<BotDraftResponse> {
  assertPersonalCapability(bot, "reschedule");
  if (!(publishAt instanceof Date) || Number.isNaN(publishAt.getTime()) || publishAt.getTime() <= Date.now()) {
    throw new BotDraftError(
      400,
      "validation_error",
      "موعد النشر في الماضي أو اللحظة الحالية. أرسل وقت الرياض بإزاحة +03:00 أو ما يعادله UTC.",
      { publishAt: publishAt instanceof Date && !Number.isNaN(publishAt.getTime()) ? publishAt.toISOString() : null },
    );
  }

  const existing = await findBotArticle(articleId, bot);
  throwLifecycleBlock(botDraftScheduledBlock(existing));
  await throwIfEditLocked(articleId, bot, existing);
  await assertBotDraftBylineMayPublish(bot, existing!);

  const now = new Date();
  const patch = buildBotDraftRescheduleUpdate(publishAt, now);
  if (bot.personal) Object.assign(patch, {
    sourceMetadata: { ...existing!.sourceMetadata, publisherTokenId: bot.personal.tokenId, scheduleFailure: undefined },
  });

  const row = await legacyArabicWrite(bot, articleId, "rescheduled", async executor => {
    const [saved] = await executor
    .update(articles)
    .set(patch)
    .where(and(eq(articles.id, articleId), eq(articles.source, BOT_DRAFT_SOURCE), eq(articles.status, "scheduled"), personalOwnershipWhere(bot)))
    .returning();
    return saved;
  });
  if (!row) {
    throw new BotDraftError(409, "not_scheduled", "تغيّرت حالة المادة أثناء تغيير الموعد", { status: "unknown" });
  }

  invalidateAdminListCaches();
  const { queueBotDraftRescheduleEffects } = await import("./botDraftPublishEffects");
  queueBotDraftRescheduleEffects(row, bot.name);
  await recordEvent(
    row.id,
    row.authorId,
    "updated",
    `غيّر البوت «${bot.name}» موعد النشر`,
    bot,
    existing!.sourceMetadata?.clientReference,
    ctx,
    row,
    existing!,
  );
  console.log(`[BotDrafts] rescheduled ${row.id} by bot=${bot.name} at=${row.scheduledAt?.toISOString?.() ?? ""}`);
  return toBotDraftResponse(row, await categorySlugFor(row.categoryId));
}

/**
 * إلغاء الجدولة: `draft` من جديد، بلا حذف. الكرون لا ينشرها لأن الحالة لم تعد `scheduled`.
 */
export async function unscheduleBotDraft(
  bot: BotIdentity,
  articleId: string,
  ctx: BotRequestContext = {},
): Promise<BotDraftResponse> {
  assertPersonalCapability(bot, "cancelSchedule");
  const existing = await findBotArticle(articleId, bot);
  throwLifecycleBlock(botDraftScheduledBlock(existing));
  await throwIfEditLocked(articleId, bot, existing);

  const now = new Date();
  const patch = buildBotDraftUnscheduleUpdate(now);
  const row = await legacyArabicWrite(bot, articleId, "unscheduled", async executor => {
    const [saved] = await executor
    .update(articles)
    .set(patch)
    .where(and(eq(articles.id, articleId), eq(articles.source, BOT_DRAFT_SOURCE), eq(articles.status, "scheduled"), personalOwnershipWhere(bot)))
    .returning();
    return saved;
  });
  if (!row) {
    throw new BotDraftError(409, "not_scheduled", "تغيّرت حالة المادة أثناء إلغاء الجدولة", { status: "unknown" });
  }

  invalidateAdminListCaches();
  const { queueBotDraftUnscheduleEffects } = await import("./botDraftPublishEffects");
  queueBotDraftUnscheduleEffects(row, bot.name);
  await recordEvent(
    row.id,
    row.authorId,
    "unpublished",
    `ألغى البوت «${bot.name}» الجدولة وأعاد الخبر مسودة`,
    bot,
    existing!.sourceMetadata?.clientReference,
    ctx,
    row,
    existing!,
  );
  console.log(`[BotDrafts] unscheduled ${row.id} by bot=${bot.name}`);
  return toBotDraftResponse(row, await categorySlugFor(row.categoryId));
}

/**
 * استعادة مادة مؤرشفة إلى `draft`. نفس صلاحية الأرشفة، ولا تنشر شيئًا.
 */
export async function restoreBotDraft(
  bot: BotIdentity,
  articleId: string,
  ctx: BotRequestContext = {},
): Promise<BotDraftResponse> {
  assertPersonalCapability(bot, "archive");
  const existing = await findBotArticle(articleId, bot);
  throwLifecycleBlock(botDraftArchivedBlock(existing));
  await throwIfEditLocked(articleId, bot, existing);

  const now = new Date();
  const patch = buildBotDraftRestoreUpdate(now);
  const [row] = await db
    .update(articles)
    .set(patch)
    .where(and(eq(articles.id, articleId), eq(articles.source, BOT_DRAFT_SOURCE), eq(articles.status, "archived"), personalOwnershipWhere(bot)))
    .returning();
  if (!row) {
    throw new BotDraftError(409, "not_archived", "تغيّرت حالة المادة أثناء الاستعادة", { status: "unknown" });
  }

  invalidateAdminListCaches();
  const { queueBotDraftRestoreEffects } = await import("./botDraftPublishEffects");
  queueBotDraftRestoreEffects(row, bot.name);
  await recordEvent(
    row.id,
    row.authorId,
    "updated",
    `استعاد البوت «${bot.name}» الخبر من الأرشيف وأعاده مسودة`,
    bot,
    existing!.sourceMetadata?.clientReference,
    ctx,
    row,
    existing!,
    "restored",
  );
  console.log(`[BotDrafts] restored ${row.id} by bot=${bot.name}`);
  return toBotDraftResponse(row, await categorySlugFor(row.categoryId));
}

/**
 * مميز / عاجل / إخفاء الرئيسية لمادة منشورة. الأعمدة نفسها التي يكتبها المحرر.
 * تعليم العاجل هنا لا يرسل إشعار القرّاء: زر اللوحة `toggle-breaking` لا يرسله أيضاً.
 */
export async function updateBotDraftVisibility(
  bot: BotIdentity,
  articleId: string,
  input: BotDraftVisibilityInput,
  ctx: BotRequestContext = {},
): Promise<BotDraftResponse> {
  if (input.isFeatured !== undefined) assertPersonalCapability(bot, input.isFeatured ? "featured" : "unfeatured");
  if (input.newsType !== undefined) assertPersonalCapability(bot, input.newsType === "breaking" ? "breaking" : "regular");
  if (input.hideFromHomepage !== undefined) assertPersonalCapability(bot, input.hideFromHomepage ? "hide" : "show");
  const existing = await findBotArticle(articleId, bot);
  throwLifecycleBlock(botDraftPublishedBlock(existing));
  await throwIfEditLocked(articleId, bot, existing);

  const now = new Date();
  const patch = buildBotDraftVisibilityUpdate(input, now);
  const { article: row } = await runWithExclusiveBreaking(
    async (tx) => {
      const [updated] = await tx
        .update(articles)
        .set(patch)
        .where(and(eq(articles.id, articleId), eq(articles.source, BOT_DRAFT_SOURCE), eq(articles.status, "published"), personalOwnershipWhere(bot)))
        .returning();
      return updated;
    },
    { reason: `bot-draft-visibility-breaking-clear:${bot.name}` },
  );
  if (!row) {
    throw new BotDraftError(409, "not_published", "تغيّرت حالة المادة أثناء تحديث الظهور", { status: "unknown" });
  }

  if (input.newsType !== undefined && input.newsType !== existing!.newsType) {
    await syncEnglishNewsType(row.id, input.newsType);
  }

  invalidateAdminListCaches();
  const { queueBotDraftVisibilityEffects } = await import("./botDraftPublishEffects");
  queueBotDraftVisibilityEffects(row, existing!.newsType, bot.name);
  const changed = Object.keys(input).join(",");
  await recordEvent(
    row.id,
    row.authorId,
    "updated",
    `حدّث البوت «${bot.name}» ظهور الخبر (${changed})`,
    bot,
    existing!.sourceMetadata?.clientReference,
    ctx,
    row,
    existing!,
  );
  console.log(`[BotDrafts] visibility ${row.id} by bot=${bot.name} fields=${changed}`);
  return toBotDraftResponse(row, await categorySlugFor(row.categoryId));
}

/** نفس مزامنة زر العاجل في اللوحة: ترجمة EN المرتبطة عبر seoMetadata.sourceArticleId. */
async function syncEnglishNewsType(articleId: string, newsType: string): Promise<void> {
  try {
    const updatedEn = await db
      .update(enArticles)
      .set({ newsType, updatedAt: new Date() })
      .where(sql`${enArticles.seoMetadata}->>'sourceArticleId' = ${articleId}`)
      .returning({ id: enArticles.id });
    if (isBreakingNewsType(newsType) && updatedEn.length > 0) {
      await clearOtherEnBreakingArticles(updatedEn[0].id);
    }
  } catch (error) {
    console.warn(`[BotDrafts] EN newsType sync failed for ${articleId}:`, error);
  }
}

async function recordEvent(
  articleId: string,
  actorId: string,
  action: "created" | "updated" | "published" | "deleted" | "unpublished",
  summary: string,
  bot: BotIdentity,
  clientReference: string | undefined,
  ctx: BotRequestContext,
  newValue: ArticleRow,
  oldValue?: ArticleRow,
  activityAction?: string,
  extraMetadata?: Record<string, unknown>,
): Promise<void> {
  actorId = bot.personal?.userId ?? actorId;
  // حساب شخصي (توكن أو موصل): الوصف باسم الحساب المقروء بدل المعرّف التقني publisher-<id>.
  const displayName = bot.personal?.name?.trim() || bot.personal?.label?.trim();
  if (displayName) summary = summary.split(`«${bot.name}»`).join(`«${displayName}»`);
  const metadata = {
    ...(bot.personal ? { userId: bot.personal.userId, tokenId: bot.personal.tokenId } : {}),
    bot: bot.name,
    ...(displayName ? { botDisplayName: displayName } : {}),
    clientReference: clientReference ?? null,
    channel: ctx.userAgent === "MCP bridge" ? "mcp" : "bot-drafts-api",
    ...extraMetadata,
  };
  // تعديلات البوت تمر بسجل النسخ نفسه الذي يمر به المحرر: نسخة كاملة وقيم قبل وبعد
  // لكل حقل (الصورة ومصدرها والمتن…)، لا وصف الحدث وحده. الحذف يبقى حدثًا فقط.
  const alreadyAudited = isLegacyNashr(bot) && (action === "created" || action === "published"
    || summary.includes("المسودة جاهزة للنشر") || summary.includes("جدول البوت")
    || summary.includes("موعد النشر") || summary.includes("الجدولة وأعاد"));
  const history = alreadyAudited ? Promise.resolve(null) :
    action === "deleted" && activityAction !== "archived"
      ? logArticleEvent({ articleId, eventType: action, actorId, summary, metadata })
      : recordArticleSave({ before: oldValue ?? null, after: newValue, actorId, summary, metadata });
  await Promise.all([
    history.catch((error) => console.error("[BotDrafts] article event log failed:", error)),
    logActivity({
      userId: actorId,
      action: activityAction ?? action,
      entityType: "article",
      entityId: articleId,
      oldValue: oldValue ? { title: oldValue.title, status: oldValue.status } : undefined,
      newValue: {
        title: newValue.title,
        status: newValue.status,
        ...(newValue.reviewNotes ? { reviewNotes: newValue.reviewNotes } : {}),
      },
      metadata: { ...metadata, ip: ctx.ip, userAgent: ctx.userAgent },
    }).catch((error) => console.error("[BotDrafts] activity log failed:", error)),
  ]);
}
