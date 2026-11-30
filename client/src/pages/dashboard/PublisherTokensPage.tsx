import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowUpDown,
  Check,
  Clock,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
  XCircle,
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth, hasPermission } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import {
  countPublisherTokenFilters,
  expiryPhrase,
  formatArabicInteger,
  isStalePublisherToken,
  lastUsedPhrase,
  publisherTokenMatchesFilter,
  publisherTokenMatchesQuery,
  publisherTokenStatus,
  publisherTokenStatusLabel,
  sortPublisherTokens,
  summarizePublisherTokens,
  type PublisherTokenSort,
  type PublisherTokenViewFilter,
} from "@/lib/publisherTokenDisplay";

const TOKENS_QUERY_PATH = ["/api/admin/bot-publisher-tokens"];

const VIEW_FILTERS: Array<{ id: PublisherTokenViewFilter; label: string }> = [
  { id: "all", label: "الكل" },
  { id: "active", label: "النشطة" },
  { id: "expiring", label: "تنتهي قريبًا" },
  { id: "stale", label: "مهملة" },
  { id: "other", label: "غيرها" },
];

const SORT_OPTIONS: Array<{ id: PublisherTokenSort; label: string }> = [
  { id: "created_desc", label: "الأحدث إنشاءً" },
  { id: "expiry_asc", label: "الأقرب للانتهاء" },
  { id: "last_used_desc", label: "الأحدث استخدامًا" },
];

function asTokenList(value: unknown): PublisherTokenRecord[] {
  if (Array.isArray(value)) return value as PublisherTokenRecord[];
  if (value && typeof value === "object" && Array.isArray((value as { tokens?: unknown }).tokens)) {
    return (value as { tokens: PublisherTokenRecord[] }).tokens;
  }
  return [];
}

function formatDate(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("ar-SA", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

function formatShortDate(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : new Intl.DateTimeFormat("ar-SA", { dateStyle: "medium" }).format(date);
}

function SummaryStatCard({
  label,
  value,
  icon: Icon,
  tone = "default",
  active,
  onClick,
}: {
  label: string;
  value: number;
  icon: typeof ShieldCheck;
  tone?: "default" | "warn" | "muted";
  active: boolean;
  onClick: () => void;
}) {
  const highlighted = tone === "warn" && value > 0;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "group flex w-full items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3.5 text-right transition-colors hover:border-primary/40 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        active && "border-primary bg-primary/[0.04] ring-1 ring-primary/30",
        highlighted && !active && "border-amber-300/80 dark:border-amber-900/70",
      )}
    >
      <div className="min-w-0">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div
          className={cn(
            "mt-1 text-2xl font-bold tabular-nums",
            highlighted ? "text-amber-700 dark:text-amber-300" : "text-foreground",
          )}
        >
          {formatArabicInteger(value)}
        </div>
      </div>
      <span
        className={cn(
          "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors",
          active
            ? "bg-primary/15 text-primary"
            : highlighted
              ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
              : "bg-muted text-muted-foreground group-hover:text-foreground",
        )}
      >
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
    </button>
  );
}

