// «غرفة الوكلاء» في مكتب سبق على الويب (sabq.org/desk، 2026-11-30).
// كل وكيل آلي في سبق (بوت التغريدات، الجدولة، الإشعارات، …) يظهر محطةً حية
// حالتها مشتقة من آثار عمله في الجداول نفسها، بلا سجل تشغيل مستقل.
// هذا الملف منطق خالص (الأنواع والحالة والنص) يختبره tests/unit/deskAgents.test.ts.

import type { AgentMascot } from "./agentStudio";
import type { StaffCapabilities } from "./staffApp";

export const DESK_AGENT_IDS = [
  "tweets",
  "schedule",
  "push",
  "publisher",
  "opinionPrep",
  "translator",
  "email",
  "duty",
] as const;
export type DeskAgentId = (typeof DESK_AGENT_IDS)[number];

/** يعمل الآن (أثر خلال دقائق) · ينتظر موعدًا · هادئ · تعذّرت القراءة. */
export type DeskAgentState = "working" | "waiting" | "idle" | "unknown";

export interface DeskAgentMeta {
  name: string;
  mascot: AgentMascot;
  /** وصف ثابت قصير لما يفعله الوكيل. */
  role: string;
}

/** الشخصيات نفسها في «استوديو البوتات» (AgentStudio/Mascot.tsx). */
export const DESK_AGENT_META: Record<DeskAgentId, DeskAgentMeta> = {
  tweets: { name: "بوت التغريدات", mascot: "cloud", role: "يقترح تغريدة لكل خبر مهم وينتظر قرارك." },
  schedule: { name: "مراقب الجدولة", mascot: "sun", role: "ينشر الأخبار والتغريدات المجدولة في موعدها." },
  push: { name: "مرسل الإشعارات", mascot: "flame", role: "يرسل الإشعارات العاجلة إلى أجهزة القراء." },
  publisher: { name: "بوت النشر", mascot: "drop", role: "ينشر مسودات «نشر سبق» المعتمدة." },
  opinionPrep: { name: "مجهّز الرأي", mascot: "star", role: "يدقق مقال الرأي ويلخصه ويجهز صورته ثم يجدوله." },
  translator: { name: "المترجم", mascot: "sprout", role: "يترجم الأخبار المختارة إلى الإنجليزية والأردية." },
  email: { name: "وكيل البريد", mascot: "blob", role: "يقرأ بريد الجهات ويحوّل المهم إلى مسودات." },
  duty: { name: "عين المناوبة", mascot: "ghost", role: "يتابع فجوات النشر والمناوبة وينبه المسؤول." },
};

/** ما يرجعه الخادم لكل وكيل. الأوقات ISO، والأرقام عن يوم الرياض الحالي. */
export interface DeskAgentRaw {
  id: DeskAgentId;
  /** عدد ما أنجزه اليوم (null = تعذّرت القراءة). */
  today: number | null;
  /** آخر أثر عمل (ISO) أو null. */
  lastAt: string | null;
  /** موعد قادم ينتظره (الجدولة، الدورة القادمة) أو null. */
  nextAt?: string | null;
  /** رقم ثانوي يخص الوكيل (بانتظارك، مسودات، أخطاء…). */
  extra?: number | null;
  /** عدد الأخطاء اليوم إن عُرف. */
  errors?: number | null;
}

export interface DeskAgent extends DeskAgentRaw, DeskAgentMeta {
  state: DeskAgentState;
  /** سطر «ماذا يفعل الآن» بالعربية. */
  now: string;
}

export interface DeskAgentsResponse {
  generatedAt: string;
  agents: DeskAgent[];
}

/** أثر خلال هذه المدة = «يعمل الآن». */
export const DESK_AGENT_WORKING_MS = 10 * 60 * 1000;
/** موعد قادم خلال هذه المدة = «ينتظر موعدًا». */
export const DESK_AGENT_WAITING_MS = 6 * 60 * 60 * 1000;

