/**
 * قدرات الاستوديو (المرحلتان 1 و2) — كلها قراءة، ولا تستدعي نموذج ذكاء.
 * كل قدرة: جمع بيانات من نظام قائم (قراءة فقط) ثم تنسيق نقي إلى بطاقة عربية.
 * التنسيق في دوال نقية مصدّرة كي تُختبر دون قاعدة.
 */
import { and, desc, eq, gte, inArray, isNotNull, lt, lte, sql } from "drizzle-orm";
import { db, getDatabaseStatus } from "../../db";
import { agentStudioRuns, aiUsageLogs, articles, comments, type AgentStudioAgentRow } from "@shared/schema";
import { riyadhDayStartUtc, type AgentRunCard } from "@shared/agentStudio";
import { runtimeSnapshot } from "../../utils/runtimeDiagnostics";
import { isLeader } from "../../leaderElection";
import { DEFAULT_FEATURES } from "../../ai/gateway/defaults";
import { runSentryWatch } from "./sentryWatch";
import { listStaffHealthBudgets, listStaffHealthModels, type StaffHealthBudget, type StaffHealthModel } from "../staffSystemHealthService";

export interface CapabilityResult {
  card: AgentRunCard;
  modelId?: string | null;
  tokensIn?: number;
  tokensOut?: number;
  costUsd?: number;
  /** true = لا يُرسل تنبيه حتى لو احتاجت البطاقة انتباهًا (مثل «ينقصني إعداد»: يظهر في البوت فقط). */
  silent?: boolean;
}

/** المعالج يأخذ البوت المنفِّذ (تحتاجه مهام الموصلات)، والمهام الداخلية تتجاهله. */
export type CapabilityHandler = (agent?: AgentStudioAgentRow) => Promise<CapabilityResult>;

const usd = (n: number) => `${(Math.round(n * 100) / 100).toFixed(2)}$`;
const pct = (n: number) => `${Math.round(n)}%`;

// ── صحة النماذج ──

export function formatModelsHealth(models: StaffHealthModel[], budgets: StaffHealthBudget[]): AgentRunCard {
  const up = models.filter((m) => m.status === "up");
  const bad = models.filter((m) => m.status !== "up");
  const lines: string[] = [];
  if (models.length === 0) lines.push("لا توجد نماذج مفعّلة في مركز الذكاء.");
  else lines.push(`${up.length} من ${models.length} نموذجًا تعمل طبيعيًا`);
  for (const m of bad.slice(0, 5)) {
    const why = m.lastError?.code || m.lastError?.message || (m.status === "down" ? "متوقف" : "متذبذب");
    lines.push(`${m.providerLabel} · ${m.modelId}: ${m.status === "down" ? "متوقف" : "متذبذب"} (${why})`);
  }
  const hot = budgets.filter((b) => b.percent >= 80);
  for (const b of hot.slice(0, 3)) lines.push(`ميزانية ${b.label}: صُرف ${usd(b.spentUsd)} من ${usd(b.limitUsd)} (${pct(b.percent)})`);
  const attention = bad.length > 0 || hot.length > 0;
  return {
    title: "صحة النماذج",
    summaryAr: attention
      ? `${bad.length} نموذج متعثر${hot.length ? ` و${hot.length} ميزانية قاربت حدها` : ""}`
      : "كل النماذج تعمل، والميزانيات ضمن الحد",
    lines,
    attention,
  };
}

async function modelsHealth(): Promise<CapabilityResult> {
  const [models, budgets] = await Promise.all([listStaffHealthModels(), listStaffHealthBudgets()]);
  return { card: formatModelsHealth(models, budgets) };
}

// ── مراقبة الإنفاق ──

export interface FeatureSpend {
  featureKey: string;
  todayUsd: number;
  avgDailyUsd: number;
}

/** قفزة = ضعف المعدل اليومي لآخر 7 أيام على الأقل، وفوق دولار واحد (تجاهل الفتات). */
export function findSpendSpikes(rows: FeatureSpend[]): FeatureSpend[] {
  return rows
    .filter((r) => r.todayUsd >= 1 && r.todayUsd >= 2 * Math.max(r.avgDailyUsd, 0.01))
    .sort((a, b) => b.todayUsd - a.todayUsd);
}

