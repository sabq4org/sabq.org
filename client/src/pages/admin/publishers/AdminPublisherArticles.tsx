/**
 * مراجعة مواد الوكالات (تصور 2026-12-15، الشاشة 2).
 * القائمة يمينًا (الأقدم أولًا) والمعاينة يسارًا، و«حِبر» قرأ كل مادة قبلك ووضع ملاحظاته تحت النص.
 * الموافقة والإعادة بملاحظات والرفض من المكان نفسه دون نوافذ منبثقة.
 */
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useRoleProtection } from "@/hooks/useRoleProtection";
import { DashboardLayout } from "@/components/DashboardLayout";
import { AdminPublisherNav } from "@/components/admin/publishers/AdminPublisherNav";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { formatDateShort, formatNumber } from "@/lib/format";
import {
  Chip,
  Num,
  PageTop,
  PortalHero,
  PortalPage,
  PortalRoot,
  SearchBox,
  waitAge,
} from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { Check, CreditCard, ExternalLink, Loader2, Undo2 } from "lucide-react";

interface QueueArticle {
  id: string;
  title: string;
  slug: string;
  englishSlug: string | null;
  status: string;
  publisherStatus: string | null;
  publisherSubmittedAt: string | null;
  createdAt: string;
  publishedAt: string | null;
  publisherName: string | null;
  publisherId: string | null;
  publisherReviewNotes: string | null;
  excerpt: string | null;
  contentLead: string | null;
  imageUrl: string | null;
  categoryName: string | null;
  creditRemaining: number | "unlimited" | null;
}

type Filter = "pending" | "returned" | "published" | "archived" | "all";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "pending", label: "بانتظار المراجعة" },
  { key: "returned", label: "أُعيدت للوكالة" },
  { key: "published", label: "منشور" },
  { key: "archived", label: "مرفوض" },
  { key: "all", label: "الكل" },
];

const QUICK_NOTES = ["اختصروا العنوان إلى أقل من 80 حرفًا.", "استبدلوا الصورة بصورة أوضح واذكروا مصدرها.", "أضيفوا مصدر المعلومة في أول فقرة."];

/** ملاحظات «حِبر»: فحوص صريحة من بيانات المادة نفسها، لا تخمين. */
function hibrChecks(a: QueueArticle): Array<{ tone: "g" | "a" | "r"; text: string }> {
  const out: Array<{ tone: "g" | "a" | "r"; text: string }> = [];
  const len = a.title.trim().length;
  out.push(
    len > 90
      ? { tone: "a", text: `العنوان ${len} حرفًا، والمعتاد في سبق أقل من 80` }
      : { tone: "g", text: `العنوان مناسب الطول (${len} حرفًا)` },
  );
  out.push(a.imageUrl ? { tone: "g", text: "في المادة صورة رئيسية" } : { tone: "r", text: "المادة بلا صورة رئيسية" });
  const lead = (a.excerpt || a.contentLead || "").trim();
  out.push(lead.length >= 60 ? { tone: "g", text: "المقدمة موجودة وواضحة" } : { tone: "a", text: "المقدمة قصيرة جدًا أو غائبة" });
  if (a.creditRemaining !== null && a.creditRemaining !== "unlimited" && a.creditRemaining <= 2) {
    out.push(
      a.creditRemaining <= 0
        ? { tone: "r", text: "لا رصيد متبقٍ في باقة الوكالة" }
        : { tone: "a", text: `متبقٍ ${a.creditRemaining} فقط في باقة الوكالة` },
    );
  }
  return out;
}

const DOT = { g: "#22B07D", a: "#F0A92E", r: "#D6454E" };

const stateTag = (a: QueueArticle) => {
  if (a.status === "published") return { text: "منشور", tone: "t-g" };
  if (a.status === "archived") return { text: "مرفوض", tone: "t-r" };
  if (a.publisherStatus === "needs_changes") return { text: "أُعيدت للوكالة", tone: "t-a" };
  if (a.publisherStatus === "pending") return { text: "بانتظار المراجعة", tone: "t-b" };
  return { text: "مسودة", tone: "t-n" };
};

