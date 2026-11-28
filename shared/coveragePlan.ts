/**
 * خطط التغطية في «تقويم سبق» (المرحلة 3): منطق صرف بلا قاعدة بيانات، يستخدمه الخادم والواجهة.
 *
 * - كل خطة تخص «موعدًا» واحدًا لمناسبة (يوم عالمي أو مناسبة تقويم) في تاريخ بعينه بتوقيت الرياض.
 * - التذكير قبل 7 و3 أيام ويوم واحد يصل لمن لم ينجز مهمته فقط.
 * - ملف الاشتراك (iCal) يُبنى هنا نصًّا خالصًا.
 */
import {
  addDays,
  annualDateInYear,
  daysBetween,
  hijriOccurrenceInYear,
  toHijri,
  toYmd,
  ymdToIso,
  type AnnualOccasionInput,
  type Ymd,
} from "./occasionDates";

export const OCCASION_KINDS = ["world_day", "calendar_event"] as const;
export type OccasionKind = (typeof OCCASION_KINDS)[number];

export const COVERAGE_TASK_TYPES = ["report", "infographic", "opinion", "social", "feature", "video", "other"] as const;
export type CoverageTaskType = (typeof COVERAGE_TASK_TYPES)[number];

export const COVERAGE_TASK_TYPE_LABELS: Record<CoverageTaskType, string> = {
  report: "تقرير",
  infographic: "إنفوجرافيك",
  opinion: "رأي",
  social: "سوشال",
  feature: "فيتشر",
  video: "فيديو",
  other: "أخرى",
};

export const COVERAGE_TASK_TYPE_ICONS: Record<CoverageTaskType, string> = {
  report: "📰",
  infographic: "📊",
  opinion: "✍️",
  social: "📱",
  feature: "🎙️",
  video: "🎬",
  other: "📌",
};

export const COVERAGE_TASK_STATUSES = ["planned", "in_progress", "done", "cancelled"] as const;
export type CoverageTaskStatus = (typeof COVERAGE_TASK_STATUSES)[number];

export const COVERAGE_TASK_STATUS_LABELS: Record<CoverageTaskStatus, string> = {
  planned: "مخطط",
  in_progress: "قيد العمل",
  done: "جاهز",
  cancelled: "ملغى",
};

/** التذكير قبل المناسبة بهذه الأيام (الساعة 8:00 بتوقيت الرياض). */
export const COVERAGE_REMINDER_OFFSETS = [7, 3, 1] as const;
/** تنبيه مدير المحتوى بمناسبة بلا خطة عندما يبقى عليها هذا العدد من الأيام أو أقل. */
export const NO_PLAN_ALERT_DAYS = 7;
/** «مزدحم»: هذا العدد من المهام أو أكثر للشخص نفسه في اليوم نفسه. */
export const BUSY_TASKS_PER_DAY = 2;

/** الأدوار التي يُسند إليها عمل في خطة التغطية. */
export const COVERAGE_ASSIGNABLE_ROLES = [
  "system_admin",
  "admin",
  "editor",
  "content_manager",
  "reporter",
  "opinion_author",
  "media_manager",
] as const;

export function isOccasionKind(value: unknown): value is OccasionKind {
  return typeof value === "string" && (OCCASION_KINDS as readonly string[]).includes(value);
}
export function isCoverageTaskType(value: unknown): value is CoverageTaskType {
  return typeof value === "string" && (COVERAGE_TASK_TYPES as readonly string[]).includes(value);
}
export function isCoverageTaskStatus(value: unknown): value is CoverageTaskStatus {
  return typeof value === "string" && (COVERAGE_TASK_STATUSES as readonly string[]).includes(value);
}

/** موعد التسليم المقترح قبل المناسبة، بالأيام، حسب نوع المهمة. */
const DEFAULT_LEAD_DAYS: Record<CoverageTaskType, number> = {
  report: 2,
  feature: 2,
  infographic: 1,
  opinion: 1,
  video: 1,
  other: 1,
  social: 0,
};

/** موعد التسليم المقترح. لا يقع قبل اليوم (مناسبة قريبة جدًا = التسليم اليوم). */
export function defaultDueDate(occurrence: Ymd, taskType: CoverageTaskType, today: Ymd): Ymd {
  const due = addDays(occurrence, -DEFAULT_LEAD_DAYS[taskType]);
  if (daysBetween(today, due) < 0) return daysBetween(today, occurrence) < 0 ? occurrence : today;
  return due;
}

