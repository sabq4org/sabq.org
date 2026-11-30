/**
 * نبضة استوديو البوتات — كل دقيقة على القائد فقط.
 * تلتقط المهام المجدولة المستحقة بمطالبة ذرية (لا تشغيل مزدوج مع تعدد النسخ).
 * الإيقاف العام (agent_studio_paused) يوقف كل المجدول دون لمس البوتات.
 */
import cron from "node-cron";
import { isLeader } from "../leaderElection";

let isRunning = false;

async function tick() {
  if (!isLeader() || isRunning) return;
  isRunning = true;
  try {
    const { isStudioPaused, runDueAssignments } = await import("../services/agentStudio");
    if (await isStudioPaused()) return;
    const n = await runDueAssignments();
    if (n > 0) console.log(`[Agent Studio] ran ${n} scheduled task(s)`);
  } catch (err) {
    // الجداول غير منشأة بعد = صمت (الاستوديو غير مهيأ)
    const code = (err as { status?: number; code?: string })?.status;
    if (code !== 503) console.error("[Agent Studio] tick failed:", err);
  } finally {
    isRunning = false;
  }
}

export function startAgentStudioJob() {
  cron.schedule("0 * * * * *", tick);
  console.log("[Agent Studio] job started (every minute, leader-only ticks)");
}
