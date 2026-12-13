import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

type GuideLink = { href: string; label: string };
type GuideCase = { label: string; title: string; steps: string[]; links: GuideLink[] };
type GuideFaq = { question: string; answer: string; links: GuideLink[] };
type GuideNews = { href: string; label: string; date: string; archive: boolean };
export type GuidePage = {
  id: string;
  title: string;
  h1: string;
  description: string;
  canonical: string;
  dateModified: string;
  dateModifiedLabel: string;
  ogImage: string;
  jsonLd: Record<string, unknown>;
  links: GuideLink[];
  guide: {
    groups: { title: string; summary: string; hub?: GuideLink; links: GuideLink[] }[];
    steps: string[];
    sources: GuideLink[];
    hub?: boolean;
    cases?: GuideCase[];
    faq?: GuideFaq[];
    news?: GuideNews[];
  };
};

function LinkList({ items }: { items: GuideLink[] }) {
  return <ul className="divide-y divide-border">{items.map((item) => <li key={`${item.href}:${item.label}`}>
    <a className="flex min-h-[46px] items-center justify-between gap-3 py-3 text-primary hover:underline" href={item.href}>{item.label}<span aria-hidden="true">‹</span></a>
  </li>)}</ul>;
}

/** فهرس الدليل للزواحف: نفس بنية واجهة القارئ (بطاقة ترحيب، المواعيد، المواضيع) بلا تفاعل، وكل الروابط ظاهرة. */
function Directory({ model }: { model: GuidePage }) {
  return <div className="space-y-8 pt-7">
    <section aria-labelledby="sgd-dates-h">
      <h2 id="sgd-dates-h" className="mb-3 text-xl font-bold">المواعيد القادمة</h2>
      <ul className="flex flex-wrap gap-2">{model.links.map((item) => <li key={item.href}>
        <a href={item.href} className="inline-flex min-h-[44px] items-center rounded-full bg-card px-4 py-2 text-sm font-semibold text-primary shadow-sm hover:underline">{item.label}</a>
      </li>)}</ul>
    </section>
    <section aria-labelledby="sgd-topics-h">
      <h2 id="sgd-topics-h" className="mb-3 text-xl font-bold">اختر موضوعك</h2>
      <div className="grid gap-4 md:grid-cols-2">
        {model.guide.groups.map((group) => <article key={group.title} className="rounded-3xl bg-card p-4 shadow-sm">
          {group.hub ? <a href={group.hub.href} className="flex items-center justify-between gap-3 text-foreground hover:underline"><span><span className="block text-lg font-bold">{group.title}</span><span className="text-sm text-muted-foreground">{group.summary}</span></span><span className="text-sm font-semibold text-primary">دليل الموضوع ‹</span></a>
            : <div><span className="block text-lg font-bold">{group.title}</span><span className="text-sm text-muted-foreground">{group.summary}</span></div>}
          <div className="mt-3 border-t border-border"><LinkList items={group.links} /></div>
        </article>)}
      </div>
    </section>
  </div>;
}

function Cases({ items }: { items: GuideCase[] }) {
  return <section className="border-t border-border pt-6">
    <h2 className="mb-3 text-2xl font-bold">اختر حالتك</h2>
    <div className="space-y-2">
      {items.map((item, index) => <details key={`${item.label}:${index}`} open={index === 0} className="rounded-lg border border-border bg-accent/40 px-4">
        <summary className="cursor-pointer py-3 font-bold text-foreground">{item.label}</summary>
        <div className="border-t border-border py-4">
          <h3 className="text-xl font-bold text-primary">{item.title}</h3>
          <ol className="list-decimal space-y-2 pe-5 leading-loose">{item.steps.map((step) => <li key={step}>{step}</li>)}</ol>
          <div className="flex flex-wrap gap-x-5 gap-y-1">{item.links.map((link) => <a key={link.href} href={link.href} className="text-sm font-semibold text-primary hover:underline">{link.label}</a>)}</div>
        </div>
      </details>)}
    </div>
  </section>;
}

