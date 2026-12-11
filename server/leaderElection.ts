import { isShuttingDown, registerShutdownHook } from "./shutdown";
import { getLeaderLockPool } from "./db";
import { getRedisClient, isRedisConfigured } from "./redis";

// مفتاح جديد (كان 12345): القفل القديم أُخذ عبر نقطة `-pooler` فبقي عالقًا على
// اتصال خلفي مشترك في PgBouncer (شوهد 2026-12-11 على جلسة pgbouncer عمرها
// أكثر من نصف ساعة بلا قائد حي). مفتاح جديد يجنّب الاتصال المباشر ذلك القفل.
const LEADER_LOCK_ID = 720_261_211;
const LEASE_KEY = "sabq:leader:lease";
// صلاحية الـlease — أكبر من دورة الانتخاب (60ث في index.ts) بهامش مريح؛ موت
// القائد فجأة = استلام تلقائي خلال ≤ TTL + دورة (~3-4 دقائق كأسوأ حالة).
const LEASE_TTL_MS = 150_000;

// ── لماذا lease عبر Redis بدل القفل الاستشاري؟ ─────────────────────────────
// القفل الاستشاري في Postgres مرتبط بجلسة، واتصالات الإنتاج تمر عبر مجمّع
// Neon: موت الحاوية القديمة (بلا SIGTERM نظيف) لا يحرّر القفل لأن جلسة المجمّع
// الخلفية تبقى حيّة وتخلّده → الـpod الجديد «تابع» للأبد فتموت أعمال الدفع
// (Live Activity/التنبيهات/cron) بينما الـAPI يعمل — فخ إنتاجي موثّق تكرر
// بعد النشرات. الـlease بصلاحية زمنية يتعافى ذاتيًّا مهما حدث: انتهاء TTL
// يعني انتقال القيادة تلقائيًّا.
//
// بلا REDIS_URL (وهو حال الإنتاج على Render حتى 2026-12-11) نستعمل القفل
// الاستشاري على جلسة محجوزة حصريًّا من بركة مستقلة **مباشرة** (getLeaderLockPool،
// بلا `-pooler`). عبر الـpooler كان القفل يعلق على اتصال PgBouncer مشترك:
// التحرير يذهب لاتصال آخر فيفشل بصمت، والقيادة بعد كل نشر تنتظر حتى يصادف
// طلب `pg_try_advisory_lock` ذلك الاتصال (~10 دقائق)، وقد يصادفه pod-ان
// فيصير كلاهما قائدًا (قفل الجلسة قابل لإعادة الدخول) وتعمل المهام مرتين.

type LeaderClient = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }>;
  release: (destroy?: boolean) => void;
  on: (event: string, cb: (...args: any[]) => void) => void;
};

let _client: LeaderClient | null = null;
let _isLeader = false;
let leaseValidUntil = 0;
let _mode: "lease" | "advisory" | null = null;
const _podId = `${process.pid}-${Date.now()}`;
let _leaderCheckInterval: ReturnType<typeof setInterval> | null = null;
let _onBecomeLeaderCallback: (() => void | Promise<void>) | null = null;
let _electionInFlight = false;

export function isLeader(): boolean {
  return !isShuttingDown() && _isLeader && (_mode !== "lease" || Date.now() < leaseValidUntil);
}

export function getPodId(): string {
  return _podId;
}

/** آلية القيادة الفعّالة — للتشخيص في /health. */
export function getLeaderMode(): string | null {
  return _mode;
}

/**
 * Register a callback to be called when this pod becomes the leader
 * This is used to start background workers on failover
 */
export function onBecomeLeader(callback: () => void | Promise<void>): void {
  _onBecomeLeaderCallback = callback;
}

/** تنازل عن القيادة وإتلاف جلسة القفل الاستشاري إن وُجدت. */
function demote(): void {
  _isLeader = false;
  if (_client) {
    try {
      _client.release(true); // إتلاف الاتصال — لا نعيد للمسبح اتصالًا بقفل عالق
    } catch {}
    _client = null;
  }
}

