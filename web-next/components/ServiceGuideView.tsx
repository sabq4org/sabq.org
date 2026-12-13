import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";

type GuideLink = { href: string; label: string };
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
  guide: { groups: { title: string; links: GuideLink[] }[]; steps: string[]; sources: GuideLink[] };
};

function Links({ items }: { items: GuideLink[] }) {
  return <ul className="divide-y divide-border">{items.map((item) =>
    <li key={item.href}><a className="block py-3 text-primary hover:underline" href={item.href}>{item.label}</a></li>,
  )}</ul>;
}

export function ServiceGuideView({ model }: { model: GuidePage }) {
  const { groups, steps, sources } = model.guide;
  const directory = model.id === "guide";
  return (
    <>
      <SiteHeader />
      <main id="main-content" dir="rtl" lang="ar" className="mx-auto max-w-5xl px-4 py-8">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(model.jsonLd).replace(/</g, "\\u003c") }} />
        <nav aria-label="مسار التنقل" className="text-sm text-muted-foreground">
          <a href="/">الرئيسية</a> › {directory ? "الخدمات" : <a href="/services/guide">دليل سبق</a>}
        </nav>
        <h1 className="my-5 text-3xl font-bold">{model.h1}</h1>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_280px]">
          <article className="space-y-5">
            <p className="text-lg leading-loose">{model.description}</p>
            {groups.map((group) => <section key={group.title}>
              <h2 className="text-xl font-bold">{group.title}</h2><Links items={group.links} />
            </section>)}
            {!directory && <>
              <h2 className="text-xl font-bold">الخطوات</h2>
              <ol className="list-decimal space-y-3 pr-6 leading-loose">{steps.map((step) => <li key={step}>{step}</li>)}</ol>
              <h2 className="text-xl font-bold">المصادر الرسمية</h2>
              <Links items={sources} />
            </>}
            <p className="text-sm text-muted-foreground">آخر مراجعة <time dateTime={model.dateModified}>{model.dateModifiedLabel}</time></p>
          </article>
          <aside><h2 className="text-xl font-bold">{directory ? "مواعيدك" : "خدمات ذات صلة"}</h2><Links items={model.links} /></aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
