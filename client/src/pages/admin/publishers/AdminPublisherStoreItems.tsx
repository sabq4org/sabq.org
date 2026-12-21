/**
 * «المنتجات والباقات» لمتجر الناشرين (تصور 2026-12-21 المعتمد): قائمة بمفتاح الظهور،
 * ولوحة تعديل بجانبها مع معاينة «هكذا يراه الناشر».
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Plus, ReceiptText } from "lucide-react";
import { useRoleProtection } from "@/hooks/useRoleProtection";
import { DashboardLayout } from "@/components/DashboardLayout";
import { AdminPublisherNav } from "@/components/admin/publishers/AdminPublisherNav";
import { PageTop, PortalHero, PortalPage, PortalRoot } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { GrantTags, N, StoreStyles, itemLook, monthsLabel, sar, type StoreItem } from "@/components/publisher-store/storeUi";

type Audience = "all" | "individual" | "organization";
interface Form {
  kind: "product" | "package";
  name: string;
  description: string;
  newsCredits: string;
  newsUnlimited: boolean;
  tweetCredits: string;
  validityMonths: number;
  price: string;
  compareAt: string;
  audience: Audience;
  badge: string;
  isActive: boolean;
  displayOrder: string;
}

const EMPTY_PRODUCT: Form = {
  kind: "product",
  name: "",
  description: "",
  newsCredits: "1",
  newsUnlimited: false,
  tweetCredits: "0",
  validityMonths: 12,
  price: "",
  compareAt: "",
  audience: "all",
  badge: "",
  isActive: true,
  displayOrder: "0",
};
const EMPTY_PACKAGE: Form = { ...EMPTY_PRODUCT, kind: "package", newsCredits: "10", validityMonths: 6 };
const MONTHS = [1, 3, 6, 12, 24];
const AUDIENCES: Array<[Audience, string]> = [
  ["all", "الأفراد والجهات"],
  ["individual", "الأفراد فقط"],
  ["organization", "الجهات فقط"],
];

function toForm(i: StoreItem): Form {
  return {
    kind: i.kind === "package" ? "package" : "product",
    name: i.name,
    description: i.description,
    newsCredits: String(i.newsCredits),
    newsUnlimited: i.newsUnlimited,
    tweetCredits: String(i.tweetCredits),
    validityMonths: i.validityMonths,
    price: String(i.priceHalalas / 100),
    compareAt: i.compareAtHalalas ? String(i.compareAtHalalas / 100) : "",
    audience: (["all", "individual", "organization"].includes(i.audience) ? i.audience : "all") as Audience,
    badge: i.badge ?? "",
    isActive: i.isActive,
    displayOrder: String(i.displayOrder),
  };
}

const int = (v: string) => Math.max(0, Math.floor(Number(v.replace(/[^\d.]/g, "")) || 0));
const halalas = (v: string) => Math.round((Number(v.replace(/[^\d.]/g, "")) || 0) * 100);
const audText = (a: string) => AUDIENCES.find(([k]) => k === a)?.[1] ?? "الأفراد والجهات";

export default function AdminPublisherStoreItems() {
  useRoleProtection("admin");
  const { toast } = useToast();
  const qc = useQueryClient();
  const key = ["/api/admin/publisher-store/items"];
  const { data, isLoading, error } = useQuery<{ items: StoreItem[] }>({ queryKey: key });
  const items = Array.isArray(data?.items) ? data!.items : [];
  const { data: ordersData } = useQuery<{ orders: Array<{ status: string }> }>({ queryKey: ["/api/admin/publisher-store/orders"] });
  const openOrders = Array.isArray(ordersData?.orders) ? ordersData!.orders.length : 0;

  const [filter, setFilter] = useState<"all" | "product" | "package">("all");
  const [selId, setSelId] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<Form>(EMPTY_PRODUCT);

  const list = items.filter((i) => filter === "all" || (filter === "package" ? i.kind === "package" : i.kind !== "package"));
  const counts = useMemo(
    () => ({ all: items.length, product: items.filter((i) => i.kind !== "package").length, package: items.filter((i) => i.kind === "package").length }),
    [items],
  );

  useEffect(() => {
    if (selId === null && items.length) {
      setSelId(items[0].id);
      setForm(toForm(items[0]));
    }
  }, [items, selId]);

  const pick = (i: StoreItem) => {
    setSelId(i.id);
    setForm(toForm(i));
  };
  const startNew = (kind: "product" | "package") => {
    setSelId("new");
    setForm(kind === "package" ? EMPTY_PACKAGE : EMPTY_PRODUCT);
  };
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  const payload = () => ({
    kind: form.kind,
    name: form.name.trim(),
    description: form.description.trim(),
    newsCredits: form.newsUnlimited ? 0 : int(form.newsCredits),
    newsUnlimited: form.newsUnlimited,
    tweetCredits: int(form.tweetCredits),
    validityMonths: form.validityMonths,
    priceHalalas: halalas(form.price),
    compareAtHalalas: form.compareAt.trim() ? halalas(form.compareAt) : null,
    audience: form.audience,
    badge: form.badge.trim() || null,
    isActive: form.isActive,
    displayOrder: int(form.displayOrder),
  });

  const save = useMutation({
    mutationFn: () =>
      apiRequest<{ item: StoreItem }>(selId && selId !== "new" ? `/api/admin/publisher-store/items/${selId}` : "/api/admin/publisher-store/items", {
        method: selId && selId !== "new" ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      }),
    onSuccess: ({ item }) => {
      qc.invalidateQueries({ queryKey: key });
      setSelId(item.id);
      setForm(toForm(item));
      toast({ title: item.isActive ? "حُفظ، ويظهر في المتجر الآن" : "حُفظ (مخفي من المتجر)" });
    },
    onError: (e: Error) => toast({ title: "تعذر الحفظ", description: e.message, variant: "destructive" }),
  });

  const toggle = useMutation({
    mutationFn: (i: StoreItem) =>
      apiRequest<{ item: StoreItem }>(`/api/admin/publisher-store/items/${i.id}/active`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !i.isActive }),
      }),
    onSuccess: ({ item }) => {
      qc.invalidateQueries({ queryKey: key });
      if (selId === item.id) set("isActive", item.isActive);
      toast({ title: item.isActive ? "ظاهر في المتجر" : "أُخفي من المتجر" });
    },
    onError: (e: Error) => toast({ title: "تعذر التغيير", description: e.message, variant: "destructive" }),
  });

  const preview: StoreItem = {
    id: "preview",
    kind: form.kind,
    name: form.name || (form.kind === "package" ? "اسم الباقة" : "اسم المنتج"),
    description: form.description,
    newsCredits: form.newsUnlimited ? 0 : int(form.newsCredits),
    newsUnlimited: form.newsUnlimited,
    tweetCredits: int(form.tweetCredits),
    validityMonths: form.validityMonths,
    priceHalalas: halalas(form.price),
    compareAtHalalas: form.compareAt ? halalas(form.compareAt) : null,
    audience: form.audience,
    badge: form.badge || null,
    isActive: form.isActive,
    displayOrder: 0,
    grantLabel: "",
  };
  const look = itemLook(preview);
  const isNew = selId === "new";

  const tips: PortalTip[] = [
    {
      home: true,
      say: "كل منتج يحدد ما يفتحه للناشر: أخبار أو تغريدات مفردة. الباقة تجمعها بسعر واحد ومدة. تغريدة الخبر تأتي مع خبرها، فلا تبعها منفصلة.",
    },
  ];

  const opens = (i: StoreItem) =>
    [i.newsUnlimited ? "أخبار بلا حد" : i.newsCredits ? `${i.newsCredits} خبر` : "", i.tweetCredits ? `${i.tweetCredits} تغريدة مفردة` : ""]
      .filter(Boolean)
      .join(" + ");

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-[1400px] pb-10" dir="rtl">
        <PortalRoot>
          <StoreStyles />
          <PortalPage bot="sanad" tips={tips} pageKey="admin-publisher-store-items">
            <PageTop
              crumb="لوحة التحكم ← ناشرو سبق ← المنتجات والباقات"
              title="المنتجات والباقات"
              sub="ما تضعه هنا يظهر في متجر الناشرين كما تراه في المعاينة."
              actions={
                <>
                  <button type="button" className="pp-btn s" onClick={() => startNew("product")} data-testid="button-new-product">
                    <Plus size={16} />
                    منتج
                  </button>
                  <button type="button" className="pp-btn p" onClick={() => startNew("package")} data-testid="button-new-package">
                    <Plus size={16} />
                    باقة
                  </button>
                </>
              }
            />
            <div style={{ marginBottom: 18 }}>
              <AdminPublisherNav />
            </div>
            <PortalHero
              compact
              eyebrow="سَنَد"
              big={<><N>{counts.all}</N> في المتجر</>}
              say={openOrders ? `عندك ${openOrders} طلبات مفتوحة في «طلبات المتجر».` : "لا طلبات مفتوحة الآن."}
              aside={
                <Link href="/dashboard/admin/publisher-store/orders" className="pp-btn sb sm">
                  <ReceiptText size={15} />
                  طلبات المتجر
                </Link>
              }
            />
            {error ? <div className="pp-grp ps-empty">{(error as Error).message}</div> : null}
            <div className="ps-chips">
              {(
                [
                  ["all", "الكل"],
                  ["product", "منتجات"],
                  ["package", "باقات"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" className={`ps-chip${filter === k ? " on" : ""}`} onClick={() => setFilter(k)}>
                  {label}{" "}
                  <em className="pp-num">{counts[k]}</em>
                </button>
              ))}
            </div>
            <div className="ps-split">
              <div className="pp-grp" data-testid="store-items-list">
                {isLoading ? <div className="ps-empty">يُحمّل…</div> : null}
                {!isLoading && !items.length ? <div className="ps-empty">لا منتجات بعد. أضف أول منتج من الزر أعلاه.</div> : null}
                {list.map((i) => {
                  const l = itemLook(i);
                  return (
                    <div
                      key={i.id}
                      className={`pp-row btn${i.id === selId ? " ps-row-sel" : ""}`}
                      onClick={() => pick(i)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => (e.key === "Enter" ? pick(i) : undefined)}
                    >
                      <div className={`ps-ico ${l.cls}`}>{l.icon}</div>
                      <div className="pp-tx">
                        <b>{i.name}</b>
                        <small>
                          {i.kind === "package" ? "باقة" : "منتج"} · يفتح {opens(i)} · {monthsLabel(i.validityMonths)} · {audText(i.audience)}
                        </small>
                      </div>
                      <div className="pp-end">
                        <b className="pp-num">{sar(i.priceHalalas)}</b>
                        <button
                          type="button"
                          className={`ps-sw${i.isActive ? " on" : ""}`}
                          aria-label="ظاهر في المتجر"
                          aria-pressed={i.isActive}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle.mutate(i);
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
                <div className="ps-foot">الإيقاف يخفي العنصر من المتجر فقط، والطلبات السابقة تبقى كما هي.</div>
              </div>

              <div className="ps-pane" data-testid="store-item-pane">
                <span className={`pp-tag ${form.kind === "package" ? "t-g" : "t-b"}`}>{form.kind === "package" ? "باقة" : "منتج"}</span>
                <h4 style={{ marginTop: 8 }}>{isNew ? (form.kind === "package" ? "باقة جديدة" : "منتج جديد") : `تعديل «${form.name}»`}</h4>
                <div className="ps-fld">
                  <label htmlFor="f-name">الاسم كما يراه الناشر</label>
                  <input id="f-name" value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={80} />
                </div>
                <div className="ps-fld">
                  <label htmlFor="f-desc">وصف قصير</label>
                  <textarea id="f-desc" rows={2} value={form.description} onChange={(e) => set("description", e.target.value)} maxLength={400} />
                </div>
                <div className="ps-fld">
                  <span className="lb">ماذا يفتح للناشر بعد السداد</span>
                  <div className="ps-two">
                    <div className="ps-fld" style={{ margin: 0 }}>
                      <label htmlFor="f-n">أخبار</label>
                      <input
                        id="f-n"
                        inputMode="numeric"
                        value={form.newsUnlimited ? "بلا حد" : form.newsCredits}
                        disabled={form.newsUnlimited}
                        onChange={(e) => set("newsCredits", e.target.value)}
                      />
                    </div>
                    <div className="ps-fld" style={{ margin: 0 }}>
                      <label htmlFor="f-t">تغريدات مفردة</label>
                      <input id="f-t" inputMode="numeric" value={form.tweetCredits} onChange={(e) => set("tweetCredits", e.target.value)} />
                    </div>
                  </div>
                  <div className="ps-check">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={form.newsUnlimited}
                      aria-label="أخبار بلا حد"
                      className={`ps-sw${form.newsUnlimited ? " on" : ""}`}
                      onClick={() => set("newsUnlimited", !form.newsUnlimited)}
                      data-testid="switch-news-unlimited"
                    />
                    <span>أخبار بلا حد طوال المدة (باقة مفتوحة، ولا تُعد معها التغريدات المفردة)</span>
                  </div>
                </div>
                <div className="ps-two">
                  <div className="ps-fld">
                    <label htmlFor="f-price">السعر قبل الضريبة (ريال)</label>
                    <input id="f-price" inputMode="decimal" value={form.price} onChange={(e) => set("price", e.target.value)} />
                  </div>
                  <div className="ps-fld">
                    <label htmlFor="f-m">الصلاحية بعد التفعيل</label>
                    <select id="f-m" value={form.validityMonths} onChange={(e) => set("validityMonths", Number(e.target.value))}>
                      {MONTHS.map((m) => (
                        <option key={m} value={m}>
                          {monthsLabel(m)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                {form.kind === "package" ? (
                  <div className="ps-two">
                    <div className="ps-fld">
                      <label htmlFor="f-was">السعر قبل الخصم (اختياري)</label>
                      <input id="f-was" inputMode="decimal" value={form.compareAt} onChange={(e) => set("compareAt", e.target.value)} />
                    </div>
                    <div className="ps-fld">
                      <label htmlFor="f-badge">شارة (اختياري)</label>
                      <input id="f-badge" value={form.badge} placeholder="الأكثر طلبًا" onChange={(e) => set("badge", e.target.value)} maxLength={30} />
                    </div>
                  </div>
                ) : null}
                <div className="ps-fld">
                  <span className="lb">يظهر لـ</span>
                  <div className="ps-opts">
                    {AUDIENCES.map(([k, label]) => (
                      <button key={k} type="button" className={`ps-opt${form.audience === k ? " on" : ""}`} onClick={() => set("audience", k)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="ps-prev">
                  <small className="c">هكذا يراه الناشر</small>
                  {form.kind === "package" ? (
                    <div className="ps-pk" style={{ boxShadow: "none", margin: 0 }}>
                      {preview.badge ? <span className="pp-tag t-a flag">{preview.badge}</span> : null}
                      <div>
                        <b>{preview.name}</b>
                        {preview.description ? <div className="pp-sub">{preview.description}</div> : null}
                        <GrantTags item={preview} />
                      </div>
                      <div className="ps-price">
                        <N>{sar(preview.priceHalalas)}</N> <small>ريال</small>
                        {preview.compareAtHalalas && preview.compareAtHalalas > preview.priceHalalas ? (
                          <span className="ps-old pp-num">{sar(preview.compareAtHalalas)}</span>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <div className="ps-prod" style={{ boxShadow: "none" }}>
                      <div className="hd">
                        <div className={`ps-ico ${look.cls}`}>{look.icon}</div>
                        <b>{preview.name}</b>
                      </div>
                      <p>{preview.description || "وصف قصير يظهر هنا"}</p>
                      <div className="ps-prow">
                        <div className="ps-price">
                          <N>{sar(preview.priceHalalas)}</N> <small>ريال</small>
                        </div>
                        <span className="pp-btn sb sm">
                          <Plus size={16} />
                          أضف
                        </span>
                      </div>
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", gap: 8, marginTop: 16, flexWrap: "wrap" }}>
                  <button type="button" className="pp-btn p" onClick={() => save.mutate()} disabled={save.isPending} data-testid="button-save-item">
                    {save.isPending ? "يُحفظ…" : "حفظ"}
                  </button>
                  <button
                    type="button"
                    className="pp-btn s"
                    onClick={() => {
                      const cur = items.find((i) => i.id === selId);
                      if (cur) setForm(toForm(cur));
                      else if (items[0]) pick(items[0]);
                      else setForm(EMPTY_PRODUCT);
                    }}
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            </div>
          </PortalPage>
        </PortalRoot>
      </div>
    </DashboardLayout>
  );
}
