/**
 * وظيفة رادار سبق للأخبار v2 — كل 5 دقائق على القائد فقط. المصادر لها فترات
 * خاصة بها داخل الدورة. متوقفة ما لم يُحفظ news_radar_enabled=true.
 */
import cron from "node-cron";
import { isLeader } from "../leaderElection";
import { CYCLE_BUSY, runNewsRadarCycle } from "../services/newsRadar/cycle";

let running = false;

async function tick(): Promise<void> {
  if (!isLeader() || running) return;
  running = true;
  try {
    const summary = await runNewsRadarCycle();
    if (summary && summary !== CYCLE_BUSY && (summary.newItems || summary.analyzed || summary.fetchErrors)) {
      console.log(
        `[NewsRadar Job] sources=${summary.sources} new=${summary.newItems} fresh=${summary.fresh} ` +
          `stories=${summary.newStories} analyzed=${summary.analyzed} cost=${summary.costUsd.toFixed(4)}USD ` +
          `errors=${summary.fetchErrors}${summary.capReached ? " CAP" : ""}`
      );
    }
  } catch (error) {
    console.error("[NewsRadar Job] cycle failed:", error);
  } finally {
    running = false;
  }
}

export function startNewsRadarJob(): void {
  cron.schedule("*/5 * * * *", () => void tick(), { timezone: "Asia/Riyadh" });
  console.log("[NewsRadar Job] scheduled — every 5 minutes (off until enabled from the dashboard)");
}
