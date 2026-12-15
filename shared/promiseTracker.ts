/**
 * «سجل الوعود» وبوته «وفيّ»: منطق نقي مشترك بين الخادم والواجهة.
 *
 * الوعد = ما أعلنت جهة أنه سيحدث في موعد (صريح أو تقديري) أو «قريبًا» (مفتوح)،
 * ملتقط من خبر منشور. الحالة المخزنة: قائم / تأجّل / تحقق / أُلغي. «متأخر» محسوبة:
 * وعد قائم أو مؤجل فات موعده بتوقيت الرياض، فلا تحتاج مهمة تحدّثها.
 */
import { addDays, daysBetween, toYmd, ymdToIso, type Ymd } from "./occasionDates";

export const PROMISE_BOT = { name: "وفيّ", mascot: "pom", image: "/desk-assets/mascots/pom.webp" } as const;

export const PROMISE_STATUSES = ["open", "postponed", "fulfilled", "cancelled"] as const;
export type PromiseStatus = (typeof PROMISE_STATUSES)[number];
export const PROMISE_STATUS_LABELS: Record<PromiseStatus | "late", string> = {
  open: "قائم",
  postponed: "تأجّل",
  fulfilled: "تحقق",
  cancelled: "أُلغي",
  late: "متأخر",
};
export function isPromiseStatus(v: unknown): v is PromiseStatus {
  return typeof v === "string" && (PROMISE_STATUSES as readonly string[]).includes(v);
}

export const PROMISE_DATE_TYPES = ["explicit", "estimated", "open"] as const;
export type PromiseDateType = (typeof PROMISE_DATE_TYPES)[number];
export const PROMISE_DATE_TYPE_LABELS: Record<PromiseDateType, string> = {
  explicit: "صريح",
  estimated: "تقديري",
  open: "مفتوح",
};
export function isPromiseDateType(v: unknown): v is PromiseDateType {
  return typeof v === "string" && (PROMISE_DATE_TYPES as readonly string[]).includes(v);
}

/** active = في السجل، pending = ينتظر تأكيد محرر، rejected = «ليس وعدًا». */
export const PROMISE_REVIEW_STATES = ["active", "pending", "rejected"] as const;
export type PromiseReviewState = (typeof PROMISE_REVIEW_STATES)[number];

/** ثقة النموذج التي يدخل بعدها الوعد السجل مباشرة؛ ما دونها ينتظر التأكيد. */
export const PROMISE_AUTO_ACCEPT_CONFIDENCE = 80;
/** ما دون هذه الثقة لا يُسجَّل أصلًا (ضجيج). */
export const PROMISE_MIN_CONFIDENCE = 45;

export type PromiseDisplayStatus = PromiseStatus | "late";

export function displayStatus(status: PromiseStatus, dueDate: string | null, today: Ymd): PromiseDisplayStatus {
  if (status === "fulfilled" || status === "cancelled") return status;
  const due = toYmd(dueDate);
  if (due && daysBetween(today, due) < 0) return "late";
  return status;
}

export const PROMISE_GROUPS = ["late", "week", "month", "later", "undated", "done"] as const;
export type PromiseGroup = (typeof PROMISE_GROUPS)[number];
export const PROMISE_GROUP_LABELS: Record<PromiseGroup, string> = {
  late: "متأخر",
  week: "هذا الأسبوع",
  month: "هذا الشهر",
  later: "لاحقًا",
  undated: "بلا تاريخ",
  done: "تحقق أو أُلغي",
};

/** الأسبوع = 7 أيام قادمة، والشهر = حتى 31 يومًا. */
export function promiseGroup(status: PromiseStatus, dueDate: string | null, today: Ymd): PromiseGroup {
  if (status === "fulfilled" || status === "cancelled") return "done";
  const due = toYmd(dueDate);
  if (!due) return "undated";
  const n = daysBetween(today, due);
  if (n < 0) return "late";
  if (n <= 7) return "week";
  if (n <= 31) return "month";
  return "later";
}

function daysWord(n: number): string {
  if (n === 1) return "يوم";
  if (n === 2) return "يومين";
  if (n <= 10) return `${n} أيام`;
  return `${n} يومًا`;
}

/** «بعد 4 أيام» / «غدًا» / «اليوم» / «فات منذ 6 أيام» / «بلا موعد». */
export function countdownAr(dueDate: string | null, today: Ymd): string {
  const due = toYmd(dueDate);
  if (!due) return "بلا موعد";
  const n = daysBetween(today, due);
  if (n === 0) return "اليوم";
  if (n === 1) return "غدًا";
  if (n > 0) return `بعد ${daysWord(n)}`;
  return `فات منذ ${daysWord(-n)}`;
}