export function resolveDeskAgentState(raw: DeskAgentRaw, now: Date = new Date()): DeskAgentState {
  if (raw.today === null) return "unknown";
  const t = now.getTime();
  const last = raw.lastAt ? Date.parse(raw.lastAt) : NaN;
  if (Number.isFinite(last) && t - last >= 0 && t - last <= DESK_AGENT_WORKING_MS) return "working";
  const next = raw.nextAt ? Date.parse(raw.nextAt) : NaN;
  if (Number.isFinite(next) && next >= t && next - t <= DESK_AGENT_WAITING_MS) return "waiting";
  return "idle";
}

/** HH:mm بتوقيت الرياض وأرقام لاتينية. */
export function riyadhClock(iso: string | null | undefined): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const d = new Date(ms + 3 * 60 * 60 * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

function minutesAgo(iso: string | null | undefined, now: Date): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.round((now.getTime() - ms) / 60000));
}

function ago(iso: string | null | undefined, now: Date): string {
  const m = minutesAgo(iso, now);
  if (m === null) return "";
  if (m < 1) return "الآن";
  if (m < 60) return `قبل ${m} د`;
  return `آخر عمل ${riyadhClock(iso)}`;
}

/** سطر الحالة المختصر لكل وكيل، من الأرقام وحدها (بلا عناوين مواد). */
export function describeDeskAgent(raw: DeskAgentRaw, state: DeskAgentState, now: Date = new Date()): string {
  if (state === "unknown") return "تعذّرت قراءة حالته الآن";
  const n = raw.today ?? 0;
  const extra = raw.extra ?? 0;
  switch (raw.id) {
    case "tweets":
      if (state === "working") return `يصوغ مقترحات الآن · ${extra} بانتظارك`;
      return extra > 0 ? `${extra} مقترح بانتظارك` : n > 0 ? `${n} مقترح اليوم` : "لا مقترحات اليوم";
    case "schedule":
      if (raw.nextAt) return `التالي عند ${riyadhClock(raw.nextAt)} · ${extra} مجدولة`;
      return extra > 0 ? `${extra} مجدولة` : "لا شيء مجدول";
    case "push":
      if (state === "working") return `يرسل الآن · ${n} دفعة اليوم`;
      return n > 0 ? `${n} دفعة اليوم · ${ago(raw.lastAt, now)}` : "لم يرسل اليوم";
    case "publisher":
      if (state === "working") return `نشر ${ago(raw.lastAt, now)} · ${n} اليوم`;
      return n > 0 ? `${arabicCount(n, "خبر", "خبران", "أخبار")} اليوم` : "لم ينشر اليوم";
    case "opinionPrep":
      if (state === "working") return "يجهّز مقالًا الآن";
      return n > 0 ? `جهّز ${arabicCount(n, "مقالًا", "مقالين", "مقالات")} اليوم` : "لا تجهيز اليوم";
    case "translator":
      if (state === "working") return `يترجم الآن · ${n} اليوم`;
      return n > 0 ? `${arabicCount(n, "ترجمة", "ترجمتان", "ترجمات")} اليوم (EN ${n - extra} · UR ${extra})` : "لم يترجم اليوم";
    case "email":
      if (state === "working") return `يقرأ البريد · ${extra} مسودة اليوم`;
      return n > 0 ? `قرأ ${n} رسالة · ${extra} مسودة` : "لا بريد اليوم";
    case "duty":
      return n > 0 ? `${arabicCount(n, "تنبيه", "تنبيهان", "تنبيهات")} اليوم · ${ago(raw.lastAt, now)}` : "هادئ، لا فجوات اليوم";
    default:
      return "";
  }
}

export function buildDeskAgent(raw: DeskAgentRaw, now: Date = new Date()): DeskAgent {
  const state = resolveDeskAgentState(raw, now);
  return { ...raw, ...DESK_AGENT_META[raw.id], state, now: describeDeskAgent(raw, state, now) };
}

/** الغرفة لمن يفتح المكتب على أي قسم عمل. */
export function canSeeDeskAgents(c: StaffCapabilities): boolean {
  return c.canSocial.view || c.canNews || c.canOpinion.view || c.canSystemHealth || c.canTickets;
}