/** «الخطة الجاهزة»: تقرير + إنفوجرافيك + منشورات يوم المناسبة. */
export function coverageTemplate(occasionTitle: string): Array<{ taskType: CoverageTaskType; title: string }> {
  const name = occasionTitle.trim();
  return [
    { taskType: "report", title: `تقرير: ${name}` },
    { taskType: "infographic", title: `إنفوجرافيك: ${name} بالأرقام` },
    { taskType: "social", title: `منشورات المنصات: ${name}` },
  ];
}

export interface ReadinessTask {
  status: string;
  assigneeId?: string | null;
  dueDate?: string | Date | null;
}

export type ReadinessState = "none" | "skipped" | "progress" | "ready";

export interface PlanReadiness {
  state: ReadinessState;
  /** المهام غير الملغاة. */
  total: number;
  done: number;
  /** 0 إلى 100. */
  percent: number;
  unassigned: number;
  overdue: number;
}

/** جاهزية خطة: نسبة المنجز من المهام غير الملغاة، ومهام بلا مسؤول، ومتأخرة عن موعدها. */
export function planReadiness(
  tasks: ReadinessTask[],
  opts: { skipped?: boolean; today?: Ymd } = {},
): PlanReadiness {
  const active = tasks.filter((t) => t.status !== "cancelled");
  const done = active.filter((t) => t.status === "done").length;
  const unassigned = active.filter((t) => t.status !== "done" && !t.assigneeId).length;
  let overdue = 0;
  if (opts.today) {
    for (const t of active) {
      if (t.status === "done") continue;
      const due = t.dueDate ? toYmd(t.dueDate) : null;
      if (due && daysBetween(opts.today, due) < 0) overdue++;
    }
  }
  const total = active.length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  let state: ReadinessState;
  if (opts.skipped) state = "skipped";
  else if (total === 0) state = "none";
  else if (done === total) state = "ready";
  else state = "progress";
  return { state, total, done, percent, unassigned, overdue };
}

export interface ReminderTask {
  status: string;
  assigneeId?: string | null;
  remindersSent?: Record<string, string> | null;
}

/**
 * مفتاح التذكير المستحق اليوم لمهمة ("7" أو "3" أو "1")، أو null.
 * يُرسل لمن عليه مهمة لم تُنجز ولم تُلغَ، مرة واحدة لكل مفتاح.
 */
export function dueReminderKey(task: ReminderTask, occurrence: Ymd, today: Ymd): string | null {
  if (!task.assigneeId) return null;
  if (task.status === "done" || task.status === "cancelled") return null;
  const left = daysBetween(today, occurrence);
  if (!(COVERAGE_REMINDER_OFFSETS as readonly number[]).includes(left)) return null;
  const key = String(left);
  if (task.remindersSent && task.remindersSent[key]) return null;
  return key;
}

/** نص التذكير، بأرقام لاتينية. */
export function reminderLeadText(daysLeft: number): string {
  if (daysLeft === 1) return "غدًا";
  if (daysLeft === 2) return "بعد يومين";
  if (daysLeft >= 3 && daysLeft <= 10) return `بعد ${daysLeft} أيام`;
  return `بعد ${daysLeft} يومًا`;
}

// ───────── ضغط الغرفة ─────────

export interface LoadTask {
  assigneeId: string | null;
  dueDate: string;
  status: string;
}

export interface LoadRow {
  assigneeId: string | null;
  /** عدد المهام في كل يوم من الأيام المعروضة (بالترتيب). */
  perDay: number[];
  total: number;
  busyDays: number;
}

export interface LoadGrid {
  days: string[];
  rows: LoadRow[];
  /** مجموع المهام في كل يوم. */
  totals: number[];
  totalTasks: number;
  unassigned: number;
}

/** مصفوفة «من عليه كم مهمة في أي يوم» للمهام غير المنجزة وغير الملغاة. */
export function buildLoadGrid(tasks: LoadTask[], from: Ymd, dayCount: number): LoadGrid {
  const days = Array.from({ length: dayCount }, (_, i) => ymdToIso(addDays(from, i)));
  const index = new Map(days.map((d, i) => [d, i]));
  const byAssignee = new Map<string, LoadRow>();
  const totals = days.map(() => 0);
  let totalTasks = 0;
  let unassigned = 0;
  for (const t of tasks) {
    if (t.status === "done" || t.status === "cancelled") continue;
    const i = index.get(String(t.dueDate).slice(0, 10));
    if (i === undefined) continue;
    const key = t.assigneeId ?? "";
    let row = byAssignee.get(key);
    if (!row) {
      row = { assigneeId: t.assigneeId ?? null, perDay: days.map(() => 0), total: 0, busyDays: 0 };
      byAssignee.set(key, row);
    }
    row.perDay[i]++;
    row.total++;
    totals[i]++;
    totalTasks++;
    if (!t.assigneeId) unassigned++;
  }
  const rows = [...byAssignee.values()].map((r) => ({
    ...r,
    busyDays: r.assigneeId ? r.perDay.filter((n) => n >= BUSY_TASKS_PER_DAY).length : 0,
  }));
  // المسؤولون بالأكثر حملًا أولًا، و«بلا مسؤول» في الأخير.
  rows.sort((a, b) => {
    if (!a.assigneeId !== !b.assigneeId) return a.assigneeId ? -1 : 1;
    return b.total - a.total;
  });
  return { days, rows, totals, totalTasks, unassigned };
}

