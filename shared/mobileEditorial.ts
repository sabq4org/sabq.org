// لوحة المراسل والمشرف في تطبيق «سبق» (iOS) — /api/v1/editorial/* (2026-10-31).
// منطق خالص بلا قاعدة بيانات: تصنيف حالة الخبر كما يعرضها الويب، والعدّ، والفلاتر.
// التوثيق: docs/systems/editorial/MOBILE_EDITORIAL_API.md
import type { EditorialPushTarget } from "./editorialSupervisorPush";

import { z } from "zod";
import { EDITORIAL_STATE_LABELS, type EditRequestOutcome } from "./editorialStates";

/** أخبار المراسل خلال هذه المدة (تحديث أو إنشاء). */
export const MY_NEWS_WINDOW_DAYS = 120;
export const MY_NEWS_LIST_LIMIT = 100;

export const MY_NEWS_STATUSES = ["draft", "pending", "needs_changes", "scheduled", "published", "archived"] as const;
export type MyNewsStatus = (typeof MY_NEWS_STATUSES)[number];

export const MY_NEWS_FILTERS = ["all", "pending", "needs_changes", "scheduled", "published", "draft"] as const;
export type MyNewsFilter = (typeof MY_NEWS_FILTERS)[number];

/** من القاموس الموحّد (shared/editorialStates.ts)، فيطابق الويب حرفيًا. */
export const MY_NEWS_STATUS_LABELS: Record<MyNewsStatus, string> = {
  draft: EDITORIAL_STATE_LABELS.draft,
  pending: EDITORIAL_STATE_LABELS.pending,
  needs_changes: EDITORIAL_STATE_LABELS.needs_changes,
  scheduled: EDITORIAL_STATE_LABELS.scheduled,
  published: EDITORIAL_STATE_LABELS.published,
  archived: EDITORIAL_STATE_LABELS.archived,
};

/**
 * الحالة كما يراها المراسل. ترتيب الفحص مهم: النشر يترك reviewStatus على
 * pending_review أحيانًا (#2044)، فالحالة المنشورة أو المجدولة تسبق المراجعة.
 */
export function myNewsStatus(row: { status: string | null; reviewStatus: string | null }): MyNewsStatus {
  const status = row.status ?? "draft";
  if (status === "published") return "published";
  if (status === "scheduled") return "scheduled";
  if (status === "archived") return "archived";
  if (row.reviewStatus === "needs_changes") return "needs_changes";
  if (row.reviewStatus === "pending_review") return "pending";
  return "draft";
}

export type MyNewsCounts = Record<MyNewsFilter, number>;

export function countMyNews(items: Array<{ state: MyNewsStatus }>): MyNewsCounts {
  const counts: MyNewsCounts = { all: 0, pending: 0, needs_changes: 0, scheduled: 0, published: 0, draft: 0 };
  for (const item of items) {
    if (item.state === "archived") continue;
    counts.all += 1;
    counts[item.state] += 1;
  }
  return counts;
}

export function filterMyNews<T extends { state: MyNewsStatus }>(items: T[], filter: MyNewsFilter): T[] {
  if (filter === "all") return items.filter((item) => item.state !== "archived");
  return items.filter((item) => item.state === filter);
}

