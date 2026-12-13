import { useMemo, useState } from "react";
import { Link } from "wouter";
import type { BriefArticle } from "@shared/dailyBrief";
import { briefHour, briefTime, countLabel } from "./briefText";

const pad = (n: number) => String(n).padStart(2, "0");

/** «شريط اليوم»: عدد الأخبار في كل ساعة، وما بعد زيارتك بلون أغمق. */
export function BriefHourStrip({ articles, lastVisit }: { articles: BriefArticle[]; lastVisit: number | null }) {
  const buckets = useMemo(() => {
    const out = Array.from({ length: 24 }, () => ({ items: [] as BriefArticle[], fresh: 0 }));
    for (const a of articles) {
      const slot = out[briefHour(a.publishedAt)];
      slot.items.push(a);
      if (lastVisit !== null && Date.parse(a.publishedAt) > lastVisit) slot.fresh += 1;
    }
    return out;
  }, [articles, lastVisit]);
  const max = Math.max(1, ...buckets.map((b) => b.items.length));
  // ساعة أحدث خبر (قد يمتد يوم الرياض على تاريخين بتوقيت الجهاز).
  const latest = useMemo(() => {
    const newest = articles.reduce<BriefArticle | null>((best, a) => (!best || Date.parse(a.publishedAt) > Date.parse(best.publishedAt) ? a : best), null);
    return newest ? briefHour(newest.publishedAt) : 0;
  }, [articles]);
  const [picked, setPicked] = useState<number | null>(null);
  const hour = picked ?? latest;
  const selected = buckets[hour].items;

  return (
    <section className="rounded-[22px] bg-white px-[18px] py-5 shadow-[0_1px_2px_rgba(27,43,58,0.06)] sm:px-7 sm:py-6" data-testid="brief-hour-strip">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <div className="text-[13px] text-[#55667A]">شريط اليوم</div>
          <div className="text-lg font-bold sm:text-xl">
            {countLabel(selected.length)} بين <span dir="ltr">{pad(hour)}:00</span> و<span dir="ltr">{pad((hour + 1) % 24)}:00</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3.5 text-xs text-[#55667A]">
          {lastVisit !== null ? (
            <>
              <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[#1E9BE6]" />جديد عليك</span>
              <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[#BFE0F6]" />قبل زيارتك</span>
            </>
          ) : null}
          <span className="hidden sm:inline">اضغط أي ساعة لعرض أخبارها</span>
        </div>
      </div>
      <div className="relative mt-[18px] grid h-[90px] grid-cols-[repeat(24,minmax(0,1fr))] items-end gap-[3px] sm:h-[120px] sm:gap-1.5" dir="ltr">
        {buckets.map((b, h) => {
          const count = b.items.length;
          const bg = count === 0 ? "#EEF2F6" : lastVisit === null || b.fresh > 0 ? "#1E9BE6" : "#BFE0F6";
          return (
            <button
              key={h}
              type="button"
              onClick={() => setPicked(h)}
              aria-label={`الساعة ${h}: ${countLabel(count)}`}
              aria-pressed={h === hour}
              className="no-min-touch-size min-h-0 min-w-0 rounded-[6px_6px_3px_3px] border-0 p-0 hover:brightness-90"
              style={{
                height: `${Math.max(6, Math.round((count / max) * 100))}%`,
                background: bg,
                outline: h === hour ? "3px solid rgba(27,43,58,0.13)" : undefined,
                outlineOffset: 2,
              }}
            />
          );
        })}
      </div>
      <div className="mt-2 grid grid-cols-8 text-[11px] text-[#617183]" dir="ltr">
        {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => <span key={h}>{pad(h)}</span>)}
      </div>
      <div className="mt-1 text-xs text-[#617183]">
        {lastVisit !== null ? <>زيارتك <span dir="ltr">{briefTime(lastVisit)}</span> · </> : null}
        الآن <span dir="ltr">{briefTime(Date.now())}</span>
      </div>
      {selected.length > 0 ? (
        <ul className="m-0 mt-3 flex list-none flex-col gap-1.5 border-t border-[#EEF2F6] p-0 pt-3">
          {selected.slice(0, 6).map((a) => (
            <li key={a.id} className="flex items-baseline gap-3 text-sm">
              <span className="min-w-[40px] text-xs text-[#617183]" dir="ltr">{briefTime(a.publishedAt)}</span>
              <Link href={a.url} className="flex-1 text-[#1B2B3A] hover:text-[#0B6FA8]">{a.title}</Link>
            </li>
          ))}
          {selected.length > 6 ? <li className="text-xs text-[#55667A]">المزيد في هذه الساعة: <span className="tabular-nums">{selected.length - 6}</span></li> : null}
        </ul>
      ) : null}
    </section>
  );
}
