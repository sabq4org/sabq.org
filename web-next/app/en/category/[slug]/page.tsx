import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocalizedEditionPage } from "@/components/LocalizedEditionPage";
import { editionMetadata, loadEdition } from "@/lib/editionMetadata";
import { readLocalizedPage } from "@/lib/localizedPage";

export const revalidate = 60;
export const dynamicParams = true;

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ page?: string | string[] }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = readLocalizedPage((await searchParams).page);
  if (page === null) return editionMetadata(null, "en", { category: true, empty: true });
  try {
    const bundle = await loadEdition("en", slug, page);
    return editionMetadata(bundle, "en", { category: true, empty: !bundle || bundle.articles.length === 0 });
  } catch {
    return editionMetadata(null, "en", { category: true, empty: true });
  }
}

export default async function EnglishCategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const page = readLocalizedPage((await searchParams).page);
  if (page === null) notFound();
  const bundle = await loadEdition("en", slug, page);
  if (!bundle) notFound();
  return <LocalizedEditionPage bundle={bundle} lang="en" />;
}
