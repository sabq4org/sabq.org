import { useEffect, useState } from "react";
import { useEntityPageView } from "@/hooks/useEntityPageView";
import { Link, useParams } from "wouter";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { NavigationBar } from "@/components/NavigationBar";
import { useAuth } from "@/hooks/useAuth";
import { useCanonical } from "@/hooks/useCanonical";
import NotFound from "@/pages/not-found";
import { LEADERS, SOURCE_CHECKED, type LeaderProfile, type Row, type Num, type Section } from "./leaderProfiles";
import "@/styles/leader-profile.css";

// صفحتا /leaders/king-salman و /leaders/crown-prince.
// النموذج المعتمد: https://claude.ai/artifact/GTbp63ZV1oeyf18rXo7rER
// البيانات كلها من سعوديبيديا (leaderProfiles.ts)، والصورتان رسميتان.

function Rows({ rows }: { rows: Row[] }) {
  return (
    <div className="lp-grp">
      {rows.map((r, i) => (
        <div className="lp-row" key={i}>
          <div className="lp-d">{r.date}</div>
          <div>
            <p>{r.title}</p>
            {r.note ? <p className="lp-s">{r.note}</p> : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function Nums({ nums }: { nums: Num[] }) {
  return (
    <div className="lp-nums">
      {nums.map((n, i) => (
        <div key={i}>
          <b dir="ltr">{n.value}</b>
          <span>{n.label}</span>
        </div>
      ))}
    </div>
  );
}

function SectionBody({ s }: { s: Section }) {
  switch (s.kind) {
    case "rows":
      return <Rows rows={s.rows} />;
    case "nums":
      return <Nums nums={s.nums} />;
    case "chips":
      return (
        <div className="lp-chips">
          {s.chips.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
      );
    case "groups":
      return (
        <div className="lp-cols">
          {s.groups.map((g) => (
            <div key={g.title}>
              <h3>{g.title}</h3>
              <ul>
                {g.items.map((it) => (
                  <li key={it}>{it}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      );
    case "historian":
      return (
        <div className="lp-txt">
          <p className="lp-quote">{s.quote}</p>
          <p>{s.text}</p>
          <Nums nums={s.nums} />
          <h3 className="lp-books-title">من مؤلفاته</h3>
          <ul className="lp-books">
            {s.books.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      );
    case "vision":
      return (
        <div>
          <p className="lp-quote">{s.quote}</p>
          <div className="lp-pill3">
            {s.pillars.map((p) => (
              <div key={p}>{p}</div>
            ))}
          </div>
          <div className="lp-grp lp-bars">
            {s.bars.map((b) => (
              <div className="lp-row" key={b.label}>
                <div>
                  <div className="lp-bt">
                    <span>{b.label}</span>
                    <em>{b.range}</em>
                  </div>
                  <div className="lp-track" aria-hidden="true">
                    <i className="lp-target" style={{ width: "100%" }} />
                    <i className="lp-start" style={{ width: `${Math.round(b.start * 100)}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="lp-s lp-bars-note">الجزء الأزرق نقطة البداية، والشريط كاملًا مستهدف 2030.</p>
        </div>
      );
    case "projects":
      return (
        <div className="lp-grp lp-proj">
          {s.projects.map((p) => (
            <div className="lp-row" key={p.name}>
              <div className="lp-d">
                {p.name}
                <span className="lp-pdate">{p.date}</span>
              </div>
              <div>
                <p>{p.text}</p>
                {p.tags.length ? (
                  <div className="lp-k">
                    {p.tags.map((t) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      );
  }
}

function LeaderView({ p }: { p: LeaderProfile }) {
  const { user } = useAuth();
  const next = LEADERS[p.next];
  const [active, setActive] = useState(p.sections[0]?.id);
  useCanonical(`https://sabq.org${p.path}`);

  useEffect(() => {
    document.title = p.docTitle;
    window.scrollTo(0, 0);
    setActive(p.sections[0]?.id);
  }, [p]);

  const goTo = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    setActive(id);
    document.getElementById(`lp-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const first = p.thread[0]?.year;

  return (
    <div className="min-h-screen bg-background">
      <Header user={user || undefined} />
      <NavigationBar />
      <main dir="rtl" className="lp">
        <header className="lp-hero">
          <div>
            <p className="lp-hon">{p.honorific}</p>
            <h1 className="lp-nm">{p.name}</h1>
            <div className="lp-rolew">
              <span className="lp-role">{p.role}</span>
            </div>
            <p className="lp-lead">{p.lead}</p>
            <p className="lp-src-in">
              المعلومات من{" "}
              <a href={p.source} target="_blank" rel="noopener noreferrer">
                سعوديبيديا
              </a>
            </p>
          </div>
          <div className="lp-ph">
            <div className="lp-arch">
              <img
                src={p.photo}
                alt={`${p.honorific} ${p.name}`}
                style={{ objectPosition: p.photoPosition }}
                loading="eager"
                decoding="async"
              />
            </div>
          </div>
        </header>

        <dl className="lp-facts">
          {p.facts.map((f) => (
            <div key={f.label}>
              <dt>{f.label}</dt>
              <dd>{f.value}</dd>
            </div>
          ))}
        </dl>

        <section className="lp-thread" aria-label="خيط المسيرة">
          <h2>خيط المسيرة</h2>
          <p>من {first} إلى اليوم</p>
          <ol className="lp-rail">
            {p.thread.map((t, i) => (
              <li key={t.year} className={i === p.thread.length - 1 ? "lp-pt lp-now" : "lp-pt"}>
                <i aria-hidden="true" />
                <b>{t.year}</b>
                {t.label}
                {t.note ? <span className="lp-pnote">{t.note}</span> : null}
              </li>
            ))}
          </ol>
        </section>

        <nav className="lp-nav" aria-label="أقسام الصفحة">
          {p.sections.map((s) => (
            <a key={s.id} href={`#lp-${s.id}`} onClick={goTo(s.id)} className={active === s.id ? "lp-on" : undefined}>
              {s.title}
            </a>
          ))}
        </nav>

        {p.sections.map((s) => (
          <section className="lp-sec" id={`lp-${s.id}`} key={s.id}>
            <h2>
              {s.title}
              {s.sub ? <small>{s.sub}</small> : null}
            </h2>
            <div>
              <SectionBody s={s} />
            </div>
          </section>
        ))}

        <Link href={next.path} className="lp-next">
          <span className="lp-mini">
            <img src={next.photo} alt="" loading="lazy" decoding="async" />
          </span>
          <span>
            <small>{next.honorific}</small>
            <b>{next.name}</b>
          </span>
          <span className="lp-go">الصفحة التالية ←</span>
        </Link>

        <aside className="lp-source">
          <div className="lp-ic" aria-hidden="true">س</div>
          <div>
            <h2>المصدر: سعوديبيديا</h2>
            <p>
              الموسوعة الوطنية التي أطلقتها وزارة الإعلام. النصوص هنا ملخصة بتصرف، والتواريخ كما وردت في المصدر.{" "}
              <a href={p.source} target="_blank" rel="noopener noreferrer">
                اقرأ الصفحة كاملة في سعوديبيديا
              </a>
            </p>
            <p>آخر اطلاع: {SOURCE_CHECKED}</p>
          </div>
        </aside>
      </main>
      <Footer />
    </div>
  );
}

export default function LeaderProfilePage() {
  const params = useParams<{ slug: string }>();
  const p = params.slug === "king-salman" || params.slug === "crown-prince" ? LEADERS[params.slug] : null;
  useEntityPageView(p ? p.slug : null);
  if (!p) return <NotFound />;
  return <LeaderView p={p} />;
}
