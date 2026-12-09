import { describe, expect, it } from "vitest";
import {
  DESK_AGENT_IDS,
  DESK_AGENT_META,
  arabicCount,
  buildDeskAgent,
  canSeeDeskAgentDetail,
  canSeeDeskAgents,
  deskPersonName,
  groupDeskAgentItems,
  isDeskAgentId,
  summarizeDeskAgentDetail,
  type DeskAgentDetailItem,
  describeDeskAgent,
  resolveDeskAgentState,
  riyadhClock,
  type DeskAgentRaw,
  riyadhDayLabel,
  deskAgentStats,
  deskMetaLine,
  riyadhPeriodLabel,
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
    expect(describeDeskAgent(raw({ id: "translator", today: 5, extra: 2 }), "idle", NOW)).toBe("5 ترجمات اليوم (EN 3 · UR 2)");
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

function item(partial: Partial<DeskAgentDetailItem>): DeskAgentDetailItem {
  return {
    id: "x",
    title: "t",
    subtitle: null,
    person: null,
    at: null,
    tag: null,
    group: null,
    url: null,
    meta: null,
    metaTone: null,
    dot: "blue",
    section: null,
    ...partial,
  };
}

describe("تفاصيل الوكيل — الصلاحية لكل قسم", () => {
  it("يرفض المعرّف المجهول", () => {
    expect(isDeskAgentId("publisher")).toBe(true);
    expect(isDeskAgentId("nope")).toBe(false);
    expect(isDeskAgentId(undefined)).toBe(false);
  });

  it("بوت النشر والمترجم والبريد لمشرف الأخبار فقط", () => {
    for (const id of ["publisher", "translator", "email"] as const) {
      expect(canSeeDeskAgentDetail(id, NO_CAPS)).toBe(false);
      expect(canSeeDeskAgentDetail(id, { ...NO_CAPS, canTickets: true })).toBe(false);
      expect(canSeeDeskAgentDetail(id, { ...NO_CAPS, canNews: true })).toBe(true);
      expect(canSeeDeskAgentDetail(id, { ...NO_CAPS, canPublisherNews: true })).toBe(true);
    }
  });

  it("التغريدات لمن يرى التواصل، والرأي لمن يرى الرأي", () => {
    expect(canSeeDeskAgentDetail("tweets", { ...NO_CAPS, canNews: true })).toBe(false);
    expect(canSeeDeskAgentDetail("tweets", { ...NO_CAPS, canSocial: { ...NO_CAPS.canSocial, view: true } })).toBe(true);
    expect(canSeeDeskAgentDetail("opinionPrep", { ...NO_CAPS, canNews: true })).toBe(false);
    expect(canSeeDeskAgentDetail("opinionPrep", { ...NO_CAPS, canOpinion: { ...NO_CAPS.canOpinion, view: true } })).toBe(true);
  });

  it("الجدولة لمن يرى الأخبار أو التواصل أو الرأي", () => {
    expect(canSeeDeskAgentDetail("schedule", { ...NO_CAPS, canTickets: true })).toBe(false);
    expect(canSeeDeskAgentDetail("schedule", { ...NO_CAPS, canOpinion: { ...NO_CAPS.canOpinion, view: true } })).toBe(true);
  });

  it("الإشعارات لمشرف الأخبار أو صحة النظام", () => {
    expect(canSeeDeskAgentDetail("push", { ...NO_CAPS, canTickets: true })).toBe(false);
    expect(canSeeDeskAgentDetail("push", { ...NO_CAPS, canSystemHealth: true })).toBe(true);
  });
});

describe("تفاصيل الوكيل — الأسماء والتجميع والملخص", () => {
  it("الاسم من الأول والأخير فقط، وبلا اسم يعيد null", () => {
    expect(deskPersonName(" علي ", "الحازمي")).toBe("علي الحازمي");
    expect(deskPersonName("فايز", null)).toBe("فايز");
    expect(deskPersonName("", "  ")).toBeNull();
    expect(deskPersonName(undefined, 5)).toBeNull();
  });

  it("يجمع حسب group والأكثر أولًا، ويتجاهل الصفوف بلا مجموعة", () => {
    const groups = groupDeskAgentItems(
      [item({ group: "أ" }), item({ group: "ب" }), item({ group: "ب" }), item({})],
      (k) => `[${k}]`,
    );
    expect(groups).toEqual([
      { key: "ب", label: "[ب]", count: 2 },
      { key: "أ", label: "[أ]", count: 1 },
    ]);
  });

  it("صيغة العدد العربية", () => {
    expect(arabicCount(1, "خبر", "خبران", "أخبار")).toBe("1 خبر");
    expect(arabicCount(2, "خبر", "خبران", "أخبار")).toBe("خبران");
    expect(arabicCount(4, "خبر", "خبران", "أخبار")).toBe("4 أخبار");
    expect(arabicCount(12, "خبر", "خبران", "أخبار")).toBe("12 خبر");
  });

  it("ملخص بوت النشر يعد الأخبار والمحررين", () => {
    const items = [
      item({ person: "علي الحازمي" }),
      item({ person: "علي المراني" }),
      item({ person: "فايز الزيادي" }),
      item({ person: "علي الحازمي" }),
    ];
    expect(summarizeDeskAgentDetail("publisher", items, [])).toBe("4 أخبار نُشرت اليوم · من 3 محررين");
    expect(summarizeDeskAgentDetail("publisher", [], [])).toBe("لم يُنشر شيء عبر «نشر سبق» اليوم");
  });

  it("ملخص المترجم يذكر اللغتين، والتغريدات ما ينتظرك", () => {
    const groups = [
      { key: "en", label: "English", count: 6 },
      { key: "ur", label: "اردو", count: 7 },
    ];
    expect(summarizeDeskAgentDetail("translator", Array.from({ length: 13 }, () => item({})), groups)).toBe(
      "13 ترجمة اليوم · English 6 · اردو 7",
    );
    const tweets = [item({ tag: { label: "تنتظرك", tone: "wait" } }), item({ tag: { label: "نُشرت", tone: "ok" } })];
    expect(summarizeDeskAgentDetail("tweets", tweets, [])).toBe("مقترحان اليوم · 1 بانتظارك");
  });

  it("العدّ العربي في ملخص المناوبة والجدولة", () => {
    const four = Array.from({ length: 4 }, () => item({}));
    expect(summarizeDeskAgentDetail("duty", four, [])).toBe("4 تنبيهات اليوم");
    expect(summarizeDeskAgentDetail("duty", four.slice(0, 1), [])).toBe("1 تنبيه اليوم");
    expect(summarizeDeskAgentDetail("schedule", Array.from({ length: 16 }, () => item({})), [])).toBe("16 مادة مجدولة قادمة");
  });
});

describe("riyadhDayLabel", () => {
  const now = new Date("2026-12-01T15:00:00Z"); // 18:00 الرياض
  it("اليوم بلا وسم، والغد «غدًا»، وما بعده يوم/شهر", () => {
    expect(riyadhDayLabel(new Date("2026-12-01T20:00:00Z"), now)).toBeNull(); // 23:00 الرياض
    expect(riyadhDayLabel(new Date("2026-12-01T21:30:00Z"), now)).toBe("غدًا"); // 00:30 الرياض
    expect(riyadhDayLabel(new Date("2026-12-04T09:00:00Z"), now)).toBe("4/12");
  });
});

describe("تصميم V2 — السطر الرمادي والأقسام والأرقام", () => {
  it("السطر الرمادي يتجاهل الفارغ", () => {
    expect(deskMetaLine(["العالم", null, " ", "حساب البوت العام"])).toBe("العالم · حساب البوت العام");
    expect(deskMetaLine([null, ""])).toBeNull();
  });

  it("صباحًا ومساءً بتوقيت الرياض", () => {
    expect(riyadhPeriodLabel("2026-12-01T08:30:00Z")).toBe("صباحًا"); // 11:30
    expect(riyadhPeriodLabel("2026-12-01T09:00:00Z")).toBe("مساءً"); // 12:00
    expect(riyadhPeriodLabel(null)).toBeNull();
  });

  it("بوت النشر: الأخبار والمحررون وآخر نشر", () => {
    const items = [
      item({ person: "علي", at: "2026-12-01T15:22:00Z" }),
      item({ person: null, group: "حساب البوت العام" }),
      item({ person: "سارة" }),
      item({ person: "علي" }),
    ];
    expect(deskAgentStats("publisher", items, [])).toEqual([
      { value: "4", label: "أخبار اليوم", tone: null },
      { value: "2", label: "محررين", tone: null },
      { value: "18:22", label: "آخر نشر", tone: null },
    ]);
    expect(deskAgentStats("publisher", [], [])[2].value).toBe("—");
  });

  it("المناوبة: بداية العمل وما تعذّر إرساله بالأحمر", () => {
    const items = [
      item({ dot: "green" }),
      item({ dot: "green" }),
      item({}),
      item({ dot: "red", tag: { label: "تعذّر الإرسال", tone: "bad" } }),
    ];
    expect(deskAgentStats("duty", items, [])).toEqual([
      { value: "4", label: "تنبيهات", tone: null },
      { value: "2", label: "بداية عمل", tone: null },
      { value: "1", label: "تعذّر إرساله", tone: "bad" },
    ]);
    expect(deskAgentStats("duty", items.slice(0, 1), [])[2].tone).toBeNull();
  });

  it("الجدولة: التالية وعدد الغد، والمترجم: اللغتان", () => {
    const sched = [item({ at: "2026-12-01T15:15:00Z", section: "اليوم" }), item({ section: "غدًا" }), item({ section: "غدًا" })];
    expect(deskAgentStats("schedule", sched, []).map((s) => s.value)).toEqual(["3", "18:15", "2"]);
    const groups = [
      { key: "en", label: "English", count: 6 },
      { key: "ur", label: "اردو", count: 7 },
    ];
    expect(deskAgentStats("translator", Array.from({ length: 13 }, () => item({})), groups)).toEqual([
      { value: "13", label: "ترجمة", tone: null },
      { value: "6", label: "English", tone: null },
      { value: "7", label: "اردو", tone: null },
    ]);
  });
});
