import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Hand } from "lucide-react";
import type { PublishHoldSummary } from "@shared/publishBannedWords";
import { cn } from "@/lib/utils";

/** حالة الحجز لمسودات الصفحة المعروضة (طلب واحد لكل الصفحة). */
export function usePublishHoldMap(articles: Array<{ id: string; status?: string | null }>) {
  const ids = useMemo(
    () => articles.filter((article) => article.status === "draft").map((article) => article.id).sort().join(","),
    [articles],
  );
  const { data } = useQuery<Record<string, PublishHoldSummary> | null>({
    queryKey: [`/api/admin/publish-holds/status?ids=${ids}`],
    enabled: ids.length > 0,
    staleTime: 30_000,
  });
  return data ?? {};
}

/** «بانتظار رئيس التحرير» أو «أعاده رئيس التحرير» على سطر المسودة. */
export function PublishHoldBadge({ hold, testId }: { hold?: PublishHoldSummary; testId?: string }) {
  if (!hold) return null;
  if (hold.kind === "referral" && hold.status === "pending") {
    return (
      <span
        className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[#F1EEFD] px-3 py-1 text-xs font-semibold text-[#6D5BD0]"
        title={hold.requestNote ?? undefined}
        data-testid={testId}
      >
        <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-current motion-reduce:animate-none" aria-hidden="true" />
        محال لرئيس التحرير
      </span>
    );
  }
  if (hold.status === "pending") {
    return (
      <span
        className="inline-flex items-center rounded-full bg-[#FDF1DC] px-3 py-1 text-xs font-semibold text-[#8A4F00]"
        title={`ورد فيه: ${hold.words.join("، ")}`}
        data-testid={testId}
      >
        موقوف عند رئيس التحرير
      </span>
    );
  }
  if (hold.status === "returned") {
    return (
      <span
        className="inline-flex max-w-full items-center gap-1 rounded-full bg-[#E6F4FD] px-3 py-1 text-xs font-semibold text-[#0B6FA8]"
        title={hold.returnNote ?? undefined}
        data-testid={testId}
      >
        أعاده رئيس التحرير
        {hold.returnNote ? <span className="truncate font-normal">· {hold.returnNote}</span> : null}
      </span>
    );
  }
  return null;
}

/** عدد الأخبار المحجوزة المفتوحة، لصاحب الاعتماد فقط (12-07). */
export function usePendingHoldCount(enabled: boolean): number {
  const { data } = useQuery<{ pending?: unknown[] } | null>({
    queryKey: ["/api/admin/publish-holds"],
    enabled,
    staleTime: 30_000,
  });
  return Array.isArray(data?.pending) ? data.pending.length : 0;
}

/** شريحة «موقوفة عندي»: تعرض المسودات المحجوزة لكلمة محظورة وحدها. */
export function HeldFilterChip({ total, active, onToggle }: { total: number; active: boolean; onToggle: () => void }) {
  if (total <= 0 && !active) return null;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onToggle}
      data-testid="filter-held"
      className={cn(
        "inline-flex min-h-9 items-center gap-2 rounded-full border px-4 text-sm font-bold transition",
        active
          ? "border-[#8A4F00] bg-[#8A4F00] text-white"
          : "border-[#F2D7A6] bg-[#FDF1DC] text-[#8A4F00] hover:bg-[#FBE7C4]",
      )}
    >
      <Hand className="h-4 w-4" aria-hidden="true" />
      موقوفة عندي · {total.toLocaleString("en-US")}
    </button>
  );
}
