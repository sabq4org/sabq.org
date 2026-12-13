/**
 * إيصال دفعة معلن (/advertise/dashboard/receipts/:id) قابل للطباعة أو الحفظ PDF من المتصفح.
 * إيصال دفع لا فاتورة ضريبية إلكترونية (تلك تحتاج الرقم الضريبي لسبق والربط مع «فاتورة»).
 */
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "wouter";
import { fmtNum } from "@shared/sabqAds";
import type { PortalReceipt } from "@shared/advertiserPortal";
import { apiUrl } from "@/lib/queryClient";
import { AdvertiseShell, fmtSar } from "@/components/sabq-ads/AdvertiseUi";

const dateFmt = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Riyadh" });

export default function AdvertiserReceipt() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const q = useQuery<PortalReceipt>({
    queryKey: ["advertiser-portal", "receipt", id],
    queryFn: async () => {
      const r = await fetch(apiUrl(`/api/advertiser/portal/receipts/${encodeURIComponent(id ?? "")}`), { credentials: "include" });
      if (r.status === 401) throw new Error("NOT_SIGNED_IN");
      if (!r.ok) throw new Error("الإيصال غير موجود");
      return r.json();
    },
    retry: false,
  });
  useEffect(() => {
    if (q.error instanceof Error && q.error.message === "NOT_SIGNED_IN") navigate("/advertise/login");
  }, [q.error, navigate]);
  useEffect(() => {
    document.title = "إيصال دفع - سبق";
  }, []);
  const r = q.data;

  return (
    <AdvertiseShell right={<Link href="/advertise/dashboard/receipts">الإيصالات</Link>}>
      {q.isLoading && <p className="note">لحظة…</p>}
      {q.error instanceof Error && q.error.message !== "NOT_SIGNED_IN" && <p className="err">{q.error.message}</p>}
      {r && (
        <div className="rcpt" data-testid="advertiser-receipt">
          <div className="row">
            <div className="grow">
              <h1 style={{ fontSize: 24 }}>إيصال دفع</h1>
              <div className="d">صحيفة سبق الإلكترونية · إعلانات سبق</div>
            </div>
            <span className={`pill ${r.state === "paid" ? "grn" : "amb"}`}>{r.state === "paid" ? "مدفوعة" : "تُعاد للمعلن"}</span>
          </div>
          <table>
            <tbody>
              <tr>
                <td>رقم الإيصال</td>
                <td className="num">{r.number}</td>
              </tr>
              <tr>
                <td>التاريخ</td>
                <td>{dateFmt.format(new Date(r.createdAt))}</td>
              </tr>
              <tr>
                <td>البند</td>
                <td>
                  {r.adTitle ? `إعلان «${r.adTitle}»` : "إعلان على سبق"}
                  {r.impressions ? ` · ${fmtNum(r.impressions)} ظهور` : ""}
                </td>
              </tr>
              <tr>
                <td>المبلغ قبل الضريبة</td>
                <td>
                  <span className="num">{fmtSar(r.baseHalalas)}</span> ر.س
                </td>
              </tr>
              <tr>
                <td>ضريبة القيمة المضافة 15%</td>
                <td>
                  <span className="num">{fmtSar(r.vatHalalas)}</span> ر.س
                </td>
              </tr>
              <tr>
                <td>
                  <b>الإجمالي</b>
                </td>
                <td>
                  <b>
                    <span className="num">{fmtSar(r.totalHalalas)}</span> ر.س
                  </b>
                </td>
              </tr>
              {r.chargeRef && (
                <tr>
                  <td>مرجع الدفع</td>
                  <td className="num">{r.chargeRef}</td>
                </tr>
              )}
            </tbody>
          </table>
          {r.state === "refund_due" && <p className="note">لم يُعتمد الإعلان، ونعيد المبلغ إلى وسيلة الدفع نفسها.</p>}
          <div className="acts noprint">
            <button className="btn" onClick={() => window.print()}>
              اطبع أو احفظ PDF
            </button>
            <Link href="/advertise/dashboard/receipts" className="btn ghost">
              رجوع
            </Link>
          </div>
        </div>
      )}
    </AdvertiseShell>
  );
}
