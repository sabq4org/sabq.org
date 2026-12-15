/**
 * ملف كاتب الرأي داخل صفحة «كتّاب الرأي» (تصور 2026-12-15): بطاقة صغيرة مع مِداد،
 * ثم ثلاث لوحات: الالتزام، المقالات، الموعد والترخيص.
 */
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Chip, Num, PortalPage } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { OPINION_WRITERS_PER_DAY_CAP } from "@shared/opinionWriterConstants";
import {
  agoAr,
  ContactPanel,
  dateAr,
  dayTimeAr,
  formatCount,
  Ico,
  LicensePanel,
  licenseKey,
  PersonArticles,
  PersonMark,
  remindedRecently,
  useRemind,
  type MediaLicense,
} from "./teamUi";

export const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const WRITERS_KEY = "/api/admin/opinion-writers";
export const WRITERS_PULSE_KEY = "/api/admin/opinion-writers/pulse";
const DAY_MS = 24 * 60 * 60 * 1000;

export type Commitment = "ok" | "due_soon" | "late" | "awaiting_first" | "unassigned";

export type WriterSummary = {
  id: string;
  name: string;
  email: string | null;
  emailVerified?: boolean;
  phoneNumber?: string | null;
  phoneVerified?: boolean;
  profileImageUrl: string | null;
  jobTitle: string | null;
  gender: string | null;
  schedule: { weekday: number; publishTime: string; active: boolean; notes: string | null } | null;
  publishedCount: number;
  pendingCount: number;
  totalViews: number;
  lastArticle: { id: string; title: string; slug: string | null; publishedAt: string } | null;
  nextScheduled: { id: string; title: string; scheduledAt: string } | null;
  nextSlot: string | null;
  commitment: Commitment;
  mediaLicense: MediaLicense;
};

export type WeekState = "published" | "scheduled" | "review" | "waiting" | "late" | "none";

export type WriterPulse = {
  weeks12: number[];
  avgViews: number;
  monthPublished: number;
  thisWeek: WeekState;
  lastRemindedAt: string | null;
};

export const WEEK_META: Record<Exclude<WeekState, "none">, { label: string; color: string }> = {
  published: { label: "نُشر", color: "#22B07D" },
  scheduled: { label: "مجدول", color: "#4CBCFD" },
  review: { label: "بانتظار المراجعة", color: "#8B7BE0" },
  waiting: { label: "لم يُرسل بعد", color: "#F0A92E" },
  late: { label: "متأخر", color: "#E0656C" },
};

export const COMMIT_META: Record<Commitment, { label: string; labelF?: string; tone: string }> = {
  ok: { label: "ملتزم", labelF: "ملتزمة", tone: "t-g" },
  due_soon: { label: "موعده قريب ولم يرسل", labelF: "موعدها قريب ولم ترسل", tone: "t-a" },
  late: { label: "متأخر عن موعده", labelF: "متأخرة عن موعدها", tone: "t-r" },
  awaiting_first: { label: "بانتظار أول مقالة", tone: "t-n" },
  unassigned: { label: "بلا يوم محدد", tone: "t-n" },
};

export const commitLabel = (w: Pick<WriterSummary, "commitment" | "gender">) => {
  const m = COMMIT_META[w.commitment];
  return w.gender === "female" && m.labelF ? m.labelF : m.label;
};

export const slotText = (w: Pick<WriterSummary, "schedule">) =>
  w.schedule?.active ? `${WEEKDAYS[w.schedule.weekday]} ${w.schedule.publishTime}` : "بلا يوم";

/** تاريخ بداية كل أسبوع من الاثني عشر الأخيرة (الأقدم أولًا). */
export function weekStarts(weekStartIso: string | undefined): Date[] {
  const start = weekStartIso ? new Date(weekStartIso).getTime() : Date.now();
  return Array.from({ length: 12 }, (_, i) => new Date(start - (11 - i) * 7 * DAY_MS));
}

