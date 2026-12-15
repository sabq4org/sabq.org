// تطبيق «ناشرو سبق» — إدارة الوكالة وأرشيف الأخبار (2026-12-07).
// غلاف فوق منطق لوحة الويب نفسه (storage.updatePublisher و createPublisherCredit
// و updatePublisherCredit، وخدمات الأعضاء ومحرري سبق) حتى يتطابق أثر القرار
// من الجوال والويب. لا جداول ولا أعمدة جديدة.

import { sql } from "drizzle-orm";
import { db } from "../db";
import { storage } from "../storage";
import { insertPublisherCreditSchema, type PublisherCredit } from "@shared/schema";
import {
  creditState,
  decodeNewsCursor,
  encodeNewsCursor,
  newsBucket,
  newsPeriodStart,
  type StaffPublisherCreditCreateInput,
  type StaffPublisherCreditPackage,
  type StaffPublisherManage,
  type StaffPublisherNewsPage,
  type StaffPublisherNewsQuery,
  type StaffPublisherUpdateInput,
} from "@shared/staffPublishersAdmin";
import { StaffPublishersError } from "./staffPublishersService";
import { invalidatePublisherAccountCaches, listPublisherMembers } from "./publisherPortalService";
import { listPublisherEditors } from "./publisherOnBehalfService";

const iso = (value: Date | string | null | undefined): string | null => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const dayOnly = (value: Date | string | null | undefined): string | null => iso(value)?.slice(0, 10) ?? null;

async function requirePublisher(publisherId: string) {
  const publisher = await storage.getPublisher(publisherId);
  if (!publisher) throw new StaffPublishersError(404, "not_found", "الوكالة غير موجودة");
  return publisher;
}

export function toCreditPackage(credit: PublisherCredit, now: Date = new Date()): StaffPublisherCreditPackage {
  return {
    id: credit.id,
    packageName: credit.packageName,
    isUnlimited: Boolean(credit.isUnlimited),
    totalCredits: credit.totalCredits,
    usedCredits: credit.usedCredits,
    remainingCredits: credit.remainingCredits,
    period: credit.period,
    startDate: iso(credit.startDate),
    expiryDate: iso(credit.expiryDate),
    isActive: credit.isActive,
    price: credit.price ?? null,
    notes: credit.notes ?? null,
    state: creditState(credit, now),
  };
}

export async function getStaffPublisherManage(publisherId: string): Promise<StaffPublisherManage> {
  const publisher = await requirePublisher(publisherId);
  const [credits, members, editors] = await Promise.all([
    storage.getPublisherCredits(publisherId),
    listPublisherMembers(publisherId),
    listPublisherEditors(publisherId).catch(() => []),
  ]);
  const mode = publisher.socialPublishMode;
  const now = new Date();
  return {
    profile: {
      agencyName: publisher.agencyName,
      agencyNameEn: publisher.agencyNameEn ?? null,
      contactPerson: publisher.contactPerson ?? null,
      contactPersonEn: publisher.contactPersonEn ?? null,
      email: publisher.email ?? null,
      phoneNumber: publisher.phoneNumber ?? null,
      commercialRegistration: publisher.commercialRegistration ?? null,
      taxNumber: publisher.taxNumber ?? null,
      address: publisher.address ?? null,
      notes: publisher.notes ?? null,
      publishingEndsAt: dayOnly(publisher.publishingEndsAt),
      autoPublish: Boolean(publisher.autoPublish),
      isActive: Boolean(publisher.isActive),
      socialPublishMode: mode === "off" || mode === "direct" ? mode : "approval",
    },
    credits: credits.map((c) => toCreditPackage(c, now)),
    members: (members ?? []).map((m) => ({
      id: m.id,
      name: [m.firstName, m.lastName].filter(Boolean).join(" ").trim() || m.email || "مستخدم",
      email: m.email ?? null,
      isOwner: m.isOwner,
    })),
    editors: editors.map((e) => ({
      id: e.id,
      name: e.name,
      role: e.role,
      publishedThisMonth: e.publishedThisMonth,
    })),
  };
}

/** نفس PATCH /api/admin/publishers/:id: يعيد القيم القديمة للتدقيق. */
export async function updateStaffPublisher(publisherId: string, input: StaffPublisherUpdateInput) {
  const before = await requirePublisher(publisherId);
  const after = await storage.updatePublisher(publisherId, input);
  // وضع النشر والتعليق يظهران فورًا لحسابات الوكالة (كما في الويب).
  await invalidatePublisherAccountCaches(publisherId);
  const oldValue: Record<string, unknown> = {};
  for (const key of Object.keys(input)) oldValue[key] = (before as Record<string, unknown>)[key] ?? null;
  return { publisher: after, oldValue };
}

