// صفحة النادي: /sports/club/:slug (رابط مقروء لأندية روشن، أو المعرّف لغيرها).
// النموذج المعتمد: https://claude.ai/artifact/JqoR6psDyztPZaT2PBXe6B (تبويب «النادي»).
// البيانات من /api/sports/team/:id و/api/sports/:comp/* القائمة (كاش الخادم).
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { NavigationBar } from "@/components/NavigationBar";
import { useCanonical } from "@/hooks/useCanonical";
import { SPORTS_LEAGUE_PAGES, clubPath, leaguePath, resolveClubId, roundNumber } from "@shared/sportsPages";
import NotFound from "@/pages/not-found";
import "@/styles/sports-pages.css";
import {
  ClubLink,
  ClubMesh,
  FollowButton,
  Logo,
  MatchRow,
  PlayerAvatar,
  ScoutBot,
  SportsNews,
  dayLabel,
  shortDate,
  timeLabel,
  type Fixture,
  type Scorer,
  type StandingRow,
} from "./sportsPageParts";

type TeamInfo = {
  id: number; name: string; logo: string; founded: number | null;
  venue: { name: string; city: string; capacity: number | null } | null;
};
type SquadPlayer = { id: number; name: string; position: string; number: number | null };
type TeamProfile = {
  team: TeamInfo;
  standing: StandingRow | null;
  competitionSlug: string | null;
  competitionName: string | null;
  fixtures: Fixture[];
  squad: SquadPlayer[];
};

const ORDINAL = ["", "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر"];
const POSITIONS = ["حراسة المرمى", "الدفاع", "الوسط", "الهجوم"];
const RES_LABEL: Record<string, string> = { W: "فوز", D: "تعادل", L: "خسارة" };

function resultFor(f: Fixture, teamId: number): "W" | "D" | "L" | null {
  if (!f.status.finished || f.goals.home == null || f.goals.away == null) return null;
  const mine = f.home.id === teamId ? f.goals.home : f.goals.away;
  const theirs = f.home.id === teamId ? f.goals.away : f.goals.home;
  return mine > theirs ? "W" : mine === theirs ? "D" : "L";
}

export default function SportsClubPage() {
  const params = useParams<{ slug: string }>();
  const id = resolveClubId(params.slug || "");
  if (!id) return <NotFound />;
  return <ClubView id={id} />;
}

