// صفحة البطولة: /sports/league/:slug (أولها دوري روشن على /sports/league/roshn).
// النموذج المعتمد: https://claude.ai/artifact/JqoR6psDyztPZaT2PBXe6B (تبويب «البطولة»).
// البيانات من نقاط /api/sports/:comp/* القائمة (كاش الخادم، لا نداء جديد للمزوّد لكل زائر).
import { useEffect, useMemo } from "react";
import { Link, useParams } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { NavigationBar } from "@/components/NavigationBar";
import { useCanonical } from "@/hooks/useCanonical";
import { clubPath, leaguePageBySlug, leaguePath, roundNumber, seasonLabel } from "@shared/sportsPages";
import NotFound from "@/pages/not-found";
import "@/styles/sports-pages.css";
import {
  ClubLink,
  ClubMesh,
  FollowButton,
  FormDots,
  Logo,
  MatchRow,
  PlayerAvatar,
  ScoutBot,
  SportsNews,
  dayLabel,
  fullDate,
  signed,
  type Fixture,
  type Scorer,
  type StandingRow,
  type TeamRef,
} from "./sportsPageParts";

type Competition = { slug: string; name: string; logo: string | null; season: number | null; start: string | null; end: string | null; status: string };
type History = {
  previousSeason: number | null;
  champion: TeamRef | null;
  topScorer: { id: number; name: string; photo: string | null; team: TeamRef | null; goals: number } | null;
};
type Matches = { live: Fixture[]; today: Fixture[]; upcoming: Fixture[]; results: Fixture[] };

export default function SportsLeaguePage() {
  const params = useParams<{ slug: string }>();
  const page = leaguePageBySlug(params.slug || "");
  if (!page) return <NotFound />;
  return <LeagueView slug={page.slug} />;
}

