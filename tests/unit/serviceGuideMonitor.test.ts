import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/services/serviceGuideXEvidence", () => ({ readDeskPost: vi.fn() }));

import { startServiceGuideMonitorJob } from "../../server/services/serviceGuideMonitor";

describe("service-guide daily monitor scheduler", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("does not start a second process and waits for the next Riyadh run", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00.000Z"));
    const leader = vi.fn(() => true);
    const stop = startServiceGuideMonitorJob({ isLeader: leader });

    vi.advanceTimersByTime(60_000);
    expect(leader).not.toHaveBeenCalled();
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("retries leadership after a rolling deployment without touching the database as a follower", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T09:00:00.000Z"));
    const leader = vi.fn(() => false);
    const stop = startServiceGuideMonitorJob({ isLeader: leader });
    await vi.advanceTimersByTimeAsync(180_000);
    expect(leader).toHaveBeenCalledTimes(2);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not run on a non-leader replica", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T00:00:00.000Z"));
    const stop = startServiceGuideMonitorJob({ isLeader: () => false });
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    stop();
    expect(vi.getTimerCount()).toBe(0);
  });
});
