/**
 * أدوات المحادثة — ما يستدعيه البوت أثناء الحديث ليرى البيانات قبل أن يجيب.
 * بخلاف القدرات المجدولة (بطاقة ثابتة)، الأداة تأخذ معطيات وتعيد بيانات خام مختصرة
 * يقرؤها النموذج ويجيب بها على السؤال نفسه. كلها قراءة فقط.
 * كل أداة مربوطة بصلاحية: البوت لا يرى إلا ما يراه المسؤول الذي يحادثه.
 */
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import { articles, categories, comments } from "@shared/schema";
import { CAPABILITY_HANDLERS } from "./capabilities";

/** سياق المسؤول الذي يحادث البوت: نطاق الرؤية يطابق /api/admin/articles. */
export interface ChatToolContext {
  userId: string;
  /** false = يرى مقالاته فقط (كاتبًا أو مراسلًا)، كما في قائمة المقالات في اللوحة. */
  canViewAllArticles: boolean;
}

/** نفس قاعدة /api/admin/articles (server/routes.ts): من لا يملك رؤية الكل يرى مقالاته فقط. */
export const VIEW_ALL_ARTICLE_ROLES = ["admin", "system_admin", "editor", "chief_editor", "content_manager"];
export function canViewAllArticles(perms: string[], role: string | null | undefined): boolean {
  return perms.includes("*") || perms.includes("articles.view_all") || perms.includes("articles.manage") || VIEW_ALL_ARTICLE_ROLES.includes(role ?? "");
}

function articleScope(ctx: ChatToolContext) {
  return ctx.canViewAllArticles ? undefined : or(eq(articles.authorId, ctx.userId), eq(articles.reporterId, ctx.userId));
}

export interface ChatTool {
  name: string;
  /** وصف للنموذج: متى يستخدمها وماذا تعيد. */
  description: string;
  /** شكل المعطيات كما يُكتب للنموذج. */
  argsHint: string;
  /** وصف عربي قصير يظهر للمسؤول تحت الرد («اطلع على: …»). */
  labelAr: string;
  /** صلاحية المسؤول المطلوبة (أي منها يكفي). */
  permissions: string[];
  args: z.ZodType<Record<string, unknown>>;
  run: (args: Record<string, unknown>, ctx: ChatToolContext) => Promise<unknown>;
}

const clip = (t: string | null | undefined, n: number) => {
  const s = (t ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};
const ageMinutes = (d: Date | string | null) => (d ? Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60_000)) : null);
/** تاريخ ووقت بتوقيت الرياض، أرقام لاتينية. */
const riyadh = (d: Date | string | null) =>
  d ? new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", dateStyle: "medium", timeStyle: "short" }).format(new Date(d)) : null;

const COMMENT_STATUSES = ["pending", "flagged", "approved", "rejected"] as const;

const listComments: ChatTool = {
  name: "comments_list",
  description: "يجلب تعليقات القراء بنصها وعنوان مقالها وعمرها. مفيد لـ: أقدم التعليقات المعلقة، أحدث المعلّمة، تعليقات مقال معين.",
  argsHint: '{"status":"pending|flagged|approved|rejected","order":"oldest|newest","limit":1-10,"articleQuery":"كلمة من عنوان المقال (اختياري)"}',
  labelAr: "تعليقات القراء",
  permissions: ["comments.view", "comments.approve"],
  args: z
    .object({
      status: z.enum(COMMENT_STATUSES).default("pending"),
      order: z.enum(["oldest", "newest"]).default("oldest"),
      limit: z.coerce.number().int().min(1).max(10).default(5),
      articleQuery: z.string().trim().max(80).optional(),
    })
    .strip(),
  run: async (a) => {
    const conds = [eq(comments.status, a.status as string)];
    if (a.articleQuery) conds.push(ilike(articles.title, `%${a.articleQuery}%`));
    const rows = await db
      .select({ id: comments.id, content: comments.content, createdAt: comments.createdAt, title: articles.title, aiClass: comments.aiClassification })
      .from(comments)
      .innerJoin(articles, eq(articles.id, comments.articleId))
      .where(and(...conds))
      .orderBy(a.order === "newest" ? desc(comments.createdAt) : asc(comments.createdAt))
      .limit(a.limit as number);
    const [count] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(comments)
      .where(eq(comments.status, a.status as string));
    return {
      totalWithStatus: Number(count?.n ?? 0),
      comments: rows.map((r) => ({
        id: r.id,
        text: clip(r.content, 280),
        article: clip(r.title, 120),
        postedAt: riyadh(r.createdAt),
        ageMinutes: ageMinutes(r.createdAt),
        aiClassification: r.aiClass ?? null,
      })),
    };
  },
};