/** المُعاد للمراسل أولًا (يحتاج فعله)، ثم الأحدث تحديثًا. */
export function sortMyNews<T extends { state: MyNewsStatus; updatedAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aw = a.state === "needs_changes" ? 0 : 1;
    const bw = b.state === "needs_changes" ? 0 : 1;
    if (aw !== bw) return aw - bw;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export interface MyNewsItem {
  id: string;
  title: string;
  state: MyNewsStatus;
  stateLabel: string;
  reviewNotes: string | null;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  categoryName: string | null;
  views: number;
  url: string | null;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  /** طلب التعديل المفتوح من المراسل نفسه على هذا الخبر، إن وُجد. */
  pendingEditRequest: { id: string; label: string; createdAt: string } | null;
  /** آخر طلب تعديل من المراسل على الخبر (مفتوح أو مُعتمد أو مرفوض)، للملصق. */
  lastEditRequest: MyNewsEditRequestBrief | null;
  canRequestEdit: boolean;
}

export interface MyNewsEditRequestBrief {
  id: string;
  outcome: EditRequestOutcome;
  label: string;
  urgent: boolean;
  /** سبب الرفض كما كتبه المحرر. */
  decisionNote: string | null;
  createdAt: string;
  decidedAt: string | null;
}

/** أحدث طلب لكل خبر؛ الملغى لا يظهر للمراسل. */
export function latestEditRequestByArticle<T extends { articleId: string; status: string; createdAt: string }>(
  rows: T[],
): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of rows) {
    if (row.status === "cancelled") continue;
    const prev = map.get(row.articleId);
    if (!prev || row.createdAt > prev.createdAt) map.set(row.articleId, row);
  }
  return map;
}

export interface MyNewsBoard {
  counts: MyNewsCounts;
  editRequestsReady: boolean;
  items: MyNewsItem[];
}

export const myNewsQuerySchema = z
  .object({ filter: z.enum(MY_NEWS_FILTERS).optional().default("all") })
  .strict();

export interface MobileEditorialMe {
  userId: string;
  name: string;
  /** يرسل أخبارًا ويطلب تعديلًا (مراسل أو صاحب أخبار). */
  canReport: boolean;
  /** لوحة المشرف: articles.publish. */
  canNews: boolean;
  twoFactorEnabled: boolean;
  /** كاتب رأي (opinion.submit) — لبوابة «لوحة الكاتب» بدل أسماء الأدوار (12-07). */
  canWrite?: boolean;
  /** مكان إشعار «خبر جديد / طلب تعديل» للمحرر (canNews فقط). */
  pushTarget?: EditorialPushTarget;
  /** «مكتب سبق» مثبت ونشط على جهاز لهذا الحساب. */
  hasDesk?: boolean;
  /** يقرر في «الأخبار المحجوزة» (رئيس التحرير ومن مُنح الصلاحية). */
  canApproveHolds?: boolean;
  /** مقالات الرأي بانتظار التحرير (قدرات تبويب «الرأي» في «مكتب سبق»). */
  canOpinion?: { view: boolean; schedule: boolean; publish: boolean; returnToWriter: boolean };
}

// ── أدوات المدير في تطبيق «سبق» (المرحلة ٥، 12-07) ─────────────────────

/** إجراء على خبر منشور من قائمة «المنشور» في لوحة المحرر. */
export const MOBILE_PUBLISHED_ACTIONS = ["toggle_breaking", "toggle_featured", "toggle_hidden"] as const;
export type MobilePublishedAction = (typeof MOBILE_PUBLISHED_ACTIONS)[number];

export function isMobilePublishedAction(value: unknown): value is MobilePublishedAction {
  return typeof value === "string" && (MOBILE_PUBLISHED_ACTIONS as readonly string[]).includes(value);
}

/** الصلاحية التي يحتاجها كل إجراء (مثل أزرار لوحة الويب). */
export const MOBILE_PUBLISHED_ACTION_PERMISSION: Record<MobilePublishedAction, string> = {
  toggle_breaking: "articles.publish",
  toggle_featured: "articles.feature",
  toggle_hidden: "articles.publish",
};

export interface MobilePublishedItem {
  id: string;
  title: string;
  slug: string;
  imageUrl: string | null;
  publishedAt: string | null;
  categoryName: string | null;
  byline: string | null;
  isBreaking: boolean;
  isFeatured: boolean;
  hideFromHomepage: boolean;
}

export interface MobilePublishedBoard {
  /** الإجراءات المتاحة لهذا المستخدم (تُخفى الأخرى في التطبيق). */
  actions: MobilePublishedAction[];
  items: MobilePublishedItem[];
}
