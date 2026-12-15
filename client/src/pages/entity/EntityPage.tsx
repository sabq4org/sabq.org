import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useEntityPageView } from "@/hooks/useEntityPageView";
import { Link, useParams } from "wouter";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { NavigationBar } from "@/components/NavigationBar";
import { useAuth } from "@/hooks/useAuth";
import { useCanonical } from "@/hooks/useCanonical";
import { apiRequest } from "@/lib/queryClient";
import { ENTITY_KIND_LABELS, entityPath, type EntityKind, type EntityPageMeta } from "@shared/entityPages";
import "@/styles/entity-page.css";

// صفحة شخصية أو منطقة أو مدينة أو جهة: /entity/:slug
// النموذج المعتمد: https://claude.ai/artifact/29F2Z6cmCoYknD5A8N8P1E
// كيان قديم بلا وصف صفحة (metadata.page) يبقى على الصفحة السابقة.
const LegacyEntityDetail = lazy(() => import("@/pages/EntityDetail"));

type Article = { id: string; title: string; href: string; imageUrl: string | null; publishedAt: string | null; category: string | null };
type View = {
  entity: { slug: string; name: string; imageUrl: string | null; page: EntityPageMeta };
  articleCount: number;
  related: { slug: string; name: string; kind: EntityKind; note: string | null; href: string }[];
  regionName: string | null;
  articles: Article[];
  hasMore: boolean;
  nextOffset?: number;
};

const MONTH = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { month: "long", year: "numeric", timeZone: "Asia/Riyadh" });
const DAY = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long", timeZone: "Asia/Riyadh" });
const FULL = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Riyadh" });

function fmt(f: Intl.DateTimeFormat, iso: string | null | undefined) {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : f.format(d);
}

function Initial({ name }: { name: string }) {
  const clean = name.replace(/^(الأمير|الملك|صاحب السمو|معالي)\s+/, "");
  return <span className="ep-ini">{clean.trim().charAt(0)}</span>;
}

function Emblem({ kind, name, imageUrl }: { kind: EntityKind; name: string; imageUrl: string | null }) {
  // الصورة الرسمية الموزعة فقط؛ إن لم توجد يظهر الحرف الأول أو رسم المدينة.
  if (imageUrl) {
    return <div className={`ep-emb ${kind}`}><img src={imageUrl} alt={name} loading="eager" /></div>;
  }
  if (kind === "city" || kind === "region") {
    return (
      <div className={`ep-emb ${kind}`} aria-hidden="true">
        <svg viewBox="0 0 200 120"><path d="M0 100 L40 52 L62 74 L98 28 L132 68 L156 46 L200 92 L200 120 L0 120Z" fill="#BFE3FA" /><path d="M0 108 L52 70 L86 92 L120 60 L160 88 L200 76 L200 120 L0 120Z" fill="#CFEBDC" /><circle cx="152" cy="26" r="11" fill="#fff" /></svg>
      </div>
    );
  }
  return <div className={`ep-emb ${kind}`} aria-hidden="true"><Initial name={name} /></div>;
}

/** «تابع أخباره»: يتابع اسم الكيان كلمةً مفتاحية (نظام المتابعة القائم). */
function FollowButton({ keyword, kind }: { keyword: string; kind: EntityKind }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data } = useQuery<Array<{ tagId: string; tagName: string }>>({ queryKey: ["/api/user/followed-keywords"], enabled: !!user });
  const list = Array.isArray(data) ? data : [];
  const tag = list.find((k) => k.tagName === keyword);
  const follow = useMutation({
    mutationFn: () => tag
      ? apiRequest(`/api/keywords/unfollow/${tag.tagId}`, { method: "DELETE" })
      : apiRequest("/api/keywords/follow", { method: "POST", body: JSON.stringify({ keyword }), headers: { "Content-Type": "application/json" } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["/api/user/followed-keywords"] }),
  });
  const label = kind === "person" || kind === "body" ? "تابع أخباره" : `تابع أخبار ${keyword}`;
  if (!user) return <Link href="/login" className="ep-btn p">{label}</Link>;
  return (
    <button type="button" className={`ep-btn ${tag ? "s" : "p"}`} disabled={follow.isPending} onClick={() => follow.mutate()}>
      {tag ? "تتابعه الآن ✓" : label}
    </button>
  );
}

function ShareButton({ title }: { title: string }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    const url = window.location.href.split("?")[0];
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); setDone(true); }
    } catch { /* أُلغيت المشاركة */ }
  };
  return <button type="button" className="ep-btn s" onClick={share}>{done ? "نُسخ الرابط ✓" : "شارك الصفحة"}</button>;
}

