/**
 * طلبات التنفيذ (المرحلة 3) — ما يفعله البوت بطلب المسؤول، بعد «نفّذ» منه وبصلاحياته.
 *
 * لكل إجراء مرحلتان:
 * - prepare: يقرأ الهدف ويتحقق من الصلاحية والقيود، ويكتب سطرًا واحدًا بما سيفعله بالضبط.
 *   لا يغيّر شيئًا. إذا التبس الهدف أو امتنع الإجراء يعيد سببًا يقرؤه النموذج فيسأل أو يشرح.
 * - execute: يُستدعى عند «نفّذ» فقط. يعيد التحقق، ويرفض إذا تغيّر الهدف منذ البطاقة،
 *   ثم يمر بنفس منطق شاشة اللوحة (لا منطق موازٍ) ويسجّل في سجل التدقيق.
 *
 * ممنوع على أي بوت: منح أدوار الإدارة العليا، حذف الحسابات، تغيير دور من طلب، الحذف الجماعي.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../db";
import { articles, categories, comments, insertCategorySchema, users } from "@shared/schema";
import { SUPERUSER_ROLE_NAMES } from "@shared/rbac-constants";
import { logActivity } from "../../rbac";
import { storage } from "../../storage";
import { memoryCache } from "../../memoryCache";
import { syncCommentPoints } from "../commentLoyalty";
import { UserAdminError, getUserProfile, listUsers, loadActor, saveUser } from "../userAdminService";

export interface ActionContext {
  userId: string;
  perms: string[];
  agentName: string;
  ip?: string;
  userAgent?: string;
}

export type PrepareResult =
  | {
      ok: true;
      summaryAr: string;
      details: Array<{ label: string; value: string }>;
      targetId: string | null;
      targetVersion: string | null;
      payload: Record<string, unknown>;
    }
  | { ok: false; messageAr: string };

export interface ExecuteResult {
  resultAr: string;
  link: string | null;
}

/** خطأ مفهوم للمسؤول يظهر في البطاقة «لم تتم: …». */
export class ActionError extends Error {
  constructor(message: string, public stale = false) {
    super(message);
  }
}

export interface ChatAction {
  /** يُكتب للنموذج كاسم أداة. */
  name: string;
  description: string;
  argsHint: string;
  labelAr: string;
  /** صلاحية المسؤول المطلوبة (أي منها يكفي)، نفس ما تطلبه شاشة اللوحة. */
  permissions: string[];
  args: z.ZodType<Record<string, unknown>>;
  prepare: (args: Record<string, unknown>, ctx: ActionContext) => Promise<PrepareResult>;
  execute: (payload: Record<string, unknown>, ctx: ActionContext, targetVersion: string | null) => Promise<ExecuteResult>;
}

const clip = (t: string | null | undefined, n: number) => {
  const s = (t ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};
const days = (d: Date | string | null) => (d ? Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000)) : 0);
const STATUS_AR: Record<string, string> = { pending: "معلّق", flagged: "معلَّم للمراجعة", approved: "معتمد", rejected: "مرفوض" };

function can(perms: string[], codes: string[]): boolean {
  return perms.includes("*") || codes.some((c) => perms.includes(c));
}

// ── التعليقات: اعتماد ورفض (نفس منطق PATCH /api/admin/comments/:id/approve|reject) ──

async function loadComment(id: string) {
  const [row] = await db
    .select({
      id: comments.id,
      content: comments.content,
      status: comments.status,
      createdAt: comments.createdAt,
      moderatedAt: comments.moderatedAt,
      title: articles.title,
      slug: articles.slug,
      firstName: users.firstName,
      lastName: users.lastName,
    })
    .from(comments)
    .innerJoin(articles, eq(articles.id, comments.articleId))
    .leftJoin(users, eq(users.id, comments.userId))
    .where(eq(comments.id, id))
    .limit(1);
  return row ?? null;
}

const commentVersion = (c: { status: string; moderatedAt: Date | null }) => `${c.status}|${c.moderatedAt ? new Date(c.moderatedAt).toISOString() : ""}`;

