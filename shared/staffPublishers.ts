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
}

export interface StaffPublishersHome {
  summary: {
    waiting: number;
    articles: number;
    tweets: number;
    requests: number;
    applications: number;
    oldestWaitingSince: string | null;
  };
  /** الأقدم أولًا. */
  queue: StaffPublisherQueueItem[];
  attention: { needsAttention: number; agencies: number };
}

export interface StaffPublisherArticleSummary {
  id: string;
  title: string;
  status: string;
  publisherStatus: string | null;
  publishedAt: string | null;
  views: number;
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
  agencyName: string;
  contactPerson: string;
  logoUrl: string | null;
  commercialRegistration: string | null;
  address: string | null;
  loginEmailInUse: boolean;
  status: string;
  createdAt: string;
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
  applications: Array<{ id: string; agencyName: string; contactPerson: string; createdAt: Date | string }>;
  creditByPublisher: Map<string, StaffPublisherCredit | null>;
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
      title: "طلب انضمام وكالة جديدة",
      detail: `المسؤول: ${app.contactPerson}`,
      waitingSince: new Date(app.createdAt).toISOString(),
      impact: null,
    });
  }
  return items.sort((a, b) => a.waitingSince.localeCompare(b.waitingSince));
}

