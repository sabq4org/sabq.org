/**
 * قسم كأس آسيا 2027 — نقاط عامة (لا تتطلب تسجيل دخول).
 * البيانات من API-Football عبر asianCupService خلف كاش SWR، مع Cache-Control
 * متدرّج حسب سخونة البيانات. البطولة في يناير 2027 (وضع معاينة/عدّ تنازلي الآن).
 */
import type { Express, NextFunction, Request, Response } from "express";
import {
  getAcOverview,
  getAcTeamsRanked,
  getAcFixtures,
  getAcLiveFixtures,
  getAcStandings,
  getAcTopScorers,
  getAcTopAssists,
  getAcTopCards,
  getAcBracket,
  getAcTeamProfile,
  getAcQualificationJourney,
  getAcPlayerCard,
  getAcPlayerForm,
  getAcPlayerMarketPublic,
  getAcMatchDetail,
  getAcMatchPlayerStats,
  getAcMatchTvById,
  getAcMomentum,
  getAcPressure,
  getAcCommentary,
  getAcMatchFacts,
  getAcXg,
  getAcForecast,
  getAcFacts,
  isAsianCupConfigured,
} from "../services/asianCupService";
import {
  getTournamentBlockSettings,
  isBlockHidden,
} from "../services/tournamentBlockSettings";
import { detectCupChampion, manualCupChampion } from "../services/cupChampion";
import { runWithSportsLang, sportsLangFromReq } from "../services/sportsLang";
import { replyProviderBackpressure } from "../utils/providerBackpressureReply";

const NOT_CONFIGURED = {
  configured: false,
  message: "تغطية كأس آسيا غير مفعّلة حاليًا",
};