// ───────── الأرشيف ─────────

/**
 * عبارات البحث في عناوين الأرشيف لمناسبة: الاسم كاملًا، ولبّه بعد «اليوم العالمي/الدولي/الوطني»
 * بصيغتيه («للغة العربية» و«اللغة العربية»).
 */
/**
 * مواعيد المناسبة نفسها قبل سنة وسنتين، بتقويم تكرارها: اليوم الهجري يتنقّل في الميلادي
 * (رمضان 1447 بدأ قبل رمضان 1448 بأحد عشر يومًا تقريبًا)، فلا يصح تثبيت الشهر واليوم الميلاديين.
 */
export function pastOccurrences(input: AnnualOccasionInput, occurrence: Ymd, yearsBack: number[] = [1, 2]): Ymd[] {
  const hijri = input.recurrenceCalendar === "hijri" && !!input.hijriMonth && !!input.hijriDay;
  const out: Ymd[] = [];
  for (const back of yearsBack) {
    const d = hijri
      ? hijriOccurrenceInYear(toHijri(occurrence).year - back, Number(input.hijriMonth), Number(input.hijriDay), input.hijriDateOverrides)
      : annualDateInYear(occurrence.year - back, occurrence.month, occurrence.day);
    if (d) out.push(d);
  }
  return out;
}

export function archiveSearchTerms(name: string): string[] {
  const clean = name.replace(/[«»"']/g, "").replace(/\s+/g, " ").trim();
  const terms = new Set<string>();
  if (clean.length >= 3) terms.add(clean);
  const core = clean
    .replace(/^(?:ال)?يوم\s+/, "")
    .replace(/^(?:العالمي|الدولي|الوطني|العربي|الخليجي)\s+/, "")
    .trim();
  if (core && core !== clean && core.length >= 4) {
    terms.add(core);
    // «للتسامح» = لـ + «التسامح»، و«للغة» = لـ + «اللغة»: لا نعرف أيهما فنجرّب الاثنين.
    if (core.startsWith("لل")) {
      terms.add(`ال${core.slice(2)}`);
      terms.add(`ال${core.slice(1)}`);
    } else if (core.startsWith("ل") && core.length > 4) terms.add(core.slice(1));
    // «المعلم» تُكتب أيضًا «للمعلم».
    if (core.startsWith("ال")) terms.add(`ل${core.slice(1)}`);
  }
  return [...terms].filter((t) => t.length >= 4).slice(0, 4);
}

// ───────── ملف iCal ─────────

export interface IcsEntry {
  uid: string;
  /** يوم كامل بتوقيت الرياض. */
  date: Ymd;
  title: string;
  description?: string | null;
  url?: string | null;
  categories?: string[];
}

function icsEscape(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

function icsDate(ymd: Ymd): string {
  return ymdToIso(ymd).replace(/-/g, "");
}

function icsStamp(at: Date): string {
  return at.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** طي السطر عند 75 بايتًا (RFC 5545) دون كسر حرف متعدد البايتات. */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = "";
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  if (current) parts.push(current);
  return parts.join("\r\n ");
}

export function buildIcsCalendar(entries: IcsEntry[], opts: { name: string; now?: Date }): string {
  const stamp = icsStamp(opts.now ?? new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sabq//Sabq Calendar//AR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(opts.name)}`,
    "X-WR-TIMEZONE:Asia/Riyadh",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    "X-PUBLISHED-TTL:PT6H",
  ];
  for (const e of entries) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${icsDate(e.date)}`,
      `DTEND;VALUE=DATE:${icsDate(addDays(e.date, 1))}`,
      `SUMMARY:${icsEscape(e.title)}`,
      "TRANSP:TRANSPARENT",
    );
    if (e.description) lines.push(`DESCRIPTION:${icsEscape(e.description)}`);
    if (e.url) lines.push(`URL:${e.url}`);
    if (e.categories?.length) lines.push(`CATEGORIES:${e.categories.map(icsEscape).join(",")}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}
