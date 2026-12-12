// تطبيق «ناشرو سبق» (iOS) — عقد /api/v1/staff/publishers/* (2026-12-05).
// قسم الناشرين (الوكالات) لموظفي سبق: طابور القرارات، تعميد مواد الوكالات أو
// إعادتها، الوكالات وملف كل وكالة، وطلبات الانضمام والتجديد.
// التوثيق: docs/systems/editorial/STAFF_APP_API.md § الناشرون.

import { z } from "zod";
import { SUPERUSER_ROLE_NAMES } from "./rbac-constants";
import type { StaffPublishersCapabilities } from "./staffApp";
import type { ActionQueueItem } from "./publisherCampaigns";

export type StaffPublisherQueueKind = "article" | "tweet" | "request" | "renewal_accepted" | "application";

export interface StaffPublisherQueueItem {
  /** معرّف فريد للعنصر في الطابور (kind:entityId). */
  id: string;
  kind: StaffPublisherQueueKind;
  /** معرّف المادة أو التغريدة أو الطلب أو طلب الانضمام. */
  entityId: string;
  publisherId: string | null;
  agencyName: string;
  agencyLogoUrl?: string | null;
  title: string;
  detail: string | null;
  /** ISO — منذ متى ينتظر قرار سبق. */
  waitingSince: string;
  /** أثر القرار على الباقة (للمواد فقط)، مثل «يخصم خبرًا واحدًا · يبقى 31 من 50». */
  impact: string | null;
}

export interface StaffPublisherCredit {
  packageName: string | null;
  isUnlimited: boolean;
  totalCredits: number;
  remainingCredits: number;
  expiryDate: string | null;
}

export type StaffPublisherHealth =
  | "suspended"
  | "window_ended"
  | "no_package"
  | "package_expired"
  | "credits_out"
  | "expiring_soon"
  | "healthy";

export interface StaffPublisherAgency {
  id: string;
  agencyName: string;
  logoUrl: string | null;
  isActive: boolean;
  autoPublish: boolean;
  health: StaffPublisherHealth;
  activeCredit: StaffPublisherCredit | null;
  /** آخر باقة حين لا توجد باقة نشطة. */
  lastPackageExpiry: string | null;
  publishingEndsAt: string | null;
  publishedArticles: number;
  openRequests: number;
  lastActivityAt: string | null;
  /** «نبض» الوكالة (بتوقيت الرياض). يغيب إن تعذر حسابه؛ التطبيق يعمل بدونه. */
  pulse?: StaffPublisherPulse;
}

export interface StaffPublisherPulse {
  /** أخبارها المنشورة منذ أول الشهر. */
  publishedThisMonth: number;
  /** المنشور في الفترة نفسها (نفس عدد الأيام) من الشهر الماضي. */
  publishedPreviousPeriod: number;
  /** المنشور يوميًا في آخر 14 يومًا، الأقدم أولًا واليوم آخرها. */
  last14Days: number[];
}

export interface StaffPublishersHome {
  summary: {
    waiting: number;
    articles: number;
    tweets: number;
    requests: number;
    applications: number;
    oldestWaitingSince: string | null;
    /** أخبار وتغريدات الوكالات المنشورة اليوم (بتوقيت الرياض). */
    publishedToday: number;
  };
  /** الأقدم أولًا. */
  queue: StaffPublisherQueueItem[];
  nextCursor?: string | null;
  /** «حُسم اليوم»: ما نُشر أو جُدول أو أُعيد اليوم، الأحدث أولًا. */
  decided: StaffPublisherDecidedItem[];
  attention: { needsAttention: number; agencies: number };
}

