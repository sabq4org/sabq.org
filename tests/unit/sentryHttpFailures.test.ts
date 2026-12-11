import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import {
  createHttpFailureReporter,
  isRetryableUnavailable,
  markErrorForwardedToSentry,
  normalizeRoutePath,
  routeKeyFor,
  shouldReportStatus,
  type HttpFailureReport,
} from "../../server/utils/sentryHttpFailures";

type FakeRes = EventEmitter & {
  statusCode: number;
  headersSent: boolean;
  locals: Record<string, unknown>;
};

function fakeRes(): FakeRes {
  return Object.assign(new EventEmitter(), { statusCode: 200, headersSent: false, locals: {} });
}

function fakeReq(path: string, extra: Record<string, unknown> = {}) {
  return { method: "GET", path, baseUrl: "", ...extra } as any;
}

function harness(overrides: { dedupeWindowMs?: number; slowMs?: number } = {}) {
  let clock = 0;
  const reports: HttpFailureReport[] = [];
  const timers: Array<{ fn: () => void; ms: number; cleared: boolean }> = [];
  const middleware = createHttpFailureReporter({
    report: (failure) => reports.push(failure),
    now: () => clock,
    slowMs: overrides.slowMs ?? 15_000,
    dedupeWindowMs: overrides.dedupeWindowMs ?? 600_000,
    setTimer: (fn, ms) => {
      const timer = { fn, ms, cleared: false };
      timers.push(timer);
      return timer;
    },
    clearTimer: (handle) => {
      (handle as { cleared: boolean }).cleared = true;
    },
  });
  const run = (req: any, res: FakeRes) => {
    let nexted = false;
    middleware(req, res as any, () => {
      nexted = true;
    });
    return nexted;
  };
  const advance = (ms: number) => {
    clock += ms;
  };
  const fireTimers = () => {
    for (const timer of timers) if (!timer.cleared) timer.fn();
  };
  return { run, reports, timers, advance, fireTimers };
}

describe("normalizeRoutePath", () => {
  it("يستبدل المعرّفات والـslugs العربية بعناصر نائبة", () => {
    expect(normalizeRoutePath("/api/articles/123/comments")).toBe("/api/articles/:id/comments");
    expect(normalizeRoutePath("/api/users/0b9c7f4e-1d2a-4c3b-9e8f-112233445566"))
      .toBe("/api/users/:uuid");
    expect(normalizeRoutePath("/api/articles/%D8%B3%D8%A8%D9%82-%D8%AE%D8%A8%D8%B1/seo-bundle"))
      .toBe("/api/articles/:param/seo-bundle");
    expect(normalizeRoutePath("/api/articles/سبق-خبر/seo-bundle")).toBe("/api/articles/:param/seo-bundle");
    expect(normalizeRoutePath("/api/sports/summary")).toBe("/api/sports/summary");
  });

  it("يفضّل نمط Express المطابق حين يوجد", () => {
    expect(routeKeyFor({ path: "/x/42", baseUrl: "/api/news", route: { path: "/:id" } }))
      .toBe("/api/news/:id");
    expect(routeKeyFor({ path: "/api/a/42", baseUrl: "" })).toBe("/api/a/:id");
  });
});

describe("shouldReportStatus", () => {
  it("5xx فقط، وبوابات الإقلاع مستثناة", () => {
    expect(shouldReportStatus(500, "/api/x")).toBe(true);
    expect(shouldReportStatus(503, "/api/edge/home-bundle")).toBe(true);
    expect(shouldReportStatus(404, "/api/x")).toBe(false);
    expect(shouldReportStatus(499, "/api/x")).toBe(false);
    expect(shouldReportStatus(503, "/health")).toBe(false);
    expect(shouldReportStatus(503, "/ready")).toBe(false);
  });
});