// ── تفاصيل الوكيل (2026-12-01) ─────────────────────────────────────────────
// GET {/api/desk,/api/v1/staff}/agents/:id/today — ما فعله الوكيل اليوم صفًّا صفًّا
// (الخبر ومن نشره، الترجمات، التغريدات…). أسماء الموظفين فقط، بلا بريد.

/** لون الوسم: تم · ينتظر · فشل/رُفض · محايد. */
export type DeskAgentTagTone = "ok" | "wait" | "bad" | "neutral";

export interface DeskAgentDetailItem {
  id: string;
  /** السطر الأول: عنوان الخبر أو نص التغريدة أو الإشعار. */
  title: string;
  /** سطر ثانٍ اختياري: التصنيف، أو «عن: العنوان العربي»، أو المرسل. */
  subtitle: string | null;
  /** اسم الموظف المرتبط (من نشر، من اعتمد، من طلب)، أو null. */
  person: string | null;
  /** وقت الصف (ISO). */
  at: string | null;
  tag: { label: string; tone: DeskAgentTagTone } | null;
  /** مفتاح المجموعة التي ينتمي إليها الصف (لمرشح الشرائح). */
  group: string | null;
  /** رابط الصفحة المنشورة على سبق، أو null. */
  url: string | null;
  /**
   * تصميم 2026-12-01 (V2): السطر الرمادي تحت العنوان جاهزًا، مثل «العالم · حساب البوت العام»
   * أو «رأي · بقلم …». يضم حالة الصف إن احتاجت انتباهًا («· تعذّر الإرسال»).
   */
  meta: string | null;
  /** لون السطر الرمادي: bad أحمر، wait كهرماني، وإلا رمادي. */
  metaTone: "bad" | "wait" | null;
  /** لون نقطة الخط الزمني. */
  dot: DeskAgentDot;
  /** عنوان القسم الذي يبدأ به الصف: «مساءً»، «صباحًا»، «اليوم»، «غدًا»… أو null. */
  section: string | null;
}

/** blue عادي، green بداية عمل، purple رأي، red فشل. */
export type DeskAgentDot = "blue" | "green" | "purple" | "red";

/** خانة في شريط الأرقام أعلى النافذة (ثلاث خانات). */
export interface DeskAgentStat {
  value: string;
  label: string;
  tone: "bad" | null;
}

export interface DeskAgentDetailGroup {
  key: string;
  label: string;
  count: number;
}

export interface DeskAgentDetailResponse {
  id: DeskAgentId;
  name: string;
  mascot: AgentMascot;
  role: string;
  generatedAt: string;
  /** سطر الملخص أعلى النافذة، مثل «4 أخبار نُشرت اليوم · من 3 محررين». */
  summary: string;
  /** chips = شرائح «الكل» ثم المجموعات (من نشر)، tiles = مربعان يبدّلان القائمة (EN/UR). */
  groupStyle: "chips" | "tiles" | null;
  groups: DeskAgentDetailGroup[];
  /** شريط الأرقام الثلاثة أعلى النافذة (تصميم V2). */
  stats: DeskAgentStat[];
  items: DeskAgentDetailItem[];
  /** أكثر من الحد المعروض (DESK_AGENT_DETAIL_LIMIT). */
  truncated: boolean;
}

export const DESK_AGENT_DETAIL_LIMIT = 100;

export function isDeskAgentId(value: unknown): value is DeskAgentId {
  return typeof value === "string" && (DESK_AGENT_IDS as readonly string[]).includes(value);
}

/**
 * من يرى تفاصيل كل وكيل: القسم الذي يخصه. عين المناوبة تُفحص في الخادم أيضًا
 * (المسؤول يرى الكل، مدير المحتوى تنبيهاته فقط).
 */
