/**
 * «لمن الفاتورة؟» في طلب الإعلان وفي «فواتيري» (2026-12-13).
 * النموذج المعتمد: https://claude.ai/artifact/Q31GNJsRVJHMa1aZB6MBtk
 * المنشأة المسجلة في الضريبة: الاسم الرسمي، الرقم الضريبي، العنوان الوطني، والشهادة ووثيقة العنوان (صورة أو PDF).
 */
import { useRef, useState } from "react";
import { apiUrl } from "@/lib/queryClient";
import {
  EMPTY_ADDRESS,
  addressComplete,
  isValidSaudiVat,
  latinDigits,
  vatProblem,
  type InvoiceType,
  type NationalAddress,
} from "@shared/sabqAdsInvoice";

export interface InvoiceDraft {
  type: InvoiceType;
  legalName: string;
  vatNumber: string;
  address: NationalAddress;
  vatDoc: { id: string; name: string } | null;
  addressDoc: { id: string; name: string } | null;
}

export const EMPTY_INVOICE: InvoiceDraft = { type: "simplified", legalName: "", vatNumber: "", address: EMPTY_ADDRESS, vatDoc: null, addressDoc: null };

/** ملفات محفوظة في حساب المعلن (للمسجل دخوله): تكفي بدل الرفع من جديد. */
export interface SavedDocs {
  vat: boolean;
  address: boolean;
}

export function invoiceMissing(d: InvoiceDraft, saved: SavedDocs = { vat: false, address: false }): string | null {
  if (d.type !== "tax") return null;
  if (d.legalName.trim().length < 3) return "الاسم الرسمي للمنشأة";
  if (!isValidSaudiVat(d.vatNumber)) return "رقم ضريبي صحيح";
  if (!addressComplete(d.address)) return "العنوان الوطني كاملًا";
  if (!d.vatDoc && !saved.vat) return "الشهادة الضريبية";
  if (!d.addressDoc && !saved.address) return "وثيقة العنوان الوطني";
  return null;
}

/** جسم الطلب كما يتوقعه الخادم (invoiceInputSchema). */
export function invoicePayload(d: InvoiceDraft) {
  if (d.type !== "tax") return { type: "simplified" as const };
  return {
    type: "tax" as const,
    legalName: d.legalName.trim(),
    vatNumber: latinDigits(d.vatNumber),
    address: {
      city: d.address.city.trim(),
      district: d.address.district.trim(),
      street: d.address.street.trim(),
      building: latinDigits(d.address.building),
      postalCode: latinDigits(d.address.postalCode),
      additionalNumber: latinDigits(d.address.additionalNumber),
    },
    vatCertificateDoc: d.vatDoc?.id ?? null,
    nationalAddressDoc: d.addressDoc?.id ?? null,
  };
}

async function uploadDoc(file: File): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  const r = await fetch(apiUrl("/api/sabq-ads/public/invoice-doc"), { method: "POST", body: fd, credentials: "omit" });
  const data = (await r.json().catch(() => ({}))) as { docId?: string; message?: string };
  if (!r.ok || !data.docId) throw new Error(data.message || (r.status === 429 ? "محاولات كثيرة. حاول بعد قليل." : "تعذر رفع الملف"));
  return data.docId;
}

function DocSlot({
  title,
  doc,
  saved,
  onDone,
}: {
  title: string;
  doc: { id: string; name: string } | null;
  saved: boolean;
  onDone: (d: { id: string; name: string }) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ok = Boolean(doc) || saved;
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const id = await uploadDoc(file);
      onDone({ id, name: file.name });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "تعذر رفع الملف");
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }
  return (
    <div className={`inv-file${ok ? " ok" : ""}`}>
      <span className="ic" aria-hidden="true">{ok ? "✓" : "📄"}</span>
      <div className="grow">
        <b>{title}</b>
        <small>{busy ? "يرفع…" : doc ? doc.name : saved ? "محفوظة في حسابك" : "صورة أو PDF، حتى 8 ميجا"}</small>
        {err && <small className="bad">{err}</small>}
      </div>
      <label className="btn sec sm">
        {ok ? "غيّر" : "ارفع"}
        <input ref={ref} type="file" accept="image/*,application/pdf" aria-label={title} onChange={(e) => void pick(e.target.files?.[0])} disabled={busy} />
      </label>
    </div>
  );
}

