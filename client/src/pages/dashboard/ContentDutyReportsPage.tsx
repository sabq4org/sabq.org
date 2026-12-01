// «التقارير الشهرية» لمدراء المحتوى: المسؤول يصدر تقارير الشهر ويراجعها، والزميل يرى تقاريره المعتمدة.
import { useState } from "react";
import { Link } from "wouter";
import { ArrowRight, FileText, RefreshCw } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useGenerateMonthlyReports, useMonthlyReports, type MonthlyReportListItem } from "@/hooks/useContentDutyMonthlyReports";
import { monthLabel } from "@shared/contentDutyMonthlyReport";
import { dutyErrorMessage } from "@/lib/contentDuty";

function StatusChip({ status }: { status: MonthlyReportListItem["status"] }) {
  return status === "approved" ? (
    <span className="rounded-full bg-[#E8F6EF] px-3 py-1 text-xs font-semibold text-[#13734E]">معتمد</span>
  ) : (
    <span className="rounded-full bg-[#FFF6E5] px-3 py-1 text-xs font-semibold text-[#946000]">مسودة</span>
  );
}

function Row({ r, showMonth }: { r: MonthlyReportListItem; showMonth: boolean }) {
  return (
    <Link
      href={`/dashboard/content-duty/reports/${r.id}`}
      className="flex items-center gap-3 border-t border-[#EEF2F6] px-4 py-3 first:border-t-0 hover:bg-[#F7FAFD] sm:px-5"
    >
      {r.avatarUrl ? (
        <img src={r.avatarUrl} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
      ) : (
        <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#E6F4FD] text-base font-bold text-[#1E9BE6]">{r.initial}</span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] font-semibold text-[#1B2B3A]">{showMonth ? monthLabel(r.month) : r.name}</span>
        <span className="truncate text-xs text-[#55667A]">
          {showMonth ? r.jobTitle ?? "" : r.jobTitle ?? "مدير محتوى"} · {r.worked} وردية · نشر {r.published}
          {r.sharePct !== null ? ` · حصته ${r.sharePct}%` : ""}
          {r.onTimePct !== null ? ` · في الموعد ${r.onTimePct}%` : ""}
        </span>
      </span>
      <StatusChip status={r.status} />
    </Link>
  );
}

export default function ContentDutyReportsPage() {
  const [month, setMonth] = useState<string | null>(null);
  const list = useMonthlyReports(month);
  const generate = useGenerateMonthlyReports();
  const data = list.data;
  const lead = data?.access === "lead";
  const current = data?.month ?? null;

  return (
    <DashboardLayout>
      <main dir="rtl" className="mx-auto flex w-full max-w-[960px] flex-col gap-5 pb-24 text-[#1B2B3A] sm:pb-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link href="/dashboard/content-duty" className="mb-1 inline-flex items-center gap-1 text-sm text-[#0B6FA8]">
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
              المناوبة الآن
            </Link>
            <h1 className="m-0 text-2xl font-bold">التقارير الشهرية</h1>
            <p className="mt-1 text-sm text-[#55667A]">
              {lead ? "يصدر المسؤول تقارير الشهر مسودات، ويراجعها، ثم يعتمدها فيراها الزميل." : "تقاريرك الشهرية بعد اعتمادها، ولك أن تكتب تعليقك عليها."}
            </p>
          </div>
          {lead && data && data.months.length ? (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm text-[#55667A]">
                الشهر
                <select
                  value={current ?? ""}
                  onChange={(e) => setMonth(e.target.value || null)}
                  className="h-10 rounded-full border border-[#DCE5EE] bg-white px-4 text-sm text-[#1B2B3A]"
                >
                  {data.months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
                </select>
              </label>
              <button
                type="button"
                disabled={!current || generate.isPending}
                onClick={() => current && generate.mutate(current)}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-[#1E9BE6] px-5 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(30,155,230,.3)] disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${generate.isPending ? "animate-spin" : ""}`} aria-hidden="true" />
                {data.reports.length ? "إعادة حساب المسودات" : "إصدار تقارير الشهر"}
              </button>
            </div>
          ) : null}
        </div>

        {generate.isSuccess ? (
          <p role="status" className="m-0 rounded-[14px] bg-[#E8F6EF] px-4 py-3 text-sm text-[#13734E]">
            حُسبت {generate.data.generated} مسودة{generate.data.skippedApproved ? `، وبقي ${generate.data.skippedApproved} تقرير معتمد كما هو` : ""}.
          </p>
        ) : null}
        {generate.isError ? (
          <p role="alert" className="m-0 rounded-[14px] bg-[#FDECEC] px-4 py-3 text-sm text-[#BF3038]">{dutyErrorMessage(generate.error)}</p>
        ) : null}

        {list.isLoading ? (
          <div className="h-[240px] animate-pulse rounded-[22px] bg-[#EEF4FA]" aria-busy="true" aria-label="جار تحميل التقارير" />
        ) : list.isError || !data ? (
          <section role="alert" className="rounded-[22px] bg-white p-6 shadow-[0_1px_4px_rgba(27,43,58,.06)]">
            <h2 className="m-0 text-base font-bold text-[#BF3038]">تعذر تحميل التقارير</h2>
            <p className="mt-1 text-sm text-[#55667A]">{dutyErrorMessage(list.error)}</p>
          </section>
        ) : data.reports.length === 0 ? (
          <section className="flex flex-col items-center gap-2 rounded-[22px] bg-white p-10 text-center shadow-[0_1px_4px_rgba(27,43,58,.06)]">
            <FileText className="h-8 w-8 text-[#1E9BE6]" aria-hidden="true" />
            <p className="m-0 text-[15px] font-semibold">{lead ? "لا تقارير لهذا الشهر بعد" : "لا تقارير معتمدة لك بعد"}</p>
            <p className="m-0 text-sm text-[#55667A]">
              {lead ? "اضغط «إصدار تقارير الشهر» لحساب مسودة لكل من له وردية فيه. يُفضَّل تسجيل الإجازات في الجدول أولًا." : "يظهر هنا تقريرك بعد أن يعتمده المسؤول."}
            </p>
          </section>
        ) : (
          <section className="overflow-hidden rounded-[22px] bg-white shadow-[0_1px_4px_rgba(27,43,58,.06)]">
            {data.reports.map((r) => <Row key={r.id} r={r} showMonth={!lead} />)}
          </section>
        )}
      </main>
    </DashboardLayout>
  );
}
