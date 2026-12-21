/**
 * «طلباتي» من المتجر (تصور 2026-12-21 المعتمد): قائمة الطلبات، ورحلة الطلب الواحد بخمس
 * خطوات يمشي عليها «محاسب سبق»: أرسلت الطلب ← عرض السعر ← السداد ← الفاتورة ← الرصيد مفتوح.
 */
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { Check, Download, FileText, Landmark, MessageSquareText, Pencil, Send, ShoppingBag, Upload } from "lucide-react";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import { PageTop, PortalPage } from "@/components/publishers-portal/PortalUi";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import {
  N,
  ORDER_STATUS_TAG,
  STORE_BOT_IMG,
  StoreStyles,
  fmtDate,
  itemLook,
  sar,
  type StoreOrder,
} from "@/components/publisher-store/storeUi";

interface OrderDetails extends StoreOrder {
  bank: { beneficiary: string; bankName: string; iban: string } | null;
}

const STEPS: Array<[string, string]> = [
  ["أرسلت الطلب", ""],
  ["عرض السعر", "من محاسب سبق"],
  ["السداد", "تحويل بنكي"],
  ["الفاتورة", "فاتورة ضريبية"],
  ["الرصيد مفتوح", "ابدأ النشر"],
];

function beaSays(o: OrderDetails): string {
  if (o.status === "rejected") return `تعذر قبول الطلب: ${o.rejectReason || "راجعوا فريق سبق"}.`;
  if (o.status === "cancelled") return "أُلغي هذا الطلب.";
  switch (o.step) {
    case 0:
      return "طلبك وصل. أخبرك هنا حالما يصدر عرض السعر.";
    case 1:
      return "اعتمد فريق سبق طلبك. أجهز عرض السعر الآن، وبيانات التحويل أمامك.";
    case 2:
      return o.status === "payment_submitted"
        ? "وصلني الإيصال. حالما يؤكد الفريق السداد أصدر الفاتورة وأفتح رصيدك."
        : "عرض السعر جاهز. بعد التحويل أرفق الإيصال وأنا أتابع الباقي.";
    case 3:
      return "استلمنا السداد ورصيدك مفتوح. الفاتورة الضريبية في الطريق.";
    default:
      return `تم. الفاتورة عندك، ورصيدك مفتوح: ${o.grantLabel}.`;
  }
}

async function openDoc(orderId: string, kind: "quote" | "invoice") {
  const { url } = await apiRequest<{ url: string }>(`/api/publisher/store/orders/${orderId}/files/${kind}`);
  window.open(url, "_blank", "noopener");
}