const commentsStats: ChatTool = {
  name: "comments_stats",
  description: "أرقام طابور التعليقات: المعلق والمعلّم وعمر أقدمها، وحركة آخر 24 ساعة.",
  argsHint: "{}",
  labelAr: "أرقام التعليقات",
  permissions: ["comments.view", "comments.approve"],
  args: z.object({}).strip(),
  run: async () => (await CAPABILITY_HANDLERS["comments.queue_digest"]()).card,
};

const ARTICLE_STATUSES = ["published", "draft", "scheduled", "archived"] as const;

const searchArticles: ChatTool = {
  name: "articles_search",
  description: "يبحث في المقالات بكلمة من العنوان، أو يجلب أحدثها، مع الحالة والتصنيف وعدد القراءات ووقت النشر.",
  argsHint: '{"query":"كلمة (اختياري)","status":"published|draft|scheduled|archived (اختياري)","limit":1-10}',
  labelAr: "بحث المقالات",
  permissions: ["articles.view", "articles.create", "articles.edit_any"],
  args: z
    .object({
      query: z.string().trim().max(80).optional(),
      status: z.enum(ARTICLE_STATUSES).optional(),
      limit: z.coerce.number().int().min(1).max(10).default(5),
    })
    .strip(),
  run: async (a, ctx) => {
    const conds = [articleScope(ctx)];
    if (a.query) conds.push(or(ilike(articles.title, `%${a.query}%`), ilike(articles.excerpt, `%${a.query}%`)));
    if (a.status) conds.push(eq(articles.status, a.status as string));
    const rows = await db
      .select({
        id: articles.id,
        title: articles.title,
        status: articles.status,
        reviewStatus: articles.reviewStatus,
        views: articles.views,
        publishedAt: articles.publishedAt,
        scheduledAt: articles.scheduledAt,
        updatedAt: articles.updatedAt,
        category: categories.nameAr,
      })
      .from(articles)
      .leftJoin(categories, eq(categories.id, articles.categoryId))
      .where(and(...conds))
      .orderBy(desc(sql`coalesce(${articles.publishedAt}, ${articles.updatedAt})`))
      .limit(a.limit as number);
    return rows.map((r) => ({
      id: r.id,
      title: clip(r.title, 140),
      status: r.status,
      reviewStatus: r.reviewStatus,
      category: r.category,
      views: r.views,
      publishedAt: riyadh(r.publishedAt),
      scheduledAt: riyadh(r.scheduledAt),
      lastEditedAt: riyadh(r.updatedAt),
    }));
  },
};

const topArticles: ChatTool = {
  name: "articles_top",
  description: "الأكثر قراءة مما نُشر في آخر عدد من الساعات، مع عدد التعليقات المنشورة لكل مادة.",
  argsHint: '{"hours":1-168,"limit":1-10}',
  labelAr: "الأكثر قراءة",
  permissions: ["articles.view", "analytics.view"],
  args: z
    .object({
      hours: z.coerce.number().int().min(1).max(168).default(24),
      limit: z.coerce.number().int().min(1).max(10).default(5),
    })
    .strip(),
  run: async (a) => {
    const since = new Date(Date.now() - (a.hours as number) * 3600_000);
    const rows = await db
      .select({
        title: articles.title,
        views: articles.views,
        publishedAt: articles.publishedAt,
        comments: sql<number>`(select count(*)::int from ${comments} c where c.article_id = ${articles.id} and c.status = 'approved')`,
      })
      .from(articles)
      .where(and(eq(articles.status, "published"), gte(articles.publishedAt, since)))
      .orderBy(desc(articles.views))
      .limit(a.limit as number);
    return rows.map((r) => ({ title: clip(r.title, 140), views: r.views, approvedComments: Number(r.comments), publishedAt: riyadh(r.publishedAt) }));
  },
};