/** نفس POST /api/admin/publishers/:id/credits (التحقق نفسه عبر insertPublisherCreditSchema). */
export async function addStaffPublisherCredit(publisherId: string, input: StaffPublisherCreditCreateInput) {
  await requirePublisher(publisherId);
  const creditData = insertPublisherCreditSchema.parse({
    packageName: input.packageName,
    isUnlimited: input.isUnlimited,
    totalCredits: input.isUnlimited ? 0 : input.totalCredits,
    period: input.period,
    // أيام الرياض: البداية من منتصف الليل والانتهاء آخر اليوم (لا منتصف ليل UTC).
    startDate: `${input.startDate}T00:00:00+03:00`,
    expiryDate: input.expiryDate ? `${input.expiryDate}T23:59:59+03:00` : null,
    price: input.price ?? null,
    currency: "SAR",
    notes: input.notes || null,
  });
  const credit = await storage.createPublisherCredit({
    ...creditData,
    publisherId,
    remainingCredits: creditData.totalCredits,
  } as Parameters<typeof storage.createPublisherCredit>[0]);
  return toCreditPackage(credit);
}

/** نفس PATCH /api/admin/publishers/:id/credits/:creditId (تمديد الانتهاء أو التعطيل). */
export async function updateStaffPublisherCredit(
  publisherId: string,
  creditId: string,
  input: { expiryDate?: string; isActive?: false },
) {
  await requirePublisher(publisherId);
  const credit = await storage.getPublisherCreditById(creditId);
  if (!credit || credit.publisherId !== publisherId) {
    throw new StaffPublishersError(404, "not_found", "الباقة غير موجودة");
  }
  const updates: { expiryDate?: Date; isActive?: boolean } = {};
  if (input.expiryDate) {
    // نهاية اليوم المختار بتوقيت الرياض: الباقة تبقى صالحة طوال ذلك اليوم.
    const end = new Date(`${input.expiryDate}T23:59:59+03:00`);
    if (credit.startDate && end.getTime() < credit.startDate.getTime()) {
      throw new StaffPublishersError(400, "validation_error", "الانتهاء قبل بداية الباقة");
    }
    updates.expiryDate = end;
  }
  if (input.isActive === false) updates.isActive = false;
  const updated = await storage.updatePublisherCredit(creditId, updates);
  return { credit: toCreditPackage(updated), before: credit };
}

// ── أرشيف الأخبار ─────────────────────────────────────────────────

interface NewsRow {
  id: string;
  title: string;
  status: string;
  publisher_status: string | null;
  publisher_id: string;
  agency_name: string;
  agency_logo_url: string | null;
  sort_at: Date | string;
  views: number | null;
  author_first: string | null;
  author_last: string | null;
}

/**
 * كل أخبار الوكالات، الأحدث أولًا، بمؤشر صفحات ثابت.
 * خبر الوكالة = نفس قاعدة الإشعارات وملف الوكالة (agencyArticleCondition):
 * مختوم بـpublisher_id، أو غير مختوم وخُصم من باقة وكالة، أو كاتبه مالكها
 * أو عضو مربوط بها. المسودة التي لم تُرسل لسبق لا تظهر.
 */
