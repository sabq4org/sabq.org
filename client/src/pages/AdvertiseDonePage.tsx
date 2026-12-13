/**
 * «أعلن معنا»: صفحة ما بعد الدفع /advertise/done?order=<رمز التقرير>.
 * Tap يعيد المعلن إليها؛ الخادم يسأل Tap عن الدفع إن لم يصل إشعاره بعد.
 */
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { SABQ_AD_PLACEMENT_LABELS, fmtNum, normalizePlacement, type SabqAdOrderStatus } from "@shared/sabqAds";
import { apiUrl } from "@/lib/queryClient";
import { AdvertiseShell, fmtSar } from "@/components/sabq-ads/AdvertiseUi";
import { LAFET_IMG } from "@/components/sabq-ads/SabqAdsUi";

interface OrderView {
  status: SabqAdOrderStatus;
  title: string;
  placement: string;
  maskedEmail: string;
  totalHalalas: number;
  impressions: number | null;
  rejectionReason: string | null;
  reportToken: string | null;
  paymentFailed: boolean;
}

export default function AdvertiseDonePage() {
  const token = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("order") || "";
  useEffect(() => {
    document.title = "طلب إعلانك على سبق";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  const q = useQuery<OrderView>({
    queryKey: ["sabq-ads-order", token],
    enabled: Boolean(token),
    queryFn: async () => {
      const r = await fetch(apiUrl(`/api/sabq-ads/public/order/${encodeURIComponent(token)}`), { credentials: "omit" });
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    },
    // إن لم يصل تأكيد الدفع بعد نعيد السؤال كل ٥ ثوانٍ لدقيقتين.
    refetchInterval: (query) => {
      const data = query.state.data as OrderView | undefined;
      return data?.status === "pending_payment" && !data.paymentFailed && query.state.dataUpdateCount < 24 ? 5000 : false;
    },
    retry: 1,
  });
  const o = q.data;

  if (!token || q.isError) {
    return (
      <AdvertiseShell>
        <div className="done">
          <div className="bot">
            <img alt="لافت" src={LAFET_IMG} />
            <div className="bubble" style={{ borderRadius: 18 }}>
              ما وجدت هذا الطلب. افتح الرابط من رسالة البريد، أو <Link href="/contact">تواصل معنا</Link>.
            </div>
          </div>
        </div>
      </AdvertiseShell>
    );
  }
  if (!o) {
    return (
      <AdvertiseShell>
        <div className="done">
          <div className="bot">
            <img alt="لافت" src={LAFET_IMG} />
            <div className="bubble" style={{ borderRadius: 18 }}>
              أتأكد من الدفع…
            </div>
          </div>
        </div>
      </AdvertiseShell>
    );
  }

  const amount = fmtSar(o.totalHalalas);
  const placeLabel = SABQ_AD_PLACEMENT_LABELS[normalizePlacement(o.placement)];
  const paid = o.status !== "pending_payment";
  const bubble = o.paymentFailed
    ? "ما اكتمل الدفع، ولم يُخصم شيء. بياناتك محفوظة، ارجع وأكمل."
    : !paid
      ? "أنتظر تأكيد الدفع من البنك…"
      : o.status === "reviewing"
        ? "وصلنا دفعك. فريق سبق يراجع إعلانك الآن."
        : o.status === "live"
          ? "اعتمدنا إعلانك، وهو يظهر الآن للقرّاء."
          : o.status === "paused"
            ? "إعلانك متوقف مؤقتًا. تواصل مع فريق إعلانات سبق لمعرفة السبب."
            : o.status === "done"
            ? "اكتمل ظهور إعلانك. التقرير فيه كل الأرقام."
            : "لم نعتمد الإعلان، وسنعيد لك المبلغ كاملًا.";

  const reviewDot = o.status === "reviewing" ? "now" : o.status === "rejected" ? "no" : paid ? "ok" : "wait";
  const liveDot = o.status === "live" || o.status === "done" || o.status === "paused" ? "ok" : "wait";

  return (
    <AdvertiseShell>
      <div className="done">
        <div className="bot">
          <span className={paid && o.status !== "rejected" ? "spark" : undefined}>
            <img alt="لافت" src={LAFET_IMG} />
          </span>
          <div className="bubble" style={{ borderRadius: 18 }} role="status" aria-live="polite">
            {bubble}
          </div>
        </div>

        {o.paymentFailed ? (
          <div style={{ marginTop: 16 }}>
            <a className="btn" href="/advertise?resume=1">
              ارجع وأكمل الدفع
            </a>
          </div>
        ) : (
          <div className="group tl">
            <div className="item">
              <span className={`dot ${paid ? "ok" : "now"}`}>{paid ? "✓" : "1"}</span>
              <div className="grow">
                <div className="t">{paid ? "تم الدفع" : "تأكيد الدفع"}</div>
                <div className="d">
                  <span className="num">{amount}</span> ر.س شامل الضريبة · {placeLabel}
                </div>
              </div>
            </div>
            <div className="item">
              <span className={`dot ${reviewDot}`}>{reviewDot === "ok" ? "✓" : reviewDot === "no" ? "✕" : "2"}</span>
              <div className="grow">
                <div className="t">مراجعة سبق</div>
                <div className="d">
                  {o.status === "rejected"
                    ? `السبب: ${o.rejectionReason || "—"}. نعيد المبلغ كاملًا إلى وسيلة الدفع نفسها.`
                    : "عادة خلال ساعات العمل. نرسل لك رسالة بالنتيجة."}
                </div>
              </div>
              {o.status === "reviewing" && <span className="pill amb">الآن</span>}
            </div>
            {o.status !== "rejected" && (
              <div className="item">
                <span className={`dot ${liveDot}`}>{liveDot === "ok" ? "✓" : "3"}</span>
                <div className="grow">
                  <div className="t">يبدأ الظهور</div>
                  <div className="d">
                    حتى يكتمل {o.impressions ? <span className="num">{fmtNum(o.impressions)}</span> : "عدد"} ظهور مرئي.
                  </div>
                </div>
                {o.status === "live" && <span className="pill grn">يعمل</span>}
                {o.status === "paused" && <span className="pill amb">متوقف</span>}
              </div>
            )}
          </div>
        )}

        {o.reportToken && (
          <div className="group" style={{ marginTop: 12, textAlign: "start" }}>
            <div className="item">
              <div className="grow">
                <div className="t">رابط تقرير إعلانك</div>
                <div className="d">
                  أرسلناه إلى <span className="num">{o.maskedEmail}</span>. فيه الظهور والنقرات أولًا بأول، ويصلك ملخص كل أحد.
                </div>
              </div>
              <a className="btn sec" href={`/ads-report/${encodeURIComponent(o.reportToken)}`}>
                افتح التقرير
              </a>
            </div>
          </div>
        )}
        <p className="note">إن رُفض الإعلان: يصلك السبب، ونعيد المبلغ كاملًا، وتقدر ترسل إعلانًا معدّلًا من صفحة «أعلن معنا».</p>
      </div>
    </AdvertiseShell>
  );
}