export function useScheduleSave() {
  const { toast } = useToast();
  return useMutation({
    mutationFn: async (v: { writerId: string; weekday: number; publishTime?: string; active: boolean; name?: string }) =>
      apiRequest(`/api/admin/opinion-writers/${v.writerId}/schedule`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekday: v.weekday, publishTime: v.publishTime, active: v.active }),
      }),
    onSuccess: (_d, v) => {
      queryClient.invalidateQueries({ queryKey: [WRITERS_KEY] });
      queryClient.invalidateQueries({ queryKey: [WRITERS_PULSE_KEY] });
      toast({
        title: v.active ? `حُفظ موعد ${v.name ?? "الكاتب"}: ${WEEKDAYS[v.weekday]}${v.publishTime ? ` ${v.publishTime}` : ""}` : "أُلغي يوم النشر",
      });
    },
    onError: (e: Error) => toast({ title: "تعذر حفظ الموعد", description: e.message, variant: "destructive" }),
  });
}

type Tab = "commit" | "arts" | "sched";

export function WriterFile({
  writer,
  pulse,
  weekStart,
  dayCounts,
  teamAvg,
  topAvg,
  onBack,
  initialTab = "commit",
}: {
  writer: WriterSummary;
  pulse: WriterPulse | undefined;
  weekStart: string | undefined;
  dayCounts: number[];
  teamAvg: number;
  topAvg: number;
  onBack: () => void;
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const base = `/api/admin/opinion-writers/${writer.id}`;
  const remind = useRemind(WRITERS_PULSE_KEY);
  const save = useScheduleSave();
  const [day, setDay] = useState<number | null>(writer.schedule?.active ? writer.schedule.weekday : null);
  const [time, setTime] = useState(writer.schedule?.publishTime ?? "06:00");
  const ml = writer.mediaLicense;
  const lk = licenseKey(ml);
  const reminded = remindedRecently(pulse?.lastRemindedAt);
  const hasSlot = !!writer.schedule?.active;

  const weeks = pulse?.weeks12 ?? [];
  const hits = weeks.filter((n) => n > 0).length;
  const lastFour = weeks.slice(-4).filter((n) => n === 0).length;
  const starts = weekStarts(weekStart);
  const isTop = !!pulse && pulse.avgViews > 0 && pulse.avgViews >= topAvg;
  const doRemind = () => remind.mutate({ url: `${base}/remind`, name: writer.name });

  const tips: PortalTip[] = [];
  if (writer.commitment === "late" && hasSlot && !reminded) {
    tips.push({
      say: <>موعده {WEEKDAYS[writer.schedule!.weekday]} مضى ولم تصل مقالته. أذكّره ببريد واحد الآن؟</>,
      target: "status-card",
      action: { label: "ذكّره", run: doRemind },
    });
  }
  if (pulse && lastFour >= 3 && hits >= 6) {
    tips.push({
      say: <>فاتته <Num>{lastFour}</Num> من آخر 4 أسابيع بعد انتظام. ربما يحتاج يومًا آخر لا تذكيرًا.</>,
      target: "weeks",
      action: { label: "غيّر موعده", run: () => setTab("sched") },
    });
  }
  if (lk === "rev") {
    tips.push({
      say: <>رفع ترخيصه الجديد {agoAr(ml.submittedAt)}. اعتمده بعد أن تطّلع على الملف.</>,
      target: "tabs",
      action: { label: "افتح الترخيص", run: () => setTab("sched") },
    });
  }
  if (!hasSlot) {
    tips.push({
      say: <>لا يوم نشر له بعد، فمقالاته تصل متفرقة. اختر له يومًا من «الموعد والترخيص».</>,
      target: "tabs",
      action: { label: "اختر يومه", run: () => setTab("sched") },
    });
  }
  if (!tips.length) {
    tips.push({
      say: pulse ? <>التزم في <Num>{hits}</Num> من آخر 12 أسبوعًا. لا شيء ينتظر قرارك في ملفه.</> : <>لا شيء ينتظر قرارك في ملفه.</>,
      home: true,
    });
  }

  const dirty = day !== (hasSlot ? writer.schedule!.weekday : null) || (day !== null && time !== (writer.schedule?.publishTime ?? "06:00"));

  return (
    <PortalPage bot="midad" tips={tips} pageKey={`writer-file-${writer.id}`}>
      <div className="pp-crumb" style={{ marginBottom: 10 }}>
        <button type="button" className="pp-btn sm s" onClick={onBack} data-testid="button-back-writers">
          <Ico name="back" size={16} />
          كل الكتّاب
        </button>
      </div>
      <section className="pp-hero compact" data-testid="writer-file-hero">
        <div className="pp-dock" data-pp-dock />
        <div className="pp-idc">
          <PersonMark name={writer.name} img={writer.profileImageUrl} large />
          <div style={{ minWidth: 0 }}>
            <div className="pp-eyebrow">
              {writer.jobTitle ? <span className="pp-tag t-n">{writer.jobTitle}</span> : null}
              <span>
                <Num>{slotText(writer)}</Num>
              </span>
            </div>
            <div className="pp-big">
              <strong data-testid="text-writer-name">{writer.name}</strong>
            </div>
            <p className="pp-say">
              {pulse ? (
                <>
                  وصلت مقالته في <b className="pp-num">{hits}</b> من آخر <b className="pp-num">12</b> أسبوعًا
                  {pulse.avgViews ? (
                    <>
                      ، ومتوسط قراءة مقالته <b className="pp-num">{formatCount(pulse.avgViews)}</b>
                      {isTop ? " وهو الأعلى بين الكتّاب" : ""}
                    </>
                  ) : null}
                  .
                </>
              ) : (
                "…"
              )}
            </p>
          </div>
        </div>
        <div className="pp-lic" data-pp-target="status-card">
          <div className="r">
            <span>الحالة</span>
            <span className={`pp-tag ${COMMIT_META[writer.commitment].tone}`}>{commitLabel(writer)}</span>
          </div>
          <div className="r">
            <span>موعده القادم</span>
            <b>{writer.nextSlot ? dateAr(writer.nextSlot) : "—"}</b>
          </div>
          <button
            type="button"
            className="pp-btn p"
            disabled={!hasSlot || reminded || remind.isPending}
            onClick={doRemind}
            title={hasSlot ? undefined : "لا يوم نشر له بعد"}
            data-testid="button-remind-writer"
          >
            <Ico name="mail" />
            {reminded ? `ذُكّر ${agoAr(pulse?.lastRemindedAt)}` : "ذكّره بموعده"}
          </button>
        </div>
      </section>

      <div className="pp-tabs" role="tablist" data-pp-target="tabs">
        <button type="button" className={tab === "commit" ? "on" : ""} onClick={() => setTab("commit")} role="tab" aria-selected={tab === "commit"}>
          الالتزام
        </button>
        <button type="button" className={tab === "arts" ? "on" : ""} onClick={() => setTab("arts")} role="tab" aria-selected={tab === "arts"} data-testid="tab-writer-articles">
          المقالات
          {writer.publishedCount ? <em className="pp-num">{writer.publishedCount}</em> : null}
        </button>
        <button type="button" className={tab === "sched" ? "on" : ""} onClick={() => setTab("sched")} role="tab" aria-selected={tab === "sched"} data-testid="tab-writer-schedule">
          الموعد والترخيص
          {lk === "rev" ? <em>1</em> : null}
        </button>
      </div>

      {tab === "commit" ? (
        <>
          <div className="pp-kv">
            <div>
              <small>التزامه آخر 12 أسبوعًا</small>
              <b className="pp-num">{pulse ? `${Math.round((hits / 12) * 100)}%` : "—"}</b>
              <em style={{ color: hits >= 10 ? "var(--pp-g)" : hits >= 7 ? "var(--pp-a)" : "var(--pp-r)" }}>
                <Num>{hits}</Num> من <Num>12</Num> أسبوعًا
              </em>
            </div>
            <div>
              <small>متوسط قراءة المقالة</small>
              <b className="pp-num">{formatCount(pulse?.avgViews ?? 0)}</b>
              <em style={{ color: isTop ? "var(--pp-g)" : "var(--pp-ink3)" }}>
                {isTop ? "الأعلى بين الكتّاب" : <>متوسط الكتّاب <Num>{formatCount(teamAvg)}</Num></>}
              </em>
            </div>
            <div>
              <small>مقالات هذا الشهر</small>
              <b className="pp-num">{pulse?.monthPublished ?? 0}</b>
              <em style={{ color: "var(--pp-ink3)" }}>
                {writer.pendingCount ? <>و<Num>{writer.pendingCount}</Num> بانتظار المراجعة</> : "لا شيء بانتظار المراجعة"}
              </em>
            </div>
            <div>
              <small>آخر مقالة</small>
              <b>{writer.lastArticle ? dateAr(writer.lastArticle.publishedAt) : "—"}</b>
              <em style={{ color: "var(--pp-ink3)" }}>{writer.lastArticle ? agoAr(writer.lastArticle.publishedAt) : "لم ينشر بعد"}</em>
            </div>
          </div>
          <div className="pp-grp" data-pp-target="weeks">
            <div className="pp-sec" style={{ margin: "14px 18px 6px" }}>
              <h3>مقالاته أسبوعًا بأسبوع</h3>
              <small>
                <Num>{slotText(writer)}</Num>
              </small>
            </div>
            <div className="pp-wkgrid">
              {starts.map((d, i) => {
                const on = (weeks[i] ?? 0) > 0;
                const current = i === 11;
                return (
                  <div
                    key={i}
                    style={{ background: on ? "var(--pp-gs)" : current ? "var(--pp-bg)" : "var(--pp-rs)" }}
                    title={on ? "وصلت مقالته" : current ? "هذا الأسبوع" : "لا مقالة"}
                  >
                    <b style={{ color: on ? "var(--pp-g)" : current ? "var(--pp-ink2)" : "var(--pp-r)" }}>
                      {on ? "وصلت" : current ? "هذا الأسبوع" : "لا مقالة"}
                    </b>
                    <small>{dateAr(d)}</small>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : tab === "arts" ? (
        <PersonArticles endpoint={`${base}/articles`} noun="مقالات" />
      ) : (
        <div className="pp-grid2">
          <div className="pp-grp" style={{ margin: 0 }} data-pp-target="sched">
            <div className="pp-sec" style={{ margin: "14px 18px 4px" }}>
              <h3>يوم النشر ووقته</h3>
              <small>حتى {OPINION_WRITERS_PER_DAY_CAP} كاتبًا في اليوم</small>
            </div>
            <div style={{ padding: "6px 18px 16px" }}>
              <div className="pp-daypick">
                {WEEKDAYS.map((d, i) => {
                  const mine = hasSlot && writer.schedule!.weekday === i;
                  const n = dayCounts[i] ?? 0;
                  const full = n >= OPINION_WRITERS_PER_DAY_CAP && !mine;
                  return (
                    <button
                      key={d}
                      type="button"
                      className={day === i ? "on" : ""}
                      disabled={full}
                      onClick={() => setDay(i)}
                      data-testid={`day-pick-${i}`}
                    >
                      {d}{" "}
                      <small>
                        <Num>{n}</Num>/<Num>{OPINION_WRITERS_PER_DAY_CAP}</Num>
                      </small>
                    </button>
                  );
                })}
                <button type="button" className={day === null ? "on" : ""} onClick={() => setDay(null)} data-testid="day-pick-none">
                  بلا يوم
                </button>
              </div>
              <div className="pp-chips" style={{ marginTop: 12 }}>
                <span style={{ fontSize: 13.5, color: "var(--pp-ink2)" }}>وقت النشر</span>
                {["06:00", "07:30", "08:00"].map((t) => (
                  <Chip key={t} on={time === t} onClick={() => setTime(t)}>
                    <Num>{t}</Num>
                  </Chip>
                ))}
                <input
                  type="time"
                  className="pp-time"
                  value={time}
                  onChange={(e) => e.target.value && setTime(e.target.value)}
                  aria-label="وقت آخر"
                  disabled={day === null}
                  data-testid="input-publish-time"
                />
              </div>
              <div className="pp-meta" style={{ marginTop: 10 }}>
                <Ico name="bell" size={14} />
                {hasSlot ? `موعده القادم ${dayTimeAr(writer.nextSlot)}.` : "بلا يوم محدد تصل مقالاته متفرقة."}
              </div>
            </div>
            <div className="pp-actbar">
              <button
                type="button"
                className="pp-btn p"
                disabled={!dirty || save.isPending}
                onClick={() =>
                  day === null
                    ? hasSlot && save.mutate({ writerId: writer.id, weekday: writer.schedule!.weekday, active: false, name: writer.name })
                    : save.mutate({ writerId: writer.id, weekday: day, publishTime: time, active: true, name: writer.name })
                }
                data-testid="button-save-schedule"
              >
                <Ico name="check" />
                احفظ الموعد
              </button>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <LicensePanel name={writer.name} base={base} ml={ml} invalidateKey={WRITERS_KEY} />
            <ContactPanel
              email={writer.email}
              emailVerified={writer.emailVerified}
              phone={writer.phoneNumber}
              phoneVerified={writer.phoneVerified}
            />
          </div>
        </div>
      )}
    </PortalPage>
  );
}
