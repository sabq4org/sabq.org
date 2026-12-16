// أرقام «القائمة الجانبية الحية» — GET /api/admin/sidebar-pulse (2026-12-16).
// يعيد استخدام عدّادات «مكتب سبق» (getStaffDeskCounts) نفسها، ويضيف: المحجوز بكلمة
// محظورة، مهامي المفتوحة، جديد الرادار اليوم، مسودة «نشرة سبق»، ونسبة إنفاق الذكاء.
// استعلامات COUNT على فهارس قائمة فقط. حمل القاعدة محدود بثلاث طبقات:
//   - نتيجة كل عضو محفوظة 30 ثانية (العميل يسأل كل 60 ثانية ويتوقف حين يختفي التبويب).
//   - الأرقام المشتركة (الرادار، النشرة، الإنفاق، المفتاح) محفوظة لكل نسخة 1–5 دقائق.
//   - المفتاح dashboard_sidebar_pulse_enabled في system_settings يوقف كل شيء فورًا.
// كل مصدر معزول: فشله = 0 ولا يُسقط الرد.

import { and, count, eq, gte, inArray } from "drizzle-orm";
import { aiBudgets, publishBannedWordHolds, radarItems, tasks } from "@shared/schema";
import {
  SIDEBAR_PULSE_SETTING,
  SIDEBAR_PULSE_USER_TTL_MS,
  emptySidebarPending,
  isSidebarPulseSettingOn,
  spendPercent,
  type SidebarPulseResponse,
} from "@shared/sidebarPulse";
import { db } from "../db";
import { withCache } from "../memoryCache";
import { storage } from "../storage";
import { listBudgets } from "./aiHubService";
import { loadBulletinState } from "./audioBulletinService";
import { canApprovePublishHolds } from "./publishHoldService";
import { isRadarEnabled } from "./radar/runtime";
import { resolveStaffCapabilitiesAndRoles } from "./staffAppService";
import { getStaffDeskCounts } from "./staffDeskCountsService";

const LOG_PREFIX = "[SidebarPulse]";
const CAPS_TTL_MS = 5 * 60_000;
const SETTING_TTL_MS = 60_000;
const RADAR_TTL_MS = 2 * 60_000;
const AUDIO_TTL_MS = 60_000;
const SPEND_TTL_MS = 5 * 60_000;
const OPEN_TASK_STATUSES = ["todo", "in_progress", "review"];
const SYSTEM_ADMIN_ROLES = new Set(["system_admin", "system.admin", "superadmin", "super_admin"]);

async function guarded<T>(label: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    console.error(`${LOG_PREFIX} ${label} failed:`, error instanceof Error ? error.message : error);
    return null;
  }
}

export async function isSidebarPulseEnabled(): Promise<boolean> {
  const value = await guarded("setting", () =>
    withCache(`sidebar-pulse:setting`, SETTING_TTL_MS, () => storage.getSystemSetting(SIDEBAR_PULSE_SETTING)),
  );
  return isSidebarPulseSettingOn(value);
}

/** بداية اليوم بتوقيت الرياض (UTC+3 بلا توقيت صيفي). */
function startOfRiyadhDay(now: Date): Date {
  const offset = 3 * 60 * 60 * 1000;
  const local = new Date(now.getTime() + offset);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - offset);
}

async function countOpenTasks(userId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(tasks)
    .where(and(eq(tasks.assignedToId, userId), inArray(tasks.status, OPEN_TASK_STATUSES)));
  return Number(row?.value) || 0;
}

async function countPendingHolds(): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(publishBannedWordHolds)
    .where(eq(publishBannedWordHolds.status, "pending"));
  return Number(row?.value) || 0;
}

/** عناصر الرادار الجديدة اليوم — فهرس idx_radar_items_status (status, fetched_at). */
async function radarNewToday(now: Date): Promise<{ newToday: number } | null> {
  if (!(await isRadarEnabled())) return null;
  const [row] = await db
    .select({ value: count() })
    .from(radarItems)
    .where(and(eq(radarItems.status, "new"), gte(radarItems.fetchedAt, startOfRiyadhDay(now))));
  return { newToday: Number(row?.value) || 0 };
}

async function audioBulletinDraft(): Promise<{ awaiting: boolean; title: string | null }> {
  const state = await loadBulletinState();
  const draft = state.draft;
  const awaiting = Boolean(draft && draft.status === "draft");
  return { awaiting, title: awaiting ? draft?.title ?? null : null };
}