export function formatSpend(rows: FeatureSpend[], hoursIntoDay: number): AgentRunCard {
  const today = rows.reduce((s, r) => s + r.todayUsd, 0);
  const avg = rows.reduce((s, r) => s + r.avgDailyUsd, 0);
  const spikes = findSpendSpikes(rows);
  const top = [...rows].sort((a, b) => b.todayUsd - a.todayUsd).filter((r) => r.todayUsd > 0).slice(0, 3);
  const lines = [`إنفاق اليوم حتى الآن ${usd(today)} (المعدل اليومي لآخر 7 أيام ${usd(avg)})`];
  for (const s of spikes.slice(0, 3)) {
    lines.push(`قفزة في ${s.featureKey}: ${usd(s.todayUsd)} اليوم مقابل ${usd(s.avgDailyUsd)} في اليوم المعتاد`);
  }
  if (spikes.length === 0 && top.length) lines.push(`الأعلى اليوم: ${top.map((t) => `${t.featureKey} ${usd(t.todayUsd)}`).join("، ")}`);
  // اليوم كله فوق ضعف المعدل مبكرًا = إنذار حتى لو توزع على ميزات كثيرة
  const dayRunaway = avg > 0 && today >= 2 * avg && today >= 2;
  if (dayRunaway && spikes.length === 0) lines.push(`إجمالي اليوم تجاوز ضعف المعتاد بعد ${Math.max(1, Math.round(hoursIntoDay))} ساعة فقط`);
  const attention = spikes.length > 0 || dayRunaway;
  const money = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
  const ofAvg = avg > 0 ? Math.round((today / avg) * 100) : null;
  const warnings = [
    ...spikes.slice(0, 3).map((s) => `قفزة في ${featureLabel(s.featureKey)}: ${usd(s.todayUsd)} اليوم مقابل ${usd(s.avgDailyUsd)} في اليوم المعتاد`),
    ...(dayRunaway && spikes.length === 0 ? [`إجمالي اليوم تجاوز ضعف المعتاد بعد ${Math.max(1, Math.round(hoursIntoDay))} ساعة فقط`] : []),
  ];
  return {
    title: "مراقبة الإنفاق",
    summaryAr: attention ? "إنفاق غير عادي اليوم" : `الإنفاق طبيعي: ${usd(today)} حتى الآن`,
    lines,
    attention,
    // شبكة V2: الأرقام في خانات، والميزات الأعلى بأسمائها العربية في سطر الملاحظة (ملاحظة علي 2026-12-01).
    metrics: [
      { label: "اليوم حتى الآن", value: money(today), unit: "$", tone: attention ? "warn" : undefined },
      { label: "المعدل اليومي (7 أيام)", value: money(avg), unit: "$" },
      { label: "من المعدل", value: ofAvg === null ? "—" : String(ofAvg), unit: ofAvg === null ? undefined : "%", tone: dayRunaway ? "warn" : undefined },
      { label: "قفزات", value: String(spikes.length), tone: spikes.length > 0 ? "warn" : undefined },
    ],
    callout: warnings.length ? { text: warnings.join("\n"), tone: "bad" } : null,
    note: top.length ? `الأعلى اليوم: ${top.map((t) => `${featureLabel(t.featureKey)} ${usd(t.todayUsd)}`).join(" · ")}` : null,
  };
}

/** اسم الميزة العربي من إعدادات البوابة الافتراضية، وإلا مفتاحها. */
export function featureLabel(key: string): string {
  const name = DEFAULT_FEATURES.find((f) => f.featureKey === key)?.displayName;
  return name ? name.replace(/\s*\((Claude|OpenAI)\)\s*$/, "").trim() : key;
}

