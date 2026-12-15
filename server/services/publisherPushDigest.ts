import type { PublishersPushEvent } from "@shared/staffPublishers";

export const PUBLISHERS_DAILY_DIGEST_HOUR_RIYADH = 18;
export const PUBLISHERS_DAILY_DIGEST_TITLE = "ملخص وكالات اليوم";

export interface PublishersDailyDigestCounts {
  published: number;
  pending: number;
  tweets: number;
  requests: number;
  total: number;
}

export interface PublishersDailyDigest {
  dayKey: string;
  counts: PublishersDailyDigestCounts;
  title: string;
  body: string;
  /** مفاتيح الأحداث المحتسبة، للاختبار والتدقيق دون كشف محتواها في الدفع. */
  eventKeys: string[];
}

function riyadhParts(date: Date): { dayKey: string; hour: number } {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Riyadh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return {
      dayKey: `${values.year}-${values.month}-${values.day}`,
      hour: Number(values.hour),
    };
  } catch {
    const local = new Date(date.getTime() + 3 * 60 * 60 * 1000);
    return {
      dayKey: local.toISOString().slice(0, 10),
      hour: local.getUTCHours(),
    };
  }
}

export function publishersRiyadhDayKey(date: Date = new Date()): string {
  return riyadhParts(date).dayKey;
}

/** يظل الملخص مستحقًا بعد الساعة 18 إذا فاتت دورة الدقيقة تلك. */
export function isPublishersDailyDigestDue(date: Date = new Date()): boolean {
  return riyadhParts(date).hour >= PUBLISHERS_DAILY_DIGEST_HOUR_RIYADH;
}

function emptyCounts(): PublishersDailyDigestCounts {
  return { published: 0, pending: 0, tweets: 0, requests: 0, total: 0 };
}

/**
 * يبني ملخصًا عدديًا من أحداث اليوم فقط. لا ينسخ العناوين أو أسماء الوكالات
 * إلى الملخص، لذلك لا يمكن أن يعيد حدثًا مكتومًا بالخطأ إذا صُفّي قبل النداء.
 */
export function buildPublishersDailyDigest(
  events: readonly PublishersPushEvent[],
  now: Date = new Date(),
): PublishersDailyDigest | null {
  const dayKey = publishersRiyadhDayKey(now);
  const counts = emptyCounts();
  const eventKeys: string[] = [];
  const seen = new Set<string>();

  for (const event of events) {
    if (seen.has(event.key)) continue;
    const at = new Date(event.at);
    if (!Number.isFinite(at.getTime()) || publishersRiyadhDayKey(at) !== dayKey || at.getTime() > now.getTime()) continue;
    seen.add(event.key);
    eventKeys.push(event.key);
    switch (event.kind) {
      case "published":
        counts.published += 1;
        break;
      case "article":
        counts.pending += 1;
        break;
      case "tweet":
        counts.tweets += 1;
        break;
      case "request":
      case "renewal_accepted":
      case "application":
        counts.requests += 1;
        break;
    }
  }

  counts.total = counts.published + counts.pending + counts.tweets + counts.requests;
  if (counts.total === 0) return null;

  return {
    dayKey,
    counts,
    title: PUBLISHERS_DAILY_DIGEST_TITLE,
    body: `نشر ${counts.published} · بانتظار التعميد ${counts.pending} · تغريدات ${counts.tweets} · طلبات ${counts.requests} · الإجمالي ${counts.total}`,
    eventKeys,
  };
}

export function isPublishersDailyDigestSentToday(dayKey: unknown, now: Date = new Date()): boolean {
  return typeof dayKey === "string" && dayKey === publishersRiyadhDayKey(now);
}

/** At most three attempts, separated by the normal one-minute job interval. */
export function canAttemptPublisherPush(prior: Record<string, number> | undefined, key: string): boolean {
  return (prior?.[key] ?? 0) < 3;
}

export function recordPublisherAttempt(
  failed: Record<string, number>, prior: Record<string, number>, keys: string[], accepted: boolean,
) {
  if (!accepted) for (const key of keys) failed[key] = (prior[key] ?? 0) + 1;
}
