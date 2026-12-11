import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * بعد كل نشر: كاش SWR فارغ + تهدئة API-Football ⇒ كانت نظرات البطولات ترد
 * 502 لعشرات الثواني (Sentry NODE-EXPRESS-13/16، 2026-12-11). العقد الآن:
 * رفض الحواجز ⇒ 503 + Retry-After + no-store، وأي خطأ آخر يبقى 502.
 */

function fakeRes() {
  const headers: Record<string, string> = {};
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    set(name: string, value: string) {
      headers[name.toLowerCase()] = value;
      return res;
    },
    getHeader(name: string) {
      return headers[name.toLowerCase()];
    },
    vary() {
      return res;
    },
    status(code: number) {
      res.statusCode = code;
      return res;
    },
    json(body: unknown) {
      res.body = body;
      return res;
    },
  };
  return { res, headers };
}

function providerResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
  } as Response;
}

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("APIFOOTBALL_KEY", "test-key");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.doUnmock("../../server/services/asianCupService");
  vi.doUnmock("../../server/services/tournamentBlockSettings");
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("replyProviderBackpressure", () => {
  it("turns a real provider cooldown rejection into 503 + Retry-After + no-store", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(providerResponse({ errors: { rateLimit: "Too many requests" } })),
    );
    const { apiFootballGet } = await import("../../server/services/apiFootballClient");
    const { replyProviderBackpressure } = await import("../../server/utils/providerBackpressureReply");
    const error = await apiFootballGet("WorldCup", "fixtures", {}).catch((caught) => caught);

    const { res, headers } = fakeRes();
    expect(replyProviderBackpressure(res as never, error, "WorldCup overview", "تُحمَّل")).toBe(true);
    expect(res.statusCode).toBe(503);
    expect(headers["cache-control"]).toBe("no-store");
    const retryAfter = Number(headers["retry-after"]);
    expect(retryAfter).toBeGreaterThanOrEqual(2);
    expect(retryAfter).toBeLessThanOrEqual(60);
    expect(res.body).toMatchObject({ message: "تُحمَّل", retryAfterSeconds: retryAfter });
  });

  it("leaves ordinary failures to the caller (still 502)", async () => {
    const { replyProviderBackpressure } = await import("../../server/utils/providerBackpressureReply");
    const { res } = fakeRes();
    expect(replyProviderBackpressure(res as never, new Error("boom"), "x", "y")).toBe(false);
    expect(replyProviderBackpressure(res as never, "not an error", "x", "y")).toBe(false);
    expect(res.statusCode).toBe(200);
  });

  it("is reported as a retryable warning, not an error, by the Sentry reporter", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(providerResponse({ errors: { rateLimit: "Too many requests" } })),
    );
    const { apiFootballGet } = await import("../../server/services/apiFootballClient");
    const { replyProviderBackpressure } = await import("../../server/utils/providerBackpressureReply");
    const { isRetryableUnavailable } = await import("../../server/utils/sentryHttpFailures");
    const error = await apiFootballGet("AsianCup", "teams", {}).catch((caught) => caught);
    const { res } = fakeRes();
    replyProviderBackpressure(res as never, error, "AsianCup overview", "تُحمَّل");
    expect(isRetryableUnavailable(res.statusCode, res)).toBe(true);
  });
});

describe("GET /api/asian-cup/overview during provider cooldown", () => {
  async function loadHandler(overviewError: unknown) {
    vi.doMock("../../server/services/tournamentBlockSettings", () => ({
      getTournamentBlockSettings: vi.fn().mockResolvedValue({}),
      isBlockHidden: () => false,
    }));
    // موك كامل بلا importOriginal: الخدمة الحقيقية تسحب سلسلة استيراد ثقيلة.
    vi.doMock("../../server/services/asianCupService", () => ({
      isAsianCupConfigured: () => true,
      getAcOverview: vi.fn().mockRejectedValue(overviewError),
      getAcFixtures: vi.fn().mockResolvedValue([]),
      getAcTeamsRanked: vi.fn(),
      getAcLiveFixtures: vi.fn(),
      getAcStandings: vi.fn(),
      getAcTopScorers: vi.fn(),
      getAcTopAssists: vi.fn(),
      getAcTopCards: vi.fn(),
      getAcBracket: vi.fn(),
      getAcTeamProfile: vi.fn(),
      getAcQualificationJourney: vi.fn(),
      getAcPlayerCard: vi.fn(),
      getAcPlayerForm: vi.fn(),
      getAcPlayerMarketPublic: vi.fn(),
      getAcMatchDetail: vi.fn(),
      getAcMatchPlayerStats: vi.fn(),
      getAcMatchTvById: vi.fn(),
      getAcMomentum: vi.fn(),
      getAcPressure: vi.fn(),
      getAcCommentary: vi.fn(),
      getAcMatchFacts: vi.fn(),
      getAcXg: vi.fn(),
      getAcForecast: vi.fn(),
      getAcFacts: vi.fn(),
    }));
    const { registerAsianCupRoutes } = await import("../../server/routes/asianCup");
    const handlers = new Map<string, (req: unknown, res: unknown) => Promise<void>>();
    const app = {
      use: () => app,
      get: (path: string, handler: (req: unknown, res: unknown) => Promise<void>) => {
        handlers.set(path, handler);
        return app;
      },
    };
    registerAsianCupRoutes(app as never);
    const handler = handlers.get("/api/asian-cup/overview");
    if (!handler) throw new Error("overview route not registered");
    return handler;
  }

  it("answers 503 with Retry-After instead of 502 on backpressure", async () => {
    // نفس شكل الخطأ الذي تُخرجه طبقة SWR في سجل الإنتاج.
    const backpressure = new Error("[AsianCup] API-Football rate-limited — cooling down, skipped teams");
    backpressure.name = "ApiFootballBackpressureError";
    const handler = await loadHandler(backpressure);
    const { res, headers } = fakeRes();
    await handler({ query: {} }, res);
    expect(res.statusCode).toBe(503);
    expect(headers["retry-after"]).toBeDefined();
    expect(headers["cache-control"]).toBe("no-store");
  });

  it("keeps 502 for other failures", async () => {
    const handler = await loadHandler(new Error("unexpected"));
    const { res } = fakeRes();
    await handler({ query: {} }, res);
    expect(res.statusCode).toBe(502);
  });
});
