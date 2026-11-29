/**
 * قدرات الاستوديو في المرحلة الأولى — كلها قراءة، ولا تستدعي نموذج ذكاء.
 * كل قدرة: جمع بيانات من نظام قائم (قراءة فقط) ثم تنسيق نقي إلى بطاقة عربية.
 * التنسيق في دوال نقية مصدّرة كي تُختبر دون قاعدة.
 */
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "../../db";
import { aiUsageLogs, comments } from "@shared/schema";
import type { AgentRunCard } from "@shared/agentStudio";
import { listStaffHealthBudgets, listStaffHealthModels, type StaffHealthBudget, type StaffHealthModel } from "../staffSystemHealthService";

export interface CapabilityResult {
  card: AgentRunCard;
  modelId?: string | null;
  tokensIn?: number;
  tokensOut?: number;
  costUsd?: number;
}

export type CapabilityHandler = () => Promise<CapabilityResult>;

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
  return {
    title: "مراقبة الإنفاق",
    summaryAr: attention ? "إنفاق غير عادي اليوم" : `الإنفاق طبيعي: ${usd(today)} حتى الآن`,
    lines,
    attention,
  };
}

function riyadhDayStartUtc(now: Date): Date {
  const local = new Date(now.getTime() + 3 * 3600_000);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - 3 * 3600_000);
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
    lines.push(`أقدم تعليق معلّق منذ ${m >= 120 ? `${Math.round(m / 60)} ساعة` : `${m} دقيقة`}`);
  }
  const attention = s.flagged > 0 || (s.oldestPendingMinutes ?? 0) >= 60;
  return {
    title: "ملخص طابور التعليقات",
    summaryAr: s.pending + s.flagged === 0 ? "لا تعليقات تنتظر" : `${s.pending + s.flagged} تعليقًا ينتظر قرارًا`,
    lines,
    attention,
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

export const CAPABILITY_HANDLERS: Record<string, CapabilityHandler> = {
  "ai_ops.models_health": modelsHealth,
  "ai_ops.spend_watch": spendWatch,
  "comments.queue_digest": commentsQueue,
};
