// «التقرير الشهري» لمدير المحتوى: شكل الأرقام المحفوظة، وحالة كل يوم، ووسيط الفريق،
// والقراءة المبنية على القواعد. منطق خالص بلا قاعدة بيانات (الاستعلامات في
// server/services/contentDuty/dutyMonthlyReportService.ts). التعريفات معتمدة من علي في 2026-12-01.

export type MonthlyDayStatus =
  | "on_time"
  | "late"
  | "no_activity"
  | "leave"
  | "covered_by_other"
  | "cover"
  | "off"
  | "untracked"
  | "future";

export interface MonthlyDay {
  date: string;
  status: MonthlyDayStatus;
  /** وقت أول نشاط بتوقيت الرياض HH:MM */
  startedAt: string | null;
  lateMin: number | null;
}

export interface MonthlyComparable {
  publishedPerShift: number | null;
  sharePct: number | null;
  editedPerShift: number | null;
  decisionsPerShift: number | null;
  responseMedianMin: number | null;
  onTimePct: number | null;
  presentPct: number | null;
  actionPct: number | null;
  leftAtHandoff: number | null;
}

export interface MonthlyReportMetrics {
  v: 1;
  /** YYYY-MM */
  month: string;
  from: string;
  to: string;
  generatedAt: number;
  /** بدأ تسجيل الحضور داخل الشهر: ما قبله بلا أرقام حضور */
  trackingFrom: string | null;
  person: { name: string; jobTitle: string | null; avatarUrl: string | null; initial: string };
  shiftLabel: string | null;
  shifts: {
    scheduled: number;
    worked: number;
    covers: number;
    leaves: number;
    coveredByOthers: number;
    untracked: number;
    hours: number;
  };
  attendance: {
    onTime: number;
    late: number;
    lateAvgMin: number | null;
    noActivity: number;
    presentPct: number | null;
    actionPct: number | null;
    gapMedianMin: number | null;
    earlyLeaves: number;
    earlyLeaveAvgMin: number | null;
    offShiftActionMin: number;
  };
  days: MonthlyDay[];
  perShift: Array<{ date: string; presentPct: number | null; actionPct: number | null }>;
  output: {
    published: number;
    scheduled: number;
    siteDuringShifts: number;
    editedArticles: number;
    saves: number;
    hourly: Array<{ label: string; value: number }>;
    categories: Array<{ name: string; count: number }>;
  };
  desk: {
    decisions: number;
    responseMedianMin: number | null;
    leftAtHandoff: number;
    editRequests: number;
    editRequestsWithinHour: number;
    opinionReviews: number;
  };
  tools: {
    smartEditRuns: number;
    smartEditRetainedPct: number | null;
    unpublished: number;
    views: number;
    topArticle: { title: string; views: number } | null;
    chatReadMedianMin: number | null;
    acksAsked: number;
    acksDone: number;
  };
  /** نسب هذا الزميل القابلة للمقارنة */
  rates: MonthlyComparable;
  /** وسيط زملاء الفترة نفسها (أو الفريق كله إن قلّوا عن اثنين) */
  team: MonthlyComparable & { scope: "period" | "all"; size: number };
  /** الشهر السابق من تقريره المحفوظ */
  previous: (MonthlyComparable & { published: number; month: string }) | null;
  notes: MonthlyNotes;
}

export interface MonthlyNotes {
  summary: string;
  strengths: string[];
  watch: string[];
  suggestion: string | null;
}

export const MONTHLY_EARLY_LEAVE_MIN = 15;
/** أقل عدد ورديات عمل لتُكتب قراءة أو يدخل الزميل في وسيط الفريق. */
export const MONTHLY_MIN_SHIFTS = 3;

const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export const AR_WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export function isMonthKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function monthRange(month: string): { from: string; to: string; next: string; days: number } {
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { from: `${month}-01`, to: `${month}-${String(days).padStart(2, "0")}`, next, days };
}

