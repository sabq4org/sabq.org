// «التقرير الشهري»: ثلاث صفحات A4 تُعرض على الشاشة وتُطبع PDF كما هي (النموذج المعتمد 2026-12-01).
// الألوان صريحة (الطباعة لا تعرف الوضع الليلي)، ولا عناصر header/footer/button داخل الورقة
// لأن index.css يخفيها عند الطباعة.
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AR_WEEKDAYS,
  dateLabel,
  monthLabel,
  type MonthlyComparable,
  type MonthlyDayStatus,
  type MonthlyReportMetrics,
} from "@shared/contentDutyMonthlyReport";

export const MONTHLY_PRINT_CSS = `
.mr-sheet { width: 210mm; height: 297mm; box-sizing: border-box; padding: 12mm 14mm 10mm; background: #fff; color: #1B2B3A;
  font-family: "IBM Plex Sans Arabic", "Segoe UI", Tahoma, sans-serif; display: flex; flex-direction: column; gap: 18px; overflow: hidden;
  -webkit-print-color-adjust: exact; print-color-adjust: exact; direction: rtl; }
.mr-sheet * { box-sizing: border-box; }
.mr-num { font-variant-numeric: tabular-nums; direction: ltr; unicode-bidi: isolate; }
@media screen { .mr-sheet { box-shadow: 0 1px 4px rgba(27,43,58,.08); border-radius: 6px; } }
#monthly-report-print { display: none; }
@media print {
  @page { size: A4; margin: 0; }
  html, body { height: auto !important; overflow: visible !important; background: #fff !important; }
  body > *:not(#monthly-report-print) { display: none !important; }
  #monthly-report-print { display: block !important; }
  .mr-sheet { break-after: page; page-break-after: always; border-radius: 0; box-shadow: none; }
  .mr-sheet:last-child { break-after: auto; page-break-after: auto; }
}
`;

const n = (v: number | null | undefined, suffix = "") => (v === null || v === undefined ? "—" : `${Number(v).toLocaleString("en-US")}${suffix}`);

const DAY_STYLE: Record<MonthlyDayStatus, { bg: string; fg: string; border: string; label: (d: { startedAt: string | null; lateMin: number | null }) => string }> = {
  on_time: { bg: "#E8F6EF", fg: "#13734E", border: "#E8F6EF", label: (d) => d.startedAt ?? "" },
  late: { bg: "#FFF6E5", fg: "#946000", border: "#FFF6E5", label: (d) => (d.startedAt ? `بدأ ${d.startedAt}` : "متأخر") },
  no_activity: { bg: "#FDECEC", fg: "#BF3038", border: "#FDECEC", label: () => "بلا نشاط" },
  cover: { bg: "#E6F4FD", fg: "#0B6FA8", border: "#E6F4FD", label: (d) => (d.startedAt ? `تغطية ${d.startedAt}` : "تغطية") },
  leave: { bg: "#F1F3F6", fg: "#55667A", border: "#F1F3F6", label: () => "إجازة" },
  covered_by_other: { bg: "#F1F3F6", fg: "#55667A", border: "#F1F3F6", label: () => "غطّاه زميل" },
  untracked: { bg: "#FFFFFF", fg: "#55667A", border: "#E3E9F0", label: () => "قبل التسجيل" },
  future: { bg: "#FFFFFF", fg: "#55667A", border: "#E3E9F0", label: () => "قادمة" },
  off: { bg: "#FFFFFF", fg: "#55667A", border: "#EEF2F6", label: () => "" },
};

function Sheet({ children, page, footer }: { children: ReactNode; page: number; footer: string }) {
  return (
    <section className="mr-sheet" aria-label={`صفحة ${page} من 3`}>
      {children}
      <div style={{ marginTop: "auto", display: "flex", justifyContent: "space-between", gap: 12, fontSize: 11.5, color: "#55667A", borderTop: "1px solid #EEF2F6", paddingTop: 10 }}>
        <span>{footer}</span>
        <span className="mr-num">{page} / 3</span>
      </div>
    </section>
  );
}