export interface StaffPublisherDecidedItem {
  /** kind:entityId */
  id: string;
  kind: "article" | "tweet";
  entityId: string;
  publisherId: string | null;
  agencyName: string;
  agencyLogoUrl?: string | null;
  title: string;
  /** published | approved | scheduled | returned | rejected | canceled | failed */
  outcome: StaffPublisherDecidedOutcome;
  statusLabel: string;
  tone: "success" | "info" | "danger" | "neutral";
  /** ISO — وقت الحسم (النشر أو الجدولة أو الإعادة). */
  at: string;
  /** ISO — موعد النشر المجدول. */
  scheduledFor: string | null;
  /** من أدخل المادة: كاتب الخبر أو منشئ التغريدة (موظف الوكالة غالبًا). */
  enteredBy?: string | null;
}

export type StaffPublisherDecidedOutcome =
  | "published"
  | "approved"
  | "scheduled"
  | "returned"
  | "rejected"
  | "canceled"
  | "failed";

const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** بداية اليوم بتوقيت الرياض (UTC+3 ثابت، بلا توقيت صيفي). */
export function riyadhDayStart(now: Date): Date {
  const local = now.getTime() + RIYADH_OFFSET_MS;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS - RIYADH_OFFSET_MS);
}

/** ساعة الرياض بأرقام لاتينية، مثل «10:30 PM». */
export function riyadhClock(date: Date): string {
  const local = new Date(date.getTime() + RIYADH_OFFSET_MS);
  const h24 = local.getUTCHours();
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const m = String(local.getUTCMinutes()).padStart(2, "0");
  return `${h}:${m} ${h24 < 12 ? "AM" : "PM"}`;
}

export interface DecidedArticleRow {
  id: string;
  title: string;
  status: string;
  publisherStatus: string | null;
  publisherId: string | null;
  agencyName: string;
  agencyLogoUrl?: string | null;
  publishedAt: Date | null;
  /** موعد النشر المجدول (المحرر يرسله هنا، لا في publishedAt). */
  scheduledAt: Date | null;
  /** يكتبه تعميد سبق (الويب والتطبيق). نشر الوكالة الموثوقة يكتب publisher_approved_* باسمها، فلا نعتمد عليه. */
  publisherReviewedBy: string | null;
  publisherReviewedAt: Date | null;
  updatedAt: Date | null;
  authorId?: string | null;
}

export interface DecidedTweetRow {
  id: string;
  text: string;
  articleTitle: string | null;
  status: string;
  publisherId: string | null;
  agencyName: string;
  agencyLogoUrl?: string | null;
  publishedAt: Date | null;
  scheduledAt: Date | null;
  updatedAt: Date | null;
  createdByUserId: string | null;
  canceledByUserId: string | null;
}

const inDay = (d: Date | null, since: Date): d is Date => d !== null && d.getTime() >= since.getTime();

/**
 * يحوّل صفوف اليوم إلى «حُسم اليوم». ما ينتظر قرار سبق لا يظهر هنا (مكانه
 * الطابور)، ولا ما لم يُحسم اليوم. الأحدث أولًا، ومادة واحدة لكل معرّف.
 */
