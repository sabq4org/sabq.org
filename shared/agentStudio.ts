/**
 * استوديو بوتات سبق (agent-studio) — العقد المشترك بين الخادم والواجهة.
 * المرحلة الأولى: بوتات بشخصيات، محادثة تشغّل مهام القراءة، جدولة بسيطة.
 * لا نشر ولا كتابة على أي نظام آخر في هذه المرحلة — كل القدرات قراءة.
 */

export const AGENT_STUDIO_PERMISSIONS = {
  view: "agent_studio.view",
  chat: "agent_studio.chat",
  manage: "agent_studio.manage",
} as const;
export type AgentStudioPermission = (typeof AGENT_STUDIO_PERMISSIONS)[keyof typeof AGENT_STUDIO_PERMISSIONS];

export const AGENT_STUDIO_PERMISSION_SEED: { code: AgentStudioPermission; label: string; labelAr: string; module: string }[] = [
  { code: "agent_studio.view", label: "View agent studio", labelAr: "مشاهدة استوديو البوتات", module: "agent_studio" },
  { code: "agent_studio.chat", label: "Chat with bots and run tasks", labelAr: "محادثة البوتات وتشغيل مهامها", module: "agent_studio" },
  { code: "agent_studio.manage", label: "Create, edit and delete bots", labelAr: "إنشاء البوتات وتعديلها وحذفها", module: "agent_studio" },
];

/** إعداد في system_settings: إيقاف عام لكل التشغيلات المجدولة. */
export const AGENT_STUDIO_PAUSED_SETTING = "agent_studio_paused";

export const AGENT_MASCOTS = [
  "star", "blob", "coral", "sprout", "cloud", "flame", "drop", "sun", "ghost", "mushroom", "dallah", "palm",
] as const;
export type AgentMascot = (typeof AGENT_MASCOTS)[number];

export const AGENT_MASCOT_LABELS: Record<AgentMascot, string> = {
  star: "نجمة", blob: "كائن بنفسجي", coral: "قطرة مرجانية", sprout: "برعم", cloud: "غيمة", flame: "لهب",
  drop: "قطرة ماء", sun: "شمس", ghost: "شبح", mushroom: "فطر", dallah: "دلة قهوة", palm: "نخلة",
};

