import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUpDown,
  Bell,
  Check,
  ChevronDown,
  Clock,
  Copy,
  KeyRound,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import {
  IssuePublisherTokenDialog,
  IssuedTokenSecretDialog,
  TokenActionConfirmDialog,
  type IssuedPublisherToken,
  type PublisherTokenRecord,
} from "@/components/dashboard/PublisherTokenDialogs";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth, hasPermission } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import {
  PUBLISHER_TOKEN_EXPIRING_SOON_DAYS,
  PUBLISHER_TOKEN_STALE_DAYS,
  accountInitial,
  countPublisherTokenFilters,
  expiryPhrase,
  formatInteger,
  formatRiyadhDate,
  formatRiyadhDateTime,
  groupPublisherTokensByAccount,
  isStalePublisherToken,
  lastUsedPhrase,
  publisherTokenMatchesFilter,
  publisherTokenMatchesQuery,
  publisherTokenStatus,
  publisherTokenStatusLabel,
  sortPublisherTokens,
  tokenCountPhrase,
  usagePhrase,
  type PublisherTokenSort,
  type PublisherTokenViewFilter,
} from "@/lib/publisherTokenDisplay";

const TOKENS_QUERY_PATH = ["/api/admin/bot-publisher-tokens"];
/** يطابق MAX_BATCH_REVOKE في الخادم. */
const BULK_REVOKE_CHUNK = 50;

const VIEW_FILTERS: Array<{ id: PublisherTokenViewFilter; label: string }> = [
  { id: "active", label: "النشطة" },
  { id: "expiring", label: "تنتهي قريبًا" },
  { id: "stale", label: "مهملة" },
  { id: "history", label: "السجل" },
];

const SORT_OPTIONS: Array<{ id: PublisherTokenSort; label: string }> = [
  { id: "expiry_asc", label: "الأقرب للانتهاء" },
  { id: "last_used_desc", label: "الأحدث استخدامًا" },
  { id: "created_desc", label: "الأحدث إنشاءً" },
];

function asTokenList(value: unknown): PublisherTokenRecord[] {
  if (Array.isArray(value)) return value as PublisherTokenRecord[];
  if (value && typeof value === "object" && Array.isArray((value as { tokens?: unknown }).tokens)) {
    return (value as { tokens: PublisherTokenRecord[] }).tokens;
  }
  return [];
}

type TokenStatus = ReturnType<typeof publisherTokenStatus>;

function statusTone(status: TokenStatus, stale: boolean): { label: string; className: string; dot: string } {
  if (status === "revoked" || status === "expired") {
    return { label: publisherTokenStatusLabel(status), className: "bg-slate-100 text-slate-600", dot: "bg-slate-400" };
  }
  if (status === "expiring") {
    return { label: publisherTokenStatusLabel(status), className: "bg-amber-50 text-amber-800", dot: "bg-amber-500" };
  }
  if (stale) return { label: "مهمل", className: "bg-amber-50 text-amber-800", dot: "bg-amber-500" };
  return { label: "نشط", className: "bg-emerald-50 text-emerald-800", dot: "bg-emerald-600" };
}