export function buildDecidedToday(input: {
  articles: DecidedArticleRow[];
  tweets: DecidedTweetRow[];
  since: Date;
}): StaffPublisherDecidedItem[] {
  const { since } = input;
  const out = new Map<string, StaffPublisherDecidedItem>();

  for (const a of input.articles) {
    let item: Omit<StaffPublisherDecidedItem, "id" | "kind" | "entityId" | "publisherId" | "agencyName" | "title"> | null =
      null;
    if (a.status === "published" && inDay(a.publishedAt, since)) {
      const approved = a.publisherStatus === "approved" && a.publisherReviewedBy !== null && inDay(a.publisherReviewedAt, since);
      item = approved
        ? { outcome: "approved", statusLabel: "نُشر بموافقة سبق", tone: "success", at: a.publishedAt.toISOString(), scheduledFor: null }
        : { outcome: "published", statusLabel: "نشرته الوكالة", tone: "success", at: a.publishedAt.toISOString(), scheduledFor: null };
    } else if (a.status === "scheduled") {
      const decidedAt = a.publisherReviewedAt ?? a.updatedAt;
      const runAt = a.scheduledAt ?? a.publishedAt;
      if (inDay(decidedAt, since)) {
        item = {
          outcome: "scheduled",
          statusLabel: runAt ? `مجدول ${riyadhClock(runAt)}` : "مجدول",
          tone: "info",
          at: decidedAt.toISOString(),
          scheduledFor: runAt ? runAt.toISOString() : null,
        };
      }
    } else if (a.status === "draft" && inDay(a.publisherReviewedAt, since)) {
      if (a.publisherStatus === "needs_changes") {
        item = { outcome: "returned", statusLabel: "أُعيد للتعديل", tone: "danger", at: a.publisherReviewedAt.toISOString(), scheduledFor: null };
      } else if (a.publisherStatus === "rejected") {
        item = { outcome: "rejected", statusLabel: "رُفض", tone: "danger", at: a.publisherReviewedAt.toISOString(), scheduledFor: null };
      }
    }
    if (!item) continue;
    const id = `article:${a.id}`;
    if (out.has(id)) continue;
    out.set(id, {
      id,
      kind: "article",
      entityId: a.id,
      publisherId: a.publisherId,
      agencyName: a.agencyName,
      agencyLogoUrl: a.agencyLogoUrl ?? null,
      title: a.title,
      ...item,
    });
  }

  for (const t of input.tweets) {
    const title = (t.articleTitle || t.text || "").trim().slice(0, 160);
    let item: Omit<StaffPublisherDecidedItem, "id" | "kind" | "entityId" | "publisherId" | "agencyName" | "title"> | null =
      null;
    if (t.status === "published" && inDay(t.publishedAt, since)) {
      item = { outcome: "published", statusLabel: "تغريدة نُشرت", tone: "success", at: t.publishedAt.toISOString(), scheduledFor: null };
    } else if ((t.status === "scheduled" || t.status === "processing") && inDay(t.updatedAt, since)) {
      item = {
        outcome: "scheduled",
        statusLabel: t.scheduledAt ? `تغريدة مجدولة ${riyadhClock(t.scheduledAt)}` : "تغريدة قيد النشر",
        tone: "info",
        at: t.updatedAt.toISOString(),
        scheduledFor: t.scheduledAt ? t.scheduledAt.toISOString() : null,
      };
    } else if (t.status === "canceled" && inDay(t.updatedAt, since)) {
      // الرفض من سبق يلغي التغريدة؛ وسحب الوكالة لها إلغاء أيضًا.
      const withdrawn = t.canceledByUserId !== null && t.canceledByUserId === t.createdByUserId;
      item = withdrawn
        ? { outcome: "canceled", statusLabel: "سحبتها الوكالة", tone: "neutral", at: t.updatedAt.toISOString(), scheduledFor: null }
        : { outcome: "rejected", statusLabel: "تغريدة رُفضت", tone: "danger", at: t.updatedAt.toISOString(), scheduledFor: null };
    } else if (t.status === "failed" && inDay(t.updatedAt, since)) {
      item = { outcome: "failed", statusLabel: "تعثّر نشر التغريدة", tone: "danger", at: t.updatedAt.toISOString(), scheduledFor: null };
    }
    if (!item) continue;
    const id = `tweet:${t.id}`;
    if (out.has(id)) continue;
    out.set(id, {
      id,
      kind: "tweet",
      entityId: t.id,
      publisherId: t.publisherId,
      agencyName: t.agencyName,
      agencyLogoUrl: t.agencyLogoUrl ?? null,
      title,
      ...item,
    });
  }

  return [...out.values()].sort((x, y) => y.at.localeCompare(x.at));
}

/** عدد «نُشر اليوم»: الأخبار والتغريدات المنشورة فعلًا. */
export function countPublishedToday(items: StaffPublisherDecidedItem[]): number {
  return items.filter((i) => i.outcome === "published" || i.outcome === "approved").length;
}

