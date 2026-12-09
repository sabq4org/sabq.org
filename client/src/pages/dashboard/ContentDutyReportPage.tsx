// تقرير شهري واحد: الصفحات الثلاث كما تُطبع، ولوحة جانبية للمسؤول (الفقرة الآلية، الملاحظة، الاعتماد)
// أو للزميل (تعليقه بعد الاعتماد). زر PDF يفتح طباعة المتصفح على الصفحات فقط.
import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { ArrowRight, CheckCircle2, FileDown, RotateCcw, Sparkles } from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { MonthlyReportSheets } from "@/components/dashboard/content-duty/MonthlyReportSheets";
import { useMonthlyReport, useMonthlyReportActions } from "@/hooks/useContentDutyMonthlyReports";
import { monthLabel } from "@shared/contentDutyMonthlyReport";
import { dutyErrorMessage } from "@/lib/contentDuty";

function printReport() {
  const go = () => window.print();
  if (document.fonts?.ready) document.fonts.ready.then(go).catch(go);
  else go();
}

const field = "w-full rounded-[14px] border border-[#DCE5EE] bg-white px-3 py-2 text-sm leading-6 text-[#1B2B3A] focus:border-[#1E9BE6] focus:outline-none disabled:bg-[#F4F7FB]";
const softBtn = "inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#E6F4FD] px-4 text-sm font-semibold text-[#0B6FA8] hover:bg-[#D6ECFB] disabled:opacity-60";
const mainBtn = "inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[#1E9BE6] px-5 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(30,155,230,.3)] disabled:opacity-60";