function ClubView({ id }: { id: number }) {
  useCanonical(`https://sabq.org${clubPath(id)}`);
  const profile = useQuery<TeamProfile>({ queryKey: [`/api/sports/team/${id}`], staleTime: 60_000, refetchInterval: 60_000 });
  const p = profile.data && profile.data.team ? profile.data : null;
  const comp = p?.competitionSlug || null;
  const standings = useQuery<{ standings: StandingRow[] }>({ queryKey: [`/api/sports/${comp}/standings`], enabled: !!comp, staleTime: 60_000, refetchInterval: 60_000 });
  const scorers = useQuery<{ scorers: Scorer[] }>({ queryKey: [`/api/sports/${comp}/scorers`], enabled: !!comp, staleTime: 5 * 60_000, refetchInterval: 5 * 60_000 });

  const name = p?.team.name || "";
  useEffect(() => {
    if (name) document.title = `نادي ${name} — النتائج والترتيب والملعب | سبق`;
  }, [name]);

  const table = Array.isArray(standings.data?.standings) ? standings.data!.standings : [];
  const myRow = table.find((r) => r.team.id === id) || p?.standing || null;
  const league = SPORTS_LEAGUE_PAGES.find((l) => l.comp === comp) || null;

  const [showAll, setShowAll] = useState(false);
  const { played, nextMatch, dots, last5, all, tally, postponedNote } = useMemo(() => {
    const fx = (Array.isArray(p?.fixtures) ? p!.fixtures : []).filter((f) => roundNumber(f.round) != null && /الجولة/.test(f.round));
    const byRound = new Map<number, Fixture>();
    for (const f of fx) byRound.set(roundNumber(f.round)!, f);
    const finished = fx.filter((f) => f.status.finished).sort((a, b) => b.date.localeCompare(a.date));
    const upcoming = fx.filter((f) => !f.status.finished).sort((a, b) => a.date.localeCompare(b.date));
    const next = upcoming.find((f) => f.status.code !== "PST") || null;
    const lastRound = finished.reduce((mx, f) => Math.max(mx, roundNumber(f.round) || 0), 0);
    const d: { label: string; cls: string; text: string; title: string }[] = [];
    let postponed: Fixture | null = null;
    for (let r = 1; r <= lastRound; r++) {
      const f = byRound.get(r);
      const res = f ? resultFor(f, id) : null;
      if (res) {
        const opp = f!.home.id === id ? f!.away.name : f!.home.name;
        d.push({ label: `ج${r}`, cls: res, text: res === "W" ? "ف" : res === "D" ? "ت" : "خ", title: `${RES_LABEL[res]} أمام ${opp}` });
      } else {
        if (f && !postponed) postponed = f;
        d.push({ label: "مؤجلة", cls: "N", text: "·", title: f ? `مؤجلة أمام ${f.home.id === id ? f.away.name : f.home.name}` : "" });
      }
    }
    if (next) {
      const nr = roundNumber(next.round);
      if (nr && nr > lastRound) d.push({ label: "التالية", cls: "nx", text: String(nr), title: "" });
    }
    const t = { W: 0, D: 0, L: 0 };
    for (const f of finished) { const r = resultFor(f, id); if (r) t[r]++; }
    return {
      played: finished.length,
      nextMatch: next,
      dots: d,
      last5: finished.slice(0, 5),
      all: [...upcoming.slice().reverse(), ...finished],
      tally: t,
      postponedNote: postponed
        ? `مباراة الجولة ${roundNumber(postponed.round)} أمام ${postponed.home.id === id ? postponed.away.name : postponed.home.name} مؤجلة${postponed.date ? ` إلى ${shortDate(postponed.date)}` : ""}`
        : "",
    };
  }, [p, id]);

  const clubScorers = (Array.isArray(scorers.data?.scorers) ? scorers.data!.scorers : []).filter((s) => s.team.id === id).slice(0, 5);
  const neighbours = (() => {
    if (!myRow || !table.length) return [] as StandingRow[];
    const i = table.findIndex((r) => r.team.id === id);
    const start = Math.max(0, Math.min(i - 1, table.length - 4));
    return table.slice(start, start + 4);
  })();
  const squadGroups = POSITIONS.map((pos) => ({ pos, list: (Array.isArray(p?.squad) ? p!.squad : []).filter((s) => s.position === pos) })).filter((g) => g.list.length);
  const squadCount = Array.isArray(p?.squad) ? p!.squad.length : 0;

  if (profile.isLoading) {
    return (
      <div className="min-h-screen bg-[#F4F7FB]" dir="rtl">
        <Header />
        <NavigationBar />
        <main className="spg"><div className="spg-in"><div className="spg-skel" /><div className="spg-skel" /></div></main>
      </div>
    );
  }
  if (!p) {
    return (
      <div className="min-h-screen bg-[#F4F7FB]" dir="rtl">
        <Header />
        <NavigationBar />
        <main className="spg">
          <div className="spg-in" style={{ padding: "40px 20px", textAlign: "center" }}>
            <p style={{ fontSize: 17, fontWeight: 600 }}>تعذّر جلب بيانات النادي الآن.</p>
            <p style={{ color: "var(--mute)", marginTop: 6 }}>قد يكون مزوّد البيانات مشغولًا. أعد المحاولة بعد قليل.</p>
            <button type="button" className="spg-btn p" style={{ marginTop: 16 }} onClick={() => profile.refetch()}>أعد المحاولة</button>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const t = p.team;
  const rankWord = myRow ? ORDINAL[myRow.rank] || `رقم ${myRow.rank}` : "";
  const lead = [
    `${t.name} نادٍ سعودي${t.venue?.city ? ` مقره ${t.venue.city}` : ""}`,
    t.founded ? `، تأسس عام ${t.founded}` : "",
    t.venue?.name ? `، ويخوض مبارياته على ${t.venue.name}` : "",
    ".",
    p.competitionName ? ` يشارك هذا الموسم في ${p.competitionName}.` : "",
  ].join("");
  const updatedAt = profile.dataUpdatedAt || undefined;

  return (
    <div className="min-h-screen bg-[#F4F7FB]" dir="rtl">
      <Header />
      <NavigationBar />
      <main className="spg">
        <div className="spg-in">
          <nav className="spg-crumb" aria-label="مسار الصفحة">
            <Link href="/sports">الرياضة</Link>
            {p.competitionName ? <> › {league ? <Link href={leaguePath(league.slug)}>{p.competitionName}</Link> : p.competitionName}</> : null} › {t.name}
          </nav>

          <section className="spg-hero">
            <div>
              <span className="spg-kind">نادٍ{p.competitionName ? ` · ${p.competitionName}` : ""}</span>
              <h1>نادي {t.name}</h1>
              <p className="spg-sub">
                {t.venue?.city || ""}
                {myRow && p.competitionName ? `${t.venue?.city ? " · " : ""}المركز ${rankWord} في الترتيب الآن` : ""}
              </p>
              <p className="spg-lead">{lead}</p>
              <div className="spg-btns">
                <FollowButton keyword={t.name} label="تابع النادي" />
                <button
                  type="button"
                  className="spg-btn s"
                  onClick={() => {
                    setShowAll(true);
                    requestAnimationFrame(() => document.getElementById("club-matches")?.scrollIntoView({ behavior: "smooth", block: "start" }));
                  }}
                >
                  كل المباريات
                </button>
              </div>
            </div>
            <div className="spg-emb">
              <div className="spg-tile"><img src={t.logo} alt={`شعار نادي ${t.name}`} /></div>
            </div>
          </section>

          <dl className="spg-facts">
            <div><div><dt>التأسيس</dt><dd className="n">{t.founded || "—"}</dd></div></div>
            <div><div><dt>الملعب</dt><dd>{t.venue?.name || "—"}{t.venue?.city ? <small>{t.venue.city}</small> : null}</dd></div></div>
            <div><div><dt>السعة</dt><dd className="n">{t.venue?.capacity ? t.venue.capacity.toLocaleString("en-US") : "—"}</dd></div></div>
            <div><div><dt>الترتيب</dt><dd>{myRow ? rankWord : "—"}{myRow ? <small>{myRow.points} نقطة من {myRow.played} مباراة</small> : null}</dd></div></div>
          </dl>

          {dots.length ? (
            <section className="spg-strip" aria-label="موسمه في سطر">
              <h2>موسمه في سطر</h2>
              <p>
                {tally.W} فوز و{tally.D} تعادل و{tally.L} خسارة من {played} مباراة
                {postponedNote ? ` · ${postponedNote}` : ""}
              </p>
              <div className="spg-dots">
                {dots.map((d, i) => (
                  <div key={i} className="spg-dt" title={d.title}>
                    <b className={d.cls} style={{ animationDelay: `${i * 0.04}s` }}>{d.text}</b>
                    {d.label}
                  </div>
                ))}
              </div>
              {nextMatch ? (
                <div className="spg-next">
                  <small>المباراة القادمة · {dayLabel(nextMatch.date)} · {timeLabel(nextMatch.date)}</small>
                  <span className="vs">
                    <Logo src={nextMatch.home.logo} name={nextMatch.home.name} />
                    {nextMatch.home.name}
                    <span style={{ color: "var(--soft)" }}>×</span>
                    {nextMatch.away.name}
                    <Logo src={nextMatch.away.logo} name={nextMatch.away.name} />
                  </span>
                  {nextMatch.venue?.name ? <small>{nextMatch.venue.name}</small> : null}
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="spg-cols">
            <div>
              {last5.length || (showAll && all.length) ? (
                <div className="spg-blk" id="club-matches" style={{ scrollMarginTop: 80 }}>
                  <div className="spg-st"><h2>{showAll ? "كل مبارياته في الدوري" : "آخر النتائج"}</h2><span>المضيف يمينًا</span></div>
                  <div className="spg-grp">
                    {(showAll ? all : last5).map((f) => {
                      const r = resultFor(f, id);
                      return (
                        <MatchRow
                          key={f.id}
                          f={f}
                          meta={<>{f.round} · {shortDate(f.date)}{r ? <> · <span className={`spg-res ${r}`}>{RES_LABEL[r]}</span></> : null}</>}
                        />
                      );
                    })}
                    {!showAll && all.length > last5.length ? (
                      <button type="button" className="spg-nw" style={{ width: "100%", textAlign: "center", border: 0, background: "none", cursor: "pointer", color: "var(--link)", fontFamily: "inherit" }} onClick={() => setShowAll(true)}>
                        كل المباريات ({all.length})
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <SportsNews q={t.name} club={t.id} title={`أخبار ${t.name} في سبق`} note="أخبار الرياضة فقط" />
              {squadGroups.length ? (
                <div className="spg-blk">
                  <div className="spg-st"><h2>قائمة الفريق</h2><span>{squadCount} لاعبًا</span></div>
                  <div className="spg-grp">
                    <div className="spg-sq">
                      {squadGroups.map((g) => (
                        <div key={g.pos}>
                          <h3>{g.pos}</h3>
                          <ul>{g.list.map((s) => <li key={s.id}>{s.name}</li>)}</ul>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            <aside>
              <ScoutBot text="النتائج والترتيب تتجدد تلقائيًا من اشتراك سبق الرياضي." updatedAt={updatedAt} />
              {clubScorers.length ? (
                <div className="spg-blk">
                  <div className="spg-st"><h2>لاعبوه بين هدّافي الدوري</h2></div>
                  <div className="spg-grp">
                    {clubScorers.map((s, i) => (
                      <div key={s.id} className={`spg-row ${i === 0 ? "first" : ""}`}>
                        <PlayerAvatar src={s.photo} name={s.name} />
                        <div className="nm"><b>{s.name}</b><small>{s.assists ? `${s.assists} صناعة · ` : ""}{s.matches} مباراة</small></div>
                        <div className="big">{s.goals}<small>هدفًا</small></div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
              {neighbours.length ? (
                <div className="spg-blk">
                  <div className="spg-st"><h2>جيرانه في الترتيب</h2></div>
                  <div className="spg-grp">
                    <table>
                      <tbody>
                        {neighbours.map((r) => (
                          <tr key={r.team.id} className={r.team.id === id ? "me" : ""}>
                            <td className="rk">{r.rank}</td>
                            <td className="c"><ClubLink team={r.team} /></td>
                            <td className="pts">{r.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
              <ClubMesh title="أندية أخرى" teams={table.filter((r) => r.team.id !== id).slice(0, 12).map((r) => r.team)} />
            </aside>
          </div>
          <p className="spg-foot">البيانات من اشتراك سبق الرياضي (API-Football) · الأسماء معرّبة آليًا</p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
