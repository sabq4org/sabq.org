import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock3,
  FileText,
  Hand,
  History,
  Link2,
  Loader2,
  MessageSquare,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  X,
} from "lucide-react";
import { ServiceGuideDeskEdition } from "./ServiceGuideDeskEdition";
import { VisitorQuestionsPanel } from "./VisitorQuestionsPanel";
import { DashboardLayout } from "@/components/DashboardLayout";
import { apiRequest } from "@/lib/queryClient";
import type {
  DeskAction,
  DeskCommand,
  DeskItem,
  DeskOverview,
  DeskOutput,
  DeskReport,
  DeskState,
} from "@shared/servicePages/guideDesk";
import { useAuth, hasRole } from "@/hooks/useAuth";
import "@/styles/service-guide-desk.css";

type TabId = "all" | "opportunities" | "progress" | "drafts" | "decision" | "published" | "covered";
type DialogId = "runs" | "edition" | "retain" | "escalate" | "return" | "covered" | null;
type DeskRow = { key: string; kind: "item"; value: DeskItem } | { key: string; kind: "output"; value: DeskOutput };

const TABS: { id: TabId; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "opportunities", label: "الفرص" },
  { id: "progress", label: "قيد التحرير" },
  { id: "drafts", label: "المسودات" },
  { id: "decision", label: "تحتاج قرارك" },
  { id: "published", label: "المنشورات" },
  { id: "covered", label: "المكتفى بها" },
];

const STATE_LABELS: Record<DeskState, string> = {
  new: "رصد جديد",
  assigned: "لدى مُعين",
  draft: "مسودة",
  review: "بانتظار قرار",
  covered: "مكتفٍ بالتغطية",
  linked: "مسودة مرتبطة",
};

const STATE_CLASS: Record<DeskState, string> = {
  new: "s0",
  assigned: "s1",
  draft: "s2",
  review: "s3",
  covered: "s5",
  linked: "s2",
};

const EVENT_ACTOR: Record<DeskItem["events"][number]["by"], string> = {
  scout: "راصد إكس",
  monitor: "فحص المصدر",
  muse: "مُعين",
  admin: "المحرر",
};

const ERROR_LABELS: Record<string, string> = {
  admin_decision_required: "حسم هذا المقترح متاح للإدارة فقط.",
  stale_version: "تغيّرت هذه الفرصة منذ فتحها. حدّث القائمة قبل حفظ قرار جديد.",
  invalid_transition: "لم تعد هذه العملية متاحة مع الحالة الحالية.",
  invalid_target: "رابط دليل الخدمة لا يطابق موضوع الفرصة أو لم يعد متاحًا.",
  wrong_actor: "هذه العملية لا ينفذها حساب الإدارة في هذا المسار.",
  draft_mismatch: "المسودة المختارة لا تخص صاحب الفرصة أو موضوعها.",
  draft_already_linked: "المسودة مرتبطة بفرصة أخرى بالفعل.",
};

function formatError(error: unknown): string {
  const message = error instanceof Error ? error.message : "تعذّر تنفيذ العملية.";
  const code = Object.keys(ERROR_LABELS).find((key) => message.includes(key));
  return code ? ERROR_LABELS[code] : "تعذّرت العملية. أعد المحاولة وتحقق من الحالة الحالية.";
}

function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Riyadh",
  }).format(date);
}

const riyadhDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" });

function formatTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
    ...(riyadhDay.format(date) === riyadhDay.format(new Date()) ? {} : { day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Riyadh",
  }).format(date);
}

function normalize(value: string): string {
  return value.toLocaleLowerCase("ar").replace(/[أإآ]/g, "ا").replace(/[ًٌٍَُِّْـ]/g, "").trim();
}

function safeHref(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\/services\/[a-z0-9][a-z0-9-]{0,79}$/i.test(value)) return value;
  if (/^\/article\/[a-z0-9][a-z0-9-]{0,119}$/i.test(value)) return value;
  if (/^https:\/\/[^\s]+$/i.test(value)) return value;
  return null;
}