export async function tryBecomeLeader(): Promise<boolean> {
  if (isShuttingDown()) return false;
  if (_isLeader) return true;

  const redis = getRedisClient();
  if (redis) {
    _mode = "lease";
    try {
      const startedAt = Date.now();
      const acquired = await redis.setLock(LEASE_KEY, _podId, LEASE_TTL_MS);
      if (acquired === "OK") {
        leaseValidUntil = startedAt + LEASE_TTL_MS;
        _isLeader = true;
        console.log(`[Leader Election] 👑 Pod (${_podId}) acquired leader LEASE - now the LEADER`);
        console.log(`[Leader Election] 📋 Background jobs will run on this pod`);
        return true;
      }
      _isLeader = false;
      return false;
    } catch (error) {
      console.error(`[Leader Election] ❌ Lease acquire failed:`, error);
      _isLeader = false;
      return false;
    }
  }

  // REDIS_URL مضبوط لكن الاتصال منقطع الآن: لا قيادة. النزول إلى القفل
  // الاستشاري هنا كان يصنع قائدين — هذه النسخة بالقفل والأخرى بالـlease —
  // فتعمل المهام المجدولة مرتين. نعيد المحاولة في النبضة التالية بعد عودة Redis.
  if (isRedisConfigured()) {
    _mode = "lease";
    _isLeader = false;
    return false;
  }

  // احتياط التطوير (بلا REDIS_URL أصلًا): قفل استشاري على جلسة محجوزة حصريًّا.
  _mode = "advisory";
  try {
    const client = (await getLeaderLockPool().connect()) as LeaderClient;
    const result = await client.query("SELECT pg_try_advisory_lock($1) as locked", [LEADER_LOCK_ID]);
    const gotLock = result.rows[0]?.locked === true;

    if (gotLock) {
      _client = client;
      _isLeader = true;
      client.on("error", () => {
        console.warn(`[Leader Election] ⚠️ Leader lock session error — demoting pod (${_podId})`);
        demote();
      });
      client.on("end", () => {
        if (_isLeader) {
          console.warn(`[Leader Election] ⚠️ Leader lock session closed — demoting pod (${_podId})`);
          demote();
        }
      });
      console.log(`[Leader Election] 👑 This pod (${_podId}) acquired leader lock - now the LEADER`);
      console.log(`[Leader Election] 📋 Background jobs will run on this pod`);
      return true;
    }

    client.release();
    _isLeader = false;
    console.log(`[Leader Election] ⏳ Pod (${_podId}) could not acquire leader lock - another pod is the leader`);
    return false;
  } catch (error) {
    console.error(`[Leader Election] ❌ Error trying to become leader:`, error);
    demote();
    return false;
  }
}

/** نبض القائد: يجدّد الـlease (أو يتحقق من حياة جلسة القفل) — أي فشل = تنازل. */
async function verifyLeadership(): Promise<void> {
  if (_mode === "lease") {
    const redis = getRedisClient();
    if (!redis) {
      demote();
      return;
    }
    try {
      const startedAt = Date.now();
      if (await redis.renewLock(LEASE_KEY, _podId, LEASE_TTL_MS) !== 1) {
        demote();
        return;
      }
      leaseValidUntil = startedAt + LEASE_TTL_MS;
    } catch {
      console.warn(`[Leader Election] ⚠️ Lease renewal failed — demoting pod (${_podId})`);
      demote();
    }
    return;
  }

  if (!_client) {
    demote();
    return;
  }
  try {
    // ليس SELECT 1 فقط: نتأكد أن جلستنا نفسها ما زالت تمسك القفل.
    const result = await _client.query(
      "SELECT EXISTS (SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND granted AND pid = pg_backend_pid() AND classid = 0 AND objid = $1 AND objsubid = 1) AS held",
      [LEADER_LOCK_ID],
    );
    if (result.rows[0]?.held !== true) {
      console.warn(`[Leader Election] ⚠️ Leader lock no longer held by this session — demoting pod (${_podId})`);
      demote();
    }
  } catch {
    console.warn(`[Leader Election] ⚠️ Leader heartbeat failed — demoting pod (${_podId})`);
    demote();
  }
}

// Start periodic leader check: heartbeat/renewal while leader, re-election while follower.
export function startLeaderElectionLoop(intervalMs: number = 30000): void {
  if (_leaderCheckInterval) return;

  _leaderCheckInterval = setInterval(async () => {
    if (_electionInFlight) return;

    _electionInFlight = true;
    try {
      if (_isLeader) {
        await verifyLeadership();
        return;
      }
      const becameLeader = await tryBecomeLeader();
      if (becameLeader) {
        console.log(`[Leader Election] Failover: Pod (${_podId}) took over as leader`);
        if (_onBecomeLeaderCallback) {
          console.log(`[Leader Election] Starting background workers after failover...`);
          try {
            await _onBecomeLeaderCallback();
            console.log(`[Leader Election] Background workers started successfully after failover`);
          } catch (error) {
            console.error(`[Leader Election] Error starting background workers after failover:`, error);
          }
        }
      }
    } finally {
      _electionInFlight = false;
    }
  }, intervalMs);

  console.log(`[Leader Election] Started leader election loop (every ${intervalMs / 1000}s)`);
}

export async function releaseLeadership(): Promise<void> {
  if (!_isLeader) {
    demote();
    return;
  }
  if (_mode === "lease") {
    try {
      const redis = getRedisClient();
      if (redis && await redis.releaseLock(LEASE_KEY, _podId) === 1) {
        console.log(`[Leader Election] 🔓 Released leader lease`);
      }
    } catch (error) {
      console.error(`[Leader Election] ❌ Failed to release leader lease:`, error);
    }
    demote();
    return;
  }
  try {
    if (_client) {
      const result = await _client.query("SELECT pg_advisory_unlock($1) AS unlocked", [LEADER_LOCK_ID]);
      if (result.rows[0]?.unlocked === true) {
        console.log(`[Leader Election] 🔓 Released leader lock`);
      } else {
        // إتلاف الجلسة في demote() يحرر القفل على أي حال على الاتصال المباشر.
        console.warn(`[Leader Election] ⚠️ Unlock returned false — session will be destroyed to free the lock`);
      }
    }
  } catch (error) {
    console.error(`[Leader Election] ❌ Failed to release leader lock:`, error);
  }
  demote();
}

registerShutdownHook("leader-lease", releaseLeadership, "release");