export interface StaffPublisherArticleSummary {
  id: string;
  title: string;
  status: string;
  publisherStatus: string | null;
  publishedAt: string | null;
  views: number;
  /** موظف الوكالة الذي أدخل الخبر (اسم الكاتب). يغيب على خادم أقدم. */
  enteredBy?: string | null;
}

/**
 * سطر «آخر الأخبار» في ملف الوكالة. يعيد null لما لا يُعرض: المحذوف (archived)،
 * ومسودة الوكالة التي لم تُرسل لسبق بعد. الحذف يبقي publisher_status كما هو،
 * فكان المحذوف يظهر «بانتظار المراجعة».
 * publishedAt هو تاريخ السطر: تاريخ النشر للمنشور والمجدول، وتاريخ الإرسال
 * لغيرهما. القراءات للمنشور فقط (المعاينة على المسودة ليست قراءات).
 */
export function toStaffRecentArticle(row: {
  id: string;
  title: string;
  status: string;
  publisherStatus: string | null;
  publishedAt: Date | null;
  submittedAt: Date | null;
  updatedAt: Date | null;
  views: number | null;
}): StaffPublisherArticleSummary | null {
  if (row.status === "archived") return null;
  if (row.status === "draft" && !row.publisherStatus) return null;
  const live = row.status === "published" || row.status === "scheduled";
  const date = live ? row.publishedAt : (row.submittedAt ?? row.updatedAt);
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    publisherStatus: row.publisherStatus ?? null,
    publishedAt: date ? date.toISOString() : null,
    views: row.status === "published" ? Number(row.views) || 0 : 0,
  };
}

export interface StaffPublisherDetail {
  agency: StaffPublisherAgency & {
    contactPerson: string | null;
    socialPublishMode: "off" | "approval" | "direct";
    createdAt: string | null;
  };
  stats: {
    publishedThisMonth: number;
    averageViews30d: number | null;
    /** كل أخبار الوكالة في الأرشيف (المرسلة لسبق بأي حالة). */
    totalArticles: number;
    /** المنشور يوميًا من أول الشهر حتى اليوم (بتوقيت الرياض). يغيب على خادم أقدم. */
    dailyThisMonth?: number[];
  };
  campaigns: Array<{ id: string; name: string; articleCount: number }>;
  editors: Array<{ id: string; name: string }>;
  recentArticles: StaffPublisherArticleSummary[];
}

export interface StaffPublisherArticleDetail {
  id: string;
  title: string;
  subtitle: string | null;
  excerpt: string | null;
  content: string;
  imageUrl: string | null;
  categoryName: string | null;
  status: string;
  publisherStatus: string | null;
  publisherReviewNotes: string | null;
  submittedAt: string | null;
  authorName: string | null;
  agency: { id: string; agencyName: string; logoUrl: string | null } | null;
  /** أثر التعميد على الباقة (نص جاهز للعرض). */
  impact: string | null;
  /** يمكن التعميد الآن (مسودة بانتظار المراجعة). */
  canDecide: boolean;
}

export interface StaffPublisherRequest {
  id: string;
  type: string;
  typeLabel: string;
  status: string;
  message: string | null;
  createdAt: string;
  publisherId: string;
  agencyName: string;
  logoUrl: string | null;
  contactPerson: string | null;
  offer: Record<string, unknown> | null;
  /** بداية الباقة الجديدة المقترحة (لطلبات التجديد المفتوحة). */
  defaultStartDate: string | null;
}

export interface StaffPublisherApplication {
  id: string;
  /** PUB-XXXX: الرقم الذي يراه المتقدم في بريده. */
  ref: string;
  agencyName: string;
  agencyNameEn: string | null;
  contactPerson: string;
  contactPersonEn: string | null;
  email: string | null;
  phoneNumber: string | null;
  logoUrl: string | null;
  commercialRegistration: string | null;
  taxNumber: string | null;
  address: string | null;
  loginFirstName: string | null;
  loginLastName: string | null;
  loginEmail: string | null;
  loginEmailInUse: boolean;
  status: string;
  createdAt: string;
}