/**
 * مفاتيح التذكير. كل مفتاح يُرسل مرة واحدة لكل موعد (المفتاح يحمل التاريخ، فتأجيل الوعد
 * يعيد التذكيرات للموعد الجديد).
 * - week: قبل الموعد بـ 7 أيام أو أقل (أول فرصة).
 * - due: يوم الموعد.
 * - overdue: بعد فواته بـ 3 أيام أو أكثر وما زال بلا تحديث.
 * - open30: الوعود المفتوحة كل 30 يومًا من تسجيلها: «هل حُدد موعد؟».
 */
export type PromiseReminderKind = "week" | "due" | "overdue" | "open30";

export function dueReminder(
  p: { status: PromiseStatus; dueDate: string | null; createdAt: Date | string; remindersSent: Record<string, string> },
  today: Ymd,
): { key: string; kind: PromiseReminderKind } | null {
  if (p.status === "fulfilled" || p.status === "cancelled") return null;
  const sent = p.remindersSent || {};
  const due = toYmd(p.dueDate);
  if (!due) {
    const created = toYmd(typeof p.createdAt === "string" ? p.createdAt : p.createdAt);
    if (!created) return null;
    const age = daysBetween(created, today);
    if (age < 30) return null;
    const cycle = Math.floor(age / 30);
    const key = `open30:${cycle}`;
    return sent[key] ? null : { key, kind: "open30" };
  }
  const iso = ymdToIso(due);
  const n = daysBetween(today, due);
  if (n < 0) {
    if (n > -3) return null;
    const key = `overdue:${iso}`;
    return sent[key] ? null : { key, kind: "overdue" };
  }
  if (n === 0) {
    const key = `due:${iso}`;
    return sent[key] ? null : { key, kind: "due" };
  }
  if (n <= 7) {
    const key = `week:${iso}`;
    return sent[key] ? null : { key, kind: "week" };
  }
  return null;
}

export function reminderText(kind: PromiseReminderKind, title: string, dueDate: string | null, today: Ymd): { title: string; body: string } {
  const cd = countdownAr(dueDate, today);
  switch (kind) {
    case "week":
      return { title: `${PROMISE_BOT.name}: وعد يحل ${cd}`, body: `«${title}». هل لديك ما يُحدَّث قبل الموعد؟` };
    case "due":
      return { title: `${PROMISE_BOT.name}: اليوم موعد وعد`, body: `«${title}». هل تحقق؟ حدّث حالته في سجل الوعود.` };
    case "overdue":
      return { title: `${PROMISE_BOT.name}: وعد ${cd}`, body: `«${title}». حدّث الحالة أو مدّد التاريخ.` };
    case "open30":
      return { title: `${PROMISE_BOT.name}: هل حُدد موعد؟`, body: `«${title}» ما زال بلا تاريخ. هل أعلنت الجهة موعدًا؟` };
  }
}

/** نتيجة نموذج الاستخراج بعد التحقق. */
export interface ExtractedPromise {
  what: string;
  entity: string;
  quote: string;
  dateType: PromiseDateType;
  dueDate: string | null;
  dateBasis: string | null;
  confidence: number;
  sector: string | null;
  entityKind: "gov" | "private" | null;
}
export interface ExtractedFollowUp {
  promiseId: string;
  outcome: "fulfilled" | "postponed" | "cancelled" | "related";
  newDueDate: string | null;
  note: string | null;
}

const clampText = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** يقبل تاريخًا معقولًا فقط: لا يسبق تاريخ الخبر بأكثر من 60 يومًا ولا يتجاوزه بأكثر من 10 سنوات. */
export function sanitizeDueDate(v: unknown, published: Ymd): string | null {
  if (typeof v !== "string" || !ISO.test(v)) return null;
  const d = toYmd(v);
  if (!d || d.month < 1 || d.month > 12 || d.day < 1) return null;
  // يوم موجود فعلًا في شهره (يرفض 2027-02-31 و2026-02-29) قبل أن يصل إلى عمود date.
  if (d.day > new Date(Date.UTC(d.year, d.month, 0)).getUTCDate()) return null;
  const n = daysBetween(published, d);
  if (n < -60 || n > 3650) return null;
  return ymdToIso(d);
}

