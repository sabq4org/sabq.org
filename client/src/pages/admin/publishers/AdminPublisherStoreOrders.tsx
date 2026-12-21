/**
 * «طلبات المتجر» (تصور 2026-12-21 المعتمد): قائمة الطلبات ولوحة القرار بجانبها مع «محاسب سبق».
 * اعتماد ← عرض سعر من المحاسب ← إيصال الناشر ← تأكيد السداد يفتح الرصيد ← الفاتورة.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { BellRing, Check, FileText, Package, Send, UserRound } from "lucide-react";
import { useRoleProtection } from "@/hooks/useRoleProtection";
import { DashboardLayout } from "@/components/DashboardLayout";
import { AdminPublisherNav } from "@/components/admin/publishers/AdminPublisherNav";
import { PageTop, PortalPage, PortalRoot } from "@/components/publishers-portal/PortalUi";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { N, ORDER_STATUS_TAG, STORE_BOT_IMG, StoreStyles, fmtDate, sar, type StoreOrder } from "@/components/publisher-store/storeUi";

interface AdminOrder extends StoreOrder {
  publisherId: string;
  publisherName: string;
  publisherKind: string;
  accountingNotifiedAt: string | null;
}

function beaLine(o: AdminOrder): string {
  switch (o.status) {
    case "pending_review":
      return "طلب جديد. وافق وأنا أجهز عرض السعر وأرسله للناشر.";
    case "awaiting_payment":
      return o.quote ? "أرسلت عرض السعر. أنبهك حين يرفق الناشر التحويل." : "أجهز عرض السعر الآن. بيانات التحويل ظاهرة للناشر.";
    case "payment_submitted":
      return "الناشر أرفق التحويل. أكد السداد وأنا أصدر الفاتورة.";
    case "paid":
      return o.invoice ? "تم. الفاتورة عند الناشر ورصيده مفتوح." : "رصيده مفتوح. أصدر الفاتورة وأرسلها له.";
    case "rejected":
      return "رُفض هذا الطلب.";
    default:
      return "أُلغي هذا الطلب.";
  }
}

const what = (o: StoreOrder) => o.lines.map((l) => (l.quantity > 1 ? `${l.name} × ${l.quantity}` : l.name)).join("، ");

export default function AdminPublisherStoreOrders() {
  useRoleProtection("admin");
  const { toast } = useToast();
  const qc = useQueryClient();
  const [scope, setScope] = useState<"open" | "all">("open");
  const key = [`/api/admin/publisher-store/orders?scope=${scope}`];
  const { data, isLoading, error } = useQuery<{ orders: AdminOrder[] }>({ queryKey: key, refetchInterval: 60_000 });
  const orders = Array.isArray(data?.orders) ? data!.orders : [];
  const [selId, setSelId] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const sel = orders.find((o) => o.id === selId) ?? orders[0] ?? null;

  useEffect(() => {
    setRejecting(false);
    setReason("");
  }, [sel?.id]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["/api/admin/publisher-store/orders"] });
  };
  const act = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) =>
      apiRequest<{ order?: StoreOrder }>(`/api/admin/publisher-store/orders/${sel!.id}/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      }),
    onSuccess: (_r, v) => {
      refresh();
      const msg: Record<string, string> = {
        approve: "اعتُمد الطلب وأُرسل لمحاسب سبق",
        "confirm-payment": "تأكد السداد وفُتح الرصيد",
        reject: "رُفض الطلب وأُبلغ الناشر",
        renotify: "نُبّه محاسب سبق من جديد",
      };
      toast({ title: msg[v.path] ?? "تم" });
    },
    onError: (e: Error) => toast({ title: "تعذر التنفيذ", description: e.message, variant: "destructive" }),
  });
  const openFile = async (kind: "receipt" | "quote" | "invoice") => {
    try {
      const { url } = await apiRequest<{ url: string }>(`/api/admin/publisher-store/orders/${sel!.id}/files/${kind}`);
      window.open(url, "_blank", "noopener");
    } catch (e) {
      toast({ title: (e as Error).message, variant: "destructive" });
    }
  };

  const docLine = (kind: "receipt" | "quote" | "invoice", cls: string, title: string, sub: string) => (
    <div className="ps-doc" style={{ margin: "0 0 10px" }}>
      <div className={`ps-ico ${cls}`}>
        <FileText />
      </div>
      <div className="pp-tx">
        <b>{title}</b>
        <small>{sub}</small>
      </div>
      <button type="button" className="pp-btn s sm" onClick={() => openFile(kind)}>
        عرض
      </button>
    </div>
  );

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-[1400px] pb-10" dir="rtl">
        <PortalRoot>
          <StoreStyles />
          <PortalPage pageKey="admin-publisher-store-orders">
            <PageTop
              crumb="لوحة التحكم ← ناشرو سبق ← طلبات المتجر"
              title="طلبات المتجر"
              sub="المسار مثل طلبات الإعلانات: موافقتك، ثم عرض سعر من محاسب سبق، ثم تأكيد السداد يفتح الرصيد وتصدر الفاتورة."
              actions={
                <Link href="/dashboard/admin/publisher-store" className="pp-btn s">
                  <Package size={16} />
                  المنتجات والباقات
                </Link>
              }
            />
            <div style={{ marginBottom: 18 }}>
              <AdminPublisherNav />
            </div>
            <div className="ps-chips">
              <button type="button" className={`ps-chip${scope === "open" ? " on" : ""}`} onClick={() => setScope("open")}>
                المفتوحة
              </button>
              <button type="button" className={`ps-chip${scope === "all" ? " on" : ""}`} onClick={() => setScope("all")}>
                كل الطلبات
              </button>
            </div>
            {error ? <div className="pp-grp ps-empty">{(error as Error).message}</div> : null}
            <div className="ps-split">
              <div className="pp-grp" data-testid="store-orders-list">
                {isLoading ? <div className="ps-empty">يُحمّل…</div> : null}
                {!isLoading && !orders.length ? <div className="ps-empty">لا طلبات {scope === "open" ? "مفتوحة " : ""}الآن.</div> : null}
                {orders.map((o) => {
                  const ind = o.publisherKind === "individual";
                  return (
                    <div
                      key={o.id}
                      className={`pp-row btn${sel?.id === o.id ? " ps-row-sel" : ""}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelId(o.id)}
                      onKeyDown={(e) => (e.key === "Enter" ? setSelId(o.id) : undefined)}
                    >
                      <div className={`ps-ico ${ind ? "c-v" : "c-b"}`}>{ind ? <UserRound /> : <Package />}</div>
                      <div className="pp-tx">
                        <b>{o.publisherName}</b>
                        <small>
                          {o.orderNumber} · {ind ? "فرد" : "جهة"} · {what(o)}
                        </small>
                      </div>
                      <div className="pp-end">
                        <b className="pp-num">{sar(o.totalHalalas)}</b>
                        <span className={`pp-tag ${ORDER_STATUS_TAG[o.status]}`}>{o.statusLabel}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {sel ? (
                <div className="ps-pane" data-testid="store-order-pane">
                  <div className="ps-bea">
                    <img src={STORE_BOT_IMG.bea} alt="محاسب سبق" className="ps-bob" />
                    <div>
                      <span className="ps-say">محاسب سبق</span>
                      <div style={{ fontSize: 14 }}>{beaLine(sel)}</div>
                    </div>
                  </div>
                  <h4 style={{ marginTop: 14 }}>
                    <Link href={`/dashboard/admin/publishers/${sel.publisherId}`}>{sel.publisherName}</Link>{" "}
                    <span className={`pp-tag ${sel.publisherKind === "individual" ? "t-v" : "t-b"}`}>{sel.publisherKind === "individual" ? "فرد" : "جهة"}</span>
                  </h4>
                  <p className="pp-sub">
                    {sel.orderNumber} · {what(sel)} · {fmtDate(sel.createdAt, true)}
                  </p>
                  {sel.note ? <p className="pp-sub">ملاحظة الناشر: {sel.note}</p> : null}
                  <div className="pp-grp" style={{ boxShadow: "none", background: "var(--pp-bg)", margin: "12px 0" }}>
                    <div className="pp-row">
                      <div className="pp-tx">
                        <small>الإجمالي شامل الضريبة</small>
                      </div>
                      <b>
                        <N>{sar(sel.totalHalalas)}</N> ريال
                      </b>
                    </div>
                    <div className="pp-row">
                      <div className="pp-tx">
                        <small>يُفتح بعد السداد</small>
                      </div>
                      <b>{sel.grantLabel}</b>
                    </div>
                  </div>

                  {sel.quote ? docLine("quote", "c-a", `عرض السعر ${sel.quote.number}`, `${sar(sel.quote.totalHalalas)} ريال · من محاسب سبق`) : null}
                  {sel.hasReceipt ? docLine("receipt", "c-v", "إيصال تحويل مرفق", fmtDate(sel.receiptAt, true)) : null}
                  {sel.invoice ? docLine("invoice", "c-g", `الفاتورة ${sel.invoice.number}`, `${sar(sel.invoice.totalHalalas)} ريال`) : null}

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    {sel.status === "pending_review" ? (
                      <button type="button" className="pp-btn p" disabled={act.isPending} onClick={() => act.mutate({ path: "approve" })} data-testid="button-approve-order">
                        <Send size={16} />
                        وافق وأرسل لمحاسب سبق
                      </button>
                    ) : null}
                    {sel.status === "awaiting_payment" || sel.status === "payment_submitted" ? (
                      <button type="button" className="pp-btn p" disabled={act.isPending} onClick={() => act.mutate({ path: "confirm-payment" })} data-testid="button-confirm-payment">
                        <Check size={16} />
                        تأكيد السداد وفتح الرصيد
                      </button>
                    ) : null}
                    {sel.status === "paid" ? (
                      <span className="ps-stamp">
                        <Check />
                        {sel.invoice ? "الفاتورة صدرت والرصيد مفتوح" : "الرصيد مفتوح"}
                      </span>
                    ) : null}
                    {["awaiting_payment", "payment_submitted"].includes(sel.status) && !sel.quote ? (
                      <button type="button" className="pp-btn sb sm" disabled={act.isPending} onClick={() => act.mutate({ path: "renotify" })}>
                        <BellRing size={15} />
                        نبّه المحاسب
                      </button>
                    ) : null}
                    {sel.status === "paid" && !sel.invoice ? (
                      <button type="button" className="pp-btn sb sm" disabled={act.isPending} onClick={() => act.mutate({ path: "renotify" })}>
                        <BellRing size={15} />
                        نبّه المحاسب للفاتورة
                      </button>
                    ) : null}
                    {["pending_review", "awaiting_payment", "payment_submitted"].includes(sel.status) && !rejecting ? (
                      <button type="button" className="pp-btn t" onClick={() => setRejecting(true)}>
                        ارفض
                      </button>
                    ) : null}
                  </div>
                  {rejecting ? (
                    <div className="ps-fld">
                      <label htmlFor="r-reason">سبب الرفض (يصل للناشر)</label>
                      <textarea id="r-reason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          className="pp-btn p sm"
                          disabled={reason.trim().length < 3 || act.isPending}
                          onClick={() => act.mutate({ path: "reject", body: { reason: reason.trim() } })}
                        >
                          أرسل الرفض
                        </button>
                        <button type="button" className="pp-btn s sm" onClick={() => setRejecting(false)}>
                          تراجع
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </PortalPage>
        </PortalRoot>
      </div>
    </DashboardLayout>
  );
}