/** النماذج المسموحة للبوت. الافتراضي رخيص؛ التشغيل عبر aiGateway بتحديد النموذج صراحة. */
export const AGENT_MODELS = [
  { provider: "anthropic", modelId: "claude-haiku-5-5", label: "Claude Haiku 5.5", hint: "سريع واقتصادي" },
  { provider: "anthropic", modelId: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", hint: "أقوى، تكلفة أعلى" },
] as const;
export const DEFAULT_AGENT_MODEL_ID = "claude-haiku-5-5";
export type AgentModelId = (typeof AGENT_MODELS)[number]["modelId"];

export const AGENT_SCHEDULES = ["manual", "m30", "h1", "h3", "daily"] as const;
export type AgentSchedule = (typeof AGENT_SCHEDULES)[number];
export const AGENT_SCHEDULE_LABELS: Record<AgentSchedule, string> = {
  manual: "يدويًا",
  m30: "كل 30 دقيقة",
  h1: "كل ساعة",
  h3: "كل 3 ساعات",
  daily: "يوميًا 9:00 ص",
};
/** تشغيلات متوقعة شهريًا لكل جدول — لتقدير التكلفة في الواجهة. */
export const AGENT_SCHEDULE_RUNS_PER_MONTH: Record<AgentSchedule, number> = {
  manual: 20, m30: 1440, h1: 720, h3: 240, daily: 30,
};

export type AgentCapabilityDomain = "editorial" | "comments" | "readers" | "ops" | "ai_ops";
export const AGENT_DOMAIN_LABELS: Record<AgentCapabilityDomain, string> = {
  editorial: "التحرير والنشر",
  comments: "التعليقات",
  readers: "القراء",
  ops: "الأداء",
  ai_ops: "الذكاء الاصطناعي",
};

export interface AgentCapabilityInfo {
  key: string;
  domain: AgentCapabilityDomain;
  labelAr: string;
  descriptionAr: string;
  /** وصف قصير يقرأه موجّه الطلبات ليختار المهمة المناسبة. */
  routerHint: string;
  kind: "read";
  /** true = لا تستدعي نموذج ذكاء أبدًا (تكلفتها صفر). */
  free: boolean;
  defaultSchedule: AgentSchedule;
  /** تكلفة تقديرية بالسنت لكل تشغيل (لتقدير الواجهة فقط). */
  estCentsPerRun: number;
}

export const AGENT_CAPABILITIES: AgentCapabilityInfo[] = [
  {
    key: "ai_ops.models_health",
    domain: "ai_ops",
    labelAr: "صحة النماذج",
    descriptionAr: "الصحي والمتعثر من نماذج الذكاء، والميزانيات.",
    routerHint: "حالة نماذج الذكاء الاصطناعي: أيها يعمل وأيها متعثر، والميزانيات",
    kind: "read",
    free: true,
    defaultSchedule: "h1",
    estCentsPerRun: 0,
  },
  {
    key: "ai_ops.spend_watch",
    domain: "ai_ops",
    labelAr: "مراقبة الإنفاق",
    descriptionAr: "إنفاق اليوم على الذكاء لكل ميزة مقارنة بالمعتاد، وأي قفزة مفاجئة.",
    routerHint: "تكلفة وإنفاق الذكاء الاصطناعي اليوم وأي ارتفاع غير عادي",
    kind: "read",
    free: true,
    defaultSchedule: "h3",
    estCentsPerRun: 0,
  },
  {
    key: "comments.queue_digest",
    domain: "comments",
    labelAr: "ملخص طابور التعليقات",
    descriptionAr: "التعليقات المعلقة وأقدمها والمعلّمة للمراجعة.",
    routerHint: "التعليقات المعلقة والمشبوهة وأقدم تعليق ينتظر",
    kind: "read",
    free: true,
    defaultSchedule: "h1",
    estCentsPerRun: 0,
  },
];

export function getCapability(key: string): AgentCapabilityInfo | undefined {
  return AGENT_CAPABILITIES.find((c) => c.key === key);
}

export type AgentRunStatus = "running" | "succeeded" | "failed";
export type AgentRunTrigger = "manual" | "schedule" | "chat";

/** حالة البوت كما تُعرض في شريط الحالة. */
export type AgentDisplayState = "idle" | "running" | "waiting" | "error" | "paused";
export const AGENT_STATE_LABELS: Record<AgentDisplayState, string> = {
  idle: "جاهز",
  running: "يعمل الآن",
  waiting: "يحتاج انتباهك",
  error: "متعثر",
  paused: "موقوف",
};

/** بعد هذا العدد من الإخفاقات المتتالية يوقف البوت نفسه. */
export const AGENT_MAX_CONSECUTIVE_FAILURES = 3;
/** تشغيل «يعمل» أقدم من هذا يُعدّ منقطعًا. */
export const AGENT_RUN_STALE_MS = 5 * 60_000;

/** نتيجة مهمة كما تُخزن وتُعرض في بطاقة التشغيل. */
export interface AgentRunCard {
  title: string;
  summaryAr: string;
  lines: string[];
  /** true = في النتيجة ما يستحق انتباه المسؤول (يظهر البوت «يحتاج انتباهك»). */
  attention: boolean;
}

export interface AgentMessageDTO {
  id: string;
  authorType: "user" | "agent" | "system";
  kind: "text" | "run" | "error";
  content: string;
  run: (AgentRunCard & { status: AgentRunStatus; meta: string }) | null;
  createdAt: string;
}

export interface AgentAssignmentDTO {
  capabilityKey: string;
  schedule: AgentSchedule;
  isEnabled: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
}

export interface AgentDTO {
  id: string;
  slug: string;
  name: string;
  avatarKey: AgentMascot;
  roleDescription: string;
  modelId: string;
  status: "active" | "paused";
  state: AgentDisplayState;
  stateDetail: string;
  lastMessage: string | null;
  lastActivityAt: string | null;
  nextRunAt: string | null;
  costTodayUsd: number;
  consecutiveFailures: number;
  assignments: AgentAssignmentDTO[];
}

export interface AgentStudioOverview {
  ready: boolean;
  paused: boolean;
  agents: AgentDTO[];
  counts: Record<Exclude<AgentDisplayState, "idle">, number>;
}

/** يحسب حالة العرض من حقائق البوت — دالة نقية تُختبر. */
export function deriveAgentState(input: {
  status: "active" | "paused";
  consecutiveFailures: number;
  hasRunningRun: boolean;
  lastRunStatus: AgentRunStatus | null;
  lastRunAttention: boolean;
}): AgentDisplayState {
  if (input.hasRunningRun) return "running";
  if (input.consecutiveFailures >= AGENT_MAX_CONSECUTIVE_FAILURES) return "error";
  if (input.status === "paused") return "paused";
  if (input.lastRunStatus === "failed") return "error";
  if (input.lastRunAttention) return "waiting";
  return "idle";
}

const RIYADH_OFFSET_MS = 3 * 3600_000;

/** موعد التشغيل التالي (UTC) بعد `from`. الجدول اليومي 9:00 بتوقيت الرياض. */
export function computeNextRunAt(schedule: AgentSchedule, from: Date): Date | null {
  const t = from.getTime();
  switch (schedule) {
    case "manual":
      return null;
    case "m30":
      return new Date(Math.floor(t / 1_800_000) * 1_800_000 + 1_800_000);
    case "h1":
      return new Date(Math.floor(t / 3_600_000) * 3_600_000 + 3_600_000);
    case "h3": {
      // حدود الساعات الثلاث بتوقيت الرياض (0، 3، 6…)
      const local = t + RIYADH_OFFSET_MS;
      const next = Math.floor(local / 10_800_000) * 10_800_000 + 10_800_000;
      return new Date(next - RIYADH_OFFSET_MS);
    }
    case "daily": {
      const local = new Date(t + RIYADH_OFFSET_MS);
      let target = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 9, 0, 0);
      if (target <= local.getTime()) target += 86_400_000;
      return new Date(target - RIYADH_OFFSET_MS);
    }
  }
}

