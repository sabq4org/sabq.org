import { describe, it, expect, vi, afterEach } from "vitest";
import {
  StaleWhileRevalidateCache,
  isProviderThrottleError,
  withSWR,
} from "../../server/memoryCache";

// 2026-12-12: during Al-Nassr x Al-Shabab and the Meta crawler run on player
// pages, API-Football's per-minute limit filled. Keys whose stale window had
// just ended were deleted on read, their refetch was refused at once, and the
// route answered 502/503 in 2-4 ms although the previous copy had been in
// memory seconds earlier. These tests pin the «last good» contract: it is
// served only when the provider refuses the refetch for rate limiting.

afterEach(() => {
  vi.useRealTimers();
});

function backpressureError(message = "[SaudiLeague] API-Football rate-limited — cooling down, skipped fixtures") {
  const err = new Error(message);
  err.name = "ApiFootballBackpressureError";
  return err;
}

let seq = 0;
const uniqueKey = (label: string) => `test:last-good:${label}:${Date.now()}:${seq++}`;

describe("isProviderThrottleError", () => {
  it("matches API-Football backpressure by name and any provider HTTP 429", () => {
    expect(isProviderThrottleError(backpressureError())).toBe(true);
    expect(isProviderThrottleError(new Error("[SportMonks] HTTP 429 for /v3/football/fixtures/date/2026-12-12"))).toBe(true);
  });

  it("does not match other failures", () => {
    expect(isProviderThrottleError(new Error("[SaudiLeague] API-Football HTTP 500 for fixtures"))).toBe(false);
    expect(isProviderThrottleError(new Error("[SportMonks] HTTP 403 for /v3/football/fixtures/1"))).toBe(false);
    expect(isProviderThrottleError(new Error("[Cache] fetch wait exceeded 20000ms for k"))).toBe(false);
    expect(isProviderThrottleError("HTTP 429")).toBe(false);
    expect(isProviderThrottleError(null)).toBe(false);
  });
});

describe("StaleWhileRevalidateCache — last good copy", () => {
  it("an expired entry is a miss for normal reads but stays as last good", () => {
    vi.useFakeTimers();
    const swr = new StaleWhileRevalidateCache(10);
    swr.set("k", "v1", 1_000, 1_000);
    vi.advanceTimersByTime(5_000); // past ttl + swr
    expect(swr.get("k").data).toBeNull();
    expect(swr.getLastGood<string>("k")?.data).toBe("v1");
  });

  it("drops the last good copy after the grace window (6 h by default)", () => {
    vi.useFakeTimers();
    const swr = new StaleWhileRevalidateCache(10);
    swr.set("k", "v1", 1_000, 1_000);
    vi.advanceTimersByTime(2_000 + 6 * 60 * 60_000 + 1);
    expect(swr.get("k").data).toBeNull();
    expect(swr.getLastGood("k")).toBeNull();
  });

  it("evicting an expired copy for space keeps that key's running refetch", () => {
    vi.useFakeTimers();
    const swr = new StaleWhileRevalidateCache(2);
    swr.set("expired", "v1", 1_000, 1_000);
    swr.set("live", "v2", 60_000, 60_000);
    vi.advanceTimersByTime(5_000);
    expect(swr.get("expired").data).toBeNull();
    const pending = new Promise<string>(() => {});
    swr.markRefreshing("expired");
    swr.trackInflight("expired", pending);

    swr.set("other", "v3", 60_000, 60_000); // cap hit → expired copy evicted

    expect(swr.getLastGood("expired")).toBeNull();
    expect(swr.getInflight("expired")).toBe(pending);
    expect(swr.isRefreshing("expired")).toBe(true);
  });

  it("invalidation removes the last good copy too", () => {
    const swr = new StaleWhileRevalidateCache(10);
    swr.set("spl:live:1", "v1", 1_000, 1_000);
    swr.invalidateByPrefix("spl:live:");
    expect(swr.getLastGood("spl:live:1")).toBeNull();
  });
});

describe("withSWR — serves last good copy when the provider throttles", () => {
  it("returns the expired copy instead of throwing on API-Football backpressure", async () => {
    vi.useFakeTimers();
    const key = uniqueKey("backpressure");
    await withSWR(key, 1_000, 1_000, async () => "v1");
    vi.advanceTimersByTime(5_000); // fully expired

    const fetcher = vi.fn(async () => {
      throw backpressureError();
    });
    await expect(withSWR(key, 1_000, 1_000, fetcher)).resolves.toBe("v1");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("returns the expired copy on a provider HTTP 429 (SportMonks)", async () => {
    vi.useFakeTimers();
    const key = uniqueKey("sportmonks");
    await withSWR(key, 1_000, 1_000, async () => ({ facts: 3 }));
    vi.advanceTimersByTime(5_000);

    await expect(
      withSWR(key, 1_000, 1_000, async () => {
        throw new Error("[SportMonks] HTTP 429 for /v3/football/fixtures/date/2026-12-12");
      }),
    ).resolves.toEqual({ facts: 3 });
  });

  it("every concurrent waiter on the same refused fetch gets the last good copy", async () => {
    vi.useFakeTimers();
    const key = uniqueKey("concurrent");
    await withSWR(key, 1_000, 1_000, async () => "v1");
    vi.advanceTimersByTime(5_000);

    let reject!: (err: Error) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<string>((_, r) => {
          reject = r;
        }),
    );
    const p1 = withSWR(key, 1_000, 1_000, fetcher);
    const p2 = withSWR(key, 1_000, 1_000, fetcher);
    reject(backpressureError());
    await expect(p1).resolves.toBe("v1");
    await expect(p2).resolves.toBe("v1");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("a successful refetch replaces the copy as before", async () => {
    vi.useFakeTimers();
    const key = uniqueKey("recover");
    await withSWR(key, 1_000, 1_000, async () => "v1");
    vi.advanceTimersByTime(5_000);
    await expect(withSWR(key, 1_000, 1_000, async () => "v2")).resolves.toBe("v2");
    await expect(withSWR(key, 1_000, 1_000, async () => "v3")).resolves.toBe("v2");
  });

  it("other failures still reject even when a last good copy exists", async () => {
    vi.useFakeTimers();
    const key = uniqueKey("other-error");
    await withSWR(key, 1_000, 1_000, async () => "v1");
    vi.advanceTimersByTime(5_000);

    await expect(
      withSWR(key, 1_000, 1_000, async () => {
        throw new Error("[SaudiLeague] API-Football HTTP 500 for fixtures");
      }),
    ).rejects.toThrow("HTTP 500");
  });

  it("a cold key with nothing in memory still rejects on backpressure", async () => {
    const key = uniqueKey("cold");
    await expect(
      withSWR(key, 1_000, 1_000, async () => {
        throw backpressureError();
      }),
    ).rejects.toThrow("rate-limited");
  });

  it("force-fresh falls back to the current copy when the provider throttles", async () => {
    const key = uniqueKey("force-fresh");
    await withSWR(key, 60_000, 60_000, async () => "v1");
    await expect(
      withSWR(
        key,
        60_000,
        60_000,
        async () => {
          throw backpressureError();
        },
        true,
      ),
    ).resolves.toBe("v1");
  });
});
