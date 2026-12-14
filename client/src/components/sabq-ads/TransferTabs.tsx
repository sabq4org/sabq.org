/**
 * «إعلانات سبق»: الدفع بتحويل بنكي في /dashboard/ads.
 * - «بانتظار السداد»: طلبات «أعلن معنا» بلا دفع (وأي محاولة دفع إلكتروني متعطلة)، مع إرسال بيانات التحويل وتأكيد السداد والإلغاء.
 * - «إعدادات الدفع»: التحويل/Tap وبيانات الحساب البنكي (الإدارة فقط).
 * النموذج المعتمد: https://claude.ai/artifact/NN3cuGjfwfFNqXFB7PC3Z7 (الشاشات ٣–٦).
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, apiUrl } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { LAFET_IMG } from "@/components/sabq-ads/SabqAdsUi";
import { SABQ_AD_PLACEMENT_LABELS, type SabqAdPlacement } from "@shared/sabqAds";
import type { InvoiceSummary } from "@shared/sabqAdsInvoice";
import { InvoiceChip, InvoiceSheet } from "@/components/sabq-ads/InvoiceSheet";
import {
  AccountantSays,
  AccountingOrderBlock,
  AccountingSettingsSection,
  AccountingStyle,
  PaidInvoicesSection,
  useAccountingBoard,
  type AccountingBoard,
} from "@/components/sabq-ads/AccountingUi";
import {
  TRANSFER_STAGE_LABELS,
  formatIban,
  isValidSaudiIban,
  normalizeIban,
  type SabqAdsPaymentSettings,
  type TransferStage,
} from "@shared/sabqAdsTransfer";

export interface AwaitingOrder {
  id: string;
  orderNumber: string;
  title: string;
  imageUrl: string;
  destinationUrl: string;
  placement: SabqAdPlacement;
  advertiserName: string;
  contactName?: string;
  advertiserCompany: string | null;
  advertiserEmail: string | null;
  advertiserPhone: string | null;
  totalHalalas: number;
  packageName: string | null;
  createdAt: string;
  stage: TransferStage;
  method: "bank" | "tap";
  attempts: number;
  tapFailed: boolean;
  transferSentAt: string | null;
  transferSentCount: number;
  receiptAt: string | null;
  hasReceipt: boolean;
  transferText: string;
  invoice?: InvoiceSummary;
}

type AwaitingResponse = { orders: AwaitingOrder[]; bankReady: boolean };

export const AWAITING_KEY = ["/api/sabq-ads/awaiting"];

export function useAwaiting() {
  return useQuery<AwaitingResponse | null>({ queryKey: AWAITING_KEY, refetchInterval: 60_000 });
}

export function TransferStyle() {
  return (
    <style>{`
.sabq-ads .tr-list{display:grid;gap:10px}
.sabq-ads .tr-order{background:#fff;border-radius:20px;padding:16px 18px;box-shadow:0 1px 3px rgba(27,43,58,.06);display:grid;grid-template-columns:72px minmax(0,1fr) auto;gap:14px;align-items:center}
.sabq-ads .tr-order .thumb{width:72px}
@media(max-width:900px){.sabq-ads .tr-order{grid-template-columns:60px minmax(0,1fr)}.sabq-ads .tr-order .thumb{width:60px}.sabq-ads .tr-order .tr-acts{grid-column:1/-1;justify-content:flex-start}}
.sabq-ads .tr-head{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.sabq-ads .tr-head .t{font-weight:600}
.sabq-ads .tr-meta{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12.5px;color:var(--ink2);margin-top:4px}
.sabq-ads .tr-meta a{color:var(--link)}
.sabq-ads .tr-trail{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.sabq-ads .tr-trail span{font-size:11.5px;color:var(--ink3);background:var(--bg);border-radius:99px;padding:2px 9px}
.sabq-ads .tr-acts{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
.sabq-ads .btn.sm{min-height:38px;padding:0 14px;font-size:13.5px}
.sabq-ads .btn.ok{background:#13734E;color:#fff}
.sabq-ads .zst{background:var(--zestBg);color:#B4480C}
.sabq-ads .tr-seg{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}
.sabq-ads .tr-overlay{position:fixed;inset:0;background:rgba(27,43,58,.28);display:grid;place-items:center;padding:20px;z-index:60}
.sabq-ads .tr-sheet{background:#fff;border-radius:24px;width:min(720px,100%);max-height:calc(100vh - 40px);overflow:auto;padding:22px;box-shadow:0 20px 60px rgba(27,43,58,.2)}
.sabq-ads .tr-sheet h3{margin:0;font-size:17px}
.sabq-ads .tr-mail{border:1px solid var(--line);border-radius:18px;padding:16px;background:#FBFCFE;font-size:14px;margin-top:14px;white-space:pre-line;line-height:1.9}
.sabq-ads .tr-mail .hd{font-size:12.5px;color:var(--ink2);border-bottom:1px solid var(--line);padding-bottom:10px;margin-bottom:10px;white-space:normal}
.sabq-ads .tr-kv{display:grid;grid-template-columns:auto minmax(0,1fr);gap:6px 16px;background:var(--bg);border-radius:14px;padding:12px 14px;margin:12px 0}
.sabq-ads .tr-kv span{color:var(--ink2)}
.sabq-ads .tr-lbl{display:block;font-size:13px;color:var(--ink2);margin:12px 6px 0}
.sabq-ads .tr-lbl + .in{margin-top:4px}
.sabq-ads .tr-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
@media(max-width:620px){.sabq-ads .tr-two{grid-template-columns:1fr}}
.sabq-ads .tr-row{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:16px}
.sabq-ads .tr-check{display:flex;gap:10px;align-items:center;margin:14px 6px 0;font-size:14px}
.sabq-ads .tr-check input{width:20px;height:20px}
.sabq-ads .tr-err{color:#B42318;font-size:13px;margin:10px 4px 0}
.sabq-ads .tr-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px;align-items:start}
@media(max-width:900px){.sabq-ads .tr-grid{grid-template-columns:minmax(0,1fr)}}
.sabq-ads .tr-card{background:#fff;border-radius:22px;padding:18px 20px;box-shadow:0 1px 3px rgba(27,43,58,.06)}
.sabq-ads .tr-card h3{margin:0 0 8px;font-size:16px}
.sabq-ads .tr-switch{display:flex;gap:12px;align-items:center;padding:14px 0;border-top:1px solid var(--line)}
.sabq-ads .tr-switch:first-of-type{border-top:0}
.sabq-ads .tr-tog{width:46px;height:28px;border-radius:99px;background:#DCE4EC;position:relative;flex:none;border:0;padding:0}
.sabq-ads .tr-tog::after{content:"";position:absolute;top:3px;right:3px;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);transition:right .2s,left .2s}
.sabq-ads .tr-tog[aria-checked=true]{background:#13734E}
.sabq-ads .tr-tog[aria-checked=true]::after{right:auto;left:3px}
.sabq-ads .tr-tog:disabled{opacity:.55;cursor:not-allowed}
`}</style>
  );
}

const sar = (h: number) => (h / 100).toLocaleString("en-US", { minimumFractionDigits: h % 100 ? 2 : 0, maximumFractionDigits: 2 });

function since(isoStr: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(isoStr).getTime()) / 60000));
  if (min < 60) return min <= 1 ? "منذ دقيقة" : `منذ ${min} دقيقة`;
  const h = Math.round(min / 60);
  if (h < 24) return h === 1 ? "منذ ساعة" : `منذ ${h} ساعات`;
  const d = Math.round(h / 24);
  return d === 1 ? "منذ يوم" : `منذ ${d} أيام`;
}

function whatsappHref(phone: string | null, text: string): string | null {
  const digits = String(phone || "").replace(/[^\d]/g, "");
  if (!digits) return null;
  const intl = digits.startsWith("966") ? digits : digits.startsWith("0") ? `966${digits.slice(1)}` : `966${digits}`;
  return `https://wa.me/${intl}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

const localPhone = (p: string | null) => (p ? p.replace(/^\+966/, "0") : null);

function OrderImg({ src, fallback }: { src: string; fallback: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return <>{fallback.slice(0, 18)}</>;
  return <img src={src} alt="" loading="lazy" onError={() => setBad(true)} />;
}

function useTransferAction() {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (v: { id: string; action: "send-transfer" | "mark-sent" | "confirm" | "cancel"; body?: unknown }) =>
      apiRequest(`/api/sabq-ads/awaiting/${v.id}/${v.action}`, { method: "POST", body: JSON.stringify(v.body ?? {}) }),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: AWAITING_KEY });
      qc.invalidateQueries({ queryKey: ["/api/sabq-ads/overview"] });
      const msg = {
        "send-transfer": "أُرسلت بيانات التحويل إلى بريد المعلن",
        "mark-sent": "سُجّل أنك أرسلت البيانات",
        confirm: "أُكّد السداد",
        cancel: "أُلغي الطلب",
      }[v.action];
      toast({ title: msg });
    },
    onError: (e: Error) => toast({ title: "تعذر الحفظ", description: e.message, variant: "destructive" }),
  });
}

function SendSheet({ order, onClose }: { order: AwaitingOrder; onClose: () => void }) {
  const act = useTransferAction();
  const { toast } = useToast();
  const [note, setNote] = useState("");
  const text = order.transferText;
  const body = note.trim() ? text.replace(/\n(بعد التحويل)/, `\n${note.trim()}\n$1`) : text;
  async function copyForWhatsapp() {
    try {
      await navigator.clipboard.writeText(body);
      toast({ title: "نُسخ النص. ألصقه في واتساب المعلن." });
      act.mutate({ id: order.id, action: "mark-sent" });
    } catch {
      toast({ title: "تعذر النسخ", description: "حدّد النص وانسخه يدويًا.", variant: "destructive" });
    }
  }
  return (
    <div className="tr-overlay" role="dialog" aria-modal="true" aria-label="أرسل بيانات التحويل" onClick={onClose}>
      <div className="tr-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ display: "flex", alignItems: "center" }}>
          <h3 style={{ flex: 1 }}>أرسل بيانات التحويل إلى المعلن</h3>
          <button className="btn ghost sm" onClick={onClose} aria-label="إغلاق">
            ✕
          </button>
        </div>
        <div className="tr-mail">
          <div className="hd">
            إلى: <span className="num">{order.advertiserEmail || "لا يوجد بريد"}</span> · العنوان: بيانات التحويل لطلب إعلانك في سبق
          </div>
          {body}
        </div>
        <label className="tr-lbl" htmlFor="tr-note">
          ملاحظة إضافية للمعلن (اختياري)
        </label>
        <input id="tr-note" className="in" maxLength={300} value={note} onChange={(e) => setNote(e.currentTarget.value)} placeholder="مثلًا: يمكن نقل الإعلان إلى الرئيسية بنفس السعر" />
        <div className="tr-row">
          <button className="btn ghost" onClick={onClose}>
            إلغاء
          </button>
          <button className="btn sec" disabled={act.isPending} onClick={copyForWhatsapp}>
            انسخ النص لواتساب
          </button>
          <button
            className="btn"
            disabled={act.isPending || !order.advertiserEmail}
            onClick={() => act.mutate({ id: order.id, action: "send-transfer", body: { note: note.trim() || null } }, { onSuccess: onClose })}
          >
            {act.isPending ? "يرسل…" : "أرسل البريد"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ConfirmSheet({ order, onClose }: { order: AwaitingOrder; onClose: () => void }) {
  const act = useTransferAction();
  const [amount, setAmount] = useState(sar(order.totalHalalas).replace(/,/g, ""));
  const [date, setDate] = useState(() => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10));
  const [ref, setRef] = useState("");
  const [approveNow, setApproveNow] = useState(false);
  const [differentOk, setDifferentOk] = useState(false);
  const received = Math.round(Number(amount.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/,/g, "")) * 100);
  const differs = Number.isFinite(received) && received > 0 && received !== order.totalHalalas;
  const valid = Number.isFinite(received) && received > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && (!differs || differentOk);
  return (
    <div className="tr-overlay" role="dialog" aria-modal="true" aria-label="تأكيد السداد" onClick={onClose}>
      <div className="tr-sheet" style={{ width: "min(560px,100%)" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <h3 style={{ flex: 1 }}>تأكيد السداد · {order.title}</h3>
          <button className="btn ghost sm" onClick={onClose} aria-label="إغلاق">
            ✕
          </button>
        </div>
        <div className="tr-kv">
          <span>المطلوب</span>
          <b>
            <span className="num">{sar(order.totalHalalas)}</span> ر.س
          </b>
          <span>الإيصال</span>
          <b>
            {order.hasReceipt ? (
              <a href={apiUrl(`/api/sabq-ads/awaiting/${order.id}/receipt`)} target="_blank" rel="noopener noreferrer" style={{ color: "var(--link)" }}>
                الإيصال المرفوع
              </a>
            ) : (
              "لم يرفع المعلن إيصالًا"
            )}
          </b>
        </div>
        <div className="tr-two">
          <div>
            <label className="tr-lbl" htmlFor="tr-amt">
              المبلغ الواصل (ر.س)
            </label>
            <input id="tr-amt" className="in num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.currentTarget.value)} style={{ textAlign: "right" }} />
          </div>
          <div>
            <label className="tr-lbl" htmlFor="tr-date">
              تاريخ التحويل
            </label>
            <input id="tr-date" className="in num" type="date" value={date} onChange={(e) => setDate(e.currentTarget.value)} />
          </div>
        </div>
        <label className="tr-lbl" htmlFor="tr-ref">
          رقم العملية في كشف البنك (اختياري)
        </label>
        <input id="tr-ref" className="in num" maxLength={80} value={ref} onChange={(e) => setRef(e.currentTarget.value)} style={{ textAlign: "right" }} />
        {differs && (
          <label className="tr-check">
            <input type="checkbox" checked={differentOk} onChange={(e) => setDifferentOk(e.currentTarget.checked)} /> المبلغ يختلف عن المطلوب، وأؤكد أنه الواصل
          </label>
        )}
        <label className="tr-check">
          <input type="checkbox" checked={approveNow} onChange={(e) => setApproveNow(e.currentTarget.checked)} /> اعتمد الإعلان وانشره الآن (راجعته)
        </label>
        <div className="tr-row">
          <button className="btn ghost" onClick={onClose}>
            إلغاء
          </button>
          <button
            className="btn ok"
            disabled={!valid || act.isPending}
            onClick={() =>
              act.mutate(
                {
                  id: order.id,
                  action: "confirm",
                  body: { receivedSar: received / 100, transferDate: date, bankRef: ref.trim() || null, approveNow, acceptDifferentAmount: differs && differentOk },
                },
                { onSuccess: onClose },
              )
            }
          >
            {act.isPending ? "يؤكد…" : "أكّد السداد"}
          </button>
        </div>
        <p className="note">
          {approveNow ? "يبدأ ظهور الإعلان فورًا ويصل المعلن بريد بذلك." : "ينتقل الإعلان إلى «طلبات المعلنين» للمراجعة، ويصل المعلن بريد باستلام دفعته."} كل تأكيد يُسجَّل باسمك.
        </p>
      </div>
    </div>
  );
}

function OrderCard({
  o,
  bankReady,
  board,
  onSend,
  onConfirm,
}: {
  o: AwaitingOrder;
  bankReady: boolean;
  board: AccountingBoard | null | undefined;
  onSend: () => void;
  onConfirm: () => void;
}) {
  const act = useTransferAction();
  const [cancelling, setCancelling] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);
  const pill = o.stage === "receipt" ? "grn" : o.stage === "sent" ? "blu" : "zst";
  const wa = whatsappHref(o.advertiserPhone, o.transferText);
  return (
    <div className="tr-order" data-testid={`awaiting-${o.id}`}>
      <div className="thumb">
        <OrderImg src={o.imageUrl} fallback={o.advertiserName} />
      </div>
      <div>
        <div className="tr-head">
          <span className="t">{o.title}</span>
          <span className={`pill ${pill}`}>{TRANSFER_STAGE_LABELS[o.stage]}</span>
          <InvoiceChip invoice={o.invoice} />
        </div>
        <div className="tr-meta">
          <span>
            {o.contactName || o.advertiserName}
            {o.advertiserCompany && o.advertiserCompany !== (o.contactName || o.advertiserName) ? ` · ${o.advertiserCompany}` : ""}
          </span>
          {o.advertiserPhone && <span className="num">{localPhone(o.advertiserPhone)}</span>}
          {o.advertiserEmail && <span className="num">{o.advertiserEmail}</span>}
        </div>
        <div className="tr-meta">
          <span>
            {SABQ_AD_PLACEMENT_LABELS[o.placement]}
            {o.packageName ? ` · ${o.packageName.replace(/^باقة\s+/, "")}` : ""}
          </span>
          <b>
            <span className="num">{sar(o.totalHalalas)}</span> ر.س
          </b>
          <span>{since(o.createdAt)}</span>
          <span className="num">{o.orderNumber}</span>
          <a href={o.destinationUrl} target="_blank" rel="noopener noreferrer nofollow">
            رابط المعلن
          </a>
        </div>
        <div className="tr-trail">
          {o.tapFailed && <span>حاول الدفع الإلكتروني{o.attempts > 1 ? ` ${o.attempts} مرات` : ""} وتعطل{o.attempts > 1 ? " (جُمعت في طلب واحد)" : ""}</span>}
          {!o.tapFailed && o.method === "tap" && <span>لم يكمل الدفع الإلكتروني</span>}
          {!o.tapFailed && o.attempts > 1 && <span>أرسل الطلب {o.attempts} مرات (جُمعت في طلب واحد)</span>}
          {o.transferSentAt && <span>أُرسلت البيانات {since(o.transferSentAt)}{o.transferSentCount > 1 ? ` (${o.transferSentCount} مرات)` : ""}</span>}
          {o.receiptAt && (
            <span>
              رفع المعلن إيصالًا {since(o.receiptAt)} ·{" "}
              <a href={apiUrl(`/api/sabq-ads/awaiting/${o.id}/receipt`)} target="_blank" rel="noopener noreferrer" style={{ color: "var(--link)" }}>
                اعرض
              </a>
            </span>
          )}
        </div>
      </div>
      <div className="tr-acts">
        {cancelling ? (
          <>
            <span className="d" style={{ alignSelf: "center" }}>
              إلغاء الطلب نهائيًا؟
            </span>
            <button className="btn sm ghost" disabled={act.isPending} onClick={() => act.mutate({ id: o.id, action: "cancel" })}>
              نعم، ألغِه
            </button>
            <button className="btn sm sec" onClick={() => setCancelling(false)}>
              تراجع
            </button>
          </>
        ) : (
          <>
            {o.stage === "new" ? (
              <button className="btn sm" disabled={!bankReady} title={bankReady ? undefined : "اكتب بيانات الحساب في «إعدادات الدفع»"} onClick={onSend}>
                أرسل بيانات التحويل
              </button>
            ) : (
              <button className="btn sm ok" onClick={onConfirm}>
                تأكيد السداد
              </button>
            )}
            {o.stage === "sent" && (
              <button className="btn sm sec" disabled={!bankReady} onClick={onSend}>
                أعد الإرسال
              </button>
            )}
            {o.stage === "new" && wa && (
              <a className="btn sm sec" style={{ display: "inline-flex", alignItems: "center" }} href={wa} target="_blank" rel="noopener noreferrer">
                واتساب
              </a>
            )}
            {o.stage === "new" && (
              <button className="btn sm ghost" onClick={onConfirm}>
                وصل التحويل
              </button>
            )}
            <button className="btn sm ghost" onClick={() => setShowInvoice(true)}>
              بيانات الفاتورة
            </button>
            <button className="btn sm ghost" onClick={() => setCancelling(true)}>
              إلغاء
            </button>
          </>
        )}
      </div>
      <AccountingOrderBlock adId={o.id} createdAt={o.createdAt} board={board} />
      {showInvoice && <InvoiceSheet adId={o.id} title={o.title} onClose={() => setShowInvoice(false)} />}
    </div>
  );
}

export function AwaitingTab({ go }: { go: (t: "payment") => void }) {
  const { data, isLoading, isError } = useAwaiting();
  const [filter, setFilter] = useState<"all" | TransferStage>("all");
  const [sending, setSending] = useState<AwaitingOrder | null>(null);
  const [confirming, setConfirming] = useState<AwaitingOrder | null>(null);
  const { data: board } = useAccountingBoard();
  if (isLoading) return <div className="empty">يحمّل…</div>;
  if (isError || !data) return <div className="empty">تعذر تحميل الطلبات. حدّث الصفحة.</div>;
  const orders = Array.isArray(data.orders) ? data.orders : [];
  const count = (s: TransferStage) => orders.filter((o) => o.stage === s).length;
  const shown = filter === "all" ? orders : orders.filter((o) => o.stage === filter);
  const oldest = orders.reduce<string | null>((m, o) => (!m || o.createdAt < m ? o.createdAt : m), null);
  return (
    <>
      <TransferStyle />
      <AccountingStyle />
      <div className="say" style={{ marginTop: 4 }}>
        <img src={LAFET_IMG} alt="" />
        <div>
          {orders.length === 0 ? (
            <>لا طلبات تنتظر السداد. أي طلب يصل من «أعلن معنا» أنبهكم به فورًا.</>
          ) : (
            <>
              <b>
                {orders.length === 1 ? "طلب واحد ينتظر" : `${orders.length} طلبات تنتظر`} تواصلكم.
              </b>{" "}
              {oldest ? `أقدمها ${since(oldest)}.` : ""} أرسلت تنبيهًا لفريق الإعلانات عند وصول كل طلب.
            </>
          )}
        </div>
      </div>
      {!data.bankReady && (
        <div className="empty" style={{ marginTop: 12, textAlign: "start" }}>
          لم تُكتب بيانات الحساب البنكي بعد، فلا يمكن إرسالها للمعلنين.{" "}
          <button className="btn sm sec" onClick={() => go("payment")}>
            افتح إعدادات الدفع
          </button>
        </div>
      )}
      <AccountantSays board={board} />
      <PaidInvoicesSection board={board} />
      {orders.length > 0 && (
        <div className="tr-seg" role="tablist" aria-label="تصفية الطلبات">
          {(
            [
              ["all", `الكل ${orders.length}`],
              ["new", `جديد ${count("new")}`],
              ["sent", `أُرسلت البيانات ${count("sent")}`],
              ["receipt", `وصل إيصال ${count("receipt")}`],
            ] as const
          ).map(([k, label]) => (
            <button key={k} className={`chip${filter === k ? " on" : ""}`} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="tr-list">
        {shown.map((o) => (
          <OrderCard key={o.id} o={o} bankReady={data.bankReady} board={board} onSend={() => setSending(o)} onConfirm={() => setConfirming(o)} />
        ))}
      </div>
      {orders.length > 0 && shown.length === 0 && <div className="empty">لا طلبات في هذا القسم.</div>}
      <p className="note">بعد تأكيد السداد ينتقل الإعلان إلى «طلبات المعلنين» للمراجعة، ويصدر للمعلن إيصال في حسابه.</p>
      {sending && <SendSheet order={sending} onClose={() => setSending(null)} />}
      {confirming && <ConfirmSheet order={confirming} onClose={() => setConfirming(null)} />}
    </>
  );
}

type SettingsResponse = { settings: SabqAdsPaymentSettings; tapConfigured: boolean };

export function PaymentSettingsTab() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isLoading, isError } = useQuery<SettingsResponse | null>({ queryKey: ["/api/sabq-ads/payment-settings"], retry: false });
  const [form, setForm] = useState<SabqAdsPaymentSettings | null>(null);
  const s = form ?? data?.settings ?? null;
  const save = useMutation({
    mutationFn: (v: SabqAdsPaymentSettings) => apiRequest<SettingsResponse>("/api/sabq-ads/payment-settings", { method: "PUT", body: JSON.stringify(v) }),
    onSuccess: (r) => {
      qc.setQueryData(["/api/sabq-ads/payment-settings"], r);
      qc.invalidateQueries({ queryKey: AWAITING_KEY });
      setForm(null);
      toast({ title: "حُفظت إعدادات الدفع" });
    },
    onError: (e: Error) => toast({ title: "تعذر الحفظ", description: e.message, variant: "destructive" }),
  });
  if (isLoading) return <div className="empty">يحمّل…</div>;
  if (isError || !data || !s) return <div className="empty">إعدادات الدفع للإدارة فقط.</div>;
  const set = (patch: Partial<SabqAdsPaymentSettings>) => setForm({ ...s, ...patch });
  const setBank = (patch: Partial<SabqAdsPaymentSettings["bank"]>) => setForm({ ...s, bank: { ...s.bank, ...patch } });
  const ibanOk = !s.bank.iban || isValidSaudiIban(s.bank.iban);
  return (
    <>
      <TransferStyle />
      <AccountingStyle />
      <div className="tr-grid">
        <div className="tr-card">
          <h3>طرق الدفع</h3>
          <div className="tr-switch">
            <button type="button" className="tr-tog" role="switch" aria-checked={!s.tapEnabled} aria-label="تحويل بنكي" disabled />
            <div style={{ flex: 1 }}>
              <b>تحويل بنكي بعد التواصل</b>
              <div className="d">المعلن يرسل طلبه، والفريق يرسل البيانات ويؤكد السداد. يعمل دائمًا حين يكون الدفع الإلكتروني متوقفًا.</div>
            </div>
          </div>
          <div className="tr-switch">
            <button
              type="button"
              className="tr-tog"
              role="switch"
              aria-checked={s.tapEnabled}
              aria-label="دفع إلكتروني"
              disabled={!data.tapConfigured && !s.tapEnabled}
              onClick={() => set({ tapEnabled: !s.tapEnabled })}
            />
            <div style={{ flex: 1 }}>
              <b>دفع إلكتروني (مدى، Apple Pay، بطاقة)</b>
              <div className="d">{data.tapConfigured ? "حساب Tap مضبوط. فعّله ليدفع المعلن مباشرة بدل التحويل." : "غير متاح: حساب Tap غير مضبوط على الخادم."}</div>
            </div>
            {!data.tapConfigured && <span className="pill amb">معطّل</span>}
          </div>
        </div>
        <div className="tr-card">
          <h3>بيانات الحساب البنكي</h3>
          <label className="tr-lbl" htmlFor="ps-ben">
            اسم المستفيد
          </label>
          <input id="ps-ben" className="in" maxLength={160} value={s.bank.beneficiary} onChange={(e) => setBank({ beneficiary: e.currentTarget.value })} placeholder="كما في عقد الحساب" />
          <label className="tr-lbl" htmlFor="ps-bank">
            البنك
          </label>
          <input id="ps-bank" className="in" maxLength={120} value={s.bank.bankName} onChange={(e) => setBank({ bankName: e.currentTarget.value })} placeholder="اسم البنك" />
          <label className="tr-lbl" htmlFor="ps-iban">
            الآيبان
          </label>
          <input
            id="ps-iban"
            className="in num"
            maxLength={40}
            value={s.bank.iban}
            onChange={(e) => setBank({ iban: e.currentTarget.value })}
            onBlur={(e) => setBank({ iban: formatIban(normalizeIban(e.currentTarget.value)) })}
            placeholder="SA…"
            style={{ textAlign: "right" }}
          />
          {!ibanOk && <p className="tr-err">الآيبان غير صحيح. يبدأ بـ SA ويتكون من 24 خانة.</p>}
          <label className="tr-lbl" htmlFor="ps-alert">
            بريد ينبَّه عند كل طلب جديد (اختياري)
          </label>
          <input id="ps-alert" className="in num" maxLength={200} value={s.alertEmail} onChange={(e) => set({ alertEmail: e.currentTarget.value })} placeholder="ads@…" style={{ textAlign: "right" }} />
          <div className="tr-row" style={{ justifyContent: "flex-start" }}>
            <button className="btn" disabled={!form || save.isPending || !ibanOk} onClick={() => form && save.mutate({ ...form, bank: { ...form.bank, iban: normalizeIban(form.bank.iban) } })}>
              {save.isPending ? "يحفظ…" : "احفظ"}
            </button>
          </div>
        </div>
      </div>
      <AccountingSettingsSection />
    </>
  );
}
