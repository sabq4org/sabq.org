/**
 * «محاسب سبق» في /dashboard/ads: مستندات البوت المحاسبي داخل «بانتظار السداد»، وقسم «تم السداد»،
 * وإعداداته في «إعدادات الدفع».
 * النموذج المعتمد: https://claude.ai/artifact/62DQJLF7SwQHqAcQscsgwp (الشاشات ١–٣).
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiRequest, apiUrl } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  ACCOUNTANT_BOT,
  ACCOUNTING_DOC_LABELS,
  isAccountantLate,
  type AccountingDocView,
  type AccountingOrderState,
  type AccountingSettingsSave,
  type AccountingSettingsView,
} from "@shared/sabqAdsAccounting";

export const BEA_IMG = `/desk-assets/mascots/${ACCOUNTANT_BOT.mascot}.webp`;
export const ACCOUNTING_BOARD_KEY = ["/api/sabq-ads/accounting/board"];
const SETTINGS_KEY = ["/api/sabq-ads/accounting/settings"];

export interface PaidAwaitingInvoice {
  adId: string;
  orderNumber: string;
  title: string;
  advertiserName: string;
  advertiserCompany: string | null;
  totalHalalas: number;
  paidAt: string | null;
  state: AccountingOrderState;
}

export interface AccountingBoard {
  enabled: boolean;
  botName: string | null;
  autoSendQuote: boolean;
  autoSendInvoice: boolean;
  states: Record<string, AccountingOrderState>;
  paid: PaidAwaitingInvoice[];
}

export function useAccountingBoard() {
  return useQuery<AccountingBoard | null>({ queryKey: ACCOUNTING_BOARD_KEY, refetchInterval: 60_000, retry: false });
}

export function AccountingStyle() {
  return (
    <style>{`
.sabq-ads{--gold:#C99A06;--goldInk:#7A5B00;--goldBg:#FFF6D6}
.sabq-ads .pill.gld{background:var(--goldBg);color:var(--goldInk)}
.sabq-ads .acc-row{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:18px;border-top:1px solid var(--line);padding-top:14px;margin-top:2px}
@media(max-width:900px){.sabq-ads .acc-row{grid-template-columns:minmax(0,1fr)}}
.sabq-ads .acc-doc{display:flex;flex-wrap:wrap;gap:12px 14px;align-items:center;background:linear-gradient(120deg,#FFF9E6,#F3F7FF);border-radius:18px;padding:14px 16px;margin-top:8px}
.sabq-ads .acc-doc.past{background:#F7F9FB}
.sabq-ads .acc-doc .pdf{width:46px;height:56px;border-radius:10px;background:#fff;display:grid;place-items:center;font-size:11px;font-weight:700;color:#B42318;box-shadow:0 1px 3px rgba(27,43,58,.1);flex:none}
.sabq-ads .acc-doc.past .pdf{color:var(--ink2)}
.sabq-ads .acc-doc .g{flex:1;min-width:160px}
.sabq-ads .acc-doc .num{white-space:nowrap}
.sabq-ads .acc-doc .d{font-size:12.5px;color:var(--ink2)}
.sabq-ads .acc-doc .acts{display:flex;flex-wrap:wrap;gap:8px}
.sabq-ads .acc-wait{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:8px}
.sabq-ads .acc-wait img{width:46px;height:46px}
.sabq-ads .acc-h{font-size:14px;margin:0 0 10px}
.sabq-ads .acc-trail{list-style:none;margin:0;padding:0}
.sabq-ads .acc-trail li{display:flex;gap:12px;padding:0 0 14px;position:relative}
.sabq-ads .acc-trail li::before{content:"";position:absolute;right:13px;top:28px;bottom:0;width:2px;background:var(--line)}
.sabq-ads .acc-trail li:last-child::before{display:none}
.sabq-ads .acc-trail i{font-style:normal;width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:700;flex:none;background:#EEF2F6;color:var(--ink2);z-index:1}
.sabq-ads .acc-trail li.done i{background:var(--green);color:#fff}
.sabq-ads .acc-trail li.now i{background:var(--blue);color:#fff;box-shadow:0 0 0 6px rgba(30,155,230,.16)}
.sabq-ads .acc-trail li.bot i{background:var(--gold);color:#fff}
.sabq-ads .acc-trail b{display:block;font-size:14px}
.sabq-ads .acc-trail small{color:var(--ink2);font-size:12.5px}
.sabq-ads .bea{display:flex;align-items:flex-end;gap:10px}
.sabq-ads .bea img{width:72px;height:72px;flex:none;animation:acc-hop 3.4s ease-in-out infinite;transform-origin:50% 100%}
.sabq-ads .bea.busy img,.sabq-ads .acc-wait.busy img{animation:acc-wig 1.2s ease-in-out infinite}
.sabq-ads .bea .bub{background:#fff;border-radius:18px 18px 4px 18px;padding:10px 14px;font-size:13.5px;box-shadow:0 2px 10px rgba(27,43,58,.08);max-width:420px}
.sabq-ads .bea .bub b{color:var(--goldInk)}
@keyframes acc-hop{0%,62%,100%{transform:translateY(0) scale(1)}68%{transform:translateY(0) scale(1.06,.92)}76%{transform:translateY(-9px) scale(.96,1.05)}84%{transform:translateY(0) scale(1.03,.97)}}
@keyframes acc-wig{0%,100%{transform:rotate(0)}25%{transform:rotate(-5deg)}75%{transform:rotate(5deg)}}
@media (prefers-reduced-motion:reduce){.sabq-ads .bea img,.sabq-ads .acc-wait img{animation:none!important}}
.sabq-ads .acc-paid{background:#fff;border-radius:20px;padding:16px 18px;box-shadow:0 1px 3px rgba(27,43,58,.06);display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:18px}
@media(max-width:900px){.sabq-ads .acc-paid{grid-template-columns:minmax(0,1fr)}}
.sabq-ads .acc-sec{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between;margin:6px 0 12px}
.sabq-ads .acc-sec h3{margin:0;font-size:18px}
.sabq-ads .acc-grp{background:#fff;border-radius:22px;box-shadow:0 1px 3px rgba(27,43,58,.06);overflow:hidden}
.sabq-ads .acc-grp .r{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:15px 20px;border-top:1px solid var(--line)}
.sabq-ads .acc-grp .r:first-child{border-top:0}
.sabq-ads .acc-grp .t{flex:1;min-width:180px}
.sabq-ads .acc-grp .t b{display:block;font-size:14.5px}
.sabq-ads .acc-grp .t small{color:var(--ink2);font-size:12.5px}
.sabq-ads .acc-grp .field{display:flex;gap:8px;align-items:center;width:100%}
.sabq-ads .acc-grp .field .in{flex:1;direction:ltr;text-align:left}
.sabq-ads .acc-grp select.in{direction:rtl;text-align:right}
.sabq-ads .acc-secret{flex:1;background:var(--bg);border-radius:14px;padding:10px 14px;font-family:ui-monospace,monospace;font-size:12.5px;direction:ltr;text-align:left;color:var(--ink2);word-break:break-all}
.sabq-ads .acc-two{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:18px;align-items:start}
@media(max-width:900px){.sabq-ads .acc-two{grid-template-columns:minmax(0,1fr)}}
.sabq-ads .acc-sub{font-size:15px;margin:22px 4px 10px}
.sabq-ads .acc-log .r{padding:11px 20px;font-size:13px}
`}</style>
  );
}

const sar = (h: number) => (h / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** «اليوم 08:41» أو «12-13 08:41» بتوقيت الرياض وأرقام لاتينية. */
function when(isoStr: string | null): string {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  const day = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
  const time = d.toLocaleTimeString("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit" });
  const today = day(new Date());
  if (day(d) === today) return `اليوم ${time}`;
  if (day(new Date(Date.now() - 86_400_000)) === day(d)) return `أمس ${time}`;
  return `${day(d).slice(5)} ${time}`;
}

