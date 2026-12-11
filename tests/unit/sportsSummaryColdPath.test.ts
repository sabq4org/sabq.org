/**
 * حادثة 2026-12-11: GET /api/sports/summary كان يعلّق ~20 ثانية ثم يرجع 502
 * كلما انتهت صلاحية كاش الموجز كليًا على إحدى النسختين.
 * - المسار يرد 503 سريعًا (Retry-After) بدل احتجاز المقبس في المسار البارد.
 * - الخدمة تبقي الموجز بائتًا ساعة فيُخدم فورًا ويُحدَّث بالخلفية.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ summary: vi.fn() }));
const svc = vi.hoisted(() => ({ fixtures: vi.fn() }));

describe("GET /api/sports/summary — سقف الانتظار", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doMock("../../server/services/apiFootballClient", () => ({ getApiFootballRetryAfterMs: () => 0 }));
    vi.doMock("../../server/services/saudiLeagueService", () => ({
      isSaudiLeagueConfigured: () => true,
      startCompetitionsMetaWarmer: () => {},
    }));
    vi.doMock("../../server/services/kingsCupService", () => ({}));
    vi.doMock("../../server/services/tournamentBlockSettings", () => ({}));
    vi.doMock("../../server/services/sportsOgImage", () => ({}));
    vi.doMock("../../server/services/sportmonksService", () => ({}));
    vi.doMock("../../server/services/theSportsService", () => ({}));
    vi.doMock("../../server/services/worldCupNameTranslator", () => ({}));
    vi.doMock("../../server/services/sportsFollowsService", () => ({}));
    vi.doMock("../../server/services/sportsSummaryService", () => ({ getSportsSummary: mocks.summary }));
    vi.doMock("../../server/rbac", () => ({ requireAuth: () => {} }));
    mocks.summary.mockReset();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.doUnmock("../../server/services/sportsSummaryService");
  });

  async function summaryHandler() {
    const handlers = new Map<string, Function>();
    const app = {
      get: (p: string, ...fns: Function[]) => handlers.set(p, fns.at(-1)!),
      post: () => {}, put: () => {}, delete: () => {}, patch: () => {}, use: () => {},
    };
    const { registerSportsRoutes } = await import("../../server/routes/sports");
    registerSportsRoutes(app as never);
    return () => {
      const result = { status: 200, body: {} as any, headers: {} as Record<string, string> };
      const res = {
        status: (n: number) => { result.status = n; return res; },
        set: (k: string, v: string) => { result.headers[k] = v; return res; },
        json: (body: unknown) => { result.body = body; return res; },
      };
      const done = handlers.get("/api/sports/summary")!({ query: {}, headers: {} }, res);
      return Promise.resolve(done).then(() => result);
    };
  }

  it("يرد 200 بالموجز حين يكون جاهزًا", async () => {
    mocks.summary.mockResolvedValue([{ slug: "spl", liveCount: 0 }]);
    const call = await summaryHandler();
    const result = await call();
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ configured: true, competitions: [{ slug: "spl" }] });
  });

  it("يرد 503 مع Retry-After خلال 2.5 ثانية حين يكون الكاش باردًا", async () => {
    mocks.summary.mockReturnValue(new Promise(() => {}));
    const call = await summaryHandler();
    const pending = call();
    await vi.advanceTimersByTimeAsync(2_500);
    const result = await pending;
    expect(result.status).toBe(503);
    expect(result.headers["Retry-After"]).toBe("2");
    expect(result.headers["Cache-Control"]).toBe("private, no-store");
  });

  it("يبقي 502 للخطأ الفعلي", async () => {
    mocks.summary.mockRejectedValue(new Error("provider down"));
    const call = await summaryHandler();
    const result = await call();
    expect(result.status).toBe(502);
  });
});

describe("getSportsSummary — نافذة البائت", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.doUnmock("../../server/services/sportsSummaryService");
    vi.doMock("../../server/services/saudiLeagueService", () => ({
      SAUDI_COMPETITIONS: [
        { slug: "spl", name: "دوري روشن", category: "saudi", type: "league", hasStandings: false, hasScorers: false },
      ],
      listCompetitionsWithMeta: async () => [{ slug: "spl", logo: null, season: 2026, status: "ongoing" }],
      getFixtures: svc.fixtures,
      getLiveFixtures: async () => [],
      overlayLiveFixturesForComp: async (rows: unknown[]) => rows,
      getStandings: async () => [],
      getTopScorers: async () => [],
      getCompetitionHistory: async () => null,
    }));
    svc.fixtures.mockReset();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T09:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("يخدم الموجز المخزّن فورًا بعد 10 دقائق بلا طلبات حتى لو علق التحديث", async () => {
    svc.fixtures.mockResolvedValue([]);
    const { getSportsSummary } = await import("../../server/services/sportsSummaryService");
    const first = await getSportsSummary();
    expect(first).toHaveLength(1);

    // الفجوة التي كانت تُسقط المدخل كليًا (طازج 2 + بائت 5 = 7 دقائق).
    vi.setSystemTime(new Date("2026-12-11T09:10:00Z"));
    svc.fixtures.mockReturnValue(new Promise(() => {}));
    const second = await getSportsSummary();
    expect(second).toEqual(first);
  });
});
