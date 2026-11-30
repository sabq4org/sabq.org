import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowRight, Clock, Eye, TrendingUp, Flame, Zap, Newspaper } from "lucide-react";
import { EnglishLayout } from "@/components/en/EnglishLayout";
import { EnglishHeroCarousel } from "@/components/en/EnglishHeroCarousel";
import { EnglishQuadCategoriesBlock } from "@/components/en/EnglishQuadCategoriesBlock";
import { EnglishFooter } from "@/components/en/EnglishFooter";
import { useCanonical } from "@/hooks/useCanonical";
import { useAnalyticsPageMetadata } from "@/hooks/use-analytics";
import { getObjectPosition } from "@/lib/imageUtils";
import type { EnArticleWithDetails } from "@shared/schema";
import { formatDistanceToNow } from "date-fns";

const isNewArticle = (publishedAt: Date | string | null | undefined) => {
  if (!publishedAt) return false;
  const published = typeof publishedAt === "string" ? new Date(publishedAt) : publishedAt;
  const diffInHours = (Date.now() - published.getTime()) / (1000 * 60 * 60);
  return diffInHours <= 3;
};

const LATEST_NEWS_COUNT = 16;
const LATEST_FETCH_LIMIT = 60;

export default function EnglishHome() {
  useCanonical("https://sabq.org/en");
  useAnalyticsPageMetadata("Sabq Smart - Intelligent News Platform");

  const { data: articlesRaw, isLoading: articlesLoading } = useQuery<EnArticleWithDetails[]>({
    // Fetch a wider window than the API default (20): featured pieces share the
    // same feed, so 20 often left only ~7 regular items for "Latest News".
    queryKey: ["/api/en/articles", { limit: LATEST_FETCH_LIMIT, homepage: 1 }],
  });
  const articles = Array.isArray(articlesRaw) ? articlesRaw : [];

  // Hero: featured stories from the last 3 days; fallback to any featured in first 20, or the newest story.
  const published = articles.filter((article) => article.status === "published");
  const heroCutoff = Date.now() - 3 * 24 * 60 * 60 * 1000;
  const recentFeatured = published
    .slice(0, 20)
    .filter(
      (article) =>
        article.isFeatured &&
        article.publishedAt &&
        new Date(article.publishedAt).getTime() >= heroCutoff,
    );
  const fallbackFeatured = published.slice(0, 20).filter((article) => article.isFeatured);
  const featuredArticles =
    recentFeatured.length > 0
      ? recentFeatured
      : fallbackFeatured.length > 0
        ? fallbackFeatured
        : published.slice(0, 1);

  const heroIds = new Set(featuredArticles.map((article) => article.id));
  const regularArticles = published
    .filter((article) => !heroIds.has(article.id))
    .slice(0, LATEST_NEWS_COUNT);

  if (articlesLoading) {
    return (
      <EnglishLayout>
        <div className="container max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
          <Skeleton className="h-[360px] w-full rounded-xl" />
          <Skeleton className="h-9 w-48" />
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
              <Skeleton key={i} className="h-72 rounded-xl" />
            ))}
          </div>
        </div>
        <EnglishFooter />
      </EnglishLayout>
    );
  }

  return (
    <EnglishLayout>
      <div className="flex-1">
        <div className="container max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-4">
          {featuredArticles.length > 0 && (
            <EnglishHeroCarousel articles={featuredArticles} />
          )}
        </div>

        <div className="container max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
          {regularArticles.length > 0 && (
            <section className="scroll-fade-in" aria-labelledby="en-latest-news-heading">
              <div className="flex items-end justify-between gap-4 mb-6">
                <div>
                  <div className="flex items-center gap-2.5 mb-1">
                    <TrendingUp className="h-6 w-6 text-primary" aria-hidden="true" />
                    <h2 id="en-latest-news-heading" className="text-2xl md:text-3xl font-bold tracking-tight">
                      Latest News
                    </h2>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    All the latest articles sorted from newest to oldest
                  </p>
                </div>
                <Link
                  href="/en/news"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline shrink-0"
                  data-testid="link-view-all-news"
                >
                  <span>View all</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              {/* Mobile View: Vertical List */}
              <Card className="overflow-hidden lg:hidden border border-border/60 shadow-sm">
                <CardContent className="p-0">
                  <div className="divide-y divide-border/60">
                    {regularArticles.map((article) => {
                      const timeAgo = article.publishedAt
                        ? formatDistanceToNow(new Date(article.publishedAt), { addSuffix: true })
                        : null;

                      return (
                        <div key={article.id}>
                          <Link href={`/en/article/${article.englishSlug || article.slug}`}>
                            <div
                              className="block group cursor-pointer"
                              data-testid={`link-article-mobile-${article.id}`}
                            >
                              <div className="p-4 hover-elevate active-elevate-2 transition-all">
                                <div className="flex gap-3">
                                  <div className="relative flex-shrink-0 w-24 h-20 rounded-lg overflow-hidden bg-muted">
                                    {article.imageUrl ? (
                                      <img
                                        src={article.imageUrl}
                                        alt={article.title}
                                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                                        style={{ objectPosition: getObjectPosition(article) }}
                                        loading="lazy"
                                      />
                                    ) : (
                                      <div className="w-full h-full bg-gradient-to-br from-primary/15 via-muted to-primary/5 flex items-center justify-center">
                                        <Newspaper className="h-6 w-6 text-muted-foreground/40" aria-hidden="true" />
                                      </div>
                                    )}
                                  </div>

                                  <div className="flex-1 min-w-0 space-y-1.5">
                                    {article.newsType === "breaking" ? (
                                      <Badge
                                        variant="destructive"
                                        className="text-xs h-5 gap-1"
                                        data-testid={`badge-breaking-${article.id}`}
                                      >
                                        <Zap className="h-3 w-3" aria-hidden="true" />
                                        Breaking
                                      </Badge>
                                    ) : isNewArticle(article.publishedAt) ? (
                                      <Badge
                                        className="text-xs h-5 gap-1 bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600"
                                        data-testid={`badge-new-${article.id}`}
                                      >
                                        <Flame className="h-3 w-3" aria-hidden="true" />
                                        New
                                      </Badge>
                                    ) : article.category ? (
                                      <Badge
                                        variant="outline"
                                        className="text-xs h-5"
                                        data-testid={`badge-article-category-${article.id}`}
                                      >
                                        {article.category.icon} {article.category.name}
                                      </Badge>
                                    ) : null}

                                    <h3
                                      className={`font-bold text-sm line-clamp-2 leading-snug transition-colors ${
                                        article.newsType === "breaking"
                                          ? "text-destructive"
                                          : "group-hover:text-primary"
                                      }`}
                                      data-testid={`text-article-title-${article.id}`}
                                    >
                                      {article.title}
                                    </h3>

                                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                      {timeAgo && (
                                        <span className="flex items-center gap-1">
                                          <Clock className="h-3 w-3" aria-hidden="true" />
                                          {timeAgo}
                                        </span>
                                      )}
                                      <span className="flex items-center gap-1">
                                        <Eye className="h-3 w-3" aria-hidden="true" />
                                        {(article.views || 0).toLocaleString("en-US")}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </Link>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              {/* Desktop View: 4-Column Grid */}
              <div className="hidden lg:grid gap-6 md:grid-cols-2 lg:grid-cols-4">
                {regularArticles.map((article) => (
                  <Link
                    key={article.id}
                    href={`/en/article/${article.englishSlug || article.slug}`}
                    className="block h-full"
                  >
                    <Card
                      className={`hover-elevate active-elevate-2 h-full flex flex-col cursor-pointer overflow-hidden group border border-border/60 shadow-sm ${
                        article.newsType === "breaking" ? "bg-destructive/5 border-destructive/30" : ""
                      }`}
                      data-testid={`card-article-${article.id}`}
                    >
                      <div className="relative h-48 overflow-hidden bg-muted shrink-0">
                        {article.imageUrl ? (
                          <img
                            src={article.imageUrl}
                            alt={article.title}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            style={{ objectPosition: getObjectPosition(article) }}
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-primary/15 via-muted to-primary/5 flex items-center justify-center">
                            <Newspaper className="h-10 w-10 text-muted-foreground/30" aria-hidden="true" />
                          </div>
                        )}
                        {article.newsType === "breaking" ? (
                          <Badge
                            variant="destructive"
                            className="absolute top-3 start-3 gap-1"
                            data-testid={`badge-breaking-${article.id}`}
                          >
                            <Zap className="h-3 w-3" aria-hidden="true" />
                            Breaking
                          </Badge>
                        ) : isNewArticle(article.publishedAt) ? (
                          <Badge
                            className="absolute top-3 start-3 gap-1 bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600"
                            data-testid={`badge-new-${article.id}`}
                          >
                            <Flame className="h-3 w-3" aria-hidden="true" />
                            New
                          </Badge>
                        ) : article.category ? (
                          <Badge
                            variant="secondary"
                            className="absolute top-3 start-3 bg-background/90 backdrop-blur-sm text-foreground"
                            data-testid={`badge-category-${article.id}`}
                          >
                            {article.category.icon} {article.category.name}
                          </Badge>
                        ) : null}
                      </div>

                      <CardContent className="p-4 flex-1 flex flex-col gap-2.5">
                        <h3
                          className={`text-base font-bold leading-snug line-clamp-2 transition-colors ${
                            article.newsType === "breaking"
                              ? "text-destructive"
                              : "group-hover:text-primary"
                          }`}
                        >
                          {article.title}
                        </h3>
                        {article.excerpt && (
                          <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                            {article.excerpt}
                          </p>
                        )}
                        <div className="mt-auto pt-3 border-t border-border/60 flex items-center justify-between text-xs text-muted-foreground">
                          {article.publishedAt ? (
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              {formatDistanceToNow(new Date(article.publishedAt), { addSuffix: true })}
                            </span>
                          ) : <span />}
                          <span className="flex items-center gap-1">
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            {(article.views || 0).toLocaleString("en-US")}
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Quad Categories Block */}
        <div className="scroll-fade-in">
          <EnglishQuadCategoriesBlock />
        </div>

        {articles.length === 0 && (
          <div className="container max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
            <Card className="p-12 text-center">
              <p className="text-muted-foreground mb-4">No articles available yet.</p>
              <Link href="/en/dashboard">
                <Button data-testid="button-create-article">
                  Create First Article <ArrowRight className="w-4 h-4 ms-2" aria-hidden="true" />
                </Button>
              </Link>
            </Card>
          </div>
        )}
      </div>

      <EnglishFooter />
    </EnglishLayout>
  );
}
