import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { NavigationBar } from "@/components/NavigationBar";
import { useAuth } from "@/hooks/useAuth";
import { useCanonical } from "@/hooks/useCanonical";
import { ENTITY_KIND_LABELS, entityPath, normalizeArabic, type EntityKind } from "@shared/entityPages";
import "@/styles/entity-page.css";

// الصفحة الجامعة /entities — النموذج المعتمد: https://claude.ai/artifact/29F2Z6cmCoYknD5A8N8P1E

type Item = { slug: string; name: string; kind: EntityKind; group: string | null; role: string | null; region: string | null; weekCount: number };
type Index = { items: Item[]; regions: { slug: string; name: string }[] };

const TABS = [
  { id: "region", label: "حسب المنطقة" },
  { id: "emirs", label: "الأمراء" },
  { id: "ministers", label: "الوزراء" },
  { id: "cities", label: "المناطق والمدن" },
  { id: "bodies", label: "الجهات والمشروعات" },
] as const;
type Tab = (typeof TABS)[number]["id"];

function inTab(item: Item, tab: Tab) {
  if (tab === "emirs") return item.kind === "person" && item.group === "emirs";
  if (tab === "ministers") return item.kind === "person" && item.group === "ministers";
  if (tab === "cities") return item.kind === "city" || item.kind === "region";
  if (tab === "bodies") return item.kind === "body";
  return true;
}

function Row({ item }: { item: Item }) {
  return (
    <Link href={entityPath(item.slug)}>
      <span>{item.name}</span>
      <small>{item.role || ENTITY_KIND_LABELS[item.kind]}</small>
    </Link>
  );
}

export default function EntitiesIndexPage() {
  const { user } = useAuth();
  useCanonical("https://sabq.org/entities");
  const [tab, setTab] = useState<Tab>("region");
  const [q, setQ] = useState("");
  useEffect(() => { document.title = "دليل سبق للشخصيات والمدن والجهات | سبق"; }, []);
  const { data, isLoading } = useQuery<Index | null>({ queryKey: ["/api/entity-pages"] });
  const items = Array.isArray(data?.items) ? data.items : [];
  const regions = Array.isArray(data?.regions) ? data.regions : [];

  const trending = useMemo(() => items.filter((i) => i.weekCount > 0).sort((a, b) => b.weekCount - a.weekCount).slice(0, 10), [items]);
  const query = normalizeArabic(q.trim());
  const filtered = items.filter((i) => inTab(i, tab) && (!query || normalizeArabic(i.name + " " + (i.role || "")).includes(query)));

  const columns = useMemo(() => {
    if (tab !== "region") return [{ key: tab, title: TABS.find((t) => t.id === tab)?.label || "", list: filtered }];
    const cols = regions.map((r) => ({ key: r.slug, title: r.name, list: filtered.filter((i) => i.region === r.slug || i.slug === r.slug) }));
    const rest = filtered.filter((i) => !regions.some((r) => i.region === r.slug || i.slug === r.slug));
    if (rest.length) cols.push({ key: "national", title: "على مستوى المملكة", list: rest });
    return cols.filter((c) => c.list.length);
  }, [tab, filtered, regions]);

  return (
    <div dir="rtl" style={{ background: "#f4f7fb", minHeight: "100vh" }}>
      <Header user={user || undefined} />
      <NavigationBar />
      <main className="ep">
        <header className="ep-ix-hero">
          <span className="ep-kind">الشخصيات والجهات</span>
          <h1>دليل سبق للشخصيات والمدن والجهات</h1>
          <p>كل صفحة تجمع أخبار سبق عن صاحبها، وتتحدث تلقائيًا.</p>
          <label className="ep-search">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن أمير أو وزير أو مدينة أو جهة" aria-label="بحث في الدليل" />
          </label>
        </header>

        {trending.length ? (
          <>
            <p className="ep-month ep-trend-t">الأكثر ذكرًا هذا الأسبوع</p>
            <div className="ep-trend">
              {trending.map((i) => <Link href={entityPath(i.slug)} key={i.slug}>{i.name}<b dir="ltr">{i.weekCount}</b></Link>)}
            </div>
          </>
        ) : null}

        <div className="ep-ix-tabs">
          <div className="ep-filt" role="tablist">
            {TABS.map((t) => <button type="button" key={t.id} className={tab === t.id ? "on" : ""} onClick={() => setTab(t.id)}>{t.label}</button>)}
          </div>
        </div>

        {isLoading ? <p className="ep-empty" style={{ margin: "16px 40px" }}>جارٍ التحميل…</p> : null}
        {!isLoading && !columns.length ? <p className="ep-empty" style={{ margin: "16px 40px" }}>لا نتائج.</p> : null}
        <div className="ep-ix-grid">
          {columns.map((c) => (
            <div className="ep-ix-col" key={c.key}>
              <h3>{c.title} <span>{c.list.length} صفحة</span></h3>
              {c.list.map((i) => <Row item={i} key={i.slug} />)}
            </div>
          ))}
        </div>
      </main>
      <Footer />
    </div>
  );
}
