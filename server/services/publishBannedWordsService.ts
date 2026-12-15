/**
 * كلمات محظورة من النشر — القراءة والكتابة والفحص عند النشر.
 *
 * المنع يفشل مفتوحًا: أي خطأ في قراءة القائمة (جدول غير موجود بعد، انقطاع
 * قاعدة البيانات) لا يوقف النشر، بل يُسجَّل ويمر الخبر. تعطّل غرفة الأخبار
 * أسوأ من مرور كلمة.
 */
import { and, desc, eq, gte, sql } from "drizzle-orm";
import * as Sentry from "@sentry/node";
import { articles, publishBannedWordBlocks, publishBannedWordHolds, publishBannedWords, users } from "@shared/schema";
import {
  BANNED_WORD_CODE,
  BANNED_WORD_HOLD_PERMISSION,
  REFERRED_TO_CHIEF_CODE,
  bannedWordHoldMessage,
  bannedWordMessage,
  cleanBannedWordInput,
  findBannedWords,
  newlyIntroducedBannedWords,
  normalizeBannedText,
  type BannedWordContent,
  type BannedWordEntry,
  type BannedWordMatch,
} from "@shared/publishBannedWords";
import { db } from "../db";
import { memoryCache } from "../memoryCache";
import { getEffectiveUserPermissions } from "../rbac";
import { isPublishingStatus } from "./publishGateRules";
import { openPublishHold, resolvePublishHolds, type HoldLanguage } from "./publishHoldService";
import { denyReferredPublish } from "./publishReferralService";

// لكل نسخة خادم ذاكرتها؛ تعديل القائمة يصل النسخة الأخرى خلال هذه المدة.
const ACTIVE_WORDS_CACHE_ID = "publish-banned-words:active";
const ACTIVE_WORDS_TTL_MS = 15 * 1000;
const IMPACT_WINDOW_DAYS = 30;

export class PublishBannedWordsError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "PublishBannedWordsError";
  }
}

export type BannedWordDenial = {
  httpStatus: number;
  message: string;
  code: typeof BANNED_WORD_CODE | typeof REFERRED_TO_CHIEF_CODE;
  bannedWords: BannedWordMatch[];
  /** يقبل الحجز (ليس تعديلًا لمادة منشورة): يُحفظ مسودة بانتظار رئيس التحرير. */
  holdable: boolean;
  /** فُتح الحجز فعلًا في هذا الطلب (المكتب، البوت، النشر السريع). */
  held: boolean;
  holdMessage: string;
};

export type BannedWordSurface = "dashboard" | "desk" | "bot" | "email" | "whatsapp" | "schedule";

async function activeWords(): Promise<BannedWordEntry[]> {
  const cached = memoryCache.get<BannedWordEntry[]>(ACTIVE_WORDS_CACHE_ID);
  if (cached) return cached;
  const rows = await db
    .select({ id: publishBannedWords.id, word: publishBannedWords.word })
    .from(publishBannedWords)
    .where(eq(publishBannedWords.isActive, true));
  memoryCache.set(ACTIVE_WORDS_CACHE_ID, rows, ACTIVE_WORDS_TTL_MS);
  return rows;
}

function invalidateActiveWords(): void {
  memoryCache.delete(ACTIVE_WORDS_CACHE_ID);
}

/** المسؤول ومدير النظام ("*") ومن مُنح «اعتماد الأخبار المحجوزة» يُستثنون: القرار قرارهم. */
async function isExempt(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const permissions = await getEffectiveUserPermissions(userId);
  return permissions.includes("*") || permissions.includes(BANNED_WORD_HOLD_PERMISSION);
}

