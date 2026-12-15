/**
 * إشعارات «ناشرو سبق»: كل دقيقة على القائد فقط، أخبار الوكالات المنشورة وما
 * دخل طابور قرارات سبق. منع التكرار في الخدمة (system_settings).
 * الإيقاف: PUBLISHERS_APP_PUSH=off.
 */
import cron, { type ScheduledTask } from "node-cron";
import { isLeader } from "../leaderElection";
import { isPublishersAppPushEnabled, runPublishersAppPush } from "../services/publishersAppPushService";

let task: ScheduledTask | null = null;

async function tick(): Promise<void> {
  if (!isPublishersAppPushEnabled() || !isLeader()) return;
  try {
    await runPublishersAppPush(new Date());
  } catch (error) {
    console.error("[PublishersAppPush Job] run failed:", error instanceof Error ? error.message : error);
  }
}

export function startPublishersAppPushJob(): void {
  if (task) return;
  if (!isPublishersAppPushEnabled()) {
    console.log("[PublishersAppPush Job] disabled (PUBLISHERS_APP_PUSH=off)");
    return;
  }
  task = cron.schedule("* * * * *", () => void tick());
  console.log("[PublishersAppPush Job] scheduled — every minute");
}

export function stopPublishersAppPushJob(): void {
  task?.stop();
  task = null;
}
