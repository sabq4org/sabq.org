import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  redis: { setLock: vi.fn(), renewLock: vi.fn(), releaseLock: vi.fn() },
  connected: true,
  configured: true,
  connect: vi.fn(),
}));
vi.mock("../../server/db", () => ({ getLeaderLockPool: () => ({ connect: mocks.connect }) }));
vi.mock("../../server/redis", () => ({
  getRedisClient: () => (mocks.connected ? mocks.redis : null),
  isRedisConfigured: () => mocks.configured,
}));
afterEach(() => {
  vi.useRealTimers(); vi.clearAllMocks(); vi.resetModules();
  mocks.connected = true; mocks.configured = true;
});
describe("leader lease fencing", () => {
  it("expires locally even before the next Redis heartbeat", async () => {
    vi.useFakeTimers(); mocks.redis.setLock.mockResolvedValue("OK");
    const leader = await import("../../server/leaderElection");
    await leader.tryBecomeLeader(); expect(leader.isLeader()).toBe(true);
    vi.advanceTimersByTime(150001); expect(leader.isLeader()).toBe(false);
  });
  it("demotes on failed atomic renewal", async () => {
    vi.useFakeTimers(); mocks.redis.setLock.mockResolvedValue("OK"); mocks.redis.renewLock.mockResolvedValue(0);
    const leader = await import("../../server/leaderElection");
    await leader.tryBecomeLeader(); leader.startLeaderElectionLoop(30000);
    await vi.advanceTimersByTimeAsync(30000);
    expect(leader.isLeader()).toBe(false); expect(mocks.redis.renewLock).toHaveBeenCalledOnce();
  });
  it("releases with the owner value in a single Redis operation", async () => {
    mocks.redis.setLock.mockResolvedValue("OK"); mocks.redis.releaseLock.mockResolvedValue(1);
    const leader = await import("../../server/leaderElection");
    await leader.tryBecomeLeader(); await leader.releaseLeadership();
    expect(mocks.redis.releaseLock).toHaveBeenCalledWith("sabq:leader:lease", leader.getPodId());
    expect(leader.isLeader()).toBe(false);
  });
});

// تدقيق 2026-11-10: انقطاع Redis كان يُنزل الانتخاب إلى القفل الاستشاري، فتصير
// هذه النسخة قائدة بالقفل والأخرى قائدة بالـlease وتعمل المهام مرتين.
describe("Redis configured but disconnected", () => {
  it("does not fall back to the advisory lock", async () => {
    mocks.connected = false;
    const leader = await import("../../server/leaderElection");
    expect(await leader.tryBecomeLeader()).toBe(false);
    expect(leader.isLeader()).toBe(false);
    expect(mocks.connect).not.toHaveBeenCalled();
  });

  it("a lease leader that loses Redis demotes and stays demoted until Redis is back", async () => {
    vi.useFakeTimers(); mocks.redis.setLock.mockResolvedValue("OK");
    const leader = await import("../../server/leaderElection");
    await leader.tryBecomeLeader(); leader.startLeaderElectionLoop(30000);
    mocks.connected = false;
    await vi.advanceTimersByTimeAsync(90000);
    expect(leader.isLeader()).toBe(false);
    expect(mocks.connect).not.toHaveBeenCalled();
    mocks.connected = true;
    await vi.advanceTimersByTimeAsync(30000);
    expect(leader.isLeader()).toBe(true);
    await leader.releaseLeadership();
  });

  it("still uses the advisory lock when REDIS_URL is not set at all (local dev)", async () => {
    mocks.connected = false; mocks.configured = false;
    const client = { query: vi.fn().mockResolvedValue({ rows: [{ locked: true }] }), on: vi.fn(), release: vi.fn() };
    mocks.connect.mockResolvedValue(client);
    const leader = await import("../../server/leaderElection");
    expect(await leader.tryBecomeLeader()).toBe(true);
    expect(mocks.connect).toHaveBeenCalledOnce();
  });
});

// حادثة 2026-12-11: القفل الاستشاري عبر `-pooler` علق على اتصال PgBouncer مشترك.
describe("advisory lock on a dedicated direct session", () => {
  function advisoryClient(held: boolean) {
    return {
      query: vi.fn(async (sql: string) => {
        if (sql.includes("pg_try_advisory_lock")) return { rows: [{ locked: true }] };
        if (sql.includes("pg_locks")) return { rows: [{ held }] };
        if (sql.includes("pg_advisory_unlock")) return { rows: [{ unlocked: true }] };
        return { rows: [] };
      }),
      on: vi.fn(),
      release: vi.fn(),
    };
  }

  it("demotes when its own session no longer holds the lock", async () => {
    vi.useFakeTimers(); mocks.connected = false; mocks.configured = false;
    const client = advisoryClient(false);
    mocks.connect.mockResolvedValue(client);
    const leader = await import("../../server/leaderElection");
    expect(await leader.tryBecomeLeader()).toBe(true);
    leader.startLeaderElectionLoop(30000);
    await vi.advanceTimersByTimeAsync(30000);
    expect(leader.isLeader()).toBe(false);
    expect(client.release).toHaveBeenCalledWith(true);
  });

  it("stays leader while the lock is held, and destroys the session on release", async () => {
    vi.useFakeTimers(); mocks.connected = false; mocks.configured = false;
    const client = advisoryClient(true);
    mocks.connect.mockResolvedValue(client);
    const leader = await import("../../server/leaderElection");
    await leader.tryBecomeLeader(); leader.startLeaderElectionLoop(30000);
    await vi.advanceTimersByTimeAsync(30000);
    expect(leader.isLeader()).toBe(true);
    await leader.releaseLeadership();
    expect(client.query).toHaveBeenCalledWith(expect.stringContaining("pg_advisory_unlock"), [expect.any(Number)]);
    expect(client.release).toHaveBeenCalledWith(true);
    expect(leader.isLeader()).toBe(false);
  });
});