async function spendWatch(): Promise<CapabilityResult> {
  const now = new Date();
  const dayStart = riyadhDayStartUtc(now);
  const weekStart = new Date(dayStart.getTime() - 7 * 86_400_000);
  const [todayRows, weekRows] = await Promise.all([
    db
      .select({ featureKey: aiUsageLogs.featureKey, usd: sql<number>`coalesce(sum(${aiUsageLogs.estimatedCostUsd}),0)::float8` })
      .from(aiUsageLogs)
      .where(gte(aiUsageLogs.createdAt, dayStart))
      .groupBy(aiUsageLogs.featureKey),
    db
      .select({ featureKey: aiUsageLogs.featureKey, usd: sql<number>`coalesce(sum(${aiUsageLogs.estimatedCostUsd}),0)::float8` })
      .from(aiUsageLogs)
      .where(and(gte(aiUsageLogs.createdAt, weekStart), lt(aiUsageLogs.createdAt, dayStart)))
      .groupBy(aiUsageLogs.featureKey),
  ]);
  const map = new Map<string, FeatureSpend>();
  for (const r of weekRows) map.set(r.featureKey, { featureKey: r.featureKey, todayUsd: 0, avgDailyUsd: Number(r.usd) / 7 });
  for (const r of todayRows) {
    const cur = map.get(r.featureKey) ?? { featureKey: r.featureKey, todayUsd: 0, avgDailyUsd: 0 };
    cur.todayUsd = Number(r.usd);
    map.set(r.featureKey, cur);
  }
  return { card: formatSpend([...map.values()], (now.getTime() - dayStart.getTime()) / 3600_000) };
}

// ── طابور التعليقات ──

export interface CommentQueueStats {
  pending: number;
  flagged: number;
  oldestPendingMinutes: number | null;
  last24h: number;
  approved24h: number;
  rejected24h: number;
}

export function formatCommentQueue(s: CommentQueueStats): AgentRunCard {
  const lines = [
    `${s.pending} تعليقًا معلقًا ينتظر المراجعة، و${s.flagged} معلّمًا للمراجعة`,
    `آخر 24 ساعة: ${s.last24h} تعليقًا جديدًا، نُشر ${s.approved24h} ورُفض ${s.rejected24h}`,
  ];
  if (s.oldestPendingMinutes !== null) {
    const m = s.oldestPendingMinutes;
    lines.push(`أقدم تعليق معلّق منذ ${m >= 2880 ? `${Math.round(m / 1440)} يومًا` : m >= 120 ? `${Math.round(m / 60)} ساعة` : `${m} دقيقة`}`);
  }
  const attention = s.flagged > 0 || (s.oldestPendingMinutes ?? 0) >= 60;
  return {
    title: "ملخص طابور التعليقات",
    summaryAr: s.pending + s.flagged === 0 ? "لا تعليقات تنتظر" : `${s.pending + s.flagged} تعليقًا ينتظر قرارًا`,
    lines,
    attention,
    metrics: [
      { label: s.flagged > 0 ? `معلّقة (${s.flagged} معلّمة)` : "معلّقة", value: String(s.pending + s.flagged) },
      { label: "جديدة خلال 24 ساعة", value: String(s.last24h) },
      { label: "نُشرت", value: String(s.approved24h) },
      { label: "رُفضت", value: String(s.rejected24h) },
    ],
    callout:
      s.oldestPendingMinutes !== null && s.oldestPendingMinutes >= 60
        ? { text: `أقدم تعليق معلّق منذ ${ago(s.oldestPendingMinutes)}`, tone: "warn" }
        : null,
  };
}

async function commentsQueue(): Promise<CapabilityResult> {
  const since = new Date(Date.now() - 86_400_000);
  const [counts, oldest, day] = await Promise.all([
    db
      .select({ status: comments.status, n: sql<number>`count(*)::int` })
      .from(comments)
      .where(inArray(comments.status, ["pending", "flagged"]))
      .groupBy(comments.status),
    db
      .select({ at: sql<Date | null>`min(${comments.createdAt})` })
      .from(comments)
      .where(eq(comments.status, "pending")),
    db
      .select({ status: comments.status, n: sql<number>`count(*)::int` })
      .from(comments)
      .where(gte(comments.createdAt, since))
      .groupBy(comments.status),
  ]);
  const by = (rows: { status: string; n: number }[], s: string) => Number(rows.find((r) => r.status === s)?.n ?? 0);
  const oldestAt = oldest[0]?.at ? new Date(oldest[0].at) : null;
  return {
    card: formatCommentQueue({
      pending: by(counts, "pending"),
      flagged: by(counts, "flagged"),
      oldestPendingMinutes: oldestAt ? Math.max(0, Math.round((Date.now() - oldestAt.getTime()) / 60_000)) : null,
      last24h: day.reduce((s, r) => s + Number(r.n), 0),
      approved24h: by(day, "approved"),
      rejected24h: by(day, "rejected"),
    }),
  };
}

