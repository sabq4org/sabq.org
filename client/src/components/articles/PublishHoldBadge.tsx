import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { PublishHoldSummary } from "@shared/publishBannedWords";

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