function useDocSend() {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (doc: AccountingDocView) => apiRequest(`/api/sabq-ads/accounting/docs/${doc.id}/send`, { method: "POST", body: "{}" }),
    onSuccess: (_r, doc) => {
      qc.invalidateQueries({ queryKey: ACCOUNTING_BOARD_KEY });
      qc.invalidateQueries({ queryKey: ["/api/sabq-ads/awaiting"] });
      toast({ title: doc.kind === "quote" ? "وصل عرض السعر لبريد المعلن وبوابته" : "وصلت الفاتورة لبريد المعلن وبوابته" });
    },
    onError: (e: Error) => toast({ title: "تعذر الإرسال", description: e.message, variant: "destructive" }),
  });
}

function useRenotify() {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (adId: string) =>
      apiRequest<{ ok: boolean; email: boolean; webhook: number | null }>(`/api/sabq-ads/accounting/orders/${adId}/renotify`, { method: "POST", body: "{}" }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ACCOUNTING_BOARD_KEY });
      const via = [r.email ? "البريد" : null, r.webhook ? `الويب هوك (${r.webhook})` : null].filter(Boolean).join(" و");
      toast(via ? { title: `نُبّه ${ACCOUNTANT_BOT.name} عبر ${via}` } : { title: "لم يصل التنبيه", description: "تحقق من بريد البوت ورابط الويب هوك في «إعدادات الدفع».", variant: "destructive" });
    },
    onError: (e: Error) => toast({ title: "تعذر التنبيه", description: e.message, variant: "destructive" }),
  });
}