const draftsQueue: ChatTool = {
  name: "articles_review_queue",
  description: "المواد التي تنتظر المراجعة أو أُعيدت للتعديل، والمجدولة التي فات موعد نشرها، بالأقدم أولًا.",
  argsHint: '{"which":"pending_review|needs_changes|overdue_scheduled","limit":1-10}',
  labelAr: "طابور المراجعة",
  permissions: ["articles.view", "articles.publish", "articles.edit_any"],
  args: z
    .object({
      which: z.enum(["pending_review", "needs_changes", "overdue_scheduled"]).default("pending_review"),
      limit: z.coerce.number().int().min(1).max(10).default(5),
    })
    .strip(),
  run: async (a, ctx) => {
    const base =
      a.which === "overdue_scheduled"
        ? and(eq(articles.status, "scheduled"), isNotNull(articles.scheduledAt), lt(articles.scheduledAt, new Date(Date.now() - 10 * 60_000)))
        : and(eq(articles.status, "draft"), inArray(articles.reviewStatus, [a.which as string]));
    const where = and(base, articleScope(ctx));
    const rows = await db
      .select({ title: articles.title, updatedAt: articles.updatedAt, scheduledAt: articles.scheduledAt, articleType: articles.articleType })
      .from(articles)
      .where(where)
      .orderBy(a.which === "overdue_scheduled" ? asc(articles.scheduledAt) : asc(articles.updatedAt))
      .limit(a.limit as number);
    return rows.map((r) => ({
      title: clip(r.title, 140),
      type: r.articleType,
      lastEditedAt: riyadh(r.updatedAt),
      waitingMinutes: ageMinutes(r.updatedAt),
      scheduledAt: riyadh(r.scheduledAt),
    }));
  },
};

/** القدرات المجدولة متاحة أيضًا كأدوات تعيد ملخصها (للأسئلة العامة عن الحالة). */
function capabilityTool(name: string, key: string, labelAr: string, description: string, permissions: string[], needsAllArticles = false): ChatTool {
  return {
    name,
    description,
    argsHint: "{}",
    labelAr,
    permissions,
    args: z.object({}).strip(),
    run: async (_a, ctx) => {
      // الملخص يغطي مقالات الجميع: لمن لا يرى إلا مقالاته يُرفض بسبب واضح
      if (needsAllArticles && !ctx.canViewAllArticles) return { error: "هذا الملخص يشمل مواد كل المحررين، وصلاحيتك تقتصر على موادك. استخدم طابور المراجعة أو البحث." };
      return (await CAPABILITY_HANDLERS[key]()).card;
    },
  };
}

export const CHAT_TOOLS: ChatTool[] = [
  listComments,
  commentsStats,
  searchArticles,
  topArticles,
  draftsQueue,
  capabilityTool("ai_models_health", "ai_ops.models_health", "صحة النماذج", "حالة نماذج الذكاء الاصطناعي (العامل والمتعثر) والميزانيات.", ["agent_studio.view"]),
  capabilityTool("ai_spend_today", "ai_ops.spend_watch", "إنفاق الذكاء", "إنفاق الذكاء الاصطناعي اليوم لكل ميزة وأي قفزة عن المعتاد.", ["agent_studio.view"]),
  capabilityTool("server_health", "ops.system_health", "صحة الخادم", "حالة الخادم: القاعدة وازدحامها والذاكرة والتأخر.", ["agent_studio.view"]),
  capabilityTool("publishing_digest", "editorial.drafts_digest", "ملخص النشر", "ملخص المسودات والمراجعة والمجدول وما نُشر في 24 ساعة.", ["articles.view", "articles.publish"], true),
];

export function getChatTool(name: string): ChatTool | undefined {
  return CHAT_TOOLS.find((t) => t.name === name);
}

/** الأدوات التي يملك المسؤول صلاحيتها. */
export function toolsForPermissions(perms: string[]): ChatTool[] {
  const all = perms.includes("*");
  return CHAT_TOOLS.filter((t) => all || t.permissions.some((p) => perms.includes(p)));
}

/** نتيجة الأداة كنص للنموذج، بسقف حجم حتى لا تتضخم التكلفة. */
export function serializeToolResult(result: unknown, maxChars = 6000): string {
  const json = JSON.stringify(result ?? null);
  return json.length > maxChars ? `${json.slice(0, maxChars)}…(مقتطع)` : json;
}