/** «السجل» في تبويب الطلبات: ما حُسم أو خرج من يد سبق، مع الحالة والسبب. */
export interface StaffPublisherHistoryItem {
  id: string;
  kind: "request" | "application";
  agencyName: string;
  logoUrl: string | null;
  /** «تجديد الباقة» أو «طلب انضمام»… */
  typeLabel: string;
  status: string;
  statusLabel: string;
  tone: "success" | "danger" | "neutral" | "info";
  /** نص طلب الوكالة (للطلبات). */
  message: string | null;
  /** سبب الرفض أو ملاحظة سبق. */
  reason: string | null;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  mailSent?: boolean;
}

/**
 * حالة طلب وكالة في السجل، أو null إن كان ما زال ينتظر قرار سبق (يبقى في
 * «طلبات الوكالات»). نفس قاعدة needsSabqDecisionSql في publisherPortalService.
 */
export function requestHistoryStatus(
  status: string,
  offerResponse: string | null | undefined,
): Pick<StaffPublisherHistoryItem, "statusLabel" | "tone"> | null {
  if (status === "open" || status === "accepted") return null;
  if (status === "offered") {
    return offerResponse === "contact" ? null : { statusLabel: "أُرسل العرض · بانتظار الوكالة", tone: "info" };
  }
  if (status === "closed") return { statusLabel: "أُنجز", tone: "success" };
  if (status === "rejected") return { statusLabel: "مرفوض", tone: "danger" };
  return { statusLabel: status, tone: "neutral" };
}

export function applicationHistoryStatus(status: string): Pick<StaffPublisherHistoryItem, "statusLabel" | "tone"> | null {
  if (status === "approved") return { statusLabel: "قُبلت", tone: "success" };
  if (status === "rejected") return { statusLabel: "اعتُذر عنها", tone: "danger" };
  return null;
}

export interface StaffPublisherRequestsPage {
  requests: StaffPublisherRequest[];
  applications: StaffPublisherApplication[];
}

export const staffPublisherReturnSchema = z.object({
  notes: z.string().trim().min(5, "اكتب ملاحظة من ٥ أحرف على الأقل").max(2000),
}).strict();

export const staffPublisherRequestRejectSchema = z.object({
  note: z.string().trim().max(500).optional(),
}).strict();

export const staffPublisherOfferSchema = z.object({
  packageType: z.enum(["unlimited", "limited"]),
  totalCredits: z.number().int().positive().max(100_000).nullable().optional(),
  durationMonths: z.number().int().min(1).max(36),
  startDate: z.string().datetime().nullable().optional(),
  price: z.number().nonnegative().max(100_000_000).nullable().optional(),
  currency: z.string().trim().max(8).optional(),
  validUntil: z.string().datetime(),
  note: z.string().trim().max(1000).nullable().optional(),
}).strict();

export const staffPublisherApplicationRejectSchema = z.object({
  reason: z.string().trim().min(3, "اكتب سبب الاعتذار").max(1000),
}).strict();

/** نص أثر التعميد على الباقة كما يراه الموظف قبل الضغط. */
export function describeCreditImpact(credit: StaffPublisherCredit | null): string | null {
  if (!credit) return "لا توجد باقة نشطة: لن يمر التعميد";
  if (credit.isUnlimited) return "باقة مفتوحة · لا حدّ للأخبار";
  const after = Math.max(0, credit.remainingCredits - 1);
  if (credit.remainingCredits <= 0) return "الرصيد نفد: لن يمر التعميد";
  return `يخصم خبرًا واحدًا · يبقى ${after} من ${credit.totalCredits}`;
}

const PUBLISHER_DECIDER_ROLES = new Set<string>(["admin", ...SUPERUSER_ROLE_NAMES]);

/**
 * القراءة: publishers.manage أو articles.review (حارس لوحة الويب).
 * القرار: المدير وما فوقه، مثل requireRole("admin") على تعميد مواد الوكالات
 * وطلبات الانضمام في الويب. لا قرار بلا قراءة.
 */
