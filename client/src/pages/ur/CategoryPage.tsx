import { useParams, useSearch } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { UrduLayout } from "@/components/ur/UrduLayout";
import { useCanonical } from "@/hooks/useCanonical";
import { useAnalyticsPageMetadata } from "@/hooks/use-analytics";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Clock, Eye, Newspaper, Zap, Flame } from "lucide-react";
import { Link } from "wouter";
import { formatUrduTimeAgo } from "@shared/urRelativeTime";
import { UrduFooter } from "@/components/ur/UrduFooter";
import { NewsArticleCard } from "@/components/NewsArticleCard";
import type { ArticleWithDetails } from "@shared/schema";
import { useLocalizedCategoryBundle } from "@/hooks/useLocalizedCategoryBundle";

// Helper function to check if article is new (published within last 3 hours)
const isNewArticle = (publishedAt: Date | string | null | undefined) => {
  if (!publishedAt) return false;
  const published = typeof publishedAt === 'string' ? new Date(publishedAt) : publishedAt;
  const now = new Date();
  const diffInHours = (now.getTime() - published.getTime()) / (1000 * 60 * 60);
  return diffInHours <= 3;
};

export default function UrduCategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  const search = useSearch();
  const page = new URLSearchParams(search).get("page") || "1";

  const { data: user } = useQuery<{ id: string; firstName?: string; email?: string }>({
    queryKey: ["/api/auth/user"],
    retry: false,
  });

  const { data: bundle, isLoading, error } = useLocalizedCategoryBundle("ur", slug, page);
  const categoryLoading = isLoading;
  const articlesLoading = isLoading;
  const category = bundle;
  const articles = Array.isArray(bundle?.articles) ? bundle.articles : [];
  const requestError = error as (Error & { status?: number }) | null;

  useCanonical(bundle?.canonical || null);
  useAnalyticsPageMetadata(bundle ? `${bundle.name}${page !== "1" ? ` — صفحہ ${page}` : ""} | سبق` : categoryLoading ? null : "زمرہ نہیں ملا | سبق");

  if (categoryLoading) {
    return (
      <UrduLayout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <Skeleton className="h-64 w-full mb-8 rounded-xl" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <Skeleton key={i} className="h-80 rounded-lg" />
            ))}
          </div>
        </div>
      </UrduLayout>
    );
  }

  if (requestError && requestError.status !== 404) {
    return (
      <UrduLayout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center">
          <h1 className="text-3xl font-bold mb-4">زمرہ لوڈ نہیں ہو سکا</h1>
          <p className="text-muted-foreground">براہ کرم کچھ دیر بعد دوبارہ کوشش کریں۔</p>
        </div>
      </UrduLayout>
    );
  }

  if (!category) {
    return (
      <UrduLayout>
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 py-20 text-center">
          <h1 className="text-3xl font-bold mb-4">زمرہ نہیں ملا</h1>
          <p className="text-muted-foreground">ہمیں یہ زمرہ نہیں مل سکا</p>
        </div>
      </UrduLayout>
    );
  }

  return (
    <UrduLayout>
      <div>
        {/* Category Header (text + gradient). Hero cover image removed from
            category pages for faster mobile LCP — see Arabic CategoryPage. */}
        <div className="public-page-header bg-gradient-to-br from-primary/10 to-primary/5 py-12 sm:py-16">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-4 mb-4">
              <Newspaper className="h-12 w-12 sm:h-16 sm:w-16 text-primary" />
              <h1 className="public-page-title text-3xl sm:text-4xl md:text-5xl font-bold">
                {category.name}
              </h1>
            </div>
            {category.description && (
              <p className="public-page-description text-base sm:text-lg text-muted-foreground max-w-3xl">
                {category.description}
              </p>
            )}
          </div>
        </div>

        {/* Articles Grid */}
        <div className="public-container container mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
          {articlesLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : articles.length === 0 ? (
            <div className="text-center py-20">
              <Newspaper className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
              <h2 className="text-2xl font-bold mb-2">ابھی کوئی مضامین نہیں</h2>
              <p className="text-muted-foreground">
                اس وقت اس زمرے میں کوئی مضامین نہیں ہیں
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {articles.map((article, index) => <NewsArticleCard key={article.id} href={article.href} article={article as unknown as ArticleWithDetails} viewMode="grid" locale="ur" priority={index < 4} metadata={{ views: true }} />)}
              </div>
              {/* Mobile View: Vertical List */}
              <Card className="hidden overflow-hidden lg:hidden shadow-sm border border-border/40 dark:border-card-border">
                <CardContent className="p-0">
                  <div className="divide-y divide-border/50 dark:divide-border">
                    {articles.map((article) => {
                      const timeAgo = article.publishedAt
                        ? formatUrduTimeAgo(new Date(article.publishedAt))
                        : null;

                      return (
                        <div key={article.id}>
                          <Link href={`/ur/article/${article.englishSlug || article.slug}`}>
                            <div 
                              className="block group cursor-pointer"
                              data-testid={`link-article-mobile-${article.id}`}
                            >
                              <div className={`p-4 hover-elevate active-elevate-2 transition-all ${
                                article.newsType === "breaking" ? "bg-destructive/5" : ""
                              }`}>
                                <div className="flex gap-3">
                                  {/* Image */}
                                  <div className="relative flex-shrink-0 w-24 h-20 rounded-lg overflow-hidden">
                                    {article.imageUrl ? (
                                      <img
                                        src={article.imageUrl}
                                        alt={article.title}
                                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                                        loading="lazy"
                                      />
                                    ) : (
                                      <div className="w-full h-full bg-gradient-to-br from-primary/20 via-accent/20 to-primary/10" />
                                    )}
                                  </div>

                                  {/* Content */}
                                  <div className="flex-1 min-w-0 space-y-2">
                                    {/* Breaking/New Badge */}
                                    {article.newsType === "breaking" ? (
                                      <Badge 
                                        variant="destructive" 
                                        className="text-xs h-5 gap-1"
                                        data-testid={`badge-breaking-${article.id}`}
                                      >
                                        <Zap className="h-3 w-3" />
                                        تازہ خبر
                                      </Badge>
                                    ) : isNewArticle(article.publishedAt) ? (
                                      <Badge 
                                        className="text-xs h-5 gap-1 bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600"
                                        data-testid={`badge-new-${article.id}`}
                                      >
                                        <Flame className="h-3 w-3" />
                                        نیا
                                      </Badge>
                                    ) : null}

                                    {/* Title */}
                                    <h4 className={`font-bold text-sm line-clamp-2 leading-snug transition-colors ${
                                      article.newsType === "breaking"
                                        ? "text-destructive"
                                        : "group-hover:text-primary"
                                    }`} data-testid={`text-article-title-${article.id}`}>
                                      {article.title}
                                    </h4>

                                    {/* Meta Info */}
                                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                                      {timeAgo && (
                                        <span className="flex items-center gap-1">
                                          <Clock className="h-3 w-3" />
                                          {timeAgo}
                                        </span>
                                      )}
                                      {article.views !== undefined && (
                                        <span className="flex items-center gap-1">
                                          <Eye className="h-3 w-3" />
                                          {article.views.toLocaleString()}
                                        </span>
                                      )}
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

              {/* Desktop View: Grid with 4 columns */}
              <div className="hidden lg:hidden grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {articles.map((article) => (
                  <Link key={article.id} href={`/ur/article/${article.englishSlug || article.slug}`}>
                    <Card 
                      className={`cursor-pointer h-full overflow-hidden shadow-sm border border-border/40 dark:border-card-border ${
                        article.newsType === "breaking" ? "bg-destructive/5" : ""
                      }`}
                      data-testid={`card-article-${article.id}`}
                    >
                      {article.imageUrl && (
                        <div className="relative h-48 overflow-hidden">
                          <img
                            src={article.imageUrl}
                            alt={article.title}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                          {article.newsType === "breaking" ? (
                            <Badge 
                              variant="destructive" 
                              className="absolute top-3 left-3 gap-1" 
                              data-testid={`badge-breaking-${article.id}`}
                            >
                              <Zap className="h-3 w-3" />
                              تازہ خبر
                            </Badge>
                          ) : isNewArticle(article.publishedAt) ? (
                            <Badge 
                              className="absolute top-3 left-3 gap-1 bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600" 
                              data-testid={`badge-new-${article.id}`}
                            >
                              <Flame className="h-3 w-3" />
                              نیا
                            </Badge>
                          ) : null}
                        </div>
                      )}
                      
                      <CardContent className="p-4 space-y-3">
                        <h3 
                          className={`font-bold text-lg line-clamp-2 ${
                            article.newsType === "breaking"
                              ? "text-destructive"
                              : "text-foreground"
                          }`}
                          data-testid={`text-article-title-${article.id}`}
                        >
                          {article.title}
                        </h3>
                        
                        {article.excerpt && (
                          <p className="text-sm text-muted-foreground line-clamp-2">
                            {article.excerpt}
                          </p>
                        )}

                        <div className="flex items-center gap-4 text-xs text-muted-foreground pt-2">
                          {article.publishedAt && (
                            <div className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              <span>
                                {formatUrduTimeAgo(new Date(article.publishedAt))}
                              </span>
                            </div>
                          )}
                          
                          {article.views !== undefined && (
                            <div className="flex items-center gap-1">
                              <Eye className="h-3 w-3" />
                              <span>{article.views.toLocaleString()}</span>
                            </div>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </>
          )}
          {bundle?.pagination && (
            <nav aria-label="زمرہ صفحات" className="mt-8 flex justify-between gap-4">
              {bundle.pagination.previousHref ? <a href={bundle.pagination.previousHref} rel="prev" className="text-primary">پچھلا صفحہ</a> : <span />}
              {bundle.pagination.nextHref && <a href={bundle.pagination.nextHref} rel="next" className="text-primary">اگلا صفحہ</a>}
            </nav>
          )}
        </div>
      </div>
      <UrduFooter />
    </UrduLayout>
  );
}
