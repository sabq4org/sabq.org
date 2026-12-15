/**
 * «المراسلون» في لوحة التحكم (تصور 2026-12-15، البوت رحّال).
 * إنتاج المراسلين هذا الشهر، صحة تراخيصهم، ما ينتظر قرار المسؤول، والتغطية حسب المدينة.
 * القائمة من /api/admin/reporters (سريعة)، والأرقام من /api/admin/reporters/pulse.
 */
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { DashboardLayout } from "@/components/DashboardLayout";
import {
  AsideRow,
  Num,
  PageTop,
  PortalHero,
  PortalPage,
  PortalRoot,
  Sec,
  Spark,
  todayLong,
} from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { apiRequest, apiUrl, queryClient } from "@/lib/queryClient";
import { isInstitutionalMediaByline } from "@shared/mediaLicense";
import { useToast } from "@/hooks/use-toast";
import {
  agoAr,
  daysSince,
  formatCount,
  Ico,
  LICENSE_META,
  LICENSE_ORDER,
  licenseKey,
  LicenseDot,
  licenseLine,
  PersonMark,
  remindedRecently,
  TEAM_CSS,
  ToolSearch,
  ToolTab,
  useRemind,
  usePendingApplications,
  type LicenseKey,
} from "@/components/team-pages/teamUi";
import {
  ReporterFile,
  REPORTERS_KEY,
  REPORTERS_PULSE_KEY,
  type ReporterPulse,
  type ReporterSummary,
} from "@/components/team-pages/ReporterFile";

type SortBy = "active" | "login" | "city";
/** المراسل | المدينة | الترخيص | آخر خبر | آخر 14 يومًا | هذا الشهر | › */
const REPORTER_COLS = "minmax(200px,1.4fr) minmax(110px,1fr) minmax(110px,.9fr) minmax(100px,.8fr) minmax(130px,1fr) minmax(120px,.9fr) 30px";
const INACTIVE_DAYS = 30;

type Decision = {
  id: string;
  reporter: ReporterSummary;
  kind: "approve" | "renew" | "inactive";
  icon: string;
  tone: string;
  title: string;
  line: string;
  age: { text: string; tone: string };
};

