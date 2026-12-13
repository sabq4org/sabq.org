import cron from "../leaderCron";
import { listWeeklyReportRecipients } from "../services/sabqAdsService";
import { emailWeeklyReport } from "../services/sabqAdsNotify";

// «إعلانات سبق»: ملخص أسبوعي لكل معلن له إعلان عامل وبريد، كل أحد 9:00 بتوقيت الرياض، على القائد فقط.
export async function runSabqAdsWeeklyReport(): Promise<{ sent: number; total: number }> {
  const ads = await listWeeklyReportRecipients();
  let sent = 0;
  for (const ad of ads) {
    try {
      if (await emailWeeklyReport(ad)) sent += 1;
    } catch (err) {
      console.error("[SabqAdsWeekly] email failed", err);
    }
  }
  return { sent, total: ads.length };
}

export function startSabqAdsWeeklyReportJob() {
  cron.schedule(
    "0 9 * * 0",
    async () => {
      try {
        const r = await runSabqAdsWeeklyReport();
        console.log(`[SabqAdsWeekly] sent ${r.sent}/${r.total}`);
      } catch (err) {
        console.error("[SabqAdsWeekly] run failed", err);
      }
    },
    { timezone: "Asia/Riyadh" },
  );
  console.log("[SabqAdsWeekly] job started (Sundays 09:00 Riyadh, leader only)");
}
