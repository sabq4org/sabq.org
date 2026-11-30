/** «ضغط الأسبوع»: من عليه كم مهمة تغطية في كل يوم، والأيام المزدحمة، والمهام بلا مسؤول. */
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { riyadhYmd, toYmd, ymdToIso } from "@shared/occasionDates";
import { BUSY_TASKS_PER_DAY } from "@shared/coveragePlan";
import { ROLE_LABELS_AR, initialOf, type LoadResponse } from "./coverageApi";

const weekdayFmt = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { weekday: "long", timeZone: "UTC" });

function cellClass(n: number, assigned: boolean): string {
  if (n === 0) return "border-border/60 bg-slate-50/70 text-muted-foreground";
  if (!assigned) return "border-dashed border-amber-500 bg-white text-amber-800";
  if (n >= BUSY_TASKS_PER_DAY) return "border-amber-200 bg-amber-50 text-amber-800";
  return "border-sky-100 bg-sky-50 text-foreground";
}

export function CoverageLoadView({ onClose }: { onClose: () => void }) {
  const from = ymdToIso(riyadhYmd());
  const { data, isLoading, isError } = useQuery<LoadResponse>({ queryKey: ["/api/coverage/load", { from }] });
  const days = Array.isArray(data?.days) ? data!.days : [];
  const rows = Array.isArray(data?.rows) ? data!.rows : [];
  const occasions = Array.isArray(data?.occasions) ? data!.occasions : [];
  const busiest = data?.totals?.length ? Math.max(...data.totals) : 0;
  const busiestIdx = data?.totals ? data.totals.indexOf(busiest) : -1;

  return (
    <section className="rounded-[22px] bg-white p-4 shadow-[0_1px_2px_rgba(27,43,58,.04),0_6px_18px_rgba(27,43,58,.06)] sm:p-5" aria-label="ضغط الأسبوع" data-testid="coverage-load">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-3xl font-bold leading-none text-primary tabular-nums">{data?.totalTasks ?? 0}</span>
          <span className="text-sm text-muted-foreground">مهمة تغطية مفتوحة هذا الأسبوع</span>
          {busiest >= 4 && busiestIdx >= 0 && days[busiestIdx] && (
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              {weekdayFmt.format(new Date(`${days[busiestIdx]}T12:00:00Z`))} مزدحم: {busiest} مهام
            </span>
          )}
          {(data?.unassigned ?? 0) > 0 && (
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">{data!.unassigned} بلا مسؤول</span>
          )}
        </div>
        <button type="button" onClick={onClose} className="no-min-touch-size rounded-full p-2 text-muted-foreground hover:bg-muted" aria-label="إغلاق">
          <X className="h-4 w-4" />
        </button>
      </div>

      {isError && <p className="mt-4 text-sm text-destructive">تعذّر تحميل ضغط الأسبوع.</p>}
      {isLoading && <div className="mt-4 h-40 animate-pulse rounded-2xl bg-muted" />}

      {data && (
        <div className="-mx-1 mt-4 overflow-x-auto px-1">
          <div className="grid min-w-[820px] grid-cols-[160px_repeat(7,minmax(0,1fr))] gap-1.5">
            <span />
            {days.map((d, i) => {
              const ymd = toYmd(d);
              return (
                <div key={d} className="py-1 text-center text-xs leading-tight text-muted-foreground">
                  <b className={`block text-sm ${i === 0 ? "text-primary" : "text-foreground"}`}>{ymd?.day}</b>
                  {i === 0 ? "اليوم" : weekdayFmt.format(new Date(`${d}T12:00:00Z`))}
                </div>
              );
            })}

            <div className="flex items-center text-sm font-semibold text-sky-800">◍ المناسبات</div>
            {days.map((d) => {
              const list = occasions.filter((o) => o.date === d);
              return (
                <div
                  key={`o-${d}`}
                  className={`flex min-h-[46px] flex-col items-center justify-center rounded-xl border px-1 text-center text-[11px] leading-tight ${list.length ? "border-dashed border-sky-300 bg-white text-sky-800" : "border-border/60 bg-slate-50/70 text-muted-foreground"}`}
                  title={list.map((o) => o.title).join("، ")}
                >
                  {list.length ? (
                    <>
                      <b className="text-sm">{list.length}</b>
                      <span className="line-clamp-1">{list[0].title}</span>
                    </>
                  ) : (
                    "—"
                  )}
                </div>
              );
            })}

            {rows.length === 0 && (
              <div className="col-span-8 py-6 text-center text-sm text-muted-foreground">لا مهام تغطية مفتوحة في الأيام السبعة القادمة.</div>
            )}
            {rows.map((r) => (
              <RowCells key={r.assigneeId ?? "none"} row={r} />
            ))}
          </div>
        </div>
      )}
      <p className="mt-3 text-[11px] text-muted-foreground">
        الأرقام = مهام لم تُنجز موعد تسليمها ذلك اليوم. «مزدحم» عند {BUSY_TASKS_PER_DAY} مهام أو أكثر للشخص نفسه في يوم واحد.
      </p>
    </section>
  );
}

function RowCells({ row }: { row: LoadResponse["rows"][number] }) {
  const assigned = !!row.assigneeId;
  return (
    <>
      <div className="flex min-w-0 items-center gap-2 text-sm font-semibold">
        <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${assigned ? "bg-sky-50 text-sky-800" : "border border-dashed border-slate-300 text-slate-400"}`}>
          {assigned ? initialOf(row.name) : "+"}
        </span>
        <div className="min-w-0">
          <span className={`block truncate ${assigned ? "" : "text-amber-800"}`}>{assigned ? row.name : "بلا مسؤول"}</span>
          <small className="block text-[11px] font-normal text-muted-foreground">
            {assigned && row.role && ROLE_LABELS_AR[row.role] ? `${ROLE_LABELS_AR[row.role]} · ` : ""}
            {row.total} {row.total === 1 ? "مهمة" : "مهام"}
          </small>
        </div>
      </div>
      {row.perDay.map((n, i) => (
        <div key={i} className={`flex min-h-[46px] flex-col items-center justify-center rounded-xl border text-xs ${cellClass(n, assigned)}`}>
          {n === 0 ? "—" : <b className="text-sm">{n}</b>}
          {assigned && n >= BUSY_TASKS_PER_DAY && <span className="text-[10px]">مزدحم</span>}
        </div>
      ))}
    </>
  );
}