describe("createHttpFailureReporter", () => {
  it("يبلّغ عن 500 المُعالَجة داخل catch مرة واحدة بنمط المسار", () => {
    const h = harness();
    const res = fakeRes();
    expect(h.run(fakeReq("/api/articles/55"), res)).toBe(true);
    res.statusCode = 500;
    res.emit("finish");
    expect(h.reports).toEqual([
      expect.objectContaining({ kind: "status", method: "GET", route: "/api/articles/:id", status: 500, suppressedSinceLast: 0 }),
    ]);
  });

  it("لا يبلّغ عن ردود سليمة ولا 4xx", () => {
    const h = harness();
    for (const status of [200, 304, 401, 404]) {
      const res = fakeRes();
      h.run(fakeReq("/api/x"), res);
      res.statusCode = status;
      res.emit("finish");
    }
    expect(h.reports).toHaveLength(0);
  });

  it("لا يكرر خطأً مرّ بمعالج أخطاء Sentry", () => {
    const h = harness();
    const res = fakeRes();
    h.run(fakeReq("/api/x"), res);
    markErrorForwardedToSentry(new Error("boom"), fakeReq("/api/x"), res as any, () => {});
    res.statusCode = 500;
    res.emit("finish");
    expect(h.reports).toHaveLength(0);
  });

  it("يجمّع التكرار داخل النافذة ثم يرفق عدد المُخفى", () => {
    const h = harness({ dedupeWindowMs: 1000 });
    const hit = () => {
      const res = fakeRes();
      h.run(fakeReq("/api/edge/home-bundle"), res);
      res.statusCode = 503;
      res.emit("finish");
    };
    hit();
    hit();
    hit();
    expect(h.reports).toHaveLength(1);
    h.advance(1001);
    hit();
    expect(h.reports).toHaveLength(2);
    expect(h.reports[1].suppressedSinceLast).toBe(2);
  });

  it("يبلّغ عن الطلب العالق قبل أن يقطعه البروكسي بـ502، ولا يبلّغ عن السريع", () => {
    const h = harness();
    const slow = fakeRes();
    h.run(fakeReq("/api/sports/summary"), slow);
    const fast = fakeRes();
    h.run(fakeReq("/api/fast"), fast);
    fast.emit("finish");
    h.advance(15_000);
    h.fireTimers();
    expect(h.reports).toEqual([
      expect.objectContaining({ kind: "slow", route: "/api/sports/summary", durationMs: 15_000 }),
    ]);
  });

  it("يتجاهل مسارات الفحص كليًا", () => {
    const h = harness();
    const res = fakeRes();
    h.run(fakeReq("/health"), res);
    res.statusCode = 503;
    res.emit("finish");
    expect(h.timers).toHaveLength(0);
    expect(h.reports).toHaveLength(0);
  });

  it("لا يكسر الطلب إن رمى المُبلّغ", () => {
    const middleware = createHttpFailureReporter({
      report: () => {
        throw new Error("sentry down");
      },
    });
    const res = fakeRes();
    middleware(fakeReq("/api/x"), res as any, () => {});
    res.statusCode = 500;
    expect(() => res.emit("finish")).not.toThrow();
  });

  it("يعلّم 503 المقصود مع Retry-After ويفصل بصمته عن 503 العادي", () => {
    const h = harness();
    const warming = Object.assign(fakeRes(), {
      getHeader: (name: string) => (name === "Retry-After" ? "2" : undefined),
    });
    h.run(fakeReq("/api/sports/summary"), warming);
    warming.statusCode = 503;
    warming.emit("finish");

    const plain = fakeRes();
    h.run(fakeReq("/api/sports/summary"), plain);
    plain.statusCode = 503;
    plain.emit("finish");

    expect(h.reports).toEqual([
      expect.objectContaining({ kind: "status", status: 503, route: "/api/sports/summary", retryable: true }),
      expect.objectContaining({ kind: "status", status: 503, route: "/api/sports/summary" }),
    ]);
    expect(h.reports[1].retryable).toBeUndefined();
  });
});

describe("isRetryableUnavailable", () => {
  it("503 مع Retry-After فقط", () => {
    const withHeader = { getHeader: (name: string) => (name === "Retry-After" ? "15" : undefined) };
    const without = { getHeader: () => undefined };
    expect(isRetryableUnavailable(503, withHeader)).toBe(true);
    expect(isRetryableUnavailable(503, without)).toBe(false);
    expect(isRetryableUnavailable(500, withHeader)).toBe(false);
    expect(isRetryableUnavailable(503, {})).toBe(false);
  });
});
