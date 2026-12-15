/**
 * ملف المراسل داخل صفحة «المراسلون» (تصور 2026-12-15): بطاقة صغيرة مع رحّال،
 * ثم ثلاث لوحات: الأداء، الأخبار، الترخيص والتواصل.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Num, PortalPage } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import {
  agoAr,
  ContactPanel,
  dateAr,
  formatCount,
  Ico,
  LicensePanel,
  LicenseTag,
  licenseKey,
  PersonArticles,
  PersonMark,
  remindedRecently,
  useRemind,
  type MediaLicense,
} from "./teamUi";

export type ReporterSummary = {
  id: string;
  name: string;
  email: string | null;
  emailVerified?: boolean;
  phoneNumber?: string | null;
  phoneVerified?: boolean;
  profileImageUrl: string | null;
  jobTitle: string | null;
  city: string | null;
  lastLoginAt: string | null;
  mediaLicense: MediaLicense;
};

export type ReporterPulse = {
  monthPublished: number;
  prevMonthPublished: number;
  monthViews: number;
  pending: number;
  last14: number[];
  lastPublishedAt: string | null;
  lastTitle: string | null;
  lastRemindedAt: string | null;
};

type Performance = {
  monthPublished: number;
  prevMonthPublished: number;
  monthViews: number;
  avgViews: number;
  pending: number;
  daily30: number[];
  top: Array<{ id: string; title: string; slug: string | null; views: number; vsUsual: number | null }>;
};

export const REPORTERS_KEY = "/api/admin/reporters";
export const REPORTERS_PULSE_KEY = "/api/admin/reporters/pulse";

type Tab = "perf" | "news" | "lic";

export function ReporterFile({
  reporter,
  pulse,
  teamAvg,
  onBack,
  initialTab = "perf",
}: {
  reporter: ReporterSummary;
  pulse: ReporterPulse | undefined;
  teamAvg: number;
  onBack: () => void;
  initialTab?: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const base = `/api/admin/reporters/${reporter.id}`;
  const { data: perf, isLoading } = useQuery<Performance>({ queryKey: [`${base}/performance`] });
  const remind = useRemind(REPORTERS_PULSE_KEY);
  const ml = reporter.mediaLicense;
  const lk = licenseKey(ml);
  const needsRenewal = lk === "soon" || lk === "exp" || lk === "none";
  const reminded = remindedRecently(pulse?.lastRemindedAt);

  const month = perf?.monthPublished ?? pulse?.monthPublished ?? 0;
  const prev = perf?.prevMonthPublished ?? pulse?.prevMonthPublished ?? 0;
  const delta = month - prev;
  const best = perf?.top.find((t) => (t.vsUsual ?? 0) >= 1.5);

  const tips: PortalTip[] = [];
  if (lk === "rev") {
    tips.push({
      say: <>ترخيصه الجديد ينتظرك منذ {agoAr(ml.submittedAt)}. اعتمده بعد أن تطّلع على الملف.</>,
      target: "tabs",
      action: { label: "افتح الترخيص", run: () => setTab("lic") },
    });
  }
  if (best) {
    tips.push({
      say: (
        <>
          خبر «{best.title.slice(0, 60)}» قرأه <Num>{best.vsUsual}</Num> ضعف ما تُقرأ أخباره عادة.
        </>
      ),
      target: "top",
    });
  }
  if (needsRenewal && !reminded && lk !== "none") {
    tips.push({
      say: <>ترخيصه {lk === "exp" ? "منتهٍ، وأخباره لا تُنشر حتى يجدده" : "يقترب من نهايته"}. أذكّره ببريد واحد؟</>,
      target: "license-card",
      action: { label: "ذكّره", run: () => remind.mutate({ url: `${base}/remind`, name: reporter.name }) },
    });
  }
  if (!tips.length) {
    tips.push({
      say: month ? <>نشر <Num>{month}</Num> {month === 1 ? "خبرًا" : "أخبار"} هذا الشهر. لا شيء ينتظر قرارك في ملفه.</> : <>لم ينشر خبرًا هذا الشهر بعد.</>,
      home: true,
    });
  }

  const insight = (
    <>
      نشر <b className="pp-num">{month}</b> {month === 1 ? "خبرًا" : "أخبار"} هذا الشهر
      {prev || month ? (
        <>
          {" "}
          ({delta > 0 ? "أكثر" : delta < 0 ? "أقل" : "مثل"} الشهر الماضي{delta ? <> بـ <b className="pp-num">{Math.abs(delta)}</b></> : null})
        </>
      ) : null}
      {best ? <>، وخبره الأبرز قرأه <b className="pp-num">{best.vsUsual}</b> ضعف المعتاد</> : null}.
    </>
  );

  const days = perf?.daily30 ?? new Array(30).fill(0);
  const maxDay = Math.max(...days, 1);

  return (
    <PortalPage bot="rahhal" tips={tips} pageKey={`reporter-file-${reporter.id}`}>
      <div className="pp-crumb" style={{ marginBottom: 10 }}>
        <button type="button" className="pp-btn sm s" onClick={onBack} data-testid="button-back-reporters">
          <Ico name="back" size={16} />
          كل المراسلين
        </button>
      </div>
      <section className="pp-hero compact" data-testid="reporter-file-hero">
        <div className="pp-dock" data-pp-dock />
        <div className="pp-idc">
          <PersonMark name={reporter.name} img={reporter.profileImageUrl} large />
          <div style={{ minWidth: 0 }}>
            <div className="pp-eyebrow">
              <Ico name="pin" size={14} />
              {reporter.city || "بلا مدينة"}
              {reporter.jobTitle ? <> · {reporter.jobTitle}</> : null}
            </div>
            <div className="pp-big">
              <strong data-testid="text-reporter-name">{reporter.name}</strong>
            </div>
            <p className="pp-say">{isLoading && !pulse ? "…" : insight}</p>
          </div>
        </div>
        <div className="pp-lic" data-pp-target="license-card">
          <div className="r">
            <span>الترخيص</span>
            <LicenseTag ml={ml} />
          </div>
          <div className="r">
            <span>آخر دخول</span>
            <b>{reporter.lastLoginAt ? agoAr(reporter.lastLoginAt) : "لم يدخل"}</b>
          </div>
          {lk === "rev" || lk === "fix" ? (
            <button type="button" className="pp-btn p" onClick={() => setTab("lic")} data-testid="button-review-license">
              <Ico name="shield" />
              راجع الترخيص
            </button>
          ) : needsRenewal && lk !== "none" ? (
            <button
              type="button"
              className="pp-btn p"
              disabled={reminded || remind.isPending}
              onClick={() => remind.mutate({ url: `${base}/remind`, name: reporter.name })}
              data-testid="button-remind-renewal"
            >
              <Ico name="mail" />
              {reminded ? `ذُكّر ${agoAr(pulse?.lastRemindedAt)}` : "ذكّره بالتجديد"}
            </button>
          ) : (
            <button type="button" className="pp-btn sb" onClick={() => setTab("news")}>
              <Ico name="file" />
              أخباره
            </button>
          )}
        </div>
      </section>

      <div className="pp-tabs" role="tablist" data-pp-target="tabs">
        <button type="button" className={tab === "perf" ? "on" : ""} onClick={() => setTab("perf")} role="tab" aria-selected={tab === "perf"}>
          الأداء
        </button>
        <button type="button" className={tab === "news" ? "on" : ""} onClick={() => setTab("news")} role="tab" aria-selected={tab === "news"} data-testid="tab-reporter-news">
          الأخبار
          {month ? <em className="pp-num">{month}</em> : null}
        </button>
        <button type="button" className={tab === "lic" ? "on" : ""} onClick={() => setTab("lic")} role="tab" aria-selected={tab === "lic"} data-testid="tab-reporter-license">
          الترخيص والتواصل
          {lk === "rev" ? <em>1</em> : null}
        </button>
      </div>

      {tab === "perf" ? (
        <>
          <div className="pp-kv">
            <div>
              <small>منشور هذا الشهر</small>
              <b className="pp-num">{month}</b>
              <em style={{ color: delta > 0 ? "var(--pp-g)" : delta < 0 ? "var(--pp-r)" : "var(--pp-ink3)" }}>
                <Num>{delta > 0 ? `+${delta}` : delta}</Num> عن الشهر الماضي
              </em>
            </div>
            <div>
              <small>قراءات أخباره</small>
              <b className="pp-num">{formatCount(perf?.monthViews ?? pulse?.monthViews ?? 0)}</b>
              <em style={{ color: "var(--pp-ink3)" }}>هذا الشهر</em>
            </div>
            <div>
              <small>متوسط الخبر</small>
              <b className="pp-num">{formatCount(perf?.avgViews ?? 0)}</b>
              <em style={{ color: "var(--pp-ink3)" }}>
                متوسط المراسلين <Num>{formatCount(teamAvg)}</Num>
              </em>
            </div>
            <div>
              <small>بانتظار المراجعة</small>
              <b className="pp-num">{perf?.pending ?? pulse?.pending ?? 0}</b>
              <em style={{ color: "var(--pp-ink3)" }}>لدى هيئة التحرير</em>
            </div>
          </div>
          <div className="pp-grid2">
            <div className="pp-grp" style={{ margin: 0 }} data-pp-target="bars">
              <div className="pp-sec" style={{ margin: "14px 18px 0" }}>
                <h3>أخباره يومًا بيوم</h3>
                <small>آخر 30 يومًا، اليوم أقصى اليسار</small>
              </div>
              <div className="pp-bars" style={{ gap: 4 }} aria-label="أخباره المنشورة في آخر 30 يومًا">
                {days.map((v, i) => (
                  <div key={i} className={`b${i === days.length - 1 ? " on" : ""}`} title={`${v}`}>
                    <i style={{ height: v ? `${(v / maxDay) * 100}%` : 3, background: v ? undefined : "#EEF2F6" }} />
                  </div>
                ))}
              </div>
            </div>
            <div className="pp-grp" style={{ margin: 0 }} data-pp-target="top">
              <div className="pp-sec" style={{ margin: "14px 18px 6px" }}>
                <h3>الأكثر قراءة</h3>
                <small>هذا الشهر</small>
              </div>
              {perf?.top.length ? (
                perf.top.map((t) => (
                  <a
                    key={t.id}
                    className="pp-row"
                    href={t.slug ? `/article/${t.slug}` : `/dashboard/articles/${t.id}/edit`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <div className="pp-tx">
                      <b style={{ fontSize: 14.5 }}>{t.title}</b>
                      <div className="pp-meta">
                        <span>
                          <Num>{formatCount(t.views)}</Num> قراءة
                        </span>
                        {t.vsUsual ? (
                          <span className={`pp-tag ${t.vsUsual >= 1 ? "t-g" : "t-n"}`}>
                            <Num>×{t.vsUsual}</Num> معتاده
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </a>
                ))
              ) : (
                <div className="pp-empty">{isLoading ? "جارٍ التحميل…" : "لم ينشر خبرًا هذا الشهر بعد."}</div>
              )}
            </div>
          </div>
        </>
      ) : tab === "news" ? (
        <PersonArticles endpoint={`${base}/articles`} noun="أخبار" />
      ) : (
        <div className="pp-grid2">
          <LicensePanel
            name={reporter.name}
            base={base}
            ml={ml}
            invalidateKey={REPORTERS_KEY}
            extra={
              needsRenewal && lk !== "none" ? (
                <div className="pp-row">
                  <div className="pp-tx">
                    <small>
                      {lk === "exp" ? "ترخيصه منتهٍ، وأخباره لا تُنشر حتى يجدده." : `ينتهي في ${dateAr(ml.expiresAt, true)}.`}
                      {reminded ? ` ذكّرته ${agoAr(pulse?.lastRemindedAt)}.` : ""}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="pp-btn sm sb"
                    disabled={reminded || remind.isPending}
                    onClick={() => remind.mutate({ url: `${base}/remind`, name: reporter.name })}
                  >
                    <Ico name="mail" />
                    ذكّره بالتجديد
                  </button>
                </div>
              ) : null
            }
          />
          <ContactPanel
            email={reporter.email}
            emailVerified={reporter.emailVerified}
            phone={reporter.phoneNumber}
            phoneVerified={reporter.phoneVerified}
            lastLoginAt={reporter.lastLoginAt}
          />
        </div>
      )}
    </PortalPage>
  );
}