export default function PublisherTokensPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const allowed = hasPermission(user, "system.manage_settings");
  const canSearchUsers = hasPermission(user, "users.view");

  const [issueDialogOpen, setIssueDialogOpen] = useState(false);
  const [issuedToken, setIssuedToken] = useState<IssuedPublisherToken | null>(null);
  const [confirmation, setConfirmation] = useState<{
    action: "revoke" | "rotate";
    token: PublisherTokenRecord;
  } | null>(null);
  const [query, setQuery] = useState("");
  const [viewFilter, setViewFilter] = useState<PublisherTokenViewFilter>("active");
  const [sortBy, setSortBy] = useState<PublisherTokenSort>("expiry_asc");
  const [copiedPrefixId, setCopiedPrefixId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(() => new Set());

  const tokensQuery = useQuery({
    queryKey: TOKENS_QUERY_PATH,
    queryFn: () => apiRequest("/api/admin/bot-publisher-tokens"),
    enabled: allowed,
  });

  const tokens = useMemo(() => asTokenList(tokensQuery.data), [tokensQuery.data]);
  const filterCounts = useMemo(() => countPublisherTokenFilters(tokens), [tokens]);
  const staleTokens = useMemo(() => tokens.filter((token) => isStalePublisherToken(token)), [tokens]);

  const summary = useMemo(() => {
    const live = tokens.filter((token) => publisherTokenInLive(token));
    const accounts = new Set(live.map((token) => token.userId)).size;
    const usageKnown = live.some((token) => typeof token.publishedLast30Days === "number");
    const published = live.reduce((sum, token) => sum + (token.publishedLast30Days ?? 0), 0);
    const nearest = sortPublisherTokens(live, "expiry_asc")[0]?.expiresAt ?? null;
    return { live: live.length, accounts, usageKnown, published, nearest };
  }, [tokens]);

  const existingAccounts = useMemo(() => {
    const map = new Map<string, { email: string; name: string }>();
    for (const token of tokens) {
      if (!token.email) continue;
      const key = token.email.toLowerCase();
      if (!map.has(key)) map.set(key, { email: token.email, name: token.name || token.email });
    }
    return Array.from(map.values());
  }, [tokens]);

  const groups = useMemo(() => {
    const filtered = tokens.filter(
      (token) =>
        publisherTokenMatchesFilter(token, viewFilter) && publisherTokenMatchesQuery(token, query),
    );
    return groupPublisherTokensByAccount(sortPublisherTokens(filtered, sortBy));
  }, [tokens, viewFilter, query, sortBy]);

  const issueMutation = useMutation({
    mutationFn: (input: { email: string; label: string; expiresInDays: number }) =>
      apiRequest("/api/admin/bot-publisher-tokens", {
        method: "POST",
        body: JSON.stringify({
          email: input.email,
          ...(input.label ? { label: input.label } : {}),
          expiresInDays: input.expiresInDays,
        }),
      }) as Promise<IssuedPublisherToken>,
    onSuccess: (result) => {
      setIssueDialogOpen(false);
      setIssuedToken(result);
      queryClient.invalidateQueries({ queryKey: TOKENS_QUERY_PATH });
      toast({
        title: "صدر التوكن",
        description: "سيظهر التوكن مرة واحدة فقط. انسخه واحفظه في مكان آمن.",
      });
    },
    onError: (error: unknown) =>
      toast({
        title: "تعذر إصدار التوكن",
        description:
          error instanceof Error ? error.message : "تحقق من البريد والبيانات ثم أعد المحاولة.",
        variant: "destructive",
      }),
  });

  const actionMutation = useMutation({
    mutationFn: ({
      id,
      action,
      label,
      expiresInDays,
    }: {
      id: string;
      action: "revoke" | "rotate";
      label?: string;
      expiresInDays?: number;
    }) =>
      apiRequest(`/api/admin/bot-publisher-tokens/${id}/${action}`, {
        method: "POST",
        ...(action === "rotate"
          ? {
              body: JSON.stringify({
                ...(label ? { label } : {}),
                ...(expiresInDays ? { expiresInDays } : {}),
              }),
            }
          : {}),
      }) as Promise<IssuedPublisherToken | unknown>,
    onSuccess: (result, variables) => {
      setConfirmation(null);
      if (variables.action === "rotate" && result && typeof result === "object" && "token" in result) {
        setIssuedToken(result as IssuedPublisherToken);
      }
      queryClient.invalidateQueries({ queryKey: TOKENS_QUERY_PATH });
      toast({
        title: variables.action === "revoke" ? "تم إبطال التوكن" : "تم تدوير التوكن",
        description:
          variables.action === "rotate"
            ? "انسخ التوكن الجديد الآن؛ سيظهر مرة واحدة فقط."
            : undefined,
      });
    },
    onError: (error: unknown) =>
      toast({
        title: "تعذر تنفيذ الإجراء",
        description: error instanceof Error ? error.message : "حدث خطأ غير متوقع.",
        variant: "destructive",
      }),
  });

  const bulkRevokeMutation = useMutation({
    // الخادم يقبل 50 معرفًا في الطلب؛ نقسم الاختيار إلى دفعات متتالية.
    mutationFn: async (ids: string[]) => {
      const revoked: string[] = [];
      for (let i = 0; i < ids.length; i += BULK_REVOKE_CHUNK) {
        const result = (await apiRequest("/api/admin/bot-publisher-tokens/revoke-batch", {
          method: "POST",
          body: JSON.stringify({ ids: ids.slice(i, i + BULK_REVOKE_CHUNK) }),
        })) as { revoked?: string[] } | null;
        revoked.push(...(result?.revoked ?? []));
      }
      return { revoked };
    },
    onSuccess: (result) => {
      setBulkOpen(false);
      queryClient.invalidateQueries({ queryKey: TOKENS_QUERY_PATH });
      const count = result?.revoked?.length ?? 0;
      toast({ title: count === 1 ? "أُبطل توكن واحد" : `أُبطل ${tokenCountPhrase(count)}` });
    },
    onError: (error: unknown) => {
      queryClient.invalidateQueries({ queryKey: TOKENS_QUERY_PATH });
      toast({
        title: "تعذر الإبطال",
        description: error instanceof Error ? error.message : "حدث خطأ غير متوقع.",
        variant: "destructive",
      });
    },
  });

  function openBulkRevoke() {
    setBulkSelected(new Set(staleTokens.map((token) => token.id)));
    setBulkOpen(true);
  }

  function toggleGroup(userId: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  async function copyPrefix(token: PublisherTokenRecord) {
    try {
      await navigator.clipboard.writeText(token.tokenPrefix);
      setCopiedPrefixId(token.id);
      window.setTimeout(() => {
        setCopiedPrefixId((current) => (current === token.id ? null : current));
      }, 1500);
    } catch {
      toast({ title: "تعذر نسخ البادئة", variant: "destructive" });
    }
  }

  if (!allowed) {
    return (
      <DashboardLayout>
        <div className="p-8 text-center" dir="rtl">
          <AlertCircle className="mx-auto mb-4 h-12 w-12 text-amber-500" />
          <h2 className="mb-2 text-2xl font-bold">لا تملك صلاحية الوصول</h2>
          <p className="text-muted-foreground">
            إدارة توكنات النشر متاحة لمن يملك صلاحية إدارة إعدادات النظام.
          </p>
        </div>
      </DashboardLayout>
    );
  }

  const visibleCount = groups.reduce((sum, group) => sum + group.tokens.length, 0);

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-[1200px] space-y-5 px-4 pb-10 sm:px-6" dir="rtl">
        <DashboardPageHeader
          icon={KeyRound}
          title="توكنات نشر سبق"
          description="كل توكن يعمل بصلاحيات صاحب الحساب فقط، ويظهر كاملًا مرة واحدة عند الإصدار أو التدوير."
          actions={
            <Button onClick={() => setIssueDialogOpen(true)} className="rounded-full px-5">
              <Plus className="h-4 w-4" />
              إصدار توكن
            </Button>
          }
        />

        {/* ملخص واحد برقم كبير، وتنبيه المهملة بجانبه فقط عند وجودها */}
        <div className="flex flex-wrap items-stretch gap-3.5">
          <div className="flex min-w-0 flex-[2_1_420px] flex-wrap items-center gap-4 rounded-[22px] border border-white bg-gradient-to-br from-[#E2F2FD] to-[#EEF1FE] px-5 py-4 shadow-[0_2px_10px_rgba(27,43,58,0.06)]">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-[#1E9BE6]">
              <KeyRound className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-[180px] flex-[1_1_200px]">
              <div className="text-[13px] text-[#55667A]">التوكنات العاملة الآن</div>
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-[34px] font-bold leading-tight text-[#1B2B3A] tabular-nums">
                  {tokensQuery.isLoading ? "…" : formatInteger(summary.live)}
                </span>
                <span className="text-[15px] text-[#55667A]">
                  {summary.accounts > 0 ? `على ${accountCountPhrase(summary.accounts)}` : ""}
                </span>
              </div>
              {summary.usageKnown ? (
                <div className="text-[13px] text-[#55667A]">
                  {summary.published > 0
                    ? `نُشرت عبرها ${formatInteger(summary.published)} مادة خلال 30 يومًا`
                    : "لم تُنشر عبرها مواد خلال 30 يومًا"}
                </div>
              ) : null}
            </div>
            <div className="flex min-w-[170px] flex-[1_1_170px] flex-col gap-1.5 text-[13px] sm:flex-none">
              <button
                type="button"
                onClick={() => setViewFilter("expiring")}
                className="flex justify-between gap-3 rounded-xl bg-white/70 px-3 py-2 text-right hover:bg-white"
              >
                <span className="text-[#55667A]">تنتهي خلال {PUBLISHER_TOKEN_EXPIRING_SOON_DAYS} يومًا</span>
                <b className="tabular-nums text-[#1B2B3A]">{formatInteger(filterCounts.expiring)}</b>
              </button>
              <div className="flex justify-between gap-3 rounded-xl bg-white/70 px-3 py-2">
                <span className="text-[#55667A]">أقرب انتهاء</span>
                <b className="tabular-nums text-[#1B2B3A]"><DateText value={formatRiyadhDate(summary.nearest)} /></b>
              </div>
            </div>
          </div>

          {staleTokens.length > 0 ? (
            <div className="flex min-w-0 flex-[1_1_300px] flex-col justify-between gap-3 rounded-[22px] bg-[#FFF6E5] px-5 py-4">
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#946000]" aria-hidden="true" />
                <div>
                  <div className="text-[15px] font-semibold text-[#946000]">
                    {staleTokens.length === 1
                      ? `توكن لم يُستخدم منذ ${PUBLISHER_TOKEN_STALE_DAYS} يومًا`
                      : staleTokens.length === 2
                        ? `توكنان لم يُستخدما منذ ${PUBLISHER_TOKEN_STALE_DAYS} يومًا`
                        : `${tokenCountPhrase(staleTokens.length)} لم تُستخدم منذ ${PUBLISHER_TOKEN_STALE_DAYS} يومًا`}
                  </div>
                  <div className="text-[13px] text-[#7A5200]">
                    التوكن المهمل باب مفتوح بلا حاجة. راجعها ثم أبطلها دفعة واحدة.
                  </div>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={openBulkRevoke}
                className="self-start rounded-full border-[#E8C877] bg-white text-[#946000] hover:bg-white/80 hover:text-[#7A5200]"
              >
                مراجعة وإبطال
              </Button>
            </div>
          ) : null}
        </div>

        <div className="overflow-hidden rounded-[22px] bg-card shadow-[0_2px_10px_rgba(27,43,58,0.06)]">
          <div className="flex flex-wrap items-center gap-3 border-b border-[#EEF2F6] px-4 py-4 sm:px-5">
            <div className="flex flex-wrap gap-2" role="group" aria-label="تصفية التوكنات">
              {VIEW_FILTERS.map((filter) => {
                const selected = viewFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setViewFilter(filter.id)}
                    className={cn(
                      "flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "bg-[#1E9BE6] text-white shadow-[0_4px_12px_rgba(30,155,230,0.3)]"
                        : "border border-[#E2E8F0] bg-white text-[#1B2B3A] hover:bg-[#F4F7FB]",
                    )}
                  >
                    {filter.label}
                    <span
                      className={cn(
                        "rounded-full px-2 text-xs tabular-nums",
                        selected ? "bg-white/25 text-white" : "bg-[#F4F7FB] text-[#55667A]",
                      )}
                    >
                      {formatInteger(filterCounts[filter.id])}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative min-w-[220px] flex-1">
              <Label htmlFor="publisher-token-search" className="sr-only">
                بحث في التوكنات
              </Label>
              <Search
                className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#617183]"
                aria-hidden="true"
              />
              <Input
                id="publisher-token-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="ابحث بالحساب أو الوصف أو البادئة"
                className="h-10 rounded-full border-0 bg-[#F4F7FB] pr-10 pl-9"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="مسح البحث"
                  onClick={() => setQuery("")}
                  className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5">
              <ArrowUpDown className="h-3.5 w-3.5 text-[#617183]" aria-hidden="true" />
              <select
                aria-label="ترتيب التوكنات"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as PublisherTokenSort)}
                className="h-10 min-w-[150px] rounded-full border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#1B2B3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <Button
              variant="ghost"
              size="icon"
              aria-label="تحديث القائمة"
              title="تحديث"
              onClick={() => void tokensQuery.refetch()}
              disabled={tokensQuery.isFetching}
              className="rounded-full"
            >
              <RefreshCw className={cn("h-4 w-4", tokensQuery.isFetching && "animate-spin")} />
            </Button>
          </div>

          {tokensQuery.isLoading ? (
            <div className="space-y-3 p-6">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ) : tokensQuery.isError ? (
            <div className="p-6 text-sm text-destructive">تعذر تحميل التوكنات. أعد المحاولة.</div>
          ) : tokens.length === 0 ? (
            <div className="space-y-3 p-10 text-center">
              <p className="text-sm text-muted-foreground">لا توجد توكنات مصدرة حتى الآن.</p>
              <Button size="sm" className="rounded-full" onClick={() => setIssueDialogOpen(true)}>
                <Plus className="h-4 w-4" />
                إصدار أول توكن
              </Button>
            </div>
          ) : visibleCount === 0 ? (
            <div className="space-y-2 p-10 text-center">
              <p className="text-[15px] text-[#55667A]">
                {query ? "لا توكنات مطابقة للبحث." : "لا توكنات في هذا التصنيف."}
              </p>
              {query || viewFilter !== "active" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  className="rounded-full"
                  onClick={() => {
                    setViewFilter("active");
                    setQuery("");
                  }}
                >
                  عرض التوكنات النشطة
                </Button>
              ) : null}
            </div>
          ) : (
            <div>
              {groups.map((group) => {
                const open = query.trim().length > 0 || !collapsed.has(group.userId);
                const panelId = `publisher-token-group-${group.userId}`;
                return (
                  <section key={group.userId} className="border-b border-[#EEF2F6] last:border-b-0">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.userId)}
                      aria-expanded={open}
                      aria-controls={panelId}
                      className="flex w-full items-center gap-3.5 bg-card px-4 py-3.5 text-right hover:bg-[#FAFCFE] sm:px-5"
                    >
                      <span
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E6F4FD] text-[15px] font-bold text-[#0B6FA8] ring-2 ring-white"
                        aria-hidden="true"
                      >
                        {accountInitial(group.name || group.email)}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[15px] font-semibold text-[#1B2B3A]">{group.name || "—"}</span>
                        <span className="truncate text-[13px] text-[#617183]" dir="ltr" style={{ textAlign: "right" }}>
                          {group.email}
                        </span>
                      </span>
                      <span className="hidden text-[13px] text-[#55667A] sm:inline">{tokenCountPhrase(group.tokens.length)}</span>
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F4F7FB] text-[#55667A]">
                        <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} aria-hidden="true" />
                      </span>
                    </button>

                    {open ? (
                      <div id={panelId} className="px-3 pb-3 sm:px-5">
                        {group.tokens.map((token) => {
                          const status = publisherTokenStatus(token);
                          const stale = isStalePublisherToken(token);
                          const tone = statusTone(status, stale);
                          const live = status === "active" || status === "expiring";
                          const busy = actionMutation.isPending && actionMutation.variables?.id === token.id;
                          const prefixCopied = copiedPrefixId === token.id;
                          return (
                            <div
                              key={token.id}
                              className={cn(
                                "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 border-t border-[#EEF2F6] py-3 sm:mr-[54px]",
                                "md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.4fr)_auto_44px]",
                              )}
                            >
                              <div className="flex min-w-0 flex-col gap-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="break-words text-[15px] font-semibold text-[#1B2B3A]">
                                    {token.label || "بدون وصف"}
                                  </span>
                                  <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium md:hidden", tone.className)}>
                                    <span className={cn("h-1.5 w-1.5 rounded-full", tone.dot)} aria-hidden="true" />
                                    {tone.label}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-[13px]">
                                  <span className="rounded-lg bg-[#F4F7FB] px-2 py-0.5 font-mono text-xs text-[#55667A]" dir="ltr">
                                    {token.tokenPrefix}…
                                  </span>
                                  {typeof token.publishedLast30Days === "number" && (live || token.publishedLast30Days > 0) ? (
                                    <span className={token.publishedLast30Days > 0 ? "text-[#0B6FA8]" : "text-[#617183]"}>
                                      {usagePhrase(token.publishedLast30Days)}
                                    </span>
                                  ) : null}
                                </div>
                                <div className="text-[13px] text-[#55667A] md:hidden">
                                  <span title={formatRiyadhDateTime(token.lastUsedAt)}>{lastUsedPhrase(token.lastUsedAt)}</span>
                                  {" · "}
                                  <span title={formatRiyadhDateTime(token.revokedAt ?? token.expiresAt)}>
                                    {token.revokedAt ? (
                                      <>أُبطل <DateText value={formatRiyadhDate(token.revokedAt)} /></>
                                    ) : (
                                      `ينتهي ${expiryPhrase(token.expiresAt)}`
                                    )}
                                  </span>
                                </div>
                              </div>

                              <div className="hidden flex-col gap-0.5 md:flex" title={formatRiyadhDateTime(token.lastUsedAt)}>
                                <span className="text-xs text-[#617183]">آخر استخدام</span>
                                <span className="text-sm text-[#1B2B3A]">{lastUsedPhrase(token.lastUsedAt)}</span>
                              </div>

                              <div className="hidden flex-col gap-0.5 md:flex" title={formatRiyadhDateTime(token.revokedAt ?? token.expiresAt)}>
                                <span className="text-xs text-[#617183]">{token.revokedAt ? "الإبطال" : "الانتهاء"}</span>
                                <span className="text-sm text-[#1B2B3A]">
                                  {token.revokedAt ? <DateText value={formatRiyadhDate(token.revokedAt)} /> : expiryPhrase(token.expiresAt)}
                                </span>
                                <span className="text-xs text-[#617183]">
                                  {token.issuedByName ? `أصدره ${token.issuedByName} · ` : ""}
                                  <DateText value={formatRiyadhDate(token.createdAt)} />
                                </span>
                              </div>

                              <div className="hidden md:block">
                                <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[13px] font-medium", tone.className)}>
                                  <span className={cn("h-[7px] w-[7px] rounded-full", tone.dot)} aria-hidden="true" />
                                  {tone.label}
                                </span>
                              </div>

                              <div className="row-start-1 col-start-2 md:row-auto md:col-auto">
                                <DropdownMenu dir="rtl">
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="icon"
                                      aria-label={`إجراءات توكن ${token.label || token.tokenPrefix}`}
                                      disabled={busy}
                                      className="h-10 w-10 rounded-full border-[#E2E8F0] text-[#55667A]"
                                    >
                                      <MoreHorizontal className="h-[18px] w-[18px]" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-52 rounded-2xl p-1.5">
                                    {live ? (
                                      <DropdownMenuItem
                                        className="rounded-lg py-2.5"
                                        onSelect={() => setConfirmation({ action: "rotate", token })}
                                      >
                                        <RefreshCw className="h-4 w-4" />
                                        تدوير (توكن جديد)
                                      </DropdownMenuItem>
                                    ) : null}
                                    <DropdownMenuItem className="rounded-lg py-2.5" onSelect={() => void copyPrefix(token)}>
                                      {prefixCopied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                                      نسخ البادئة
                                    </DropdownMenuItem>
                                    {live ? (
                                      <>
                                        <DropdownMenuSeparator />
                                        <DropdownMenuItem
                                          className="rounded-lg py-2.5 text-[#BF3038] focus:text-[#BF3038]"
                                          onSelect={() => setConfirmation({ action: "revoke", token })}
                                        >
                                          <X className="h-4 w-4" />
                                          إبطال…
                                        </DropdownMenuItem>
                                      </>
                                    ) : null}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
          )}

          <div className="flex items-center gap-2 border-t border-[#EEF2F6] px-4 py-3.5 text-[13px] text-[#55667A] sm:px-5">
            <Bell className="h-4 w-4 shrink-0 text-[#1E9BE6]" aria-hidden="true" />
            يصل تنبيه في لوحة التحكم لمن أصدر التوكن ولصاحب الحساب قبل الانتهاء بـ14 يومًا ثم بـ3 أيام.
          </div>
        </div>
      </div>

      <IssuePublisherTokenDialog
        open={issueDialogOpen}
        onOpenChange={setIssueDialogOpen}
        existingAccounts={existingAccounts}
        canSearchUsers={canSearchUsers}
        isPending={issueMutation.isPending}
        onSubmit={(input) => issueMutation.mutate(input)}
      />

      <IssuedTokenSecretDialog
        issuedToken={issuedToken}
        onClose={() => setIssuedToken(null)}
      />

      <TokenActionConfirmDialog
        confirmation={confirmation}
        isPending={actionMutation.isPending}
        onClose={() => setConfirmation(null)}
        onConfirm={(payload) => actionMutation.mutate(payload)}
      />

      <AlertDialog open={bulkOpen} onOpenChange={(next) => !bulkRevokeMutation.isPending && setBulkOpen(next)}>
        <AlertDialogContent dir="rtl" className="rounded-[22px]">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle>إبطال التوكنات المهملة</AlertDialogTitle>
            <AlertDialogDescription>
              لم تُستخدم منذ {PUBLISHER_TOKEN_STALE_DAYS} يومًا. بعد الإبطال يتوقف أي جهاز يستخدمها فورًا، ويمكن إصدار توكن جديد لصاحبه متى احتاج.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="max-h-72 overflow-y-auto rounded-2xl border border-[#EEF2F6]">
            {staleTokens.map((token) => {
              const checked = bulkSelected.has(token.id);
              const inputId = `bulk-revoke-${token.id}`;
              return (
                <label
                  key={token.id}
                  htmlFor={inputId}
                  className="flex cursor-pointer items-center gap-3 border-b border-[#EEF2F6] px-3.5 py-3 last:border-b-0"
                >
                  <Checkbox
                    id={inputId}
                    checked={checked}
                    onCheckedChange={(value) =>
                      setBulkSelected((current) => {
                        const next = new Set(current);
                        if (value === true) next.add(token.id);
                        else next.delete(token.id);
                        return next;
                      })
                    }
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[15px] font-semibold">
                      {token.name || token.email} · {token.label || "بدون وصف"}
                    </span>
                    <span className="text-[13px] text-[#617183]">
                      {token.lastUsedAt ? "آخر استخدام " : "لم يُستخدم منذ إصداره "}
                      <DateText value={formatRiyadhDate(token.lastUsedAt ?? token.createdAt)} />
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <Button
              type="button"
              variant="destructive"
              className="rounded-full"
              disabled={bulkSelected.size === 0 || bulkRevokeMutation.isPending}
              onClick={() => bulkRevokeMutation.mutate(Array.from(bulkSelected))}
            >
              {bulkRevokeMutation.isPending ? "جارٍ الإبطال…" : `إبطال المحدد (${formatInteger(bulkSelected.size)})`}
            </Button>
            <AlertDialogCancel className="rounded-full" disabled={bulkRevokeMutation.isPending}>
              إلغاء
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DashboardLayout>
  );
}

/** تاريخ لاتيني داخل نص عربي: عزل الاتجاه حتى لا ينقلب 2026-10-17 إلى 17-10-2026. */
function DateText({ value }: { value: string }) {
  return (
    <bdi dir="ltr" className="tabular-nums">
      {value}
    </bdi>
  );
}

function accountCountPhrase(count: number): string {
  if (count === 1) return "حساب واحد";
  if (count === 2) return "حسابين";
  if (count <= 10) return `${count} حسابات`;
  return `${count} حسابًا`;
}

function publisherTokenInLive(token: PublisherTokenRecord): boolean {
  const status = publisherTokenStatus(token);
  return status === "active" || status === "expiring";
}
