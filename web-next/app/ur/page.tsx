import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LocalizedEditionPage } from "@/components/LocalizedEditionPage";
import { editionMetadata, loadEdition } from "@/lib/editionMetadata";

export const revalidate = 60;
export const dynamicParams = true;

export async function generateMetadata(): Promise<Metadata> {
  try {
    const bundle = await loadEdition("ur");
    return editionMetadata(bundle, "ur", { empty: !bundle || bundle.articles.length === 0 });
  } catch {
    return editionMetadata(null, "ur", { empty: true });
  }
}

export default async function UrduHomePage() {
  const bundle = await loadEdition("ur");
  if (!bundle) notFound();
  return <LocalizedEditionPage bundle={bundle} lang="ur" />;
}