async function recordBlocks(input: {
  matches: BannedWordMatch[];
  articleId?: string | null;
  articleTitle?: unknown;
  actorId?: string | null;
  actorLabel?: string | null;
  action: "publish" | "schedule" | "edit";
  surface: BannedWordSurface;
}): Promise<void> {
  try {
    const title = typeof input.articleTitle === "string" ? input.articleTitle.slice(0, 300) : null;
    await db.insert(publishBannedWordBlocks).values(
      input.matches.map((match) => ({
        wordId: match.id,
        word: match.word,
        articleId: input.articleId ?? null,
        articleTitle: title,
        actorId: input.actorId ?? null,
        actorLabel: input.actorLabel ?? null,
        action: input.action,
        surface: input.surface,
      })),
    );
    for (const match of input.matches) {
      await db
        .update(publishBannedWords)
        .set({ blockedCount: sql`${publishBannedWords.blockedCount} + 1` })
        .where(eq(publishBannedWords.id, match.id));
    }
  } catch (error) {
    console.error("[publish-banned-words] تعذر تسجيل محاولة المنع", error);
  }
}

/**
 * يعيد null إن جاز الحفظ، أو رفضًا جاهزًا للإرسال.
 *
 * - `nextStatus` ليست نشرًا ولا جدولة → لا فحص (المسودة تُحفظ دائمًا).
 * - انتقال إلى نشر/جدولة → يُمنع إن وردت أي كلمة مفعّلة.
 * - تعديل مادة منشورة/مجدولة أصلًا (`previous` وحالتها نشر) → تُمنع فقط
 *   الكلمة التي أُدخلت بهذا الحفظ.
 */
async function isArabicDraft(articleId: string, language: HoldLanguage | undefined): Promise<boolean> {
  if (language && language !== "ar") return false;
  const [row] = await db.select({ status: articles.status }).from(articles).where(eq(articles.id, articleId)).limit(1);
  return row?.status === "draft";
}

export async function denyBannedWords(input: {
  userId: string | null | undefined;
  nextStatus: unknown;
  content: BannedWordContent;
  previous?: (BannedWordContent & { status?: unknown }) | null;
  articleId?: string | null;
  actorLabel?: string | null;
  surface: BannedWordSurface;
  /**
   * يفتح الحجز هنا حين يكون الخبر محفوظًا أصلًا (articleId) ويبقى مسودة بعد
   * الرفض: «مكتب سبق» و«نشر سبق» والنشر السريع. مسارا اللوحة يحجزان بعد الحفظ
   * (holdBannedOnSave في publishGate.ts) فلا يمرّران هذا.
   */
  hold?: { language?: HoldLanguage; scheduledAt?: unknown } | null;
}): Promise<BannedWordDenial | null> {
  if (!isPublishingStatus(input.nextStatus)) return null;
  // خبر محال لرئيس التحرير (12-10): لا ينشره غيره ولا مسؤول النظام، من أي مسار.
  const referred = await denyReferredPublish({ userId: input.userId, articleId: input.articleId, nextStatus: input.nextStatus });
  if (referred) {
    return { ...referred, bannedWords: [], holdable: false, held: false, holdMessage: referred.message };
  }
  try {
    const words = await activeWords();
    if (words.length === 0) return null;

    const alreadyLive = Boolean(input.previous) && isPublishingStatus(input.previous?.status);
    const matches = alreadyLive
      ? newlyIntroducedBannedWords(words, input.previous!, input.content)
      : findBannedWords(words, input.content);
    if (matches.length === 0) {
      // حذف المحرر الكلمة ونشر: لا حاجة لقرار رئيس التحرير بعد الآن.
      if (input.articleId) void resolvePublishHolds(input.articleId, "cleared", input.userId);
      return null;
    }
    // المعتمِد ينشر مباشرة؛ حجزه يُغلق بعد نجاح النشر (settleDecidedHolds).
    if (await isExempt(input.userId)) return null;

    const actorLabel = input.actorLabel ?? (await bannedWordActorLabel(input.userId));
    const holdable = !alreadyLive;
    // يُحجز ما هو مسودة فعلًا؛ المجدول قبل إضافة الكلمة يبقى رفضًا كما كان.
    const held = Boolean(holdable && input.hold && input.articleId && (await isArabicDraft(input.articleId, input.hold?.language)));
    if (held) {
      await openPublishHold({
        articleId: input.articleId!,
        language: input.hold?.language,
        title: input.content.title,
        matches,
        requestedStatus: input.nextStatus === "scheduled" ? "scheduled" : "published",
        scheduledAt: input.hold?.scheduledAt,
        actorId: input.userId ?? null,
        actorLabel,
        surface: input.surface,
      });
    }

    await recordBlocks({
      matches,
      articleId: input.articleId,
      articleTitle: input.content.title,
      actorId: input.userId,
      actorLabel,
      action: alreadyLive ? "edit" : input.nextStatus === "scheduled" ? "schedule" : "publish",
      surface: input.surface,
    });
    const holdMessage = bannedWordHoldMessage(matches);
    return {
      httpStatus: 422,
      message: held ? holdMessage : bannedWordMessage(matches),
      code: BANNED_WORD_CODE,
      bannedWords: matches,
      holdable,
      held,
      holdMessage,
    };
  } catch (error) {
    console.error("[publish-banned-words] تعذر الفحص — يمر النشر", error);
    Sentry.captureException(error, { tags: { subsystem: "publish-banned-words" } });
    return null;
  }
}

