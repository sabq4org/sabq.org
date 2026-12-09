/**
 * تذكيرات خطط التغطية في «تقويم سبق» (المرحلة 3). يوميًا 8:00 بتوقيت الرياض، على النسخة القائدة فقط.
 *
 * 1) قبل المناسبة بـ 7 و3 أيام ويوم: لكل مكلَّف بمهمة لم تُنجز (صندوق الإشعارات + «مكتب سبق»).
 *    كل تذكير يُسجَّل في coverage_tasks.reminders_sent فلا يتكرر، حتى مع إعادة التشغيل.
 * 2) مناسبة خلال 7 أيام بلا خطة: تنبيه واحد يجمعها لمدير المحتوى (أو مديري النظام إن لم يوجد)،
 *    مرة واحدة لكل مناسبة (coverage_plans.no_plan_alerted_at).
 */
import cron from "../leaderCron";
import { isLeader } from "../leaderElection";
import { storage } from "../storage";
import { daysBetween, formatGregorianAr, riyadhYmd, toYmd } from "@shared/occasionDates";
import { COVERAGE_TASK_TYPE_LABELS, dueReminderKey, isCoverageTaskType, reminderLeadText } from "@shared/coveragePlan";
import {
  listNoPlanAlertRecipients,
  listOccasionsMissingPlan,
  listOpenTasksForReminders,
  markNoPlanAlerted,
  markReminderSent,
} from "../services/coveragePlanService";
import { SABQ_DESK_BUNDLE_ID, sendPushToUserApp } from "../services/userAppPushService";

const LOG = "[CoverageReminders]";
const NOTIFICATION_TYPE = "calendar_coverage";

async function notify(userId: string, title: string, body: string, deeplink: string, metadata: Record<string, unknown>) {
  try {
    await storage.createNotification({ userId, type: NOTIFICATION_TYPE, title, body, deeplink, metadata });
  } catch (err) {
    console.error(`${LOG} inbox failed`, err);
  }
  try {
    await sendPushToUserApp(userId, SABQ_DESK_BUNDLE_ID, {
      title,
      body,
      type: NOTIFICATION_TYPE,
      deeplink: "sabqdesk://notifications",
      collapseId: String(metadata.collapseId ?? `coverage-${userId}`),
    });
  } catch (err) {
    console.error(`${LOG} desk push failed`, err);
  }
}

export async function sendTaskReminders(now = new Date()): Promise<number> {
  const today = riyadhYmd(now);
  const rows = await listOpenTasksForReminders(today);
  let sent = 0;
  for (const { task, plan } of rows) {
    const occurrence = toYmd(String(plan.occurrenceDate));
    if (!occurrence || !task.assigneeId) continue;
    const key = dueReminderKey(task, occurrence, today);
    if (!key) continue;
    const left = daysBetween(today, occurrence);
    const due = toYmd(String(task.dueDate));
    const typeLabel = isCoverageTaskType(task.taskType) ? COVERAGE_TASK_TYPE_LABELS[task.taskType] : "مهمة";
    const title = `${reminderLeadText(left)}: ${plan.occasionTitle}`;
    const body = `مهمتك «${task.title}» (${typeLabel}) تُسلَّم ${due ? formatGregorianAr(due, { weekday: true }) : "قبل المناسبة"}.`;
    // يُسجَّل قبل الإرسال: الأفضل تذكير فائت على تذكير مكرر لو تعطل الإرسال في منتصفه.
    await markReminderSent(task.id, key, now);
    await notify(task.assigneeId, title, body, "/dashboard/calendar", {
      coverageTaskId: task.id,
      planId: plan.id,
      reminder: key,
      collapseId: `coverage-task-${task.id}`,
    });
    sent++;
  }
  return sent;
}

export async function sendNoPlanAlerts(now = new Date()): Promise<number> {
  const today = riyadhYmd(now);
  const missing = await listOccasionsMissingPlan(today);
  if (missing.length === 0) return 0;
  const recipients = await listNoPlanAlertRecipients();
  for (const occasion of missing) await markNoPlanAlerted(occasion, now);
  if (recipients.length === 0) {
    console.warn(`${LOG} ${missing.length} occasions without plan, but no content manager/admin to alert`);
    return 0;
  }
  const first = missing[0];
  const firstDate = toYmd(first.date);
  const title =
    missing.length === 1
      ? `${first.title} ${reminderLeadText(firstDate ? daysBetween(today, firstDate) : 7)} بلا خطة تغطية`
      : `${missing.length} مناسبات خلال أسبوع بلا خطة تغطية`;
  const body =
    missing
      .slice(0, 5)
      .map((o) => {
        const d = toYmd(o.date);
        return `${o.title}${d ? ` (${formatGregorianAr(d)})` : ""}`;
      })
      .join("، ") + (missing.length > 5 ? ` و${missing.length - 5} غيرها` : "") + ". أنشئ خطة أو علّمها «لا تغطية هذا العام».";
  for (const userId of recipients) {
    await notify(userId, title, body, "/dashboard/calendar", { kind: "no_plan", count: missing.length, collapseId: `coverage-no-plan-${userId}` });
  }
  return missing.length;
}

export async function runCoverageReminders(now = new Date()) {
  try {
    const reminders = await sendTaskReminders(now);
    const noPlan = await sendNoPlanAlerts(now);
    console.log(`${LOG} done: ${reminders} task reminders, ${noPlan} occasions without plan`);
  } catch (error) {
    console.error(`${LOG} run failed`, error);
  }
}

export function startCoverageRemindersJob() {
  cron.schedule("0 8 * * *", () => runCoverageReminders(), { timezone: "Asia/Riyadh" });
  // بعد إعادة تشغيل بعد الثامنة: لحاق بتذكيرات اليوم (التسجيل يمنع التكرار).
  setTimeout(() => {
    const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: "Asia/Riyadh" }).format(new Date()));
    if (isLeader() && hour >= 8 && hour < 22) void runCoverageReminders();
  }, 90_000);
  console.log(`${LOG} scheduled daily at 08:00 Asia/Riyadh`);
}
