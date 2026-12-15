/**
 * المحتوى المدفوع أسفل الخبر — يُخدم من «إعلانات سبق» (placement=article_bottom)
 * ويقيس الظهور الحقيقي لكل بطاقة (نصف البطاقة ثانية متصلة).
 */
import type { ReactNode } from "react";
import { Link } from "wouter";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ArrowLeft, Sparkles } from "lucide-react";
import { openSabqAd, useServedAds, type ServedAd } from "@/components/SabqAdSlot";
import { useSabqAdViewability } from "@/lib/sabqAdsTracking";

interface NativeAdsSectionProps {
  articleId?: string;
  categorySlug?: string;
  keywords?: string[];
  limit?: number;
}

function Tracked({ ad, category, children, className, testId }: { ad: ServedAd; category?: string; children: ReactNode; className?: string; testId?: string }) {
  const ref = useSabqAdViewability(ad.id, category);
  return (
    <div ref={ref} className={className} data-testid={testId} onClick={() => openSabqAd(ad, category)}>
      {children}
    </div>
  );
}

export function NativeAdsSection({ categorySlug, limit = 4 }: NativeAdsSectionProps) {
  const { data, isLoading } = useServedAds("article_bottom", categorySlug, Math.min(3, limit));
  const ads = Array.isArray(data) ? data : [];
  const handleAdClick = (ad: ServedAd) => openSabqAd(ad, categorySlug);

  if (isLoading) {
    return (
      <section
        className="native-ads-section py-6"
        dir="rtl"
        data-testid="native-ads-section-loading"
      >
        <div className="mb-4">
          <Skeleton className="h-8 w-32" />
        </div>
        {/* Desktop skeleton */}
        <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: limit }).map((_, i) => (
            <Card key={i} className="overflow-hidden">
              <Skeleton className="aspect-video w-full" />
              <div className="p-3 space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-8 w-24" />
                <Skeleton className="h-3 w-20" />
              </div>
            </Card>
          ))}
        </div>
        {/* Mobile skeleton */}
        <div className="md:hidden grid grid-cols-2 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-lg overflow-hidden border border-border/50">
              <Skeleton className="aspect-[16/10] w-full" />
              <div className="p-2.5 space-y-1.5">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-3 w-3/4" />
                <Skeleton className="h-2 w-1/2" />
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (!ads.length) {
    return null;
  }

  return (
    <section
      className="native-ads-section py-6"
      dir="rtl"
      data-testid="native-ads-section"
    >
      <div className="mb-3 flex items-center gap-2">
        <span
          className="inline-block text-xs text-muted-foreground/70"
          data-testid="native-ads-header"
        >
          محتوى مدفوع
        </span>
        <div className="flex-1 h-px bg-border/50" />
        <Link href="/advertise">
          <span
            className="inline-flex items-center gap-1 text-[10px] text-primary/70 hover:text-primary transition-colors cursor-pointer"
            data-testid="link-advertise-with-us"
          >
            <Sparkles className="h-3 w-3" />
            أعلن معنا
          </span>
        </Link>
      </div>

      {/* Desktop: Full card grid layout */}
      <div className="hidden md:grid md:grid-cols-2 lg:grid-cols-4 gap-4">
        {ads.map((ad) => (
          <Tracked key={ad.id} ad={ad} category={categorySlug}>
          <Card
            className="overflow-hidden hover-elevate cursor-pointer group h-full"
            data-testid={`native-ad-card-${ad.id}`}
          >
            <div className="aspect-video relative overflow-hidden bg-muted">
              <img
                src={ad.imageUrl}
                alt={ad.title}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                loading="lazy"
                data-testid={`native-ad-image-${ad.id}`}
              />
            </div>

            <div className="p-3 space-y-2">
              <h3
                className="font-semibold text-sm line-clamp-2 leading-relaxed"
                data-testid={`native-ad-title-${ad.id}`}
              >
                {ad.title}
              </h3>

              {ad.description && (
                <p
                  className="text-xs text-muted-foreground line-clamp-2"
                  data-testid={`native-ad-description-${ad.id}`}
                >
                  {ad.description}
                </p>
              )}

              <Button
                size="sm"
                variant="secondary"
                className="w-full justify-center gap-2"
                onClick={(e) => {
                  e.stopPropagation();
                  handleAdClick(ad);
                }}
                data-testid={`native-ad-cta-${ad.id}`}
              >
                <span>{ad.callToAction || "المزيد"}</span>
                <ArrowLeft className="h-4 w-4" />
              </Button>

              <div
                className="flex items-center gap-1 text-xs text-muted-foreground pt-1"
                data-testid={`native-ad-advertiser-${ad.id}`}
              >
                {ad.advertiserLogo && (
                  <img
                    src={ad.advertiserLogo}
                    alt={ad.advertiserName}
                    className="h-4 w-4 rounded-full object-cover"
                  />
                )}
                <span className="flex items-center gap-1">
                  <ArrowLeft className="h-3 w-3" />
                  {ad.advertiserName}
                </span>
              </div>
            </div>
          </Card>
          </Tracked>
        ))}
      </div>

      {/* Mobile: 2-column grid with content */}
      <div className="md:hidden grid grid-cols-2 gap-3">
        {ads.map((ad) => (
          <Tracked key={ad.id} ad={ad} category={categorySlug} testId={`native-ad-card-mobile-${ad.id}`} className="rounded-lg overflow-hidden bg-card border border-border/50 hover:border-border transition-colors cursor-pointer group">
            <div className="aspect-[16/10] overflow-hidden bg-muted">
              <img
                src={ad.imageUrl}
                alt={ad.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                loading="lazy"
              />
            </div>

            <div className="p-2.5 space-y-1.5">
              <h3 className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors line-clamp-2 leading-snug">
                {ad.title}
              </h3>
              
              {ad.description && (
                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                  {ad.description}
                </p>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] text-muted-foreground/70">
                  {ad.advertiserName}
                </span>
                <span className="text-[10px] text-primary/80 flex items-center gap-0.5">
                  {ad.callToAction || "المزيد"}
                  <ArrowLeft className="h-2.5 w-2.5" />
                </span>
              </div>
            </div>
          </Tracked>
        ))}
      </div>
    </section>
  );
}