function commentAction(kind: "approve" | "reject"): ChatAction {
  const approve = kind === "approve";
  return {
    name: approve ? "comment_approve" : "comment_reject",
    description: approve
      ? "يجهّز اعتماد تعليق قارئ ليظهر على الخبر. يحتاج معرّف التعليق (id) من comments_list أولًا."
      : "يجهّز رفض تعليق قارئ مع سبب يراه الكاتب. يحتاج معرّف التعليق (id) من comments_list أولًا، وسببًا قصيرًا.",
    argsHint: approve ? '{"commentId":"<id>"}' : '{"commentId":"<id>","reason":"سبب قصير"}',
    labelAr: approve ? "اعتماد تعليق" : "رفض تعليق",
    permissions: ["comments.moderate"],
    args: approve
      ? z.object({ commentId: z.string().trim().min(1).max(64) }).strip()
      : z.object({ commentId: z.string().trim().min(1).max(64), reason: z.string().trim().min(2).max(300) }).strip(),
    prepare: async (a) => {
      const c = await loadComment(a.commentId as string);
      if (!c) return { ok: false, messageAr: "لم أجد تعليقًا بهذا المعرّف. اجلب التعليقات أولًا واستخدم id كما ورد." };
      const target = approve ? "approved" : "rejected";
      if (c.status === target) return { ok: false, messageAr: `التعليق ${STATUS_AR[target]} أصلًا، فلا حاجة لشيء.` };
      const author = `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim() || "قارئ";
      const details = [
        { label: "التعليق", value: `«${clip(c.content, 180)}»` },
        { label: "الخبر", value: clip(c.title, 90) },
        { label: "الحالة الآن", value: `${STATUS_AR[c.status] ?? c.status} منذ ${days(c.createdAt)} يومًا` },
      ];
      if (!approve) details.push({ label: "السبب", value: clip(a.reason as string, 160) });
      return {
        ok: true,
        summaryAr: approve
          ? `سأعتمد تعليق «${clip(author, 30)}» على خبر «${clip(c.title, 60)}»، فيظهر للقراء`
          : `سأرفض تعليق «${clip(author, 30)}» على خبر «${clip(c.title, 60)}»`,
        details,
        targetId: c.id,
        targetVersion: commentVersion(c),
        payload: approve ? { commentId: c.id } : { commentId: c.id, reason: a.reason },
      };
    },
    execute: async (p, ctx, version) => {
      const id = p.commentId as string;
      const current = await loadComment(id);
      if (!current) throw new ActionError("التعليق لم يعد موجودًا");
      if (version && commentVersion(current) !== version) {
        throw new ActionError(`تغيّر التعليق منذ البطاقة (حالته الآن ${STATUS_AR[current.status] ?? current.status})، فلم أنفّذ شيئًا`, true);
      }
      const [updated] = await db
        .update(comments)
        .set(
          approve
            ? { status: "approved", moderatedBy: ctx.userId, moderatedAt: new Date() }
            : { status: "rejected", moderatedBy: ctx.userId, moderatedAt: new Date(), moderationReason: (p.reason as string) || null },
        )
        // ذري: لا يمر إن غيّر أحد الحالة بين القراءة والكتابة
        .where(
          and(
            eq(comments.id, id),
            eq(comments.status, current.status),
            // تعديل النص من لوحة التعليقات يغيّر moderatedAt دون الحالة، فنشترط النسخة كاملة
            current.moderatedAt ? eq(comments.moderatedAt, current.moderatedAt) : isNull(comments.moderatedAt),
            eq(comments.content, current.content),
          ),
        )
        .returning({ id: comments.id });
      if (!updated) throw new ActionError("عدّل أحدهم التعليق في اللحظة نفسها، فلم أنفّذ شيئًا", true);
      syncCommentPoints(id, approve ? "approved" : "rejected");
      await logActivity({
        userId: ctx.userId,
        action: approve ? "comment_approved" : "comment_rejected",
        entityType: "comment",
        entityId: id,
        oldValue: { status: current.status },
        newValue: { status: approve ? "approved" : "rejected", ...(approve ? {} : { reason: p.reason }) },
        metadata: { ip: ctx.ip, userAgent: ctx.userAgent, via: "agent_studio", agentName: ctx.agentName },
      });
      return {
        resultAr: approve ? "التعليق ظاهر الآن على الخبر." : "رُفض التعليق ولن يظهر للقراء.",
        link: current.slug ? `/article/${current.slug}` : null,
      };
    },
  };
}

// ── التصنيفات: إنشاء (نفس منطق POST /api/categories) ──

const HEX = /^#[0-9a-fA-F]{6}$/;
export function slugFromEnglish(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

const createCategory: ChatAction = {
  name: "category_create",
  description:
    "يجهّز إنشاء تصنيف جديد. الاسم العربي والإنجليزي مطلوبان (اقترح الإنجليزي إن لم يُذكر)، واللون بصيغة #RRGGBB (حوّل اسم اللون إلى رمزه)، والصورة رابط https إن وُجد. يُنشأ مخفيًا عن القراء ما لم يطلب المسؤول إظهاره.",
  argsHint: '{"nameAr":"…","nameEn":"…","slug":"latin-slug (اختياري)","color":"#RRGGBB (اختياري)","description":"(اختياري)","heroImageUrl":"https://… (اختياري)","visible":false}',
  labelAr: "إنشاء تصنيف",
  permissions: ["categories.create"],
  args: z
    .object({
      nameAr: z.string().trim().min(2).max(60),
      nameEn: z.string().trim().min(2).max(60),
      slug: z.string().trim().max(60).optional(),
      color: z.string().trim().max(9).optional(),
      description: z.string().trim().max(300).optional(),
      heroImageUrl: z.string().trim().max(500).optional(),
      visible: z.coerce.boolean().default(false),
    })
    .strip(),
  prepare: async (a) => {
    const slug = slugFromEnglish((a.slug as string) || (a.nameEn as string));
    if (!slug) return { ok: false, messageAr: "أحتاج اسمًا إنجليزيًا بحروف لاتينية لأولّد منه المعرّف." };
    const color = (a.color as string | undefined) || null;
    if (color && !HEX.test(color)) return { ok: false, messageAr: `اللون «${color}» ليس بصيغة #RRGGBB. حوّله إلى رمز سداسي.` };
    const img = (a.heroImageUrl as string | undefined) || null;
    if (img && !/^https:\/\/\S+$/i.test(img)) return { ok: false, messageAr: "رابط الصورة يجب أن يبدأ بـ https://" };
    const [dup] = await db
      .select({ id: categories.id, nameAr: categories.nameAr, slug: categories.slug })
      .from(categories)
      .where(sql`${categories.slug} = ${slug} OR ${categories.nameAr} = ${a.nameAr as string}`)
      .limit(1);
    if (dup) return { ok: false, messageAr: `يوجد تصنيف بهذا الاسم أو المعرّف: «${dup.nameAr}» (${dup.slug}). اسأل المسؤول عن اسم آخر.` };
    const payload = {
      nameAr: a.nameAr,
      nameEn: a.nameEn,
      slug,
      color,
      description: (a.description as string) || null,
      heroImageUrl: img,
      status: a.visible ? "visible" : "active",
    };
    const parsed = insertCategorySchema.safeParse(payload);
    if (!parsed.success) return { ok: false, messageAr: `بيانات التصنيف غير صالحة: ${parsed.error.issues[0]?.message ?? "خطأ"}` };
    const details = [
      { label: "الاسم", value: `${a.nameAr} · ${a.nameEn}` },
      { label: "المعرّف", value: slug },
      { label: "اللون", value: color ?? "بلا لون" },
      { label: "يظهر للقراء", value: a.visible ? "نعم" : "لا، فعّله من صفحة التصنيفات متى شئت" },
    ];
    if (img) details.push({ label: "الصورة", value: img });
    return { ok: true, summaryAr: `سأنشئ تصنيف «${a.nameAr}»`, details, targetId: null, targetVersion: slug, payload };
  },
  execute: async (p, ctx) => {
    const parsed = insertCategorySchema.safeParse(p);
    if (!parsed.success) throw new ActionError("بيانات التصنيف لم تعد صالحة");
    const [dup] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(sql`${categories.slug} = ${parsed.data.slug} OR ${categories.nameAr} = ${parsed.data.nameAr}`)
      .limit(1);
    if (dup) throw new ActionError("أُنشئ تصنيف بالاسم أو المعرّف نفسه بعد البطاقة، فلم أنشئ نسخة ثانية", true);
    const category = await storage.createCategory(parsed.data);
    memoryCache.invalidatePattern("^categories:");
    memoryCache.invalidatePattern("^homepage");
    memoryCache.invalidatePattern("^blocks:");
    await logActivity({
      userId: ctx.userId,
      action: "created",
      entityType: "category",
      entityId: category.id,
      newValue: category as unknown as Record<string, unknown>,
      metadata: { ip: ctx.ip, userAgent: ctx.userAgent, via: "agent_studio", agentName: ctx.agentName },
    });
    return { resultAr: `أُنشئ التصنيف «${category.nameAr}».`, link: "/dashboard/categories" };
  },
};

// ── المنسوبون: تغيير الدور (نفس خدمة صفحة المستخدمين saveUser بكل حراساتها) ──

const SUPERUSERS = SUPERUSER_ROLE_NAMES as readonly string[];
const norm = (s: string) =>
  s
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    // «مدير المحتوى» = «مدير محتوى»: أداة التعريف لا تفرّق بين الأدوار
    .map((w) => (w.length > 3 ? w.replace(/^ال/, "") : w))
    .join(" ");

type ProfileRole = Awaited<ReturnType<typeof getUserProfile>>["roles"][number];
export function matchRole(roles: ProfileRole[], query: string): ProfileRole[] {
  const q = norm(query);
  if (!q) return [];
  const exact = roles.filter((r) => norm(r.nameAr) === q || r.name.toLowerCase() === q);
  if (exact.length) return exact;
  return roles.filter((r) => norm(r.nameAr).includes(q) || q.includes(norm(r.nameAr)));
}

const changeRole: ChatAction = {
  name: "staff_change_role",
  description:
    "يجهّز تغيير دور منسوب (مثل: من مدير محتوى إلى ناشر) أو إضافة دور إلى أدواره. mode=\"add\" يضيف الدور ويُبقي أدواره الحالية، وmode=\"replace\" يستبدل fromRole (أو دوره الوحيد). إن لم يتضح من كلام المسؤول هل يريد الإضافة أم الاستبدال فاسأله. يبحث بالاسم أو البريد. إذا وجد أكثر من شخص يعيد القائمة فاسأل المسؤول ثم أعد الطلب بـ userId. لا يمنح أدوار الإدارة العليا.",
  argsHint: '{"userQuery":"اسم أو بريد","userId":"(اختياري بعد السؤال)","toRole":"اسم الدور الجديد","mode":"replace أو add","fromRole":"الدور الذي يُزال عند replace (اختياري)"}',
  labelAr: "تغيير دور منسوب",
  permissions: ["users.change_role"],
  args: z
    .object({
      userQuery: z.string().trim().max(80).default(""),
      userId: z.string().trim().max(64).optional(),
      toRole: z.string().trim().min(2).max(60),
      fromRole: z.string().trim().max(60).optional(),
      mode: z.enum(["replace", "add"]).optional(),
    })
    .strip(),
  prepare: async (a, ctx) => {
    let targetId = (a.userId as string | undefined) || null;
    if (!targetId) {
      const q = (a.userQuery as string).trim();
      if (q.length < 2) return { ok: false, messageAr: "أحتاج اسم المنسوب أو بريده." };
      const found = await listUsers({ kind: "staff", q, sort: "name", page: 1, pageSize: 6 });
      if (!found.items.length) return { ok: false, messageAr: `لم أجد منسوبًا باسم «${q}». اسأل المسؤول عن الاسم كما في صفحة المستخدمين.` };
      const exact = found.items.filter((u) => norm(u.name) === norm(q));
      const pick = exact.length === 1 ? exact : found.items;
      if (pick.length > 1) {
        const list = pick.map((u) => `- userId=${u.id}: ${u.name} (${u.roles.map((r) => r.nameAr).join("، ") || "بلا دور"})`).join("\n");
        return { ok: false, messageAr: `وجدت أكثر من شخص. اسأل المسؤول أيهم يقصد بذكر الدور الحالي، ولا تخمّن:\n${list}` };
      }
      targetId = pick[0].id;
    }
    if (targetId === ctx.userId) return { ok: false, messageAr: "لا يغيّر البوت دور من يحادثه. هذا يتم من صفحة المستخدمين بيد مسؤول آخر." };
    const actor = await loadActor(ctx.userId);
    let profile: Awaited<ReturnType<typeof getUserProfile>>;
    try {
      profile = await getUserProfile(actor, targetId);
    } catch (err) {
      if (err instanceof UserAdminError) return { ok: false, messageAr: err.message };
      throw err;
    }
    if (profile.access.blockedReason) return { ok: false, messageAr: profile.access.blockedReason };
    if (!profile.access.canChangeRoles) return { ok: false, messageAr: "لا تملك صلاحية تغيير الأدوار." };
    const name = profile.user.name;

    const toMatches = matchRole(profile.roles, a.toRole as string);
    if (!toMatches.length) {
      const names = profile.roles.filter((r) => !r.isSuperuserRole && !r.notAssignableReason).map((r) => r.nameAr).join("، ");
      return { ok: false, messageAr: `لا يوجد دور باسم «${a.toRole}». الأدوار المتاحة: ${names}` };
    }
    if (toMatches.length > 1) return { ok: false, messageAr: `الاسم يطابق أكثر من دور: ${toMatches.map((r) => r.nameAr).join("، ")}. اسأل المسؤول أيها.` };
    const to = toMatches[0];
    if (to.isSuperuserRole || SUPERUSERS.includes(to.name)) return { ok: false, messageAr: "لا يمنح البوت أدوار الإدارة العليا. هذا يتم من صفحة المستخدمين مباشرة." };
    if (to.assigned) return { ok: false, messageAr: `${name} لديه دور «${to.nameAr}» أصلًا.` };
    if (to.notAssignableReason) return { ok: false, messageAr: `لا يمكن إسناد «${to.nameAr}»: ${to.notAssignableReason}` };

    const held = profile.roles.filter((r) => r.assigned);
    let from: ProfileRole | null = null;
    const mode = a.mode as "replace" | "add" | undefined;
    if (mode === "add") {
      from = null;
    } else if (a.fromRole) {
      const m = matchRole(held, a.fromRole as string);
      if (m.length !== 1) {
        return { ok: false, messageAr: `${name} ليس لديه دور «${a.fromRole}». أدواره الحالية: ${held.map((r) => r.nameAr).join("، ") || "لا شيء"}` };
      }
      from = m[0];
    } else if (held.length === 1 && mode === "replace") {
      from = held[0];
    } else if (held.length === 1) {
      return { ok: false, messageAr: `${name} لديه دور «${held[0].nameAr}». اسأل المسؤول: هل يُستبدل بـ«${to.nameAr}» (mode=replace) أم يُضاف إليه (mode=add)؟` };
    } else if (held.length > 1) {
      return { ok: false, messageAr: `${name} لديه أكثر من دور (${held.map((r) => r.nameAr).join("، ")}). اسأل المسؤول: أيها يُستبدل (fromRole)، أم يُضاف الدور الجديد إليها (mode=add)؟` };
    }
    if (from?.isSuperuserRole) return { ok: false, messageAr: "لا يزيل البوت أدوار الإدارة العليا." };
    // إزالة دور لا يملك المسؤول إسناده ترفضها saveUser أيضًا؛ نقولها قبل البطاقة
    if (from?.notAssignableReason) {
      return { ok: false, messageAr: `لا يمكن إزالة «${from.nameAr}»: ${from.notAssignableReason}` };
    }
    const nextRoleIds = [...held.filter((r) => r.id !== from?.id).map((r) => r.id), to.id];
    const details = [
      { label: "المنسوب", value: name },
      { label: "الآن", value: held.map((r) => r.nameAr).join("، ") || "بلا دور" },
      { label: "بعد التنفيذ", value: [...held.filter((r) => r.id !== from?.id).map((r) => r.nameAr), to.nameAr].join("، ") },
    ];
    return {
      ok: true,
      summaryAr: from ? `سأغيّر دور ${name} من «${from.nameAr}» إلى «${to.nameAr}»` : `سأضيف دور «${to.nameAr}» إلى ${name}`,
      details,
      targetId,
      targetVersion: profile.version,
      payload: { userId: targetId, roleIds: nextRoleIds, name, toAr: to.nameAr },
    };
  },
  execute: async (p, ctx, version) => {
    const actor = await loadActor(ctx.userId);
    try {
      await saveUser(
        actor,
        p.userId as string,
        { expectedVersion: version ?? "", roleIds: p.roleIds as string[], reason: `بطلب عبر بوت «${ctx.agentName}»` },
        { ip: ctx.ip, userAgent: ctx.userAgent },
      );
    } catch (err) {
      if (err instanceof UserAdminError) {
        throw new ActionError(err.code === "STALE_VERSION" ? "عُدّلت بيانات المنسوب منذ البطاقة، فلم أنفّذ شيئًا" : err.message, err.code === "STALE_VERSION");
      }
      throw err;
    }
    return { resultAr: `صار ${p.name} بدور «${p.toAr}»، وتسري الصلاحيات من طلبه التالي.`, link: `/dashboard/users/${p.userId}` };
  },
};

export const CHAT_ACTIONS: ChatAction[] = [commentAction("approve"), commentAction("reject"), createCategory, changeRole];

export function getChatAction(name: string): ChatAction | undefined {
  return CHAT_ACTIONS.find((a) => a.name === name);
}

export function actionsForPermissions(perms: string[]): ChatAction[] {
  return CHAT_ACTIONS.filter((a) => can(perms, a.permissions));
}
