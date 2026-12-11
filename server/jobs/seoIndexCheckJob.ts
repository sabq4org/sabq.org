import cron from "../leaderCron";
import { isSeoIndexChecksEnabled, runSeoIndexCheckTick } from "../services/seoIndexCheckService";

// سرعة الأرشفة: كل دقيقة على القائد فقط، تفحص الأخبار التي بلغت 10 دقائق أو ساعة منذ نشرها.
// الدورة لا ترمي، ولا تكرر فحص خبر لنفس الموعد. SEO_INDEX_CHECKS=off يوقفها.
export function startSeoIndexCheckJob() {
  if (!isSeoIndexChecksEnabled()) {
    console.log("[SeoIndexChecks] disabled (SEO_INDEX_CHECKS=off)");
    return;
  }
  cron.schedule("* * * * *", async () => {
    await runSeoIndexCheckTick();
  });
  console.log("[SeoIndexChecks] job started (every minute, leader only)");
}