function NewsList({ slug, first, firstHasMore, firstNextOffset }: { slug: string; first: Article[]; firstHasMore: boolean; firstNextOffset: number }) {
  const [extra, setExtra] = useState<Article[]>([]);
  const [hasMore, setHasMore] = useState(firstHasMore);
  const [nextOffset, setNextOffset] = useState(firstNextOffset);
  const [loading, setLoading] = useState(false);
  const [cat, setCat] = useState<string | null>(null);
  useEffect(() => { setExtra([]); setHasMore(firstHasMore); setNextOffset(firstNextOffset); setCat(null); }, [slug, firstHasMore, firstNextOffset]);

  const all = useMemo(() => {
    const seen = new Set<string>();
    // نسخ مكررة بالعنوان نفسه قد تأتي في صفحتين متتاليتين.
    return [...first, ...extra].filter((a) => {
      const key = a.title.trim();
      return seen.has(a.id) || seen.has(key) ? false : (seen.add(a.id), seen.add(key), true);
    });
  }, [first, extra]);
  const cats = useMemo(() => {
    const count = new Map<string, number>();
    for (const a of all) if (a.category) count.set(a.category, (count.get(a.category) || 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([c]) => c);
  }, [all]);
  const shown = cat ? all.filter((a) => a.category === cat) : all;

  const loadMore = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<{ articles?: Article[]; hasMore?: boolean; nextOffset?: number }>(`/api/entity-pages/${encodeURIComponent(slug)}/articles?offset=${nextOffset}&limit=20`);
      setExtra((x) => [...x, ...(Array.isArray(data.articles) ? data.articles : [])]);
      setHasMore(!!data.hasMore && typeof data.nextOffset === "number" && data.nextOffset > nextOffset);
      if (typeof data.nextOffset === "number") setNextOffset(data.nextOffset);
    } finally {
      setLoading(false);
    }
  };

  if (!all.length) return <p className="ep-empty">لا توجد أخبار بعد.</p>;
  const [top, ...rest] = shown;
  const groups: { month: string; items: Article[] }[] = [];
  for (const a of rest) {
    const m = fmt(MONTH, a.publishedAt);
    const g = groups[groups.length - 1];
    if (g && g.month === m) g.items.push(a);
    else groups.push({ month: m, items: [a] });
  }
  return (
    <>
      {cats.length > 1 ? (
        <div className="ep-filt" role="tablist">
          <button type="button" className={cat ? "" : "on"} onClick={() => setCat(null)}>الكل</button>
          {cats.map((c) => <button type="button" key={c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>{c}</button>)}
        </div>
      ) : null}
      {top ? (
        <Link href={top.href} className="ep-top">
          <div className="ph">{top.imageUrl ? <img src={top.imageUrl} alt="" loading="lazy" /> : null}<i>الأحدث</i></div>
          <div className="tx"><h3>{top.title}</h3><p className="ep-meta">{[top.category, fmt(FULL, top.publishedAt)].filter(Boolean).join(" · ")}</p></div>
        </Link>
      ) : null}
      {groups.map((g) => (
        <div key={g.month}>
          <p className="ep-month">{g.month}</p>
          <div className="ep-grp">
            {g.items.map((a) => (
              <Link href={a.href} className="ep-item" key={a.id}>
                <div className="th">{a.imageUrl ? <img src={a.imageUrl} alt="" loading="lazy" /> : null}</div>
                <div><h4>{a.title}</h4><p className="ep-meta">{[a.category, fmt(DAY, a.publishedAt)].filter(Boolean).join(" · ")}</p></div>
              </Link>
            ))}
          </div>
        </div>
      ))}
      {hasMore && !cat ? <button type="button" className="ep-btn s ep-more" disabled={loading} onClick={loadMore}>{loading ? "جارٍ التحميل…" : "أخبار أقدم"}</button> : null}
    </>
  );
}

