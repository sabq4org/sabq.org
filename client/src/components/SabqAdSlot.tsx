/**
 * «إعلانات سبق»: مكان إعلان على الموقع (بنر أو محتوى مدفوع)، يقيس الظهور الحقيقي.
 * لا يرسم شيئًا إن لم يوجد إعلان، فلا مساحة فارغة للقارئ.
 */
import { useQuery } from "@tanstack/react-query";
import { apiUrl } from "@/lib/queryClient";
import { sendSabqAdEvent, useSabqAdViewability } from "@/lib/sabqAdsTracking";
import type { SabqAdPlacement } from "@shared/sabqAds";

export interface ServedAd {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string;
  destinationUrl: string;
  callToAction: string | null;
  advertiserName: string;
  advertiserLogo: string | null;
  adKind: string;
  placement: string;
}

export function useServedAds(placement: SabqAdPlacement, category?: string | null, limit = 1) {
  return useQuery<ServedAd[]>({
    queryKey: ["/api/sabq-ads/serve", placement, category ?? "", limit],
    queryFn: async () => {
      const q = new URLSearchParams({ placement, limit: String(limit) });
      if (category) q.set("category", category);
      const r = await fetch(apiUrl(`/api/sabq-ads/serve?${q}`), { credentials: "omit" });
      if (!r.ok) return [];
      const body = await r.json();
      return Array.isArray(body?.ads) ? body.ads : [];
    },
    staleTime: 60_000,
    retry: false,
  });
}

export function openSabqAd(ad: ServedAd, category?: string | null) {
  // الفتح أولًا (متزامنًا) حتى لا يحجبه متصفح الجوال، ثم القياس.
  window.open(ad.destinationUrl, "_blank", "noopener,noreferrer");
  sendSabqAdEvent(ad.id, "click", category);
}

function BannerAd({ ad, category, className }: { ad: ServedAd; category?: string | null; className?: string }) {
  const ref = useSabqAdViewability(ad.id, category);
  return (
    <div ref={ref} className={className} data-testid={`sabq-ad-${ad.placement}`}>
      <div className="mb-1 text-[10px] text-muted-foreground/70">إعلان</div>
      <a
        href={ad.destinationUrl}
        target="_blank"
        rel="noopener noreferrer sponsored"
        onClick={(e) => {
          e.preventDefault();
          openSabqAd(ad, category);
        }}
        className="block overflow-hidden rounded-xl border border-border/50 bg-card"
      >
        <img src={ad.imageUrl} alt={ad.title} loading="lazy" className="block h-auto w-full object-cover" />
      </a>
    </div>
  );
}

function NativeCard({ ad, category, className }: { ad: ServedAd; category?: string | null; className?: string }) {
  const ref = useSabqAdViewability(ad.id, category);
  return (
    <div ref={ref} className={className} data-testid={`sabq-ad-${ad.placement}`}>
      <a
        href={ad.destinationUrl}
        target="_blank"
        rel="noopener noreferrer sponsored"
        onClick={(e) => {
          e.preventDefault();
          openSabqAd(ad, category);
        }}
        className="group grid grid-cols-[96px_minmax(0,1fr)] items-center gap-3 rounded-xl border border-border/50 bg-card p-3 sm:grid-cols-[140px_minmax(0,1fr)]"
      >
        <div className="aspect-[4/3] overflow-hidden rounded-lg bg-muted">
          <img src={ad.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
        </div>
        <div className="min-w-0 space-y-1">
          <span className="text-[11px] text-muted-foreground">محتوى مدفوع · {ad.advertiserName}</span>
          <h3 className="line-clamp-2 text-sm font-semibold leading-relaxed group-hover:text-primary sm:text-base">{ad.title}</h3>
          {ad.description ? <p className="line-clamp-1 text-xs text-muted-foreground">{ad.description}</p> : null}
        </div>
      </a>
    </div>
  );
}

export function SabqAdSlot({ placement, category, className }: { placement: SabqAdPlacement; category?: string | null; className?: string }) {
  const { data } = useServedAds(placement, category, 1);
  const ad = Array.isArray(data) ? data[0] : undefined;
  if (!ad) return null;
  return ad.adKind === "banner" ? <BannerAd ad={ad} category={category} className={className} /> : <NativeCard ad={ad} category={category} className={className} />;
}
