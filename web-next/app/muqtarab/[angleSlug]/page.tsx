import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { ArticleCard } from "@/components/ArticleCard";
import { getMuqtarabAngleSeoBundle } from "@/lib/seoBundle";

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
  params: Promise<{ angleSlug: string }>;
}): Promise<Metadata> {
  const { angleSlug } = await params;
  const bundle = await getMuqtarabAngleSeoBundle(angleSlug);
  if (!bundle) {
    return { title: "زاوية غير موجودة", robots: { index: false, follow: true } };
  }
  const title = `${bundle.name} — مُقترب — سبق`;
  return {
    title: { absolute: title },
    description: bundle.description,
    alternates: { canonical: bundle.canonical },
    robots:
      process.env.STAGING_NO_INDEX === "true"
        ? { index: false, follow: false, nocache: true }
        : { index: true, follow: true, "max-image-preview": "large" },
    openGraph: {
      type: "profile",
      title,
      description: bundle.description,
      url: bundle.canonical,
      siteName: "صحيفة سبق الإلكترونية",
      locale: "ar_SA",
      images: bundle.imageUrl ? [{ url: bundle.imageUrl }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      site: "@sabq",
      title,
      description: bundle.description,
      images: bundle.imageUrl ? [bundle.imageUrl] : undefined,
    },
  };
}

export default async function MuqtarabAnglePage({
  params,
}: {
  params: Promise<{ angleSlug: string }>;
}) {
  const { angleSlug } = await params;
  const bundle = await getMuqtarabAngleSeoBundle(angleSlug);
  if (!bundle) notFound();

  return (
    <>
      <SiteHeader />
      <main
        id="main-content"
        role="main"
        dir="rtl"
        className="container mx-auto px-4 py-6 sm:px-6 lg:px-8"
      >
        <header className="mb-8 border-b pb-6">
          <p className="text-sm font-semibold text-primary">مُقترب</p>
          <h1 className="mt-1 text-2xl font-bold text-foreground sm:text-3xl">{bundle.name}</h1>
          {bundle.description && (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {bundle.description}
            </p>
          )}
          {bundle.writerName && (
            <p className="mt-3 text-sm text-muted-foreground">
              بقلم:{" "}
              {bundle.writerProfileUrl ? (
                <a href={bundle.writerProfileUrl} className="font-medium text-foreground hover:text-primary">
                  {bundle.writerName}
                </a>
              ) : (
                <span className="font-medium text-foreground">{bundle.writerName}</span>
              )}
            </p>
          )}
        </header>

        {bundle.topics.length > 0 && (
          <section aria-label={`مواضيع زاوية ${bundle.name}`}>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {bundle.topics.map((item, index) => (
                <ArticleCard key={item.href} item={item} priority={index === 0} />
              ))}
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(bundle.jsonLd) }}
      />
    </>
  );
}
