import type { Metadata } from "next";
import { cache } from "react";
import { getEditionBundle, type EditionBundle } from "./seoBundle";

export type EditionLang = "en" | "ur";

// Metadata and the visible list share the same result for this request.
export const loadEdition = cache((lang: EditionLang, category?: string, page?: number) =>
  getEditionBundle(lang, { category, page }));

const SITE_URL = () => process.env.PUBLIC_SITE_URL || "https://sabq.org";

export const EDITION_FALLBACKS: Record<EditionLang, { name: string; title: string; description: string }> = {
  en: {
    name: "Sabq News",
    title: "Sabq News — Latest News",
    description: "The latest news and coverage from Sabq News.",
  },
  ur: {
    name: "سبق نیوز",
    title: "سبق نیوز — تازہ ترین خبریں",
    description: "سبق نیوز سے سعودی عرب اور دنیا بھر کی تازہ ترین خبریں۔",
  },
};

export function editionMetadata(
  bundle: EditionBundle | null,
  lang: EditionLang,
  options: { category?: boolean; empty?: boolean } = {},
): Metadata {
  const fallback = EDITION_FALLBACKS[lang];
  const title = bundle?.title || fallback.title;
  const description = bundle?.description || fallback.description;
  const canonical = bundle?.canonical || `${SITE_URL()}/${lang}`;
  const staging = process.env.STAGING_NO_INDEX === "true";
  const noindex = staging || options.empty === true || !bundle;
  const rss = `${SITE_URL()}/api/rss/${lang}/articles`;
  const languages = options.category
    ? undefined
    : {
        ar: SITE_URL(),
        en: `${SITE_URL()}/en`,
        ur: `${SITE_URL()}/ur`,
        "x-default": SITE_URL(),
      };

  return {
    title: { absolute: title },
    description,
    alternates: { canonical, languages, types: { "application/rss+xml": rss } },
    robots: noindex
      ? { index: false, follow: !staging, nocache: true }
      : { index: true, follow: true, "max-image-preview": "large" },
    openGraph: {
      type: "website",
      url: canonical,
      title,
      description,
      siteName: fallback.name,
      locale: lang === "en" ? "en_US" : "ur_PK",
    },
    twitter: {
      card: "summary_large_image",
      site: "@sabq",
      title,
      description,
    },
  };
}
