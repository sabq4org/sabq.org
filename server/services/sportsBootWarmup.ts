/**
 * تسخين صفحات الرياضة قبل أن تستقبل النسخة الجديدة الترافيك (2026-12-12).
 *
 * كل نشر يبدأ بنسختين جديدتين كاشهما فارغ. Render يحوّل لهما الترافيك فور نجاح
 * /health (بعد أول اتصال بالقاعدة)، فتصل طلبات القرّاء إلى صفحات الرياضة قبل
 * أن يُملأ أي مفتاح، وتنطلق مروحة نداءات API-Football (compmeta لعشرات
 * الدوريات، overview، standings...) من نسختين جديدتين بينما القديمتان ما زالتا
 * تعملان على المفتاح نفسه. يمتلئ حدّ الدقيقة خلال ثوانٍ، ولا نسخة سليمة في
 * الذاكرة بعد (#2450)، فيرد كل شيء 502/503. نشر 18:11 UTC: 20 خطأ في دقيقتين،
 * ونشر 16:54 أثناء مباراة النصر والشباب: ~495 خطأ.
 *
 * الحل: /health يبقى 503 «starting» حتى تُطلب أهم مسارات الرياضة محليًا واحدًا
 * تلو الآخر، أو حتى يمضي SPORTS_BOOT_WARMUP_MAX_MS (60 ثانية) — أيهما أسبق.
 * خلال ذلك تستمر النسختان القديمتان (كاشهما دافئ) في الخدمة. الحارس يفتح
 * دائمًا بعد السقف حتى لو علق التسخين أو لم يبدأ أصلًا، فلا يعطّل النشر.
 */

const DEFAULT_MAX_MS = 60_000;
const DEFAULT_PER_REQUEST_TIMEOUT_MS = 10_000;
const DEFAULT_RETRY_PAUSE_MS = 3_000;
const DEFAULT_PROVIDER_COOLDOWN_MS = 15_000;

/** المسارات التي رجعت 502/503 بعد نشري 12 ديسمبر — مرتبة بأثرها على القرّاء. */
export const SPORTS_BOOT_WARMUP_PATHS: readonly string[] = [
  "/api/sports/summary?lang=ar",
  "/api/sports/today?lang=ar",
  // رأس الصفحة الرئيسية يطلب نسختي resilient، ولهما لقطة مستقلة في الذاكرة
  // (todayHomeSnapshot/homeSnapshot). بعد نشر 13 ديسمبر كانتا الأخطاء الستة الوحيدة.
  "/api/sports/today?resilient=1&lang=ar",
  "/api/kings-cup/overview?resilient=1&lang=ar",
  "/api/sports/live?lang=ar",
  "/api/sports/pro-league/standings?lang=ar",
  "/api/sports/pro-league/matches?lang=ar",
  "/api/kings-cup/overview?lang=ar",
  "/api/asian-cup/overview?lang=ar",
  "/api/world-cup/overview",
];

