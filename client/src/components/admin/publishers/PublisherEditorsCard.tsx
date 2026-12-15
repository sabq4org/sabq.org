import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, apiUrl } from "@/lib/queryClient";
import { Loader2, PenLine, Search, ShieldCheck, X } from "lucide-react";

interface EditorRow {
  id: string;
  name: string;
  role: string | null;
  profileImageUrl: string | null;
  grantedAt: string;
  publisherCount: number;
  publishedThisMonth: number;
}

interface Candidate {
  id: string;
  name: string;
  role: string | null;
  profileImageUrl: string | null;
  alreadyAdded: boolean;
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join(" ");

function formatDay(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "long" });
}

/** يرجع null حين الجدول لم يُنشأ بعد على الإنتاج (503). */
async function fetchJson<T>(url: string): Promise<{ ok: true; data: T } | { ok: false; notReady: boolean }> {
  const res = await fetch(apiUrl(url), { credentials: "include" });
  if (res.status === 503) return { ok: false, notReady: true };
  if (!res.ok) return { ok: false, notReady: false };
  return { ok: true, data: (await res.json()) as T };
}

/**
 * محررو سبق المسموح لهم بالنشر لهذه الوكالة (2026-12-01).
 * يرون الوكالة في حقل «الناشر» عند كتابة الخبر (اللوحة و«نشر سبق»).
 * يختلفون عن «مستخدمو الوكالة»: لا يدخلون بوابتها، وأخبارهم لسبق تبقى لسبق.
 */
