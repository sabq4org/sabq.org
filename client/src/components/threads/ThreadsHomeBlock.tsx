/** قسم «سلاسل سبق» في الرئيسية. لا يظهر ما لم تُنشر سلسلة مفعّلة للرئيسية. */
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatClock, mediaChipText, partsText, type ThreadSeriesList } from "@shared/threadSeries";
import { doneParts, useThreadStore } from "@/lib/threadProgress";
import { Cover, Filmstrip, MediaChip, RAWI_IMAGE, SeriesCard, ThreadMeter } from "./ThreadBits";

export default function ThreadsHomeBlock() {
  const { data } = useQuery<ThreadSeriesList | null>({ queryKey: ["/api/threads"], staleTime: 5 * 60_000 });
  const store = useThreadStore();
  const lead = data?.lead;
  if (!lead?.onHome) return null;
  const others = (Array.isArray(data?.items) ? data.items : []).filter((s) => s.onHome && s.slug !== lead.slug).slice(0, 2);
  const done = doneParts(store, lead.slug, lead.parts);
  const chip = lead.durationSec ? `${mediaChipText(lead)} · ${formatClock(lead.durationSec)}` : mediaChipText(lead);

  return (
    <section className="th-home" dir="rtl" aria-label="سلاسل سبق" data-testid="block-threads-home">
      <div className="wrap">
        <div className="top">
          <img src={RAWI_IMAGE} alt="راوي، بوت السلاسل" loading="lazy" />
          <h2>سلاسل سبق</h2>
          <Link href="/threads">كل السلاسل</Link>
        </div>
        <div className={`cols${others.length ? "" : " solo"}`}>
          <div className="lead">
            <Link href={`/threads/${lead.slug}`} className="big">
              <Cover src={lead.coverUrl} />
              <strong>{lead.title}</strong>
              <MediaChip>{chip}</MediaChip>
            </Link>
            <Filmstrip slug={lead.slug} film={lead.film} />
            <div className="phone-only">
              <ThreadMeter total={lead.parts} done={done} />
              <small>{partsText(lead.parts)}{done >= lead.parts ? " · قرأتها كاملة" : done ? ` · وصلت إلى الجزء ${done}` : ""}</small>
            </div>
          </div>
          {others.length > 0 && <div className="side">{others.map((s) => <SeriesCard key={s.slug} series={s} variant="mini" />)}</div>}
        </div>
      </div>
    </section>
  );
}
