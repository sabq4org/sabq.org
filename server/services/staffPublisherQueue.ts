import { sql } from "drizzle-orm";
import type { StaffPublisherQueueItem, StaffPublishersHome } from "@shared/staffPublishers";
import { db } from "../db";

// One relation for the home counters, cursor pages and notifications. Apply
// limits only after classifying the side currently responsible for each item.
const waiting = sql`
  SELECT 'article'::text AS kind, ('article:' || a.id)::text AS id, a.publisher_id::text AS publisher_id,
         p.agency_name, p.logo_url AS agency_logo_url, a.title,
         NULL::text AS detail,
         date_trunc('milliseconds', coalesce(a.publisher_submitted_at, a.created_at)) AS waiting_since
  FROM articles a JOIN publishers p ON p.id = a.publisher_id
  WHERE a.status = 'draft' AND a.publisher_status = 'pending'
  UNION ALL
  SELECT 'tweet', ('tweet:' || s.id)::text, s.publisher_id::text, p.agency_name, p.logo_url,
         coalesce('تغريدة لخبر · ' || nullif(left(a.title, 160), ''), 'تغريدة مقترحة'), NULL::text, date_trunc('milliseconds', s.created_at)
  FROM social_posts s JOIN publishers p ON p.id = s.publisher_id
  LEFT JOIN articles a ON a.id = s.article_id
  WHERE s.status = 'draft' AND s.publisher_id IS NOT NULL
  UNION ALL
  SELECT CASE WHEN r.status = 'accepted' THEN 'renewal_accepted' ELSE 'request' END,
         (CASE WHEN r.status = 'accepted' THEN 'renewal_accepted:' ELSE 'request:' END || r.id)::text,
         r.publisher_id::text, p.agency_name, p.logo_url,
         (CASE r.type WHEN 'renewal' THEN 'تجديد الباقة' WHEN 'window_extension' THEN 'تمديد فترة النشر' ELSE 'طلب آخر' END)
           || (CASE r.status WHEN 'accepted' THEN ' · قبلت الوكالة العرض' WHEN 'offered' THEN ' · طلبت الوكالة التواصل' ELSE '' END),
         CASE WHEN r.status = 'accepted' THEN 'بانتظار تأكيد الدفع وتفعيل الباقة' ELSE left(r.message, 140) END,
         date_trunc('milliseconds', CASE WHEN r.status IN ('offered','accepted')
             AND r.offer->>'respondedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T'
           AND pg_input_is_valid(r.offer->>'respondedAt', 'timestamptz')
           THEN (r.offer->>'respondedAt')::timestamptz
           ELSE r.created_at END)
  FROM publisher_requests r JOIN publishers p ON p.id = r.publisher_id
  WHERE r.status IN ('open', 'accepted') OR (r.status = 'offered' AND r.offer->>'response' = 'contact')
  UNION ALL
  SELECT 'application', ('application:' || pa.id)::text, NULL::text, pa.agency_name, pa.logo_url,
         'طلب انضمام وكالة جديدة', 'المسؤول: ' || pa.contact_person, date_trunc('milliseconds', pa.created_at)
  FROM publisher_applications pa
  WHERE pa.status = 'pending'
`;

interface Row extends Record<string, unknown> {
  kind: StaffPublisherQueueItem["kind"];
  id: string;
  publisher_id: string | null;
  agency_name: string;
  agency_logo_url: string | null;
  title: string;
  detail: string | null;
  waiting_since: Date | string;
}

function queueItem(row: Row): StaffPublisherQueueItem {
  return {
    id: row.id, entityId: row.id.slice(row.id.indexOf(":") + 1), kind: row.kind,
    publisherId: row.publisher_id, agencyName: row.agency_name, agencyLogoUrl: row.agency_logo_url,
    title: row.title, detail: row.detail, waitingSince: new Date(row.waiting_since).toISOString(),
    impact: row.kind === "tweet" ? "التغريدة مجانية ولا تخصم من الباقة" : null,
  };
}

export function readQueueCursor(value: string) {
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof parsed.waitingSince === "string" && typeof parsed.id === "string"
        && new Date(parsed.waitingSince).toISOString() === parsed.waitingSince
        && /^(article|tweet|request|renewal_accepted|application):[A-Za-z0-9_-]{1,64}$/.test(parsed.id)) {
      return { waitingSince: String(parsed.waitingSince), id: String(parsed.id) };
    }
  } catch { /* Invalid cursor. */ }
  return null;
}

type Counts = Omit<StaffPublishersHome["summary"], "publishedToday">;

export async function waitingPage(limit: number, cursor: ReturnType<typeof readQueueCursor> = null, tweetsOnly = false) {
  const source = tweetsOnly ? sql`SELECT * FROM (${waiting}) stream WHERE kind = 'tweet'` : waiting;
  const after = cursor
    ? sql`(q.waiting_since, q.id) > (${cursor.waitingSince}::timestamptz, ${cursor.id})`
    : sql`true`;
  // Counts and page must describe the same instant, including an empty last page.
  const result = await db.execute(sql`
    WITH q AS (${source}), counts AS (
      SELECT count(*)::int AS waiting, min(waiting_since) AS oldest,
        count(*) FILTER (WHERE kind='article')::int AS articles,
        count(*) FILTER (WHERE kind='tweet')::int AS tweets,
        count(*) FILTER (WHERE kind IN ('request','renewal_accepted'))::int AS requests,
        count(*) FILTER (WHERE kind='application')::int AS applications
      FROM q
    ), page AS (
      SELECT * FROM q WHERE ${after} ORDER BY waiting_since, id LIMIT ${limit + 1}
    )
    SELECT counts.*, page.* FROM counts LEFT JOIN page ON true ORDER BY page.waiting_since, page.id
  `);
  const rows = result.rows as (Row & Counts & { oldest: Date | string | null })[];
  const { waiting: total, oldest, articles, tweets, requests, applications } = rows[0];
  const oldestWaitingSince = oldest ? new Date(oldest).toISOString() : null;
  const summary: Counts = { waiting: total, articles, tweets, requests, applications, oldestWaitingSince };
  const items = rows.slice(0, limit).filter(row => row.id).map(queueItem);
  const last = items.at(-1);
  const nextCursor = rows.length > limit && last
    ? Buffer.from(JSON.stringify({ waitingSince: last.waitingSince, id: last.id })).toString("base64url")
    : null;
  return { items, summary, nextCursor, total, oldestWaitingSince };
}

export async function waitingForNotifications(since: Date, now: Date) {
  const result = await db.execute(sql`
    WITH q AS (${waiting}) SELECT * FROM q
    WHERE waiting_since BETWEEN ${since.toISOString()}::timestamptz AND ${now.toISOString()}::timestamptz
    ORDER BY waiting_since, id
  `);
  return (result.rows as Row[]).map(queueItem);
}