function DocStrip({ doc, note, sendLabel, sendable = true }: { doc: AccountingDocView; note: string; sendLabel: string; sendable?: boolean }) {
  const send = useDocSend();
  const past = doc.status === "sent" || !sendable;
  return (
    <div className={`acc-doc${past ? " past" : ""}`} data-testid={`acc-doc-${doc.id}`}>
      <div className="pdf">PDF</div>
      <div className="g">
        <b>
          {ACCOUNTING_DOC_LABELS[doc.kind]} <span className="num">{doc.number}</span>
        </b>
        <div className="d">
          <span className="num">{sar(doc.totalHalalas)}</span> ر.س · {doc.status === "sent" ? `أُرسل ${when(doc.sentAt)}${doc.sentAuto ? " تلقائيًا" : ""}` : note}
        </div>
      </div>
      <div className="acts">
        <a className="btn sm ghost" style={{ display: "inline-flex", alignItems: "center" }} href={apiUrl(`/api/sabq-ads/accounting/docs/${doc.id}/file`)} target="_blank" rel="noopener noreferrer">
          معاينة
        </a>
        {doc.status === "sent" ? (
          <span className="pill grn" style={{ alignSelf: "center" }}>
            وصل المعلن
          </span>
        ) : !sendable ? (
          <span className="pill amb" style={{ alignSelf: "center" }}>
            لم يُرسل
          </span>
        ) : (
          <button className="btn sm" disabled={send.isPending} onClick={() => send.mutate(doc)}>
            {send.isPending ? "يرسل…" : sendLabel}
          </button>
        )}
      </div>
    </div>
  );
}

function Waiting({ adId, notifiedAt, what }: { adId: string; notifiedAt: string | null; what: string }) {
  const renotify = useRenotify();
  const late = isAccountantLate(notifiedAt, false);
  return (
    <div className={`acc-wait${late ? "" : " busy"}`}>
      {late ? (
        <span className="pill amb">
          لم يصل رد البوت خلال <span className="num">30</span> دقيقة
        </span>
      ) : (
        <>
          <img src={BEA_IMG} alt="" width={46} height={46} />
          <span className="pill gld">{notifiedAt ? `${ACCOUNTANT_BOT.name} يجهّز ${what}…` : `لم يُنبَّه ${ACCOUNTANT_BOT.name} بهذا الطلب بعد`}</span>
        </>
      )}
      {(late || !notifiedAt) && (
        <button className="btn sm sec" disabled={renotify.isPending} onClick={() => renotify.mutate(adId)}>
          {renotify.isPending ? "ينبّه…" : "أعد تنبيهه"}
        </button>
      )}
    </div>
  );
}

type Step = { cls: "done" | "now" | "bot" | ""; title: string; sub: string };

