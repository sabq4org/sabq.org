import { describe, it, expect, afterEach, vi } from "vitest";
import {
  armSportsBootWarmup,
  finishSportsBootWarmup,
  resetSportsBootWarmupForTests,
  runSportsBootWarmup,
  sportsBootWarmupPending,
} from "../../server/services/sportsBootWarmup";

// 2026-12-12: each deploy routed readers to two cold replicas right after the
// first DB check; sports pages fanned out to API-Football, filled the minute
// limit and answered 502/503 (20 errors after the 18:11 deploy, ~495 after the
// 16:54 one mid-match). /health now stays 503 until the sports paths are warm
// or a cap passes. These tests pin that the gate always opens.

afterEach(() => {
  resetSportsBootWarmupForTests();
  delete process.env.SPORTS_BOOT_WARMUP_MAX_MS;
  vi.restoreAllMocks();
});

describe("sports boot warm-up gate", () => {
  it("is open before it is armed", () => {
    expect(sportsBootWarmupPending()).toBe(false);
  });

  it("holds /health while running and opens once finished", () => {
    armSportsBootWarmup(1_000);
    expect(sportsBootWarmupPending(1_500)).toBe(true);
    finishSportsBootWarmup();
    expect(sportsBootWarmupPending(1_600)).toBe(false);
  });

  it("always opens after the cap, even if the warm-up never runs", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    armSportsBootWarmup(0);
    expect(sportsBootWarmupPending(59_999)).toBe(true);
    expect(sportsBootWarmupPending(60_000)).toBe(false);
    expect(sportsBootWarmupPending(60_001)).toBe(false);
  });

  it("SPORTS_BOOT_WARMUP_MAX_MS=0 disables the gate", () => {
    process.env.SPORTS_BOOT_WARMUP_MAX_MS = "0";
    armSportsBootWarmup(0);
    expect(sportsBootWarmupPending(1)).toBe(false);
  });

  it("arming twice does not move the start of the cap", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    armSportsBootWarmup(0);
    armSportsBootWarmup(50_000);
    expect(sportsBootWarmupPending(60_000)).toBe(false);
  });
});

describe("runSportsBootWarmup", () => {
  it("requests the paths one at a time, then opens the gate", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    armSportsBootWarmup(Date.now());
    let inFlight = 0;
    let maxInFlight = 0;
    const seen: string[] = [];
    const warmed = await runSportsBootWarmup({
      paths: ["/a", "/b", "/c"],
      fetchStatus: async (path) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await Promise.resolve();
        seen.push(path);
        inFlight -= 1;
        return 200;
      },
    });
    expect(warmed).toBe(3);
    expect(seen).toEqual(["/a", "/b", "/c"]);
    expect(maxInFlight).toBe(1);
    expect(sportsBootWarmupPending()).toBe(false);
  });

  it("retries only the paths that failed (provider cool-down), after a pause", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    armSportsBootWarmup(Date.now());
    const calls: string[] = [];
    let bFails = 2;
    const sleep = vi.fn(async () => {});
    const warmed = await runSportsBootWarmup({
      paths: ["/a", "/b"],
      sleep,
      fetchStatus: async (path) => {
        calls.push(path);
        if (path === "/b" && bFails-- > 0) return 503;
        return 200;
      },
    });
    expect(warmed).toBe(2);
    expect(calls).toEqual(["/a", "/b", "/b", "/b"]);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it("stops the pass at provider backpressure and waits for Retry-After", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    armSportsBootWarmup(0);
    let clock = 0;
    const calls: string[] = [];
    const sleeps: number[] = [];
    let first = true;
    const warmed = await runSportsBootWarmup({
      paths: ["/a", "/b", "/c"],
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      fetchStatus: async (path) => {
        calls.push(path);
        if (path === "/a" && first) {
          first = false;
          return 503;
        }
        return 200;
      },
    });
    expect(warmed).toBe(3);
    expect(calls).toEqual(["/a", "/a", "/b", "/c"]);
    expect(sleeps).toEqual([15_000]);
  });

  it("uses the advertised Retry-After instead of retrying aggressively", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    armSportsBootWarmup(0);
    let clock = 0;
    const sleeps: number[] = [];
    await runSportsBootWarmup({
      paths: ["/a"],
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      fetchStatus: async () => ({ status: 503, retryAfterMs: 42_000 }),
    });
    expect(sleeps[0]).toBe(42_000);
  });

  it("never sleeps past the warm-up cap for a large Retry-After", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let clock = 0;
    armSportsBootWarmup(clock);
    const sleeps: number[] = [];
    await runSportsBootWarmup({
      paths: ["/a"],
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms);
        clock += ms;
      },
      fetchStatus: async () => ({ status: 503, retryAfterMs: 5 * 60_000 }),
    });
    expect(sleeps).toEqual([60_000]);
  });

  it("gives up at the cap and still opens the gate", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    let clock = 0;
    armSportsBootWarmup(clock);
    const warmed = await runSportsBootWarmup({
      paths: ["/a"],
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
      retryPauseMs: 20_000,
      fetchStatus: async () => {
        clock += 1_000;
        throw new Error("ECONNREFUSED");
      },
    });
    expect(warmed).toBe(0);
    expect(sportsBootWarmupPending(clock)).toBe(false);
  });
});
