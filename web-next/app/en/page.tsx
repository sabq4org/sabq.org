import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocalizedEditionPage } from "@/components/LocalizedEditionPage";
import { editionMetadata, loadEdition } from "@/lib/editionMetadata";

export const revalidate = 60;
export const dynamicParams = true;

export async function generateMetadata(): Promise<Metadata> {
  try {
    const bundle = await loadEdition("en");
    return editionMetadata(bundle, "en", { empty: !bundle || bundle.articles.length === 0 });
  } catch {
    return editionMetadata(null, "en", { empty: true });
  }
}

export default async function EnglishHomePage() {
  const bundle = await loadEdition("en");
  if (!bundle) notFound();
  return <LocalizedEditionPage bundle={bundle} lang="en" />;
}