export function PublisherEditorsCard({
  publisherId,
  publisherName,
  variant = "card",
}: {
  publisherId: string;
  publisherName: string;
  variant?: "card" | "portal";
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const editorsKey = [`/api/admin/publishers/${publisherId}/editors`];
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const editorsQuery = useQuery({
    queryKey: editorsKey,
    queryFn: () => fetchJson<{ editors: EditorRow[] }>(editorsKey[0]),
  });
  const notReady = editorsQuery.data?.ok === false && editorsQuery.data.notReady;
  const editors = editorsQuery.data?.ok && Array.isArray(editorsQuery.data.data.editors) ? editorsQuery.data.data.editors : [];

  const candidatesQuery = useQuery({
    queryKey: [`/api/admin/publishers/${publisherId}/editor-candidates`, debounced],
    queryFn: () => fetchJson<{ candidates: Candidate[] }>(`/api/admin/publishers/${publisherId}/editor-candidates?q=${encodeURIComponent(debounced)}`),
    enabled: debounced.length >= 2 && !notReady,
  });
  const candidates = candidatesQuery.data?.ok && Array.isArray(candidatesQuery.data.data.candidates) ? candidatesQuery.data.data.candidates : [];

  const grant = useMutation({
    mutationFn: (userId: string) =>
      apiRequest(`/api/admin/publishers/${publisherId}/editors`, {
        method: "POST",
        body: JSON.stringify({ userId }),
        headers: { "Content-Type": "application/json" },
      }),
    onSuccess: (result: { message?: string }) => {
      queryClient.invalidateQueries({ queryKey: editorsKey });
      queryClient.invalidateQueries({ queryKey: [`/api/admin/publishers/${publisherId}/editor-candidates`] });
      setQuery("");
      toast({ title: result?.message || "تمت الإضافة" });
    },
    onError: (error: Error) => toast({ title: "تعذرت الإضافة", description: error.message, variant: "destructive" }),
  });

  const revoke = useMutation({
    mutationFn: (userId: string) => apiRequest(`/api/admin/publishers/${publisherId}/editors/${userId}`, { method: "DELETE" }),
    onSuccess: (result: { message?: string }) => {
      queryClient.invalidateQueries({ queryKey: editorsKey });
      toast({ title: result?.message || "أُزيل من القائمة" });
    },
    onError: (error: Error) => toast({ title: "تعذرت الإزالة", description: error.message, variant: "destructive" }),
  });

  if (variant === "portal") {
    return (
      <div className="pp-grp" style={{ margin: 0 }} data-pp-target="editors" data-testid="card-publisher-editors">
        <div className="pp-sec" style={{ margin: "14px 18px 4px" }}>
          <h3>محررو سبق المسموح لهم بالنشر لها</h3>
        </div>
        {notReady ? (
          <div className="pp-empty">القائمة تنتظر تنفيذ ملف SQL على قاعدة الإنتاج.</div>
        ) : (
          <>
            <div style={{ padding: "4px 18px 8px" }}>
              <label className="pp-search" style={{ width: "100%" }}>
                <Search className="h-4 w-4" aria-hidden="true" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="اكتب اسم الزميل من فريق سبق"
                  aria-label="ابحث عن زميل لإضافته"
                  data-testid="input-editor-search"
                />
              </label>
            </div>
            {debounced.length >= 2 ? (
              <div data-testid="editor-candidates" style={{ background: "var(--pp-bg)", margin: "0 18px 8px", borderRadius: 16 }}>
                {candidatesQuery.isLoading ? (
                  <div className="pp-empty" style={{ padding: 14 }}>جارٍ البحث…</div>
                ) : candidates.length === 0 ? (
                  <div className="pp-empty" style={{ padding: 14 }}>لا يوجد زميل بهذا الاسم.</div>
                ) : (
                  candidates.map((c) => (
                    <div key={c.id} className="pp-row" style={{ padding: "9px 14px" }}>
                      <Avatar className="h-8 w-8">
                        {c.profileImageUrl && <AvatarImage src={c.profileImageUrl} alt="" />}
                        <AvatarFallback style={{ background: "var(--pp-soft)", color: "var(--pp-link)", fontSize: 12 }}>{initials(c.name)}</AvatarFallback>
                      </Avatar>
                      <div className="pp-tx"><b style={{ fontSize: 14 }}>{c.name}</b></div>
                      {c.alreadyAdded ? (
                        <small style={{ color: "var(--pp-ink3)" }}>مضاف</small>
                      ) : (
                        <button type="button" className="pp-btn sm p" disabled={grant.isPending} onClick={() => grant.mutate(c.id)} data-testid={`button-grant-${c.id}`}>
                          إضافة
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            ) : null}
            {editors.map((e) => (
              <div key={e.id} className="pp-row" data-testid={`editor-row-${e.id}`}>
                <Avatar className="h-10 w-10">
                  {e.profileImageUrl && <AvatarImage src={e.profileImageUrl} alt="" />}
                  <AvatarFallback style={{ background: "var(--pp-soft)", color: "var(--pp-link)", fontWeight: 700 }}>{initials(e.name)}</AvatarFallback>
                </Avatar>
                <div className="pp-tx">
                  <b style={{ fontSize: 14 }}>{e.name}</b>
                  <small>
                    {e.publisherCount === 1 ? "له هذا الناشر فقط" : `مسموح له بـ ${e.publisherCount} ناشرين`} · أُضيف {formatDay(e.grantedAt)} ·{" "}
                    <bdi>{e.publishedThisMonth}</bdi> أخبار هذا الشهر
                  </small>
                </div>
                <button
                  type="button"
                  className="pp-btn sm t"
                  aria-label={`إزالة ${e.name}`}
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate(e.id)}
                  data-testid={`button-revoke-${e.id}`}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
            <div className="pp-row">
              <div className="pp-ico c-b">
                <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
              </div>
              <div className="pp-tx">
                <b style={{ fontSize: 14 }}>مسؤولو النظام</b>
                <small>يرون كل الناشرين تلقائيًا، لا حاجة لإضافتهم</small>
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <Card className="border-border/60 shadow-none" data-testid="card-publisher-editors">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <PenLine className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          محررو سبق المسموح لهم بالنشر لها
        </CardTitle>
        <p className="text-xs leading-relaxed text-muted-foreground">
          يرون «{publisherName}» في حقل «الناشر» عند كتابة الخبر دون دخول بوابة الوكالة.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {notReady ? (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">القائمة تنتظر تنفيذ ملف SQL على قاعدة الإنتاج.</p>
        ) : (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="اكتب اسم الزميل من فريق سبق..."
                className="rounded-xl pr-9"
                aria-label="ابحث عن زميل لإضافته"
                data-testid="input-editor-search"
              />
            </div>

            {debounced.length >= 2 && (
              <div className="divide-y divide-border/60 rounded-xl border border-border/60" data-testid="editor-candidates">
                {candidatesQuery.isLoading ? (
                  <div className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />جارٍ البحث…</div>
                ) : candidates.length === 0 ? (
                  <p className="px-3 py-3 text-sm text-muted-foreground">لا يوجد زميل بهذا الاسم.</p>
                ) : (
                  candidates.map((c) => (
                    <div key={c.id} className="flex items-center gap-3 px-3 py-2">
                      <Avatar className="h-8 w-8">
                        {c.profileImageUrl && <AvatarImage src={c.profileImageUrl} alt="" />}
                        <AvatarFallback className="bg-primary/10 text-xs text-primary">{initials(c.name)}</AvatarFallback>
                      </Avatar>
                      <span className="flex-1 truncate text-sm font-medium">{c.name}</span>
                      {c.alreadyAdded ? (
                        <span className="text-xs text-muted-foreground">مضاف</span>
                      ) : (
                        <Button size="sm" className="rounded-full" disabled={grant.isPending} onClick={() => grant.mutate(c.id)} data-testid={`button-grant-${c.id}`}>
                          إضافة
                        </Button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {editorsQuery.isLoading ? (
              <Skeleton className="h-16 w-full rounded-2xl" />
            ) : (
              <div className="divide-y divide-border/60">
                {editors.map((e) => (
                  <div key={e.id} className="flex items-center gap-3 py-3" data-testid={`editor-row-${e.id}`}>
                    <Avatar className="h-10 w-10">
                      {e.profileImageUrl && <AvatarImage src={e.profileImageUrl} alt="" />}
                      <AvatarFallback className="bg-primary/10 text-sm font-bold text-primary">{initials(e.name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{e.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {e.publisherCount === 1 ? "له هذا الناشر فقط" : `مسموح له بـ ${e.publisherCount} ناشرين`} · أُضيف {formatDay(e.grantedAt)}
                      </p>
                    </div>
                    <span className="hidden text-xs text-muted-foreground sm:inline">{e.publishedThisMonth} أخبار هذا الشهر</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 shrink-0 rounded-full"
                      aria-label={`إزالة ${e.name}`}
                      disabled={revoke.isPending}
                      onClick={() => revoke.mutate(e.id)}
                      data-testid={`button-revoke-${e.id}`}
                    >
                      <X className="h-4 w-4 text-red-600" aria-hidden="true" />
                    </Button>
                  </div>
                ))}
                <div className="flex items-center gap-3 py-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted">
                    <ShieldCheck className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">مسؤولو النظام</p>
                    <p className="text-xs text-muted-foreground">يرون كل الناشرين تلقائيًا، لا حاجة لإضافتهم</p>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
