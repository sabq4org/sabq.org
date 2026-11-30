/** عرض توكنات نشر سبق: حالة، زمن نسبي، وملخص القائمة. الحساب بيوم الرياض. */

const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export const PUBLISHER_TOKEN_EXPIRING_SOON_DAYS = 14;
export const PUBLISHER_TOKEN_STALE_DAYS = 30;

export type PublisherTokenStatus = "active" | "expiring" | "expired" | "revoked";
export type PublisherTokenViewFilter = "all" | "active" | "expiring" | "stale" | "other";
export type PublisherTokenSort = "created_desc" | "expiry_asc" | "last_used_desc";

export type PublisherTokenTiming = {
  revokedAt?: string | null;
  expiresAt: string;
  lastUsedAt?: string | null;
  createdAt?: string | null;
};

export function formatArabicInteger(value: number): string {
  return String(value).replace(/\d/g, (digit) => AR_DIGITS[Number(digit)] ?? digit);
}

function parseTime(value?: string | null): number | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : time;
}

/** فرق الأيام التقويمية في الرياض: موجب إذا كانت `to` بعد `from`. */
export function riyadhCalendarDaysBetween(from: Date, to: Date): number {
  const fromDay = Math.floor((from.getTime() + RIYADH_OFFSET_MS) / DAY_MS);
  const toDay = Math.floor((to.getTime() + RIYADH_OFFSET_MS) / DAY_MS);
  return toDay - fromDay;
}

function spanPhrase(days: number): string {
  if (days <= 0) return "اليوم";
  if (days === 1) return "يوم";
  if (days === 2) return "يومين";
  if (days < 30) {
    const unit = days <= 10 ? "أيام" : "يومًا";
    return `${formatArabicInteger(days)} ${unit}`;
  }
  const months = Math.max(1, Math.floor(days / 30));
  if (months < 12) {
    if (months === 1) return "شهر";
    if (months === 2) return "شهرين";
    const unit = months <= 10 ? "أشهر" : "شهرًا";
    return `${formatArabicInteger(months)} ${unit}`;
  }
  const years = Math.max(1, Math.floor(days / 365));
  if (years === 1) return "سنة";
  if (years === 2) return "سنتين";
  const unit = years <= 10 ? "سنوات" : "سنة";
  return `${formatArabicInteger(years)} ${unit}`;
}

export function publisherTokenStatus(token: PublisherTokenTiming, now = new Date()): PublisherTokenStatus {
  if (token.revokedAt) return "revoked";
  const expiresAt = parseTime(token.expiresAt);
  if (expiresAt == null || expiresAt <= now.getTime()) return "expired";
  const days = riyadhCalendarDaysBetween(now, new Date(expiresAt));
  if (days <= PUBLISHER_TOKEN_EXPIRING_SOON_DAYS) return "expiring";
  return "active";
}

export function publisherTokenStatusLabel(status: PublisherTokenStatus): string {
  if (status === "revoked") return "ملغى";
  if (status === "expired") return "منتهي";
  if (status === "expiring") return "ينتهي قريبًا";
  return "نشط";
}

export function expiryPhrase(expiresAt: string, now = new Date()): string {
  const time = parseTime(expiresAt);
  if (time == null) return "—";
  if (time <= now.getTime()) return "منتهٍ";
  const days = riyadhCalendarDaysBetween(now, new Date(time));
  if (days <= 0) return "اليوم";
  return `بعد ${spanPhrase(days)}`;
}

export function lastUsedPhrase(lastUsedAt: string | null | undefined, now = new Date()): string {
  const time = parseTime(lastUsedAt);
  if (time == null) return "لم يُستخدم";
  const days = riyadhCalendarDaysBetween(new Date(time), now);
  if (days <= 0) return "اليوم";
  return `منذ ${spanPhrase(days)}`;
}

export function isStalePublisherToken(token: PublisherTokenTiming, now = new Date()): boolean {
  const status = publisherTokenStatus(token, now);
  if (status !== "active" && status !== "expiring") return false;
  const reference = parseTime(token.lastUsedAt) ?? parseTime(token.createdAt);
  if (reference == null) return false;
  return riyadhCalendarDaysBetween(new Date(reference), now) >= PUBLISHER_TOKEN_STALE_DAYS;
}

export function summarizePublisherTokens(tokens: PublisherTokenTiming[], now = new Date()) {
  let active = 0;
  let expiringSoon = 0;
  let stale = 0;
  for (const token of tokens) {
    const status = publisherTokenStatus(token, now);
    if (status !== "active" && status !== "expiring") continue;
    active += 1;
    if (status === "expiring") expiringSoon += 1;
    if (isStalePublisherToken(token, now)) stale += 1;
  }
  return { active, expiringSoon, stale };
}

export function publisherTokenInView(status: PublisherTokenStatus, filter: PublisherTokenViewFilter): boolean {
  if (filter === "active") return status === "active" || status === "expiring";
  if (filter === "expiring") return status === "expiring";
  if (filter === "other") return status === "expired" || status === "revoked";
  return true;
}

export function publisherTokenMatchesFilter(
  token: PublisherTokenTiming,
  filter: PublisherTokenViewFilter,
  now = new Date(),
): boolean {
  if (filter === "stale") return isStalePublisherToken(token, now);
  return publisherTokenInView(publisherTokenStatus(token, now), filter);
}

export function countPublisherTokenFilters(tokens: PublisherTokenTiming[], now = new Date()) {
  let active = 0;
  let expiring = 0;
  let stale = 0;
  let other = 0;
  for (const token of tokens) {
    const status = publisherTokenStatus(token, now);
    if (status === "active" || status === "expiring") {
      active += 1;
      if (status === "expiring") expiring += 1;
      if (isStalePublisherToken(token, now)) stale += 1;
    } else {
      other += 1;
    }
  }
  return { all: tokens.length, active, expiring, stale, other };
}

export function sortPublisherTokens<T extends PublisherTokenTiming>(
  tokens: T[],
  sort: PublisherTokenSort,
): T[] {
  return [...tokens].sort((a, b) => {
    if (sort === "expiry_asc") {
      const aTime = parseTime(a.expiresAt) ?? Number.MAX_SAFE_INTEGER;
      const bTime = parseTime(b.expiresAt) ?? Number.MAX_SAFE_INTEGER;
      return aTime - bTime;
    }
    if (sort === "last_used_desc") {
      const aTime = parseTime(a.lastUsedAt) ?? -1;
      const bTime = parseTime(b.lastUsedAt) ?? -1;
      return bTime - aTime;
    }
    const aTime = parseTime(a.createdAt) ?? 0;
    const bTime = parseTime(b.createdAt) ?? 0;
    return bTime - aTime;
  });
}

export function publisherTokenMatchesQuery(
  token: { name: string; email: string; label: string | null; tokenPrefix: string },
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [token.name, token.email, token.label ?? "", token.tokenPrefix]
    .some((part) => part.toLowerCase().includes(needle));
}
