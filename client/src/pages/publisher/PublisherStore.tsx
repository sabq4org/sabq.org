/**
 * «المتجر» في بوابة الناشر (تصور 2026-12-21 المعتمد): منتجات مفردة، باقات، وسلة
 * فيها شريط «ما سيُفتح لك» قبل السعر. الإرسال ينشئ طلبًا ينتظر مراجعة سبق ثم عرض السعر.
 */
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Check, FileText, Infinity as InfinityIcon, MessageSquareText, Newspaper, Plus, Send } from "lucide-react";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import { PageTop, PortalHero, PortalPage } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { GrantTags, N, StoreStyles, itemLook, monthsLabel, sar, type StoreItem, type StoreOrder } from "@/components/publisher-store/storeUi";

interface CatalogResponse {
  items: StoreItem[];
  balance: { tweetsRemaining: number; hasTweetPackage: boolean; tweetsUnmetered: boolean };
  buyerKind: "individual" | "organization";
}

const VAT = 0.15;
const TOKEN_CAP = 40;

export default function PublisherStore() {
  usePublisherAccess();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery<CatalogResponse>({ queryKey: ["/api/publisher/store"] });
  const items = Array.isArray(data?.items) ? data!.items : [];
  const products = items.filter((i) => i.kind !== "package");
  const packages = items.filter((i) => i.kind === "package");
  const isIndividual = data?.buyerKind === "individual";
  const [cart, setCart] = useState<Record<string, number>>({});

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const lines = Object.entries(cart)
    .map(([id, q]) => ({ item: byId.get(id), q }))
    .filter((l): l is { item: StoreItem; q: number } => Boolean(l.item));
  const has = lines.length > 0;
  const totals = useMemo(() => {
    let sub = 0;
    let news = 0;
    let tweets = 0;
    let unlimited = false;
    for (const { item, q } of lines) {
      sub += item.priceHalalas * q;
      if (item.newsUnlimited) unlimited = true;
      else news += item.newsCredits * q;
      tweets += item.tweetCredits * q;
    }
    const vat = Math.round(sub * VAT);
    return { sub, vat, total: sub + vat, news, tweets, unlimited };
  }, [lines]);

  const add = (id: string) => setCart((c) => ({ ...c, [id]: Math.min(50, (c[id] ?? 0) + 1) }));
  const sub = (id: string) =>
    setCart((c) => {
      const next = { ...c, [id]: (c[id] ?? 0) - 1 };
      if (next[id] <= 0) delete next[id];
      return next;
    });

  const send = useMutation({
    mutationFn: async () => {
      return apiRequest<{ order: StoreOrder }>("/api/publisher/store/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lines: lines.map(({ item, q }) => ({ itemId: item.id, quantity: q })) }),
      });
    },
    onSuccess: ({ order }) => {
      setCart({});
      qc.invalidateQueries({ queryKey: ["/api/publisher/store/orders"] });
      toast({ title: `أُرسل طلبك ${order.orderNumber}` });
      navigate(`/dashboard/publisher/orders?order=${order.id}`);
    },
    onError: (e: Error) => toast({ title: "تعذر إرسال الطلب", description: e.message, variant: "destructive" }),
  });

  const tips: PortalTip[] = [
    {
      home: true,
      say: has
        ? "ممتاز. بعد السداد يُفتح لك ما تراه في «ما سيُفتح لك»، وتبدأ النشر فورًا."
        : `أهلًا. هذه منتجات سبق وباقاته${isIndividual ? "" : "، ومنها باقات للجهات"}. أضف ما تحتاجه وأنا أريك ماذا ستحصل عليه.`,
    },
    { target: "cart", say: "هنا يظهر ما سيُفتح لك بعد السداد، قبل أي دفع." },
  ];

  const tokens = () => {
    const out: JSX.Element[] = [];
    if (totals.unlimited)
      out.push(
        <span key="inf" className="ps-tok inf">
          <InfinityIcon /> أخبار بلا حد
        </span>,
      );
    for (let i = 0; i < Math.min(totals.news, TOKEN_CAP); i++)
      out.push(
        <span key={`n${i}`} className="ps-tok n" title="خبر">
          <Newspaper />
        </span>,
      );
    if (totals.news > TOKEN_CAP) out.push(<span key="nm" className="ps-tok more">+<N>{totals.news - TOKEN_CAP}</N></span>);
    for (let i = 0; i < Math.min(totals.tweets, TOKEN_CAP); i++)
      out.push(
        <span key={`t${i}`} className="ps-tok t" title="تغريدة مفردة">
          <MessageSquareText />
        </span>,
      );
    if (totals.tweets > TOKEN_CAP) out.push(<span key="tm" className="ps-tok more">+<N>{totals.tweets - TOKEN_CAP}</N></span>);
    return out;
  };

  const summary = `${totals.unlimited ? "أخبار بلا حد" : `${totals.news} خبر`}${totals.tweets ? ` · ${totals.tweets} تغريدة` : ""}`;

  return (
    <PublisherLayout>
      <StoreStyles />
      <PortalPage bot="sanad" tips={tips} pageKey="publisher-store">
        <PageTop
          crumb="بوابة الناشر ← المتجر"
          title="المتجر"
          sub="اختر خبرًا أو تغريدة أو باقة، وأرسل الطلب. يصلك عرض السعر الرسمي قبل أي دفع."
        />
        <PortalHero
          compact
          eyebrow="سَنَد"
          big={has ? <><N>{sar(totals.total)}</N> ريال</> : "ماذا تحتاج اليوم؟"}
          say={
            has
              ? `في طلبك: ${summary}. الإجمالي شامل الضريبة.`
              : "تغريدة الخبر تأتي مع خبرها. «التغريدة المفردة» منتج مستقل لتغريدة بلا خبر."
          }
        />

        {error ? (
          <div className="pp-grp" style={{ padding: 20 }}>{(error as Error).message || "تعذر تحميل المتجر"}</div>
        ) : null}

        <div className="ps-lay">
          <div>
            <div className="pp-sec">
              <h3>منتجات مفردة</h3>
              <small>تشتري ما تحتاجه بالعدد</small>
            </div>
            {isLoading ? <div className="ps-empty">يُحمّل المتجر…</div> : null}
            {!isLoading && !items.length && !error ? (
              <div className="pp-grp ps-empty" data-testid="store-empty">لا منتجات في المتجر بعد. يضيفها فريق سبق قريبًا.</div>
            ) : null}
            <div className="ps-prods">
              {products.map((p) => {
                const q = cart[p.id] ?? 0;
                const look = itemLook(p);
                return (
                  <div key={p.id} className={`ps-prod${q ? " in" : ""}`} data-testid={`store-product-${p.id}`}>
                    <div className="hd">
                      <div className={`ps-ico ${look.cls}`}>{look.icon}</div>
                      <b>{p.name}</b>
                    </div>
                    <p>{p.description || p.grantLabel}</p>
                    <div className="ps-prow">
                      <div className="ps-price">
                        <N>{sar(p.priceHalalas)}</N> <small>ريال</small>
                      </div>
                      {q ? (
                        <div className="ps-qty">
                          <button type="button" aria-label="أنقص" onClick={() => sub(p.id)}>−</button>
                          <span className="pp-num">{q}</span>
                          <button type="button" aria-label="أضف" onClick={() => add(p.id)}>+</button>
                        </div>
                      ) : (
                        <button type="button" className="pp-btn sb sm" onClick={() => add(p.id)} data-testid={`button-add-${p.id}`}>
                          <Plus size={16} />
                          أضف
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {packages.length ? (
              <>
                <div className="pp-sec">
                  <h3>الباقات</h3>
                  <small>أوفر، ولها مدة صلاحية تبدأ من التفعيل</small>
                </div>
                {packages.map((k) => {
                  const q = cart[k.id] ?? 0;
                  return (
                    <div key={k.id} className={`ps-pk${q ? " in" : ""}`} data-testid={`store-package-${k.id}`}>
                      {k.badge ? <span className="pp-tag t-a flag">{k.badge}</span> : null}
                      <div>
                        <b>{k.name}</b>{" "}
                        {k.audience === "organization" ? <span className="pp-tag t-b">للجهات</span> : null}
                        {k.audience === "individual" ? <span className="pp-tag t-v">للأفراد</span> : null}
                        {k.description ? <div className="pp-sub">{k.description}</div> : null}
                        <GrantTags item={k} />
                      </div>
                      <div style={{ textAlign: "left" }}>
                        <div className="ps-price">
                          <N>{sar(k.priceHalalas)}</N> <small>ريال</small>
                          {k.compareAtHalalas && k.compareAtHalalas > k.priceHalalas ? (
                            <span className="ps-old pp-num">{sar(k.compareAtHalalas)}</span>
                          ) : null}
                        </div>
                        <div style={{ marginTop: 8 }}>
                          {q ? (
                            <button type="button" className="pp-btn s sm" onClick={() => sub(k.id)}>
                              <Check size={16} />
                              في السلة · إزالة
                            </button>
                          ) : (
                            <button type="button" className="pp-btn sb sm" onClick={() => add(k.id)} data-testid={`button-add-${k.id}`}>
                              <Plus size={16} />
                              اختر الباقة
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </>
            ) : null}
            <p className="ps-note">الأسعار قبل ضريبة القيمة المضافة 15%. لا يُخصم شيء من رصيدك عند الإرسال أو الرفض، فقط عند النشر.</p>
          </div>

          <div className="ps-cart" data-pp-target="cart" data-testid="store-cart">
            <div className="h">
              <b>طلبك</b>
            </div>
            <div className="ps-tokcap">ما سيُفتح لك بعد السداد</div>
            <div className="ps-tokens">
              {has ? tokens() : <span style={{ fontSize: 13, color: "var(--pp-ink3)", margin: "auto" }}>أضف منتجًا ليظهر هنا</span>}
            </div>
            {has ? (
              <>
                <div className="ps-lines">
                  {lines.map(({ item, q }) => (
                    <div key={item.id} className="ps-ln">
                      <div>
                        {item.name} × <N>{q}</N>
                        <small>
                          {[
                            item.newsUnlimited ? "أخبار بلا حد" : item.newsCredits ? `${item.newsCredits * q} خبر` : "",
                            item.tweetCredits ? `${item.tweetCredits * q} تغريدة مفردة` : "",
                            `صالحة ${monthsLabel(item.validityMonths)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </div>
                      <b className="pp-num">{sar(item.priceHalalas * q)}</b>
                    </div>
                  ))}
                </div>
                <div className="ps-ln" style={{ borderTop: "1px solid var(--pp-hair)" }}>
                  <span>الضريبة 15%</span>
                  <span className="pp-num">{sar(totals.vat)}</span>
                </div>
                <div className="ps-tot">
                  <span>الإجمالي</span>
                  <b>
                    <N>{sar(totals.total)}</N> <small style={{ fontSize: 12, fontWeight: 500 }}>ريال</small>
                  </b>
                </div>
              </>
            ) : (
              <div className="ps-empty">السلة فارغة</div>
            )}
            <div className="f">
              <button
                type="button"
                className="pp-btn p ps-w"
                disabled={!has || send.isPending}
                onClick={() => send.mutate()}
                data-testid="button-send-order"
              >
                <Send size={16} />
                {send.isPending ? "يُرسل…" : "أرسل الطلب"}
              </button>
              <p className="ps-note">
                <FileText />
                <span>بعد الإرسال يراجع فريق سبق الطلب، ثم يصلك عرض السعر من «محاسب سبق» على بريدك وفي «طلباتي».</span>
              </p>
            </div>
          </div>
        </div>

        <div className="ps-mbar">
          <div style={{ flex: 1 }}>
            <b>{has ? <><N>{sar(totals.total)}</N> ريال</> : "السلة فارغة"}</b>
            <small>{has ? summary : "أضف منتجًا"}</small>
          </div>
          <button type="button" className="pp-btn p" disabled={!has || send.isPending} onClick={() => send.mutate()}>
            أرسل الطلب
          </button>
        </div>
      </PortalPage>
    </PublisherLayout>
  );
}
