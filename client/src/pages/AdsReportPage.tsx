/**
 * «إعلانات سبق»: تقرير المعلن العام /ads-report/:token — رابط سري لكل إعلان، بلا فهرسة، قابل للطباعة PDF.
 */
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "wouter";
import { SabqAdsStyle } from "@/components/sabq-ads/SabqAdsUi";
import { ReportView, type SabqAdReport } from "@/components/sabq-ads/ReportView";
import { apiUrl } from "@/lib/queryClient";

export default function AdsReportPage() {
  const { token = "" } = useParams<{ token: string }>();
  useEffect(() => {
    document.title = "تقرير حملتك على سبق";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
  const { data, isLoading, isError } = useQuery<SabqAdReport>({
    queryKey: ["sabq-ads-report", token],
    queryFn: async () => {
      const r = await fetch(apiUrl(`/api/sabq-ads/report/${encodeURIComponent(token)}`), { credentials: "omit" });
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    },
    retry: false,
  });
  return (
    <div className="sabq-ads" dir="rtl" style={{ minHeight: "100vh" }}>
      <SabqAdsStyle />
      {isLoading ? (
        <div className="empty">يحمّل التقرير…</div>
      ) : isError || !data ? (
        <div className="empty">الرابط غير صحيح أو انتهت صلاحيته. اطلب رابطًا جديدًا من فريق إعلانات سبق.</div>
      ) : (
        <ReportView
          report={data}
          actions={
            <>
              <button className="btn" onClick={() => window.print()}>
                تنزيل PDF
              </button>
              <span className="d">يصلك هذا التقرير بالبريد كل أحد</span>
            </>
          }
        />
      )}
    </div>
  );
}