/** slug لاتيني آمن من اسم عربي أو لاتيني؛ يُكمَّل بلاحقة عشوائية في الخادم عند التكرار. */
export function agentSlugBase(name: string): string {
  const latin = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return latin || "bot";
}

/** قرار موجّه الطلبات كما يُتحقق منه بعد رد النموذج. */
export type AgentRouterDecision =
  | { action: "run"; capability: string; reply: string }
  | { action: "answer"; reply: string };

/**
 * يحلل رد النموذج بأمان: أي رد غير صالح أو يختار مهمة خارج مهام البوت يتحول إلى
 * «answer» نصي — لا يُطلق تشغيل من رد غير صالح أبدًا.
 */
export function parseRouterDecision(raw: string, allowed: readonly string[]): AgentRouterDecision {
  const text = (raw || "").trim();
  const match = text.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const obj = JSON.parse(match[0]) as Record<string, unknown>;
      const reply = typeof obj.reply === "string" ? obj.reply.trim().slice(0, 2000) : "";
      if (obj.action === "run" && typeof obj.capability === "string" && allowed.includes(obj.capability)) {
        return { action: "run", capability: obj.capability, reply: reply || "حاضر، أبدأ الآن." };
      }
      if (reply) return { action: "answer", reply };
    } catch {
      // يسقط إلى الرد النصي أدناه
    }
  }
  const fallback = text.replace(/\{[\s\S]*\}/, "").trim();
  return { action: "answer", reply: fallback.slice(0, 2000) || "لم أفهم الطلب تمامًا. أعد صياغته من فضلك." };
}