export default function ContentDutyReportPage() {
  const { id } = useParams<{ id: string }>();
  const q = useMonthlyReport(id);
  const actions = useMonthlyReportActions(id);
  const report = q.data?.report;
  const lead = q.data?.access === "lead";
  const [summary, setSummary] = useState("");
  const [note, setNote] = useState("");
  const [comment, setComment] = useState("");

  useEffect(() => {
    if (!report) return;
    setSummary(report.aiSummary ?? "");
    setNote(report.managerNote ?? "");
    setComment(report.colleagueComment ?? "");
  }, [report?.id, report?.aiSummary, report?.managerNote, report?.colleagueComment]);

  const draft = report?.status === "draft";
  const busy = actions.save.isPending || actions.ai.isPending || actions.status.isPending || actions.comment.isPending;
  const error = actions.save.error ?? actions.ai.error ?? actions.status.error ?? actions.comment.error;
  const dirty = Boolean(report) && ((summary.trim() || null) !== (report?.aiSummary ?? null) || (note.trim() || null) !== (report?.managerNote ?? null));

  return (
    <DashboardLayout>
      <main dir="rtl" className="mx-auto flex w-full max-w-[1320px] flex-col gap-5 pb-24 text-[#1B2B3A] sm:pb-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link href="/dashboard/content-duty/reports" className="mb-1 inline-flex items-center gap-1 text-sm text-[#0B6FA8]">
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
              التقارير الشهرية
            </Link>
            <h1 className="m-0 text-2xl font-bold">
              {report ? `${report.metrics.person.name} · ${monthLabel(report.month)}` : "التقرير الشهري"}
            </h1>
          </div>
          {report ? (
            <button type="button" onClick={printReport} className={mainBtn}>
              <FileDown className="h-4 w-4" aria-hidden="true" />
              حفظ PDF
            </button>
          ) : null}
        </div>

        {q.isLoading ? (
          <div className="h-[600px] animate-pulse rounded-[22px] bg-[#EEF4FA]" aria-busy="true" aria-label="جار تحميل التقرير" />
        ) : q.isError || !report ? (
          <section role="alert" className="rounded-[22px] bg-white p-6 shadow-[0_1px_4px_rgba(27,43,58,.06)]">
            <h2 className="m-0 text-base font-bold text-[#BF3038]">تعذر فتح التقرير</h2>
            <p className="mt-1 text-sm text-[#55667A]">{dutyErrorMessage(q.error)}</p>
          </section>
        ) : (
          <div className="flex flex-col-reverse gap-5 lg:flex-row lg:items-start">
            <div className="min-w-0 flex-1 overflow-x-auto rounded-[22px] bg-[#EEF2F6] p-4 sm:p-6">
              <MonthlyReportSheets
                metrics={report.metrics}
                aiSummary={report.aiSummary}
                managerNote={report.managerNote}
                colleagueComment={report.colleagueComment}
              />
            </div>

            <aside className="flex w-full shrink-0 flex-col gap-4 lg:sticky lg:top-4 lg:w-[340px]">
              <section className="flex flex-col gap-3 rounded-[22px] bg-white p-5 shadow-[0_1px_4px_rgba(27,43,58,.06)]">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="m-0 text-base font-bold">الحالة</h2>
                  {draft ? (
                    <span className="rounded-full bg-[#FFF6E5] px-3 py-1 text-xs font-semibold text-[#946000]">مسودة لا يراها الزميل</span>
                  ) : (
                    <span className="rounded-full bg-[#E8F6EF] px-3 py-1 text-xs font-semibold text-[#13734E]">معتمد</span>
                  )}
                </div>
                <p className="m-0 text-xs leading-5 text-[#55667A]">
                  حُسب في {new Date(report.generatedAt).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} بتوقيت الرياض
                  {report.approvedAt ? ` · اعتمده ${report.approvedByName ?? "المسؤول"} في ${new Date(report.approvedAt).toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh" })}` : ""}
                </p>
                {lead ? (
                  draft ? (
                    <button type="button" disabled={busy || dirty} onClick={() => actions.status.mutate("approved")} className={mainBtn}>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      اعتماد وإتاحته للزميل
                    </button>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => actions.status.mutate("draft")} className={softBtn}>
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      إعادة فتحه للتعديل
                    </button>
                  )
                ) : null}
                {lead && draft && dirty ? <p className="m-0 text-xs text-[#946000]">احفظ التعديلات قبل الاعتماد.</p> : null}
              </section>

              {lead ? (
                <section className="flex flex-col gap-3 rounded-[22px] bg-white p-5 shadow-[0_1px_4px_rgba(27,43,58,.06)]">
                  <label htmlFor="mr-summary" className="text-sm font-bold">الشهر في سطرين</label>
                  <textarea
                    id="mr-summary"
                    rows={5}
                    disabled={!draft || busy}
                    value={summary}
                    placeholder={report.metrics.notes.summary}
                    onChange={(e) => setSummary(e.target.value)}
                    className={field}
                  />
                  <p className="m-0 text-xs leading-5 text-[#55667A]">
                    فارغ = القراءة المبنية على القواعد (مجانية). الفقرة الآلية تُكتب من الأرقام فقط بلا اسم الزميل، بتكلفة نحو 3 سنتات.
                    {report.aiModel ? ` آخر فقرة: ${report.aiModel}.` : ""}
                  </p>
                  <button type="button" disabled={!draft || busy} onClick={() => actions.ai.mutate()} className={softBtn}>
                    <Sparkles className={`h-4 w-4 ${actions.ai.isPending ? "animate-pulse" : ""}`} aria-hidden="true" />
                    {actions.ai.isPending ? "جار الكتابة…" : report.aiSummary ? "إعادة كتابة الفقرة آليًا" : "كتابة الفقرة آليًا"}
                  </button>
                  <label htmlFor="mr-note" className="mt-2 text-sm font-bold">ملاحظة المسؤول</label>
                  <textarea id="mr-note" rows={4} disabled={!draft || busy} value={note} onChange={(e) => setNote(e.target.value)} className={field} />
                  <button
                    type="button"
                    disabled={!draft || busy || !dirty}
                    onClick={() => actions.save.mutate({ aiSummary: summary.trim() || null, managerNote: note.trim() || null })}
                    className={mainBtn}
                  >
                    حفظ
                  </button>
                </section>
              ) : (
                <section className="flex flex-col gap-3 rounded-[22px] bg-white p-5 shadow-[0_1px_4px_rgba(27,43,58,.06)]">
                  <label htmlFor="mr-comment" className="text-sm font-bold">تعليقك على التقرير</label>
                  <textarea id="mr-comment" rows={5} disabled={busy} value={comment} onChange={(e) => setComment(e.target.value)} className={field} placeholder="يظهر في الصفحة الثالثة ويراه المسؤول" />
                  <button
                    type="button"
                    disabled={busy || (comment.trim() || null) === (report.colleagueComment ?? null)}
                    onClick={() => actions.comment.mutate(comment.trim() || null)}
                    className={mainBtn}
                  >
                    حفظ التعليق
                  </button>
                </section>
              )}

              {error ? <p role="alert" className="m-0 rounded-[14px] bg-[#FDECEC] px-4 py-3 text-sm text-[#BF3038]">{dutyErrorMessage(error)}</p> : null}
            </aside>
          </div>
        )}
      </main>
    </DashboardLayout>
  );
}