export function canSeeDeskAgentDetail(id: DeskAgentId, c: StaffCapabilities): boolean {
  const news = c.canNews || c.canPublisherNews;
  switch (id) {
    case "tweets":
      return c.canSocial.view;
    case "schedule":
      return news || c.canSocial.view || c.canOpinion.view;
    case "publisher":
    case "translator":
    case "email":
      return news;
    case "push":
      return news || c.canSystemHealth;
    case "opinionPrep":
      return c.canOpinion.view;
    case "duty":
      return canSeeDeskAgents(c);
    default:
      return false;
  }
}

/** اسم العرض: الاسم الأول والأخير، وإلا null (لا بريد أبدًا). */
export function deskPersonName(first: unknown, last: unknown): string | null {
  const name = [first, last]
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter(Boolean)
    .join(" ");
  return name || null;
}

/** يجمع الصفوف حسب group مع الحفاظ على ترتيب أول ظهور، والأكثر أولًا. */
export function groupDeskAgentItems(
  items: readonly DeskAgentDetailItem[],
  label: (key: string) => string = (k) => k,
): DeskAgentDetailGroup[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item.group) continue;
    counts.set(item.group, (counts.get(item.group) ?? 0) + 1);
  }
  return Array.from(counts, ([key, count]) => ({ key, label: label(key), count })).sort((a, b) => b.count - a.count);
}

