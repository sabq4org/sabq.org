import { describe, expect, it } from "vitest";
import { guardLiveScoreJump } from "../../server/services/liveScoreGuard";

const HOME = 10511; // الرياض
const AWAY = 2932; // الهلال

const goal = (teamId: number, detail = "Normal Goal") => ({ type: "Goal", detail, team: { id: teamId } });
const card = (teamId: number) => ({ type: "Card", detail: "Yellow Card", team: { id: teamId } });

const base = { homeId: HOME, awayId: AWAY, live: true, finished: false };

describe("guardLiveScoreJump", () => {
  it("حادثة 2026-12-21: المزوّد يقول 0-6 وأحداثه 3 أهداف → نعرض 0-4 كحدّ أقصى لا 6", () => {
    const events = [goal(AWAY), card(HOME), goal(AWAY), goal(AWAY)];
    const out = guardLiveScoreJump({ ...base, goals: { home: 0, away: 6 }, events });
    expect(out).toEqual({ home: 0, away: 4 });
  });

  it("الهدف الذي سبق حادثته بثوانٍ يظهر فورًا (هامش هدف واحد)", () => {
    const events = [goal(AWAY), goal(AWAY), goal(AWAY)];
    expect(guardLiveScoreJump({ ...base, goals: { home: 0, away: 4 }, events })).toEqual({ home: 0, away: 4 });
  });

  it("النتيجة المطابقة للأحداث لا تتغيّر", () => {
    const events = [goal(HOME), goal(AWAY), goal(AWAY)];
    expect(guardLiveScoreJump({ ...base, goals: { home: 1, away: 2 }, events })).toEqual({ home: 1, away: 2 });
  });

  it("الجزاء المهدر لا يُحسب هدفًا", () => {
    const events = [goal(HOME, "Missed Penalty"), card(AWAY)];
    expect(guardLiveScoreJump({ ...base, goals: { home: 3, away: 0 }, events })).toEqual({ home: 1, away: 0 });
  });

  it("الهدف العكسي يرفع سقف الفريقين (اتجاهه عند المزوّد غير ثابت)", () => {
    const events = [goal(HOME, "Own Goal"), card(HOME)];
    expect(guardLiveScoreJump({ ...base, goals: { home: 2, away: 2 }, events })).toEqual({ home: 2, away: 2 });
  });

  it("بلا أحداث إطلاقًا (بطولة بلا تغطية) لا نقيّد", () => {
    expect(guardLiveScoreJump({ ...base, goals: { home: 0, away: 5 }, events: [] })).toEqual({ home: 0, away: 5 });
    expect(guardLiveScoreJump({ ...base, goals: { home: 0, away: 5 }, events: undefined })).toEqual({ home: 0, away: 5 });
  });

  it("المنتهية وغير الجارية تُترك كما هي", () => {
    const events = [card(HOME)];
    expect(
      guardLiveScoreJump({ ...base, finished: true, live: false, goals: { home: 0, away: 6 }, events }),
    ).toEqual({ home: 0, away: 6 });
    expect(guardLiveScoreJump({ ...base, live: false, goals: { home: 0, away: 6 }, events })).toEqual({ home: 0, away: 6 });
  });

  it("النتيجة الفارغة تبقى فارغة", () => {
    expect(guardLiveScoreJump({ ...base, goals: { home: null, away: null }, events: [card(HOME)] })).toEqual({
      home: null,
      away: null,
    });
  });
});