export default function EntityPage() {
  const params = useParams<{ slug: string }>();
  const slug = decodeURIComponent(params.slug || "");
  const { user } = useAuth();
  useCanonical(`https://sabq.org${entityPath(slug)}`);
  const { data, isLoading, isError } = useQuery<View | null>({ queryKey: [`/api/entity-pages/${encodeURIComponent(slug)}`], enabled: !!slug });
  useEntityPageView(data?.entity?.slug ?? null);

  useEffect(() => {
    if (data?.entity) document.title = `${data.entity.name}${data.entity.page.role ? " — " + data.entity.page.role : ""} | سبق`;
  }, [data]);

  if (isLoading) {
    return (
      <div dir="rtl" style={{ background: "#f4f7fb", minHeight: "100vh" }}>
        <Header user={user || undefined} />
        <NavigationBar />
        <main className="ep" aria-busy="true"><div className="ep-hero"><div><p className="ep-meta">جارٍ التحميل…</p></div></div></main>
      </div>
    );
  }
  if (isError || !data?.entity) return <Suspense fallback={null}><LegacyEntityDetail /></Suspense>;

  const { entity, related, regionName, articleCount } = data;
  const p = entity.page;
  const kindLabel = p.badge ? `${ENTITY_KIND_LABELS[p.kind]} · ${p.badge}` : ENTITY_KIND_LABELS[p.kind];
  const facts = [...(p.facts || [])];
  facts.push({ label: p.kind === "person" || p.kind === "body" ? "أخبار سبق عنه" : `أخبار سبق عن ${entity.name}`, value: articleCount >= 1000 ? "+1000" : String(articleCount) });

  return (
    <div dir="rtl" style={{ background: "#f4f7fb", minHeight: "100vh" }}>
      <Header user={user || undefined} />
      <NavigationBar />
      <main className="ep">
        <nav className="ep-crumb" aria-label="مسار الصفحة">
          <Link href="/entities">الشخصيات والجهات</Link>
          {p.region && regionName && p.region !== entity.slug ? <> › <Link href={entityPath(p.region)}>{regionName}</Link></> : null}
          {" › "}{entity.name}
        </nav>

        <header className="ep-hero">
          <div>
            <span className="ep-kind">{kindLabel}</span>
            <h1>{p.fullTitle || entity.name}</h1>
            {p.role ? <p className="ep-role">{p.role}</p> : null}
            {p.lead ? <p className="ep-lead">{p.lead}</p> : null}
            {p.sourceUrl ? (
              <p className="ep-src">
                ملخص من <a href={p.sourceUrl} target="_blank" rel="noopener">{p.sourceName || "سعوديبيديا"}</a> بتصرّف
                {p.checkedAt ? <> · آخر اطلاع {fmt(FULL, p.checkedAt + "T12:00:00Z")}</> : null}
              </p>
            ) : null}
            <div className="ep-actions">
              <FollowButton keyword={entity.name} kind={p.kind} />
              <ShareButton title={entity.name} />
            </div>
          </div>
          <figure className="ep-fig">
            <Emblem kind={p.kind} name={entity.name} imageUrl={entity.imageUrl} />
            {entity.imageUrl && p.imageCredit ? (
              <figcaption className="ep-credit">
                الصورة:{" "}
                {p.imageCredit.url ? (
                  <a href={p.imageCredit.url} target="_blank" rel="noopener nofollow">{p.imageCredit.name}</a>
                ) : (
                  p.imageCredit.name
                )}
              </figcaption>
            ) : null}
          </figure>
        </header>

        <dl className="ep-facts">
          {facts.slice(0, 4).map((f, i) => (
            <div key={i}>
              <dt>{f.label}</dt>
              <dd className={i === Math.min(facts.length, 4) - 1 ? "n" : undefined} dir={/^[+\d]/.test(f.value) ? "ltr" : undefined} style={/^[+\d]/.test(f.value) ? { textAlign: "right" } : undefined}>
                {"href" in f && f.href ? <Link href={f.href}>{f.value}</Link> : f.value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="ep-cols">
          <section aria-labelledby="ep-news">
            <div className="ep-sec-t"><h2 id="ep-news">{p.kind === "person" || p.kind === "body" ? "آخر أخبار سبق عنه" : `آخر أخبار ${entity.name}`}</h2><span>تتحدث تلقائيًا</span></div>
            <NewsList slug={entity.slug} first={Array.isArray(data.articles) ? data.articles : []} firstHasMore={data.hasMore} firstNextOffset={typeof data.nextOffset === "number" ? data.nextOffset : (Array.isArray(data.articles) ? data.articles.length : 0)} />
          </section>
          <aside className="ep-side">
            {related.length ? (
              <section>
                <div className="ep-sec-t"><h2>{p.kind === "city" || p.kind === "region" ? "في المنطقة" : "مرتبط به"}</h2></div>
                <nav className="ep-mesh">
                  {related.map((r) => (
                    <Link href={r.href} key={r.slug}>
                      <span className={`ep-ic ${r.kind}`}>{r.name.replace(/^(الأمير|منطقة|المنطقة)\s+/, "").charAt(0)}</span>
                      <span><b>{r.name}</b><small>{r.note || ENTITY_KIND_LABELS[r.kind]}</small></span>
                    </Link>
                  ))}
                </nav>
              </section>
            ) : null}
            <section>
              <nav className="ep-mesh">
                <Link href="/entities">
                  <span className="ep-ic person">د</span>
                  <span><b>دليل الشخصيات والجهات</b><small>كل الصفحات حسب المنطقة والنوع</small></span>
                </Link>
              </nav>
            </section>
          </aside>
        </div>
      </main>
      <Footer />
    </div>
  );
}