function LeagueView({ slug }: { slug: string }) {
  const page = leaguePageBySlug(slug)!;
  const comp = page.comp;
  useCanonical(`https://sabq.org${leaguePath(page.slug)}`);
  useEffect(() => {
    document.title = `${page.name} — الترتيب والهدافون وحامل اللقب | سبق`;
  }, [page.name]);

  const comps = useQuery<{ competitions: Competition[] }>({ queryKey: ["/api/sports/competitions"], staleTime: 10 * 60_000 });
  const history = useQuery<{ history: History | null }>({ queryKey: [`/api/sports/${comp}/history`], staleTime: 30 * 60_000 });
  const standings = useQuery<{ standings: StandingRow[] }>({ queryKey: [`/api/sports/${comp}/standings`], staleTime: 60_000, refetchInterval: 60_000 });
  const scorers = useQuery<{ scorers: Scorer[] }>({ queryKey: [`/api/sports/${comp}/scorers`], staleTime: 5 * 60_000, refetchInterval: 5 * 60_000 });
  const matches = useQuery<Matches>({ queryKey: [`/api/sports/${comp}/matches`], staleTime: 60_000, refetchInterval: 60_000 });

  const meta = (Array.isArray(comps.data?.competitions) ? comps.data!.competitions : []).find((c) => c.slug === comp) || null;
  const table = Array.isArray(standings.data?.standings) ? standings.data!.standings : [];
  const top = Array.isArray(scorers.data?.scorers) ? scorers.data!.scorers.slice(0, 5) : [];
  const h = history.data?.history || null;
  const leader = table[0] || null;

  const { lastRound, nextRound, nextFixtures } = useMemo(() => {
    const m = matches.data;
    const results = Array.isArray(m?.results) ? m!.results : [];
    const upcoming = [...(Array.isArray(m?.live) ? m!.live : []), ...(Array.isArray(m?.today) ? m!.today : []), ...(Array.isArray(m?.upcoming) ? m!.upcoming : [])];
    const last = results.reduce((mx, f) => Math.max(mx, roundNumber(f.round) || 0), 0) || null;
    // الجولة التالية = جولة أقرب مباراة قادمة (المؤجلات من جولات سابقة لا تُحسب).
    const sorted = [...upcoming].sort((a, b) => a.date.localeCompare(b.date));
    const firstNew = sorted.find((f) => (roundNumber(f.round) || 0) > (last || 0)) || sorted[0];
    const nr = firstNew ? roundNumber(firstNew.round) : null;
    const seen = new Set<number>();
    const list = sorted.filter((f) => roundNumber(f.round) === nr && !seen.has(f.id) && seen.add(f.id));
    return { lastRound: last, nextRound: nr, nextFixtures: list };
  }, [matches.data]);

  const totalRounds = table.length >= 2 ? (table.length - 1) * 2 : null;
  const updatedAt = Math.max(standings.dataUpdatedAt || 0, scorers.dataUpdatedAt || 0) || undefined;

  // سباق الصدارة: أول خمسة، والعرض نسبة إلى نقاط المتصدر.
  const race = table.slice(0, 5);
  const maxPts = Math.max(1, ...race.map((r) => r.points));
  const raceNote = (() => {
    if (table.length < 2) return "";
    const [a, b] = table;
    if (a.points === b.points) {
      return `${a.team.name} و${b.team.name} متساويان بـ${a.points} نقطة، و${a.team.name} أولًا بفارق الأهداف${a.played < b.played ? " ومباراة أقل" : ""}.`;
    }
    const gap = a.points - b.points;
    return `${a.team.name} يتصدر بفارق ${gap} ${gap === 1 ? "نقطة" : gap === 2 ? "نقطتين" : gap <= 10 ? "نقاط" : "نقطة"} عن ${b.team.name}.`;
  })();

  return (
    <div className="min-h-screen bg-[#F4F7FB]" dir="rtl">
      <Header />
      <NavigationBar />
      <main className="spg">
        <div className="spg-in">
          <nav className="spg-crumb" aria-label="مسار الصفحة">
            <Link href="/sports">الرياضة</Link> › {page.name}
          </nav>

          <section className="spg-hero">
            <div>
              <span className="spg-kind">بطولة · كرة قدم · السعودية</span>
              <h1>{page.name}</h1>
              <p className="spg-sub">
                {meta?.season ? <>موسم <span className="ltr">{seasonLabel(meta.season)}</span></> : null}
                {lastRound ? <> · الجولة {lastRound}{totalRounds ? ` من ${totalRounds}` : ""}</> : null}
                {table.length ? <> · {table.length} ناديًا</> : null}
              </p>
              <p className="spg-lead">{page.intro}</p>
              <div className="spg-btns">
                <FollowButton keyword={page.name} label="تابع البطولة" />
                {page.hubPath ? <Link href={page.hubPath} className="spg-btn s">جدول المباريات</Link> : null}
              </div>
            </div>
            <div className="spg-emb">
              <div className="spg-tile">
                {meta?.logo ? <img src={meta.logo} alt={`شعار ${page.name}`} /> : <span className="spg-lgx">{page.name.charAt(0)}</span>}
              </div>
            </div>
          </section>

          <dl className="spg-facts">
            <div>
              {h?.champion ? <Logo src={h.champion.logo} name={h.champion.name} size="md" /> : null}
              <div>
                <dt>حامل اللقب {h?.previousSeason ? <span className="ltr">{seasonLabel(h.previousSeason)}</span> : null}</dt>
                <dd>{h?.champion ? <Link href={clubPath(h.champion.id)} style={{ color: "inherit" }}>{h.champion.name}</Link> : "—"}</dd>
              </div>
            </div>
            <div>
              {h?.topScorer ? <PlayerAvatar src={h.topScorer.photo} name={h.topScorer.name} /> : null}
              <div>
                <dt>هدّاف الموسم الماضي</dt>
                <dd>
                  {h?.topScorer ? h.topScorer.name : "—"}
                  {h?.topScorer ? <small>{h.topScorer.team?.name ? `${h.topScorer.team.name} · ` : ""}{h.topScorer.goals} هدفًا</small> : null}
                </dd>
              </div>
            </div>
            <div>
              {leader ? <Logo src={leader.team.logo} name={leader.team.name} size="md" /> : null}
              <div>
                <dt>المتصدر الآن</dt>
                <dd>{leader ? leader.team.name : "—"}{leader ? <small>{leader.points} نقطة</small> : null}</dd>
              </div>
            </div>
            <div>
              <div>
                <dt>الموسم</dt>
                <dd>{fullDate(meta?.start || null) || "—"}{meta?.end ? <small>إلى {fullDate(meta.end)}</small> : null}</dd>
              </div>
            </div>
          </dl>

          {race.length >= 2 ? (
            <section className="spg-race" aria-label="سباق الصدارة">
              <h2>سباق الصدارة</h2>
              <p>{raceNote}</p>
              <div className="spg-rrows">
                {race.map((r, i) => (
                  <div key={r.team.id} className={`spg-rr ${i === 0 ? "ld" : ""}`}>
                    <span>{r.rank}</span>
                    <ClubLink team={r.team} className="t" />
                    <div className="spg-bar"><i style={{ width: `${(r.points / maxPts) * 100}%`, animationDelay: `${i * 0.08}s` }} /></div>
                    <span className="p">{r.points}</span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <div className="spg-cols">
            <div>
              <div className="spg-blk">
                <div className="spg-st"><h2>الترتيب الآن</h2>{lastRound ? <span>بعد الجولة {lastRound}</span> : null}</div>
                <div className="spg-grp">
                  {standings.isLoading ? <div className="spg-empty">جاري جلب الترتيب…</div> : table.length === 0 ? (
                    <div className="spg-empty">{standings.isError ? "تعذّر جلب الترتيب الآن. حاول بعد قليل." : "لا يتوفر ترتيب لهذا الموسم بعد."}</div>
                  ) : (
                    <>
                      <table>
                        <thead>
                          <tr>
                            <th>#</th><th className="c">النادي</th><th>لعب</th><th className="hx">فاز</th><th className="hx">تعادل</th><th className="hx">خسر</th><th>الفارق</th><th>نقاط</th><th className="hx">آخر 5</th>
                          </tr>
                        </thead>
                        <tbody>
                          {table.map((r) => (
                            <tr key={r.team.id} className={`${r.rank === 1 ? "top" : ""} ${page.relegation && r.rank > table.length - page.relegation ? "rel" : ""}`}>
                              <td className="rk">{r.rank}</td>
                              <td className="c"><ClubLink team={r.team} /></td>
                              <td>{r.played}</td>
                              <td className="hx">{r.win}</td>
                              <td className="hx">{r.draw}</td>
                              <td className="hx">{r.lose}</td>
                              <td><span className="ltr">{signed(r.goalsDiff)}</span></td>
                              <td className="pts">{r.points}</td>
                              <td className="hx"><FormDots form={r.form} /></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className="spg-legend">
                        <span><i style={{ background: "var(--blue)" }} />المتصدر</span>
                        {page.relegation ? <span><i style={{ background: "#F6C9CC" }} />منطقة الهبوط</span> : null}
                        <span>اضغط اسم النادي لفتح صفحته</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {nextFixtures.length ? (
                <div className="spg-blk">
                  <div className="spg-st"><h2>{nextRound ? `الجولة ${nextRound}` : "المباريات القادمة"}</h2><span>المضيف يمينًا · بتوقيت الرياض</span></div>
                  <div className="spg-grp">
                    {nextFixtures.map((f) => <MatchRow key={f.id} f={f} meta={dayLabel(f.date)} />)}
                  </div>
                </div>
              ) : null}
            </div>

            <aside>
              <ScoutBot text="يحدّث الترتيب والهدافين من اشتراك سبق الرياضي." updatedAt={updatedAt} />
              <div className="spg-blk">
                <div className="spg-st"><h2>الهدافون الآن</h2></div>
                <div className="spg-grp">
                  {top.length === 0 ? <div className="spg-empty">{scorers.isLoading ? "جاري الجلب…" : "لا يتوفر الآن."}</div> : top.map((s, i) => (
                    <div key={s.id} className={`spg-row ${i === 0 ? "first" : ""}`}>
                      <PlayerAvatar src={s.photo} name={s.name} />
                      <div className="nm"><b>{s.name}</b><small>{s.team.name} · {s.matches} مباراة</small></div>
                      <div className="big">{s.goals}<small>هدفًا</small></div>
                    </div>
                  ))}
                </div>
              </div>
              <ClubMesh title="أندية البطولة" teams={table.map((r) => r.team)} />
              <SportsNews q={page.name.replace(/ السعودي$/, "")} title="أخبار الدوري في سبق" />
            </aside>
          </div>
          <p className="spg-foot">البيانات من اشتراك سبق الرياضي (API-Football) · الأسماء معرّبة آليًا · النبذة من تحرير سبق</p>
        </div>
      </main>
      <Footer />
    </div>
  );
}