export function InvoiceFields({
  value,
  onChange,
  saved = { vat: false, address: false },
  compactLabels = false,
  requireTax = false,
}: {
  value: InvoiceDraft;
  onChange: (patch: Partial<InvoiceDraft>) => void;
  saved?: SavedDocs;
  compactLabels?: boolean;
  /** طلب الإعلان: الفاتورة الضريبية ومرفقاتها إلزامية للجميع (2026-12-14)، فلا خيار «فرد». */
  requireTax?: boolean;
}) {
  const a = value.address;
  const setA = (patch: Partial<NationalAddress>) => onChange({ address: { ...a, ...patch } });
  const vatErr = vatProblem(value.vatNumber);
  return (
    <div className="inv">
      {!requireTax && (
        <div className="inv-seg" role="radiogroup" aria-label="لمن الفاتورة؟">
          <button type="button" role="radio" aria-checked={value.type === "tax"} className={value.type === "tax" ? "on" : ""} onClick={() => onChange({ type: "tax" })}>
            {compactLabels ? "منشأة مسجلة" : "منشأة مسجلة في الضريبة"}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={value.type === "simplified"}
            className={value.type === "simplified" ? "on" : ""}
            onClick={() => onChange({ type: "simplified" })}
          >
            {compactLabels ? "فرد / غير مسجلة" : "فرد أو منشأة غير مسجلة"}
          </button>
        </div>
      )}
      {value.type === "simplified" && !requireTax ? (
        <p className="d" style={{ margin: "10px 2px 0" }}>
          نصدر لك إيصالًا بالمبلغ شاملًا الضريبة. لا يلزم أي مرفق.
        </p>
      ) : (
        <>
          <input
            className="in"
            aria-label="الاسم الرسمي للمنشأة"
            placeholder="الاسم الرسمي للمنشأة (كما في السجل التجاري)"
            autoComplete="organization"
            value={value.legalName}
            onChange={(e) => onChange({ legalName: e.currentTarget.value })}
          />
          <div className="inv-vat">
            <input
              className="in ltr"
              aria-label="الرقم الضريبي"
              placeholder="الرقم الضريبي (15 رقمًا)"
              inputMode="numeric"
              value={value.vatNumber}
              aria-invalid={Boolean(vatErr)}
              onChange={(e) => onChange({ vatNumber: e.currentTarget.value })}
            />
            {isValidSaudiVat(value.vatNumber) && <span className="ok">✓ صحيح</span>}
          </div>
          {vatErr && <p className="err">{vatErr}</p>}
          <span className="lbl" style={{ display: "block", marginTop: 14 }}>
            العنوان الوطني
          </span>
          <div className="inv-addr">
            <input className="in" aria-label="المدينة" placeholder="المدينة" value={a.city} onChange={(e) => setA({ city: e.currentTarget.value })} />
            <input className="in" aria-label="الحي" placeholder="الحي" value={a.district} onChange={(e) => setA({ district: e.currentTarget.value })} />
            <input className="in" aria-label="الشارع" placeholder="الشارع" value={a.street} onChange={(e) => setA({ street: e.currentTarget.value })} />
            <input className="in ltr" aria-label="رقم المبنى" placeholder="رقم المبنى" inputMode="numeric" value={a.building} onChange={(e) => setA({ building: e.currentTarget.value })} />
            <input className="in ltr" aria-label="الرمز البريدي" placeholder="الرمز البريدي" inputMode="numeric" value={a.postalCode} onChange={(e) => setA({ postalCode: e.currentTarget.value })} />
            <input
              className="in ltr"
              aria-label="الرقم الإضافي"
              placeholder="الرقم الإضافي"
              inputMode="numeric"
              value={a.additionalNumber}
              onChange={(e) => setA({ additionalNumber: e.currentTarget.value })}
            />
          </div>
          <div className="inv-files">
            <DocSlot title="شهادة التسجيل الضريبي" doc={value.vatDoc} saved={saved.vat} onDone={(vatDoc) => onChange({ vatDoc })} />
            <DocSlot title="وثيقة العنوان الوطني" doc={value.addressDoc} saved={saved.address} onDone={(addressDoc) => onChange({ addressDoc })} />
          </div>
          <p className="d" style={{ margin: "10px 2px 0" }}>
            الملفات لا يراها إلا فريق سبق، ونصدر بها فاتورتك الضريبية بعد السداد.
          </p>
        </>
      )}
    </div>
  );
}
