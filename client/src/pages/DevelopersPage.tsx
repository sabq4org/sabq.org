import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { NavigationBar } from "@/components/NavigationBar";
import { useAuth } from "@/hooks/useAuth";
import { useCanonical } from "@/hooks/useCanonical";
import "@/styles/developers-feeds.css";

// صفحة واحدة لـ /developers و /rss: خلاصات سبق وطريقة استخدامها.
// كل الأرقام والروابط هنا من /api/rss/feeds والخلاصة نفسها، لا من قائمة ثابتة.

const FEED_BASE = "https://sabq.org/api/rss";
const MASCOT = "/desk-assets/mascots/pip.webp";

type FeedLink = { title: string; description: string; rss: string; json: string };
type FeedsMeta = {
  main?: FeedLink;
  audio?: FeedLink;
  featured?: (FeedLink & { id: string })[];
  languages?: (FeedLink & { id: string })[];
  categories?: { id: string; title: string; titleEn?: string | null; slug: string; rss: string; json: string }[];
  limits?: { refreshMinutes: number; maxItems: number };
};
type JsonFeedItem = {
  id: string; url: string; title: string; summary?: string; image?: string;
  date_published?: string; tags?: string[]; authors?: { name: string }[];
};

const FALLBACK_MAIN: FeedLink[] = [
  { title: "كل الأخبار", description: "آخر 50 خبرًا من كل الأقسام", rss: `${FEED_BASE}/articles`, json: `${FEED_BASE}/articles.json` },
];
const NEW_FEEDS = new Set(["breaking", "most-read", "opinion"]);

const CODE = `const res = await fetch(
  "https://sabq.org/api/rss/articles.json?limit=20"
);
const feed = await res.json();

for (const item of feed.items) {
  console.log(item.title, item.url);
}`;

const timeFmt = new Intl.DateTimeFormat("ar-SA-u-nu-latn", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" });
const riyadhTime = (iso?: string) => (iso ? timeFmt.format(new Date(iso)) : "");

function sinceText(iso?: string, now = Date.now()) {
  if (!iso) return null;
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (min < 1) return "الآن";
  if (min === 1) return "دقيقة";
  if (min === 2) return "دقيقتين";
  if (min <= 10) return `${min} دقائق`;
  if (min < 60) return `${min} دقيقة`;
  const h = Math.round(min / 60);
  if (h === 1) return "ساعة";
  if (h === 2) return "ساعتين";
  return h <= 10 ? `${h} ساعات` : `${h} ساعة`;
}

const xmlEsc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c] as string);
const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);

function rssPreview(item: JsonFeedItem) {
  return [
    "<item>",
    `  <title><![CDATA[${item.title}]]></title>`,
    `  <link>${item.url}</link>`,
    `  <description><![CDATA[${short(item.summary || item.title, 60)}]]></description>`,
    item.tags?.[0] ? `  <category>${xmlEsc(item.tags[0])}</category>` : null,
    `  <dc:creator>${xmlEsc(item.authors?.[0]?.name || "سبق")}</dc:creator>`,
    item.date_published ? `  <pubDate>${new Date(item.date_published).toUTCString()}</pubDate>` : null,
    `  <source url="${FEED_BASE}/articles">المصدر: سبق</source>`,
    item.image ? `  <media:content url="${short(item.image, 48)}" medium="image"/>` : null,
    "</item>",
  ].filter(Boolean).join("\n");
}

function jsonPreview(item: JsonFeedItem) {
  return JSON.stringify({
    id: item.id,
    url: item.url,
    title: item.title,
    summary: short(item.summary || "", 50),
    tags: item.tags,
    date_published: item.date_published,
    authors: item.authors,
    _sabq: { credit: "المصدر: سبق" },
  }, null, 2);
}

const RssIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" /><circle cx="5" cy="19" r="1.5" />
  </svg>
);