// ── المسودات والمراجعة ──

export interface DraftsStats {
  pendingReview: number;
  needsChanges: number;
  oldestPendingMinutes: number | null;
  scheduledNext24h: { title: string; at: Date }[];
  overdueScheduled: { title: string; minutesLate: number }[];
  published24h: number;
}

const ago = (m: number) => (m >= 2880 ? `${Math.round(m / 1440)} يومًا` : m >= 120 ? `${Math.round(m / 60)} ساعة` : `${m} دقيقة`);
const clip = (t: string, n = 70) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const riyadhTime = new Intl.DateTimeFormat("ar-u-nu-latn-ca-gregory", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" });

/** مادة مجدولة فات موعدها بأكثر من 10 دقائق = المجدول متعثر أو المادة عالقة (يستحق الانتباه). */
export const OVERDUE_SCHEDULE_GRACE_MIN = 10;

export function formatDrafts(s: DraftsStats): AgentRunCard {
  const lines = [
    `${s.pendingReview} مادة تنتظر المراجعة، و${s.needsChanges} أُعيدت للكاتب للتعديل`,
    `نُشر في آخر 24 ساعة: ${s.published24h} مادة`,
  ];
  if (s.oldestPendingMinutes !== null) lines.push(`أقدم مادة تنتظر المراجعة منذ ${ago(s.oldestPendingMinutes)}`);
  for (const o of s.overdueScheduled.slice(0, 3)) lines.push(`فات موعد نشرها بـ${ago(o.minutesLate)}: ${clip(o.title)}`);
  if (s.scheduledNext24h.length) {
    const next = s.scheduledNext24h.slice(0, 3).map((x) => `${riyadhTime.format(x.at)} ${clip(x.title, 40)}`).join("، ");
    lines.push(`مجدول خلال 24 ساعة: ${s.scheduledNext24h.length} (${next})`);
  }
  const stale = (s.oldestPendingMinutes ?? 0) >= 180;
  const attention = s.overdueScheduled.length > 0 || stale;
  const oldest = s.oldestPendingMinutes;
  const oldestMetric =
    oldest === null
      ? { label: "أقدم انتظار", value: "—" }
      : oldest >= 2880
        ? { label: "أقدم انتظار", value: String(Math.round(oldest / 1440)), unit: "يومًا" }
        : oldest >= 120
          ? { label: "أقدم انتظار", value: String(Math.round(oldest / 60)), unit: "ساعة" }
          : { label: "أقدم انتظار", value: String(oldest), unit: "دقيقة" };
  const overdue = s.overdueScheduled.length > 0;
  return {
    title: "المسودات والمراجعة",
    summaryAr: s.overdueScheduled.length
      ? `${s.overdueScheduled.length} مادة مجدولة فات موعد نشرها`
      : stale
        ? "مواد تنتظر المراجعة منذ أكثر من 3 ساعات"
        : s.pendingReview === 0
          ? "لا مواد تنتظر المراجعة"
          : `${s.pendingReview} مادة تنتظر المراجعة`,
    lines,
    attention,
    metrics: [
      { label: "تنتظر المراجعة", value: String(s.pendingReview) },
      { label: "أُعيدت للكاتب", value: String(s.needsChanges) },
      { label: "نُشرت خلال 24 ساعة", value: String(s.published24h) },
      { ...oldestMetric, tone: stale ? "warn" : null },
    ],
    // كل ما لا تمثله الشبكة يبقى ظاهرًا: المتأخرات كلها (حتى 3) في التنبيه، والقادم خلال 24 ساعة في الذيل.
    callout: overdue
      ? {
          text: s.overdueScheduled
            .slice(0, 3)
            .map((o) => `فات موعد نشرها بـ${ago(o.minutesLate)}: ${clip(o.title, 60)}`)
            .join("\n"),
          tone: "bad",
        }
      : null,
    note: s.scheduledNext24h.length
      ? `مجدول خلال 24 ساعة: ${s.scheduledNext24h.length}، أقربها ${riyadhTime.format(s.scheduledNext24h[0].at)} ${clip(s.scheduledNext24h[0].title, 40)}`
      : null,
  };
}

async function draftsDigest(): Promise<CapabilityResult> {
  const now = new Date();
  const day = new Date(now.getTime() - 86_400_000);
  const soon = new Date(now.getTime() + 86_400_000);
  const grace = new Date(now.getTime() - OVERDUE_SCHEDULE_GRACE_MIN * 60_000);
  const [review, oldest, upcoming, overdue, published] = await Promise.all([
    db
      .select({ rs: articles.reviewStatus, n: sql<number>`count(*)::int` })
      .from(articles)
      .where(and(eq(articles.status, "draft"), inArray(articles.reviewStatus, ["pending_review", "needs_changes"])))
      .groupBy(articles.reviewStatus),
    db
      .select({ at: sql<Date | null>`min(${articles.updatedAt})` })
      .from(articles)
      .where(and(eq(articles.status, "draft"), eq(articles.reviewStatus, "pending_review"))),
    db
      .select({ title: articles.title, at: articles.scheduledAt })
      .from(articles)
      .where(and(eq(articles.status, "scheduled"), isNotNull(articles.scheduledAt), gte(articles.scheduledAt, now), lte(articles.scheduledAt, soon)))
      .orderBy(articles.scheduledAt)
      .limit(20),
    db
      .select({ title: articles.title, at: articles.scheduledAt })
      .from(articles)
      .where(and(eq(articles.status, "scheduled"), isNotNull(articles.scheduledAt), lt(articles.scheduledAt, grace)))
      .orderBy(articles.scheduledAt)
      .limit(10),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(articles)
      .where(and(eq(articles.status, "published"), gte(articles.publishedAt, day))),
  ]);
  const by = (k: string) => Number(review.find((r) => r.rs === k)?.n ?? 0);
  const oldestAt = oldest[0]?.at ? new Date(oldest[0].at) : null;
  return {
    card: formatDrafts({
      pendingReview: by("pending_review"),
      needsChanges: by("needs_changes"),
      oldestPendingMinutes: oldestAt ? Math.max(0, Math.round((now.getTime() - oldestAt.getTime()) / 60_000)) : null,
      scheduledNext24h: upcoming.map((u) => ({ title: u.title, at: new Date(u.at as Date) })),
      overdueScheduled: overdue.map((o) => ({ title: o.title, minutesLate: Math.round((now.getTime() - new Date(o.at as Date).getTime()) / 60_000) })),
      published24h: Number(published[0]?.n ?? 0),
    }),
  };
}

// ── تفاعل القراء ──

export interface EngagementStats {
  published24h: number;
  avgPublishedPerDay: number;
  comments24h: number;
  avgCommentsPerDay: number;
  top: { title: string; views: number; comments: number }[];
}

export function formatEngagement(s: EngagementStats): AgentRunCard {
  const fmt = (n: number) => n.toLocaleString("en-US");
  const lines = [
    `نُشر ${s.published24h} مادة في آخر 24 ساعة (المعتاد ${Math.round(s.avgPublishedPerDay)} يوميًا)`,
    `تعليقات القراء: ${fmt(s.comments24h)} (المعتاد ${fmt(Math.round(s.avgCommentsPerDay))} يوميًا)`,
  ];
  s.top.slice(0, 5).forEach((t, i) => lines.push(`${i + 1}. ${clip(t.title)} · ${fmt(t.views)} قراءة${t.comments ? ` · ${t.comments} تعليق` : ""}`));
  // هبوط حاد في النشر أو التفاعل يستحق الانتباه (نصف المعتاد أو أقل، مع معتاد له وزن)
  const publishDrop = s.avgPublishedPerDay >= 10 && s.published24h <= s.avgPublishedPerDay / 2;
  const commentsDrop = s.avgCommentsPerDay >= 20 && s.comments24h <= s.avgCommentsPerDay / 2;
  const attention = publishDrop || commentsDrop;
  return {
    title: "تفاعل القراء",
    summaryAr: publishDrop
      ? "النشر اليوم نصف المعتاد أو أقل"
      : commentsDrop
        ? "تعليقات القراء اليوم نصف المعتاد أو أقل"
        : s.top[0]
          ? `الأكثر قراءة: ${clip(s.top[0].title, 60)}`
          : "لا مواد منشورة في آخر 24 ساعة",
    lines,
    attention,
  };
}

async function engagementReport(): Promise<CapabilityResult> {
  const now = Date.now();
  const day = new Date(now - 86_400_000);
  const week = new Date(now - 8 * 86_400_000);
  const [pub, pubWeek, com, comWeek, top] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(articles).where(and(eq(articles.status, "published"), gte(articles.publishedAt, day))),
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(articles)
      .where(and(eq(articles.status, "published"), gte(articles.publishedAt, week), lt(articles.publishedAt, day))),
    db.select({ n: sql<number>`count(*)::int` }).from(comments).where(gte(comments.createdAt, day)),
    db.select({ n: sql<number>`count(*)::int` }).from(comments).where(and(gte(comments.createdAt, week), lt(comments.createdAt, day))),
    db
      .select({
        title: articles.title,
        views: articles.views,
        comments: sql<number>`(select count(*)::int from ${comments} c where c.article_id = ${articles.id} and c.status = 'approved')`,
      })
      .from(articles)
      .where(and(eq(articles.status, "published"), gte(articles.publishedAt, day)))
      .orderBy(desc(articles.views))
      .limit(5),
  ]);
  return {
    card: formatEngagement({
      published24h: Number(pub[0]?.n ?? 0),
      avgPublishedPerDay: Number(pubWeek[0]?.n ?? 0) / 7,
      comments24h: Number(com[0]?.n ?? 0),
      avgCommentsPerDay: Number(comWeek[0]?.n ?? 0) / 7,
      top: top.map((t) => ({ title: t.title, views: Number(t.views ?? 0), comments: Number(t.comments ?? 0) })),
    }),
  };
}