function linkLabel(value: string): string {
  if (/^\/services\//.test(value)) return value.replace("/services/", "").replaceAll("-", " ");
  if (/^\/article\//.test(value)) return "فتح الخبر";
  try {
    return new URL(value).hostname.replace(/^www\./, "");
  } catch {
    return "فتح المرجع";
  }
}

function ExternalSafeLink({ href, children }: { href: string | null | undefined; children?: ReactNode }) {
  const safe = safeHref(href);
  if (!safe) return <span className="sub">رابط غير متاح للعرض</span>;
  return (
    <a
      className="safe-link"
      href={safe}
      target={safe.startsWith("https:") ? "_blank" : undefined}
      rel={safe.startsWith("https:") ? "noopener noreferrer" : undefined}
    >
      {children ?? linkLabel(safe)} <ArrowUpLeft aria-hidden />
    </a>
  );
}

function isItemRow(row: DeskRow): row is Extract<DeskRow, { kind: "item" }> {
  return row.kind === "item";
}

function tabMatches(row: DeskRow, tab: TabId): boolean {
  if (tab === "all") return true;
  if (row.kind === "output") {
    if (tab === "published") return Boolean(row.value.publishedAt);
    if (tab === "drafts") return !row.value.publishedAt;
    return false;
  }
  const state = row.value.state;
  if (tab === "opportunities") return state === "new";
  if (tab === "progress") return state === "assigned";
  if (tab === "drafts") return state === "draft" || (state === "linked" && !row.value.publishedAt);
  if (tab === "decision") return state === "review";
  if (tab === "published") return Boolean(row.value.path && row.value.publishedAt);
  if (tab === "covered") return state === "covered";
  return true;
}

function rowDate(row: DeskRow): string {
  if (row.kind === "output") return row.value.publishedAt ?? row.value.createdAt;
  return row.value.state === "linked" && row.value.publishedAt ? row.value.publishedAt : row.value.updatedAt;
}

function rowSearchText(row: DeskRow): string {
  if (row.kind === "output") {
    return [row.value.title, topics[row.value.topic], row.value.kind, row.value.summary, ...row.value.steps].join(
      " ",
    );
  }
  return [
    row.value.question,
    topics[row.value.topic],
    row.value.intent,
    row.value.cycle,
    row.value.proposal ?? "",
    row.value.reason ?? "",
    ...row.value.signals.map((signal) => `${signal.handle} ${signal.summary}`),
  ].join(" ");
}

const topics: Record<string, string> = {
  citizen: "حساب المواطن",
  security: "الضمان الاجتماعي",
  education: "التعليم",
  salaries: "الرواتب",
  housing: "السكن",
  pensions: "التقاعد",
  government: "الخدمات الحكومية",
  bills: "الفواتير",
};
const eventNames: Record<string, string> = {
  dispatch: "إحالة إلى مُعين",
  monitor: "فحص المصدر",
  reopened: "إعادة المراجعة",
  edition_approved: "اعتماد النسخة لمُعين",
  retain: "الإبقاء على التغطية",
  signal_submitted: "تسليم إشارة",
  claim: "استلام الفرصة",
  draft: "حفظ مقترح",
  review: "إحالة للمراجعة",
  accept: "قبول الصياغة",
  escalate: "تصعيد للإدارة",
  published: "نشر بعد التحقق",
  return: "إعادة للتحرير",
  covered: "اكتفاء بالتغطية",
  link: "ربط مسودة",
};
function itemBadge(item: DeskItem) {
  const published = Boolean(item.state === "linked" && item.publishedAt && item.path);
  const label = item.escalated ? "لدى الإدارة"
    : item.state === "review" && item.reason?.startsWith("رد جديد · ") ? "رد جديد"
    : item.state === "review" && item.reason?.startsWith("مراجعة المصدر · ") ? "مراجعة المصدر"
    : item.state === "review" && item.reason?.startsWith("مقترح تصحيح · ") ? "مقترح تصحيح"
    : item.state === "assigned" && !item.owned ? "بانتظار الاستلام" : STATE_LABELS[item.state];
  return (
    <span className={`status ${published ? "s4" : STATE_CLASS[item.state]}`}>{published ? "منشور" : label}</span>
  );
}

function eventText(event: DeskItem["events"][number]): string {
  const note = event.note?.trim();
  return [eventNames[event.action] ?? "تحديث", note].filter(Boolean).join(" · ");
}

function useDeskDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const current = ref.current;
    current?.showModal();
    return () => current?.close();
  }, []);
  return ref;
}

function ReportsDialog({ reports, onClose }: { reports: DeskReport[]; onClose: () => void }) {
  const ref = useDeskDialog();
  return (
    <dialog ref={ref} className="runs-dialog" onCancel={onClose}>
      <div className="bar">
        <h2>سجل الجولة والمصادر</h2>
        <button type="button" aria-label="إغلاق" onClick={onClose}>
          <X />
        </button>
      </div>
      <p>
        يرصد راصد إكس ردود الجهات ويجمع المتشابه منها، ثم يقارن مُعين كل فرصة بتغطية سبق. الأوقات بتوقيت الرياض.
      </p>
      {reports.length === 0 ? (
        <div className="empty">لم يصل تقرير من الراصد بعد.</div>
      ) : (
        <div className="reports">
          {reports.map((report) => (
            <div className="info report" key={`${report.runKey}-${report.handle}-${report.createdAt}`}>
              <div className="meta">
                <bdi>{formatTime(report.createdAt)}</bdi>
                <span>{report.handle}</span>
              </div>
              <div>
                <strong>
                  {report.status === "ok"
                    ? "اكتملت القراءة · " + report.count
                    : report.status === "empty"
                      ? "جولة خالية"
                      : "فشلت القراءة"}
                </strong>
                <p>
                  {report.note ||
                    (report.status === "ok"
                      ? `تم جمع ${report.count} نتيجة.`
                      : report.status === "empty"
                        ? "لم تصل نتيجة جديدة من هذا الحساب."
                        : "تعذرت قراءة هذا الحساب في هذه الجولة.")}
                </p>
                <small>
                  {formatDateTime(report.createdAt)} · الجولة <bdi>{report.runKey}</bdi>
                </small>
              </div>
            </div>
          ))}
        </div>
      )}
      <button type="button" className="btn primary" onClick={onClose}>
        العودة للمكتب
      </button>
    </dialog>
  );
}

