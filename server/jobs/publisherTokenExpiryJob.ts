import cron from "../leaderCron";
import { runPublisherTokenExpiryAlertsTick } from "../services/publisherTokenExpiryAlertsService";

// تنبيه انتهاء توكنات نشر سبق: يوميًا 9:00 بتوقيت الرياض على القائد فقط. الدورة لا ترمي.
export function startPublisherTokenExpiryJob() {
  cron.schedule("0 9 * * *", async () => {
    await runPublisherTokenExpiryAlertsTick();
  }, { timezone: "Asia/Riyadh" });
  console.log("[PublisherTokenExpiry] job started (daily 09:00 Riyadh, leader only)");
}
