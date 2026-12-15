/**
 * «إعلانات سبق»: تقرير المعلن — يُعرض في لوحة التحكم (تبويب «تقرير المعلن») وفي الرابط العام /ads-report/:token.
 */
import { SABQ_AD_KIND_LABELS, SABQ_AD_PLACEMENT_LABELS, fmtNum, isSabqAdKind, riyadhDay, type SabqAdPlacement } from "@shared/sabqAds";
import { LafetSays, Num } from "./SabqAdsUi";

export interface SabqAdReport {
  advertiserName: string;
  title: string;
  adKind: string;
  placement: SabqAdPlacement;
  startDate: string | null;
  endDate: string | null;
  goalImpressions: number | null;
  viewable: number;
  clicks: number;
  ctr: number;
  reach: number;
  mobileShare: number | null;
  percent: number;
  remaining: number | null;
  expectedDoneDay: string | null;
  topCategory: string | null;
  bestHours: string | null;
  generatedAt: string;
}

const ymd = (iso: string | null) => (iso ? riyadhDay(new Date(iso)) : null);

export function ReportView({ report, actions }: { report: SabqAdReport; actions?: React.ReactNode }) {
  const kind = isSabqAdKind(report.adKind) ? SABQ_AD_KIND_LABELS[report.adKind] : "إعلان";
  const from = ymd(report.startDate);
  const to = ymd(report.generatedAt);
  const tip =
    report.topCategory || report.bestHours ? (
      <>
        أعلى نقر جاء
        {report.topCategory ? (
          <>
            {" "}
            من قسم <b>{report.topCategory}</b>
          </>
        ) : null}
        {report.bestHours ? <> {report.bestHours}</> : null}.
      </>
    ) : (
      <>نجمع النقرات الآن، ويظهر هنا أفضل وقت وأفضل قسم لإعلانك بعد أول أيام العرض.</>
    );
  return (
    <div className="rep">
      <div className="hdr">
        <span className="logo">سبق</span>
        <span className="k">
          تقرير حملة · <Num>{from}</Num> إلى <Num>{to}</Num>
        </span>
      </div>
      <h2 style={{ marginTop: 16 }}>{report.advertiserName}</h2>
      <p className="d" style={{ marginTop: -10 }}>
        {kind} · {SABQ_AD_PLACEMENT_LABELS[report.placement]}
        {report.goalImpressions ? (
          <>
            {" "}
            · الهدف <Num>{fmtNum(report.goalImpressions)}</Num> ظهور مرئي
          </>
        ) : null}
      </p>
      <div className="rg">
        <div>
          <span className="k">ظهور مرئي</span>
          <b className="num">{fmtNum(report.viewable)}</b>
          <span className="d">{report.goalImpressions ? `${report.percent}% من الهدف` : "بلا هدف محدد"}</span>
        </div>
        <div>
          <span className="k">نقرات إلى موقعك</span>
          <b className="num">{fmtNum(report.clicks)}</b>
          <span className="d">
            نسبة النقر <Num>{report.ctr.toFixed(2)}%</Num>
          </span>
        </div>
        <div>
          <span className="k">قرّاء مختلفون</span>
          <b className="num">{fmtNum(report.reach)}</b>
          <span className="d">{report.mobileShare != null ? `${report.mobileShare}% على الجوال` : "—"}</span>
        </div>
      </div>
      {report.goalImpressions ? (
        <>
          <div className="bar">
            <i style={{ width: `${report.percent}%` }} />
          </div>
          <p className="note">
            {report.remaining ? (
              <>
                المتبقي <Num>{fmtNum(report.remaining)}</Num> ظهورًا
                {report.expectedDoneDay ? (
                  <>
                    ، والمتوقع إكماله في <Num>{report.expectedDoneDay}</Num>
                  </>
                ) : null}
                .
              </>
            ) : (
              "اكتمل الهدف."
            )}
          </p>
        </>
      ) : null}
      <div style={{ marginTop: 16 }}>
        <LafetSays>{tip}</LafetSays>
      </div>
      {actions ? (
        <div className="row noprint" style={{ marginTop: 18, flexWrap: "wrap" }}>
          {actions}
        </div>
      ) : null}
      <p className="note">«ظهور مرئي» = نصف الإعلان على الشاشة ثانية كاملة. التكرار من القارئ نفسه في اليوم نفسه والبوتات مستبعدة.</p>
    </div>
  );
}