function SheetTitle({ m, title }: { m: MonthlyReportMetrics; title: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ fontSize: 13, color: "#55667A" }}>{m.person.name} · {monthLabel(m.month)}</span>
      <span style={{ fontSize: 26, fontWeight: 700 }}>{title}</span>
    </div>
  );
}

function Group({ rows }: { rows: Array<{ label: string; hint: string; value: string }> }) {
  return (
    <div style={{ border: "1px solid #E3E9F0", borderRadius: 18, overflow: "hidden" }}>
      {rows.map((r, i) => (
        <div key={r.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "10px 18px", borderTop: i ? "1px solid #EEF2F6" : "none" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{r.label}</span>
            <span style={{ fontSize: 12, color: "#55667A" }}>{r.hint}</span>
          </div>
          <span style={{ fontSize: 15, fontWeight: 700, whiteSpace: "nowrap" }}>{r.value}</span>
        </div>
      ))}
    </div>
  );
}

function trend(cur: number | null, prev: number | null | undefined, opts: { lowerIsBetter?: boolean; unit?: string } = {}): { text: string; color: string } {
  if (cur === null || prev === null || prev === undefined) return { text: "—", color: "#55667A" };
  const diff = Math.round((cur - prev) * 10) / 10;
  if (Math.abs(diff) < 0.05) return { text: "ثابت", color: "#55667A" };
  const better = opts.lowerIsBetter ? diff < 0 : diff > 0;
  const sign = diff > 0 ? "+" : "−";
  return { text: `${sign} ${Math.abs(diff).toLocaleString("en-US")}${opts.unit ?? ""}`, color: better ? "#13734E" : "#BF3038" };
}

function Page1({ m, summary }: { m: MonthlyReportMetrics; summary: string; }) {
  const prev = m.previous;
  const team = m.team;
  const r = m.rates;
  type Row = { label: string; hint: string; value: string; team: string; t: { text: string; color: string } };
  const row = (label: string, hint: string, key: keyof MonthlyComparable, unit: string, lowerIsBetter = false): Row => ({
    label, hint, value: n(r[key], unit), team: n(team[key], unit), t: trend(r[key], prev?.[key], { lowerIsBetter, unit: unit.trim() === "%" ? "%" : "" }),
  });
  const rows: Row[] = [
    { label: "المنشور", hint: "مواد مختلفة نشرها بنفسه (بلا المجدول)", value: n(m.output.published), team: "—", t: trend(m.output.published, prev?.published) },
    row("المنشور في الوردية", "المتوسط لكل وردية عمل فيها", "publishedPerShift", ""),
    row("مواد عدّلها في الوردية", "مواد مختلفة، لا عدد مرات الحفظ", "editedPerShift", ""),
    row("قرارات على مواد الزملاء", "في الوردية: نشر أو مراجعة لمادة أرسلها غيره", "decisionsPerShift", ""),
    row("زمن الاستجابة", "وسيط الدقائق من الإرسال إلى أول إجراء منه", "responseMedianMin", " د", true),
    row("البدء في الموعد", "أول نشاط خلال 10 دقائق من بداية الوردية", "onTimePct", "%"),
    row("الحضور داخل الوردية", "نسبة وقت الوردية الذي ظهر فيه نشاط", "presentPct", "%"),
    row("وقت العمل الفعلي", "دقائق فيها حفظ أو نشر أو مراجعة", "actionPct", "%"),
    row("متجاوز عند التسليم", "مواد تجاوزت حد الانتظار عند نهاية وردياته", "leftAtHandoff", "", true),
  ];
  return (
    <Sheet page={1} footer={`أُنشئ من سجلات النظام · ${team.scope === "period" ? `الفريق = وسيط ${team.size} من زملاء الفترة نفسها` : `الفريق = وسيط ${team.size} من الفريق كله`}`}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 26, fontWeight: 700, color: "#1E9BE6" }}>سبق</span>
          <span style={{ width: 1, height: 18, background: "#D5DDE6" }} />
          <span style={{ fontSize: 13, color: "#55667A" }}>غرفة المناوبة · التقرير الشهري</span>
        </div>
        <span style={{ fontSize: 12, fontWeight: 600, color: "#946000", background: "#FFF6E5", padding: "5px 12px", borderRadius: 999 }}>سري · للمسؤول والزميل فقط</span>
      </div>

      <div style={{ background: "linear-gradient(135deg, #E2F2FD, #EEF1FE)", border: "1px solid #fff", borderRadius: 22, padding: "24px 26px", display: "flex", gap: 22, alignItems: "center" }}>
        {m.person.avatarUrl ? (
          <img src={m.person.avatarUrl} alt="" style={{ width: 96, height: 96, borderRadius: "50%", objectFit: "cover", border: "4px solid #fff", flexShrink: 0 }} />
        ) : (
          <div aria-hidden="true" style={{ width: 96, height: 96, borderRadius: "50%", background: "#E6F4FD", border: "4px solid #fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 32, fontWeight: 700, color: "#1E9BE6", flexShrink: 0 }}>{m.person.initial}</div>
        )}
        <div style={{ flexGrow: 1, display: "flex", flexDirection: "column", gap: 5, minWidth: 0 }}>
          <span style={{ fontSize: 13, color: "#55667A" }}>تقرير {monthLabel(m.month)}</span>
          <span style={{ fontSize: 30, fontWeight: 700, lineHeight: 1.2 }}>{m.person.name}</span>
          <span style={{ fontSize: 15 }}>{m.person.jobTitle ?? "مدير محتوى"}{m.shiftLabel ? <> · الوردية <span className="mr-num">{m.shiftLabel}</span></> : null}</span>
          <span style={{ fontSize: 13, color: "#55667A" }}>
            من {dateLabel(m.from)} إلى {dateLabel(m.to)} · <span className="mr-num">{m.shifts.worked}</span> وردية · <span className="mr-num">{m.shifts.hours}</span> ساعة مجدولة
          </span>
        </div>
        <div style={{ background: "rgba(255,255,255,.75)", borderRadius: 18, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 4, minWidth: 150, textAlign: "center" }}>
          <span style={{ fontSize: 12, color: "#55667A" }}>حصته من منشور الموقع أثناء ورديته</span>
          <span className="mr-num" style={{ fontSize: 40, fontWeight: 700, color: "#1E9BE6", lineHeight: 1.1 }}>{n(r.sharePct, "%")}</span>
          <span style={{ fontSize: 12, color: "#55667A" }}>وسيط الفريق {n(team.sharePct, "%")}</span>
        </div>
      </div>

      {m.trackingFrom ? (
        <div style={{ fontSize: 12.5, color: "#946000", background: "#FFF6E5", borderRadius: 12, padding: "8px 14px" }}>
          تقرير جزئي: تسجيل الحضور بدأ في {dateLabel(m.trackingFrom)}، فالورديات قبله بلا أرقام حضور.
        </div>
      ) : null}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>الشهر في سطرين</span>
          <span style={{ fontSize: 11, fontWeight: 600, color: "#0B6FA8", background: "#E6F4FD", padding: "3px 10px", borderRadius: 999 }}>قراءة آلية · يراجعها المسؤول</span>
        </div>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.75 }}>{summary}</p>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>أهم الأرقام</span>
          <span style={{ fontSize: 12, color: "#55667A" }}>بجانب كل رقم: وسيط الفريق، والتغير عن الشهر السابق</span>
        </div>
        <div style={{ border: "1px solid #E3E9F0", borderRadius: 18, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 110px 100px 90px", padding: "9px 18px", background: "#F4F7FB", fontSize: 12, color: "#55667A", fontWeight: 600 }}>
            <span>المؤشر</span><span>هو</span><span>الفريق</span><span>عن الشهر السابق</span>
          </div>
          {rows.map((x) => (
            <div key={x.label} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 110px 100px 90px", padding: "9px 18px", borderTop: "1px solid #EEF2F6", alignItems: "center", fontSize: 14 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                <span style={{ fontWeight: 600 }}>{x.label}</span>
                <span style={{ fontSize: 12, color: "#55667A" }}>{x.hint}</span>
              </div>
              <span className="mr-num" style={{ fontSize: 17, fontWeight: 700, textAlign: "right" }}>{x.value}</span>
              <span className="mr-num" style={{ color: "#55667A", textAlign: "right" }}>{x.team}</span>
              <span style={{ fontSize: 13, fontWeight: 600, color: x.t.color }}>{x.t.text}</span>
            </div>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

function Legend({ color, border, label }: { color: string; border?: string; label: string }) {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <span style={{ width: 12, height: 12, borderRadius: 4, background: color, border: border ? `1px solid ${border}` : "none" }} />
      {label}
    </span>
  );
}

function Page2({ m }: { m: MonthlyReportMetrics }) {
  const lead = new Date(`${m.month}-01T00:00:00Z`).getUTCDay();
  const cells: Array<MonthlyReportMetrics["days"][number] | null> = [...Array.from({ length: lead }, () => null), ...m.days];
  const a = m.attendance;
  const maxBar = 110;
  return (
    <Sheet page={2} footer="الحضور يُقاس من نشاط الحساب في اللوحة و«مكتب سبق»، لا من بصمة دوام">
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <SheetTitle m={m} title="الدوام والالتزام" />
        {m.shiftLabel ? <span style={{ fontSize: 13, color: "#55667A" }}>الوردية <span className="mr-num">{m.shiftLabel}</span> بتوقيت الرياض</span> : null}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))", gap: 6, fontSize: 12, color: "#55667A", fontWeight: 600, textAlign: "center" }}>
          {AR_WEEKDAYS.map((d) => <span key={d}>{d}</span>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))", gap: 6 }}>
          {cells.map((d, i) => {
            if (!d) return <div key={`b${i}`} />;
            const s = DAY_STYLE[d.status];
            return (
              <div key={d.date} style={{ height: 58, borderRadius: 12, background: s.bg, border: `1px solid ${s.border}`, padding: "6px 9px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                <span className="mr-num" style={{ fontSize: 13, fontWeight: 700, textAlign: "right" }}>{Number(d.date.slice(8))}</span>
                <span style={{ fontSize: 11, fontWeight: 600, color: s.fg }}>{s.label(d)}</span>
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 12, color: "#55667A" }}>
          <Legend color="#E8F6EF" label="في الموعد (وقت أول نشاط)" />
          <Legend color="#FFF6E5" label="تأخر أكثر من 10 دقائق" />
          <Legend color="#E6F4FD" label="غطّى زميلًا" />
          <Legend color="#F1F3F6" label="إجازة أو غطّاه زميل (لا تُحسب غيابًا)" />
          <Legend color="#FDECEC" label="وردية بلا نشاط" />
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span style={{ fontSize: 15, fontWeight: 700 }}>الحضور في كل وردية</span>
        {m.perShift.length ? (
          <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: maxBar + 4, borderBottom: "1px solid #D5DDE6" }}>
            {m.perShift.map((s, i) => {
              const p = s.presentPct ?? 0;
              const act = Math.min(p, s.actionPct ?? 0);
              return (
                <div key={`${s.date}${i}`} title={`${s.date}: حضور ${p}% · عمل ${act}%`} style={{ flex: "1 1 0", display: "flex", flexDirection: "column", justifyContent: "flex-end", height: "100%" }}>
                  <div style={{ height: ((p - act) / 100) * maxBar, background: "#CFE9FB", borderRadius: "4px 4px 0 0" }} />
                  <div style={{ height: (act / 100) * maxBar, background: "#1E9BE6" }} />
                </div>
              );
            })}
          </div>
        ) : (
          <span style={{ fontSize: 13, color: "#55667A" }}>لا ورديات بسجل حضور في هذا الشهر.</span>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 12, color: "#55667A" }}>
          <Legend color="#1E9BE6" label="عمل فعلي (حفظ، نشر، مراجعة)" />
          <Legend color="#CFE9FB" label="متصل يتابع اللوحة" />
          <span>عمود لكل وردية بترتيب الأيام</span>
        </div>
      </div>

      <Group rows={[
        { label: "أيام التأخر", hint: "يُحسب فقط ما زاد على 10 دقائق من بداية الوردية", value: a.late ? `${a.late} · متوسط ${n(a.lateAvgMin)} د` : "لا يوجد" },
        { label: "أطول انقطاع في الوردية", hint: "الوسيط على مدار الشهر، لا أسوأ يوم", value: n(a.gapMedianMin, " دقيقة") },
        { label: "المغادرة قبل نهاية الوردية", hint: "آخر نشاط قبل النهاية بأكثر من 15 دقيقة", value: a.earlyLeaves ? `${a.earlyLeaves} · متوسط ${n(a.earlyLeaveAvgMin)} د` : "لا يوجد" },
        { label: "ورديات بلا أي نشاط", hint: "تحقق قبل الاعتماد: قد تكون إجازة لم تُسجّل في الجدول", value: n(a.noActivity) },
        { label: "إجازات وتغطية من زملاء", hint: "مسجلة في جدول المناوبة، لا تدخل في أي نسبة", value: `${m.shifts.leaves + m.shifts.coveredByOthers} يوم` },
        { label: "تغطية زملاء", hint: "ورديات عملها بدل زميل، تُضاف إلى رصيده", value: `${m.shifts.covers} وردية` },
        { label: "عمل خارج وردياته", hint: "دقائق فيها حفظ أو نشر خارج الجدول", value: `${(a.offShiftActionMin / 60).toFixed(1)} ساعة` },
      ]} />
    </Sheet>
  );
}

function Page3({ m, managerNote, colleagueComment }: { m: MonthlyReportMetrics; managerNote: string | null; colleagueComment: string | null }) {
  const maxH = Math.max(0.1, ...m.output.hourly.map((h) => h.value));
  const maxCat = Math.max(1, ...m.output.categories.map((c) => c.count));
  const totalCat = m.output.categories.reduce((a, c) => a + c.count, 0) || 1;
  const notes = m.notes;
  const box: CSSProperties = { border: "1px solid #E3E9F0", borderRadius: 18, padding: "12px 16px", display: "flex", flexDirection: "column", gap: 8, minHeight: 96 };
  const lines = (text: string | null) => text
    ? <span style={{ fontSize: 13, lineHeight: 1.7, whiteSpace: "pre-line" }}>{text}</span>
    : <><span style={{ borderBottom: "1px dashed #D5DDE6", height: 18 }} /><span style={{ borderBottom: "1px dashed #D5DDE6", height: 18 }} /></>;
  return (
    <Sheet page={3} footer="المجدول يُنسب لآخر من حفظ المادة قبل نشرها، ويظهر منفصلًا ولا يدخل في المقارنة ولا القراءة الآلية">
      <SheetTitle m={m} title="الإنتاج والتحليل" />

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 26 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>النشر حسب ساعة الوردية (متوسط)</span>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 104, borderBottom: "1px solid #D5DDE6", direction: "ltr" }}>
            {m.output.hourly.map((h) => (
              <div key={h.label} style={{ flex: "1 1 0", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: 3, height: "100%" }}>
                <span className="mr-num" style={{ fontSize: 11, fontWeight: 600 }}>{h.value}</span>
                <div style={{ width: "100%", height: Math.round((h.value / maxH) * 78), background: h.value >= maxH * 0.8 ? "#1E9BE6" : "#9FD3F5", borderRadius: "6px 6px 0 0" }} />
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, direction: "ltr" }}>
            {m.output.hourly.map((h) => <span key={h.label} className="mr-num" style={{ flex: "1 1 0", textAlign: "center", fontSize: 10.5, color: "#55667A" }}>{h.label}</span>)}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>توزيع المنشور على الأقسام</span>
          {m.output.categories.length ? m.output.categories.map((c) => (
            <div key={c.name} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
              <span style={{ width: 76, flexShrink: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
              <div style={{ flexGrow: 1, height: 10, background: "#EEF2F6", borderRadius: 999, overflow: "hidden" }}>
                <div style={{ width: `${Math.round((c.count / maxCat) * 100)}%`, height: "100%", background: "#1E9BE6", borderRadius: 999 }} />
              </div>
              <span className="mr-num" style={{ width: 36, textAlign: "left", color: "#55667A" }}>{Math.round((c.count / totalCat) * 100)}%</span>
            </div>
          )) : <span style={{ fontSize: 13, color: "#55667A" }}>لا منشور مباشر هذا الشهر.</span>}
        </div>
      </div>

      <Group rows={[
        { label: "منشور مجدول منسوب له", hint: "آخر من حفظ المادة قبل موعد نشرها", value: n(m.output.scheduled) },
        { label: "طلبات تعديل من المراسلين", hint: "حسمها بالقبول أو الرفض", value: m.desk.editRequests ? `${m.desk.editRequests} · خلال ساعة ${m.desk.editRequestsWithinHour}` : "0" },
        { label: "مراجعات الرأي", hint: "مقالات رأي راجعها", value: n(m.desk.opinionReviews) },
        { label: "المحرر الذكي", hint: "مرات التشغيل، ومتوسط ما بقي من ناتجه في النص المحفوظ", value: `${m.tools.smartEditRuns}${m.tools.smartEditRetainedPct !== null ? ` · بقي ${m.tools.smartEditRetainedPct}%` : ""}` },
        { label: "محادثة المناوب", hint: "وسيط زمن قراءة رسائل المسؤول، والتنبيهات التي أكّد استلامها", value: `${n(m.tools.chatReadMedianMin, " د")} · ${m.tools.acksDone} من ${m.tools.acksAsked}` },
        { label: "قراءات ما نشره", hint: "تراكمية حتى تاريخ التقرير، للاستئناس لا للتقييم", value: n(m.tools.views) },
        { label: "إلغاء نشر", hint: "لا يعني خطأ بالضرورة", value: n(m.tools.unpublished) },
      ]} />

      <div style={{ background: "linear-gradient(135deg, #E2F2FD, #EEF1FE)", border: "1px solid #fff", borderRadius: 22, padding: "16px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 700 }}>قراءة الشهر</span>
          <span style={{ fontSize: 11, fontWeight: 600, color: "#0B6FA8", background: "#fff", padding: "3px 10px", borderRadius: 999 }}>من الأرقام أعلاه بقواعد ثابتة · يعتمدها المسؤول</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 14, fontSize: 12.5, lineHeight: 1.65 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontWeight: 700, color: "#13734E" }}>ما يميّزه</span>
            {notes.strengths.length ? notes.strengths.map((s) => <span key={s}>{s}</span>) : <span style={{ color: "#55667A" }}>لا شيء بارز بالأرقام هذا الشهر.</span>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontWeight: 700, color: "#946000" }}>للانتباه</span>
            {notes.watch.length ? notes.watch.map((s) => <span key={s}>{s}</span>) : <span style={{ color: "#55667A" }}>لا ملاحظات.</span>}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontWeight: 700, color: "#0B6FA8" }}>اقتراح</span>
            <span>{notes.suggestion ?? "الاستمرار على الإيقاع نفسه."}</span>
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0,1fr))", gap: 14 }}>
        <div style={box}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>ملاحظة المسؤول</span>
          {lines(managerNote)}
        </div>
        <div style={box}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>تعليق الزميل</span>
          {lines(colleagueComment)}
        </div>
      </div>
    </Sheet>
  );
}

interface SheetsProps {
  metrics: MonthlyReportMetrics;
  aiSummary: string | null;
  managerNote: string | null;
  colleagueComment: string | null;
}

function Pages({ metrics, aiSummary, managerNote, colleagueComment }: SheetsProps) {
  return (
    <>
      <Page1 m={metrics} summary={aiSummary?.trim() || metrics.notes.summary} />
      <Page2 m={metrics} />
      <Page3 m={metrics} managerNote={managerNote} colleagueComment={colleagueComment} />
    </>
  );
}

/**
 * نسختان: واحدة للشاشة داخل الصفحة، وأخرى على body للطباعة فقط (مخفية على الشاشة)،
 * فتختفي واجهة اللوحة كلها عند الطباعة دون صفحات بيضاء.
 */
export function MonthlyReportSheets(props: SheetsProps) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const el = document.createElement("div");
    el.id = "monthly-report-print";
    el.dir = "rtl";
    document.body.appendChild(el);
    setHost(el);
    return () => {
      el.remove();
    };
  }, []);
  return (
    <div dir="rtl" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 24 }}>
      <style>{MONTHLY_PRINT_CSS}</style>
      <Pages {...props} />
      {host ? createPortal(<Pages {...props} />, host) : null}
    </div>
  );
}
