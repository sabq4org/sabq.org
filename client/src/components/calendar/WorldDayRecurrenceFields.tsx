/**
 * حقول التكرار في نموذج «إدارة الأيام العالمية»: سنوي ميلادي، أو سنوي هجري (أم القرى)، أو مرة واحدة.
 * المعاينة «الموعد القادم» من الدالة الموحّدة نفسها التي يستخدمها الخادم والتقويم.
 */
import { useMemo, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { Input } from "@/components/ui/input";
import {
  HIJRI_MONTHS_AR,
  GREGORIAN_MONTHS_AR,
  annualDateInYear,
  formatDaysUntilAr,
  formatGregorianAr,
  formatHijriUmmAlQura,
  isLeapYear,
  resolveAnnualOccurrence,
  riyadhYmd,
  toHijri,
  toYmd,
  ymdToIso,
} from "@shared/occasionDates";

type Mode = "gregorian" | "hijri" | "once";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyForm = UseFormReturn<any>;

const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";

export function WorldDayRecurrenceFields({ form }: { form: AnyForm }) {
  const values = form.watch();
  const isHijri = values.recurrenceCalendar === "hijri";
  const mode: Mode = isHijri ? "hijri" : values.isRecurring === false ? "once" : "gregorian";
  const [showOverride, setShowOverride] = useState(false);
  const overrides: Record<string, string> = values.hijriDateOverrides ?? {};
  const eventYmd = toYmd(values.eventDate || null);

  const setMode = (next: Mode) => {
    const opts = { shouldDirty: true, shouldValidate: false };
    if (next === "hijri") {
      form.setValue("recurrenceCalendar", "hijri", opts);
      form.setValue("isRecurring", true, opts);
      if (!values.hijriMonth) form.setValue("hijriMonth", 9, opts);
      if (!values.hijriDay) form.setValue("hijriDay", 1, opts);
    } else {
      form.setValue("recurrenceCalendar", "gregorian", opts);
      form.setValue("isRecurring", next === "gregorian", opts);
    }
    form.clearErrors("eventDate");
  };

  const setGregorian = (month: number, day: number) => {
    let year = eventYmd?.year ?? riyadhYmd().year;
    // 29 فبراير يُحفظ في سنة كبيسة حتى يبقى التكرار 29 فبراير (ويقع 28 في السنوات الأخرى عند الحساب).
    if (month === 2 && day === 29) while (!isLeapYear(year)) year++;
    const safe = annualDateInYear(year, month, day);
    form.setValue("eventDate", ymdToIso(safe), { shouldDirty: true, shouldValidate: true });
    form.setValue("month", safe.month, { shouldDirty: true });
    form.setValue("day", safe.day, { shouldDirty: true });
  };

  const occurrence = useMemo(
    () =>
      resolveAnnualOccurrence({
        month: values.month,
        day: values.day,
        eventDate: values.eventDate || null,
        isRecurring: values.isRecurring,
        recurrenceCalendar: values.recurrenceCalendar,
        hijriMonth: values.hijriMonth,
        hijriDay: values.hijriDay,
        hijriDateOverrides: overrides,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [values.month, values.day, values.eventDate, values.isRecurring, values.recurrenceCalendar, values.hijriMonth, values.hijriDay, JSON.stringify(overrides)],
  );

  // السنة الهجرية للموعد القادم (لتعديل تاريخها بالرؤية).
  const nextHijriYear = occurrence.next ? toHijri(occurrence.next).year : null;
  const nextIsOverridden = nextHijriYear !== null && !!overrides[String(nextHijriYear)];

  const setOverride = (year: number, iso: string | null) => {
    const next = { ...overrides };
    if (iso) next[String(year)] = iso;
    else delete next[String(year)];
    form.setValue("hijriDateOverrides", next, { shouldDirty: true });
  };

  const modeButton = (key: Mode, label: string) => (
    <button
      key={key}
      type="button"
      aria-pressed={mode === key}
      onClick={() => setMode(key)}
      className={`no-min-touch-size flex-1 min-w-[110px] rounded-full px-3 py-2 text-xs sm:text-sm font-semibold transition-colors ${
        mode === key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
      }`}
      data-testid={`recurrence-${key}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <span className="text-sm font-medium">التكرار</span>
        <div className="flex flex-wrap gap-1 rounded-full bg-muted/60 p-1" role="group" aria-label="نوع التكرار">
          {modeButton("gregorian", "سنوي ميلادي")}
          {modeButton("hijri", "سنوي هجري (أم القرى)")}
          {modeButton("once", "مرة واحدة")}
        </div>
      </div>

      {mode === "hijri" && (
        <div className="grid grid-cols-3 gap-3">
          <label className="col-span-2 space-y-1.5 text-sm font-medium">
            <span>الشهر الهجري *</span>
            <select
              className={selectClass}
              value={values.hijriMonth ?? 9}
              onChange={(e) => form.setValue("hijriMonth", Number(e.target.value), { shouldDirty: true })}
              data-testid="select-hijri-month"
            >
              {HIJRI_MONTHS_AR.map((name, i) => (
                <option key={name} value={i + 1}>{name}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span>اليوم *</span>
            <select
              className={selectClass}
              value={values.hijriDay ?? 1}
              onChange={(e) => form.setValue("hijriDay", Number(e.target.value), { shouldDirty: true })}
              data-testid="select-hijri-day"
            >
              {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {mode === "gregorian" && (
        <div className="grid grid-cols-3 gap-3">
          <label className="col-span-2 space-y-1.5 text-sm font-medium">
            <span>الشهر *</span>
            <select
              className={selectClass}
              value={eventYmd?.month ?? ""}
              onChange={(e) => setGregorian(Number(e.target.value), eventYmd?.day ?? 1)}
              data-testid="select-greg-month"
            >
              {!eventYmd && <option value="">اختر الشهر</option>}
              {GREGORIAN_MONTHS_AR.map((name, i) => (
                <option key={name} value={i + 1}>{name}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1.5 text-sm font-medium">
            <span>اليوم *</span>
            <select
              className={selectClass}
              value={eventYmd?.day ?? ""}
              onChange={(e) => setGregorian(eventYmd?.month ?? 1, Number(e.target.value))}
              data-testid="select-greg-day"
            >
              {!eventYmd && <option value="">—</option>}
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {mode === "once" && (
        <label className="block space-y-1.5 text-sm font-medium">
          <span>التاريخ *</span>
          <Input
            type="date"
            value={values.eventDate || ""}
            onChange={(e) => {
              const ymd = toYmd(e.target.value);
              form.setValue("eventDate", e.target.value, { shouldDirty: true, shouldValidate: true });
              if (ymd) {
                form.setValue("month", ymd.month, { shouldDirty: true });
                form.setValue("day", ymd.day, { shouldDirty: true });
              }
            }}
            data-testid="input-event-date"
          />
        </label>
      )}
      {form.formState.errors.eventDate && mode !== "hijri" && (
        <p className="text-sm font-medium text-destructive">{String(form.formState.errors.eventDate.message ?? "التاريخ مطلوب")}</p>
      )}

      <div
        className="rounded-2xl border border-white bg-gradient-to-l from-sky-50 to-indigo-50 p-4"
        aria-live="polite"
        data-testid="recurrence-preview"
      >
        <div className="text-xs font-medium text-sky-800">الموعد القادم</div>
        {occurrence.next ? (
          <>
            <div className="mt-0.5 text-lg font-bold text-foreground">{formatGregorianAr(occurrence.next, { weekday: true })}</div>
            <div className="text-xs text-muted-foreground">
              {formatDaysUntilAr(occurrence.daysUntil ?? 0)} · {formatHijriUmmAlQura(occurrence.next)}
              {nextIsOverridden ? " · تاريخ معلن" : ""}
            </div>
          </>
        ) : (
          <div className="mt-0.5 text-sm text-muted-foreground">
            {occurrence.isPast ? "مضى تاريخ هذه المناسبة" : "اختر التاريخ لعرض الموعد القادم"}
          </div>
        )}
      </div>

      {mode === "hijri" && nextHijriYear !== null && (
        <div className="space-y-2 text-xs text-muted-foreground">
          <p>
            يُحسب بتقويم أم القرى. إذا أُعلن يوم آخر بالرؤية،{" "}
            <button
              type="button"
              className="no-min-touch-size font-medium text-sky-800 underline"
              onClick={() => setShowOverride(true)}
              data-testid="button-hijri-override"
            >
              عدّل تاريخ سنة {nextHijriYear} هـ فقط
            </button>
            .
          </p>
          {(showOverride || nextIsOverridden) && (
            <div className="flex flex-wrap items-center gap-2">
              <span>التاريخ المعلن لسنة {nextHijriYear} هـ:</span>
              <Input
                type="date"
                className="h-9 w-44"
                value={overrides[String(nextHijriYear)] ?? (occurrence.next ? ymdToIso(occurrence.next) : "")}
                onChange={(e) => setOverride(nextHijriYear, e.target.value || null)}
                data-testid="input-hijri-override"
              />
              {nextIsOverridden && (
                <button
                  type="button"
                  className="no-min-touch-size rounded-full bg-amber-50 px-2.5 py-1 font-medium text-amber-800"
                  onClick={() => setOverride(nextHijriYear, null)}
                >
                  معدّل يدويًا · إلغاء التعديل
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