export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${AR_MONTHS[m - 1]} ${y}`;
}

export function dateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return `${d} ${AR_MONTHS[m - 1]} ${y}`;
}

export function medianOf(values: ReadonlyArray<number | null | undefined>): number | null {
  const v = values.filter((x): x is number => typeof x === "number" && Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

export const round1 = (n: number | null): number | null => (n === null ? null : Math.round(n * 10) / 10);
export const pct = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 100) : null);

/** حالة اليوم من وردياته واستثناءاته. التأخر = أول نشاط بعد البداية بأكثر من الحد. */
export function dayStatus(input: {
  hasShift: boolean;
  worked: boolean;
  cover: boolean;
  leave: boolean;
  coveredByOther: boolean;
  future: boolean;
  tracked: boolean;
  firstActivity: boolean;
  lateStartMin: number;
  lateLimitMin: number;
}): MonthlyDayStatus {
  if (input.worked) {
    if (input.future) return "future";
    if (!input.tracked) return "untracked";
    if (!input.firstActivity) return "no_activity";
    if (input.cover) return "cover";
    return input.lateStartMin > input.lateLimitMin ? "late" : "on_time";
  }
  if (input.leave) return "leave";
  if (input.coveredByOther) return "covered_by_other";
  return "off";
}

/** وسيط زملاء الفترة: من تبدأ ورديته الغالبة خلال 3 ساعات من ورديته. */
export function teamMedians(
  self: { userId: string; startMinute: number | null },
  all: ReadonlyArray<{ userId: string; startMinute: number | null; worked: number; rates: MonthlyComparable }>,
): MonthlyComparable & { scope: "period" | "all"; size: number } {
  const eligible = all.filter((p) => p.worked >= MONTHLY_MIN_SHIFTS);
  const near = (a: number, b: number) => {
    const d = Math.abs(a - b) % 1440;
    return Math.min(d, 1440 - d) <= 180;
  };
  const peers = self.startMinute === null ? [] : eligible.filter((p) => p.startMinute !== null && near(p.startMinute, self.startMinute as number));
  const others = peers.filter((p) => p.userId !== self.userId);
  const scope: "period" | "all" = others.length >= 2 ? "period" : "all";
  const group = scope === "period" ? peers : eligible;
  const m = (key: keyof MonthlyComparable) => round1(medianOf(group.map((p) => p.rates[key])));
  return {
    scope,
    size: group.length,
    publishedPerShift: m("publishedPerShift"),
    sharePct: m("sharePct"),
    editedPerShift: m("editedPerShift"),
    decisionsPerShift: m("decisionsPerShift"),
    responseMedianMin: m("responseMedianMin"),
    onTimePct: m("onTimePct"),
    presentPct: m("presentPct"),
    actionPct: m("actionPct"),
    leftAtHandoff: m("leftAtHandoff"),
  };
}

type NotesInput = Pick<MonthlyReportMetrics, "shifts" | "attendance" | "days" | "rates" | "team" | "desk" | "output">;

/**
 * قراءة مبنية على قواعد ثابتة، بلا تكلفة. لا تستخدم المجدول ولا القراءات ولا إلغاء النشر
 * لأنها لا تُنسب للزميل بدقة. الفقرة الآلية (اختيارية) تُبنى من هذه الأرقام نفسها.
 */
export function buildRuleNotes(m: NotesInput): MonthlyNotes {
  const strengths: string[] = [];
  const watch: string[] = [];
  let suggestion: string | null = null;
  // الحد على الورديات التي لها سجل حضور، لا على ما سبق بدء التتبع.
  const worked = m.shifts.worked - m.shifts.untracked;
  if (worked < MONTHLY_MIN_SHIFTS) {
    return {
      summary: `عمل ${worked} وردية فقط بسجل حضور هذا الشهر، وهذا لا يكفي لقراءة منصفة.`,
      strengths: [],
      watch: [],
      suggestion: null,
    };
  }
  const { rates, team, attendance } = m;
  const tracked = attendance.onTime + attendance.late + attendance.noActivity;

  if (rates.responseMedianMin !== null && team.responseMedianMin !== null && team.responseMedianMin - rates.responseMedianMin >= Math.max(3, team.responseMedianMin * 0.15)) {
    strengths.push(`يستجيب لمواد الزملاء أسرع من وسيط الفريق: ${rates.responseMedianMin} دقيقة مقابل ${team.responseMedianMin}.`);
  }
  if (rates.sharePct !== null && team.sharePct !== null && rates.sharePct - team.sharePct >= 5) {
    strengths.push(`حصته من منشور الموقع أثناء ورديته ${rates.sharePct}%، أعلى من وسيط زملاء الفترة (${team.sharePct}%).`);
  }
  if (rates.onTimePct !== null && rates.onTimePct >= 95 && tracked >= MONTHLY_MIN_SHIFTS) {
    strengths.push(`بدأ في موعده ${attendance.onTime} وردية من ${tracked}.`);
  }
  if (rates.presentPct !== null && team.presentPct !== null && rates.presentPct - team.presentPct >= 3) {
    strengths.push(`حضوره داخل الوردية ${rates.presentPct}% أعلى من وسيط الفريق (${team.presentPct}%).`);
  }
  if (m.desk.leftAtHandoff === 0 && worked >= 5) strengths.push("لم يترك أي مادة متجاوزة للحد عند تسليم وردياته.");
  if (m.shifts.covers > 0) strengths.push(`غطّى زملاءه في ${m.shifts.covers} وردية.`);

  if (attendance.late >= 3) {
    const byDay = new Map<number, number>();
    for (const d of m.days) if (d.status === "late") {
      const wd = new Date(`${d.date}T00:00:00Z`).getUTCDay();
      byDay.set(wd, (byDay.get(wd) ?? 0) + 1);
    }
    const top = Array.from(byDay.entries()).sort((a, b) => b[1] - a[1])[0];
    const where = top && top[1] >= 2 ? `، تركّز ${top[1]} منها في أيام ${AR_WEEKDAYS[top[0]]}` : "";
    watch.push(`تأخر عن بداية الوردية ${attendance.late} مرات بمتوسط ${attendance.lateAvgMin ?? 0} دقيقة${where}.`);
    suggestion ??= "مراجعة سبب التأخر في الأيام المتكررة، وتسجيل العذر في الجدول إن وُجد حتى لا يُحسب عليه.";
  }
  if (attendance.noActivity > 0) {
    watch.push(`${attendance.noActivity} وردية بلا أي نشاط مسجّل: تحقق هل كانت إجازة لم تُسجّل في الجدول.`);
    suggestion ??= "تسجيل الإجازات والتغطيات في تبويب الجدول قبل إصدار التقرير.";
  }
  if (m.desk.leftAtHandoff >= 3 && (team.leftAtHandoff === null || m.desk.leftAtHandoff > team.leftAtHandoff)) {
    watch.push(`ترك ${m.desk.leftAtHandoff} مواد متجاوزة للحد عند نهاية وردياته.`);
    suggestion ??= "تسليم مكتوب قبل نهاية الوردية بربع ساعة يقلل المواد المتجاوزة عند التسليم.";
  }
  if (rates.actionPct !== null && team.actionPct !== null && team.actionPct - rates.actionPct >= 10) {
    watch.push(`وقت العمل الفعلي ${rates.actionPct}% أقل من وسيط الفريق (${team.actionPct}%). المتابعة والاتصالات لا تظهر هنا.`);
  }
  if (attendance.earlyLeaves >= 2) {
    watch.push(`انتهى نشاطه قبل نهاية الوردية بأكثر من ${MONTHLY_EARLY_LEAVE_MIN} دقيقة ${attendance.earlyLeaves} مرات.`);
    suggestion ??= "الاتفاق على تسليم واضح لمن يليه قبل المغادرة.";
  }

  const parts: string[] = [];
  if (tracked > 0) parts.push(`بدأ في موعده ${attendance.onTime} وردية من ${tracked}`);
  if (rates.sharePct !== null) parts.push(`وحمل ${rates.sharePct}% من منشور الموقع في ساعات عمله`);
  if (m.desk.decisions > 0 && rates.responseMedianMin !== null) parts.push(`وحسم ${m.desk.decisions} مادة للزملاء بوسيط استجابة ${rates.responseMedianMin} دقيقة`);
  let summary = parts.length ? `${parts.join("، ")}.` : `عمل ${worked} وردية هذا الشهر.`;
  if (watch.length) summary += ` ما يستحق المتابعة: ${watch.length === 1 ? "نقطة واحدة" : `${watch.length} نقاط`} في الصفحة الثالثة.`;
  return { summary, strengths: strengths.slice(0, 3), watch: watch.slice(0, 3), suggestion };
}

/** ما يُرسل للنموذج: أرقام فقط، بلا اسم ولا صورة ولا بريد. */
export function aiPromptPayload(m: MonthlyReportMetrics): Record<string, unknown> {
  return {
    month: m.month,
    shifts: m.shifts,
    attendance: m.attendance,
    rates: m.rates,
    team: m.team,
    previous: m.previous,
    desk: m.desk,
    output: { published: m.output.published, editedArticles: m.output.editedArticles, hourly: m.output.hourly },
    ruleNotes: m.notes,
  };
}

export const MONTHLY_AI_SYSTEM = `أنت محلل أداء في غرفة أخبار «سبق». تكتب فقرة قصيرة منصفة عن شهر مدير محتوى من أرقام فقط.
القواعد:
- فقرة واحدة بالعربية الفصحى، من 40 إلى 70 كلمة، بلا عناوين ولا نقاط ولا رموز.
- ابدأ بأوضح نقطة قوة مدعومة برقم، ثم أهم نقطة تستحق المتابعة إن وجدت.
- قارن بوسيط الفريق أو بالشهر السابق فقط، ولا ترتّب الزملاء.
- لا تذكر المنشور المجدول ولا القراءات، ولا تفترض أسبابًا لم تظهر في الأرقام.
- إذا كانت الورديات أقل من 3 فقل إن البيانات لا تكفي لحكم منصف.
- الأرقام لاتينية. لا تخاطب الموظف ولا تذكر اسمه.`;