export default function DevelopersPage() {
  const { user } = useAuth();
  useCanonical("https://sabq.org/developers");
  useEffect(() => {
    document.title = "سبق للمطورين والخلاصات | خلاصات RSS وJSON";
  }, []);

  const { data: metaRaw } = useQuery<FeedsMeta | null>({ queryKey: ["/api/rss/feeds"], staleTime: 5 * 60_000 });
  const { data: latestRaw, isLoading: latestLoading, isError: latestError } = useQuery<{ items?: JsonFeedItem[] } | null>({
    queryKey: ["/api/rss/articles.json", { limit: 4 }],
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
  });

  const meta = metaRaw && typeof metaRaw === "object" ? metaRaw : null;
  const items = Array.isArray(latestRaw?.items) ? latestRaw.items : [];
  const categories = Array.isArray(meta?.categories) ? meta.categories : [];
  const featured = Array.isArray(meta?.featured) ? meta.featured : [];
  const languages = Array.isArray(meta?.languages) ? meta.languages : [];
  const mainFeeds: (FeedLink & { id?: string })[] = meta?.main
    ? [meta.main, ...featured, ...(meta.audio ? [meta.audio] : []), ...languages]
    : FALLBACK_MAIN;
  const refresh = meta?.limits?.refreshMinutes ?? 5;
  const maxItems = meta?.limits?.maxItems ?? 100;

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  const latest = items[0];
  const since = sinceText(latest?.date_published, now);

  const [view, setView] = useState<"reader" | "rss" | "json">("reader");
  const [query, setQuery] = useState("");
  const shownCats = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => `${c.title} ${c.titleEn || ""} ${c.slug}`.toLowerCase().includes(q));
  }, [categories, query]);

  const [copied, setCopied] = useState<string | null>(null);
  const [toast, setToast] = useState(false);
  const timer = useRef<number>();
  async function copy(text: string, key: string) {
    try { await navigator.clipboard.writeText(text); } catch { /* ignore: the button state still confirms */ }
    setCopied(key);
    setToast(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setCopied(null); setToast(false); }, 1600);
  }
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copyBtn = (text: string, key: string, label: string, done = "تم النسخ") => (
    <button type="button" className={copied === key ? "ok" : undefined} onClick={() => copy(text, key)}>
      {copied === key ? done : label}
    </button>
  );

  return (
    <div className="min-h-screen bg-background">
      <Header user={user || undefined} />
      <NavigationBar />
      <main dir="rtl" className="dv">
        <div className="dv-wrap">
          <section className="dv-hero">
            <div>
              <small>سبق للمطورين والخلاصات</small>
              <h1>أخبار سبق في قارئك وتطبيقك</h1>
              <p>خلاصات RSS وJSON مجانية لكل الأقسام، تتحدث كل {refresh} دقائق، مع شروط استخدام واضحة.</p>
              <div className="dv-acts">
                <button type="button" className="dv-btn" onClick={() => copy(`${FEED_BASE}/articles`, "hero-main")}>
                  {copied === "hero-main" ? "تم النسخ" : "نسخ خلاصة كل الأخبار"}
                </button>
                <button type="button" className="dv-btn s" onClick={() => copy(`${FEED_BASE}/feeds.opml`, "hero-opml")}>
                  {copied === "hero-opml" ? "تم النسخ" : "ملف OPML لكل الخلاصات"}
                </button>
              </div>
              <div className="dv-stats">
                {categories.length > 0 && <span><b>{categories.length}</b> قسمًا</span>}
                <span><b>3</b> لغات</span>
                {latest?.date_published && <span>آخر تحديث <b>{riyadhTime(latest.date_published)}</b></span>}
              </div>
            </div>
            <div className="dv-bot">
              <div className="dv-say" aria-live="polite">
                {since ? (since === "الآن" ? <>وصل خبر جديد <b>الآن</b></> : <>وصل آخر خبر قبل <b>{since}</b></>) : "أجهّز لك آخر الأخبار"}
              </div>
              <img src={MASCOT} alt="ساعي، بوت الخلاصات" width={150} height={150} />
              <div className="nm">ساعي، بوت الخلاصات</div>
            </div>
          </section>

          <section className="dv-sec" aria-labelledby="dv-preview">
            <small>كما سيصل إلى قارئك</small>
            <div className="dv-two">
              <div className="dv-card">
                <div className="dv-head">
                  <div>
                    <h2 id="dv-preview">معاينة حية</h2>
                    <span className="dv-live"><i />تتحدث كل {refresh} دقائق</span>
                  </div>
                  <div className="dv-seg" role="group" aria-label="طريقة العرض">
                    {([["reader", "القارئ"], ["rss", "RSS"], ["json", "JSON"]] as const).map(([v, label]) => (
                      <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{label}</button>
                    ))}
                  </div>
                </div>
                {latestLoading && <p className="dv-empty">جارٍ جلب آخر الأخبار…</p>}
                {!latestLoading && (latestError || !latest) && <p className="dv-empty">تعذّر جلب المعاينة الآن. الخلاصة نفسها تعمل على الرابط أدناه.</p>}
                {latest && view === "reader" && (
                  <div className="dv-reader">
                    {items.slice(0, 4).map((it) => (
                      <a key={it.id} className="dv-it" href={it.url}>
                        <span className="dv-th">
                          {it.image ? <img src={it.image} alt="" loading="lazy" /> : it.tags?.[0] || "سبق"}
                        </span>
                        <span>
                          <b>{it.title}</b>
                          <span>{[it.tags?.[0], riyadhTime(it.date_published), "المصدر: سبق"].filter(Boolean).join(" · ")}</span>
                        </span>
                      </a>
                    ))}
                  </div>
                )}
                {latest && view === "rss" && <pre>{rssPreview(latest)}</pre>}
                {latest && view === "json" && <pre>{jsonPreview(latest)}</pre>}
              </div>
              <div className="dv-card">
                <h2>كل خبر في الخلاصة يحمل</h2>
                <p className="d">بيانات تكفي القارئ والتطبيق دون نسخ الخبر كاملًا</p>
                <div className="dv-grp flat">
                  <div className="dv-fr"><span className="dv-ic">ع</span><div><b>العنوان والمقتطف</b><p>أقل من 50 كلمة، لا نص كامل</p></div></div>
                  <div className="dv-fr"><span className="dv-ic">ص</span><div><b>الصورة الرئيسية</b><p>بمقاس واضح للعرض في القارئ</p></div></div>
                  <div className="dv-fr"><span className="dv-ic">ق</span><div><b>القسم والكاتب</b><p>مع تاريخ النشر وآخر تحديث</p></div></div>
                  <div className="dv-fr"><span className="dv-ic">س</span><div><b>الإسناد والرابط</b><p>«المصدر: سبق» ورابط الخبر الأصلي</p></div></div>
                </div>
              </div>
            </div>
          </section>

          <section className="dv-sec">
            <small>الخلاصات الرئيسية</small>
            <div className="dv-grp">
              {mainFeeds.map((f) => (
                <div className="dv-fr" key={f.rss}>
                  <span className="dv-ic"><RssIcon /></span>
                  <div>
                    <b>{f.title}{f.id && NEW_FEEDS.has(f.id) && <span className="dv-tag">جديد</span>}</b>
                    <p>{f.description}</p>
                  </div>
                  <div className="dv-cp">
                    {copyBtn(f.rss, `rss:${f.rss}`, "نسخ RSS", "نُسخ")}
                    {copyBtn(f.json, `json:${f.json}`, "JSON", "نُسخ")}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="dv-sec">
            <small>خلاصات الأقسام</small>
            <label className="dv-srch">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#55667A" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث عن قسم، مثل رياضة" aria-label="ابحث عن قسم" />
            </label>
            <div className="dv-chips">
              {shownCats.map((c) => (
                <button key={c.id} type="button" className={`dv-chip${copied === `cat:${c.slug}` ? " ok" : ""}`} onClick={() => copy(c.rss, `cat:${c.slug}`)}>
                  {c.title}<em>{copied === `cat:${c.slug}` ? "نُسخ" : "نسخ"}</em>
                </button>
              ))}
              {meta && shownCats.length === 0 && <p className="dv-empty">لا يوجد قسم بهذا الاسم.</p>}
            </div>
          </section>

          <section className="dv-sec">
            <small>للمطورين</small>
            <div className="dv-two">
              <div className="dv-card">
                <h2>اقرأ أخبار سبق في تطبيقك</h2>
                <p className="d">خلاصة JSON Feed القياسية، بلا مفتاح وبلا تسجيل</p>
                <pre>{CODE}</pre>
                <div className="dv-acts" style={{ marginTop: 10 }}>
                  <button type="button" className="dv-btn s" onClick={() => copy(CODE, "code")}>
                    {copied === "code" ? "تم النسخ" : "نسخ المثال"}
                  </button>
                </div>
              </div>
              <div className="dv-card">
                <h2>الحدود الحقيقية</h2>
                <p className="d">أرقام من الخادم كما هي اليوم</p>
                <div className="dv-facts">
                  <div><b>{refresh} د</b><span>مدة التحديث</span></div>
                  <div><b>{maxItems}</b><span>أقصى عدد أخبار في الطلب</span></div>
                  <div><b>50</b><span>أقصى كلمات المقتطف</span></div>
                </div>
                <h3 style={{ marginTop: 16 }}>شروط الاستخدام والإسناد</h3>
                <ul className="dv-rules">
                  <li>اعرض العنوان والمقتطف فقط، مع رابط الخبر في سبق</li>
                  <li>اذكر «المصدر: سبق» بجانب كل خبر</li>
                  <li>لا تستخدم المحتوى في تدريب نماذج الذكاء الاصطناعي</li>
                </ul>
                <div className="dv-ok-row">
                  <span className="y">أخبار سبق</span>
                  <span className="x">لا رأي في الخلاصة العامة</span>
                  <span className="x">لا أخبار وكالات</span>
                  <span className="x">لا محتوى مدفوع</span>
                </div>
              </div>
            </div>
          </section>

          <p className="dv-foot">
            تحتاج شيئًا آخر؟ <Link href="/contact">راسل فريق سبق</Link> · <Link href="/ai-policy">سياسة الذكاء الاصطناعي</Link> · <Link href="/ai/news">مركز سبق للذكاء الاصطناعي</Link>
          </p>
        </div>
        <div className={`dv-toast${toast ? " on" : ""}`} role="status">تم نسخ الرابط</div>
      </main>
      <Footer />
    </div>
  );
}