export default function AdminPublisherArticles() {
  useRoleProtection("admin");
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<Filter>(() => {
    const fromUrl = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("status");
    if (fromUrl === "published" || fromUrl === "archived") return fromUrl;
    return "pending";
  });
  const [search, setSearch] = useState("");
  // ?article=<id> من «راجعه» في ملف الوكالة: يفتح ذلك الخبر بعينه
  const [focusId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("article"),
  );
  const [selectedId, setSelectedId] = useState<string | null>(focusId);
  const [note, setNote] = useState<{ mode: "return" | "reject"; text: string } | null>(null);
  const [confirmApprove, setConfirmApprove] = useState(false);

  const [page, setPage] = useState(1);
  const PAGE_SIZE = 50;
  const serverStatus = filter === "pending" || filter === "returned" ? "draft" : filter === "all" ? undefined : filter;
  const reviewState = filter === "pending" ? "pending" : filter === "returned" ? "needs_changes" : undefined;
  const { data, isLoading } = useQuery<{ articles: QueueArticle[]; total: number; limit: number }>({
    queryKey: ["/api/admin/publishers/articles", { page, limit: PAGE_SIZE, status: serverStatus, reviewState }],
    refetchInterval: 60_000,
  });
  // العدّادان من إجمالي الخادم (limit=1) لا من صفحة محمّلة
  const { data: pendingData } = useQuery<{ total: number }>({
    queryKey: ["/api/admin/publishers/articles", { page: 1, limit: 1, status: "draft", reviewState: "pending" }],
    refetchInterval: 60_000,
  });
  const { data: returnedData } = useQuery<{ total: number }>({
    queryKey: ["/api/admin/publishers/articles", { page: 1, limit: 1, status: "draft", reviewState: "needs_changes" }],
    refetchInterval: 60_000,
  });
  const pendingCount = Number(pendingData?.total ?? 0);
  const returnedCount = Number(returnedData?.total ?? 0);
  const totalPages = Math.max(1, Math.ceil(Number(data?.total ?? 0) / PAGE_SIZE));

  const list = useMemo(() => {
    const rows = Array.isArray(data?.articles) ? data!.articles : [];
    return rows.filter((a) => {
      if (filter === "pending" && a.publisherStatus !== "pending") return false;
      if (filter === "returned" && a.publisherStatus !== "needs_changes") return false;
      if (!search) return true;
      const q = search.toLowerCase();
      return a.title.toLowerCase().includes(q) || (a.publisherName ?? "").toLowerCase().includes(q);
    });
  }, [data, filter, search]);

  const { data: focusData } = useQuery<{ articles: QueueArticle[] }>({
    queryKey: ["/api/admin/publishers/articles", { page: 1, limit: 1, articleId: focusId }],
    enabled: Boolean(focusId),
  });
  const focusArticle = focusId && Array.isArray(focusData?.articles) ? focusData!.articles[0] ?? null : null;

  const selected =
    list.find((a) => a.id === selectedId) ??
    (focusArticle && focusArticle.id === selectedId ? focusArticle : null) ??
    list[0] ??
    null;
  useEffect(() => {
    setNote(null);
    setConfirmApprove(false);
  }, [selected?.id]);
  useEffect(() => {
    if (!confirmApprove) return;
    const t = window.setTimeout(() => setConfirmApprove(false), 5000);
    return () => window.clearTimeout(t);
  }, [confirmApprove]);

  const afterDecision = (message: string) => {
    queryClient.invalidateQueries({ queryKey: ["/api/admin/publishers/articles"] });
    queryClient.invalidateQueries({ queryKey: ["/api/admin/publishers/action-queue"] });
    toast({ title: message });
    setNote(null);
    setConfirmApprove(false);
    const idx = list.findIndex((a) => a.id === selected?.id);
    setSelectedId(list[idx + 1]?.id ?? list[idx - 1]?.id ?? null);
  };
  const onError = (error: unknown) =>
    toast({ title: "تعذر الإجراء", description: error instanceof Error ? error.message : undefined, variant: "destructive" });

  const approve = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/admin/publishers/articles/${id}/approve`, { method: "POST", headers: { "Content-Type": "application/json" } }),
    onSuccess: () => afterDecision("نُشرت المادة وخُصم خبر من باقة الوكالة"),
    onError,
  });
  const reject = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiRequest(`/api/admin/publishers/articles/${id}/reject`, { method: "POST", body: JSON.stringify({ reason }), headers: { "Content-Type": "application/json" } }),
    onSuccess: () => afterDecision("رُفضت المادة نهائيًا"),
    onError,
  });
  const requestChanges = useMutation({
    mutationFn: ({ id, notes }: { id: string; notes: string }) =>
      apiRequest(`/api/admin/publishers/articles/${id}/request-changes`, { method: "POST", body: JSON.stringify({ notes }), headers: { "Content-Type": "application/json" } }),
    onSuccess: () => afterDecision("أُعيدت المادة للوكالة مع ملاحظاتك"),
    onError,
  });
  const busy = approve.isPending || reject.isPending || requestChanges.isPending;

  const sendNote = () => {
    if (!selected || !note) return;
    const text = note.text.trim();
    if (note.mode === "return") {
      if (text.length < 5) return toast({ title: "اكتب ملاحظة واضحة للوكالة (5 أحرف على الأقل)", variant: "destructive" });
      requestChanges.mutate({ id: selected.id, notes: text });
    } else {
      if (!text) return toast({ title: "اكتب سبب الرفض", variant: "destructive" });
      reject.mutate({ id: selected.id, reason: text });
    }
  };

  const checks = selected ? hibrChecks(selected) : [];
  const firstIssue = checks.find((c) => c.tone !== "g");
  const canDecide = selected?.status === "draft" && selected.publisherStatus === "pending";

  const tips: PortalTip[] = [];
  if (selected && canDecide) {
    tips.push(
      firstIssue
        ? {
            say: (
              <>
                قرأت خبر «{selected.publisherName ?? "الوكالة"}»: {firstIssue.text}. أعِده بملاحظة جاهزة، أو وافق كما هو.
              </>
            ),
            target: "checks",
            home: true,
            action: { label: "إعادة بملاحظة", run: () => setNote({ mode: "return", text: firstIssue.text.includes("العنوان") ? QUICK_NOTES[0] : firstIssue.text.includes("صورة") ? QUICK_NOTES[1] : "" }) },
          }
        : {
            say: <>قرأت خبر «{selected.publisherName ?? "الوكالة"}» ولم أجد ما يمنع نشره. القرار لك.</>,
            target: "checks",
            home: true,
          },
    );
  } else if (!isLoading && filter === "pending" && list.length === 0) {
    tips.push({ say: <>انتهيت من كل ما ينتظر سبق. أخبرك حين تصل مادة جديدة.</>, home: true });
  }

  const preview = (a: QueueArticle) => {
    const tag = stateTag(a);
    const lead = (a.excerpt || a.contentLead || "").trim();
    const left = a.creditRemaining === "unlimited" ? "∞" : a.creditRemaining === null ? "—" : formatNumber(a.creditRemaining);
    return (
      <div className="pp-pv" data-testid={`preview-${a.id}`}>
        {a.imageUrl ? <div className="img" style={{ backgroundImage: `url(${a.imageUrl})` }} /> : null}
        <div className="body">
          <div className="pp-meta">
            {a.categoryName ? <span className="pp-tag t-b">{a.categoryName}</span> : null}
            <span>{a.publisherName ?? "وكالة"}</span>
            <span className={`pp-tag ${tag.tone}`}>{tag.text}</span>
            <span>
              {a.publisherSubmittedAt ? `أُرسل ${waitAge(a.publisherSubmittedAt).text}` : `أُنشئ ${formatDateShort(a.createdAt)}`}
            </span>
          </div>
          <h4>{a.title}</h4>
          {lead ? <p className="ex">{lead.length > 420 ? `${lead.slice(0, 420)}…` : lead}</p> : null}
          {a.publisherReviewNotes && a.publisherStatus === "needs_changes" ? (
            <p className="ex" style={{ color: "var(--pp-a)" }}>ملاحظتك السابقة: {a.publisherReviewNotes}</p>
          ) : null}
          <div className="pp-checks" data-pp-target="checks">
            {checks.map((c) => (
              <div key={c.text}>
                <i style={{ background: DOT[c.tone] }} />
                {c.text}
              </div>
            ))}
          </div>
          <div className="pp-meta">
            <CreditCard className="h-[15px] w-[15px]" />
            الموافقة تنشر الخبر وتخصم خبرًا من باقة الوكالة (المتبقي <Num>{left}</Num>)
            <Link href={`/article/${a.englishSlug || a.slug}`} target="_blank" style={{ color: "var(--pp-link)", display: "inline-flex", gap: 4, alignItems: "center" }}>
              <ExternalLink className="h-[14px] w-[14px]" />
              المعاينة الكاملة
            </Link>
          </div>
        </div>
        {note ? (
          <div className="pp-note">
            {note.mode === "return" ? (
              <div className="pp-chips" style={{ marginBottom: 8 }}>
                {QUICK_NOTES.map((q) => (
                  <Chip key={q} onClick={() => setNote({ ...note, text: note.text ? `${note.text}\n${q}` : q })}>
                    {q.replace(/\.$/, "")}
                  </Chip>
                ))}
              </div>
            ) : null}
            <textarea
              autoFocus
              value={note.text}
              onChange={(e) => setNote({ ...note, text: e.target.value })}
              placeholder={note.mode === "return" ? "ملاحظاتك للوكالة، تصلها مع المادة" : "سبب الرفض النهائي، يصل للوكالة"}
              data-testid="textarea-reject-reason"
            />
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button type="button" className={`pp-btn sm ${note.mode === "return" ? "p" : "t"}`} disabled={busy} onClick={sendNote} data-testid="button-confirm">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : note.mode === "return" ? <Undo2 className="h-4 w-4" /> : null}
                {note.mode === "return" ? "أعِدها للوكالة" : "تأكيد الرفض"}
              </button>
              <button type="button" className="pp-btn sm s" onClick={() => setNote(null)} data-testid="button-cancel">
                إلغاء
              </button>
            </div>
          </div>
        ) : null}
        {canDecide ? (
          <div className="pp-actbar">
            <button
              type="button"
              className="pp-btn p"
              disabled={busy}
              onClick={() => (confirmApprove ? approve.mutate(a.id) : setConfirmApprove(true))}
              data-testid={`button-approve-${a.id}`}
            >
              {approve.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-[18px] w-[18px]" />}
              {confirmApprove ? "اضغط مرة أخرى للنشر" : "موافقة ونشر"}
            </button>
            <button type="button" className="pp-btn sb" disabled={busy} onClick={() => setNote({ mode: "return", text: "" })} data-testid={`button-request-changes-${a.id}`}>
              <Undo2 className="h-[18px] w-[18px]" />
              إعادة بملاحظات
            </button>
            <span style={{ flex: 1 }} />
            <button type="button" className="pp-btn t" disabled={busy} onClick={() => setNote({ mode: "reject", text: "" })} data-testid={`button-reject-${a.id}`}>
              رفض نهائي
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-[1400px] pb-10" dir="rtl">
        <PortalRoot>
          <PortalPage bot="hibr" tips={tips} pageKey={`admin-publishers-review-${selected?.id ?? "none"}`}>
            <PageTop
              title="إدارة الناشرين"
              sub="الوكالات التي تنشر في سبق: باقاتها، وموادها، وما ينتظر قرارك."
            />
            <div style={{ marginBottom: 18 }}>
              <AdminPublisherNav />
            </div>
            <PortalHero
              compact
              eyebrow="مراجعة مواد الوكالات"
              big={
                <>
                  <Num>{formatNumber(pendingCount)}</Num> بانتظار المراجعة
                </>
              }
              say={pendingCount ? "الأقدم أولًا. حِبر قرأ كل مادة قبلك ووضع ملاحظاته تحت النص." : "انتهيت من كل ما ينتظر سبق."}
            />
            <div className="pp-tools">
              <div className="pp-chips">
                {FILTERS.map((f) => (
                  <Chip
                    key={f.key}
                    on={filter === f.key}
                    onClick={() => {
                      setFilter(f.key);
                      setSelectedId(null);
                      setPage(1);
                    }}
                    count={f.key === "pending" ? pendingCount : f.key === "returned" ? returnedCount : undefined}
                    testId={`filter-${f.key}`}
                  >
                    {f.label}
                  </Chip>
                ))}
              </div>
              <SearchBox value={search} onChange={setSearch} placeholder="ابحث بعنوان أو وكالة" testId="input-search" />
            </div>
            <div className="pp-split">
              <div className="pp-cards" data-testid="review-queue">
                {isLoading ? (
                  <Skeleton className="h-40 rounded-2xl" />
                ) : list.length === 0 ? (
                  <div className="pp-card">
                    <div className="pp-empty" style={{ width: "100%" }}>القائمة فارغة</div>
                  </div>
                ) : (
                  list.map((a) => {
                    const age = waitAge(a.publisherSubmittedAt ?? a.createdAt);
                    const on = selected?.id === a.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        className={`pp-q${on ? " on" : ""}`}
                        onClick={() => setSelectedId(a.id)}
                        data-testid={`row-article-${a.id}`}
                      >
                        {a.imageUrl ? <img className="pp-thumb" src={a.imageUrl} alt="" style={{ width: 64, height: 48 }} /> : null}
                        <div className="pp-tx">
                          <b style={{ fontSize: 14, lineHeight: 1.5 }}>{a.title}</b>
                          <div className="pp-meta">
                            <span>{a.publisherName ?? "وكالة"}</span>
                            {a.publisherStatus === "pending" && a.status === "draft" ? (
                              <span className={`pp-age ${age.tone}`}>{age.text}</span>
                            ) : (
                              <span className={`pp-tag ${stateTag(a).tone}`}>{stateTag(a).text}</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
                {totalPages > 1 ? (
                  <div className="pp-row" style={{ justifyContent: "space-between" }}>
                    <small style={{ color: "var(--pp-ink3)" }} data-testid="text-pagination-info">
                      صفحة <Num>{page}</Num> من <Num>{totalPages}</Num>
                    </small>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" className="pp-btn sm s" onClick={() => { setPage((p) => Math.max(1, p - 1)); setSelectedId(null); }} disabled={page === 1} data-testid="button-prev-page">
                        السابق
                      </button>
                      <button type="button" className="pp-btn sm s" onClick={() => { setPage((p) => Math.min(totalPages, p + 1)); setSelectedId(null); }} disabled={page >= totalPages} data-testid="button-next-page">
                        التالي
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
              {selected ? (
                preview(selected)
              ) : (
                <div className="pp-pv">
                  <div className="pp-empty" style={{ padding: "70px 20px" }}>
                    {filter === "pending" ? "لا شيء ينتظر سبق الآن." : "اختر مادة لعرضها."}
                  </div>
                </div>
              )}
            </div>
          </PortalPage>
        </PortalRoot>
      </div>
    </DashboardLayout>
  );
}