/** صيغة عربية بسيطة للعدد: 1 خبر، 2 خبران، 3-10 أخبار، 11+ خبر. */
export function arabicCount(n: number, one: string, two: string, few: string): string {
  if (n === 1) return `1 ${one}`;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${one}`;
}

/** سطر الملخص لكل وكيل من الصفوف نفسها. */
export function summarizeDeskAgentDetail(id: DeskAgentId, items: readonly DeskAgentDetailItem[], groups: readonly DeskAgentDetailGroup[]): string {
  const n = items.length;
  const people = new Set(items.map((i) => i.person).filter(Boolean)).size;
  switch (id) {
    case "publisher":
      if (n === 0) return "لم يُنشر شيء عبر «نشر سبق» اليوم";
      return `${arabicCount(n, "خبر", "خبران", "أخبار")} نُشرت اليوم${people > 0 ? ` · من ${arabicCount(people, "محرر", "محررَين", "محررين")}` : ""}`;
    case "translator": {
      if (n === 0) return "لا ترجمات اليوم";
      const parts = groups.map((g) => `${g.label} ${g.count}`);
      return `${arabicCount(n, "ترجمة", "ترجمتان", "ترجمات")} اليوم · ${parts.join(" · ")}`;
    }
    case "tweets": {
      if (n === 0) return "لا مقترحات تغريد اليوم";
      const waiting = items.filter((i) => i.tag?.tone === "wait").length;
      return `${arabicCount(n, "مقترح", "مقترحان", "مقترحات")} اليوم${waiting > 0 ? ` · ${waiting} بانتظارك` : ""}`;
    }
    case "schedule":
      return n === 0 ? "لا شيء مجدول" : `${arabicCount(n, "مادة مجدولة", "مادتان مجدولتان", "مواد مجدولة")} قادمة`;
    case "push": {
      if (n === 0) return "لم يُرسل إشعار اليوم";
      const failed = items.filter((i) => i.tag?.tone === "bad").length;
      return `${arabicCount(n, "إشعار", "إشعاران", "إشعارات")} اليوم${failed > 0 ? ` · ${failed} فشل` : ""}`;
    }
    case "email": {
      if (n === 0) return "لا بريد اليوم";
      const drafts = items.filter((i) => i.tag?.tone === "ok").length;
      return `${arabicCount(n, "رسالة", "رسالتان", "رسائل")} اليوم · ${drafts} صارت مسودة`;
    }
    case "opinionPrep":
      return n === 0 ? "لا تجهيز اليوم" : `${arabicCount(n, "مقال جُهّز", "مقالان جُهّزا", "مقالات جُهّزت")} اليوم`;
    case "duty":
      return n === 0 ? "لا تنبيهات اليوم" : `${arabicCount(n, "تنبيه", "تنبيهان", "تنبيهات")} اليوم`;
    default:
      return "";
  }
}

/** يوم الموعد بتوقيت الرياض مقارنة باليوم: null لليوم، و«غدًا»، وإلا «يوم/شهر». */
export function riyadhDayLabel(at: Date, now: Date): string | null {
  const day = (d: Date) => Math.floor((d.getTime() + 3 * 3600_000) / 86_400_000);
  const diff = day(at) - day(now);
  if (diff === 0) return null;
  if (diff === 1) return "غدًا";
  if (diff === -1) return "أمس";
  const r = new Date(at.getTime() + 3 * 3600_000);
  return `${r.getUTCDate()}/${r.getUTCMonth() + 1}`;
}

// ── تصميم V2 (2026-12-01): السطر الرمادي، والأقسام، وشريط الأرقام ──

/** يجمع أجزاء السطر الرمادي بـ« · » ويتجاهل الفارغ. */
export function deskMetaLine(parts: readonly (string | null | undefined)[]): string | null {
  const line = parts.map((p) => (p ?? "").trim()).filter(Boolean).join(" · ");
  return line || null;
}

/** «صباحًا» قبل الظهر بتوقيت الرياض، وإلا «مساءً». */
export function riyadhPeriodLabel(iso: string | null): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + 3 * 3600_000).getUTCHours() < 12 ? "صباحًا" : "مساءً";
}

/** اسم المعدود بعد الرقم: المفرد لـ1 و11 فأكثر، والجمع لما بينهما وللصفر. */
function noun(n: number, one: string, few: string): string {
  return n === 1 || n > 10 ? one : few;
}

/** الخانات الثلاث أعلى النافذة، من الصفوف نفسها. */
export function deskAgentStats(
  id: DeskAgentId,
  items: readonly DeskAgentDetailItem[],
  groups: readonly DeskAgentDetailGroup[],
): DeskAgentStat[] {
  const n = items.length;
  const count = (f: (i: DeskAgentDetailItem) => boolean) => items.filter(f).length;
  const stat = (value: number | string, label: string, bad = false): DeskAgentStat => ({
    value: String(value),
    label,
    tone: bad ? "bad" : null,
  });
  const clock = (iso: string | null | undefined) => riyadhClock(iso) || "—";
  const failed = count((i) => i.tag?.tone === "bad");
  switch (id) {
    case "publisher": {
      const people = new Set(items.map((i) => i.person).filter(Boolean)).size;
      return [stat(n, `${noun(n, "خبر", "أخبار")} اليوم`), stat(people, noun(people, "محرر", "محررين")), stat(clock(items[0]?.at), "آخر نشر")];
    }
    case "translator": {
      const g = (k: string) => groups.find((x) => x.key === k)?.count ?? 0;
      return [stat(n, noun(n, "ترجمة", "ترجمات")), stat(g("en"), "English"), stat(g("ur"), "اردو")];
    }
    case "tweets":
      return [stat(n, noun(n, "مقترح", "مقترحات")), stat(count((i) => i.tag?.tone === "wait"), "بانتظارك"), stat(count((i) => i.tag?.tone === "ok"), "نُشرت")];
    case "schedule":
      return [stat(n, "مجدولة"), stat(clock(items[0]?.at), "التالية"), stat(count((i) => i.section === "غدًا"), "غدًا")];
    case "push":
      return [stat(n, noun(n, "إشعار", "إشعارات")), stat(count((i) => i.tag?.tone === "ok"), "أُرسلت"), stat(failed, "فشلت", failed > 0)];
    case "email":
      return [stat(n, noun(n, "رسالة", "رسائل")), stat(count((i) => i.tag?.tone === "ok"), "صارت مسودة"), stat(clock(items[0]?.at), "آخر رسالة")];
    case "opinionPrep":
      return [stat(n, noun(n, "مقال", "مقالات")), stat(count((i) => i.tag?.tone === "ok"), "جُدولت"), stat(failed, "تعذّر", failed > 0)];
    case "duty":
      return [stat(n, noun(n, "تنبيه", "تنبيهات")), stat(count((i) => i.dot === "green"), "بداية عمل"), stat(failed, "تعذّر إرساله", failed > 0)];
    default:
      return [];
  }
}
