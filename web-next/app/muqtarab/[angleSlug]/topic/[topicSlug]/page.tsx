import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { getMuqtarabTopicSeoBundle } from "@/lib/seoBundle";

export const revalidate = 60;
export const dynamicParams = true;

function safeJsonLd(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ angleSlug: string; topicSlug: string }>;
}): Promise<Metadata> {
  const { angleSlug, topicSlug } = await params;
  const bundle = await getMuqtarabTopicSeoBundle(angleSlug, topicSlug);
  if (!bundle) {
    return { title: "موضوع غير موجود", robots: { index: false, follow: true } };
  }
  const title = `${bundle.title} — مُقترب — سبق`;
  return {
    title: { absolute: title },
    description: bundle.excerpt,
    alternates: { canonical: bundle.canonical },
    robots:
      process.env.STAGING_NO_INDEX === "true"
        ? { index: false, follow: false, nocache: true }
        : { index: true, follow: true, "max-image-preview": "large" },
    openGraph: {
      type: "article",
      title,
      description: bundle.excerpt,
      url: bundle.canonical,
      siteName: "صحيفة سبق الإلكترونية",
      locale: "ar_SA",
      images: bundle.imageUrl ? [{ url: bundle.imageUrl }] : undefined,
      publishedTime: bundle.publishedAt || undefined,
      modifiedTime: bundle.updatedAt || undefined,
      section: bundle.angleName,
    },
    twitter: {
      card: "summary_large_image",
      site: "@sabq",
      title,
      description: bundle.excerpt,
      images: bundle.imageUrl ? [bundle.imageUrl] : undefined,
    },
  };
}

export default async function MuqtarabTopicPage({
  params,
}: {
  params: Promise<{ angleSlug: string; topicSlug: string }>;
}) {
  const { angleSlug, topicSlug } = await params;
  const bundle = await getMuqtarabTopicSeoBundle(angleSlug, topicSlug);
  if (!bundle) notFound();

  const siteUrl = process.env.PUBLIC_SITE_URL || "https://sabq.org";
  const angleHref = `/muqtarab/${encodeURIComponent(bundle.angleSlug)}`;
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "الرئيسية", item: siteUrl },
      { "@type": "ListItem", position: 2, name: bundle.angleName, item: `${siteUrl}${angleHref}` },
      { "@type": "ListItem", position: 3, name: bundle.title, item: bundle.canonical },
    ],
  };

  return (
    <>
      <SiteHeader />
      <main id="main-content" role="main" dir="rtl" className="mx-auto max-w-3xl px-4 py-6">
        <article>
          <a href={angleHref} className="text-sm font-semibold text-primary">
            {bundle.angleName} — مُقترب
          </a>
          <h1 className="mt-2 text-2xl font-bold leading-tight md:text-4xl">{bundle.title}</h1>
          {bundle.excerpt && (
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">{bundle.excerpt}</p>
          )}
          {bundle.imageUrl && (
            <figure className="my-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={bundle.imageUrl}
                alt={bundle.title}
                className="w-full rounded-xl object-cover"
              />
            </figure>
          )}
          {bundle.contentHtml && (
            <div
              className="prose prose-lg max-w-none leading-relaxed text-foreground"
              dangerouslySetInnerHTML={{ __html: bundle.contentHtml }}
            />
          )}
        </article>
      </main>
      <SiteFooter />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd([bundle.jsonLd, breadcrumbJsonLd]) }}
      />
    </>
  );
}
