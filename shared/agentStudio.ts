/**
 * استوديو بوتات سبق (agent-studio) — العقد المشترك بين الخادم والواجهة.
 * المرحلة الأولى: بوتات بشخصيات، محادثة تشغّل مهام القراءة، جدولة بسيطة.
 * المرحلة الثانية: ميزانية شهرية وحد يومي لكل بوت، كشف التشغيل المنقطع، تقدير التكلفة
 * من الاستهلاك الفعلي، وثلاث قدرات قراءة جديدة (المسودات، صحة الخادم، تفاعل القراء).
 * لا نشر ولا كتابة على أي نظام آخر حتى الآن — كل القدرات قراءة.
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

/** الشخصيات (2026-12-02): المفتاح المخزن في القاعدة ثابت، والرسم صورة شخصية. */
export const AGENT_MASCOT_IMAGES: Record<AgentMascot, string> = {
  cloud: "pom", star: "bea", ghost: "ash", drop: "zip", flame: "scout", sprout: "sprig",
  dallah: "atlas", coral: "pip", blob: "romy", mushroom: "zest", sun: "nugget", palm: "jojo",
};

export const AGENT_MASCOT_LABELS: Record<AgentMascot, string> = {
  cloud: "بوم", star: "بيا", ghost: "آش", drop: "زِب", flame: "سكاوت", sprout: "سبريغ",
  dallah: "أطلس", coral: "بِب", blob: "رومي", mushroom: "زِست", sun: "ناغِت", palm: "جوجو",
};

