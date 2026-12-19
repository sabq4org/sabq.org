/**
 * ملف الوكالة لمسؤول النظام (تصور 2026-12-15، https://claude.ai/artifact/RSre21DsuLaQ8mRSi9made):
 * بطاقة صغيرة مع «سَنَد» والرصيد، ثم أربع لوحات: الأداء، الأخبار، الباقة والرصيد، الفريق والإعدادات.
 * كل أفعال الصفحة السابقة باقية: تعديل البيانات، تعليق/تفعيل، إضافة باقة، تعديل الانتهاء،
 * إيقاف باقة، المستخدمون، المحررون، النشر الاجتماعي، وتصفح الأخبار.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useRoute } from "wouter";
import {
  BarChart3,
  Calendar,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Eye,
  FileText,
  Hash,
  Infinity as InfinityIcon,
  Mail,
  MapPin,
  PenLine,
  Phone,
  Plus,
  Power,
  Share2,
  StickyNote,
  User,
  X,
} from "lucide-react";
import { useRoleProtection } from "@/hooks/useRoleProtection";
import { DashboardLayout } from "@/components/DashboardLayout";
import { AdminPublisherNav } from "@/components/admin/publishers/AdminPublisherNav";
import { AddCreditPackageDialog } from "@/components/admin/publishers/AddCreditPackageDialog";
import { EditCreditExpiryDialog } from "@/components/admin/publishers/EditCreditExpiryDialog";
import { PublisherFreeTweetModeRow, PublisherSocialModeCard } from "@/components/admin/publishers/PublisherSocialModeCard";
import { CreatePublisherDialog } from "@/components/admin/publishers/CreatePublisherDialog";
import { PublisherMembersCard } from "@/components/admin/publishers/PublisherMembersCard";
import { PublisherEditorsCard } from "@/components/admin/publishers/PublisherEditorsCard";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AgencyMark, Chip, Num, PortalPage, PortalRoot, SearchBox } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { TEAM_CSS, agoAr, dateAr, formatCount } from "@/components/team-pages/teamUi";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import type { Publisher, PublisherCredit } from "@shared/schema";

type AgencyFile = {
  monthPublished: number;
  prevSamePeriod: number;
  monthViews: number;
  pending: number;
  pendingOldestAt: string | null;
  counts: { all: number; published: number; pending: number; needs_changes: number; rejected: number };
  daily30: number[];
  top: Array<{ id: string; title: string; slug: string | null; englishSlug: string | null; views: number; vsUsual: number | null }>;
};

type ArticleRow = {
  id: string;
  title: string;
  slug: string | null;
  englishSlug: string | null;
  status: string;
  publisherStatus: string | null;
  publisherReviewNotes?: string | null;
  views: number | null;
  createdAt: string;
  publishedAt: string | null;
  publisherSubmittedAt?: string | null;
  vsUsual?: { ratio: number } | null;
};

type Member = { id: string; firstName: string | null; lastName: string | null; email: string; isOwner: boolean; lastLoginAt?: string | null };

type Tab = "perf" | "news" | "pkg" | "team";
type NewsFilter = "all" | "published" | "pending" | "needs_changes" | "rejected";

const NEWS_FILTERS: Array<{ key: NewsFilter; label: string }> = [
  { key: "all", label: "الكل" },
  { key: "published", label: "منشور" },
  { key: "pending", label: "بانتظار المراجعة" },
  { key: "needs_changes", label: "أُعيد للتعديل" },
  { key: "rejected", label: "مرفوض" },
];

const DAY_MS = 86_400_000;
const PAGE_SIZE = 10;

function articleMeta(a: ArticleRow): { label: string; tone: string; key: NewsFilter | "draft" } {
  if (a.status === "published") return { label: "منشور", tone: "t-g", key: "published" };
  if (a.status === "archived" || a.publisherStatus === "rejected") return { label: "مرفوض", tone: "t-r", key: "rejected" };
  if (a.publisherStatus === "needs_changes") return { label: "أُعيد للتعديل", tone: "t-a", key: "needs_changes" };
  if (a.publisherStatus === "pending") return { label: "بانتظار المراجعة", tone: "t-v", key: "pending" };
  return { label: "مسودة", tone: "t-n", key: "draft" };
}

const memberName = (m: Member) => [m.firstName, m.lastName].filter(Boolean).join(" ") || m.email;
const articleHref = (a: { slug: string | null; englishSlug: string | null }) => `/article/${a.englishSlug || a.slug}`;

function isLive(c: PublisherCredit, now = Date.now()) {
  return c.isActive && (!c.expiryDate || new Date(c.expiryDate).getTime() >= now);
}

function CopyBtn({ value, label }: { value: string; label: string }) {
  const { toast } = useToast();
  return (
    <button
      type="button"
      className="pp-btn sm sb"
      title={`نسخ ${label}`}
      aria-label={`نسخ ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          toast({ title: `نُسخ ${label}` });
        } catch {
          toast({ title: "تعذر النسخ", variant: "destructive" });
        }
      }}
    >
      <Copy className="h-4 w-4" />
      نسخ
    </button>
  );
}

function InfoRow({ icon, label, value, copy }: { icon: ReactNode; label: string; value: ReactNode; copy?: string }) {
  return (
    <div className="pp-row">
      <div className="pp-ico c-n">{icon}</div>
      <div className="pp-tx">
        <small>{label}</small>
        <b style={{ fontSize: 14 }}>
          <bdi>{value}</bdi>
        </b>
      </div>
      {copy ? <CopyBtn value={copy} label={label} /> : null}
    </div>
  );
}

export default function AdminPublisherDetails() {
  useRoleProtection("admin");
  const [, params] = useRoute("/dashboard/admin/publishers/:id");
  const [, navigate] = useLocation();
  const publisherId = params?.id;
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<Tab>("perf");
  const [newsFilter, setNewsFilter] = useState<NewsFilter>("all");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [showEditDialog, setShowEditDialog] = useState(false);
  const [editingExpiry, setEditingExpiry] = useState<PublisherCredit | null>(null);
  const [showAddPackageDialog, setShowAddPackageDialog] = useState(false);
  const [showSuspendConfirm, setShowSuspendConfirm] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => setPage(1), [newsFilter, debounced]);

  const base = `/api/admin/publishers/${publisherId}`;
  const { data: publisher, isLoading } = useQuery<Publisher>({
    queryKey: [base],
    enabled: !!publisherId,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const { data: creditsRaw } = useQuery<PublisherCredit[]>({
    queryKey: [`${base}/credits`],
    enabled: !!publisherId,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const credits = Array.isArray(creditsRaw) ? creditsRaw : [];
  const { data: file, isLoading: fileLoading } = useQuery<AgencyFile>({
    queryKey: [`${base}/file`],
    enabled: !!publisherId,
  });
  const { data: membersData } = useQuery<{ members: Member[] }>({
    queryKey: [`${base}/members`],
    enabled: !!publisherId,
  });
  const members = Array.isArray(membersData?.members) ? membersData!.members : [];
  const owner = members.find((m) => m.isOwner);

  const articlesParams: Record<string, string | number> = { page, limit: PAGE_SIZE };
  if (newsFilter !== "all") articlesParams.status = newsFilter;
  if (debounced) articlesParams.searchQuery = debounced;
  const { data: articlesRaw, isLoading: articlesLoading } = useQuery<{ articles: ArticleRow[]; total: number }>({
    queryKey: [`${base}/articles`, articlesParams],
    enabled: !!publisherId && tab === "news",
  });
  const articles = Array.isArray(articlesRaw?.articles) ? articlesRaw!.articles : [];
  const articlesTotal = Number(articlesRaw?.total) || 0;
  const totalPages = Math.max(1, Math.ceil(articlesTotal / PAGE_SIZE));

  const toggleActiveMutation = useMutation({
    mutationFn: async (isActive: boolean) =>
      apiRequest(base, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: (_result, isActive) => {
      queryClient.invalidateQueries({ queryKey: [base] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/publishers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/publishers/rich-list"] });
      toast({
        title: isActive ? "تم التفعيل" : "تم التعليق",
        description: isActive
          ? "عادت الوكالة نشطة ويمكن لأعضائها الدخول والنشر"
          : "عُلقت الوكالة. لن يدخل أعضاؤها البوابة ولن تصلها تنبيهات",
      });
      setShowSuspendConfirm(false);
    },
    onError: (error: any) => {
      toast({ title: "خطأ", description: error.message || "فشل في تحديث حالة الوكالة", variant: "destructive" });
      setShowSuspendConfirm(false);
    },
  });

  const deactivateCreditMutation = useMutation({
    mutationFn: async (creditId: string) =>
      apiRequest(`${base}/credits/${creditId}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: false }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`${base}/credits`] });
      queryClient.invalidateQueries({ queryKey: [`/api/admin/publisher-reports/${publisherId}`] });
      toast({ title: "أُوقفت الباقة", description: "يبقى أثرها في كشف الباقات" });
    },
    onError: () => toast({ title: "خطأ", description: "فشل في إيقاف الباقة", variant: "destructive" }),
  });

  if (isLoading || !publisher) {
    return (
      <DashboardLayout>
        <div className="mx-auto max-w-[1400px] pb-10" dir="rtl">
          <PortalRoot>
            <div className="pp-page">
              {isLoading ? (
                <div className="pp-hero compact" style={{ minHeight: 140 }} aria-busy="true" />
              ) : (
                <div className="pp-grp">
                  <div className="pp-empty">الناشر غير موجود.</div>
                </div>
              )}
            </div>
          </PortalRoot>
        </div>
      </DashboardLayout>
    );
  }

  // ── الباقة ──
  const now = Date.now();
  const sortedCredits = [...credits].sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime());
  const liveCredits = sortedCredits.filter((c) => isLive(c, now));
  // نفس شروط getActivePublisherCredit في الخادم: بدأت، وفيها رصيد أو مفتوحة، والمفتوحة
  // أولًا ثم الأقرب انتهاءً. باقة تجديد لم تبدأ أو محدودة نفد رصيدها ليست «الحالية».
  const current =
    liveCredits
      .filter((c) => new Date(c.startDate).getTime() <= now && (c.isUnlimited || (c.remainingCredits ?? 0) > 0))
      .sort((a, b) => {
        if (a.isUnlimited !== b.isUnlimited) return a.isUnlimited ? -1 : 1;
        const ea = a.expiryDate ? new Date(a.expiryDate).getTime() : Infinity;
        const eb = b.expiryDate ? new Date(b.expiryDate).getTime() : Infinity;
        return ea - eb;
      })[0] ?? null;
  const unlimited = current?.isUnlimited ? current : null;
  const remaining = liveCredits.filter((c) => !c.isUnlimited && new Date(c.startDate).getTime() <= now).reduce((s, c) => s + (c.remainingCredits || 0), 0);
  const expiry = current?.expiryDate ?? null;
  const daysLeft = expiry ? Math.ceil((new Date(expiry).getTime() - now) / DAY_MS) : null;
  const totalDays =
    current?.expiryDate && current.startDate
      ? Math.max(1, Math.round((new Date(current.expiryDate).getTime() - new Date(current.startDate).getTime()) / DAY_MS))
      : null;
  const elapsedDays = current ? Math.max(0, Math.round((now - new Date(current.startDate).getTime()) / DAY_MS)) : 0;
  const elapsedPct = totalDays ? Math.min(100, Math.max(2, (elapsedDays / totalDays) * 100)) : 0;

  // ── الأداء ──
  const month = file?.monthPublished ?? 0;
  const delta = month - (file?.prevSamePeriod ?? 0);
  const counts = file?.counts;
  const returned = (counts?.needs_changes ?? 0) + (counts?.rejected ?? 0);
  const best = file?.top.find((t) => (t.vsUsual ?? 0) >= 1.5);
  const days = file?.daily30 ?? new Array(30).fill(0);
  const maxDay = Math.max(...days, 1);
  const socialMode = publisher.socialPublishMode === "off" || publisher.socialPublishMode === "direct" ? publisher.socialPublishMode : "approval";

  const openNews = (f: NewsFilter) => {
    setNewsFilter(f);
    setTab("news");
  };

  // نصائح سَنَد للوحة المفتوحة فقط: هدف في لوحة أخرى يترك البوت فوق أزرار لا تخصه.
  const allTips: Array<PortalTip & { onlyPerf?: boolean; onlyTab?: Tab; skipOn?: Tab }> = [];
  if (!publisher.isActive) {
    allTips.push({
      say: <>الوكالة معلّقة: أعضاؤها لا يدخلون البوابة ولا ينشرون حتى تعيد تفعيلها.</>,
      target: "pkg-aside",
      action: { label: "فعّلها", run: () => setShowSuspendConfirm(true) },
    });
  }
  if (best) {
    allTips.push({
      say: (
        <>
          خبر «{best.title.slice(0, 60)}» قُرئ <Num>{best.vsUsual}</Num> ضعف المعتاد في قسمه.
        </>
      ),
      target: "bars",
      onlyPerf: true,
    });
  }
  if (file?.pending) {
    allTips.push({
      say: (
        <>
          {file.pending === 1 ? "خبر واحد ينتظر" : <><Num>{file.pending}</Num> أخبار تنتظر</>} مراجعتك
          {file.pendingOldestAt ? <>، أقدمها {agoAr(file.pendingOldestAt)}</> : null}.
        </>
      ),
      target: tab === "perf" ? "top" : "tabs",
      action: { label: "افتح الأخبار", run: () => openNews("pending") },
      skipOn: "news",
    });
  }
  if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 14) {
    allTips.push({
      say: <>باقتها تنتهي {daysLeft === 0 ? "اليوم" : `بعد ${daysLeft} ${daysLeft <= 10 ? "أيام" : "يومًا"}`}.</>,
      target: "pkg-aside",
      action: { label: "الباقة", run: () => setTab("pkg") },
    });
  } else if (!current && publisher.isActive) {
    allTips.push({
      say: <>لا باقة سارية لها الآن، فلا تستطيع النشر.</>,
      target: "pkg-aside",
      action: { label: "أضف باقة", run: () => setShowAddPackageDialog(true) },
    });
  }
  if (socialMode === "direct") {
    allTips.push({
      say: <>نشرها الاجتماعي فوري. إن أردت أن تمر منشوراتها على أطلس أولًا فغيّرها إلى «بموافقة».</>,
      target: "social",
      onlyTab: "team",
    });
  }
  const freeMode = publisher.freeTweetMode === "approval" || publisher.freeTweetMode === "direct" ? publisher.freeTweetMode : "off";
  allTips.push({
    say:
      freeMode === "off" ? (
        <>التغريدات المفردة مغلقة لهذه الوكالة. افتحها «بموافقة» إن طلبوا نشر إعلان أو تهنئة.</>
      ) : freeMode === "approval" ? (
        <>التغريدات المفردة بموافقة: كل تغريدة تصلك أولًا، ويصلك واتساب وبريد كما في طلبات الأخبار.</>
      ) : (
        <>التغريدات المفردة فورية: تخرج على حساب سبق مباشرة. أنصح بها فقط لوكالة تثق بها.</>
      ),
    target: "free-tweets",
    onlyTab: "team",
  });
  if (owner && !owner.lastLoginAt) {
    allTips.push({
      say: <>{memberName(owner)} لم يدخل البوابة بعد.</>,
      target: "tabs",
      action: { label: "افتح الفريق", run: () => setTab("team") },
    });
  }
  const tips: PortalTip[] = allTips
    .filter((t) => (!t.onlyPerf || tab === "perf") && (!t.onlyTab || t.onlyTab === tab) && t.skipOn !== tab)
    .map(({ onlyPerf: _o, onlyTab: _t, skipOn: _s, ...t }) => t);
  if (!tips.length) {
    tips.push({
      say: month ? <>نشرت <Num>{month}</Num> {month === 1 ? "خبرًا" : "أخبار"} هذا الشهر. لا شيء ينتظر قرارك في ملفها.</> : <>لم تنشر خبرًا هذا الشهر بعد.</>,
      home: true,
    });
  }

  const insight = (
    <>
      نشرت <b className="pp-num">{month}</b> {month === 1 ? "خبرًا" : "أخبار"} هذا الشهر
      {best ? <>، وخبرها «{best.title.slice(0, 40)}{best.title.length > 40 ? "…" : ""}» قُرئ <b className="pp-num">{best.vsUsual}</b> ضعف المعتاد</> : null}.
      {file?.pending ? (
        <>
          {" "}
          {file.pending === 1 ? "خبر واحد ينتظر" : <><b className="pp-num">{file.pending}</b> أخبار تنتظر</>} مراجعتك.
        </>
      ) : null}
    </>
  );

  return (
    <DashboardLayout>
      <div className="mx-auto max-w-[1400px] pb-10" dir="rtl">
        <PortalRoot>
          <style>{TEAM_CSS}</style>
          <PortalPage bot="sanad" tips={tips} pageKey={`agency-file-${publisher.id}-${tab}`}>
            <div style={{ marginBottom: 16 }}>
              <AdminPublisherNav />
            </div>

            <section className="pp-hero compact" data-testid="agency-file-hero">
              <div className="pp-dock" data-pp-dock />
              <div className="pp-idc">
                <AgencyMark name={publisher.agencyName} logoUrl={publisher.logoUrl} size={64} />
                <div style={{ minWidth: 0 }}>
                  <div className="pp-eyebrow">
                    {publisher.kind === "individual" ? <span className="pp-tag t-b">فرد</span> : <span className="pp-tag t-n">جهة</span>}
                    {publisher.isActive ? <span className="pp-tag t-g">نشطة</span> : <span className="pp-tag t-r">معلّقة</span>}
                    <span className="pp-tag t-b">{publisher.autoPublish ? "نشر فوري" : "نشر بموافقة"}</span>
                    {unlimited ? (
                      <span className="pp-tag t-n">باقة مفتوحة</span>
                    ) : current ? (
                      <span className="pp-tag t-n">
                        رصيد <Num>{remaining}</Num>
                      </span>
                    ) : (
                      <span className="pp-tag t-a">بلا باقة سارية</span>
                    )}
                  </div>
                  <div className="pp-big">
                    <strong style={{ fontSize: 28 }} data-testid="text-page-title">
                      {publisher.agencyName}
                    </strong>
                    {publisher.agencyNameEn ? <span dir="ltr">{publisher.agencyNameEn}</span> : null}
                  </div>
                  <p className="pp-say" style={{ margin: 0 }}>
                    {fileLoading ? "…" : insight}
                  </p>
                </div>
              </div>
              <div className="pp-lic" data-pp-target="pkg-aside">
                <div className="r">
                  <span>الرصيد</span>
                  <b style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    {unlimited ? (
                      <>
                        <InfinityIcon className="h-4 w-4" style={{ color: "var(--pp-blue)" }} /> مفتوح
                      </>
                    ) : current ? (
                      <>
                        <Num>{remaining}</Num> {remaining === 1 ? "خبر" : "أخبار"}
                      </>
                    ) : (
                      "لا باقة"
                    )}
                  </b>
                </div>
                <div className="r">
                  <span>تنتهي الباقة</span>
                  <b>{expiry ? dateAr(expiry as unknown as string, true) : current ? "بلا تاريخ" : "—"}</b>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button type="button" className="pp-btn sm p" onClick={() => setTab("pkg")} data-testid="button-open-package">
                    <CreditCard className="h-4 w-4" />
                    الباقة
                  </button>
                  <button type="button" className="pp-btn sm s" onClick={() => setShowEditDialog(true)} data-testid="button-edit-publisher">
                    <PenLine className="h-4 w-4" />
                    عدّل البيانات
                  </button>
                </div>
              </div>
            </section>

            <div className="pp-tabs" role="tablist" data-pp-target="tabs">
              {(
                [
                  ["perf", "الأداء", null],
                  ["news", "الأخبار", counts?.all ?? null],
                  ["pkg", "الباقة والرصيد", null],
                  ["team", "الفريق والإعدادات", members.length || null],
                ] as Array<[Tab, string, number | null]>
              ).map(([k, label, n]) => (
                <button
                  key={k}
                  type="button"
                  role="tab"
                  aria-selected={tab === k}
                  className={tab === k ? "on" : ""}
                  onClick={() => setTab(k)}
                  data-testid={`tab-agency-${k}`}
                >
                  {label}
                  {n ? <em className="pp-num">{formatCount(n)}</em> : null}
                </button>
              ))}
            </div>

            {tab === "perf" ? (
              <>
                <div className="pp-kv">
                  <div>
                    <small>منشور هذا الشهر</small>
                    <b className="pp-num">{month}</b>
                    <em style={{ color: delta > 0 ? "var(--pp-g)" : delta < 0 ? "var(--pp-r)" : "var(--pp-ink3)" }}>
                      <Num>{delta > 0 ? `+${delta}` : delta}</Num> عن الفترة نفسها من الشهر الماضي
                    </em>
                  </div>
                  <div>
                    <small>قراءات أخبارها</small>
                    <b className="pp-num">{formatCount(file?.monthViews ?? 0)}</b>
                    <em style={{ color: "var(--pp-ink3)" }}>هذا الشهر</em>
                  </div>
                  <div>
                    <small>بانتظار المراجعة</small>
                    <b className="pp-num">{file?.pending ?? 0}</b>
                    <em style={{ color: "var(--pp-ink3)" }}>{file?.pendingOldestAt ? `أقدمه أُرسل ${agoAr(file.pendingOldestAt)}` : "لا شيء ينتظرك"}</em>
                  </div>
                  <div>
                    <small>أُعيد أو رُفض</small>
                    <b className="pp-num">{returned}</b>
                    <em style={{ color: "var(--pp-ink3)" }}>
                      من <Num>{formatCount(counts?.all ?? 0)}</Num> أرسلتها
                    </em>
                  </div>
                </div>
                <div className="pp-grid2">
                  <div className="pp-grp" style={{ margin: 0 }} data-pp-target="bars">
                    <div className="pp-sec" style={{ margin: "14px 18px 0" }}>
                      <h3>أخبارها يومًا بيوم</h3>
                      <small>آخر 30 يومًا</small>
                    </div>
                    <div className="pp-bars" style={{ gap: 4 }} aria-label="أخبارها المنشورة في آخر 30 يومًا">
                      {days.map((v, i) => (
                        <div key={i} className={`b${i === days.length - 1 ? " on" : ""}`} title={`${v}`}>
                          <i style={{ height: v ? `${(v / maxDay) * 100}%` : 3, maxWidth: 16, background: v ? undefined : "#EEF2F6" }} />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="pp-grp" style={{ margin: 0 }} data-pp-target="top">
                    <div className="pp-sec" style={{ margin: "14px 18px 6px" }}>
                      <h3>الأكثر قراءة</h3>
                      <small>هذا الشهر</small>
                    </div>
                    {file?.top.length ? (
                      file.top.slice(0, 3).map((t) => (
                        <a key={t.id} className="pp-row" href={articleHref(t)} target="_blank" rel="noopener noreferrer">
                          <div className="pp-tx">
                            <b style={{ fontSize: 14 }}>{t.title}</b>
                            <div className="pp-meta">
                              <span>
                                <Num>{formatCount(t.views)}</Num> قراءة
                              </span>
                              {t.vsUsual ? (
                                <span className={`pp-tag ${t.vsUsual >= 1 ? "t-g" : "t-n"}`}>
                                  <Num>{`${t.vsUsual}×`}</Num> المعتاد
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </a>
                      ))
                    ) : (
                      <div className="pp-empty">{fileLoading ? "جارٍ التحميل…" : "لم تنشر خبرًا هذا الشهر بعد."}</div>
                    )}
                  </div>
                </div>
              </>
            ) : tab === "news" ? (
              <>
                <div className="pp-tools">
                  <div className="pp-chips">
                    {NEWS_FILTERS.map((f) => (
                      <Chip key={f.key} on={newsFilter === f.key} onClick={() => setNewsFilter(f.key)} count={counts ? counts[f.key] : null} testId={`chip-news-${f.key}`}>
                        {f.label}
                      </Chip>
                    ))}
                  </div>
                  <SearchBox value={search} onChange={setSearch} placeholder="ابحث في عناوين أخبارها" testId="input-agency-news-search" />
                </div>
                <div className="pp-grp" data-pp-target="news">
                  {articlesLoading ? (
                    <div className="pp-empty">جارٍ التحميل…</div>
                  ) : articles.length === 0 ? (
                    <div className="pp-empty">{debounced ? "لا خبر بهذا العنوان." : "لا أخبار في هذه الحالة."}</div>
                  ) : (
                    articles.map((a) => {
                      const m = articleMeta(a);
                      return (
                        <div key={a.id} className="pp-row" data-testid={`agency-article-${a.id}`}>
                          <div className="pp-tx">
                            <b style={{ fontSize: 14.5 }}>{a.title}</b>
                            <div className="pp-meta">
                              <span className={`pp-tag ${m.tone}`}>{m.label}</span>
                              {m.key === "published" ? (
                                <span>{dateAr(a.publishedAt, true)}</span>
                              ) : m.key === "pending" ? (
                                <span>أُرسل {agoAr(a.publisherSubmittedAt || a.createdAt)}</span>
                              ) : m.key === "needs_changes" && a.publisherReviewNotes ? (
                                <span>ملاحظة: «{a.publisherReviewNotes.slice(0, 80)}»</span>
                              ) : (
                                <span>{dateAr(a.createdAt, true)}</span>
                              )}
                              {m.key === "published" ? (
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                                  <Eye className="h-3.5 w-3.5" />
                                  <Num>{formatCount(Number(a.views) || 0)}</Num>
                                </span>
                              ) : null}
                              {a.vsUsual ? (
                                <span className={`pp-tag ${a.vsUsual.ratio >= 1 ? "t-g" : "t-n"}`}>
                                  <Num>{`${a.vsUsual.ratio}×`}</Num> المعتاد
                                </span>
                              ) : null}
                            </div>
                          </div>
                          <div className="pp-end" style={{ gap: 6 }}>
                            {m.key === "published" ? (
                              <a className="pp-btn sm s" href={articleHref(a)} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="h-4 w-4" />
                                اعرض الخبر
                              </a>
                            ) : m.key === "pending" ? (
                              <button type="button" className="pp-btn sm p" onClick={() => navigate(`/dashboard/admin/publisher-articles?article=${encodeURIComponent(a.id)}`)}>
                                <Eye className="h-4 w-4" />
                                راجعه
                              </button>
                            ) : (
                              <Link href={`/dashboard/articles/${a.id}/edit`} className="pp-btn sm s">
                                <Eye className="h-4 w-4" />
                                اعرض
                              </Link>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                  <div className="pp-foot" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
                    <span>الأحدث أولًا، و«×المعتاد» قراءات الخبر مقارنة بالمعتاد في قسمه.</span>
                    {totalPages > 1 ? (
                      <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                        <button type="button" className="pp-btn sm s" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} data-testid="button-articles-prev">
                          السابق
                        </button>
                        <span data-testid="text-articles-pagination">
                          <Num>{page}</Num> من <Num>{totalPages}</Num>
                        </span>
                        <button type="button" className="pp-btn sm s" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} data-testid="button-articles-next">
                          التالي
                        </button>
                      </span>
                    ) : null}
                  </div>
                </div>
              </>
            ) : tab === "pkg" ? (
              <div className="pp-grid2">
                <div className="pp-grp" style={{ margin: 0 }} data-pp-target="pkg">
                  <div className="pp-sec" style={{ margin: "14px 18px 4px" }}>
                    <h3>الباقة الحالية</h3>
                    {current ? <span className="pp-tag t-g">سارية</span> : <span className="pp-tag t-a">لا باقة سارية</span>}
                  </div>
                  <div style={{ padding: "4px 18px 16px" }}>
                    {current ? (
                      <>
                        <div className="pp-big" style={{ margin: 0 }}>
                          <strong style={{ fontSize: 34, display: "inline-flex", alignItems: "center", gap: 8 }}>
                            {unlimited ? (
                              <>
                                <InfinityIcon className="h-[30px] w-[30px]" style={{ color: "var(--pp-blue)" }} /> مفتوحة
                              </>
                            ) : (
                              <>
                                <Num>{remaining}</Num> <span style={{ fontSize: 16, color: "var(--pp-ink2)", fontWeight: 500 }}>خبرًا متبقيًا</span>
                              </>
                            )}
                          </strong>
                        </div>
                        <p className="pp-say" style={{ margin: "2px 0 12px" }}>
                          {unlimited ? (
                            <>
                              بلا حد للأخبار. استخدمت منها <b className="pp-num">{current.usedCredits}</b> {current.usedCredits === 1 ? "خبرًا" : "أخبار"}
                            </>
                          ) : (
                            <>
                              استخدمت <b className="pp-num">{current.usedCredits}</b> من <b className="pp-num">{current.totalCredits}</b>
                            </>
                          )}
                          {expiry ? <>، وتنتهي في <b>{dateAr(expiry as unknown as string, true)}</b></> : null}.
                        </p>
                        {totalDays ? (
                          <>
                            <div className="pp-bar" style={{ height: 8 }}>
                              <i style={{ width: `${elapsedPct}%` }} />
                            </div>
                            <div className="pp-meta" style={{ marginTop: 6 }}>
                              <span>
                                مضى <Num>{Math.min(elapsedDays, totalDays)}</Num> يومًا من <Num>{totalDays}</Num>
                              </span>
                            </div>
                          </>
                        ) : null}
                      </>
                    ) : (
                      <p className="pp-say" style={{ margin: 0 }}>
                        لا تستطيع الوكالة النشر دون باقة سارية. أضف لها باقة جديدة.
                      </p>
                    )}
                  </div>
                  <div className="pp-actbar">
                    <button type="button" className="pp-btn p" onClick={() => setShowAddPackageDialog(true)} data-testid="button-add-package">
                      <Plus className="h-[18px] w-[18px]" />
                      أضف باقة
                    </button>
                    {current ? (
                      <button type="button" className="pp-btn sb" onClick={() => setEditingExpiry(current)} data-testid="button-edit-current-expiry">
                        <Calendar className="h-[18px] w-[18px]" />
                        عدّل تاريخ الانتهاء
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="pp-grp" style={{ margin: 0 }}>
                  <div className="pp-sec" style={{ margin: "14px 18px 4px" }}>
                    <h3>كشف الباقات</h3>
                    <small>الأحدث أولًا</small>
                  </div>
                  {sortedCredits.length === 0 ? (
                    <div className="pp-empty">لا باقات بعد.</div>
                  ) : (
                    sortedCredits.map((c) => {
                      const expired = !!c.expiryDate && new Date(c.expiryDate).getTime() < now;
                      const status = !c.isActive
                        ? { l: "موقوفة", t: "t-n" }
                        : expired
                          ? { l: "انتهت", t: "t-n" }
                          : new Date(c.startDate).getTime() > now
                            ? { l: "تبدأ لاحقًا", t: "t-b" }
                            : !c.isUnlimited && c.remainingCredits === 0
                              ? { l: "نفدت", t: "t-a" }
                              : { l: "سارية", t: "t-g" };
                      return (
                        <div key={c.id} className="pp-row" data-testid={`row-credit-${c.id}`}>
                          <div className="pp-ico c-n">
                            <CreditCard className="h-[18px] w-[18px]" />
                          </div>
                          <div className="pp-tx">
                            <b style={{ fontSize: 14 }}>{c.packageName}</b>
                            <small>
                              <bdi>{dateAr(c.startDate as unknown as string, true)}</bdi>
                              {c.expiryDate ? (
                                <>
                                  {" "}
                                  إلى <bdi>{dateAr(c.expiryDate as unknown as string, true)}</bdi>
                                </>
                              ) : null}
                            </small>
                          </div>
                          <div className="pp-end" style={{ flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                            <span className={`pp-tag ${status.t}`}>{status.l}</span>
                            <small style={{ color: "var(--pp-ink3)" }}>
                              {c.isUnlimited ? (
                                <>
                                  ∞ · استُخدم <Num>{c.usedCredits}</Num>
                                </>
                              ) : (
                                <>
                                  <Num>{c.usedCredits}</Num> من <Num>{c.totalCredits}</Num>
                                </>
                              )}
                            </small>
                          </div>
                          {c.isActive ? (
                            <div style={{ display: "flex", gap: 4 }}>
                              <button
                                type="button"
                                className="pp-btn sm s"
                                title="عدّل تاريخ الانتهاء"
                                aria-label={`عدّل تاريخ انتهاء ${c.packageName}`}
                                onClick={() => setEditingExpiry(c)}
                                data-testid={`button-edit-expiry-${c.id}`}
                              >
                                <Calendar className="h-4 w-4" />
                              </button>
                              {!expired ? (
                                <button
                                  type="button"
                                  className="pp-btn sm t"
                                  title="أوقف الباقة"
                                  aria-label={`أوقف ${c.packageName}`}
                                  disabled={deactivateCreditMutation.isPending}
                                  onClick={() => deactivateCreditMutation.mutate(c.id)}
                                  data-testid={`button-deactivate-${c.id}`}
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })
                  )}
                  <div className="pp-foot">
                    <CreditCard className="h-[15px] w-[15px]" style={{ flex: "none", marginTop: 2 }} />
                    إيقاف باقة سارية من زر × بجانبها، ويبقى أثرها في الكشف.
                  </div>
                </div>
              </div>
            ) : (
              <>
              <div className="pp-grid2">
                <div className="pp-grp" style={{ margin: 0 }} data-pp-target="info">
                  <div className="pp-sec" style={{ margin: "14px 18px 4px" }}>
                    <h3>معلومات الناشر</h3>
                    <button type="button" className="pp-btn sm s" onClick={() => setShowEditDialog(true)}>
                      <PenLine className="h-4 w-4" />
                      عدّل
                    </button>
                  </div>
                  <InfoRow icon={<User className="h-[18px] w-[18px]" />} label="الشخص المسؤول" value={publisher.contactPerson} />
                  <InfoRow icon={<Mail className="h-[18px] w-[18px]" />} label="البريد" value={publisher.email} copy={publisher.email} />
                  {publisher.phoneNumber ? (
                    <InfoRow icon={<Phone className="h-[18px] w-[18px]" />} label="الجوال" value={publisher.phoneNumber} copy={publisher.phoneNumber} />
                  ) : null}
                  {publisher.kind === "individual" ? (
                    <div className="px-[18px] py-3 text-[13px] leading-relaxed" style={{ color: "var(--pp-ink3)" }}>
                      فرد: لا سجل تجاري ولا رقم ضريبي ولا عنوان. هذه الحقول لا تظهر أصلًا.
                    </div>
                  ) : null}
                  {publisher.kind === "individual" ? null : publisher.commercialRegistration ? (
                    <InfoRow icon={<FileText className="h-[18px] w-[18px]" />} label="السجل التجاري" value={publisher.commercialRegistration} copy={publisher.commercialRegistration} />
                  ) : null}
                  {publisher.kind === "individual" ? null : publisher.taxNumber ? (
                    <InfoRow icon={<Hash className="h-[18px] w-[18px]" />} label="الرقم الضريبي" value={publisher.taxNumber} copy={publisher.taxNumber} />
                  ) : null}
                  {publisher.kind === "individual" || !publisher.address ? null : <InfoRow icon={<MapPin className="h-[18px] w-[18px]" />} label="العنوان" value={publisher.address} />}
                  {publisher.notes ? <InfoRow icon={<StickyNote className="h-[18px] w-[18px]" />} label="ملاحظات" value={publisher.notes} /> : null}
                  <InfoRow icon={<Calendar className="h-[18px] w-[18px]" />} label="تاريخ الإنشاء" value={dateAr(publisher.createdAt as unknown as string, true)} />
                </div>
                <div style={{ display: "grid", gap: 16, alignContent: "start" }}>
                  <PublisherMembersCard publisherId={publisher.id} variant="portal" />
                  <PublisherEditorsCard publisherId={publisher.id} publisherName={publisher.agencyName} variant="portal" />
                  <div className="pp-grp" style={{ margin: 0 }}>
                    <div className="pp-row">
                      <div className={`pp-ico ${publisher.isActive ? "c-r" : "c-g"}`}>
                        <Power className="h-[18px] w-[18px]" />
                      </div>
                      <div className="pp-tx">
                        <b style={{ fontSize: 14 }}>{publisher.isActive ? (publisher.kind === "individual" ? "تعليق الحساب" : "تعليق الوكالة") : (publisher.kind === "individual" ? "تفعيل الحساب" : "تفعيل الوكالة")}</b>
                        <small>{publisher.isActive ? "يوقف الدخول والنشر حتى تعيد التفعيل." : "يعيد الدخول والنشر حسب الباقة."}</small>
                      </div>
                      <button
                        type="button"
                        className="pp-btn sm sb"
                        style={publisher.isActive ? { color: "var(--pp-r)", background: "var(--pp-rs)" } : undefined}
                        onClick={() => setShowSuspendConfirm(true)}
                        data-testid="button-toggle-active"
                      >
                        {publisher.isActive ? "علّق" : "فعّل"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
              <div className="pp-sec" style={{ marginTop: 18 }}>
                <h3>
                  <Share2 className="h-[18px] w-[18px]" />
                  النشر على حساب سبق في إكس
                </h3>
              </div>
              <div className="pp-grp">
                <PublisherSocialModeCard publisherId={publisher.id} mode={publisher.socialPublishMode} variant="row" />
                <PublisherFreeTweetModeRow publisherId={publisher.id} mode={publisher.freeTweetMode} />
                <div className="pp-foot">
                  <Clock className="h-[15px] w-[15px]" style={{ flex: "none", marginTop: 2 }} />
                  الإعدادان مستقلان: يمكن إغلاق التغريدات المفردة وترك تغريدات الأخبار مفتوحة، أو العكس. الافتراضي لكل الوكالات: مغلق.
                </div>
              </div>
              </>
            )}
          </PortalPage>
        </PortalRoot>

        <EditCreditExpiryDialog publisherId={publisher.id} credit={editingExpiry} onClose={() => setEditingExpiry(null)} />
        {showEditDialog ? <CreatePublisherDialog open={showEditDialog} onOpenChange={setShowEditDialog} publisher={publisher} mode="edit" /> : null}
        {showAddPackageDialog ? (
          <AddCreditPackageDialog open={showAddPackageDialog} onOpenChange={setShowAddPackageDialog} publisherId={publisher.id} />
        ) : null}
        <AlertDialog open={showSuspendConfirm} onOpenChange={setShowSuspendConfirm}>
          <AlertDialogContent data-testid="dialog-toggle-active">
            <AlertDialogHeader>
              <AlertDialogTitle>{publisher.isActive ? (publisher.kind === "individual" ? "تعليق الحساب" : "تعليق الوكالة") : (publisher.kind === "individual" ? "تفعيل الحساب" : "تفعيل الوكالة")}</AlertDialogTitle>
              <AlertDialogDescription>
                {publisher.isActive
                  ? `سيُحجب دخول كل أعضاء «${publisher.agencyName}» إلى بوابة الناشر فورًا، ويتوقف النشر، ولن تصلهم أي تنبيهات أو تقارير حتى إعادة التفعيل.`
                  : `ستعود «${publisher.agencyName}» نشطة: يدخل أعضاؤها البوابة وينشرون حسب باقتهم، وتصلهم التنبيهات والتقارير.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={toggleActiveMutation.isPending}>إلغاء</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => toggleActiveMutation.mutate(!publisher.isActive)}
                disabled={toggleActiveMutation.isPending}
                className={publisher.isActive ? "bg-destructive text-destructive-foreground hover:bg-destructive/90" : undefined}
              >
                {publisher.isActive ? "تأكيد التعليق" : "تأكيد التفعيل"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </DashboardLayout>
  );
}