function TokenStatusBadge({
  status,
  label,
}: {
  status: ReturnType<typeof publisherTokenStatus>;
  label: string;
}) {
  return (
    <Badge
      variant={status === "revoked" ? "destructive" : status === "expired" ? "secondary" : "default"}
      className={
        status === "expiring"
          ? "border-transparent bg-amber-100 text-amber-950 hover:bg-amber-100 dark:bg-amber-950 dark:text-amber-100"
          : undefined
      }
    >
      {label}
    </Badge>
  );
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
  const [viewFilter, setViewFilter] = useState<PublisherTokenViewFilter>("all");
  const [sortBy, setSortBy] = useState<PublisherTokenSort>("created_desc");
  const [copiedPrefixId, setCopiedPrefixId] = useState<string | null>(null);

  const tokensQuery = useQuery({
    queryKey: TOKENS_QUERY_PATH,
    queryFn: () => apiRequest("/api/admin/bot-publisher-tokens"),
    enabled: allowed,
  });

  const tokens = useMemo(() => asTokenList(tokensQuery.data), [tokensQuery.data]);
  const summary = useMemo(() => summarizePublisherTokens(tokens), [tokens]);
  const filterCounts = useMemo(() => countPublisherTokenFilters(tokens), [tokens]);

  const existingAccounts = useMemo(() => {
    const map = new Map<string, { email: string; name: string }>();
    for (const token of tokens) {
      if (!token.email) continue;
      const key = token.email.toLowerCase();
      if (!map.has(key)) map.set(key, { email: token.email, name: token.name || token.email });
    }
    return Array.from(map.values());
  }, [tokens]);

  const visibleTokens = useMemo(() => {
    const filtered = tokens.filter(
      (token) =>
        publisherTokenMatchesFilter(token, viewFilter) && publisherTokenMatchesQuery(token, query),
    );
    return sortPublisherTokens(filtered, sortBy);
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

  function toggleStatFilter(target: PublisherTokenViewFilter) {
    setViewFilter((current) => (current === target ? "all" : target));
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

  return (
    <DashboardLayout>
      <div className="mx-auto w-full max-w-[1200px] space-y-5 px-4 pb-10 sm:px-6" dir="rtl">
        <DashboardPageHeader
          icon={KeyRound}
          title="توكنات نشر سبق"
          description="التوكن يلتزم بصلاحيات حساب المستخدم ويستخدم لمسارات أخبار سبق فقط. يظهر كاملًا عند الإصدار أو التدوير لمرة واحدة."
          actions={
            <Button onClick={() => setIssueDialogOpen(true)}>
              <Plus className="h-4 w-4" />
              إصدار توكن
            </Button>
          }
        />

        <div className="grid gap-3 sm:grid-cols-3">
          <SummaryStatCard
            label="نشطة"
            value={summary.active}
            icon={ShieldCheck}
            active={viewFilter === "active"}
            onClick={() => toggleStatFilter("active")}
          />
          <SummaryStatCard
            label="تنتهي خلال ١٤ يومًا"
            value={summary.expiringSoon}
            icon={AlertCircle}
            tone="warn"
            active={viewFilter === "expiring"}
            onClick={() => toggleStatFilter("expiring")}
          />
          <SummaryStatCard
            label="لم تُستخدم منذ ٣٠ يومًا"
            value={summary.stale}
            icon={Clock}
            tone="warn"
            active={viewFilter === "stale"}
            onClick={() => toggleStatFilter("stale")}
          />
        </div>

        <Card>
          <CardHeader className="flex-row items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-base">
              التوكنات المصدرة
              <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground tabular-nums">
                {formatArabicInteger(visibleTokens.length)}
              </span>
            </CardTitle>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void tokensQuery.refetch()}
              disabled={tokensQuery.isFetching}
            >
              <RefreshCw className={cn("h-4 w-4", tokensQuery.isFetching && "animate-spin")} />
              تحديث
            </Button>
          </CardHeader>

          <CardContent className="p-0">
            <div className="flex flex-col gap-3 border-y bg-muted/20 px-4 py-3 lg:flex-row lg:items-center">
              <div className="relative min-w-0 flex-1">
                <Label htmlFor="publisher-token-search" className="sr-only">
                  بحث في التوكنات
                </Label>
                <Search
                  className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="publisher-token-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="ابحث بالاسم أو البريد أو الوصف أو البادئة"
                  className="bg-background pr-9 pl-8"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="مسح البحث"
                    onClick={() => setQuery("")}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap gap-1" role="group" aria-label="تصفية الحالة">
                  {VIEW_FILTERS.map((filter) => {
                    const count = filterCounts[filter.id];
                    const selected = viewFilter === filter.id;
                    return (
                      <Button
                        key={filter.id}
                        type="button"
                        size="sm"
                        variant={selected ? "default" : "outline"}
                        aria-pressed={selected}
                        onClick={() => setViewFilter(filter.id)}
                        className="gap-1.5"
                      >
                        <span>{filter.label}</span>
                        <span
                          className={cn(
                            "rounded px-1 text-[11px] tabular-nums",
                            selected ? "bg-primary-foreground/20" : "bg-muted text-muted-foreground",
                          )}
                        >
                          {formatArabicInteger(count)}
                        </span>
                      </Button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <select
                    aria-label="ترتيب التوكنات"
                    value={sortBy}
                    onChange={(event) => setSortBy(event.target.value as PublisherTokenSort)}
                    className="h-8 min-w-[132px] rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {SORT_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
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
                <Button size="sm" onClick={() => setIssueDialogOpen(true)}>
                  <Plus className="h-4 w-4" />
                  إصدار أول توكن
                </Button>
              </div>
            ) : visibleTokens.length === 0 ? (
              <div className="space-y-2 p-8 text-center">
                <p className="text-sm text-muted-foreground">لا توجد توكنات مطابقة.</p>
                {(viewFilter !== "all" || query) ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setViewFilter("all");
                      setQuery("");
                    }}
                  >
                    عرض جميع التوكنات
                  </Button>
                ) : null}
              </div>
            ) : (
              <>
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-sm">
                    <thead className="border-b bg-muted/40 text-right text-xs text-muted-foreground">
                      <tr>
                        <th className="px-4 py-3 font-medium">المستخدم</th>
                        <th className="px-4 py-3 font-medium">الوصف والبادئة</th>
                        <th className="px-4 py-3 font-medium">الانتهاء والإنشاء</th>
                        <th className="px-4 py-3 font-medium">آخر استخدام</th>
                        <th className="px-4 py-3 font-medium">الحالة</th>
                        <th className="px-4 py-3 font-medium">إجراءات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {visibleTokens.map((token) => {
                        const status = publisherTokenStatus(token);
                        const statusLabel = publisherTokenStatusLabel(status);
                        const stale = isStalePublisherToken(token);
                        const busy = actionMutation.isPending && actionMutation.variables?.id === token.id;
                        const prefixCopied = copiedPrefixId === token.id;

                        return (
                          <tr
                            key={token.id}
                            className={cn(
                              "align-middle transition-colors hover:bg-muted/20",
                              status === "expiring" && "bg-amber-50/70 dark:bg-amber-950/20",
                            )}
                          >
                            <td className="px-4 py-3.5 text-right">
                              <div className="font-medium text-foreground">{token.name || "—"}</div>
                              <div className="mt-0.5">
                                <span
                                  className="inline-block font-mono text-xs text-muted-foreground"
                                  dir="ltr"
                                >
                                  {token.email}
                                </span>
                              </div>
                            </td>

                            <td className="max-w-[280px] px-4 py-3.5 text-right">
                              <div className="break-words font-medium text-foreground">
                                {token.label || "بدون وصف"}
                              </div>
                              <div className="mt-1 flex items-center gap-1.5">
                                <span
                                  className="inline-block rounded bg-muted/70 px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
                                  dir="ltr"
                                >
                                  {token.tokenPrefix}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`نسخ بادئة ${token.tokenPrefix}`}
                                  title="نسخ البادئة"
                                  onClick={() => void copyPrefix(token)}
                                  className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                >
                                  {prefixCopied ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-4 py-3.5 text-right">
                              <div className="font-medium">{expiryPhrase(token.expiresAt)}</div>
                              <div className="text-xs text-muted-foreground">
                                {formatDate(token.expiresAt)}
                              </div>
                              <div className="mt-0.5 text-[11px] text-muted-foreground/80">
                                أُنشئ {formatShortDate(token.createdAt)}
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-4 py-3.5 text-right">
                              <div className="flex items-center gap-1.5">
                                <span className="font-medium">{lastUsedPhrase(token.lastUsedAt)}</span>
                                {stale ? (
                                  <Badge
                                    variant="outline"
                                    className="border-amber-300 bg-amber-50 px-1.5 py-0 text-[10px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                                  >
                                    خامل
                                  </Badge>
                                ) : null}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                {formatDate(token.lastUsedAt)}
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-4 py-3.5 text-right">
                              <TokenStatusBadge status={status} label={statusLabel} />
                            </td>

                            <td className="whitespace-nowrap px-4 py-3.5 text-right">
                              <div className="flex gap-2">
                                {status === "active" || status === "expiring" ? (
                                  <>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={busy}
                                      onClick={() => setConfirmation({ action: "rotate", token })}
                                    >
                                      <RefreshCw className="h-3.5 w-3.5" />
                                      تدوير
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="text-destructive hover:text-destructive"
                                      disabled={busy}
                                      onClick={() => setConfirmation({ action: "revoke", token })}
                                    >
                                      <XCircle className="h-3.5 w-3.5" />
                                      إبطال
                                    </Button>
                                  </>
                                ) : (
                                  <span className="text-xs text-muted-foreground">لا إجراءات</span>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y md:hidden">
                  {visibleTokens.map((token) => {
                    const status = publisherTokenStatus(token);
                    const statusLabel = publisherTokenStatusLabel(status);
                    const stale = isStalePublisherToken(token);
                    const busy = actionMutation.isPending && actionMutation.variables?.id === token.id;
                    const prefixCopied = copiedPrefixId === token.id;

                    return (
                      <div
                        key={token.id}
                        className={cn(
                          "space-y-3 p-4",
                          status === "expiring" && "bg-amber-50/70 dark:bg-amber-950/20",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-medium text-foreground">{token.name || "—"}</div>
                            <span
                              className="inline-block font-mono text-xs text-muted-foreground"
                              dir="ltr"
                            >
                              {token.email}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {stale ? (
                              <Badge
                                variant="outline"
                                className="border-amber-300 bg-amber-50 text-[10px] text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                              >
                                خامل
                              </Badge>
                            ) : null}
                            <TokenStatusBadge status={status} label={statusLabel} />
                          </div>
                        </div>

                        <div className="space-y-1 text-sm">
                          <div className="break-words text-foreground">{token.label || "بدون وصف"}</div>
                          <div className="flex items-center gap-1.5">
                            <span
                              className="inline-block rounded bg-muted/70 px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
                              dir="ltr"
                            >
                              {token.tokenPrefix}
                            </span>
                            <button
                              type="button"
                              aria-label={`نسخ بادئة ${token.tokenPrefix}`}
                              onClick={() => void copyPrefix(token)}
                              className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                              {prefixCopied ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/30 p-2.5 text-xs">
                          <div>
                            <div className="text-muted-foreground">الانتهاء</div>
                            <div className="font-medium text-foreground">
                              {expiryPhrase(token.expiresAt)}
                            </div>
                          </div>
                          <div>
                            <div className="text-muted-foreground">آخر استخدام</div>
                            <div className="font-medium text-foreground">
                              {lastUsedPhrase(token.lastUsedAt)}
                            </div>
                          </div>
                        </div>

                        <div className="flex gap-2">
                          {status === "active" || status === "expiring" ? (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="flex-1"
                                disabled={busy}
                                onClick={() => setConfirmation({ action: "rotate", token })}
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                تدوير
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="flex-1 text-destructive hover:text-destructive"
                                disabled={busy}
                                onClick={() => setConfirmation({ action: "revoke", token })}
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                إبطال
                              </Button>
                            </>
                          ) : (
                            <span className="text-xs text-muted-foreground">لا إجراءات</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </CardContent>
        </Card>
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
    </DashboardLayout>
  );
}