export function computeStaffPublishersCapabilities(has: {
  roles: Array<string | null | undefined>;
  publishersManage: boolean;
  articlesReview: boolean;
}): StaffPublishersCapabilities {
  const decider = has.roles.some((r) => !!r && PUBLISHER_DECIDER_ROLES.has(r));
  const view = has.publishersManage || has.articlesReview || decider;
  return { view, decide: view && decider };
}

/** يبني الطابور الموحّد من طابور الإدارة القائم وطلبات الانضمام المعلقة. */
export function buildStaffQueue(input: {
  sabq: Array<Pick<ActionQueueItem, "id" | "kind" | "publisherId" | "agencyName" | "title" | "detail" | "waitingSince">>;
  applications: Array<{ id: string; agencyName: string; contactPerson: string; logoUrl?: string | null; createdAt: Date | string }>;
  creditByPublisher: Map<string, StaffPublisherCredit | null>;
  logoByPublisher?: Map<string, string | null>;
}): StaffPublisherQueueItem[] {
  const items: StaffPublisherQueueItem[] = [];
  for (const row of input.sabq) {
    const [prefix, ...rest] = row.id.split(":");
    const entityId = rest.join(":");
    const kind =
      row.kind === "article_review"
        ? "article"
        : row.kind === "agency_tweet"
          ? "tweet"
          : row.kind === "renewal_accepted"
            ? "renewal_accepted"
            : row.kind === "request_open"
              ? "request"
              : null;
    if (!kind || !entityId || !prefix) continue;
    items.push({
      id: `${kind}:${entityId}`,
      kind,
      entityId,
      publisherId: row.publisherId,
      agencyName: row.agencyName,
      agencyLogoUrl: input.logoByPublisher?.get(row.publisherId) ?? null,
      title: row.title,
      detail: row.detail,
      waitingSince: row.waitingSince,
      impact:
        kind === "article"
          ? describeCreditImpact(input.creditByPublisher.get(row.publisherId) ?? null)
          : kind === "tweet"
            ? "التغريدة مجانية ولا تخصم من الباقة"
            : null,
    });
  }
  for (const app of input.applications) {
    items.push({
      id: `application:${app.id}`,
      kind: "application",
      entityId: app.id,
      publisherId: null,
      agencyName: app.agencyName,
      agencyLogoUrl: app.logoUrl ?? null,
      title: "طلب انضمام وكالة جديدة",
      detail: `المسؤول: ${app.contactPerson}`,
      waitingSince: new Date(app.createdAt).toISOString(),
      impact: null,
    });
  }
  return items.sort((a, b) => a.waitingSince.localeCompare(b.waitingSince));
}


// ─── إشعارات «ناشرو سبق» (2026-12-05) ────────────────────────────────────────
// كل خبر تنشره وكالة (بتعميد سبق أو مباشرة) يصل فورًا مع اسم الوكالة، ومعه ما
// يدخل الطابور الجديد: خبر ينتظر التعميد، تغريدة، طلب أو تجديد، طلب انضمام.
// لكل عضو مفاتيح في «حسابي»؛ كلها مفعّلة افتراضيًا.

export const SABQ_PUBLISHERS_BUNDLE_ID = "com.sabq.publishers";
export const PUBLISHERS_PUSH_TYPE = "publishers.event";
export type PublishersPushPref = "published" | "pending" | "tweets" | "requests";

export interface StaffPublishersPushPrefs {
  /** خبر نُشر لوكالة (أنا عمّدته أو نشرته الوكالة). */
  published: boolean;
  /** خبر وكالة ينتظر التعميد. */
  pending: boolean;
  /** تغريدة وكالة تنتظر الموافقة. */
  tweets: boolean;
  /** طلبات الوكالات، قبول عرض التجديد، وطلبات الانضمام. */
  requests: boolean;
  /** الوكالات التي لا يريد العضو رؤية أحداثها. المعرّفات لا الأسماء. */
  mutedAgencyIds: string[];
  /** إرسال ملخص واحد لأحداث اليوم بدل الإشعارات الفورية. */
  dailyDigest: boolean;
}