export function registerAsianCupRoutes(app: Express) {
  app.use("/api/asian-cup", (req: Request, res: Response, next: NextFunction) => {
    res.vary("Accept-Language");
    runWithSportsLang(sportsLangFromReq(req), () => next());
  });

  const guard = (res: any): boolean => {
    if (!isAsianCupConfigured()) {
      res.status(503).json(NOT_CONFIGURED);
      return false;
    }
    return true;
  };

  app.get("/api/asian-cup/overview", async (_req, res) => {
    if (!guard(res)) return;
    try {
      const [ov, fixtures, settings] = await Promise.all([
        getAcOverview(),
        getAcFixtures().catch(() => []),
        getTournamentBlockSettings("asian-cup"),
      ]);
      let champion = detectCupChampion(fixtures);
      if (settings.manualChampionTeamId && champion?.team.id !== settings.manualChampionTeamId) {
        champion = manualCupChampion(fixtures, settings.manualChampionTeamId) ?? champion;
      }
      res.set("Cache-Control", "public, max-age=30, s-maxage=60, stale-while-revalidate=300");
      res.json({ ...ov, blockHidden: isBlockHidden(settings), champion });
    } catch (error) {
      if (replyProviderBackpressure(res, error, "AsianCup overview", "نظرة كأس آسيا تُحمَّل حاليًا")) return;
      console.error("[AsianCup] overview failed:", error);
      res.status(502).json({ message: "تعذر جلب نظرة كأس آسيا حاليًا" });
    }
  });

  app.get("/api/asian-cup/teams", async (_req, res) => {
    if (!guard(res)) return;
    try {
      res.set("Cache-Control", "public, max-age=600, s-maxage=3600, stale-while-revalidate=7200");
      res.json({ teams: await getAcTeamsRanked() });
    } catch (error) {
      console.error("[AsianCup] teams failed:", error);
      res.status(502).json({ message: "تعذر جلب قائمة المنتخبات حاليًا" });
    }
  });

  app.get("/api/asian-cup/facts", async (_req, res) => {
    try {
      res.set("Cache-Control", "public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400");
      res.json(await getAcFacts());
    } catch (error) {
      console.error("[AsianCup] facts failed:", error);
      res.status(502).json({ available: false });
    }
  });

  app.get("/api/asian-cup/fixtures", async (_req, res) => {
    if (!guard(res)) return;
    try {
      res.set("Cache-Control", "public, max-age=30, s-maxage=120, stale-while-revalidate=300");
      res.json({ fixtures: await getAcFixtures() });
    } catch (error) {
      console.error("[AsianCup] fixtures failed:", error);
      res.status(502).json({ message: "تعذر جلب جدول المباريات حاليًا" });
    }
  });

  app.get("/api/asian-cup/live", async (_req, res) => {
    if (!guard(res)) return;
    try {
      res.set("Cache-Control", "public, max-age=0, s-maxage=5, stale-while-revalidate=15");
      res.json({ fixtures: await getAcLiveFixtures() });
    } catch (error) {
      console.error("[AsianCup] live failed:", error);
      res.status(502).json({ message: "تعذر جلب المباريات المباشرة حاليًا" });
    }
  });

  app.get("/api/asian-cup/standings", async (_req, res) => {
    if (!guard(res)) return;
    try {
      const groups = await getAcStandings();
      const hasLive = groups.some((g) => g.rows.some((r) => r.live));
      res.set(
        "Cache-Control",
        hasLive
          ? "public, max-age=0, s-maxage=5, stale-while-revalidate=15"
          : "public, max-age=120, s-maxage=300, stale-while-revalidate=600",
      );
      res.json({ groups });
    } catch (error) {
      console.error("[AsianCup] standings failed:", error);
      res.status(502).json({ message: "تعذر جلب ترتيب المجموعات حاليًا" });
    }
  });

  app.get("/api/asian-cup/scorers", async (_req, res) => {
    if (!guard(res)) return;
    try {
      res.set("Cache-Control", "public, max-age=300, s-maxage=900, stale-while-revalidate=1800");
      res.json({ scorers: await getAcTopScorers() });
    } catch (error) {
      console.error("[AsianCup] scorers failed:", error);
      res.status(502).json({ message: "تعذر جلب قائمة الهدّافين حاليًا" });
    }
  });

  app.get("/api/asian-cup/assists", async (_req, res) => {
    if (!guard(res)) return;
    try {
      res.set("Cache-Control", "public, max-age=300, s-maxage=900, stale-while-revalidate=1800");
      res.json({ leaders: await getAcTopAssists() });
    } catch (error) {
      console.error("[AsianCup] assists failed:", error);
      res.status(502).json({ message: "تعذر جلب قائمة صناع الأهداف حاليًا" });
    }
  });

  app.get("/api/asian-cup/cards", async (_req, res) => {
    if (!guard(res)) return;
    try {
      res.set("Cache-Control", "public, max-age=300, s-maxage=900, stale-while-revalidate=1800");
      res.json({ leaders: await getAcTopCards() });
    } catch (error) {
      console.error("[AsianCup] cards failed:", error);
      res.status(502).json({ message: "تعذر جلب قائمة البطاقات حاليًا" });
    }
  });

  app.get("/api/asian-cup/bracket", async (_req, res) => {
    if (!guard(res)) return;
    try {
      res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
      res.json(await getAcBracket());
    } catch (error) {
      console.error("[AsianCup] bracket failed:", error);
      res.status(502).json({ message: "تعذر جلب شجرة الأدوار حاليًا" });
    }
  });

  app.get("/api/asian-cup/team/:id", async (req, res) => {
    if (!guard(res)) return;
    const teamId = Number(req.params.id);
    if (!Number.isInteger(teamId) || teamId <= 0) {
      res.status(400).json({ message: "معرّف منتخب غير صالح" });
      return;
    }
    try {
      const profile = await getAcTeamProfile(teamId);
      if (!profile) {
        res.status(404).json({ message: "المنتخب غير موجود" });
        return;
      }
      res.set("Cache-Control", "public, max-age=300, s-maxage=900, stale-while-revalidate=1800");
      res.json(profile);
    } catch (error) {
      console.error(`[AsianCup] team ${teamId} failed:`, error);
      res.status(502).json({ message: "تعذر جلب بيانات المنتخب حاليًا" });
    }
  });

  app.get("/api/asian-cup/team/:id/qualification", async (req, res) => {
    if (!guard(res)) return;
    const teamId = Number(req.params.id);
    if (!Number.isInteger(teamId) || teamId <= 0) {
      res.status(400).json({ message: "معرّف منتخب غير صالح" });
      return;
    }
    try {
      const journey = await getAcQualificationJourney(teamId);
      if (!journey) {
        res.status(404).json({ message: "المنتخب غير موجود" });
        return;
      }
      res.set("Cache-Control", "public, max-age=600, s-maxage=3600, stale-while-revalidate=7200");
      res.json(journey);
    } catch (error) {
      console.error(`[AsianCup] qualification journey ${teamId} failed:`, error);
      res.status(502).json({ message: "تعذر جلب رحلة التأهل حاليًا" });
    }
  });

  app.get("/api/asian-cup/player/:id", async (req, res) => {
    if (!guard(res)) return;
    const playerId = Number(req.params.id);
    if (!Number.isInteger(playerId) || playerId <= 0) {
      res.status(400).json({ message: "معرّف لاعب غير صالح" });
      return;
    }
    try {
      const player = await getAcPlayerCard(playerId);
      if (!player) {
        res.status(404).json({ message: "ملف اللاعب غير متاح" });
        return;
      }
      res.set("Cache-Control", "public, max-age=600, s-maxage=3600, stale-while-revalidate=7200");
      res.json(player);
    } catch (error) {
      console.error(`[AsianCup] player ${playerId} failed:`, error);
      res.status(502).json({ message: "تعذر جلب ملف اللاعب حاليًا" });
    }
  });

  app.get("/api/asian-cup/player/:id/form", async (req, res) => {
    const playerId = Number(req.params.id);
    if (!Number.isInteger(playerId) || playerId <= 0) {
      res.status(400).json({ message: "معرّف لاعب غير صالح" });
      return;
    }
    try {
      const data = await getAcPlayerForm(playerId);
      res.set("Cache-Control", "public, max-age=300, s-maxage=1800, stale-while-revalidate=3600");
      res.json(data);
    } catch (error) {
      console.error(`[AsianCup] player form ${playerId} failed:`, error);
      res.status(502).json({ available: false, matches: [] });
    }
  });

  app.get("/api/asian-cup/player/:id/market", async (req, res) => {
    const playerId = Number(req.params.id);
    if (!Number.isInteger(playerId) || playerId <= 0) {
      res.status(400).json({ message: "معرّف لاعب غير صالح" });
      return;
    }
    try {
      const data = await getAcPlayerMarketPublic(playerId);
      res.set("Cache-Control", "public, max-age=3600, s-maxage=21600, stale-while-revalidate=43200");
      res.json(data);
    } catch (error) {
      console.error(`[AsianCup] player market ${playerId} failed:`, error);
      res.status(502).json({ available: false, marketValue: null, currency: "€", history: [] });
    }
  });

  app.get("/api/asian-cup/momentum/:id", async (req, res) => {
    if (!guard(res)) return;
    const fixtureId = Number(req.params.id);
    if (!Number.isInteger(fixtureId) || fixtureId <= 0) {
      res.status(400).json({ message: "معرّف مباراة غير صالح" });
      return;
    }
    try {
      const data = await getAcMomentum(fixtureId);
      res.set("Cache-Control", data?.live ? "public, max-age=15, s-maxage=15" : "public, max-age=300, s-maxage=1800");
      res.json(data ?? { available: false, live: false, possession: null, points: [] });
    } catch (error) {
      console.error(`[AsianCup] momentum ${fixtureId} failed:`, error);
      res.status(502).json({ message: "تعذر جلب زخم المباراة حاليًا" });
    }
  });

  app.get("/api/asian-cup/pressure/:id", async (req, res) => {
    if (!guard(res)) return;
    const fixtureId = Number(req.params.id);
    if (!Number.isInteger(fixtureId) || fixtureId <= 0) {
      res.status(400).json({ message: "معرّف مباراة غير صالح" });
      return;
    }
    try {
      const data = await getAcPressure(fixtureId);
      res.set("Cache-Control", data?.live ? "public, max-age=15, s-maxage=15" : "public, max-age=300, s-maxage=1800");
      res.json(data ?? { available: false, live: false, latest: null, points: [] });
    } catch (error) {
      console.error(`[AsianCup] pressure ${fixtureId} failed:`, error);
      res.status(502).json({ message: "تعذر جلب مؤشّر الضغط حاليًا" });
    }
  });

  app.get("/api/asian-cup/commentary/:id", async (req, res) => {
    const fixtureId = Number(req.params.id);
    if (!Number.isInteger(fixtureId) || fixtureId <= 0) {
      res.status(400).json({ message: "معرّف مباراة غير صالح" });
      return;
    }
    const directSmId = Number(req.query.smId) || undefined;
    try {
      const data = await getAcCommentary(fixtureId, { directSmId });
      res.set(
        "Cache-Control",
        data.live
          ? "public, max-age=8, s-maxage=10, stale-while-revalidate=30"
          : "public, max-age=120, s-maxage=300, stale-while-revalidate=600",
      );
      res.json(data);
    } catch (error) {
      console.error(`[AsianCup] commentary ${fixtureId} failed:`, error);
      res.status(502).json({ available: false, live: false, items: [] });
    }
  });

  app.get("/api/asian-cup/match-facts/:id", async (req, res) => {
    const fixtureId = Number(req.params.id);
    if (!Number.isInteger(fixtureId) || fixtureId <= 0) {
      res.status(400).json({ message: "معرّف مباراة غير صالح" });
      return;
    }
    const directSmId = Number(req.query.smId) || undefined;
    try {
      const data = await getAcMatchFacts(fixtureId, { directSmId });
      res.set("Cache-Control", "public, max-age=30, s-maxage=120, stale-while-revalidate=300");
      res.json(data);
    } catch (error) {
      console.error(`[AsianCup] match-facts ${fixtureId} failed:`, error);
      res.status(502).json({ available: false, statistics: [], weather: null, absentees: [] });
    }
  });

  app.get("/api/asian-cup/xg/:id", async (req, res) => {
    const fixtureId = Number(req.params.id);
    if (!Number.isInteger(fixtureId) || fixtureId <= 0) {
      res.status(400).json({ message: "معرّف مباراة غير صالح" });
      return;
    }
    const directSmId = Number(req.query.smId) || undefined;
    try {
      const data = await getAcXg(fixtureId, { directSmId });
      res.set("Cache-Control", "public, max-age=30, s-maxage=120, stale-while-revalidate=300");
      res.json(data);
    } catch (error) {
      console.error(`[AsianCup] xg ${fixtureId} failed:`, error);
      res.status(502).json({ available: false });
    }
  });

  app.get("/api/asian-cup/forecast/:id", async (req, res) => {
    if (!guard(res)) return;
    const fixtureId = Number(req.params.id);
    if (!Number.isInteger(fixtureId) || fixtureId <= 0) {
      res.status(400).json({ message: "معرّف مباراة غير صالح" });
      return;
    }
    try {
      const data = await getAcForecast(fixtureId);
      res.set("Cache-Control", "public, max-age=60, s-maxage=300, stale-while-revalidate=600");
      res.json(data ?? { available: false, home: 0, draw: 0, away: 0 });
    } catch (error) {
      console.error(`[AsianCup] forecast ${fixtureId} failed:`, error);
      res.status(502).json({ available: false, home: 0, draw: 0, away: 0 });
    }
  });

  app.get("/api/asian-cup/match/:id", async (req, res) => {
    if (!guard(res)) return;
    const fixtureId = Number(req.params.id);
    if (!Number.isInteger(fixtureId) || fixtureId <= 0) {
      res.status(400).json({ message: "معرّف مباراة غير صالح" });
      return;
    }
    try {
      const detail = await getAcMatchDetail(fixtureId);
      if (!detail) {
        res.status(404).json({ message: "المباراة غير موجودة" });
        return;
      }
      const ttl = detail.fixture.status.live ? 15 : detail.fixture.status.finished ? 600 : 60;
      res.set("Cache-Control", `public, max-age=${ttl}, s-maxage=${ttl * 2}, stale-while-revalidate=${ttl * 4}`);
      res.json(detail);
    } catch (error) {
      console.error(`[AsianCup] match ${fixtureId} failed:`, error);
      res.status(502).json({ message: "تعذر جلب تفاصيل المباراة حاليًا" });
    }
  });

  app.get("/api/asian-cup/match/:id/player-stats", async (req, res) => {
    if (!guard(res)) return;
    const fixtureId = Number(req.params.id);
    if (!Number.isInteger(fixtureId) || fixtureId <= 0) {
      res.status(400).json({ message: "معرّف مباراة غير صالح" });
      return;
    }
    try {
      const data = await getAcMatchPlayerStats(fixtureId);
      res.set("Cache-Control", "public, max-age=30, s-maxage=60, stale-while-revalidate=180");
      res.json(data);
    } catch (error) {
      console.error(`[AsianCup] player-stats ${fixtureId} failed:`, error);
      res.status(502).json({ available: false, home: null, away: null });
    }
  });

  app.get("/api/asian-cup/match/:id/tv", async (req, res) => {
    if (!guard(res)) return;
    const fixtureId = Number(req.params.id);
    if (!Number.isInteger(fixtureId) || fixtureId <= 0) {
      res.status(400).json({ message: "معرّف مباراة غير صالح" });
      return;
    }
    try {
      const data = await getAcMatchTvById(fixtureId);
      res.set("Cache-Control", "public, max-age=300, s-maxage=1800, stale-while-revalidate=3600");
      res.json(data);
    } catch (error) {
      console.error(`[AsianCup] tv ${fixtureId} failed:`, error);
      res.status(502).json({ available: false, channels: [] });
    }
  });

  // نقاط اختيارية لمواءمة واجهة المونديال — تُرجع available:false حتى يتوفر المصدر.
  app.get("/api/asian-cup/match/:id/referee", async (req, res) => {
    if (!guard(res)) return;
    res.set("Cache-Control", "public, max-age=300, s-maxage=1800");
    res.json({ available: false, referee: null });
  });

  app.get("/api/asian-cup/match/:id/expected-lineup", async (req, res) => {
    if (!guard(res)) return;
    res.set("Cache-Control", "public, max-age=120, s-maxage=600");
    res.json({ available: false, home: null, away: null });
  });

  app.get("/api/asian-cup/match/:id/stats", async (req, res) => {
    if (!guard(res)) return;
    res.set("Cache-Control", "public, max-age=30, s-maxage=60");
    res.json({ available: false, statistics: [] });
  });
}
