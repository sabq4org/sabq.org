/** بطاقة صغيرة في آخر الخبر الذي ربطه المحرر بسلسلة. */
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { mediaChipText, partsText, type ThreadLinkedMap } from "@shared/threadSeries";
import { Cover, PlayGlyph, RAWI_IMAGE } from "./ThreadBits";

export default function ThreadArticleCard({ articleId }: { articleId: string }) {
  const { data } = useQuery<ThreadLinkedMap | null>({ queryKey: ["/api/threads-linked"], staleTime: 10 * 60_000 });
  const series = data?.[articleId];
  if (!series) return null;
  return (
    <Link href={`/threads/${series.slug}`} className="th-inline" data-testid="card-article-thread">
      <span className="pic"><Cover src={series.coverUrl} /><i><PlayGlyph size={18} /></i></span>
      <span className="body">
        <small>شاهدها في سلاسل سبق</small>
        <strong>{series.title}</strong>
        <small>{[...new Set([partsText(series.parts), mediaChipText(series)])].join(" · ")}</small>
      </span>
      <img className="bot" src={RAWI_IMAGE} alt="" loading="lazy" />
    </Link>
  );
}