export const DEFAULT_PUBLISHERS_PUSH_PREFS: StaffPublishersPushPrefs = {
  published: true,
  pending: true,
  tweets: true,
  requests: true,
  mutedAgencyIds: [],
  dailyDigest: false,
};

export const staffPublishersPushPrefsSchema = z
  .object({
    published: z.boolean().optional(),
    pending: z.boolean().optional(),
    tweets: z.boolean().optional(),
    requests: z.boolean().optional(),
    mutedAgencyIds: z.array(z.string().min(1).max(128)).max(500).optional(),
    dailyDigest: z.boolean().optional(),
  })
  .strict();

/** يقرأ قيمة محفوظة مهما كان شكلها؛ أي مفتاح غائب أو غير منطقي = مفعّل. */
export function normalizePublishersPushPrefs(value: unknown): StaffPublishersPushPrefs {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const pick = (key: "published" | "pending" | "tweets" | "requests" | "dailyDigest") =>
    typeof raw[key] === "boolean" ? (raw[key] as boolean) : DEFAULT_PUBLISHERS_PUSH_PREFS[key];
  const mutedAgencyIds = Array.isArray(raw.mutedAgencyIds)
    ? [...new Set(raw.mutedAgencyIds.filter((id): id is string => typeof id === "string" && id.length > 0))].slice(0, 500)
    : DEFAULT_PUBLISHERS_PUSH_PREFS.mutedAgencyIds;
  return {
    published: pick("published"),
    pending: pick("pending"),
    tweets: pick("tweets"),
    requests: pick("requests"),
    mutedAgencyIds,
    dailyDigest: pick("dailyDigest"),
  };
}

export interface PublishersPushEvent {
  /** مفتاح فريد يمنع التكرار، مثل «published:<articleId>». */
  key: string;
  pref: PublishersPushPref;
  kind: "published" | StaffPublisherQueueKind;
  entityId: string;
  /** للمواد فقط: يفتح التطبيق شاشة الخبر عند لمس الإشعار. */
  articleId: string | null;
  title: string;
  body: string;
  /** ISO — وقت النشر أو بداية الانتظار. */
  at: string;
  /** هوية الوكالة للحجب؛ null لطلب انضمام لم يتحول إلى وكالة بعد. */
  agencyId: string | null;
}

export interface PublishedAgencyArticle {
  id: string;
  title: string;
  agencyName: string;
  publishedAt: string;
  /** معرّف الوكالة؛ اختياري لقراءة الصفوف القديمة المتوافقة. */
  agencyId?: string | null;
  /** اسم بديل متوافق مع صفوف الخدمة القديمة. */
  publisherId?: string | null;
}

export function buildPublishersPushEvents(input: {
  published: PublishedAgencyArticle[];
  queue: StaffPublisherQueueItem[];
}): PublishersPushEvent[] {
  const events: PublishersPushEvent[] = input.published.map((a) => ({
    key: `published:${a.id}`,
    pref: "published",
    kind: "published",
    entityId: a.id,
    articleId: a.id,
    title: `نُشر خبر من ${a.agencyName}`,
    body: a.title,
    at: a.publishedAt,
    agencyId: a.agencyId ?? a.publisherId ?? null,
  }));
  for (const item of input.queue) {
    // وقت الانتظار جزء من المفتاح: خبر أُعيد ثم أُرسل من جديد يُبلَّغ عنه مرة أخرى.
    const base = {
      key: `${item.kind}:${item.entityId}:${item.waitingSince}`,
      kind: item.kind,
      entityId: item.entityId,
      at: item.waitingSince,
      agencyId: item.publisherId,
    };
    switch (item.kind) {
      case "article":
        events.push({ ...base, pref: "pending", articleId: item.entityId, title: `خبر ينتظر التعميد · ${item.agencyName}`, body: item.title });
        break;
      case "tweet":
        events.push({ ...base, pref: "tweets", articleId: null, title: `تغريدة تنتظر الموافقة · ${item.agencyName}`, body: item.title });
        break;
      case "request":
        events.push({ ...base, pref: "requests", articleId: null, title: `طلب جديد من ${item.agencyName}`, body: item.title });
        break;
      case "renewal_accepted":
        events.push({ ...base, pref: "requests", articleId: null, title: `${item.agencyName} قبلت عرض التجديد`, body: item.title });
        break;
      case "application":
        events.push({ ...base, pref: "requests", articleId: null, title: "طلب انضمام جديد", body: item.agencyName });
        break;
    }
  }
  return events;
}