// ── صحة الخادم ──

export interface SystemHealthStats {
  dbConnected: boolean;
  dbProbeMs: number | null;
  poolWaiting: number;
  poolTotal: number;
  rssMb: number;
  maxLoopLagMs: number;
  uptimeS: number;
  leader: boolean;
  failedBotRunsToday: number;
}

/** عتبات الإنذار: أقل من عتبات حارس العملية (2560MB، 5000ms) حتى ينبه قبل أن يعيد تشغيل الخادم. */
export const HEALTH_THRESHOLDS = { rssMb: 2000, loopLagMs: 1500, poolWaiting: 5, dbProbeMs: 1500 };

export function formatSystemHealth(s: SystemHealthStats): AgentRunCard {
  const issues: string[] = [];
  if (!s.dbConnected) issues.push("قاعدة البيانات غير متصلة");
  else if (s.dbProbeMs !== null && s.dbProbeMs >= HEALTH_THRESHOLDS.dbProbeMs) issues.push(`القاعدة بطيئة: استعلام بسيط استغرق ${s.dbProbeMs} ملّي ثانية`);
  if (s.poolWaiting >= HEALTH_THRESHOLDS.poolWaiting) issues.push(`${s.poolWaiting} طلبًا ينتظر اتصالًا بالقاعدة`);
  if (s.rssMb >= HEALTH_THRESHOLDS.rssMb) issues.push(`الذاكرة مرتفعة: ${s.rssMb} ميجا`);
  if (s.maxLoopLagMs >= HEALTH_THRESHOLDS.loopLagMs) issues.push(`تأخر في معالجة الطلبات حتى ${s.maxLoopLagMs} ملّي ثانية`);
  const hours = Math.floor(s.uptimeS / 3600);
  const minutes = Math.round(s.uptimeS / 60);
  const uptime =
    hours >= 1
      ? hours === 2
        ? "ساعتين"
        : `${hours} ${hours <= 10 && hours >= 3 ? "ساعات" : "ساعة"}`
      : minutes === 2
        ? "دقيقتين"
        : `${minutes} ${minutes <= 10 && minutes >= 3 ? "دقائق" : "دقيقة"}`;
  // سطر لكل حقيقة «اسم: قيمة» حتى يعرضها التطبيق صفًا مستقلًا (تحسين 2026-12-01).
  // التحذيرات والتعثرات أولًا حتى لا يقتطعها حدّ الأسطر في التطبيق.
  const lines = [
    ...issues.map((i) => `تنبيه: ${i}`),
    ...(s.failedBotRunsToday > 0 ? [`تشغيلات بوتات تعثرت اليوم: ${s.failedBotRunsToday}`] : []),
    `القاعدة: ${s.dbConnected ? `متصلة${s.dbProbeMs !== null ? `، ${s.dbProbeMs} ملّي ثانية` : ""}` : "غير متصلة"}`,
    `اتصالات القاعدة: ${s.poolTotal}، ينتظر ${s.poolWaiting}`,
    `الذاكرة: ${s.rssMb} ميجا`,
    `أعلى تأخر: ${s.maxLoopLagMs} ملّي ثانية`,
    `يعمل منذ: ${uptime}`,
  ];
  lines.push(`القراءة من ${s.leader ? "النسخة القائدة" : "إحدى نسخ الخادم"}؛ النسخة الأخرى قد تختلف قليلًا.`);
  const extra = [...issues.slice(1), ...(s.failedBotRunsToday > 0 ? [`تشغيلات بوتات تعثرت اليوم: ${s.failedBotRunsToday}`] : [])];
  return {
    title: "صحة الخادم",
    summaryAr: issues.length ? issues[0] : "الخادم والقاعدة بحالة جيدة",
    lines,
    attention: issues.length > 0,
    metrics: [
      s.dbConnected
        ? {
            label: "استجابة القاعدة",
            value: s.dbProbeMs === null ? "—" : String(s.dbProbeMs),
            unit: s.dbProbeMs === null ? null : "ملّي ثانية",
            tone: s.dbProbeMs !== null && s.dbProbeMs >= HEALTH_THRESHOLDS.dbProbeMs ? "warn" : null,
          }
        : { label: "القاعدة", value: "غير متصلة", tone: "warn" },
      { label: "الذاكرة", value: String(s.rssMb), unit: "ميجا", tone: s.rssMb >= HEALTH_THRESHOLDS.rssMb ? "warn" : null },
      {
        label: "أعلى تأخر",
        value: String(s.maxLoopLagMs),
        unit: "ملّي ثانية",
        tone: s.maxLoopLagMs >= HEALTH_THRESHOLDS.loopLagMs ? "warn" : null,
      },
      {
        label: "اتصالات القاعدة",
        value: String(s.poolTotal),
        unit: `ينتظر ${s.poolWaiting}`,
        tone: s.poolWaiting >= HEALTH_THRESHOLDS.poolWaiting ? "warn" : null,
      },
    ],
    callout: extra.length ? { text: extra.join("، "), tone: "warn" } : null,
    note: `يعمل منذ ${uptime} · ${s.leader ? "من النسخة القائدة" : "من إحدى نسخ الخادم"}`,
  };
}