/** يحوّل JSON النموذج إلى وعود صالحة، ويُسقط الناقص أو الضعيف بصمت. */
export function parseExtraction(
  raw: unknown,
  published: Ymd,
  openPromiseIds: ReadonlySet<string>,
): { promises: ExtractedPromise[]; followUps: ExtractedFollowUp[] } {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const promises: ExtractedPromise[] = [];
  const list = Array.isArray(obj.promises) ? obj.promises.slice(0, 6) : [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const what = clampText(r.what, 300);
    const entity = clampText(r.entity, 160);
    const quote = clampText(r.quote, 600);
    const confidence = Math.max(0, Math.min(100, Math.round(Number(r.confidence) || 0)));
    if (what.length < 6 || !entity || !quote || confidence < PROMISE_MIN_CONFIDENCE) continue;
    let dateType: PromiseDateType = isPromiseDateType(r.dateType) ? r.dateType : "open";
    let dueDate = dateType === "open" ? null : sanitizeDueDate(r.dueDate, published);
    if (dateType !== "open" && !dueDate) dateType = "open";
    if (dateType === "open") dueDate = null;
    const kind = r.entityKind === "gov" || r.entityKind === "private" ? r.entityKind : null;
    promises.push({
      what,
      entity,
      quote,
      dateType,
      dueDate,
      dateBasis: clampText(r.dateBasis, 200) || null,
      confidence,
      sector: clampText(r.sector, 60) || null,
      entityKind: kind,
    });
  }
  const followUps: ExtractedFollowUp[] = [];
  const fl = Array.isArray(obj.followUps) ? obj.followUps.slice(0, 6) : [];
  for (const item of fl) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.promiseId === "string" ? r.promiseId : "";
    if (!openPromiseIds.has(id)) continue;
    const outcome = r.outcome === "fulfilled" || r.outcome === "postponed" || r.outcome === "cancelled" ? r.outcome : "related";
    followUps.push({
      promiseId: id,
      outcome,
      newDueDate: outcome === "postponed" ? sanitizeDueDate(r.newDueDate, published) : null,
      note: clampText(r.note, 300) || null,
    });
  }
  return { promises, followUps };
}

/** نقطة بداية مسح الأرشيف: لا أكثر من سنة. */
export function archiveScanFrom(today: Ymd, days: number): Ymd {
  return addDays(today, -Math.max(1, Math.min(366, Math.round(days))));
}

/** كلمات للمطابقة التقريبية بين خبر جديد ووعود قائمة (لتقليل ما يُرسل للنموذج). */
export function matchTokens(text: string): Set<string> {
  const norm = text
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}\s]/gu, " ");
  const stop = new Set(["في", "من", "على", "الى", "إلى", "عن", "مع", "بعد", "قبل", "خلال", "التي", "الذي", "هذا", "هذه", "تم", "سيتم"]);
  return new Set(
    norm
      .split(/\s+/)
      .map((w) => w.replace(/^(و|ف|ب|ل|ال|وال|بال|لل)(?=\p{L}{3,})/u, ""))
      .filter((w) => w.length >= 3 && !stop.has(w)),
  );
}

export function overlapScore(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n;
}

const MAX_CANDIDATES = 12;

export interface OpenPromiseRef {
  id: string;
  what: string;
  entity: string;
  dueDate: string | null;
  articleId: string | null;
}

/** أقرب الوعود القائمة للخبر بالكلمات المشتركة، حتى لا نرسل السجل كاملًا للنموذج. */
export function pickCandidates(title: string, body: string, open: OpenPromiseRef[], articleId: string): OpenPromiseRef[] {
  const tokens = matchTokens(`${title} ${body.slice(0, 1500)}`);
  return open
    .filter((p) => p.id && p.articleId !== articleId)
    .map((p) => ({ p, s: overlapScore(tokens, matchTokens(`${p.entity} ${p.what}`)) }))
    .filter((x) => x.s >= 3)
    .sort((a, b) => b.s - a.s)
    .slice(0, MAX_CANDIDATES)
    .map((x) => x.p);
}

/**
 * الوعد نفسه منشور مرة أخرى (خبر متابعة أو إعادة صياغة): نفس الجهة تقريبًا، ومعظم كلمات «ما وُعد به» مشتركة.
 * يُسقط حتى لا يتكرر الوعد في السجل.
 */
export function isDuplicatePromise(p: { what: string; entity: string }, existing: ReadonlyArray<{ what: string; entity: string }>): boolean {
  const w = matchTokens(p.what);
  const e = matchTokens(p.entity);
  if (!w.size) return false;
  return existing.some((x) => {
    const xw = matchTokens(x.what);
    if (!xw.size) return false;
    const shared = overlapScore(w, xw) / Math.min(w.size, xw.size);
    return shared >= 0.7 && (overlapScore(e, matchTokens(x.entity)) >= 1 || !e.size);
  });
}