/** حالة منع التكرار: مفتاح كل حدث أُبلغ عنه ووقت تسجيله. */
export interface PublishersPushState {
  seen: Record<string, string>;
  /** يوم الرياض الأخير الذي أُرسل فيه ملخص لكل عضو. اختياري للتوافق. */
  dailyDigestSent?: Record<string, string>;
  /** Failed sends only. Never store a notification body, title or device token. */
  retryAttempts?: Record<string, Record<string, number>>;
}

/** أحداث الانتظار الأقدم من هذا لا تُرسل (جهاز سُجّل للتو لا يغرق بالمتأخر). */
export const PUBLISHERS_PUSH_MAX_AGE_MS = 24 * 60 * 60 * 1000;
/** نحتفظ بالمفتاح أطول من نافذة الأحداث كي لا يعود الحدث نفسه. */
export const PUBLISHERS_PUSH_SEEN_TTL_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * يفصل الجديد عن المعروف. الحالة الغائبة (أول تشغيل) تسجّل كل الموجود بلا
 * إرسال، فلا يصل سيل من الطابور القديم يوم التفعيل.
 */
export function diffPublishersPushEvents(
  events: PublishersPushEvent[],
  state: PublishersPushState | null,
  now: Date,
): { fresh: PublishersPushEvent[]; next: PublishersPushState } {
  const nowMs = now.getTime();
  const seen: Record<string, string> = {};
  for (const [key, at] of Object.entries(state?.seen ?? {})) {
    const t = Date.parse(at);
    if (Number.isFinite(t) && nowMs - t < PUBLISHERS_PUSH_SEEN_TTL_MS) seen[key] = at;
  }
  const fresh: PublishersPushEvent[] = [];
  for (const event of events) {
    if (seen[event.key]) continue;
    seen[event.key] = now.toISOString();
    if (!state) continue;
    const at = Date.parse(event.at);
    if (Number.isFinite(at) && nowMs - at > PUBLISHERS_PUSH_MAX_AGE_MS) continue;
    fresh.push(event);
  }
  return {
    fresh,
    next: {
      seen,
      ...(state?.dailyDigestSent ? { dailyDigestSent: state.dailyDigestSent } : {}),
    },
  };
}

/** أكثر من هذا في دقيقة واحدة لعضو واحد = إشعار ملخّص بدل سيل. */
export const PUBLISHERS_PUSH_BURST_LIMIT = 4;

/** يطبّق مفتاح النوع وحجب الوكالة على حدث واحد. */
export function isPublishersPushEventAllowed(
  event: PublishersPushEvent,
  prefs: StaffPublishersPushPrefs | unknown,
): boolean {
  const normalized = normalizePublishersPushPrefs(prefs);
  return normalized[event.pref] && (event.agencyId === null || !normalized.mutedAgencyIds.includes(event.agencyId));
}

/** يصفّي الأحداث قبل العد أو الإرسال؛ الحجب بالهوية لا بالاسم الظاهر. */
export function filterPublishersPushEvents(
  events: PublishersPushEvent[],
  prefs: StaffPublishersPushPrefs | unknown,
): PublishersPushEvent[] {
  return events.filter((event) => isPublishersPushEventAllowed(event, prefs));
}
