/** عرض توكنات نشر سبق: حالة، زمن نسبي، وملخص القائمة. الحساب بيوم الرياض، والأرقام لاتينية والتاريخ ميلادي. */

const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;

export const PUBLISHER_TOKEN_EXPIRING_SOON_DAYS = 14;
export const PUBLISHER_TOKEN_STALE_DAYS = 30;

export type PublisherTokenStatus = "active" | "expiring" | "expired" | "revoked";
/** «النشطة» تشمل المهملة والقريبة من الانتهاء؛ «السجل» = المبطلة والمنتهية. */
export type PublisherTokenViewFilter = "active" | "expiring" | "stale" | "history";
export type PublisherTokenSort = "created_desc" | "expiry_asc" | "last_used_desc";

export type PublisherTokenTiming = {
  revokedAt?: string | null;
  expiresAt: string;
  lastUsedAt?: string | null;
  createdAt?: string | null;
};

/** عدد بأرقام لاتينية (تفضيل سبق في لوحة التحكم). */
export function formatInteger(value: number): string {
  return String(Math.trunc(value));
}

function riyadhParts(date: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const out: Record<string, string> = {};
  for (const part of parts) out[part.type] = part.value;
  return out;
}

/** تاريخ ميلادي بتوقيت الرياض: 2027-02-21. */
export function formatRiyadhDate(value?: string | Date | null): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const p = riyadhParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

/** تاريخ ووقت ميلادي بتوقيت الرياض: 2027-02-21 12:06. */
export function formatRiyadhDateTime(value?: string | Date | null): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const p = riyadhParts(date);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

/** عدد المواد المنشورة عبر التوكن خلال آخر 30 يومًا، بصياغة عربية سليمة. */
export function usagePhrase(count: number | null | undefined): string {
  const n = Math.max(0, Math.trunc(count ?? 0));
  if (n === 0) return "لم ينشر خلال 30 يومًا";
  if (n === 1) return "نشر مادة واحدة خلال 30 يومًا";
  if (n === 2) return "نشر مادتين خلال 30 يومًا";
  if (n <= 10) return `نشر ${n} مواد خلال 30 يومًا`;
  return `نشر ${n} مادة خلال 30 يومًا`;
}

/** «توكن واحد» / «توكنان» / «3 توكنات» / «11 توكنًا». */
export function tokenCountPhrase(count: number): string {
  if (count === 1) return "توكن واحد";
  if (count === 2) return "توكنان";
  if (count <= 10) return `${count} توكنات`;
  return `${count} توكنًا`;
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
    return `${formatInteger(days)} ${unit}`;
  }
  const months = Math.max(1, Math.floor(days / 30));
  if (months < 12) {
    if (months === 1) return "شهر";
    if (months === 2) return "شهرين";
    const unit = months <= 10 ? "أشهر" : "شهرًا";
    return `${formatInteger(months)} ${unit}`;
  }
  const years = Math.max(1, Math.floor(days / 365));
  if (years === 1) return "سنة";
  if (years === 2) return "سنتين";
  const unit = years <= 10 ? "سنوات" : "سنة";
  return `${formatInteger(years)} ${unit}`;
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
  if (status === "revoked") return "مبطل";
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
  if (filter === "history") return status === "expired" || status === "revoked";
  return false;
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
  let history = 0;
  for (const token of tokens) {
    const status = publisherTokenStatus(token, now);
    if (status === "active" || status === "expiring") {
      active += 1;
      if (status === "expiring") expiring += 1;
      if (isStalePublisherToken(token, now)) stale += 1;
    } else {
      history += 1;
    }
  }
  return { active, expiring, stale, history };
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

export type PublisherTokenAccountGroup<T> = {
  userId: string;
  name: string;
  email: string;
  tokens: T[];
};

/** يجمع التوكنات حسب الحساب مع الحفاظ على ترتيب القائمة: الحساب يظهر في موضع أول توكن له. */
export function groupPublisherTokensByAccount<T extends { userId: string; name: string; email: string }>(
  tokens: T[],
): PublisherTokenAccountGroup<T>[] {
  const groups = new Map<string, PublisherTokenAccountGroup<T>>();
  for (const token of tokens) {
    const existing = groups.get(token.userId);
    if (existing) existing.tokens.push(token);
    else groups.set(token.userId, { userId: token.userId, name: token.name, email: token.email, tokens: [token] });
  }
  return Array.from(groups.values());
}

/** حرف الصورة الرمزية: أول حرف من الاسم. */
export function accountInitial(name: string): string {
  const first = Array.from(name.trim())[0];
  return first ? first.toUpperCase() : "؟";
}