function envMs(name: string, fallback: number): number {
  const raw = (process.env[name] || "").trim();
  if (raw === "") return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

type State = "idle" | "running" | "done";

let state: State = "idle";
let armedAt = 0;
let maxMs = DEFAULT_MAX_MS;

/**
 * يُستدعى مبكرًا في الإقلاع (قبل أن يُرى /health ناجحًا) حتى لا تمر نافذة يصل
 * فيها الترافيك قبل بدء التسخين. SPORTS_BOOT_WARMUP_MAX_MS=0 يعطّل الحارس.
 */
export function armSportsBootWarmup(now: number = Date.now()): void {
  if (state !== "idle") return;
  maxMs = envMs("SPORTS_BOOT_WARMUP_MAX_MS", DEFAULT_MAX_MS);
  if (maxMs === 0) {
    state = "done";
    return;
  }
  state = "running";
  armedAt = now;
}

/** true ما دام التسخين جاريًا ولم يمضِ السقف منذ التسليح. */
export function sportsBootWarmupPending(now: number = Date.now()): boolean {
  if (state !== "running") return false;
  if (now - armedAt >= maxMs) {
    state = "done";
    console.warn(`[Sports Warmup] cap ${maxMs}ms reached — opening /health before warm-up finished`);
    return false;
  }
  return true;
}

export function finishSportsBootWarmup(): void {
  state = "done";
}

/** للاختبارات فقط. */
export function resetSportsBootWarmupForTests(): void {
  state = "idle";
  armedAt = 0;
  maxMs = DEFAULT_MAX_MS;
}

export interface SportsBootWarmupOptions {
  /** يطلب المسار محليًا ويعيد رمز HTTP (أو يرمي عند فشل الشبكة/المهلة). */
  fetchStatus: (path: string, timeoutMs: number) => Promise<number | SportsWarmupResponse>;
  paths?: readonly string[];
  /** كم ينتظر قبل جولة إعادة للمسارات التي لم تنجح (تهدئة المزوّد 15 ثانية). */
  retryPauseMs?: number;
  perRequestTimeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface SportsWarmupResponse {
  status: number;
  /** Retry-After من المزود/المسار، بالميلي ثانية. */
  retryAfterMs?: number;
}

function providerCooldownMs(response: SportsWarmupResponse): number {
  if (response.retryAfterMs != null && Number.isFinite(response.retryAfterMs)) {
    return Math.max(0, response.retryAfterMs);
  }
  return DEFAULT_PROVIDER_COOLDOWN_MS;
}

/**
 * يطلب المسارات واحدًا تلو الآخر (لا موجة متوازية تملأ حدّ الدقيقة)، ويعيد
 * المحاولة على ما لم يرجع 2xx حتى ينجح الكل أو يمضي السقف. يعيد عدد الناجحة.
 */
export async function runSportsBootWarmup(options: SportsBootWarmupOptions): Promise<number> {
  const paths = options.paths ?? SPORTS_BOOT_WARMUP_PATHS;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const retryPauseMs = options.retryPauseMs ?? DEFAULT_RETRY_PAUSE_MS;
  const perRequestTimeoutMs = options.perRequestTimeoutMs ?? DEFAULT_PER_REQUEST_TIMEOUT_MS;
  const startedAt = now();
  let pending = [...paths];
  const warmed: string[] = [];

  try {
    while (pending.length > 0 && sportsBootWarmupPending(now())) {
      const failed: string[] = [];
      let providerPaused = false;
      for (let index = 0; index < pending.length; index += 1) {
        const path = pending[index];
        if (!sportsBootWarmupPending(now())) {
          failed.push(path);
          continue;
        }
        let response: SportsWarmupResponse = { status: 0 };
        try {
          const result = await options.fetchStatus(path, perRequestTimeoutMs);
          response = typeof result === "number" ? { status: result } : result;
        } catch {
          response = { status: 0 };
        }
        if (response.status >= 200 && response.status < 300) {
          warmed.push(path);
          continue;
        }
        failed.push(path);

        // 502/503 here is usually the API-Football guard opening during the
        // same boot burst. Stop the pass immediately; continuing to hammer the
        // remaining paths only consumes more provider quota. The next pass
        // waits for Retry-After (or the provider's normal 15s cooldown).
        if (response.status === 502 || response.status === 503) {
          for (const remaining of pending.slice(index + 1)) failed.push(remaining);
          const cooldown = providerCooldownMs(response);
          if (cooldown > 0 && sportsBootWarmupPending(now())) {
            providerPaused = true;
            const remainingBeforeCap = Math.max(0, maxMs - (now() - armedAt));
            await sleep(Math.min(cooldown, remainingBeforeCap));
          }
          break;
        }
      }
      pending = failed;
      if (pending.length > 0 && sportsBootWarmupPending(now()) && !providerPaused) await sleep(retryPauseMs);
    }
  } finally {
    finishSportsBootWarmup();
  }

  const tookMs = now() - startedAt;
  if (pending.length === 0) {
    console.log(`[Sports Warmup] ✅ ${warmed.length} sports paths warm in ${tookMs}ms — /health open`);
  } else {
    console.warn(
      `[Sports Warmup] ⚠️ ${warmed.length}/${paths.length} warm after ${tookMs}ms; still cold: ${pending.join(", ")}`,
    );
  }
  return warmed.length;
}
