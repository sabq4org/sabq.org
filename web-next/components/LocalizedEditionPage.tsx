import { ArticleCard } from "@/components/ArticleCard";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import type { EditionBundle } from "@/lib/seoBundle";
import type { EditionLang } from "@/lib/editionMetadata";

const copy: Record<EditionLang, {
  homeHeading: string;
  sections: string;
  previous: string;
  next: string;
  pagination: string;
  empty: string;
  home: string;
  latest: string;
}> = {
  en: {
    homeHeading: "Sabq News — Latest News",
    sections: "Sections",
    previous: "Previous page",
    next: "Next page",
    pagination: "Section pages",
    empty: "No articles are available right now.",
    home: "Home",
    latest: "Latest news",
  },
  ur: {
    homeHeading: "سبق نیوز — تازہ ترین خبریں",
    sections: "زمرے",
    previous: "پچھلا صفحہ",
    next: "اگلا صفحہ",
    pagination: "زمرے کے صفحات",
    empty: "اس وقت کوئی خبر دستیاب نہیں۔",
    home: "ہوم",
    latest: "تازہ ترین خبریں",
  },
};

const siteUrl = () => process.env.PUBLIC_SITE_URL || "https://sabq.org";

export function LocalizedEditionPage({ bundle, lang }: { bundle: EditionBundle; lang: EditionLang }) {
  const text = copy[lang];
  const dir = lang === "ur" ? "rtl" : "ltr";
  const isCategory = bundle.pagination !== null;
  const empty = bundle.articles.length === 0;
  const jsonLd = isCategory ? categoryJsonLd(bundle, lang) : homeJsonLd(bundle, lang);

  return (
    <div lang={lang} dir={dir}>
      <SiteHeader locale={lang} />
      <main id="main-content" role="main" dir={dir} className="container mx-auto px-4 py-6 sm:px-6 lg:px-8">
        {!isCategory && <h1 className="mb-4 text-2xl font-bold sm:text-3xl">{text.homeHeading}</h1>}

        {!isCategory && bundle.sections.length > 0 && (
          <nav aria-label={text.sections} className="mb-6 flex flex-wrap gap-2">
            {bundle.sections.map((section) => (
              <a key={section.href} href={section.href} className="rounded-full border border-border bg-card px-3.5 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary hover:text-primary">
                {section.title}
              </a>
            ))}
          </nav>
        )}

        {isCategory && (
          <header className="mb-4 border-b pb-3 sm:mb-6 sm:pb-4">
            <h1 className="text-2xl font-bold text-foreground sm:text-3xl">{bundle.name || bundle.title}</h1>
            {bundle.description && <p className="mt-2 text-sm text-muted-foreground">{bundle.description}</p>}
          </header>
        )}

        {empty ? (
          <p className="text-muted-foreground">{text.empty}</p>
        ) : (
          <section aria-label={isCategory ? bundle.name : text.latest} className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {bundle.articles.map((item, index) => (
              <ArticleCard key={item.id || item.href} item={item} priority={index === 0} unframedMobile={isCategory} lang={lang} />
            ))}
          </section>
        )}

        {isCategory && bundle.pagination && (
          <nav aria-label={text.pagination} className="mt-8 flex justify-between gap-4">
            {bundle.pagination.previousHref ? <a href={bundle.pagination.previousHref} rel="prev">{text.previous}</a> : <span />}
            {bundle.pagination.nextHref ? <a href={bundle.pagination.nextHref} rel="next">{text.next}</a> : <span />}
          </nav>
        )}
      </main>
      <SiteFooter sections={bundle.sections} locale={lang} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
    </div>
  );
}

function homeJsonLd(bundle: EditionBundle, lang: EditionLang) {
  const url = siteUrl();
  return [
    {
      "@context": "https://schema.org",
      "@type": "NewsMediaOrganization",
      name: lang === "en" ? "Sabq News" : "سبق نیوز",
      alternateName: "Sabq",
      url,
      logo: { "@type": "ImageObject", url: `${url}/branding/sabq-og-image.png` },
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: bundle.name,
      url: `${url}/${lang}`,
      inLanguage: lang,
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: bundle.title,
      itemListElement: bundle.articles.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: `${url}${item.href}`,
        name: item.title,
      })),
    },
  ];
}

function categoryJsonLd(bundle: EditionBundle, lang: EditionLang) {
  const url = siteUrl();
  const page = bundle.pagination?.page || 1;
  return [
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: bundle.name,
      description: bundle.description,
      url: bundle.canonical,
      inLanguage: lang,
      isPartOf: { "@type": "WebSite", name: lang === "en" ? "Sabq News" : "سبق نیوز", url: `${url}/${lang}` },
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: bundle.name,
      itemListElement: bundle.articles.map((item, index) => ({
        "@type": "ListItem",
        position: (page - 1) * (bundle.pagination?.limit || bundle.articles.length) + index + 1,
        url: `${url}${item.href}`,
        name: item.title,
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: lang === "en" ? "Home" : "ہوم", item: `${url}/${lang}` },
        { "@type": "ListItem", position: 2, name: bundle.name, item: bundle.canonical },
      ],
    },
  ];
}

function safeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}
