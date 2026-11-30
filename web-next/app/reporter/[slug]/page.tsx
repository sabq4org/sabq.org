import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { ArticleCard } from "@/components/ArticleCard";
import { getReporterSeoBundle } from "@/lib/seoBundle";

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
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const bundle = await getReporterSeoBundle(slug);
  if (!bundle) {
    return { title: "كاتب غير موجود", robots: { index: false, follow: true } };
  }
  const title = `${bundle.name} — سبق`;
  return {
    title: { absolute: title },
    description: bundle.bio.slice(0, 220),
    alternates: { canonical: bundle.canonical },
    robots:
      process.env.STAGING_NO_INDEX === "true"
        ? { index: false, follow: false, nocache: true }
        : { index: true, follow: true, "max-image-preview": "large" },
    openGraph: {
      type: "profile",
      title,
      description: bundle.bio.slice(0, 220),
      url: bundle.canonical,
      siteName: "صحيفة سبق الإلكترونية",
      locale: "ar_SA",
      images: bundle.imageUrl ? [{ url: bundle.imageUrl }] : undefined,
    },
    twitter: {
      card: "summary_large_image",
      site: "@sabq",
      title,
      description: bundle.bio.slice(0, 220),
      images: bundle.imageUrl ? [bundle.imageUrl] : undefined,
    },
  };
}

export default async function ReporterProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const bundle = await getReporterSeoBundle(slug);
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
        <header className="mb-8 flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-center">
          {bundle.imageUrl && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={bundle.imageUrl}
              alt={bundle.name}
              width={96}
              height={96}
              className="h-24 w-24 rounded-full object-cover"
            />
          )}
          <div>
            <h1 className="text-2xl font-bold text-foreground sm:text-3xl">{bundle.name}</h1>
            {bundle.jobTitle && (
              <p className="mt-1 text-sm font-medium text-primary">{bundle.jobTitle}</p>
            )}
            {bundle.bio && (
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
                {bundle.bio}
              </p>
            )}
          </div>
        </header>

        {bundle.articles.length > 0 && (
          <section aria-label={`أحدث أخبار ${bundle.name}`}>
            <h2 className="mb-4 text-lg font-bold text-foreground">
              أحدث أخبار ومقالات {bundle.name}
            </h2>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {bundle.articles.map((item, index) => (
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
