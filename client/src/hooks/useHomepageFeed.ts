import { useQuery } from "@tanstack/react-query";
import { readHomepageCache } from "@/lib/homepageCache";
import type { ArticleWithDetails } from "@shared/schema";

interface HomepageData {
  hero: ArticleWithDetails[];
  forYou: ArticleWithDetails[];
  breaking: ArticleWithDetails[];
  editorPicks: ArticleWithDetails[];
  deepDive: ArticleWithDetails[];
  trending: Array<{ topic: string; count: number; views: number; articles: number; comments: number }>;
}

export function useHomepageFeed() {
  return useQuery<HomepageData>({
    queryKey: ["/api/homepage-lite"],
    staleTime: 60_000,
    gcTime: 10 * 60 * 1000, // Keep in cache for 10 minutes
    refetchInterval: 60 * 1000, // Poll every 60 seconds for new articles (SSE was removed)
    refetchIntervalInBackground: false, // Don't waste resources when tab hidden
    refetchOnWindowFocus: true, // Refetch when user returns to tab
    // Inherits the global retry policy (isRetriableError + backoff/jitter in
    // queryClient.ts): a transient "Load failed" when the focus refetch fires
    // on an idle-tab resume is retried up to 3× and self-heals before any error
    // ever reaches the UI.
    // Paint the last-known feed instantly on reload (HTML is no-store, so the
    // in-memory cache is empty after a refresh) while we revalidate in the
    // background. Eliminates the full-screen skeleton flash on every refresh.
    placeholderData: () => readHomepageCache<HomepageData>(),
  });
}