/**
 * لحظة النشر المجدول: خبر جُدول ثم أُضيفت كلمة محظورة بعد آخر حفظ له.
 * فحص الجدولة لم يرَ الكلمة لأنها لم تكن موجودة، فنعيد الخبر مسودة ونفتح
 * حجزًا لرئيس التحرير بدل نشره (بلاغ 12-07: «وزير الشؤون الإسلامية»).
 *
 * الكلمات الأقدم من آخر حفظ فحصها الحفظ نفسه (ومرّت لأن صاحبها معتمِد أو لم
 * تكن في النص)، فلا تُعاد هنا حتى لا يُحجز ما قرّر رئيس التحرير جدولته.
 * يفشل مفتوحًا مثل بقية المنع. يعيد true إن حُجز الخبر ولم يُنشر.
 */
export async function holdScheduledArticleIfBanned(article: {
  id: string;
  title?: unknown;
  subtitle?: unknown;
  excerpt?: unknown;
  content?: unknown;
  seo?: unknown;
  scheduledAt?: Date | null;
  updatedAt?: Date | null;
  authorId?: string | null;
}): Promise<boolean> {
  try {
    const savedAt = article.updatedAt instanceof Date ? article.updatedAt.getTime() : 0;
    const rows = await db
      .select({ id: publishBannedWords.id, word: publishBannedWords.word, createdAt: publishBannedWords.createdAt })
      .from(publishBannedWords)
      .where(eq(publishBannedWords.isActive, true));
    const newer = rows.filter((row) => row.createdAt.getTime() > savedAt).map(({ id, word }) => ({ id, word }));
    if (newer.length === 0) return false;
    const matches = findBannedWords(newer, article);
    if (matches.length === 0) return false;

    const [moved] = await db
      .update(articles)
      .set({ status: "draft", updatedAt: new Date() })
      .where(and(eq(articles.id, article.id), eq(articles.status, "scheduled")))
      .returning({ id: articles.id });
    // غيّر أحد الحالة في اللحظة نفسها: لا نحجز ولا ننشر من هنا.
    if (!moved) return true;

    const actorLabel = "جدولة تلقائية";
    await openPublishHold({
      articleId: article.id,
      language: "ar",
      title: article.title,
      matches,
      requestedStatus: "published",
      actorId: article.authorId ?? null,
      actorLabel,
      surface: "schedule",
    });
    // openPublishHold يبتلع أخطاءه: إن لم يوجد حجز مفتوح بعده نعيد الجدولة
    // حتى لا يبقى الخبر مسودة بلا قرار ولا تنبيه (يفشل مفتوحًا فيُنشر).
    const [pending] = await db
      .select({ id: publishBannedWordHolds.id })
      .from(publishBannedWordHolds)
      .where(and(eq(publishBannedWordHolds.articleId, article.id), eq(publishBannedWordHolds.status, "pending")))
      .limit(1);
    if (!pending) {
      await db
        .update(articles)
        .set({ status: "scheduled" })
        .where(and(eq(articles.id, article.id), eq(articles.status, "draft")));
      return false;
    }
    await recordBlocks({
      matches,
      articleId: article.id,
      articleTitle: article.title,
      actorId: article.authorId ?? null,
      actorLabel,
      action: "schedule",
      surface: "schedule",
    });
    console.warn(`[publish-banned-words] held scheduled article ${article.id}: ${matches.map((m) => m.word).join(", ")}`);
    return true;
  } catch (error) {
    console.error("[publish-banned-words] تعذر فحص الخبر المجدول — يمر النشر", error);
    Sentry.captureException(error, { tags: { subsystem: "publish-banned-words", stage: "scheduled" } });
    return false;
  }
}

