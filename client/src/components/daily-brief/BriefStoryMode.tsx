import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import { X } from "lucide-react";
import type { BriefArticle } from "@shared/dailyBrief";
import { MULIM_IMAGE, briefTime, countLabel, dayCount } from "./briefText";

interface Props {
  items: BriefArticle[];
  storyIds: Set<string>;
  streak: number;
  remaining: number;
  onSeen: (id: string) => void;
  onClose: () => void;
}

/** «ابدأ الموجز»: أهم الأخبار بطاقةً بطاقة، ثم شاشة الإنهاء. */
export function BriefStoryMode({ items, storyIds, streak, remaining, onSeen, onClose }: Props) {
  const [index, setIndex] = useState(0);
  const done = index >= items.length;
  const current = items[Math.min(index, items.length - 1)];
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!done && current) onSeen(current.id);
  }, [done, current, onSeen]);

  const next = useCallback(() => setIndex((i) => (i >= items.length ? 0 : i + 1)), [items.length]);
  const prev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      // RTL: السهم الأيسر يتقدم.
      if (e.key === "ArrowLeft") next();
      if (e.key === "ArrowRight") prev();
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [next, prev, onClose]);

  const nextLabel = done ? "من البداية" : index === items.length - 1 ? "أنهيت الموجز" : "التالي";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="موجز مُلِمّ"
      className="fixed inset-0 z-[60] flex items-stretch justify-center bg-[#F4F7FB] sm:items-center sm:bg-[#E9F1F8]/95"
      data-testid="brief-story-mode"
    >
      <div className="flex h-full w-full max-w-[440px] flex-col gap-3 px-3.5 pb-[max(18px,env(safe-area-inset-bottom))] pt-[max(14px,env(safe-area-inset-top))] sm:h-[min(860px,94vh)] sm:rounded-[30px] sm:bg-[#F4F7FB] sm:px-4">
        <div className="flex gap-[5px]" aria-hidden="true">
          {items.map((item, k) => (
            <span
              key={item.id}
              className="h-1 flex-1 rounded-sm transition-colors"
              style={{ background: k < index ? "#1E9BE6" : k === index ? "#7CC4F0" : "#DCE6EF" }}
            />
          ))}
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <img src={MULIM_IMAGE} alt="" className="brief-bot h-[34px] w-[34px] object-contain" />
            <span className="text-[13px] font-semibold text-[#1B2B3A]">
              موجز مُلِمّ · {Math.min(index + 1, items.length)} من {items.length}
            </span>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="إغلاق الموجز"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1B2B3A] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1E9BE6]"
            data-testid="button-close-story"
          >
            <X className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        </div>

        {!done && current ? (
          <article
            key={current.id}
            className="brief-rise flex min-h-0 flex-1 flex-col overflow-hidden rounded-[26px] bg-white shadow-[0_10px_30px_rgba(27,43,58,0.08)]"
            aria-live="polite"
          >
            {current.imageUrl ? (
              <img src={current.imageUrl} alt="" className="block h-[min(270px,34vh)] w-full shrink-0 object-cover" />
            ) : null}
            <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-5 py-[18px]">
              <span className="self-start rounded-full bg-[#E6F4FD] px-2.5 py-1 text-xs text-[#0B6FA8]">
                {[current.section?.name, briefTime(current.publishedAt), storyIds.has(current.id) ? "قصة تتطور" : null].filter(Boolean).join(" · ")}
              </span>
              <h2 className="m-0 text-[21px] font-bold leading-[1.5] text-[#1B2B3A]">{current.title}</h2>
              {current.summary ? <p className="m-0 text-[15px] leading-[1.85] text-[#3A4B5E]">{current.summary}</p> : null}
              <div className="mt-auto flex gap-4 pt-2 text-sm font-semibold">
                <Link href={current.url} className="text-[#0B6FA8] hover:text-[#08557F]">اقرأ الخبر</Link>
                <Link href={`${current.url}#news-discussion`} className="text-[#0B6FA8] hover:text-[#08557F]">اسأل سَنَد</Link>
              </div>
            </div>
          </article>
        ) : (
          <div className="brief-rise flex flex-1 flex-col items-center justify-center gap-3 rounded-[26px] bg-gradient-to-br from-[#E2F2FD] to-[#EEF1FE] p-6 text-center">
            <img src={MULIM_IMAGE} alt="" className="brief-bot h-[130px] w-[130px] object-contain" />
            <div className="text-2xl font-bold text-[#1B2B3A]">أنت ملمّ بيومك</div>
            <div className="text-[15px] leading-[1.8] text-[#3A4B5E]">
              قرأت أهم {items.length} أخبار.{streak > 0 ? ` ${dayCount(streak)} متتالية.` : ""}
              {remaining > 0 ? <><br />بقي {countLabel(remaining)} إن أردت المزيد.</> : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full bg-[#1E9BE6] px-[26px] py-3 font-semibold text-white"
              data-testid="button-story-continue"
            >
              أكمل بقية الأخبار
            </button>
          </div>
        )}

        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={prev}
            disabled={index === 0}
            className="h-12 flex-1 rounded-full bg-white text-[15px] font-semibold text-[#1B2B3A] disabled:opacity-50"
          >
            السابق
          </button>
          <button
            type="button"
            onClick={next}
            className="h-12 flex-[2] rounded-full bg-[#1E9BE6] text-[15px] font-semibold text-white shadow-[0_6px_16px_rgba(30,155,230,0.3)]"
            data-testid="button-story-next"
          >
            {nextLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
