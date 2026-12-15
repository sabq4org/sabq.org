import { useQuery } from "@tanstack/react-query";
import { apiUrl } from "@/lib/queryClient";

export type LocalizedCategoryBundle = {
  lang: "en" | "ur";
  name: string;
  title: string;
  description: string;
  canonical: string;
  articles: Array<{
    id: string;
    slug: string;
    englishSlug: string | null;
    title: string;
    href: string;
    views: number;
    publishedAt: string;
    excerpt: string;
    imageUrl: string | null;
    newsType: string | null;
    aiSummary?: string | null;
  }>;
  sections: Array<{ href: string; title: string }>;
  pagination: { page: number; limit: number; previousHref: string | null; nextHref: string | null; hasMore: boolean };
};

export function buildLocalizedCategoryBundleUrl(lang: "en" | "ur", category: string, page: string): string {
  const params = new URLSearchParams({ lang, category, page });
  return apiUrl(`/api/edge/edition-bundle?${params.toString()}`);
}

export function useLocalizedCategoryBundle(lang: "en" | "ur", category: string | undefined, page: string) {
  return useQuery<LocalizedCategoryBundle>({
    queryKey: ["localized-category-bundle", lang, category, page],
    queryFn: async ({ signal }) => {
      const res = await fetch(buildLocalizedCategoryBundleUrl(lang, category || "", page), { credentials: "include", signal });
      if (!res.ok) {
        const requestError = new Error(res.status === 404 ? "Category not found" : "Failed to fetch category") as Error & { status?: number };
        requestError.status = res.status;
        throw requestError;
      }
      return res.json();
    },
    enabled: !!category,
  });
}