export async function listStaffPublisherNews(
  query: StaffPublisherNewsQuery,
  now: Date = new Date(),
): Promise<StaffPublisherNewsPage> {
  const cursor = decodeNewsCursor(query.cursor);
  const since = newsPeriodStart(query.period, now);
  const sortAt = sql`(case when a.status in ('published','scheduled') then coalesce(a.published_at, a.scheduled_at, a.updated_at) else coalesce(a.publisher_submitted_at, a.updated_at) end)`;

  const statusFilter = (() => {
    switch (query.status) {
      case "published":
        return sql`a.status = 'published'`;
      case "scheduled":
        return sql`a.status = 'scheduled'`;
      case "deleted":
        return sql`a.status = 'archived'`;
      case "pending":
        return sql`a.status not in ('published','scheduled','archived') and a.publisher_status = 'pending'`;
      case "returned":
        return sql`a.status not in ('published','scheduled','archived') and a.publisher_status in ('needs_changes','rejected')`;
      default:
        return sql`true`;
    }
  })();

  const pattern = query.q ? `%${query.q.replace(/[%_\\]/g, (m) => `\\${m}`)}%` : null;

  const agencyArticles = sql`
    with agency_articles as (
      select distinct on (x.article_id) x.article_id, x.publisher_id
      from (
        select a.id as article_id, a.publisher_id, 1 as rank
          from articles a where a.publisher_id is not null
        union all
        select l.article_id, l.publisher_id, 2 as rank
          from publisher_credit_logs l
          join articles a on a.id = l.article_id
          where l.action_type = 'credit_used' and a.publisher_id is null
        union all
        select a.id, p.id, 3 as rank
          from publishers p join articles a on a.author_id = p.user_id
          where a.publisher_id is null
        union all
        select a.id, u.linked_publisher_id, 4 as rank
          from users u join articles a on a.author_id = u.id
          where u.linked_publisher_id is not null and a.publisher_id is null
      ) x
      -- نُقل من الوكالة إلى «خبر سبق» (أُعيد خصمه): لم يعد خبرها.
      -- آخر حركة خصم/إعادة هي الفاصلة (إعادة النشر بعد النقل تخصم من جديد).
      where x.rank = 1 or (
        select r.action_type from publisher_credit_logs r
         where r.article_id = x.article_id and r.publisher_id = x.publisher_id
           and r.action_type in ('credit_used', 'credit_settled', 'credit_refunded')
         order by r.created_at desc limit 1) is distinct from 'credit_refunded'
      order by x.article_id, x.rank
    )`;
  const filters = sql`not (a.status = 'draft' and a.publisher_status is null)
       and not (a.status = 'archived' and a.publisher_status is null and a.published_at is null)
       and ${statusFilter}
       ${query.publisherId ? sql`and aa.publisher_id = ${query.publisherId}` : sql``}
       ${pattern ? sql`and a.title ilike ${pattern}` : sql``}
       ${since ? sql`and ${sortAt} >= ${since.toISOString()}` : sql``}`;

  const result = await db.execute(sql`
    ${agencyArticles}
    select a.id, a.title, a.status, a.publisher_status, aa.publisher_id,
           p.agency_name, p.logo_url as agency_logo_url, ${sortAt} as sort_at, a.views,
           u.first_name as author_first, u.last_name as author_last
      from agency_articles aa
      join articles a on a.id = aa.article_id
      join publishers p on p.id = aa.publisher_id
      left join users u on u.id = a.author_id
     where ${filters}
       ${cursor ? sql`and (${sortAt}, a.id) < (${cursor.at.toISOString()}::timestamp, ${cursor.id})` : sql``}
     order by sort_at desc, a.id desc
     limit ${query.limit + 1}
  `);
  // The count for the header («1,284 خبر») only on the first page.
  let total: number | null = null;
  if (!cursor) {
    const counted = await db.execute(sql`
      ${agencyArticles}
      select count(*)::int as total
        from agency_articles aa
        join articles a on a.id = aa.article_id
        join publishers p on p.id = aa.publisher_id
       where ${filters}
    `);
    const countRows = (counted as unknown as { rows?: Array<{ total: number | string }> }).rows ?? [];
    total = Number(countRows[0]?.total ?? 0) || 0;
  }
  const rows = ((result as unknown as { rows?: NewsRow[] }).rows ?? []) as NewsRow[];
  const page = rows.slice(0, query.limit);
  const items = page.map((r) => {
    const label = newsBucket(r.status, r.publisher_status);
    const at = r.sort_at instanceof Date ? r.sort_at : new Date(r.sort_at);
    return {
      id: r.id,
      title: r.title,
      publisherId: r.publisher_id,
      agencyName: r.agency_name,
      agencyLogoUrl: r.agency_logo_url ?? null,
      status: r.status,
      publisherStatus: r.publisher_status ?? null,
      ...label,
      at: at.toISOString(),
      views: r.status === "published" ? Number(r.views) || 0 : 0,
      enteredBy: [r.author_first, r.author_last].filter(Boolean).join(" ").trim() || null,
    };
  });
  const last = page[page.length - 1];
  const lastAt = last ? (last.sort_at instanceof Date ? last.sort_at : new Date(last.sort_at)) : null;
  return {
    items,
    total,
    nextCursor: rows.length > query.limit && last && lastAt ? encodeNewsCursor(lastAt, last.id) : null,
  };
}