function Trail({ steps }: { steps: Step[] }) {
  return (
    <ol className="acc-trail">
      {steps.map((s, i) => (
        <li key={i} className={s.cls}>
          <i>{s.cls === "done" ? "✓" : s.cls === "bot" ? "م" : i + 1}</i>
          <div>
            <b>{s.title}</b>
            <small>{s.sub}</small>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** داخل بطاقة طلب «بانتظار السداد»: عرض السعر ومسار الطلب. */
export function AccountingOrderBlock({ adId, createdAt, board }: { adId: string; createdAt: string; board: AccountingBoard | null | undefined }) {
  if (!board?.enabled) return null;
  const st = board.states?.[adId];
  if (!st) return null;
  const q = st.quote;
  const steps: Step[] = [
    { cls: "done", title: "وصل الطلب مع الشهادة والعنوان", sub: when(createdAt) },
    q
      ? { cls: "bot", title: `${ACCOUNTANT_BOT.name} سجّل العميل وجهّز عرض السعر`, sub: when(q.createdAt) }
      : { cls: "now", title: `${ACCOUNTANT_BOT.name} يجهّز عرض السعر`, sub: st.notifiedAt ? `نُبّه ${when(st.notifiedAt)}` : "لم يُنبَّه بعد" },
    q?.status === "sent"
      ? { cls: "done", title: "أُرسل عرض السعر للمعلن", sub: `${when(q.sentAt)}${q.sentAuto ? " · تلقائيًا" : ""}` }
      : { cls: q ? "now" : "", title: "إرسال عرض السعر للمعلن", sub: q ? (board.autoSendQuote ? "يُرسل تلقائيًا" : "ينتظر ضغطتكم") : "بعد أن يجهّزه البوت" },
    { cls: "", title: "تأكيد السداد", sub: "بعد وصول التحويل" },
    { cls: "", title: "الفاتورة الضريبية", sub: `يجهّزها ${ACCOUNTANT_BOT.name} تلقائيًا` },
  ];
  return (
    <div className="acc-row" data-testid={`acc-order-${adId}`}>
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <h4 className="acc-h" style={{ margin: 0, flex: 1 }}>
            عرض السعر
          </h4>
          <span className="pill gld">مع {ACCOUNTANT_BOT.name}</span>
        </div>
        {q ? (
          <DocStrip doc={q} note="صادر من نظامكم المحاسبي" sendLabel="أرسل عرض السعر للمعلن" />
        ) : (
          <Waiting adId={adId} notifiedAt={st.notifiedAt} what="عرض السعر" />
        )}
        {q && q.status !== "sent" && <p className="note">يصل المعلن بالبريد مع بيانات التحويل البنكي، ويظهر في بوابته تحت «الإيصالات».</p>}
      </div>
      <div>
        <h4 className="acc-h">مسار الطلب</h4>
        <Trail steps={steps} />
      </div>
    </div>
  );
}

/** فقاعة البوت أعلى «بانتظار السداد». */
export function AccountantSays({ board }: { board: AccountingBoard | null | undefined }) {
  if (!board?.enabled) return null;
  const states = Object.values(board.states ?? {});
  const readyQuotes = states.filter((s) => s.quote?.status === "ready").length;
  const readyInvoices = (board.paid ?? []).filter((p) => p.state.invoice?.status === "ready").length;
  const preparing = states.filter((s) => !s.quote && s.notifiedAt).length + (board.paid ?? []).filter((p) => !p.state.invoice).length;
  const parts: string[] = [];
  if (readyQuotes) parts.push(readyQuotes === 1 ? "عرض سعر جاهز" : `${readyQuotes} عروض أسعار جاهزة`);
  if (readyInvoices) parts.push(readyInvoices === 1 ? "فاتورة جاهزة" : `${readyInvoices} فواتير جاهزة`);
  return (
    <div className={`bea${preparing && !parts.length ? " busy" : ""}`} style={{ margin: "12px 0" }}>
      <img src={BEA_IMG} alt={ACCOUNTANT_BOT.name} width={72} height={72} />
      <div className="bub">
        {parts.length ? (
          <>
            جهّزت <b>{parts.join(" و")}</b>. راجعها وأرسلها متى ما شئت.
          </>
        ) : preparing ? (
          <>أجهّز المستندات الآن، وأرفعها هنا فور صدورها من نظامكم.</>
        ) : (
          <>كل المستندات أُرسلت. أي طلب جديد أجهّز عرض سعره، وبعد تأكيد السداد أجهّز الفاتورة.</>
        )}
      </div>
    </div>
  );
}

/** «تم السداد»: طلبات مدفوعة تنتظر الفاتورة أو إرسالها. */
export function PaidInvoicesSection({ board }: { board: AccountingBoard | null | undefined }) {
  const paid = Array.isArray(board?.paid) ? board!.paid : [];
  if (!paid.length) return null;
  return (
    <section style={{ marginBottom: 18 }} aria-label="تم السداد">
      <div className="acc-sec">
        <h3>
          تم السداد · <span className="num">{paid.length}</span>
        </h3>
        <span className="note" style={{ margin: 0 }}>
          بعد «تأكيد السداد» ينبّه سبق {ACCOUNTANT_BOT.name} فورًا ليصدر الفاتورة.
        </span>
      </div>
      <div className="tr-list">
        {paid.map((p) => {
          const inv = p.state.invoice;
          const q = p.state.quote;
          const steps: Step[] = [
            ...(q?.status === "sent" ? [{ cls: "done" as const, title: "عرض السعر أُرسل للمعلن", sub: when(q.sentAt) }] : []),
            { cls: "done", title: "أكدتم السداد", sub: `${sar(p.totalHalalas)} ر.س · ${when(p.paidAt)}` },
            inv
              ? { cls: "bot", title: `${ACCOUNTANT_BOT.name} أصدر الفاتورة`, sub: when(inv.createdAt) }
              : { cls: "now", title: `${ACCOUNTANT_BOT.name} يصدر الفاتورة`, sub: p.state.notifiedAt ? `نُبّه ${when(p.state.notifiedAt)}` : "لم يُنبَّه بعد" },
            { cls: inv ? "now" : "", title: "إرسال الفاتورة للمعلن", sub: inv ? (board?.autoSendInvoice ? "يُرسل تلقائيًا" : "ينتظر ضغطتكم") : "بعد صدورها" },
            { cls: "", title: "يبدأ الإعلان", sub: "من تاريخ البدء الذي اختاره المعلن" },
          ];
          return (
            <div className="acc-paid" key={p.adId} data-testid={`acc-paid-${p.adId}`}>
              <div>
                <div className="tr-head" style={{ marginBottom: 6 }}>
                  <span className="t" style={{ flex: 1 }}>
                    {p.advertiserCompany || p.advertiserName}
                  </span>
                  <span className="pill grn">
                    مسدد · <span className="num">{sar(p.totalHalalas)}</span> ر.س
                  </span>
                </div>
                <div className="tr-meta">
                  <span>{p.title}</span>
                  <span className="num">{p.orderNumber}</span>
                </div>
                {inv ? (
                  <DocStrip doc={inv} note="صادرة من نظامكم المحاسبي" sendLabel="أرسل الفاتورة للمعلن" />
                ) : (
                  <Waiting adId={p.adId} notifiedAt={p.state.notifiedAt} what="الفاتورة" />
                )}
                {q && <DocStrip doc={q} note="لم يُرسل قبل السداد" sendLabel="" sendable={false} />}
              </div>
              <div>
                <h4 className="acc-h">مسار الطلب</h4>
                <Trail steps={steps} />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// ─── الإعدادات (للإدارة) ───

type ActivityRow = { at: string; op: string | null; outcome: string; status: number | null };
type SettingsResponse = {
  settings: AccountingSettingsView;
  bots: Array<{ userId: string; name: string; disabled: boolean }>;
  activity: ActivityRow[];
};

function opLabel(op: string | null): { pill: string; cls: string; text: string } {
  if (!op) return { pill: "عملية", cls: "blu", text: "عملية عبر الموصل" };
  if (op.startsWith("POST") && op.includes("/documents")) return { pill: "رفع", cls: "gld", text: "رفع مستندًا لطلب" };
  if (op.includes("/queue")) return { pill: "قرأ", cls: "blu", text: "قائمة الطلبات التي تنتظره" };
  if (op.includes("/orders/")) return { pill: "قرأ", cls: "blu", text: "بيانات طلب وملفاته" };
  return { pill: "عملية", cls: "blu", text: op };
}

function Toggle({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <button type="button" className="tr-tog" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} />;
}

export function AccountingSettingsSection() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data, isLoading, isError } = useQuery<SettingsResponse | null>({ queryKey: SETTINGS_KEY, retry: false });
  const [form, setForm] = useState<AccountingSettingsSave | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const saved = data?.settings;
  const s: AccountingSettingsSave | null =
    form ??
    (saved
      ? {
          enabled: saved.enabled,
          botUserId: saved.botUserId,
          botEmail: saved.botEmail,
          emailAlerts: saved.emailAlerts,
          webhookUrl: saved.webhookUrl,
          autoSendQuote: saved.autoSendQuote,
          autoSendInvoice: saved.autoSendInvoice,
        }
      : null);
  const save = useMutation({
    mutationFn: (v: AccountingSettingsSave) => apiRequest<{ settings: AccountingSettingsView }>("/api/sabq-ads/accounting/settings", { method: "PUT", body: JSON.stringify(v) }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: SETTINGS_KEY });
      qc.invalidateQueries({ queryKey: ACCOUNTING_BOARD_KEY });
      setForm(null);
      toast({ title: v.enabled ? `حُفظت إعدادات ${ACCOUNTANT_BOT.name}` : `${ACCOUNTANT_BOT.name} متوقف` });
    },
    onError: (e: Error) => toast({ title: "تعذر الحفظ", description: e.message, variant: "destructive" }),
  });
  const rotate = useMutation({
    mutationFn: () => apiRequest<{ key: string }>("/api/sabq-ads/accounting/webhook-key", { method: "POST", body: "{}" }),
    onSuccess: (r) => {
      setNewKey(r.key);
      qc.invalidateQueries({ queryKey: SETTINGS_KEY });
    },
    onError: (e: Error) => toast({ title: "تعذر إنشاء المفتاح", description: e.message, variant: "destructive" }),
  });
  const test = useMutation({
    mutationFn: () => apiRequest<{ email: boolean; webhook: number | null }>("/api/sabq-ads/accounting/webhook-test", { method: "POST", body: "{}" }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: SETTINGS_KEY });
      const ok = r.webhook !== null && r.webhook >= 200 && r.webhook < 300;
      toast(
        r.webhook === null
          ? { title: r.email ? "أُرسل بريد تجريبي للبوت" : "لم يُرسل شيء", description: "لا رابط ويب هوك محفوظ." }
          : ok
            ? { title: `أُرسل حدث تجريبي… ردّ نظامكم ${r.webhook}` }
            : { title: `ردّ نظامكم ${r.webhook || "بلا رد"}`, description: "تحقق من الرابط والمفتاح السري.", variant: "destructive" },
      );
    },
    onError: (e: Error) => toast({ title: "تعذرت التجربة", description: e.message, variant: "destructive" }),
  });

  if (isLoading) return null;
  if (isError || !data || !s || !saved) return null;
  const set = (patch: Partial<AccountingSettingsSave>) => setForm({ ...s, ...patch });
  const bots = Array.isArray(data.bots) ? data.bots : [];
  const activity = Array.isArray(data.activity) ? data.activity : [];
  const bot = bots.find((b) => b.userId === s.botUserId);
  const dirty = form !== null;
  const webhookDirty = s.webhookUrl !== saved.webhookUrl;
  const say = !saved.enabled
    ? "اختر حسابي من «صلاحيات البوتات» وفعّلني. أشوف طلبات الإعلان وملفاتها فقط، ولا أرسل للمعلن إلا بإذنكم."
    : "أنا متصل. أشوف طلبات الإعلان وملفاتها فقط، ولا أرسل للمعلن إلا بإذنكم.";

  return (
    <section style={{ marginTop: 26 }} aria-label={ACCOUNTANT_BOT.name}>
      <div className="acc-sec">
        <div>
          <div className="note" style={{ margin: 0 }}>
            إعدادات الدفع
          </div>
          <h3>{ACCOUNTANT_BOT.name}</h3>
        </div>
        <div className="bea">
          <div className="bub">{say}</div>
          <img src={BEA_IMG} alt={ACCOUNTANT_BOT.name} width={72} height={72} />
        </div>
      </div>
      <div className="acc-two">
        <div>
          <div className="acc-grp">
            <div className="r">
              <div className="t">
                <b>الحساب</b>
                <small>بوت من صفحة «صلاحيات البوتات». لا تعطه دور محرر: يكفيه ما يمنحه هذا القسم.</small>
              </div>
              {saved.enabled ? <span className="pill grn">يعمل</span> : <span className="pill amb">متوقف</span>}
              <div className="field">
                <select className="in" aria-label="حساب البوت" value={s.botUserId ?? ""} onChange={(e) => set({ botUserId: e.currentTarget.value || null })}>
                  <option value="">اختر البوت…</option>
                  {bots.map((b) => (
                    <option key={b.userId} value={b.userId}>
                      {b.name}
                      {b.disabled ? " (موقوف)" : ""}
                    </option>
                  ))}
                </select>
              </div>
              {bot?.disabled && <p className="tr-err">هذا البوت موقوف في «صلاحيات البوتات»، فلن يصل للموصل.</p>}
              {!bots.length && <p className="tr-err">لا بوتات مسجلة. أنشئ بوت «{ACCOUNTANT_BOT.name}» من «صلاحيات البوتات» أولًا.</p>}
            </div>
            <div className="r">
              <div className="t">
                <b>ما يقدر يقرأه</b>
                <small>
                  طلبات الإعلانات: بيانات الفاتورة، الباقة والمبلغ، والملفين بروابط تنتهي بعد <span className="num">10</span> دقائق
                </small>
              </div>
            </div>
            <div className="r">
              <div className="t">
                <b>ما يقدر يكتبه</b>
                <small>رفع عرض سعر أو فاتورة PDF وربطه بالطلب، فقط</small>
              </div>
            </div>
            <div className="r">
              <div className="t">
                <b>{saved.enabled ? "إيقاف فوري" : "التشغيل"}</b>
                <small>{saved.enabled ? "يوقف الربط فورًا. لإلغاء توكن البوت نفسه: «صلاحيات البوتات»." : "يمنح البوت عمليات المحاسبة الثلاث فقط ويبدأ تنبيهه."}</small>
              </div>
              {saved.enabled ? (
                <button className="btn sm ghost" style={{ color: "#B42318" }} disabled={save.isPending} onClick={() => save.mutate({ ...s, enabled: false })}>
                  أوقف
                </button>
              ) : (
                <button className="btn sm" disabled={save.isPending || !s.botUserId} onClick={() => save.mutate({ ...s, enabled: true })}>
                  فعّل
                </button>
              )}
            </div>
          </div>

          <h4 className="acc-sub">الإرسال للمعلن</h4>
          <div className="acc-grp">
            <div className="r">
              <div className="t">
                <b>أرسل عرض السعر تلقائيًا</b>
                <small>{s.autoSendQuote ? "مفتوح: يصل المعلن فور رفع البوت له" : "مغلق: يظهر لكم زر «أرسل» وتراجعونه أولًا"}</small>
              </div>
              <Toggle on={s.autoSendQuote} label="أرسل عرض السعر تلقائيًا" onChange={(v) => set({ autoSendQuote: v })} />
            </div>
            <div className="r">
              <div className="t">
                <b>أرسل الفاتورة تلقائيًا</b>
                <small>{s.autoSendInvoice ? "مفتوح: تصل المعلن فور رفع البوت لها" : "مغلق: يظهر لكم زر «أرسل»"}</small>
              </div>
              <Toggle on={s.autoSendInvoice} label="أرسل الفاتورة تلقائيًا" onChange={(v) => set({ autoSendInvoice: v })} />
            </div>
          </div>

          <h4 className="acc-sub">كيف يعرف بالطلبات</h4>
          <div className="acc-grp">
            <div className="r">
              <div className="t">
                <b>بريد التنبيه</b>
                <small>يصل بريد البوت عند: طلب جديد، تأكيد سداد، إلغاء</small>
              </div>
              <Toggle on={s.emailAlerts} label="بريد التنبيه" onChange={(v) => set({ emailAlerts: v })} />
              <div className="field">
                <input className="in num" type="email" maxLength={200} aria-label="بريد البوت" placeholder="bot@…" value={s.botEmail} onChange={(e) => set({ botEmail: e.currentTarget.value })} />
              </div>
            </div>
            <div className="r">
              <div className="t" style={{ flexBasis: "100%" }}>
                <b>رابط الويب هوك</b>
                <small>نرسل إليه الحدث نفسه فور وقوعه، موقّعًا بمفتاح سري. https فقط.</small>
              </div>
              <div className="field">
                <input className="in" maxLength={500} aria-label="رابط الويب هوك" placeholder="https://…" value={s.webhookUrl} onChange={(e) => set({ webhookUrl: e.currentTarget.value })} />
                <button className="btn sm sec" disabled={test.isPending || webhookDirty} title={webhookDirty ? "احفظ الرابط أولًا" : undefined} onClick={() => test.mutate()}>
                  {test.isPending ? "يجرّب…" : "جرّب"}
                </button>
              </div>
              {saved.lastWebhook && (
                <small className="note" style={{ margin: 0 }}>
                  آخر إرسال {when(saved.lastWebhook.at)} · {saved.lastWebhook.ok ? "وصل" : "لم يصل"}
                  {saved.lastWebhook.status ? ` (${saved.lastWebhook.status})` : ""}
                </small>
              )}
            </div>
            <div className="r">
              <div className="t" style={{ flexBasis: "100%" }}>
                <b>المفتاح السري</b>
                <small>يظهر مرة واحدة عند إنشائه. ضعه في نظامكم للتحقق من التوقيع (x-sabq-signature).</small>
              </div>
              <div className="field">
                <div className="acc-secret" data-testid="acc-secret">
                  {newKey ?? saved.webhookKeyHint ?? "لا مفتاح بعد"}
                </div>
                {newKey ? (
                  <button
                    className="btn sm sec"
                    onClick={() =>
                      navigator.clipboard.writeText(newKey).then(
                        () => toast({ title: "نُسخ المفتاح. لن يظهر كاملًا مرة أخرى." }),
                        () => toast({ title: "تعذر النسخ", description: "حدّده وانسخه يدويًا.", variant: "destructive" }),
                      )
                    }
                  >
                    انسخ
                  </button>
                ) : (
                  <button className="btn sm ghost" disabled={rotate.isPending} onClick={() => rotate.mutate()}>
                    {saved.webhookKeyHint ? "مفتاح جديد" : "أنشئ مفتاحًا"}
                  </button>
                )}
              </div>
              {newKey && <small className="note" style={{ margin: 0 }}>المفتاح القديم توقف. حدّثه في نظامكم الآن.</small>}
            </div>
          </div>
          <div className="tr-row" style={{ justifyContent: "flex-start" }}>
            <button className="btn" disabled={!dirty || save.isPending} onClick={() => form && save.mutate(form)}>
              {save.isPending ? "يحفظ…" : "احفظ"}
            </button>
            {dirty && (
              <button className="btn ghost" onClick={() => setForm(null)}>
                تراجع
              </button>
            )}
          </div>
        </div>
        <div>
          <h4 className="acc-sub" style={{ marginTop: 0 }}>
            آخر ما فعله
          </h4>
          <div className="acc-grp acc-log">
            {activity.length === 0 && saved.lastWebhook === null && (
              <div className="r">
                <div className="t" style={{ color: "var(--ink2)" }}>
                  لم يفعل شيئًا بعد.
                </div>
              </div>
            )}
            {activity.map((a, i) => {
              const l = opLabel(a.op);
              return (
                <div className="r" key={`${a.at}-${i}`}>
                  <span className={`pill ${a.outcome === "ok" ? l.cls : "amb"}`}>{l.pill}</span>
                  <div className="t">
                    {l.text}
                    {a.outcome !== "ok" && a.outcome !== "pending" ? " · لم تنجح" : ""}
                  </div>
                  <span className="note num" style={{ margin: 0 }}>
                    {when(a.at)}
                  </span>
                </div>
              );
            })}
            {saved.lastWebhook && (
              <div className="r">
                <span className={`pill ${saved.lastWebhook.ok ? "grn" : "amb"}`}>ويب هوك</span>
                <div className="t">
                  آخر حدث {saved.lastWebhook.ok ? "وصل" : "لم يصل"} نظامكم{saved.lastWebhook.status ? ` (${saved.lastWebhook.status})` : ""}
                </div>
                <span className="note num" style={{ margin: 0 }}>
                  {when(saved.lastWebhook.at)}
                </span>
              </div>
            )}
          </div>
          <p className="note">كل عملية مسجلة باسم البوت. لا يرى الأخبار ولا المستخدمين ولا بيانات الحساب البنكي.</p>
        </div>
      </div>
    </section>
  );
}