/** النماذج المسموحة للبوت. الافتراضي رخيص؛ التشغيل عبر aiGateway بتحديد النموذج صراحة. */
export const AGENT_MODELS = [
  { provider: "anthropic", modelId: "claude-haiku-5-5", label: "Claude Haiku 5.5", hint: "سريع واقتصادي" },
  { provider: "anthropic", modelId: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", hint: "أقوى، تكلفة أعلى" },
] as const;
export const DEFAULT_AGENT_MODEL_ID = "claude-haiku-5-5";
export type AgentModelId = (typeof AGENT_MODELS)[number]["modelId"];

export const AGENT_SCHEDULES = ["manual", "m30", "h1", "h3", "h12", "daily"] as const;
export type AgentSchedule = (typeof AGENT_SCHEDULES)[number];
export const AGENT_SCHEDULE_LABELS: Record<AgentSchedule, string> = {
  manual: "يدويًا",
  m30: "كل 30 دقيقة",
  h1: "كل ساعة",
  h3: "كل 3 ساعات",
  h12: "كل 12 ساعة (8 ص و8 م)",
  daily: "يوميًا 9:00 ص",
};
/** تشغيلات متوقعة شهريًا لكل جدول — لتقدير التكلفة في الواجهة. */
export const AGENT_SCHEDULE_RUNS_PER_MONTH: Record<AgentSchedule, number> = {
  manual: 20, m30: 1440, h1: 720, h3: 240, h12: 60, daily: 30,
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
  /** سؤال مقترح يظهر تحت المحادثة لبوت مسندة إليه هذه المهمة. */
  sampleQuestionAr: string;
  /** مهلة التشغيل بالمللي ثانية (الافتراضي 30 ثانية). */
  timeoutMs?: number;
  /** true = التشغيل المجدول الذي يحتاج انتباهًا يرسل تنبيهًا (صندوق الوارد + مكتب سبق). */
  alertOnAttention?: boolean;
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
    sampleQuestionAr: "أي نموذج متعثر الآن ولماذا؟",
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
    sampleQuestionAr: "وش أكثر ميزة صرفت اليوم؟",
  },
  {
    key: "editorial.drafts_digest",
    domain: "editorial",
    labelAr: "المسودات والمراجعة",
    descriptionAr: "المواد التي تنتظر المراجعة أو التعديل، والمجدول القادم، وأي مادة فات موعد نشرها.",
    routerHint: "المسودات المعلقة والمواد التي تنتظر المراجعة والمجدولة وما تأخر نشره",
    kind: "read",
    free: true,
    defaultSchedule: "h1",
    estCentsPerRun: 0,
    sampleQuestionAr: "وش أقدم مادة تنتظر المراجعة؟",
  },
  {
    key: "readers.engagement_report",
    domain: "readers",
    labelAr: "تفاعل القراء",
    descriptionAr: "الأكثر قراءة مما نُشر في آخر 24 ساعة، وحجم النشر والتعليقات مقارنة بالمعتاد.",
    routerHint: "الأخبار الأكثر قراءة اليوم وتفاعل القراء والتعليقات وحجم النشر",
    kind: "read",
    free: true,
    defaultSchedule: "daily",
    estCentsPerRun: 0,
    sampleQuestionAr: "وش أكثر 3 أخبار قراءة اليوم؟",
  },
  {
    key: "ops.system_health",
    domain: "ops",
    labelAr: "صحة الخادم",
    descriptionAr: "اتصال القاعدة وازدحامها، والذاكرة، ومدة التشغيل، والبوتات التي تعثرت اليوم.",
    routerHint: "حالة الخادم وقاعدة البيانات والذاكرة والأداء والأعطال",
    kind: "read",
    free: true,
    defaultSchedule: "h1",
    estCentsPerRun: 0,
    sampleQuestionAr: "هل الخادم مضغوط الآن؟",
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
    sampleQuestionAr: "وش أقدم تعليق معلّق؟",
  },
  {
    key: "ops.sentry_watch",
    domain: "ops",
    labelAr: "مراقبة أخطاء Sentry",
    descriptionAr: "يقرأ أخطاء آخر 12 ساعة من موصل Sentry، وينبّهك فقط عند خطأ جديد كثير التكرار أو خطأ يتصاعد، مع سببه المرجّح.",
    routerHint: "أخطاء الموقع والتطبيقات في Sentry وأي قفزة أو خطأ جديد",
    kind: "read",
    free: false,
    defaultSchedule: "h12",
    estCentsPerRun: 2,
    sampleQuestionAr: "هل ظهر خطأ جديد في Sentry اليوم؟",
    timeoutMs: 150_000,
    alertOnAttention: true,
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

/** سبب إيقاف البوت كما يُعرض: يدوي، أو آلي بعد الإخفاقات، أو آلي عند بلوغ الميزانية. */
export type AgentPausedReason = "manual" | "failures" | "budget";
export const DEFAULT_AGENT_MONTHLY_BUDGET_USD = 5;
export const DEFAULT_AGENT_DAILY_RUN_LIMIT = 100;
export const AGENT_MAX_MONTHLY_BUDGET_USD = 500;
export const AGENT_MAX_DAILY_RUN_LIMIT = 2000;

/** هل بلغ البوت سقفه الشهري؟ null = بلا سقف. */
export function isOverBudget(spentUsd: number, budgetUsd: number | null | undefined): boolean {
  return budgetUsd != null && budgetUsd >= 0 && spentUsd >= budgetUsd;
}

/** هل بلغ البوت حده اليومي من التشغيلات والرسائل؟ null = بلا حد. */
export function isOverDailyLimit(usedToday: number, limit: number | null | undefined): boolean {
  return limit != null && limit >= 0 && usedToday >= limit;
}

const RIYADH_MS = 3 * 3600_000;

/** بداية اليوم بتوقيت الرياض (UTC). */
export function riyadhDayStartUtc(now: Date = new Date()): Date {
  const local = new Date(now.getTime() + RIYADH_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - RIYADH_MS);
}

/** بداية الشهر الميلادي بتوقيت الرياض (UTC). */
export function riyadhMonthStartUtc(now: Date = new Date()): Date {
  const local = new Date(now.getTime() + RIYADH_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - RIYADH_MS);
}

/**
 * التكلفة الشهرية المتوقعة لبوت: مهامه المجدولة (بتكلفتها لكل تشغيل) + المحادثة
 * بمتوسط تكلفة الرسالة الفعلي على نموذجه. دالة نقية تُختبر.
 */
export function estimateMonthlyCostUsd(input: {
  tasks: { capabilityKey: string; schedule: AgentSchedule }[];
  chatCostPerMessageUsd: number;
  chatMessagesPerDay: number;
}): { tasksUsd: number; chatUsd: number; totalUsd: number } {
  let tasksUsd = 0;
  for (const t of input.tasks) {
    const cap = getCapability(t.capabilityKey);
    if (!cap || cap.free) continue;
    tasksUsd += (cap.estCentsPerRun / 100) * AGENT_SCHEDULE_RUNS_PER_MONTH[t.schedule];
  }
  const chatUsd = Math.max(0, input.chatCostPerMessageUsd) * Math.max(0, input.chatMessagesPerDay) * 30;
  const round = (n: number) => Math.round(n * 100) / 100;
  return { tasksUsd: round(tasksUsd), chatUsd: round(chatUsd), totalUsd: round(tasksUsd + chatUsd) };
}

/** متوسط تكلفة رسالة المحادثة لكل نموذج، من الاستهلاك الفعلي لآخر 30 يومًا. */
export interface AgentCostEstimateDTO {
  models: { modelId: string; perMessageUsd: number; sampleSize: number; source: "actual" | "default" }[];
}
/** تقدير احتياطي لرسالة واحدة إن لم يوجد استهلاك سابق (برومبت قصير + رد JSON قصير). */
export const AGENT_DEFAULT_CHAT_COST_USD: Record<string, number> = {
  "claude-haiku-5-5": 0.003,
  "claude-sonnet-5-5": 0.012,
};

/** نتيجة مهمة كما تُخزن وتُعرض في بطاقة التشغيل. */
export interface AgentRunCard {
  title: string;
  summaryAr: string;
  lines: string[];
  /** true = في النتيجة ما يستحق انتباه المسؤول (يظهر البوت «يحتاج انتباهك»). */
  attention: boolean;
  /**
   * تصميم V2 (2026-12-01): أرقام البطاقة في شبكة 2×2 (قيمة كبيرة واسم صغير ووحدة).
   * اختيارية: البطاقات القديمة والمهام بلا أرقام تبقى على lines.
   */
  metrics?: AgentRunMetric[];
  /** سطر تنبيه ملوّن تحت الأرقام، مثل «أقدم تعليق معلّق منذ 320 يومًا». */
  callout?: { text: string; tone: "warn" | "bad" } | null;
  /** ملاحظة قصيرة تسبق التكلفة في ذيل البطاقة، مثل «يعمل منذ 7 دقائق · من النسخة القائدة». */
  note?: string | null;
}

export interface AgentRunMetric {
  label: string;
  value: string;
  unit?: string | null;
  /** warn = القيمة بلون كهرماني (تجاوزت العتبة). */
  tone?: "warn" | null;
}

// ── المرحلة 3: طلبات التنفيذ ──
// البوت يجهّز الطلب ببطاقة فيها سطر واحد بما سيفعله، ولا يُنفَّذ شيء إلا بـ«نفّذ» ممن طلبه وبصلاحياته.

export const AGENT_ACTION_STATUSES = ["pending", "running", "executed", "failed", "cancelled", "expired"] as const;
export type AgentActionStatus = (typeof AGENT_ACTION_STATUSES)[number];
/** مهلة البطاقة: بعدها لا تُنفَّذ، ويُطلب من البوت من جديد ليقرأ الحالة الحالية. */
export const AGENT_ACTION_TTL_MS = 15 * 60_000;

export interface AgentActionDTO {
  id: string;
  key: string;
  status: AgentActionStatus;
  summaryAr: string;
  details: Array<{ label: string; value: string }>;
  resultAr: string | null;
  errorAr: string | null;
  link: string | null;
  expiresAt: string;
  decidedAt: string | null;
  /** هل يملك المشاهد زرّي «نفّذ» و«إلغاء» (من طلبه فقط، والبطاقة معلقة ولم تنتهِ). */
  canDecide: boolean;
}

/** الحالة الفعلية للعرض: المعلقة التي فاتت مهلتها تُعرض منتهية حتى لو لم يُحدَّث صفها بعد. */
export function effectiveActionStatus(status: AgentActionStatus, expiresAt: Date | string, now = new Date()): AgentActionStatus {
  if (status === "pending" && new Date(expiresAt).getTime() <= now.getTime()) return "expired";
  return status;
}

export interface AgentMessageDTO {
  id: string;
  authorType: "user" | "agent" | "system";
  kind: "text" | "run" | "error" | "action";
  content: string;
  run: (AgentRunCard & { status: AgentRunStatus; meta: string }) | null;
  action: AgentActionDTO | null;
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
  costMonthUsd: number;
  monthlyBudgetUsd: number | null;
  dailyRunLimit: number | null;
  /** تشغيلات اليوم + رسائل المحادثة اليوم (ما يُحسب على الحد اليومي). */
  usedToday: number;
  pausedReason: AgentPausedReason | null;
  consecutiveFailures: number;
  assignments: AgentAssignmentDTO[];
}

export interface AgentStudioOverview {
  ready: boolean;
  paused: boolean;
  agents: AgentDTO[];
  counts: Record<Exclude<AgentDisplayState, "idle">, number>;
  costTodayUsd: number;
  costMonthUsd: number;
}

/** يحسب حالة العرض من حقائق البوت — دالة نقية تُختبر. */
export function deriveAgentState(input: {
  status: "active" | "paused";
  consecutiveFailures: number;
  hasRunningRun: boolean;
  lastRunStatus: AgentRunStatus | null;
  lastRunAttention: boolean;
  /** طلبات تنفيذ تنتظر «نفّذ» (المرحلة 3). */
  pendingActions?: number;
}): AgentDisplayState {
  if (input.hasRunningRun) return "running";
  if (input.consecutiveFailures >= AGENT_MAX_CONSECUTIVE_FAILURES) return "error";
  if ((input.pendingActions ?? 0) > 0) return "waiting";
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
    case "h12": {
      // 8:00 و20:00 بتوقيت الرياض
      const local = new Date(t + RIYADH_OFFSET_MS);
      const day = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
      const slots = [day + 8 * 3_600_000, day + 20 * 3_600_000, day + 32 * 3_600_000];
      const next = slots.find((x) => x > local.getTime())!;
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

/** خطوة البوت في حلقة المحادثة: إما استدعاء أداة قراءة، أو الرد النهائي على المسؤول. */
export type AgentChatStep =
  | { type: "tool"; tool: string; args: Record<string, unknown>; note: string }
  | { type: "answer"; reply: string };

/** أقصى عدد استدعاءات أدوات في رسالة واحدة (ضبط للتكلفة والزمن). */
export const AGENT_MAX_TOOL_STEPS = 4;

/**
 * يحلل رد النموذج بأمان: أداة خارج المسموح أو JSON غير صالح لا تُنفَّذ أبدًا.
 * رد بلا JSON يُعامل كجواب نصي (النموذج أجاب مباشرة).
 */
export function parseAgentStep(raw: string, allowedTools: readonly string[]): AgentChatStep {
  const text = (raw || "").trim();
  const match = text.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const obj = JSON.parse(match[0]) as Record<string, unknown>;
      const reply = typeof obj.reply === "string" ? obj.reply.trim().slice(0, 4000) : "";
      if (obj.action === "tool" && typeof obj.tool === "string") {
        if (allowedTools.includes(obj.tool)) {
          const args = obj.args && typeof obj.args === "object" && !Array.isArray(obj.args) ? (obj.args as Record<string, unknown>) : {};
          return { type: "tool", tool: obj.tool, args, note: reply };
        }
        return { type: "answer", reply: reply || "لا أملك أداة لهذا الطلب، أو لا تملك صلاحيته." };
      }
      if (reply) return { type: "answer", reply };
    } catch {
      // يسقط إلى الرد النصي أدناه
    }
  }
  const fallback = text.replace(/\{[\s\S]*\}/, "").trim();
  return { type: "answer", reply: fallback.slice(0, 4000) || "لم أفهم الطلب تمامًا. أعد صياغته من فضلك." };
}