// ── صفحة الإدارة ─────────────────────────────────────────────────────

export async function listBannedWords() {
  const monthAgo = new Date(Date.now() - IMPACT_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const [words, blocks, [monthly]] = await Promise.all([
    db.select().from(publishBannedWords).orderBy(desc(publishBannedWords.createdAt)),
    db
      .select()
      .from(publishBannedWordBlocks)
      .orderBy(desc(publishBannedWordBlocks.createdAt))
      .limit(20),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(publishBannedWordBlocks)
      .where(gte(publishBannedWordBlocks.createdAt, monthAgo)),
  ]);
  return {
    words: words.map((row) => ({
      id: row.id,
      word: row.word,
      note: row.note,
      isActive: row.isActive,
      blockedCount: row.blockedCount,
      source: row.source,
      sourceLabel: row.sourceLabel,
      createdAt: row.createdAt.toISOString(),
    })),
    recentBlocks: blocks.map((row) => ({
      id: row.id,
      word: row.word,
      articleId: row.articleId,
      articleTitle: row.articleTitle,
      actorLabel: row.actorLabel,
      action: row.action,
      surface: row.surface,
      createdAt: row.createdAt.toISOString(),
    })),
    blockedThisMonth: monthly?.total ?? 0,
  };
}

/**
 * «فحص قبل الحفظ»: كم خبرًا منشورًا آخر 30 يومًا وردت فيه العبارة. ILIKE يختار
 * المرشحين بسرعة ثم نطبّق المطابقة الدقيقة نفسها التي يطبّقها المنع.
 */
export async function previewBannedWordImpact(rawWord: unknown) {
  const word = cleanBannedWordInput(rawWord);
  if (!word) throw new PublishBannedWordsError(400, "اكتب كلمة أو عبارة من حرفين على الأقل");
  const since = new Date(Date.now() - IMPACT_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  // الترشيح في القاعدة بالتوحيد نفسه (همزات، تشكيل، تطويل) وعلى كل الحقول
  // التي يفحصها المنع، ثم المطابقة الدقيقة في الكود.
  const firstToken = normalizeBannedText(word).split(" ")[0];
  const pattern = `%${firstToken.replace(/[%_\\]/g, "\\$&")}%`;
  const haystack = sql`regexp_replace(translate(lower(concat_ws(' ', ${articles.title}, ${articles.subtitle}, ${articles.excerpt}, ${articles.content}, ${articles.seo}::text)), ${"\u0623\u0625\u0622\u0671\u0649\u0629\u0624\u0626"}, ${"\u0627\u0627\u0627\u0627\u064A\u0647\u0648\u064A"}), ${"[\u064B-\u0652\u0670\u0640]"}, '', 'g')`;
  const candidates = await db
    .select({
      id: articles.id,
      title: articles.title,
      subtitle: articles.subtitle,
      excerpt: articles.excerpt,
      content: articles.content,
      seo: articles.seo,
      publishedAt: articles.publishedAt,
    })
    .from(articles)
    .where(
      and(
        eq(articles.status, "published"),
        gte(articles.publishedAt, since),
        sql`${haystack} like ${pattern}`,
      ),
    )
    .orderBy(desc(articles.publishedAt))
    .limit(500);
  const entry = [{ id: "preview", word }];
  const hits = candidates.filter((row) => findBannedWords(entry, row).length > 0);
  return {
    word,
    days: IMPACT_WINDOW_DAYS,
    count: hits.length,
    samples: hits.slice(0, 4).map((row) => ({
      id: row.id,
      title: row.title,
      publishedAt: row.publishedAt ? row.publishedAt.toISOString() : null,
    })),
  };
}

export async function addBannedWord(input: {
  word: unknown;
  note?: unknown;
  actorId: string | null;
  source?: "dashboard" | "bot";
  sourceLabel?: string | null;
}) {
  const word = cleanBannedWordInput(input.word);
  if (!word) throw new PublishBannedWordsError(400, "اكتب كلمة أو عبارة من حرفين على الأقل");
  const note = typeof input.note === "string" && input.note.trim() ? input.note.trim().slice(0, 300) : null;
  const normalizedWord = normalizeBannedText(word);
  const [existing] = await db
    .select({ id: publishBannedWords.id })
    .from(publishBannedWords)
    .where(eq(publishBannedWords.normalizedWord, normalizedWord))
    .limit(1);
  if (existing) throw new PublishBannedWordsError(409, `«${word}» موجودة في القائمة`);
  const [row] = await db
    .insert(publishBannedWords)
    .values({
      word,
      normalizedWord,
      note,
      addedBy: input.actorId,
      source: input.source ?? "dashboard",
      sourceLabel: input.sourceLabel ?? null,
    })
    .returning({ id: publishBannedWords.id });
  invalidateActiveWords();
  return row;
}

/**
 * إضافة البوت (Grok Bot): كلمة أو قائمة، تعمل فورًا. المكرر يُعاد في `existing`
 * ولا يُعد خطأ. لا حذف ولا إيقاف من البوت: ذاك من اللوحة فقط.
 */
export async function addBannedWordsFromBot(input: { words: string[]; note?: unknown; botName: string }) {
  const added: Array<{ id: string; word: string }> = [];
  const existing: string[] = [];
  for (const word of input.words) {
    try {
      const row = await addBannedWord({
        word,
        note: input.note,
        actorId: null,
        source: "bot",
        sourceLabel: input.botName,
      });
      added.push({ id: row.id, word });
    } catch (error) {
      if (error instanceof PublishBannedWordsError && error.status === 409) existing.push(word);
      else if (error && typeof error === "object" && (error as { code?: string }).code === "23505") existing.push(word);
      else throw error;
    }
  }
  return { added, existing };
}

/** ما يراه البوت: الكلمات المفعّلة فقط. */
export async function listActiveBannedWordsForBot() {
  const rows = await db
    .select({ word: publishBannedWords.word, source: publishBannedWords.source, createdAt: publishBannedWords.createdAt })
    .from(publishBannedWords)
    .where(eq(publishBannedWords.isActive, true))
    .orderBy(desc(publishBannedWords.createdAt));
  return rows.map((row) => ({ word: row.word, source: row.source, createdAt: row.createdAt.toISOString() }));
}

export async function setBannedWordActive(id: string, isActive: boolean) {
  const [row] = await db
    .update(publishBannedWords)
    .set({ isActive, updatedAt: new Date() })
    .where(eq(publishBannedWords.id, id))
    .returning({ id: publishBannedWords.id });
  if (!row) throw new PublishBannedWordsError(404, "الكلمة غير موجودة");
  invalidateActiveWords();
  return row;
}

export async function removeBannedWord(id: string) {
  const [row] = await db
    .delete(publishBannedWords)
    .where(eq(publishBannedWords.id, id))
    .returning({ id: publishBannedWords.id });
  if (!row) throw new PublishBannedWordsError(404, "الكلمة غير موجودة");
  invalidateActiveWords();
  return row;
}

/** وصف من حاول النشر كما يظهر في السجل: الدور لا الاسم. */
export async function bannedWordActorLabel(userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  try {
    const [row] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
    return row?.role ?? null;
  } catch {
    return null;
  }
}
