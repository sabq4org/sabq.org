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
      return n > 0 ? `${n} خبر اليوم` : "لم ينشر اليوم";
    case "opinionPrep":
      if (state === "working") return "يجهّز مقالًا الآن";
      return n > 0 ? `جهّز ${n} مقال اليوم` : "لا تجهيز اليوم";
    case "translator":
      if (state === "working") return `يترجم الآن · ${n} اليوم`;
      return n > 0 ? `${n} ترجمة اليوم (EN ${n - extra} · UR ${extra})` : "لم يترجم اليوم";
    case "email":
      if (state === "working") return `يقرأ البريد · ${extra} مسودة اليوم`;
      return n > 0 ? `قرأ ${n} رسالة · ${extra} مسودة` : "لا بريد اليوم";
    case "duty":
      return n > 0 ? `${n} تنبيه اليوم · ${ago(raw.lastAt, now)}` : "هادئ، لا فجوات اليوم";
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
