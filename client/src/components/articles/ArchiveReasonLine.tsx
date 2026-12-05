import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive } from "lucide-react";
import type { ArchiverSummary } from "@shared/articleArchiver";

/** من أرشف المواد المؤرشفة في الصفحة المعروضة (طلب واحد لكل الصفحة). */
export function useArchiverMap(articles: Array<{ id: string; status?: string | null }>) {
  const ids = useMemo(
    () => articles.filter((article) => article.status === "archived").map((article) => article.id).sort().join(","),
    [articles],
  );
  const { data } = useQuery<Record<string, ArchiverSummary> | null>({
    queryKey: [`/api/admin/articles/archivers?ids=${ids}`],
    enabled: ids.length > 0,
    staleTime: 30_000,
  });
  return data ?? {};
}

/** «سبب الأرشفة: … · أرشفها: فلان» على سطر المادة المؤرشفة. */
export function ArchiveReasonLine({
  reason,
  archiver,
  className,
  testId,
}: {
  reason?: string | null;
  archiver?: ArchiverSummary;
  className: string;
  testId?: string;
}) {
  const note = typeof reason === "string" ? reason.trim() : "";
  if (!note && !archiver) return null;
  return (
    <div className={className} data-testid={testId}>
      <Archive className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        {note ? (
          <>
            <span className="font-semibold">سبب الأرشفة:</span> {note}
          </>
        ) : null}
        {archiver ? (
          <span className="text-muted-foreground" data-testid={testId ? `${testId}-by` : undefined}>
            {note ? " · " : ""}
            {archiver.kind === "bot" ? "أرشفها البوت: " : "أرشفها: "}
            <span className="whitespace-nowrap font-semibold text-foreground">{archiver.name}</span>
          </span>
        ) : null}
      </span>
    </div>
  );
}