async function systemHealth(): Promise<CapabilityResult> {
  const snap = runtimeSnapshot();
  const status = getDatabaseStatus();
  let dbProbeMs: number | null = null;
  if (status.connected) {
    const t0 = Date.now();
    await db.execute(sql`select 1`);
    dbProbeMs = Date.now() - t0;
  }
  const [failed] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(agentStudioRuns)
    .where(and(eq(agentStudioRuns.status, "failed"), gte(agentStudioRuns.startedAt, riyadhDayStartUtc())));
  return {
    card: formatSystemHealth({
      dbConnected: status.connected,
      dbProbeMs,
      poolWaiting: snap.pool?.waiting ?? 0,
      poolTotal: snap.pool?.total ?? 0,
      rssMb: snap.rssMb,
      maxLoopLagMs: snap.maxLoopLagMs,
      uptimeS: snap.uptimeS,
      leader: isLeader(),
      failedBotRunsToday: Number(failed?.n ?? 0),
    }),
  };
}

export const CAPABILITY_HANDLERS: Record<string, CapabilityHandler> = {
  "ai_ops.models_health": modelsHealth,
  "ai_ops.spend_watch": spendWatch,
  "comments.queue_digest": commentsQueue,
  "editorial.drafts_digest": draftsDigest,
  "readers.engagement_report": engagementReport,
  "ops.system_health": systemHealth,
  "ops.sentry_watch": runSentryWatch,
};