export default function ServiceGuideDesk() {
  const { user } = useAuth();
  const admin = hasRole(user, "admin");
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabId>("all");
  const [visitors, setVisitors] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [proposal, setProposal] = useState("");
  const [targetPath, setTargetPath] = useState("");
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState(false);
  const [dialog, setDialog] = useState<DialogId>(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const deskQuery = useInfiniteQuery<DeskOverview>({
    queryKey: ["/api/admin/service-guides/desk"],
    initialPageParam: 0,
    refetchOnWindowFocus: false,
    refetchInterval: dialog || editing ? false : 60000,
    retry: false,
    queryFn: ({ pageParam }) => apiRequest<DeskOverview>(`/api/admin/service-guides/desk?offset=${pageParam}`),
    getNextPageParam: (lastPage) => lastPage.next ?? undefined,
  });

  const rows = useMemo<DeskRow[]>(() => {
    const items = deskQuery.data?.pages.flatMap((page) => page.items) ?? [];
    const outputs = deskQuery.data?.pages.flatMap((page) => page.outputs) ?? [];
    return [
      ...items.map((value) => ({ key: `item:${value.id}`, kind: "item" as const, value })),
      ...outputs.map((value) => ({ key: `output:${value.id}`, kind: "output" as const, value })),
    ].sort((a, b) => new Date(rowDate(b)).getTime() - new Date(rowDate(a)).getTime());
  }, [deskQuery.data]);

  const visibleRows = useMemo(() => {
    const needle = normalize(query);
    return rows.filter(
      (row) => tabMatches(row, tab) && (!needle || normalize(rowSearchText(row)).includes(needle)),
    );
  }, [query, rows, tab]);

  const selectedRow = visibleRows.find((row) => row.key === selectedKey) ?? visibleRows[0] ?? null;
  const selectedItem = selectedRow && isItemRow(selectedRow) ? selectedRow.value : null;
  const dirty = Boolean(
    selectedItem &&
    (selectedItem.state === "draft" || selectedItem.state === "assigned") &&
    (proposal !== (selectedItem.proposal ?? "") || targetPath !== (selectedItem.targetPath ?? "")),
  );
  const mayLeave = () => !dirty || window.confirm("لديك تغييرات لم تحفظها. هل تريد تركها؟");
  const reports = deskQuery.data?.pages[0]?.runs ?? [];
  const today = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
    dateStyle: "full",
    timeZone: "Asia/Riyadh",
  }).format(new Date());

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3600);
  };

  // Switch the editor text before the newly selected item becomes interactive.
  useLayoutEffect(() => {
    setEditing(false);
    if (!selectedItem) {
      setProposal("");
      setTargetPath("");
      return;
    }
    setProposal(selectedItem.proposal ?? "");
    setTargetPath(selectedItem.targetPath ?? "");
    setReason(selectedItem.reason ?? "");
  }, [
    selectedItem?.id,
    selectedItem?.version,
    selectedItem?.proposal,
    selectedItem?.targetPath,
    selectedItem?.reason,
  ]);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const mutation = useMutation({
    mutationFn: async (command: DeskCommand) =>
      apiRequest<{ id: string; version: number; state: DeskState }>("/api/admin/service-guides/desk", {
        method: "POST",
        body: JSON.stringify(command),
      }),
    onSuccess: async (_, command) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/service-guides/desk"] });
      setDialog(null);
      showToast(command.action === "draft" ? "حُفظ المقترح" : "حُفظ القرار");
    },
    onError: (error) => {
      setDialog(null);
      showToast(formatError(error));
    },
  });

  const send = (action: DeskAction, extra: Partial<DeskCommand> = {}) => {
    if (!selectedItem || mutation.isPending) return;
    setSelectedKey("item:" + selectedItem.id);
    mutation.mutate({ id: selectedItem.id, version: selectedItem.version, action, ...extra } as DeskCommand);
  };

  const saveProposal = () => {
    const text = proposal.trim();
    if (!text) return showToast("اكتب المقترح قبل حفظه.");
    const target = targetPath.trim();
    if (!target && selectedItem?.targetPath) return showToast("أبقِ وجهة الدليل المحفوظة أو أدخل وجهة بديلة.");
    if (target && !/^\/services\/[a-z0-9][a-z0-9-]{0,79}$/.test(target))
      return showToast("رابط الدليل يجب أن يبدأ بـ /services/.");
    send("draft", { proposal: text, ...(target ? { targetPath: target } : {}) });
  };

  const submitReason = () => {
    const text = reason.trim();
    if (!text) return showToast("اكتب سبب القرار.");
    send(dialog === "retain" ? "retain" : dialog === "escalate" ? "escalate" : "return", { reason: text });
  };

  const submitCovered = () => {
    const target = targetPath.trim();
    const text = reason.trim();
    if (!/^\/services\/[a-z0-9][a-z0-9-]{0,79}$/.test(target)) return showToast("أدخل رابط دليل خدمة صالحًا.");
    if (!text) return showToast("اكتب سبب الاكتفاء بالتغطية.");
    send("covered", { targetPath: target, reason: text });
  };

  const chooseRow = (row: DeskRow) => {
    if (selectedRow?.key !== row.key && !mayLeave()) return;
    setSelectedKey(row.key);
    setReading(true);
    if (window.matchMedia("(max-width: 730px)").matches)
      requestAnimationFrame(() => {
        const sheet = document.getElementById("mueen-sheet");
        sheet?.focus({ preventScroll: true });
        sheet?.scrollIntoView({ block: "nearest" });
      });
  };

  const tabCount = (id: TabId) => rows.filter((row) => tabMatches(row, id)).length;

  const changeTab = (next: TabId) => {
    if (!mayLeave()) return;
    setTab(next);
    setVisitors(false);
    setReading(false);
    setSelectedKey(null);
  };

  return (
    <DashboardLayout fullBleed>
      <div className="mueen-desk" dir="rtl">
        <main className="wrap">
          <div className="bar intro">
            <div>
              <span className="eyebrow">التحرير والنشر · {today}</span>
              <h1>مكتب مُعين</h1>
              <p>جولة الخدمات: ما يرصده راصد إكس، وما يحرّره مُعين، وما ينتظر قرارك.</p>
            </div>
            <div className="flex">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  if (!mayLeave()) return;
                  setEditing(false);
                  setProposal(selectedItem?.proposal ?? "");
                  setTargetPath(selectedItem?.targetPath ?? "");
                  void deskQuery.refetch();
                }}
                disabled={deskQuery.isFetching}
              >
                <RefreshCw aria-hidden /> تحديث الجولة
              </button>
              <button type="button" className="btn" onClick={() => setDialog("runs")}>
                <History aria-hidden /> <span>سجل الجولة<span className="wide-only"> والمصادر</span></span>
              </button>
              {admin && (
                <a className="btn quiet" href="/dashboard/service-guides">
                  إدارة الأدلة <ArrowLeft aria-hidden />
                </a>
              )}
            </div>
          </div>

          <section className="route" aria-label="مسار الجولة">
            <button type="button" className="station" aria-pressed={!visitors && tab === "opportunities"} onClick={() => changeTab("opportunities")}>
              <img className="mascot" src="/desk-assets/mascots/nugget.webp" alt="" />
              <span className="label"><b>راصد إكس</b><small>فرص رصدها من ردود الجهات</small></span>
              <span className="num">{tabCount("opportunities")}</span>
            </button>
            <span className="flow" aria-hidden><i /><i /></span>
            <button type="button" className="station" aria-pressed={!visitors && tab === "progress"} onClick={() => changeTab("progress")}>
              <img className="mascot late" src="/desk-assets/mascots/jojo.webp" alt="" />
              <span className="label">
                <b>مُعين {tabCount("progress") > 0 && <span className="typing" aria-hidden><i /><i /><i /></span>}</b>
                <small>قيد التحقق والتحرير</small>
              </span>
              <span className="num">{tabCount("progress")}</span>
            </button>
            <span className="flow" aria-hidden><i /><i /></span>
            <button type="button" className="station decide" aria-pressed={!visitors && tab === "decision"} onClick={() => changeTab("decision")}>
              <span className="hand"><Hand aria-hidden /></span>
              <span className="label"><b>قرارك</b><small>صياغات تنتظر حسمك</small></span>
              <span className="num">{tabCount("decision")}</span>
            </button>
          </section>

          <nav className="tabs" aria-label="حالة المواد">
            {TABS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className={`tab${entry.id === "decision" ? " warn" : ""}`}
                aria-pressed={!visitors && tab === entry.id}
                onClick={() => changeTab(entry.id)}
              >
                {entry.label}
                <b>{tabCount(entry.id)}</b>
              </button>
            ))}
            {admin && (
              <button type="button" className="tab" aria-pressed={visitors} onClick={() => { if (mayLeave()) setVisitors(true); }}>
                أسئلة الزوار
              </button>
            )}
          </nav>

          {visitors && admin ? <VisitorQuestionsPanel onToast={showToast} /> : <section className={`paper${reading && selectedRow ? " reading" : ""}`}>
            <aside className="queue">
              <label className="search">
                <Search aria-hidden />
                <input
                  aria-label="البحث في الفرص"
                  value={query}
                  onChange={(event) => {
                    if (!mayLeave()) return;
                    setQuery(event.target.value);
                    setSelectedKey(null);
                    setReading(false);
                  }}
                  placeholder="ابحث في الأسئلة والجهات"
                  type="search"
                />
              </label>
              {deskQuery.isLoading ? (
                <div className="empty loading">
                  <Loader2 className="spin" aria-hidden /> جارٍ تحميل المكتب…
                </div>
              ) : deskQuery.isError ? (
                <div className="empty error-panel">
                  <ShieldAlert aria-hidden />
                  <strong>تعذّر تحميل المكتب</strong>
                  <p>تحقق من الجلسة ثم أعد المحاولة.</p>
                  <button type="button" className="btn" onClick={() => void deskQuery.refetch()}>
                    <RefreshCw aria-hidden /> إعادة المحاولة
                  </button>
                </div>
              ) : visibleRows.length === 0 ? (
                <div className="empty">
                  <FileText aria-hidden />
                  <strong>
                    {rows.length === 0 ? "لا توجد مواد في النطاق الحالي" : "لا توجد مواد بهذا الاختيار"}
                  </strong>
                  <p>
                    {rows.length === 0
                      ? "سيظهر هنا الرصد والمسودات والمنشورات الفعلية عند وصولها."
                      : "غيّر التبويب أو كلمة البحث لرؤية نتائج أخرى."}
                  </p>
                  {rows.length > 0 && (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setQuery("");
                        changeTab("all");
                      }}
                    >
                      عرض الجميع
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <div className="desk-list">
                    {visibleRows.map((row) => {
                      if (row.kind === "output") {
                        return (
                          <button
                            type="button"
                            className="row"
                            aria-current={selectedRow?.key === row.key}
                            key={row.key}
                            onClick={() => chooseRow(row)}
                          >
                            <div className="bar">
                              <span className={`status ${row.value.publishedAt ? "s4" : "s2"}`}>
                                {row.value.publishedAt ? "منشور" : "مسودة دليل"}
                              </span>
                              <bdi className="stamp">{formatTime(rowDate(row))}</bdi>
                            </div>
                            <strong>{row.value.title}</strong>
                            <div className="bar sub">
                              <span>{topics[row.value.topic]}</span>
                              <span className="meta">
                                <Link2 aria-hidden />{" "}
                                {row.value.kind === "news"
                                  ? "خبر"
                                  : row.value.kind === "revision"
                                    ? "مراجعة"
                                    : "دليل"}
                              </span>
                            </div>
                          </button>
                        );
                      }
                      const item = row.value;
                      return (
                        <button
                          type="button"
                          className="row"
                          aria-current={selectedRow?.key === row.key}
                          key={row.key}
                          onClick={() => chooseRow(row)}
                        >
                          <div className="bar">
                            {itemBadge(item)}
                            <bdi className="stamp">{formatTime(rowDate(row))}</bdi>
                          </div>
                          <strong>{item.question}</strong>
                          <div className="bar sub">
                            <span>{topics[item.topic]}</span>
                            <span className="meta">
                              {item.signals.length > 1 ? (
                                <>
                                  <MessageSquare aria-hidden /> {item.signals.length} إشارات
                                </>
                              ) : (
                                <>
                                  <Link2 aria-hidden /> إشارة واحدة
                                </>
                              )}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              {deskQuery.hasNextPage && (
                <button
                  type="button"
                  className="btn load-more"
                  onClick={() => void deskQuery.fetchNextPage()}
                  disabled={deskQuery.isFetchingNextPage}
                >
                  {deskQuery.isFetchingNextPage ? (
                    <Loader2 className="spin" aria-hidden />
                  ) : (
                    <ChevronLeft aria-hidden />
                  )}{" "}
                  تحميل المزيد
                </button>
              )}
            </aside>
            <article id="mueen-sheet" tabIndex={-1} className="sheet">
              {!selectedRow ? (
                <p className="empty">اختر مادة من القائمة لقراءة تفاصيلها.</p>
              ) : selectedRow.kind === "output" ? (
                <OutputSheet output={selectedRow.value} onBack={() => setReading(false)} />
              ) : (
                <ItemSheet
                  key={selectedRow.key}
                  item={selectedRow.value}
                  onDispatch={() => send("dispatch")}
                  proposal={proposal}
                  setProposal={(value) => {
                    setEditing(true);
                    setSelectedKey(selectedRow.key);
                    setProposal(value);
                  }}
                  targetPath={targetPath}
                  setTargetPath={(value) => {
                    setEditing(true);
                    setSelectedKey(selectedRow.key);
                    setTargetPath(value);
                  }}
                  onBack={() => setReading(false)}
                  onSave={saveProposal}
                  onReview={() => send("review")}
                  onAccept={() => send("accept")}
                  onEdition={() => { setSelectedKey(selectedRow.key); setDialog("edition"); }}
                  onRetain={() => { setReason(""); setDialog("retain"); }}
                  admin={admin}
                  onEscalate={() => {
                    setReason("");
                    setDialog("escalate");
                  }}
                  onReturn={() => {
                    setReason("");
                    setDialog("return");
                  }}
                  onCovered={() => {
                    setReason("");
                    setDialog("covered");
                  }}
                  isPending={mutation.isPending}
                />
              )}
            </article>
          </section>}

          <footer className="bar foot">
            <span>
              {deskQuery.hasNextPage ? "تُحسب الأعداد من المواد المحمّلة فقط" : "جميع الأوقات بتوقيت الرياض"}
            </span>
            <button type="button" className="way" onClick={() => setDialog("runs")}>
              كيف تُسلَّم الفرص؟ <ChevronLeft aria-hidden />
            </button>
          </footer>
        </main>
        <div role="status" className="toast">
          {toast}
        </div>
        {dialog === "runs" && <ReportsDialog reports={reports} onClose={() => setDialog(null)} />}
        {dialog === "edition" && selectedItem && admin && (
          <ServiceGuideDeskEdition
            key={selectedItem.id + ":" + selectedItem.version}
            item={selectedItem}
            onClose={() => setDialog(null)}
            onRetain={() => { setReason(""); setDialog("retain"); }}
            onReturn={() => { setReason(""); setDialog("return"); }}
            onApproved={() => {
              setDialog(null);
              showToast("اعتُمدت النسخة لمُعين، وتبقى قيد النشر حتى اكتمال التحقق.");
              void queryClient.invalidateQueries({ queryKey: ["/api/admin/service-guides/desk"] });
              void queryClient.invalidateQueries({ queryKey: ["/api/admin/service-guides"] });
            }}
          />
        )}
        {dialog === "retain" && (
          <DecisionDialog
            title="الإبقاء على التغطية الحالية"
            description="وضّح لماذا لا يستدعي الرد تغييرًا. سيُحفظ القرار دون إصدار نسخة جديدة."
            value={reason}
            onChange={setReason}
            actionLabel="تأكيد الإبقاء"
            onSubmit={submitReason}
            onClose={() => setDialog(null)}
            pending={mutation.isPending}
          />
        )}
        {(dialog === "return" || dialog === "escalate") && (
          <DecisionDialog
            title={dialog === "escalate" ? "تصعيد للإدارة" : "إعادة إلى مُعين"}
            description={dialog === "escalate" ? "وضّح سبب التصعيد. سيبقى القرار لدى الإدارة حتى تحسمه." : "اكتب السبب الذي سيظهر في سجل الفرصة ليصحح مُعين المقترح."}
            value={reason}
            onChange={setReason}
            actionLabel={dialog === "escalate" ? "تأكيد التصعيد" : "إعادة إلى مُعين"}
            onSubmit={submitReason}
            onClose={() => setDialog(null)}
            pending={mutation.isPending}
          />
        )}
        {dialog === "covered" && (
          <DecisionDialog
            title="الاكتفاء بالتغطية"
            description="اختر دليل الخدمة القائم، ثم اشرح سبب الاكتفاء. يتحقق الخادم من الرابط والموضوع قبل حفظ القرار."
            value={reason}
            onChange={setReason}
            targetPath={targetPath}
            onTargetPathChange={setTargetPath}
            targetLabel="رابط دليل الخدمة (مثل /services/citizen-account)"
            actionLabel="حفظ الاكتفاء"
            onSubmit={submitCovered}
            onClose={() => setDialog(null)}
            pending={mutation.isPending}
          />
        )}
      </div>
    </DashboardLayout>
  );
}

function OutputSheet({ output, onBack }: { output: DeskOutput; onBack: () => void }) {
  return (
    <>
      <button type="button" className="back way" onClick={onBack}>
        <ArrowRight aria-hidden /> رجوع إلى القائمة
      </button>
      <div className="bar">
        <span className="sub">
          {topics[output.topic]} <ChevronLeft aria-hidden />{" "}
          {output.kind === "news" ? "خبر" : output.kind === "revision" ? "مراجعة" : "دليل"}
        </span>
        <span className={`status ${output.publishedAt ? "s4" : "s2"}`}>
          {output.publishedAt ? "منشور" : "مسودة فعلية"}
        </span>
      </div>
      <h2>{output.title}</h2>
      <div className="evidence">
        <div className="bar meta">
          <b>من دليل سبق للخدمات</b>
          <span>{formatDateTime(output.createdAt)}</span>
        </div>
        <p>{output.summary}</p>
        {output.steps.length > 0 && (
          <ol>
            {output.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        )}
      </div>
      <div className="info">
        <div className="meta">
          <Link2 aria-hidden /> وجهة المادة
        </div>
        <div>
          <ExternalSafeLink href={output.url}>{linkLabel(output.url)}</ExternalSafeLink>
        </div>
      </div>
      {output.publishedAt && output.path && (
        <div className="decision">
          <ExternalSafeLink href={output.path}>فتح المادة في سبق</ExternalSafeLink> ·{" "}
          {formatDateTime(output.publishedAt)}
        </div>
      )}
    </>
  );
}

function ItemSheet({
  item,
  onDispatch,
  proposal,
  setProposal,
  targetPath,
  setTargetPath,
  onBack,
  onSave,
  onReview,
  onAccept,
  onEdition,
  onRetain,
  admin,
  onEscalate,
  onReturn,
  onCovered,
  isPending,
}: {
  item: DeskItem;
  onDispatch: () => void;
  proposal: string;
  setProposal: (value: string) => void;
  targetPath: string;
  setTargetPath: (value: string) => void;
  onBack: () => void;
  onSave: () => void;
  onReview: () => void;
  onAccept: () => void;
  onEdition: () => void;
  onRetain: () => void;
  admin: boolean;
  onEscalate: () => void;
  onReturn: () => void;
  onCovered: () => void;
  isPending: boolean;
}) {
  const locked = item.escalated && !admin;
  const edition = admin && item.owned && item.proposal && item.cycle === "evergreen" &&
    ["citizen", "security"].includes(item.topic) && item.signals.length > 0;
  const correction = Boolean(item.publishedCopy || (item.targetPath &&
    /^(رد جديد|مراجعة المصدر|مقترح تصحيح) · /.test(item.reason ?? "")));
  const canEdit = item.owned && (item.state === "assigned" || item.state === "draft");
  const canReview =
    item.state === "draft" &&
    Boolean(item.proposal) &&
    proposal.trim() === item.proposal &&
    targetPath.trim() === (item.targetPath ?? "");
  return (
    <>
      <button type="button" className="back way" onClick={onBack}>
        <ArrowRight aria-hidden /> رجوع إلى القائمة
      </button>
      <div className="bar">
        <span className="sub">
          {topics[item.topic]} <ChevronLeft aria-hidden /> فرصة خدمية
        </span>
        {itemBadge(item)}
      </div>
      <h2>{item.question}</h2>
      <div className="voice">
        <img src="/desk-assets/mascots/nugget.webp" alt="" />
        <div className="voice-body">
          <div className="bar voice-head">
            <span><b>راصد إكس</b> ما رصدته من الجهات · {item.signals.length} إشارة</span>
            <span className="stamp">تحديث {formatDateTime(item.updatedAt)}</span>
          </div>
      <div className="evidence">
        <div className="bar meta">
          <b>{item.cycle === "evergreen" ? "سؤال متجدد" : item.cycle}</b>
        </div>
        {item.signals.map((signal) => (
          <div className="signal" key={`${signal.handle}-${signal.postId}`}>
            <p>{signal.summary}</p>
            <ExternalSafeLink
              href={`https://x.com/${encodeURIComponent(signal.handle.replace(/^@/, ""))}/status/${encodeURIComponent(signal.postId)}`}
            >
              {signal.handle} · فتح المنشور على X
            </ExternalSafeLink>
            <small>{formatDateTime(signal.postedAt)}</small>
          </div>
        ))}
      </div>
        </div>
      </div>
      <div className="info">
        <div className="meta">
          <BookOpen aria-hidden /> وجهة الدليل
        </div>
        <div>
          {item.path && item.publishedAt ? <ExternalSafeLink href={item.path}>الإجابة المنشورة في سبق</ExternalSafeLink> : item.targetPath ? (
            <ExternalSafeLink href={item.targetPath}>{item.targetPath}</ExternalSafeLink>
          ) : (
            <span className="sub">لم تُحدّد وجهة بعد</span>
          )}
        </div>
      </div>
      {item.reason && (
        <div className="info">
          <div className="meta">
            <MessageSquare aria-hidden /> ملاحظة القرار
          </div>
          <div>{item.reason}</div>
        </div>
      )}
      <section className="decision">
        <div className="who">
          <img className="mascot late" src="/desk-assets/mascots/jojo.webp" alt="" />
          <h3>
            {item.state === "new"
              ? "بانتظار الاستلام"
              : item.state === "assigned"
                ? "مراجعة مُعين"
                : item.state === "draft"
                  ? "مسودة مُعين"
                  : item.state === "review"
                    ? "قرار المحرر"
                    : item.state === "linked"
                      ? item.publishedAt
                        ? "النتيجة المنشورة"
                        : "بانتظار النشر"
                      : "سبب الاكتفاء"}
          </h3>
        </div>
        {canEdit && (
          <>
            <textarea
              maxLength={3500}
              aria-label="نص المقترح"
              value={proposal}
              onChange={(event) => setProposal(event.target.value)}
              placeholder="اكتب المقترح الذي سيُحال للمراجعة…"
            />
            <input
              className="target-input"
              aria-label="رابط دليل الخدمة"
              value={targetPath}
              onChange={(event) => setTargetPath(event.target.value)}
              placeholder="/services/... (اختياري)"
            />
          </>
        )}
        {item.proposal && !canEdit && <p className="proposal">{item.proposal}</p>}
        {item.state === "new" && (
          <p className="note">
            <Clock3 aria-hidden /> تصل الفرصة من راصد إكس، ويستلمها مُعين عبر مسار العمل المخصص قبل تحرير المقترح.
          </p>
        )}
        {item.state === "assigned" && !item.owned && <p>أُحيلت الفرصة إلى مُعين وينتظر المكتب تأكيد استلامه.</p>}
        {item.state === "review" && (
          <p className="alert">
            <ShieldAlert aria-hidden /> {locked ? "حسم هذا المقترح متاح للإدارة فقط بعد التصعيد." :
              correction && !admin ? "يمكنك الإبقاء على التغطية أو إعادة المقترح أو تصعيده للإدارة لاعتماد التصحيح." :
              edition ? "لمراجعة الردود واعتماد صياغة جديدة، افتح «مراجعة نسخة إكس». الاعتماد يخص الإدارة فقط." :
              "القبول يعيد المقترح إلى مُعين. ينشره في جولته بعد مطابقة المصدر المعتمد واجتياز الفحص."}
          </p>
        )}
        <div className="actions">
          {item.state === "new" && (
            <button type="button" className="btn primary" onClick={onDispatch} disabled={isPending}>
              تسليم الفرصة لمُعين <ArrowLeft aria-hidden />
            </button>
          )}
          {canEdit && (
            <button type="button" className="btn primary" onClick={onSave} disabled={isPending}>
              <Check aria-hidden /> حفظ المقترح
            </button>
          )}
          {canReview && (
            <button type="button" className="btn primary" onClick={onReview} disabled={isPending}>
              <Send aria-hidden /> إرسال للمراجعة
            </button>
          )}
          {item.state === "review" && !locked && (
            <>
              {edition && (
                <button type="button" className="btn primary" onClick={onEdition} disabled={isPending}>
                  <BookOpen aria-hidden /> مراجعة نسخة إكس
                </button>
              )}
              {!correction && (
                <button type="button" className={edition ? "btn" : "btn primary"} onClick={onAccept} disabled={isPending}>
                  <CheckCircle2 aria-hidden /> قبول المقترح
                </button>
              )}
              <button type="button" className="btn" onClick={onReturn} disabled={isPending}>
                <RotateCcw aria-hidden /> إعادة للتحرير
              </button>
              {correction ? (
                <button type="button" className="btn" onClick={onRetain} disabled={isPending}>
                  <Check aria-hidden /> {item.publishedCopy ? "الإبقاء على المنشور" : "الإبقاء على التغطية"}
                </button>
              ) : (
                <button type="button" className="btn" onClick={onCovered} disabled={isPending}>
                  <ShieldAlert aria-hidden /> مكتفٍ بالتغطية
                </button>
              )}
              {!admin && (
                <button type="button" className="btn" onClick={onEscalate} disabled={isPending}>
                  <ArrowUpLeft aria-hidden /> تصعيد للإدارة
                </button>
              )}
            </>
          )}
          {(item.state === "linked" || item.state === "covered") && item.path && (
            <ExternalSafeLink href={item.path}>فتح المادة في سبق</ExternalSafeLink>
          )}
        </div>
      </section>
      <details className="log">
        <summary>سجل التسليم والقرارات ({item.events.length})</summary>
        <ol>
          {item.events.map((event, index) => (
            <li key={`${event.createdAt}-${index}`}>
              <b>{EVENT_ACTOR[event.by]}</b> · {eventText(event)}{" "}
              <small>
                {formatDateTime(event.createdAt)}
                {event.version == null ? "" : ` · الإصدار ${event.version}`}
              </small>
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}

function DecisionDialog({
  title,
  description,
  value,
  onChange,
  targetPath,
  onTargetPathChange,
  targetLabel,
  actionLabel,
  onSubmit,
  onClose,
  pending,
}: {
  title: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
  targetPath?: string;
  onTargetPathChange?: (value: string) => void;
  targetLabel?: string;
  actionLabel: string;
  onSubmit: () => void;
  onClose: () => void;
  pending: boolean;
}) {
  const ref = useDeskDialog();
  return (
    <dialog ref={ref} className="action-dialog" onCancel={onClose}>
      <div className="bar">
        <h2>{title}</h2>
        <button type="button" aria-label="إغلاق" onClick={onClose}>
          <X />
        </button>
      </div>
      <p>{description}</p>
      {onTargetPathChange && (
        <input
          className="target-input"
          aria-label={targetLabel}
          value={targetPath ?? ""}
          onChange={(event) => onTargetPathChange(event.target.value)}
          placeholder="/services/..."
        />
      )}
      <textarea
        aria-label="سبب القرار"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={500}
        placeholder="اكتب السبب…"
        autoFocus
      />
      <div className="actions">
        <button
          type="button"
          className="btn primary"
          onClick={onSubmit}
          disabled={pending || !value.trim() || (!!onTargetPathChange && !targetPath?.trim())}
        >
          {pending ? <Loader2 className="spin" aria-hidden /> : <Check aria-hidden />} {actionLabel}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          إلغاء
        </button>
      </div>
    </dialog>
  );
}
