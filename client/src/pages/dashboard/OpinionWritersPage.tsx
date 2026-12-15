/**
 * «كتّاب الرأي» في لوحة التحكم (تصور 2026-12-15، البوت مِداد).
 * أسبوع النشر يومًا بيوم، ما ينتظر قرار المسؤول، والتزام كل كاتب في آخر 12 أسبوعًا.
 * القائمة من /api/admin/opinion-writers، والأسبوع والسلسلة من /api/admin/opinion-writers/pulse.
 */
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { DashboardLayout } from "@/components/DashboardLayout";
import {
  AsideRow,
  Chip,
  Num,
  PageTop,
  PortalHero,
  PortalPage,
  PortalRoot,
  SearchBox,
  Sec,
} from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { OPINION_WRITERS_PER_DAY_CAP } from "@shared/opinionWriterConstants";
import {
  agoAr,
  dateAr,
  formatCompact,
  formatCount,
  Ico,
  LICENSE_META,
  licenseKey,
  PersonMark,
  remindedRecently,
  TEAM_CSS,
  useRemind,
  usePendingApplications,
} from "@/components/team-pages/teamUi";
import {
  COMMIT_META,
  commitLabel,
  slotText,
  useScheduleSave,
  WEEK_META,
  WEEKDAYS,
  WriterFile,
  WRITERS_KEY,
  WRITERS_PULSE_KEY,
  type Commitment,
  type WriterPulse,
  type WriterSummary,
} from "@/components/team-pages/WriterFile";
import { OpinionSlotChangePanel } from "./OpinionSlotChangePanel";

type Decision = {
  id: string;
  writer: WriterSummary;
  kind: "late" | "due" | "assign" | "license";
  icon: string;
  tone: string;
  title: string;
  line: string;
  age: { text: string; tone: string };
};

const COMMIT_ORDER: Commitment[] = ["ok", "due_soon", "late", "awaiting_first", "unassigned"];
const riyadhWeekday = () =>
  ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
    new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "Asia/Riyadh" }).format(new Date()),
  );