export default function ReportersPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [licFilter, setLicFilter] = useState<LicenseKey | "all">("all");
  const [city, setCity] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortBy>("active");
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [openTab, setOpenTab] = useState<"perf" | "news" | "lic">("perf");
  const [allCards, setAllCards] = useState(false);

  const listQ = useQuery<{ reporters: ReporterSummary[] }>({ queryKey: [REPORTERS_KEY] });
  const pulseQ = useQuery<{ reporters: Record<string, ReporterPulse> }>({ queryKey: [REPORTERS_PULSE_KEY] });
  const reporters = Array.isArray(listQ.data?.reporters) ? listQ.data.reporters : [];
  const pulse = pulseQ.data?.reporters ?? {};
  const pendingApps = usePendingApplications("/api/admin/correspondent-applications");
  const remind = useRemind(REPORTERS_PULSE_KEY);

  const approve = useMutation({
    mutationFn: async (r: ReporterSummary) =>
      apiRequest(`/api/admin/reporters/${r.id}/media-license-approve`, {
        method: "POST",
        body: "{}",
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: (_d, r) => {
      queryClient.invalidateQueries({ queryKey: [REPORTERS_KEY] });
      toast({ title: `اعتُمد ترخيص ${r.name}` });
    },
    onError: (e: Error) => toast({ title: "تعذر الاعتماد", description: e.message, variant: "destructive" }),
  });

  const p = (id: string): ReporterPulse | undefined => pulse[id];

  const totals = useMemo(() => {
    let month = 0;
    let views = 0;
    let pending = 0;
    let active7 = 0;
    let published = 0;
    for (const r of reporters) {
      const x = pulse[r.id];
      // «صحيفة سبق» حساب مؤسسي: لا يدخل أرقام المراسلين الميدانيين ولا ترتيبهم
      if (!x || isInstitutionalMediaByline(r.id)) continue;
      month += x.monthPublished;
      views += x.monthViews;
      pending += x.pending;
      if (x.monthPublished > 0) published += 1;
      if (x.last14.slice(7).some((v) => v > 0)) active7 += 1;
    }
    return { month, views, pending, active7, published, avg: month ? Math.round(views / month) : 0 };
  }, [reporters, pulse]);

  const licCounts = useMemo(() => {
    const c = Object.fromEntries(LICENSE_ORDER.map((k) => [k, 0])) as Record<LicenseKey, number>;
    for (const r of reporters) c[licenseKey(r.mediaLicense)] += 1;
    return c;
  }, [reporters]);

  const cities = useMemo(() => {
    const m = new Map<string, { n: number; people: number }>();
    for (const r of reporters) {
      const c = r.city?.trim() || "بلا مدينة";
      const cur = m.get(c) ?? { n: 0, people: 0 };
      cur.n += p(r.id)?.monthPublished ?? 0;
      cur.people += 1;
      m.set(c, cur);
    }
    return Array.from(m.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.n - a.n || b.people - a.people || a.name.localeCompare(b.name, "ar"));
  }, [reporters, pulse]);
  const coveredCities = cities.filter((c) => c.n > 0 && c.name !== "بلا مدينة").length;
  const realCities = cities.filter((c) => c.name !== "بلا مدينة").length;
  const maxCity = Math.max(...cities.map((c) => c.n), 1);
  const silentCities = cities.filter((c) => c.n === 0 && c.name !== "بلا مدينة");

  const top = useMemo(
    () =>
      reporters
        .filter((r) => !isInstitutionalMediaByline(r.id))
        .sort((a, b) => (p(b.id)?.monthPublished ?? 0) - (p(a.id)?.monthPublished ?? 0))[0],
    [reporters, pulse],
  );

  const decisions: Decision[] = useMemo(() => {
    const out: Decision[] = [];
    const rank = { approve: 0, renew: 1, inactive: 2 };
    for (const r of reporters) {
      const k = licenseKey(r.mediaLicense);
      const x = p(r.id);
      if (k === "rev") {
        out.push({
          id: `a-${r.id}`,
          reporter: r,
          kind: "approve",
          icon: "shield",
          tone: "c-b",
          title: `${r.name} رفع ترخيصه الجديد`,
          line: `${r.mediaLicense.number ? `رقم الترخيص ${r.mediaLicense.number}. ` : ""}أخباره تنتظر اعتماده لتُنشر.`,
          age: { text: agoAr(r.mediaLicense.submittedAt).replace("قبل", "منذ"), tone: "t-a" },
        });
      } else if (k === "soon" || k === "exp") {
        out.push({
          id: `r-${r.id}`,
          reporter: r,
          kind: "renew",
          icon: "clock",
          tone: k === "exp" ? "c-r" : "c-a",
          title: k === "exp" ? `ترخيص ${r.name} منتهٍ` : `ترخيص ${r.name} ${licenseLine(r.mediaLicense)}`,
          line: k === "exp" ? "أخباره لا تُنشر حتى يجدده." : "بعد انتهائه تتوقف أخباره عن النشر حتى يجدده.",
          age: { text: r.city || "—", tone: "t-n" },
        });
      }
      const idle = daysSince(x?.lastPublishedAt ?? null);
      if (x && x.monthPublished === 0 && (idle === null || idle >= INACTIVE_DAYS)) {
        out.push({
          id: `i-${r.id}`,
          reporter: r,
          kind: "inactive",
          icon: "mic",
          tone: "c-n",
          title: idle === null ? `${r.name} لم ينشر خبرًا بعد` : `${r.name} بلا خبر منذ ${idle} يومًا`,
          line: k === "none" ? "ولم يرفع ترخيصه بعد. هل ما زال مراسلًا لسبق؟" : "هل ما زال مراسلًا لسبق؟",
          age: { text: r.city || "—", tone: "t-n" },
        });
      }
    }
    return out.sort((a, b) => rank[a.kind] - rank[b.kind]);
  }, [reporters, pulse]);
  const shownDecisions = allCards ? decisions : decisions.slice(0, 3);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = reporters.filter((r) => {
      if (licFilter !== "all" && licenseKey(r.mediaLicense) !== licFilter) return false;
      if (city && (r.city?.trim() || "بلا مدينة") !== city) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.city?.toLowerCase().includes(q) ?? false) ||
        (r.email?.toLowerCase().includes(q) ?? false) ||
        (r.mediaLicense?.number?.toLowerCase().includes(q) ?? false)
      );
    });
    const t = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);
    return list.sort((a, b) => {
      const inst = Number(isInstitutionalMediaByline(b.id)) - Number(isInstitutionalMediaByline(a.id));
      if (inst) return inst;
      if (sortBy === "login") return t(b.lastLoginAt) - t(a.lastLoginAt);
      if (sortBy === "city") return (a.city || "ي").localeCompare(b.city || "ي", "ar") || a.name.localeCompare(b.name, "ar");
      return (
        (p(b.id)?.monthPublished ?? 0) - (p(a.id)?.monthPublished ?? 0) ||
        t(p(b.id)?.lastPublishedAt) - t(p(a.id)?.lastPublishedAt) ||
        a.name.localeCompare(b.name, "ar")
      );
    });
  }, [reporters, pulse, licFilter, city, sortBy, search]);

  const open = openId ? reporters.find((r) => r.id === openId) : undefined;
  const openFile = (id: string, tab: "perf" | "news" | "lic" = "perf") => {
    setOpenTab(tab);
    setOpenId(id);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const tips: PortalTip[] = [];
  const firstApprove = decisions.findIndex((d) => d.kind === "approve");
  if (firstApprove >= 0 && firstApprove < 3) {
    const d = decisions[firstApprove];
    tips.push({
      say: <>{d.reporter.name} رفع ترخيصه الجديد {agoAr(d.reporter.mediaLicense.submittedAt)}، وأخباره موقوفة عن النشر حتى تعتمده.</>,
      target: `decide-${firstApprove}`,
      action: { label: "افتح ترخيصه", run: () => openFile(d.reporter.id, "lic") },
    });
  }
  if (silentCities.length && pulseQ.data) {
    tips.push({
      say: (
        <>
          {silentCities.length === 1 ? `${silentCities[0].name} بلا خبر` : `${silentCities.length} مدن بلا خبر`} هذا الشهر رغم أن فيها مراسلًا.
        </>
      ),
      target: "cities",
      action: { label: "اعرض مراسليها", run: () => setCity(silentCities[0].name) },
    });
  }
  if (top && (p(top.id)?.monthPublished ?? 0) > 0) {
    tips.push({
      say: (
        <>
          أنشطهم هذا الشهر {top.name} بـ <Num>{p(top.id)?.monthPublished}</Num> {(p(top.id)?.monthPublished ?? 0) > 10 ? "خبرًا" : "أخبار"}.
        </>
      ),
      target: `rep-${top.id}`,
      action: { label: "افتح ملفه", run: () => openFile(top.id) },
    });
  }
  if (!tips.length && !listQ.isLoading) {
    tips.push({ say: <>لا شيء ينتظر قرارك الآن. أخبرك هنا حين يرفع مراسل ترخيصه أو يغيب.</>, home: true });
  }

  const pageTop = (
    <PageTop
      title="المراسلون"
      sub="مراسلو سبق في المناطق: إنتاجهم، وتراخيصهم، وما ينتظر قرارك."
      actions={
        <>
          <button type="button" className="pp-btn s" onClick={() => navigate("/dashboard/correspondents")} data-testid="button-join-requests">
            <Ico name="users" />
            طلبات الانضمام
            {pendingApps ? <span className="pp-cnt pp-num">{pendingApps}</span> : null}
          </button>
          <button
            type="button"
            className="pp-btn s"
            onClick={() => {
              listQ.refetch();
              pulseQ.refetch();
            }}
            disabled={listQ.isFetching || pulseQ.isFetching}
            data-testid="button-refresh-reporters"
          >
            <Ico name="refresh" />
            تحديث
          </button>
        </>
      }
    />
  );

  return (
    <DashboardLayout>
      <div className="tp-kpis mx-auto max-w-[1240px] pb-10" dir="rtl">
        <PortalRoot>
          <style>{TEAM_CSS}</style>
          {open ? (
            <>
              {pageTop}
              <ReporterFile
                key={open.id}
                reporter={open}
                pulse={p(open.id)}
                teamAvg={totals.avg}
                initialTab={openTab}
                onBack={() => setOpenId(null)}
              />
            </>
          ) : (
            <PortalPage bot="rahhal" tips={tips} pageKey="admin-reporters-list">
              {pageTop}
              {listQ.isError ? (
                <div className="pp-grp">
                  <div className="pp-empty">
                    تعذر جلب قائمة المراسلين.{" "}
                    <button type="button" className="pp-btn sm sb" onClick={() => listQ.refetch()}>
                      أعد المحاولة
                    </button>
                  </div>
                </div>
              ) : null}
              <PortalHero
                testId="reporters-hero"
                eyebrow={
                  <>
                    <span className="pp-pulse" />
                    {todayLong()}
                  </>
                }
                big={
                  <>
                    <Num>{pulseQ.data ? formatCount(totals.month) : "—"}</Num> {totals.month > 10 || totals.month === 0 ? "خبرًا ميدانيًا" : "أخبار ميدانية"}
                  </>
                }
                unit="هذا الشهر"
                say={
                  listQ.isLoading ? (
                    "…"
                  ) : (
                    <>
                      <b className="pp-num">{totals.published}</b> من <b className="pp-num">{reporters.length}</b> مراسلين نشروا هذا الشهر
                      {top && (p(top.id)?.monthPublished ?? 0) > 0 ? (
                        <>
                          ، وأنشطهم <b>{top.name}</b>
                          {top.city ? <> من {top.city}</> : null}
                        </>
                      ) : null}
                      .{" "}
                      {decisions.length ? (
                        <>
                          أمامك <b className="pp-num">{decisions.length}</b> {decisions.length === 1 ? "أمر يخص" : "أمور تخص"} التراخيص والغياب.
                        </>
                      ) : (
                        <>لا شيء ينتظر قرارك.</>
                      )}
                    </>
                  )
                }
                extra={
                  <>
                    <div className="pp-eyebrow" style={{ marginTop: 10 }}>
                      التراخيص المهنية، اضغط لتصفية القائمة
                    </div>
                    <div className="pp-health" data-pp-target="health" role="group" aria-label="التراخيص المهنية">
                      {LICENSE_ORDER.filter((k) => licCounts[k] > 0).map((k) => (
                        <button
                          key={k}
                          type="button"
                          title={`${LICENSE_META[k].label}: ${licCounts[k]}`}
                          aria-label={`${LICENSE_META[k].label}: ${licCounts[k]}`}
                          style={{ flex: licCounts[k], background: LICENSE_META[k].color }}
                          className={licFilter !== "all" && licFilter !== k ? "dim" : ""}
                          onClick={() => setLicFilter(licFilter === k ? "all" : k)}
                          data-testid={`license-bar-${k}`}
                        />
                      ))}
                    </div>
                    <div className="pp-legend">
                      <button type="button" className={licFilter === "all" ? "on" : ""} onClick={() => setLicFilter("all")}>
                        الكل <Num>{reporters.length}</Num>
                      </button>
                      {LICENSE_ORDER.map((k) => (
                        <button
                          key={k}
                          type="button"
                          className={licFilter === k ? "on" : ""}
                          onClick={() => setLicFilter(licFilter === k ? "all" : k)}
                          data-testid={`license-legend-${k}`}
                        >
                          <i style={{ background: LICENSE_META[k].color }} />
                          {LICENSE_META[k].label} <Num>{licCounts[k]}</Num>
                        </button>
                      ))}
                    </div>
                  </>
                }
                aside={
                  <>
                    <AsideRow label="قراءات أخبارهم" value={<Num>{pulseQ.data ? formatCount(totals.views) : "—"}</Num>} />
                    <AsideRow label="بانتظار المحرر" value={<Num>{pulseQ.data ? totals.pending : "—"}</Num>} />
                    <AsideRow label="نشطون آخر 7 أيام" value={<Num>{pulseQ.data ? totals.active7 : "—"}</Num>} />
                    <AsideRow
                      label="مدن مغطاة"
                      value={
                        <>
                          <Num>{coveredCities}</Num> من <Num>{realCities}</Num>
                        </>
                      }
                    />
                  </>
                }
              />

              <div className="pp-grid2">
                <div>
                  <Sec title="بانتظار قرارك" aside={decisions.length > 3 ? undefined : decisions.length ? "الأهم أولًا" : undefined} />
                  <div className="pp-cards" data-testid="reporters-decisions">
                    {shownDecisions.length === 0 ? (
                      <div className="pp-grp" style={{ margin: 0 }}>
                        <div className="pp-empty">{listQ.isLoading ? "جارٍ التحميل…" : "لا شيء ينتظر قرارك الآن."}</div>
                      </div>
                    ) : (
                      shownDecisions.map((d, i) => {
                        const r = d.reporter;
                        const reminded = remindedRecently(p(r.id)?.lastRemindedAt);
                        return (
                          <div key={d.id} className="pp-card" data-pp-target={`decide-${i}`} data-testid={`decision-${d.id}`}>
                            <div className={`pp-ico ${d.tone}`}>
                              <Ico name={d.icon} />
                            </div>
                            <div className="pp-tx">
                              <b>{d.title}</b>
                              <small>{d.line}</small>
                              <div className="pp-meta">
                                <span className={`pp-age ${d.age.tone}`}>{d.age.text}</span>
                              </div>
                            </div>
                            <div className="pp-end" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
                              {d.kind === "approve" ? (
                                <>
                                  {r.mediaLicense.hasFile ? (
                                    <button
                                      type="button"
                                      className="pp-btn sm s"
                                      onClick={() => window.open(apiUrl(`/api/admin/reporters/${r.id}/media-license-file`), "_blank", "noopener")}
                                    >
                                      <Ico name="file" />
                                      الملف
                                    </button>
                                  ) : null}
                                  <button
                                    type="button"
                                    className="pp-btn sm p"
                                    disabled={approve.isPending || !r.mediaLicense.hasFile}
                                    onClick={() => approve.mutate(r)}
                                    data-testid={`button-approve-${r.id}`}
                                  >
                                    <Ico name="check" />
                                    اعتمد
                                  </button>
                                </>
                              ) : d.kind === "renew" ? (
                                <button
                                  type="button"
                                  className="pp-btn sm sb"
                                  disabled={reminded || remind.isPending}
                                  onClick={() => remind.mutate({ url: `/api/admin/reporters/${r.id}/remind`, name: r.name })}
                                  data-testid={`button-remind-${r.id}`}
                                >
                                  <Ico name="mail" />
                                  {reminded ? `ذُكّر ${agoAr(p(r.id)?.lastRemindedAt)}` : "ذكّره بالتجديد"}
                                </button>
                              ) : r.email ? (
                                <a className="pp-btn sm sb" href={`mailto:${r.email}`}>
                                  <Ico name="mail" />
                                  راسله
                                </a>
                              ) : (
                                <button type="button" className="pp-btn sm sb" onClick={() => openFile(r.id, "lic")}>
                                  ملفه
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                    {decisions.length > 3 ? (
                      <button type="button" className="pp-btn sm s" style={{ alignSelf: "flex-start" }} onClick={() => setAllCards(!allCards)}>
                        {allCards ? "اعرض أقل" : `اعرض الكل (${decisions.length})`}
                      </button>
                    ) : null}
                  </div>
                </div>
                <div>
                  <Sec title="التغطية حسب المدينة" aside="أخبار هذا الشهر، اضغط لتصفية القائمة" />
                  <div className="pp-grp" style={{ margin: 0, padding: "14px 16px" }} data-pp-target="cities">
                    {cities.length === 0 ? (
                      <div className="pp-empty">لا مراسلين بعد.</div>
                    ) : (
                      cities.slice(0, 10).map((c) => (
                        <button
                          key={c.name}
                          type="button"
                          className="pp-cbar"
                          onClick={() => setCity(city === c.name ? null : c.name)}
                          style={{ border: 0, background: city === c.name ? "var(--pp-soft)" : "none", width: "100%", borderRadius: 10, padding: "5px 6px", color: "inherit", textAlign: "right" }}
                          data-testid={`city-${c.name}`}
                        >
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
                          <div className="pp-bar">
                            <i style={{ width: `${(c.n / maxCity) * 100}%` }} />
                          </div>
                          <b className="pp-num" style={{ color: c.n ? "var(--pp-ink)" : "var(--pp-r)", textAlign: "left" }}>
                            {pulseQ.data ? c.n : "—"}
                          </b>
                        </button>
                      ))
                    )}
                    {silentCities.length && pulseQ.data ? (
                      <div className="pp-meta" style={{ marginTop: 8 }}>
                        <Ico name="pin" size={14} />
                        بلا خبر هذا الشهر: {silentCities.map((c) => c.name).join("، ")}
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="tp-tools">
                <div className="tp-tabs">
                  <ToolTab on={sortBy === "active" && licFilter === "all"} onClick={() => { setSortBy("active"); setLicFilter("all"); }} count={reporters.length} testId="sort-active">
                    الأنشط
                  </ToolTab>
                  <ToolTab on={sortBy === "login" && licFilter === "all"} onClick={() => { setSortBy("login"); setLicFilter("all"); }} testId="sort-login">
                    آخر دخول
                  </ToolTab>
                  <ToolTab on={sortBy === "city" && licFilter === "all"} onClick={() => { setSortBy("city"); setLicFilter("all"); }} testId="sort-city">
                    المدينة
                  </ToolTab>
                  {LICENSE_ORDER.some((k) => k !== "ok" && licCounts[k] > 0) ? <span className="tp-sep" /> : null}
                  {LICENSE_ORDER.filter((k) => k !== "ok" && licCounts[k] > 0).map((k) => (
                    <ToolTab
                      key={k}
                      on={licFilter === k}
                      onClick={() => setLicFilter(licFilter === k ? "all" : k)}
                      count={licCounts[k]}
                      dot={LICENSE_META[k].color}
                      testId={`lic-filter-${k}`}
                    >
                      {LICENSE_META[k].label}
                    </ToolTab>
                  ))}
                  {city ? (
                    <ToolTab on onClick={() => setCity(null)}>
                      {city} <Ico name="x" size={14} />
                    </ToolTab>
                  ) : null}
                </div>
                <ToolSearch value={search} onChange={setSearch} placeholder="الاسم أو المدينة أو رقم الترخيص" testId="input-search-reporters" />
              </div>
              <div className="tp-tbl" style={{ ["--tp-cols" as string]: REPORTER_COLS }} data-testid="reporters-list">
                <div className="tp-head" aria-hidden="true">
                  <span>المراسل</span>
                  <span>المدينة</span>
                  <span>الترخيص</span>
                  <span>آخر خبر</span>
                  <span>آخر 14 يومًا</span>
                  <span>هذا الشهر</span>
                  <span />
                </div>
                {listQ.isLoading ? (
                  <div className="pp-empty">جارٍ التحميل…</div>
                ) : filtered.length === 0 ? (
                  <div className="pp-empty">
                    لا مراسلين بهذا الاختيار.{" "}
                    <button
                      type="button"
                      className="pp-btn sm sb"
                      onClick={() => {
                        setLicFilter("all");
                        setCity(null);
                        setSearch("");
                      }}
                    >
                      اعرض الكل
                    </button>
                  </div>
                ) : (
                  filtered.map((r) => {
                    const x = p(r.id);
                    const inst = isInstitutionalMediaByline(r.id);
                    const d = (x?.monthPublished ?? 0) - (x?.prevMonthPublished ?? 0);
                    const last = x?.lastPublishedAt ? agoAr(x.lastPublishedAt) : x ? "لم ينشر بعد" : "—";
                    return (
                      <button
                        key={r.id}
                        type="button"
                        className={`tp-tr${inst ? " pin" : ""}`}
                        onClick={() => openFile(r.id)}
                        data-pp-target={`rep-${r.id}`}
                        data-testid={`reporter-row-${r.id}`}
                      >
                        <div className="tp-who">
                          <PersonMark name={r.name} img={r.profileImageUrl} />
                          <div style={{ minWidth: 0 }}>
                            <b style={inst ? { color: "var(--pp-ink2)" } : undefined}>{r.name}</b>
                            <small>{inst ? "حساب مؤسسي، خارج الترتيب" : `آخر خبر ${last}`}</small>
                          </div>
                        </div>
                        <div className="tp-cell">
                          <Ico name="pin" size={14} />
                          {r.city || "بلا مدينة"}
                        </div>
                        <div>{inst ? <span className="tp-st" style={{ color: "var(--pp-ink3)" }}>لا يحتاج</span> : <LicenseDot ml={r.mediaLicense} />}</div>
                        <div className="tp-cell">{last}</div>
                        <div className="tp-strip">{x ? <Spark values={x.last14} color={x.monthPublished ? "#1E9BE6" : "#C6D0DA"} deskOnly={false} /> : null}</div>
                        <div className="tp-num" style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span className="tp-n pp-num">{x ? formatCount(x.monthPublished) : "—"}</span>
                          <small style={{ color: "var(--pp-ink3)", fontSize: 12 }}>{(x?.monthPublished ?? 0) > 10 || !x?.monthPublished ? "خبرًا" : "أخبار"}</small>
                          {x && !inst ? (
                            <span className={`tp-delta pp-num${d > 0 ? " up" : ""}`} title="الفرق عن الشهر الماضي">
                              {d > 0 ? `+${d}` : d}
                            </span>
                          ) : null}
                        </div>
                        <div className="tp-go">
                          <Ico name="chev" size={16} />
                        </div>
                        <div className="tp-meta">
                          <span style={{ display: "inline-flex", gap: 3, alignItems: "center", color: "var(--pp-ink3)" }}>
                            <Ico name="pin" size={13} />
                            {r.city || "بلا مدينة"}
                          </span>
                          {inst ? null : <LicenseDot ml={r.mediaLicense} />}
                        </div>
                      </button>
                    );
                  })
                )}
                <div className="tp-foot">
                  <span>الخط الصغير: أخباره المنشورة آخر 14 يومًا. الرقم ما نشره هذا الشهر، وبجانبه الفرق عن الشهر الماضي.</span>
                  <span>
                    عرض <Num>{filtered.length}</Num> من <Num>{reporters.length}</Num>
                  </span>
                </div>
              </div>
            </PortalPage>
          )}
        </PortalRoot>
      </div>
    </DashboardLayout>
  );
}
