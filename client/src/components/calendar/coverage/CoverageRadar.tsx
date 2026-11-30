/**
 * «رادار التغطية» أعلى «تقويم سبق»: الأيام السبعة القادمة، ولكل مناسبة حلقة جاهزية
 * تمتلئ بإنجاز مهام خطتها. الحلقة المنقّطة الكهرمانية = بلا خطة.
 */
import { useQuery } from "@tanstack/react-query";
import { addDays, riyadhYmd, ymdToIso } from "@shared/occasionDates";
import type { PlanReadiness } from "@shared/coveragePlan";
import type { OccasionRef, RadarItem } from "./coverageApi";

const weekdayFmt = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { weekday: "long", timeZone: "UTC" });

export function ReadinessRing({ readiness, size = 24 }: { readiness: PlanReadiness; size?: number }) {
  const label =
    readiness.state === "none"
      ? "بلا خطة"
      : readiness.state === "skipped"
        ? "لا تغطية هذا العام"
        : `${readiness.done} من ${readiness.total} منجزة`;
  if (readiness.state === "none") {
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        className="inline-block shrink-0 rounded-full border-2 border-dashed border-amber-500 bg-white"
        style={{ width: size, height: size }}
      />
    );
  }
  if (readiness.state === "skipped") {
    return (
      <span
        role="img"
        aria-label={label}
        title={label}
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] text-slate-500"
        style={{ width: size, height: size }}
      >
        —
      </span>
    );
  }
  const color = readiness.state === "ready" ? "#13734E" : "#1E9BE6";
  const inner = Math.round(size * 0.66);
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size, background: `conic-gradient(${color} ${readiness.percent}%, #E3EAF1 0)` }}
    >
      <span className="rounded-full bg-white" style={{ width: inner, height: inner }} />
    </span>
  );
}

export function CoverageRadar({
  selected,
  onSelect,
  onShowLoad,
  onSubscribe,
  canAssign,
}: {
  selected: OccasionRef | null;
  onSelect: (item: RadarItem) => void;
  onShowLoad: () => void;
  onSubscribe: () => void;
  canAssign: boolean;
}) {
  const today = riyadhYmd();
  const from = ymdToIso(today);
  const to = ymdToIso(addDays(today, 6));
  const { data, isLoading, isError } = useQuery<{ items: RadarItem[] }>({
    queryKey: ["/api/coverage/radar", { from, to }],
  });
  const items = Array.isArray(data?.items) ? data!.items : [];
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const noPlan = items.filter((i) => i.readiness.state === "none" && i.category !== "INTERNAL").length;
  const ready = items.filter((i) => i.readiness.state === "ready").length;

  return (
    <section className="rounded-[22px] bg-white p-4 shadow-[0_1px_2px_rgba(27,43,58,.04),0_6px_18px_rgba(27,43,58,.06)] sm:p-5" aria-label="رادار التغطية" data-testid="coverage-radar">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-base font-bold">رادار التغطية</span>
          <span className="ms-2 text-xs text-muted-foreground">الأيام السبعة القادمة</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {noPlan > 0 && <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{noPlan} بلا خطة</span>}
          {ready > 0 && <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">{ready} جاهزة</span>}
          {canAssign && (
            <button type="button" onClick={onShowLoad} className="no-min-touch-size h-8 rounded-full border border-border bg-white px-3 text-xs font-semibold" data-testid="button-coverage-load">
              ضغط الأسبوع
            </button>
          )}
          <button type="button" onClick={onSubscribe} className="no-min-touch-size h-8 rounded-full bg-sky-50 px-3 text-xs font-semibold text-sky-800" data-testid="button-calendar-feed">
            اشترك في تقويمك
          </button>
        </div>
      </div>

      {isError ? (
        <p className="py-6 text-center text-sm text-muted-foreground">تعذّر تحميل الرادار.</p>
      ) : (
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <div className="grid min-w-[760px] grid-cols-7 gap-2">
            {days.map((d, idx) => {
              const iso = ymdToIso(d);
              const dayItems = items.filter((i) => i.date === iso);
              return (
                <div
                  key={iso}
                  className={`flex min-h-[120px] flex-col gap-1.5 rounded-2xl border p-2 ${idx === 0 ? "border-primary ring-1 ring-primary" : "border-border/60"}`}
                >
                  <div className="flex items-baseline justify-between">
                    <b className="text-sm tabular-nums">{d.day}</b>
                    <span className="text-[11px] text-muted-foreground">{idx === 0 ? "اليوم" : weekdayFmt.format(new Date(Date.UTC(d.year, d.month - 1, d.day)))}</span>
                  </div>
                  {isLoading && idx < 3 && <span className="h-8 animate-pulse rounded-lg bg-muted" />}
                  {dayItems.map((item) => {
                    const isSel = selected && selected.kind === item.kind && selected.id === item.id && selected.date === item.date;
                    return (
                      <button
                        key={`${item.kind}-${item.id}`}
                        type="button"
                        onClick={() => onSelect(item)}
                        aria-pressed={!!isSel}
                        className={`no-min-touch-size flex w-full items-center gap-1.5 rounded-[10px] border px-1.5 py-1 text-right transition-colors ${
                          isSel
                            ? "border-primary bg-white shadow-[0_4px_12px_rgba(30,155,230,.18)]"
                            : item.kind === "world_day"
                              ? "border-dashed border-sky-300 bg-white hover:border-sky-500"
                              : "border-transparent bg-slate-50 hover:border-border"
                        }`}
                        data-testid={`radar-item-${item.kind}-${item.id}`}
                      >
                        <ReadinessRing readiness={item.readiness} size={22} />
                        <span className="line-clamp-2 text-[11.5px] leading-snug">{item.title}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-4 text-[11px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><ReadinessRing readiness={{ state: "progress", total: 5, done: 2, percent: 40, unassigned: 0, overdue: 0 }} size={12} />نسبة المنجز</span>
        <span className="inline-flex items-center gap-1.5"><ReadinessRing readiness={{ state: "ready", total: 1, done: 1, percent: 100, unassigned: 0, overdue: 0 }} size={12} />جاهزة</span>
        <span className="inline-flex items-center gap-1.5"><ReadinessRing readiness={{ state: "none", total: 0, done: 0, percent: 0, unassigned: 0, overdue: 0 }} size={12} />بلا خطة</span>
      </div>
    </section>
  );
}

