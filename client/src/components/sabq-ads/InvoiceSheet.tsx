/**
 * «إعلانات سبق»: نافذة «بيانات الفاتورة» للفريق، وشارة نوع الفاتورة.
 * تعرض ما كتبه المعلن عند الطلب (الاسم النظامي، الرقم الضريبي، العنوان الوطني) مع زر نسخ لكل حقل،
 * وروابط مؤقتة لفتح الشهادة الضريبية ووثيقة العنوان الوطني.
 * النموذج المعتمد: https://claude.ai/artifact/Q31GNJsRVJHMa1aZB6MBtk
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiUrl } from "@/lib/queryClient";
import type { InvoiceSummary } from "@shared/sabqAdsInvoice";

interface AdInvoiceView {
  invoice: InvoiceSummary;
  orderNumber: string | null;
  totalHalalas: number;
  baseHalalas: number;
  vatHalalas: number;
  paid: boolean;
}

const sar = (h: number) => (h / 100).toLocaleString("en-US", { minimumFractionDigits: h % 100 ? 2 : 0, maximumFractionDigits: 2 });

/** شارة صغيرة: ضريبية (مع حالة الملفين) أو مبسطة. */
export function InvoiceChip({ invoice }: { invoice: InvoiceSummary | null | undefined }) {
  if (!invoice) return null;
  if (invoice.type !== "tax") return <span className="pill blu">فاتورة مبسطة</span>;
  const files = `${invoice.hasVatCertificate ? "✓" : "✗"} شهادة ${invoice.hasNationalAddress ? "✓" : "✗"} عنوان`;
  return <span className={`pill ${invoice.complete ? "grn" : "zst"}`}>فاتورة ضريبية · {files}</span>;
}

function CopyRow({ label, value, ltr }: { label: string; value: string | null; ltr?: boolean }) {
  const [done, setDone] = useState(false);
  if (!value) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      /* المتصفح منع النسخ: يبقى النص ظاهرًا للتحديد اليدوي */
    }
  };
  return (
    <div className="inv-row">
      <span className="k">{label}</span>
      <span className={`v${ltr ? " num" : ""}`} dir={ltr ? "ltr" : undefined}>
        {value}
      </span>
      <button className="btn sm sec" onClick={copy} aria-label={`انسخ ${label}`}>
        {done ? "نُسخ ✓" : "انسخ"}
      </button>
    </div>
  );
}

export function InvoiceSheet({ adId, title, onClose }: { adId: string; title?: string; onClose: () => void }) {
  const { data, isLoading, isError } = useQuery<AdInvoiceView | null>({ queryKey: [`/api/sabq-ads/ads/${adId}/invoice`], retry: false });
  const inv = data?.invoice;
  return (
    <div className="tr-overlay" role="dialog" aria-modal="true" aria-label="بيانات الفاتورة" onClick={onClose}>
      <div className="tr-sheet" onClick={(e) => e.stopPropagation()}>
        <style>{`
.sabq-ads .tr-overlay{position:fixed;inset:0;background:rgba(27,43,58,.28);display:grid;place-items:center;padding:20px;z-index:60}
.sabq-ads .tr-sheet{background:#fff;border-radius:24px;width:min(720px,100%);max-height:calc(100vh - 40px);overflow:auto;padding:22px;box-shadow:0 20px 60px rgba(27,43,58,.2)}
.sabq-ads .tr-sheet h3{margin:0;font-size:17px}
.sabq-ads .tr-meta{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12.5px;color:var(--ink2);margin-top:4px;align-items:center}
.sabq-ads .tr-kv{background:var(--bg);border-radius:14px;padding:4px 14px;margin:12px 0}
.sabq-ads .tr-err{color:#B42318;font-size:13px;margin:10px 4px 0}
.sabq-ads .btn.sm{min-height:38px;padding:0 14px;font-size:13.5px}
.sabq-ads .zst{background:var(--zestBg);color:#B4480C}
.sabq-ads .inv-row{display:grid;grid-template-columns:130px minmax(0,1fr) auto;gap:10px;align-items:center;padding:10px 0;border-top:1px solid var(--line)}
.sabq-ads .inv-row:first-child{border-top:0}
.sabq-ads .inv-row .k{color:var(--ink2);font-size:13px}
.sabq-ads .inv-row .v{font-weight:600;overflow-wrap:anywhere}
@media(max-width:560px){.sabq-ads .inv-row{grid-template-columns:minmax(0,1fr) auto}.sabq-ads .inv-row .k{grid-column:1/-1}}
.sabq-ads .inv-docs{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px}
@media(max-width:560px){.sabq-ads .inv-docs{grid-template-columns:1fr}}
.sabq-ads .inv-doc .btn{display:inline-flex;align-items:center}
.sabq-ads .inv-doc{display:flex;gap:10px;align-items:center;justify-content:space-between;border:1px solid var(--line);border-radius:16px;padding:12px 14px}
.sabq-ads .inv-doc.miss{background:#FFF7ED;border-color:#FED7AA}
`}</style>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <h3>بيانات الفاتورة{title ? ` · ${title}` : ""}</h3>
          <button className="btn sm ghost" onClick={onClose}>
            إغلاق
          </button>
        </div>
        {isLoading && <div className="empty">يحمّل…</div>}
        {(isError || (!isLoading && !data)) && <div className="empty">لا توجد بيانات طلب لهذا الإعلان.</div>}
        {data && inv && (
          <>
            <div className="tr-meta" style={{ marginTop: 8 }}>
              <InvoiceChip invoice={inv} />
              {data.orderNumber && <span className="num">{data.orderNumber}</span>}
              <span>
                المبلغ <b className="num">{sar(data.baseHalalas)}</b> + ضريبة <b className="num">{sar(data.vatHalalas)}</b> = <b className="num">{sar(data.totalHalalas)}</b> ر.س
              </span>
              <span>{data.paid ? "مدفوع" : "لم يُسدَّد بعد"}</span>
            </div>
            {inv.type !== "tax" ? (
              <p className="note">طلب المعلن فاتورة مبسطة (فرد أو منشأة غير مسجلة في الضريبة)، فلا بيانات ضريبية مطلوبة.</p>
            ) : (
              <>
                <div className="tr-kv" style={{ display: "block" }}>
                  <CopyRow label="الاسم النظامي" value={inv.legalName} />
                  <CopyRow label="الرقم الضريبي" value={inv.vatNumber} ltr />
                  <CopyRow label="العنوان الوطني" value={inv.addressText} />
                </div>
                <div className="inv-docs">
                  {(
                    [
                      ["vat", "الشهادة الضريبية", inv.hasVatCertificate],
                      ["address", "وثيقة العنوان الوطني", inv.hasNationalAddress],
                    ] as const
                  ).map(([kind, label, has]) => (
                    <div key={kind} className={`inv-doc${has ? "" : " miss"}`}>
                      <span>{label}</span>
                      {has ? (
                        <a className="btn sm sec" href={apiUrl(`/api/sabq-ads/ads/${adId}/invoice-doc/${kind}`)} target="_blank" rel="noopener noreferrer">
                          افتح
                        </a>
                      ) : (
                        <span className="d">لم تُرفع</span>
                      )}
                    </div>
                  ))}
                </div>
                {!inv.complete && <p className="tr-err">البيانات ناقصة. تواصل مع المعلن قبل إصدار الفاتورة الضريبية.</p>}
                <p className="note">رابط الملف صالح خمس دقائق. الملفات خاصة ولا تظهر للعامة.</p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
