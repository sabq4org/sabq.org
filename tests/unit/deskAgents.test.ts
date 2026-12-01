import { describe, expect, it } from "vitest";
import {
  DESK_AGENT_IDS,
  DESK_AGENT_META,
  buildDeskAgent,
  canSeeDeskAgents,
  describeDeskAgent,
  resolveDeskAgentState,
  riyadhClock,
  type DeskAgentRaw,
} from "../../shared/deskAgents";
import { isDeskExternalOnly, type StaffCapabilities } from "../../shared/staffApp";

const NOW = new Date("2026-11-30T12:00:00.000Z"); // 15:00 بتوقيت الرياض
const minsAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();
const minsAhead = (m: number) => new Date(NOW.getTime() + m * 60_000).toISOString();

function raw(partial: Partial<DeskAgentRaw> & Pick<DeskAgentRaw, "id">): DeskAgentRaw {
  return { today: 0, lastAt: null, ...partial };
}

const NO_CAPS: StaffCapabilities = {
  canTickets: false,
  canSocial: { view: false, publish: false, schedule: false, reject: false },
  canSystemHealth: false,
  canAdminAlerts: false,
  canManageBalances: false,
  canOpinion: { view: false, schedule: false, publish: false, returnToWriter: false },
  canPublisherNews: false,
  canNews: false,
  canReport: false,
  canWrite: false,
  canAgentStudio: { view: false, chat: false, manage: false },
};

describe("غرفة الوكلاء — الحالة", () => {
  it("كل وكيل له اسم وشخصية من استوديو البوتات", () => {
    for (const id of DESK_AGENT_IDS) {
      expect(DESK_AGENT_META[id].name.length).toBeGreaterThan(0);
      expect(DESK_AGENT_META[id].mascot.length).toBeGreaterThan(0);
    }
  });

  it("تعذّر القراءة (today=null) = unknown مهما كانت الأوقات", () => {
    expect(resolveDeskAgentState(raw({ id: "push", today: null, lastAt: minsAgo(1) }), NOW)).toBe("unknown");
  });

  it("أثر خلال 10 دقائق = يعمل الآن، وبعدها هادئ", () => {
    expect(resolveDeskAgentState(raw({ id: "push", today: 3, lastAt: minsAgo(9) }), NOW)).toBe("working");
    expect(resolveDeskAgentState(raw({ id: "push", today: 3, lastAt: minsAgo(11) }), NOW)).toBe("idle");
  });

  it("أثر في المستقبل (ساعة خادم متقدمة) لا يُعد عملًا", () => {
    expect(resolveDeskAgentState(raw({ id: "push", today: 1, lastAt: minsAhead(2) }), NOW)).toBe("idle");
  });

  it("موعد قادم خلال 6 ساعات = ينتظر موعدًا، وأبعد منه هادئ", () => {
    expect(resolveDeskAgentState(raw({ id: "schedule", today: 2, nextAt: minsAhead(90) }), NOW)).toBe("waiting");
    expect(resolveDeskAgentState(raw({ id: "schedule", today: 2, nextAt: minsAhead(7 * 60) }), NOW)).toBe("idle");
  });

  it("riyadhClock بتوقيت الرياض وأرقام لاتينية", () => {
    expect(riyadhClock(NOW.toISOString())).toBe("15:00");
    expect(riyadhClock(null)).toBe("");
    expect(riyadhClock("not-a-date")).toBe("");
  });
});

describe("غرفة الوكلاء — سطر الحال", () => {
  it("التغريدات: عدد ما ينتظر القرار", () => {
    expect(describeDeskAgent(raw({ id: "tweets", today: 5, extra: 2 }), "idle", NOW)).toBe("2 مقترح بانتظارك");
    expect(describeDeskAgent(raw({ id: "tweets", today: 0, extra: 0 }), "idle", NOW)).toBe("لا مقترحات اليوم");
  });

  it("الجدولة: موعد التالي بتوقيت الرياض", () => {
    expect(describeDeskAgent(raw({ id: "schedule", today: 3, extra: 3, nextAt: minsAhead(30) }), "waiting", NOW)).toBe(
      "التالي عند 15:30 · 3 مجدولة",
    );
    expect(describeDeskAgent(raw({ id: "schedule", today: 0, extra: 0 }), "idle", NOW)).toBe("لا شيء مجدول");
  });

  it("المترجم: يفصل الإنجليزية عن الأردية", () => {
    expect(describeDeskAgent(raw({ id: "translator", today: 5, extra: 2 }), "idle", NOW)).toBe("5 ترجمة اليوم (EN 3 · UR 2)");
  });

  it("الإشعارات: قبل كم دقيقة", () => {
    expect(describeDeskAgent(raw({ id: "push", today: 4, lastAt: minsAgo(25) }), "idle", NOW)).toBe("4 دفعة اليوم · قبل 25 د");
  });

  it("تعذّر القراءة له نص واحد", () => {
    expect(describeDeskAgent(raw({ id: "email", today: null }), "unknown", NOW)).toBe("تعذّرت قراءة حالته الآن");
  });

  it("buildDeskAgent يدمج الشخصية والحالة والسطر", () => {
    const agent = buildDeskAgent(raw({ id: "duty", today: 0 }), NOW);
    expect(agent.name).toBe(DESK_AGENT_META.duty.name);
    expect(agent.state).toBe("idle");
    expect(agent.now).toBe("هادئ، لا فجوات اليوم");
  });
});

describe("غرفة الوكلاء — الصلاحية", () => {
  it("تُحجب عمّن لا يملك أي قسم عمل", () => {
    expect(canSeeDeskAgents(NO_CAPS)).toBe(false);
  });

  it("تظهر لمن يملك قسمًا واحدًا على الأقل", () => {
    expect(canSeeDeskAgents({ ...NO_CAPS, canNews: true })).toBe(true);
    expect(canSeeDeskAgents({ ...NO_CAPS, canTickets: true })).toBe(true);
    expect(canSeeDeskAgents({ ...NO_CAPS, canSocial: { ...NO_CAPS.canSocial, view: true } })).toBe(true);
  });

  it("الأدوار الخارجية وحدها (ناشر/قارئ) لا تفتح المكتب", () => {
    expect(isDeskExternalOnly(["publisher"])).toBe(true);
    expect(isDeskExternalOnly(["Publisher", "reader", null])).toBe(true);
    expect(isDeskExternalOnly(["publisher", "editor"])).toBe(false);
    expect(isDeskExternalOnly(["admin"])).toBe(false);
    expect(isDeskExternalOnly([])).toBe(false);
  });
});