function Faq({ items }: { items: GuideFaq[] }) {
  if (!items.length) return null;
  return <section className="border-t border-border pt-6">
    <h2 className="mb-3 text-2xl font-bold">أسئلة شائعة</h2>
    <div className="divide-y divide-border">{items.map((item, index) => <details key={item.question} open={index === 0}>
      <summary className="cursor-pointer list-none py-3 font-bold marker:hidden">{item.question}</summary>
      <p className="pb-2 leading-loose text-muted-foreground">{item.answer}</p>
      {item.links.length > 0 && <div className="flex flex-wrap gap-x-5 gap-y-1 pb-3">{item.links.map((link) => <a key={link.href} href={link.href} className="text-sm font-semibold text-primary hover:underline">{link.label}</a>)}</div>}
    </details>)}</div>
  </section>;
}

function News({ items }: { items: GuideNews[] }) {
  if (!items.length) return null;
  return <section className="border-t border-border pt-6">
    <h2 className="mb-3 text-2xl font-bold">من تغطية سبق</h2>
    <ul className="divide-y divide-border">{items.map((item) => <li key={item.href} className="py-3">
      <a href={item.href} className="flex items-center justify-between gap-3 font-bold hover:text-primary hover:underline">{item.label}<span aria-hidden="true">‹</span></a>
      <small className="text-sm text-muted-foreground">{item.date}{item.archive ? " · من الأرشيف" : ""}</small>
    </li>)}</ul>
  </section>;
}

export function ServiceGuideView({ model }: { model: GuidePage }) {
  const { steps, sources, hub, cases = [], faq = [], news = [] } = model.guide;
  const directory = model.id === "guide";
  const topic = Boolean(hub) && !directory;
  return <>
    <SiteHeader />
    <main id="main-content" dir="rtl" lang="ar" className="mx-auto min-h-[65vh] max-w-6xl px-4 py-7 sm:px-6 lg:px-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(model.jsonLd).replace(/</g, "\\u003c") }} />
      <nav aria-label="مسار التنقل" className="flex items-center gap-2 text-sm text-muted-foreground"><a href="/">الرئيسية</a><span aria-hidden="true">‹</span>{directory ? <span>دليل الخدمات</span> : <><a href="/services/guide">دليل سبق</a><span aria-hidden="true">‹</span><span>{model.h1}</span></>}</nav>
      <header className={directory ? "mt-3 rounded-3xl bg-gradient-to-br from-sky-50 via-indigo-50 to-emerald-50 p-6 md:p-8" : "border-b border-border py-5"}>
        <p className="text-sm font-bold text-primary">دليل سبق للخدمات</p>
        <h1 className="my-2 text-3xl font-bold leading-relaxed text-foreground md:text-4xl">{model.h1}</h1>
        <p className="max-w-3xl text-lg leading-loose text-muted-foreground">{model.description}</p>
      </header>
      {directory ? <Directory model={model} />
        : topic ? <>
          {cases.length > 0 && <Cases items={cases} />}
          <div className="grid gap-10 pt-7 lg:grid-cols-[minmax(0,1fr)_320px]">
            <Faq items={faq} />
            <aside className="space-y-6"><News items={news} /><h2 className="text-xl font-bold">خدمات مرتبطة</h2><LinkList items={model.links} /></aside>
          </div>
        </>
        : <div className="grid gap-10 pt-7 lg:grid-cols-[minmax(0,1fr)_280px]"><article className="space-y-7">
          <section className="border-t border-border pt-6"><h2 className="mb-3 text-2xl font-bold">الخطوات</h2><ol className="list-decimal space-y-3 pe-6 text-lg leading-loose">{steps.map((step) => <li key={step}>{step}</li>)}</ol></section>
          {sources.length > 0 && <section className="border-t border-border pt-6"><h2 className="mb-3 text-2xl font-bold">المصادر الرسمية</h2><LinkList items={sources} /></section>}
          <Faq items={faq} /><News items={news} />
        </article><aside><h2 className="mb-3 text-xl font-bold">روابط مرتبطة</h2><LinkList items={model.links} /></aside></div>}
      <p className="mt-7 text-sm text-muted-foreground">آخر مراجعة <time dateTime={model.dateModified}>{model.dateModifiedLabel}</time></p>
    </main>
    <SiteFooter />
  </>;
}