/** السقف الشهري العام المفعّل فقط؛ بلا سقف = لا بطاقة. */
async function globalAiSpend(): Promise<{ percent: number; spentUsd: number; limitUsd: number } | null> {
  const [global] = await db
    .select({ id: aiBudgets.id })
    .from(aiBudgets)
    .where(and(eq(aiBudgets.scope, "global"), eq(aiBudgets.isEnabled, true)))
    .limit(1);
  if (!global) return null;
  const budgets = await listBudgets();
  const budget = budgets.find((b) => b.scope === "global" && b.isEnabled);
  if (!budget) return null;
  const limitUsd = Number(budget.monthlyLimitUsd);
  const spentUsd = Number(budget.spentThisMonthUsd) || 0;
  const percent = spendPercent(spentUsd, limitUsd);
  if (percent === null) return null;
  return { percent, spentUsd: Math.round(spentUsd * 100) / 100, limitUsd };
}

export function disabledSidebarPulse(now: Date = new Date()): SidebarPulseResponse {
  return {
    enabled: false,
    pending: emptySidebarPending(),
    hasDecisionQueue: false,
    tasksOpen: 0,
    notificationsUnread: 0,
    radar: null,
    audioBulletin: null,
    aiSpend: null,
    generatedAt: now.toISOString(),
  };
}

async function computeSidebarPulse(userId: string, legacyRole: string | null, now: Date): Promise<SidebarPulseResponse> {
  // الصلاحيات تُحسب حيّة ثم تُحفظ 5 دقائق لكل عضو (resolveStaffCapabilitiesAndRoles يفرغ ذاكرة الصلاحيات).
  const { capabilities: caps, roles } = await withCache(`sidebar-pulse:caps:${userId}`, CAPS_TTL_MS, () =>
    resolveStaffCapabilitiesAndRoles(userId, legacyRole),
  );
  const isSystemAdmin = roles.some((role) => SYSTEM_ADMIN_ROLES.has(role))
    || (legacyRole ? SYSTEM_ADMIN_ROLES.has(legacyRole) : false);
  const skip = Promise.resolve(null);

  const [desk, canHolds, tasksOpen, radar, audio, aiSpend] = await Promise.all([
    guarded("desk", () => getStaffDeskCounts({ userId, capabilities: caps, includeAlerts: false, now })),
    guarded("holdsPermission", () => canApprovePublishHolds(userId)),
    guarded("tasks", () => countOpenTasks(userId)),
    isSystemAdmin ? guarded("radar", () => withCache("sidebar-pulse:radar", RADAR_TTL_MS, () => radarNewToday(now))) : skip,
    caps.canNews ? guarded("audio", () => withCache("sidebar-pulse:audio", AUDIO_TTL_MS, audioBulletinDraft)) : skip,
    caps.canSystemHealth ? guarded("aiSpend", () => withCache("sidebar-pulse:ai-spend", SPEND_TTL_MS, globalAiSpend)) : skip,
  ]);
  const holds = canHolds ? await guarded("holds", countPendingHolds) : null;

  return {
    enabled: true,
    pending: {
      reporters: desk?.news.reporters ?? 0,
      email: desk?.news.email ?? 0,
      opinion: desk?.opinionPending ?? 0,
      editRequests: desk?.news.editRequests ?? 0,
      social: desk?.inbox.social ?? 0,
      tickets: desk?.inbox.tickets ?? 0,
      holds: holds ?? 0,
    },
    hasDecisionQueue: Boolean(caps.canNews || caps.canOpinion?.view || caps.canSocial?.view || caps.canTickets || canHolds),
    tasksOpen: tasksOpen ?? 0,
    notificationsUnread: desk?.notifications.unreadCount ?? 0,
    radar,
    audioBulletin: audio,
    aiSpend,
    generatedAt: now.toISOString(),
  };
}

export async function getSidebarPulse(options: { userId: string; legacyRole?: string | null; now?: Date }): Promise<SidebarPulseResponse> {
  const now = options.now ?? new Date();
  if (!(await isSidebarPulseEnabled())) return disabledSidebarPulse(now);
  return withCache(`sidebar-pulse:user:${options.userId}`, SIDEBAR_PULSE_USER_TTL_MS, () =>
    computeSidebarPulse(options.userId, options.legacyRole ?? null, now),
  );
}