function OrderJourney({ id }: { id: string }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const key = [`/api/publisher/store/orders/${id}`];
  const { data, isLoading, error } = useQuery<{ order: OrderDetails }>({ queryKey: key, refetchInterval: 60_000 });
  const o = data?.order;
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [walking, setWalking] = useState(false);
  const lastStep = useRef<number | null>(null);

  useEffect(() => {
    if (!o) return;
    if (lastStep.current !== null && lastStep.current !== o.step) {
      setWalking(true);
      const t = window.setTimeout(() => setWalking(false), 900);
      return () => window.clearTimeout(t);
    }
    lastStep.current = o.step;
  }, [o?.step]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["/api/publisher/store/orders"] });
  };

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("اختاروا صورة الإيصال أو ملف PDF");
      const fd = new FormData();
      fd.append("file", file);
      return apiRequest(`/api/publisher/store/orders/${id}/receipt`, { method: "POST", body: fd, isFormData: true, timeoutMs: 120_000 });
    },
    onSuccess: () => {
      setFile(null);
      lastStep.current = o?.step ?? null;
      refresh();
      toast({ title: "وصل الإيصال، يتأكد فريق سبق من السداد" });
    },
    onError: (e: Error) => toast({ title: "تعذر رفع الإيصال", description: e.message, variant: "destructive" }),
  });

  const cancel = useMutation({
    mutationFn: () => apiRequest(`/api/publisher/store/orders/${id}/cancel`, { method: "POST" }),
    onSuccess: () => {
      refresh();
      toast({ title: "أُلغي الطلب" });
    },
    onError: (e: Error) => toast({ title: "تعذر الإلغاء", description: e.message, variant: "destructive" }),
  });

  if (isLoading) return <div className="ps-empty">يُحمّل الطلب…</div>;
  if (error || !o) return <div className="pp-grp ps-empty">{(error as Error)?.message || "الطلب غير موجود"}</div>;

  const s = o.step;
  const closed = o.status === "rejected" || o.status === "cancelled";
  const pos = (s / 4) * 80 + 10;
  const tagText = o.status === "paid" ? "مفعّل" : o.statusLabel;
  const first = o.lines[0];
  const title = o.lines.length === 1 && first ? `${first.name} × ${first.quantity}` : `${o.lines.length} بنود`;
  const docRow = (kind: "quote" | "invoice", cls: string, label: string, sub: string) => (
    <div className="ps-doc">
      <div className={`ps-ico ${cls}`}>
        <FileText />
      </div>
      <div className="pp-tx">
        <b>{label}</b>
        <small>{sub}</small>
      </div>
      <button type="button" className="pp-btn s sm" onClick={() => openDoc(o.id, kind).catch((e) => toast({ title: e.message, variant: "destructive" }))}>
        <Download size={15} />
        تنزيل
      </button>
    </div>
  );

  let body: JSX.Element;
  if (closed) {
    body = (
      <div className="ps-box">
        <h4>{o.status === "rejected" ? "تعذر قبول الطلب" : "أُلغي الطلب"}</h4>
        {o.rejectReason ? <p className="pp-sub">{o.rejectReason}</p> : null}
        <div style={{ marginTop: 12 }}>
          <Link href="/dashboard/publisher/store" className="pp-btn sb">
            <ShoppingBag size={16} />
            العودة للمتجر
          </Link>
        </div>
      </div>
    );
  } else if (o.status === "pending_review") {
    body = (
      <div className="ps-box">
        <h4>طلبك عند فريق سبق</h4>
        <p className="pp-sub">نراجعه عادة خلال يوم عمل، ثم يصلك عرض السعر هنا وعلى بريدك.</p>
        <ul className="ps-tl">
          <li>
            <i />
            أرسلتَ الطلب · {fmtDate(o.createdAt, true)}
          </li>
          <li className="w">
            <i />
            بانتظار مراجعة فريق سبق
          </li>
        </ul>
        <div style={{ marginTop: 12 }}>
          <button type="button" className="pp-btn t" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
            ألغِ الطلب
          </button>
        </div>
      </div>
    );
  } else if (o.status === "awaiting_payment" || o.status === "payment_submitted") {
    const submitted = o.status === "payment_submitted";
    body = (
      <div className="ps-box">
        <h4>{submitted ? "استلمنا إيصال التحويل" : o.quote ? "وصلك عرض السعر" : "اعتمدنا طلبك"}</h4>
        <p className="pp-sub">
          {submitted
            ? "يتأكد فريق سبق من وصول المبلغ، ثم يُفتح رصيدك وتصدر الفاتورة."
            : "حوّل المبلغ إلى حساب سبق، ثم أرفق إيصال التحويل."}
        </p>
        {o.quote
          ? docRow("quote", "c-a", `عرض سعر ${o.quote.number}`, `صادر من محاسب سبق · ${sar(o.quote.totalHalalas)} ريال`)
          : (
            <div className="ps-doc">
              <div className="ps-ico c-a"><FileText /></div>
              <div className="pp-tx"><b>عرض السعر</b><small>يجهزه محاسب سبق، ويصلك هنا وعلى بريدك</small></div>
            </div>
          )}
        <div className="ps-doc">
          <div className="ps-ico c-b"><Landmark /></div>
          <div className="pp-tx">
            <b>بيانات التحويل</b>
            {o.bank ? (
              <>
                <small>{o.bank.beneficiary} · {o.bank.bankName}</small>
                <span className="ps-iban pp-num">{o.bank.iban}</span>
              </>
            ) : (
              <small>تصلكم مع عرض السعر</small>
            )}
          </div>
        </div>
        <label
          className={`ps-drop${drag ? " on" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files?.[0];
            if (f) setFile(f);
          }}
          data-testid="receipt-drop"
        >
          <input type="file" accept="image/*,application/pdf" hidden onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <Upload size={18} />
          {file ? file.name : submitted ? "أرسلتم إيصالًا. يمكنكم استبداله هنا" : "اسحب إيصال التحويل هنا أو اختره"}
        </label>
        <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
          <button type="button" className="pp-btn p" disabled={!file || upload.isPending} onClick={() => upload.mutate()} data-testid="button-send-receipt">
            <Send size={16} />
            {upload.isPending ? "يُرفع…" : "أرسلتُ التحويل"}
          </button>
          {!submitted ? (
            <button type="button" className="pp-btn t" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
              ألغِ الطلب
            </button>
          ) : null}
        </div>
      </div>
    );
  } else {
    const g = o.lines.reduce(
      (a, l) => ({
        news: a.news + (l.newsUnlimited ? 0 : l.newsCredits * l.quantity),
        unlimited: a.unlimited || l.newsUnlimited,
        tweets: a.tweets + l.tweetCredits * l.quantity,
      }),
      { news: 0, unlimited: false, tweets: 0 },
    );
    body = (
      <div className="ps-box">
        <span className="ps-stamp">
          <Check />
          مدفوع ومفعّل
        </span>
        <h4 style={{ marginTop: 10 }}>رصيدك مفتوح الآن</h4>
        <div style={{ display: "flex", gap: 28, margin: "12px 0", flexWrap: "wrap" }}>
          {g.unlimited || g.news ? (
            <div>
              <div className="ps-big">{g.unlimited ? "∞" : <N>{g.news}</N>}</div>
              <small className="pp-sub">{g.unlimited ? "أخبار بلا حد" : "خبر"}</small>
            </div>
          ) : null}
          {g.tweets ? (
            <div>
              <div className="ps-big"><N>{g.tweets}</N></div>
              <small className="pp-sub">تغريدة مفردة</small>
            </div>
          ) : null}
        </div>
        {o.invoice
          ? docRow("invoice", "c-g", `فاتورة ضريبية ${o.invoice.number}`, `${sar(o.invoice.totalHalalas)} ريال شاملة الضريبة`)
          : (
            <div className="ps-doc">
              <div className="ps-ico c-g"><FileText /></div>
              <div className="pp-tx"><b>الفاتورة الضريبية</b><small>يصدرها محاسب سبق وتصلك هنا وعلى بريدك</small></div>
            </div>
          )}
        <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
          {g.unlimited || g.news ? (
            <button type="button" className="pp-btn p" onClick={() => navigate("/dashboard/publisher/article/new")}>
              <Pencil size={16} />
              اكتب خبرك الآن
            </button>
          ) : null}
          {g.tweets ? (
            <button type="button" className="pp-btn s" onClick={() => navigate("/dashboard/publisher/social/new")}>
              <MessageSquareText size={16} />
              تغريدة جديدة
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <>
      <PageTop
        crumb={
          <>
            بوابة الناشر ← <Link href="/dashboard/publisher/orders">طلباتي</Link> ← الطلب {o.orderNumber}
          </>
        }
        title={`طلب ${o.orderNumber}`}
        sub={
          <>
            {title} · <N>{sar(o.totalHalalas)}</N> ريال شاملة الضريبة
          </>
        }
        actions={<span className={`pp-tag ${ORDER_STATUS_TAG[o.status]}`}>{tagText}</span>}
      />
      <div className="ps-track" data-testid="order-track">
        <div className={`ps-walker${walking ? " walk" : ""}`} style={{ right: `calc(${pos}% - 33px)` }}>
          <img src={STORE_BOT_IMG.bea} alt="محاسب سبق" />
        </div>
        <div className="ps-steps">
          <span className="fill" style={{ width: `${(s / 4) * 80}%` }} />
          {STEPS.map(([label, hint], i) => {
            const done = i < s || (s === 4 && i === 4);
            return (
              <div key={label} className={`ps-st${done ? " done" : i === s && !closed ? " now" : ""}`}>
                <i>{done ? "✓" : <span className="pp-num">{i + 1}</span>}</i>
                <b>{label}</b>
                <small>{i === 0 ? fmtDate(o.createdAt) : hint}</small>
              </div>
            );
          })}
        </div>
        <p className="pp-sub" style={{ margin: "16px 0 0", textAlign: "center" }}>
          <b style={{ color: "var(--pp-link)" }}>محاسب سبق:</b> {beaSays(o)}
        </p>
      </div>
      <div className="ps-act">
        {body}
        <div className="pp-grp">
          <div className="pp-row">
            <div className="pp-tx">
              <b>تفاصيل الطلب</b>
            </div>
          </div>
          {o.lines.map((l) => {
            const look = itemLook(l);
            return (
              <div key={l.itemId} className="pp-row">
                <div className={`ps-ico ${look.cls}`}>{look.icon}</div>
                <div className="pp-tx">
                  <b>{l.name}</b>
                  <small>
                    × <N>{l.quantity}</N>
                  </small>
                </div>
                <b className="pp-num">{sar(l.lineTotalHalalas)}</b>
              </div>
            );
          })}
          <div className="pp-row">
            <div className="pp-tx">
              <small>الضريبة 15%</small>
            </div>
            <span className="pp-num">{sar(o.vatHalalas)}</span>
          </div>
          <div className="pp-row">
            <div className="pp-tx">
              <b>الإجمالي</b>
            </div>
            <b className="pp-num">{sar(o.totalHalalas)}</b>
          </div>
          <div className="ps-foot">الدفع الآن بالتحويل البنكي. الدفع الإلكتروني بالبطاقة نضيفه لاحقًا في المسار نفسه.</div>
        </div>
      </div>
    </>
  );
}

function OrdersList() {
  const { data, isLoading } = useQuery<{ orders: StoreOrder[] }>({ queryKey: ["/api/publisher/store/orders"] });
  const orders = Array.isArray(data?.orders) ? data!.orders : [];
  return (
    <>
      <PageTop
        crumb="بوابة الناشر ← طلباتي"
        title="طلباتي"
        sub="طلباتك من المتجر وحالة كل طلب: عرض السعر، السداد، الفاتورة، والرصيد."
        actions={
          <Link href="/dashboard/publisher/store" className="pp-btn p">
            <ShoppingBag size={16} />
            المتجر
          </Link>
        }
      />
      <div className="pp-grp" data-testid="orders-list">
        {isLoading ? <div className="ps-empty">يُحمّل…</div> : null}
        {!isLoading && !orders.length ? (
          <div className="ps-empty">لا طلبات بعد. اختر ما تحتاجه من المتجر.</div>
        ) : null}
        {orders.map((o) => (
          <Link key={o.id} href={`/dashboard/publisher/orders?order=${o.id}`} className="pp-row">
            <div className="ps-ico c-b">
              <FileText />
            </div>
            <div className="pp-tx">
              <b>طلب {o.orderNumber}</b>
              <small>
                {o.grantLabel} · {fmtDate(o.createdAt)}
              </small>
            </div>
            <div className="pp-end">
              <b className="pp-num">{sar(o.totalHalalas)}</b>
              <span className={`pp-tag ${ORDER_STATUS_TAG[o.status]}`}>{o.status === "paid" ? "مفعّل" : o.statusLabel}</span>
            </div>
          </Link>
        ))}
      </div>
    </>
  );
}

export default function PublisherStoreOrders() {
  usePublisherAccess();
  const search = useSearch();
  const id = new URLSearchParams(search).get("order");
  return (
    <PublisherLayout>
      <StoreStyles />
      <PortalPage pageKey="publisher-store-orders">{id && /^[A-Za-z0-9_-]{6,64}$/.test(id) ? <OrderJourney id={id} /> : <OrdersList />}</PortalPage>
    </PublisherLayout>
  );
}