export default function OpinionWritersPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [filter, setFilter] = useState<Commitment | "all">("all");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [openTab, setOpenTab] = useState<"commit" | "arts" | "sched">("commit");
  const [showSlotPanel, setShowSlotPanel] = useState(false);
  const [allCards, setAllCards] = useState(false);

  const listQ = useQuery<{ writers: WriterSummary[] }>({ queryKey: [WRITERS_KEY] });
  const pulseQ = useQuery<{ weekStart: string; writers: Record<string, WriterPulse> }>({ queryKey: [WRITERS_PULSE_KEY] });
  const writers = Array.isArray(listQ.data?.writers) ? listQ.data.writers : [];
  const pulse = pulseQ.data?.writers ?? {};
  const weekStart = pulseQ.data?.weekStart;
  const pendingApps = usePendingApplications("/api/admin/opinion-author-applications");
  const remind = useRemind(WRITERS_PULSE_KEY);
  const save = useScheduleSave();
  const today = riyadhWeekday();
  const p = (id: string): WriterPulse | undefined => pulse[id];

  const approve = useMutation({
    mutationFn: async (w: WriterSummary) =>
      apiRequest(`/api/admin/opinion-writers/${w.id}/media-license-approve`, {
        method: "POST",
        body: "{}",
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: (_d, w) => {
      queryClient.invalidateQueries({ queryKey: [WRITERS_KEY] });
      toast({ title: `اعتُمد ترخيص ${w.name}` });
    },
    onError: (e: Error) => toast({ title: "تعذر الاعتماد", description: e.message, variant: "destructive" }),
  });

  const byDay = useMemo(() => {
    const m: WriterSummary[][] = Array.from({ length: 7 }, () => []);
    for (const w of writers) if (w.schedule?.active && w.schedule.weekday >= 0 && w.schedule.weekday < 7) m[w.schedule.weekday].push(w);
    for (const d of m) d.sort((a, b) => (a.schedule!.publishTime || "").localeCompare(b.schedule!.publishTime || ""));
    return m;
  }, [writers]);
  const dayCounts = byDay.map((d) => d.length);

  const stats = useMemo(() => {
    const active = writers.filter((w) => w.schedule?.active);
    const st = { published: 0, scheduled: 0, review: 0, waiting: 0, late: 0 };
    let month = 0;
    let hits = 0;
    const avgs: number[] = [];
    for (const w of writers) {
      const x = pulse[w.id];
      if (!x) continue;
      month += x.monthPublished;
      if (x.avgViews > 0) avgs.push(x.avgViews);
      if (w.schedule?.active) {
        if (x.thisWeek !== "none") st[x.thisWeek] += 1;
        hits += x.weeks12.slice(0, 11).filter((n) => n > 0).length;
      }
    }
    const avg = avgs.length ? Math.round(avgs.reduce((a, b) => a + b, 0) / avgs.length) : 0;
    return {
      expected: active.length,
      arrived: st.published + st.scheduled + st.review,
      st,
      month,
      avg,
      topAvg: avgs.length ? Math.max(...avgs) : 0,
      commitPct: active.length ? Math.round((hits / (active.length * 11)) * 100) : 0,
      unassigned: writers.filter((w) => !w.schedule?.active).length,
    };
  }, [writers, pulse]);

  const quietDay = useMemo(() => {
    let best = 0;
    for (let i = 1; i < 7; i++) if (dayCounts[i] < dayCounts[best]) best = i;
    return best;
  }, [dayCounts]);

  const decisions: Decision[] = useMemo(() => {
    const out: Decision[] = [];
    for (const w of writers) {
      const x = p(w.id);
      const slot = w.schedule?.active ? `${WEEKDAYS[w.schedule.weekday]} ${w.schedule.publishTime}` : "";
      if (w.schedule?.active && x?.thisWeek === "late") {
        const missed = x.weeks12.slice(-5, -1).filter((n) => n === 0).length;
        out.push({
          id: `l-${w.id}`,
          writer: w,
          kind: "late",
          icon: "clock",
          tone: "c-r",
          title: `${w.name} متأخر عن موعد ${WEEKDAYS[w.schedule.weekday]}`,
          line: `لم تصل مقالته هذا الأسبوع${missed ? `، وفاته ${missed} من آخر 4 أسابيع` : ""}.`,
          age: { text: slot, tone: "t-r" },
        });
      } else if (w.schedule?.active && (w.commitment === "due_soon" || (x?.thisWeek === "waiting" && w.schedule.weekday - today <= 1 && w.schedule.weekday >= today))) {
        out.push({
          id: `d-${w.id}`,
          writer: w,
          kind: "due",
          icon: "pen",
          tone: "c-a",
          title: `موعد ${w.name} ${w.schedule.weekday === today ? "اليوم" : "غدًا"} ${w.schedule.publishTime}`,
          line: "لم يرسل مقالته بعد.",
          age: { text: WEEKDAYS[w.schedule.weekday], tone: "t-a" },
        });
      }
      if (!w.schedule?.active) {
        out.push({
          id: `u-${w.id}`,
          writer: w,
          kind: "assign",
          icon: "cal",
          tone: "c-n",
          title: `${w.name} بلا يوم نشر`,
          line: `أقل الأيام ازدحامًا ${WEEKDAYS[quietDay]}، بـ ${dayCounts[quietDay]} ${dayCounts[quietDay] === 1 ? "كاتب" : "كتّاب"}.`,
          age: { text: w.lastArticle ? `آخر مقالة ${agoAr(w.lastArticle.publishedAt)}` : "لم ينشر بعد", tone: "t-n" },
        });
      }
      if (licenseKey(w.mediaLicense) === "rev") {
        out.push({
          id: `c-${w.id}`,
          writer: w,
          kind: "license",
          icon: "shield",
          tone: "c-b",
          title: `${w.name} رفع ترخيصًا جديدًا`,
          line: `${w.mediaLicense.number ? `${w.mediaLicense.number}. ` : ""}اطّلع على الملف ثم اعتمده.`,
          age: { text: agoAr(w.mediaLicense.submittedAt).replace("قبل", "منذ"), tone: "t-a" },
        });
      }
    }
    const rank = { late: 0, due: 1, license: 2, assign: 3 };
    return out.sort((a, b) => rank[a.kind] - rank[b.kind]);
  }, [writers, pulse, quietDay, today]);
  const shownDecisions = allCards ? decisions : decisions.slice(0, 4);

  const counts = useMemo(() => {
    const c = Object.fromEntries(COMMIT_ORDER.map((k) => [k, 0])) as Record<Commitment, number>;
    for (const w of writers) c[w.commitment] += 1;
    return c;
  }, [writers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rank: Record<Commitment, number> = { late: 0, due_soon: 1, awaiting_first: 2, unassigned: 3, ok: 4 };
    return writers
      .filter((w) => {
        if (filter !== "all" && w.commitment !== filter) return false;
        if (!q) return true;
        return (
          w.name.toLowerCase().includes(q) ||
          (w.jobTitle?.toLowerCase().includes(q) ?? false) ||
          (w.email?.toLowerCase().includes(q) ?? false)
        );
      })
      .sort(
        (a, b) =>
          rank[a.commitment] - rank[b.commitment] ||
          (a.schedule?.active ? a.schedule.weekday : 9) - (b.schedule?.active ? b.schedule.weekday : 9) ||
          a.name.localeCompare(b.name, "ar"),
      );
  }, [writers, filter, search]);

  const open = openId ? writers.find((w) => w.id === openId) : undefined;
  const openFile = (id: string, tab: "commit" | "arts" | "sched" = "commit") => {
    setOpenTab(tab);
    setOpenId(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const weekDates = Array.from({ length: 7 }, (_, i) =>
    weekStart ? new Date(new Date(weekStart).getTime() + i * 24 * 60 * 60 * 1000) : null,
  );

  const lateDay = byDay.findIndex((d) => d.some((w) => p(w.id)?.thisWeek === "late"));
  const tips: PortalTip[] = [];
  const firstLate = decisions.findIndex((d) => d.kind === "late");
  if (firstLate >= 0) {
    const d = decisions[firstLate];
    tips.push({
      say: <>{d.writer.name} لم يرسل مقالة {WEEKDAYS[d.writer.schedule!.weekday]}. أقترح تذكيره اليوم لا انتظار الأسبوع القادم.</>,
      target: lateDay >= 0 ? `day-${lateDay}` : `decide-${firstLate}`,
      action: remindedRecently(p(d.writer.id)?.lastRemindedAt)
        ? { label: "افتح ملفه", run: () => openFile(d.writer.id) }
        : { label: "ذكّره", run: () => remind.mutate({ url: `/api/admin/opinion-writers/${d.writer.id}/remind`, name: d.writer.name }) },
    });
  }
  const firstAssign = decisions.findIndex((d) => d.kind === "assign");
  if (firstAssign >= 0 && firstAssign < 4) {
    const d = decisions[firstAssign];
    tips.push({
      say: <>{d.writer.name} بلا يوم ثابت. {WEEKDAYS[quietDay]} أقل الأيام ازدحامًا.</>,
      target: `decide-${firstAssign}`,
      action: {
        label: `خصّص ${WEEKDAYS[quietDay]}`,
        run: () => save.mutate({ writerId: d.writer.id, weekday: quietDay, publishTime: "06:00", active: true, name: d.writer.name }),
      },
    });
  }
  if (!tips.length && !listQ.isLoading) {
    tips.push({
      say: stats.expected ? <>الأسبوع يسير كما يجب. أخبرك هنا إن تأخر كاتب عن موعده.</> : <>لا كتّاب بمواعيد بعد.</>,
      home: true,
    });
  }

  const lateNames = writers.filter((w) => w.schedule?.active && p(w.id)?.thisWeek === "late").map((w) => w.name);
  const waitingNames = writers.filter((w) => w.schedule?.active && p(w.id)?.thisWeek === "waiting").length;

  const pageTop = (
    <PageTop
      title="كتّاب الرأي"
      sub="موعد كل كاتب في الأسبوع، والتزامه، وتراخيصه."
      actions={
        <>
          <button
            type="button"
            className={`pp-btn ${showSlotPanel ? "sb" : "s"}`}
            onClick={() => setShowSlotPanel(!showSlotPanel)}
            aria-expanded={showSlotPanel}
            data-testid="button-slot-change"
          >
            <Ico name="cal" />
            فرصة تغيير الموعد
          </button>
          <button type="button" className="pp-btn s" onClick={() => navigate("/dashboard/opinion-author-applications")} data-testid="button-writer-requests">
            <Ico name="users" />
            طلبات الكتّاب
            {pendingApps ? <span className="pp-cnt pp-num">{pendingApps}</span> : null}
          </button>
        </>
      }
    />
  );

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-[1400px] pb-10" dir="rtl">
        <PortalRoot>
          <style>{TEAM_CSS}</style>
          {pageTop}
          {showSlotPanel ? (
            <div className="pp-panel" data-testid="slot-change-panel">
              <OpinionSlotChangePanel />
            </div>
          ) : null}
          {open ? (
            <WriterFile
              key={open.id}
              writer={open}
              pulse={p(open.id)}
              weekStart={weekStart}
              dayCounts={dayCounts}
              teamAvg={stats.avg}
              topAvg={stats.topAvg}
              initialTab={openTab}
              onBack={() => setOpenId(null)}
            />
          ) : (
            <PortalPage bot="midad" tips={tips} pageKey="admin-opinion-writers">
              {listQ.isError ? (
                <div className="pp-grp">
                  <div className="pp-empty">
                    تعذر جلب قائمة الكتّاب.{" "}
                    <button type="button" className="pp-btn sm sb" onClick={() => listQ.refetch()}>
                      أعد المحاولة
                    </button>
                  </div>
                </div>
              ) : null}
              <PortalHero
                testId="writers-hero"
                eyebrow={
                  <>
                    <span className="pp-pulse" />
                    {weekDates[0] && weekDates[6] ? (
                      <>
                        أسبوع {dateAr(weekDates[0])} إلى {dateAr(weekDates[6])}
                      </>
                    ) : (
                      "هذا الأسبوع"
                    )}
                  </>
                }
                big={
                  <>
                    <Num>{pulseQ.data ? stats.arrived : "—"}</Num> من <Num>{stats.expected}</Num>
                  </>
                }
                unit="مقالات هذا الأسبوع وصلت"
                say={
                  pulseQ.isLoading ? (
                    "…"
                  ) : (
                    <>
                      {stats.st.published ? <><b className="pp-num">{stats.st.published}</b> نُشرت في وقتها</> : "لم تُنشر مقالة بعد"}
                      {stats.st.scheduled ? <>، و<b className="pp-num">{stats.st.scheduled}</b> مجدولة</> : null}
                      {stats.st.review ? <>، و<b className="pp-num">{stats.st.review}</b> بانتظار مراجعة هيئة التحرير</> : null}.{" "}
                      {waitingNames ? <><b className="pp-num">{waitingNames}</b> لم تصل بعد ومواعيدها لم تأتِ. </> : null}
                      {lateNames.length ? (
                        <>
                          <b>متأخر:</b> {lateNames.slice(0, 3).join("، ")}
                          {lateNames.length > 3 ? ` و${lateNames.length - 3} غيرهم` : ""}.
                        </>
                      ) : null}
                    </>
                  )
                }
                extra={
                  <div className="pp-eyebrow" style={{ marginTop: 10, gap: 14 }}>
                    {Object.entries(WEEK_META).map(([k, v]) => (
                      <span key={k} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <i style={{ width: 9, height: 9, borderRadius: "50%", background: v.color, display: "inline-block" }} />
                        {v.label}
                      </span>
                    ))}
                  </div>
                }
                aside={
                  <>
                    <AsideRow label="مقالات هذا الشهر" value={<Num>{pulseQ.data ? stats.month : "—"}</Num>} />
                    <AsideRow label="متوسط قراءة المقالة" value={<Num>{pulseQ.data ? formatCount(stats.avg) : "—"}</Num>} />
                    <AsideRow label="نسبة الالتزام" value={<Num>{pulseQ.data ? `${stats.commitPct}%` : "—"}</Num>} />
                    <AsideRow label="كتّاب بلا يوم" value={<Num>{stats.unassigned}</Num>} />
                  </>
                }
              />

              <Sec title="أسبوع النشر" aside="اضغط اسم كاتب لفتح ملفه، والإطار الأزرق اليوم" />
              <div className="pp-wk" data-testid="week-board">
                {WEEKDAYS.map((d, i) => {
                  const ws = byDay[i];
                  return (
                    <div key={d} className={`pp-day${i === today ? " today" : ""}`} data-pp-target={`day-${i}`} data-testid={`week-day-${i}`}>
                      <h5>
                        {d}
                        <small>{weekDates[i] ? dateAr(weekDates[i]) : ""}</small>
                      </h5>
                      {ws.slice(0, 6).map((w) => {
                        const st = p(w.id)?.thisWeek;
                        const meta = st && st !== "none" ? WEEK_META[st] : null;
                        return (
                          <button
                            key={w.id}
                            type="button"
                            className="pp-pill"
                            onClick={() => openFile(w.id)}
                            title={meta?.label}
                            data-testid={`week-pill-${w.id}`}
                          >
                            <i style={{ background: meta?.color ?? "#C6D0DA" }} />
                            <span>{w.name}</span>
                          </button>
                        );
                      })}
                      {ws.length > 6 ? (
                        <button type="button" className="pp-pill" style={{ justifyContent: "center", color: "var(--pp-ink3)" }} onClick={() => setFilter("all")}>
                          و<Num>{ws.length - 6}</Num> غيرهم
                        </button>
                      ) : null}
                      {ws.length === 0 ? <div style={{ fontSize: 12.5, color: "var(--pp-ink3)" }}>لا كاتب</div> : null}
                      <div className="foot">
                        <Num>{ws.length}</Num> من <Num>{OPINION_WRITERS_PER_DAY_CAP}</Num>
                      </div>
                    </div>
                  );
                })}
              </div>

              <Sec title="بانتظار قرارك" aside={decisions.length ? "الأهم أولًا" : undefined} />
              {shownDecisions.length === 0 ? (
                <div className="pp-grp">
                  <div className="pp-empty">{listQ.isLoading ? "جارٍ التحميل…" : "لا شيء ينتظر قرارك الآن."}</div>
                </div>
              ) : (
                <div className="pp-decide" data-testid="writers-decisions">
                  {shownDecisions.map((d, i) => {
                    const w = d.writer;
                    const reminded = remindedRecently(p(w.id)?.lastRemindedAt);
                    return (
                      <div key={d.id} className="pp-card" data-pp-target={`decide-${i}`} data-testid={`decision-${d.id}`}>
                        <div className={`pp-ico ${d.tone}`}>
                          <Ico name={d.icon} />
                        </div>
                        <div className="pp-tx">
                          <b>{d.title}</b>
                          <small>{d.line}</small>
                          <div className="pp-meta">
                            <span className={`pp-age ${d.age.tone}`}>
                              <Num>{d.age.text}</Num>
                            </span>
                          </div>
                        </div>
                        <div className="pp-end">
                          {d.kind === "late" || d.kind === "due" ? (
                            <button
                              type="button"
                              className={`pp-btn sm ${d.kind === "late" ? "p" : "sb"}`}
                              disabled={reminded || remind.isPending}
                              onClick={() => remind.mutate({ url: `/api/admin/opinion-writers/${w.id}/remind`, name: w.name })}
                              data-testid={`button-remind-${w.id}`}
                            >
                              <Ico name="mail" />
                              {reminded ? `ذُكّر ${agoAr(p(w.id)?.lastRemindedAt)}` : d.kind === "late" ? "ذكّره" : "ذكّره الآن"}
                            </button>
                          ) : d.kind === "assign" ? (
                            <button
                              type="button"
                              className="pp-btn sm sb"
                              disabled={save.isPending}
                              onClick={() => save.mutate({ writerId: w.id, weekday: quietDay, publishTime: "06:00", active: true, name: w.name })}
                              data-testid={`button-assign-${w.id}`}
                            >
                              خصّص {WEEKDAYS[quietDay]}
                            </button>
                          ) : (
                            <>
                              <button type="button" className="pp-btn sm s" onClick={() => openFile(w.id, "sched")}>
                                <Ico name="file" />
                                الملف
                              </button>
                              <button
                                type="button"
                                className="pp-btn sm p"
                                disabled={approve.isPending || !w.mediaLicense.hasFile}
                                onClick={() => approve.mutate(w)}
                                data-testid={`button-approve-${w.id}`}
                              >
                                <Ico name="check" />
                                اعتمد
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {decisions.length > 4 ? (
                <button type="button" className="pp-btn sm s" style={{ marginTop: -8, marginBottom: 18 }} onClick={() => setAllCards(!allCards)}>
                  {allCards ? "اعرض أقل" : `اعرض الكل (${decisions.length})`}
                </button>
              ) : null}

              <div className="pp-tools">
                <div className="pp-chips">
                  <Chip on={filter === "all"} onClick={() => setFilter("all")} count={writers.length} testId="filter-all">
                    الكل
                  </Chip>
                  {COMMIT_ORDER.filter((k) => counts[k] > 0 || k === "late").map((k) => (
                    <Chip key={k} on={filter === k} onClick={() => setFilter(k)} count={counts[k]} testId={`filter-${k}`}>
                      {COMMIT_META[k].label}
                    </Chip>
                  ))}
                </div>
                <SearchBox value={search} onChange={setSearch} placeholder="الاسم أو التخصص" testId="input-search-writers" />
              </div>
              <div className="pp-grp" data-testid="writers-list">
                {listQ.isLoading ? (
                  <div className="pp-empty">جارٍ التحميل…</div>
                ) : filtered.length === 0 ? (
                  <div className="pp-empty">لا كتّاب بهذا الاختيار.</div>
                ) : (
                  filtered.map((w) => {
                    const x = p(w.id);
                    const lk = licenseKey(w.mediaLicense);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        className="pp-row btn"
                        style={{ width: "100%", border: 0, background: "none", textAlign: "right" }}
                        onClick={() => openFile(w.id)}
                        data-pp-target={`ow-${w.id}`}
                        data-testid={`writer-row-${w.id}`}
                      >
                        <PersonMark name={w.name} img={w.profileImageUrl} />
                        <div className="pp-tx">
                          <b>{w.name}</b>
                          <div className="pp-meta">
                            {w.jobTitle ? <span className="pp-tag t-n">{w.jobTitle}</span> : null}
                            <span>
                              <Num>{slotText(w)}</Num>
                            </span>
                            <span className={`pp-tag ${COMMIT_META[w.commitment].tone}`}>{commitLabel(w)}</span>
                            {lk !== "ok" ? <span className={`pp-tag ${LICENSE_META[lk].tone}`}>ترخيص: {LICENSE_META[lk].label}</span> : null}
                          </div>
                        </div>
                        <div className="pp-end">
                          {x ? (
                            <div className="pp-spark desk" style={{ width: "auto", height: "auto" }} title="آخر 12 أسبوعًا">
                              <div className="pp-streak">
                                {x.weeks12.map((n, i) => (
                                  <i key={i} className={n > 0 ? "on" : i === 11 ? "" : "miss"} />
                                ))}
                              </div>
                              <div style={{ fontSize: 11.5, color: "var(--pp-ink3)", marginTop: 3 }}>آخر 12 أسبوعًا</div>
                            </div>
                          ) : null}
                          <div style={{ minWidth: 80, textAlign: "left" }}>
                            <b className="pp-num" style={{ fontSize: 17 }}>
                              {x ? formatCompact(x.avgViews) : "—"}
                            </b>
                            <div style={{ fontSize: 12, color: "var(--pp-ink3)" }}>قراءة للمقالة</div>
                          </div>
                          <Ico name="chev" size={16} style={{ color: "var(--pp-ink3)" }} />
                        </div>
                      </button>
                    );
                  })
                )}
                <div className="pp-foot">
                  <Ico name="clock" size={15} />
                  المربعات: آخر 12 أسبوعًا، الأخضر وصلت فيه مقالة والوردي بلا مقالة، والأخير هذا الأسبوع.
                </div>
              </div>
            </PortalPage>
          )}
        </PortalRoot>
      </div>
    </DashboardLayout>
  );
}
