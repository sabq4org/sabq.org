/**
 * تبويب «لرئيس التحرير» في قائمة الأخبار (12-10): كل ما ينتظر قرار رئيس
 * التحرير، الإحالات اليدوية والأخبار المحجوزة لكلمة محظورة، في مكان واحد.
 *
 * - رئيس التحرير ومسؤول النظام: انشر الآن، اعتمد الجدولة، افتح، أعده، احذف.
 * - مدراء المحتوى (المحيل وغيره): يرون الصف ويعدّلون الخبر ويسحبون الإحالة،
 *   ولا زر نشر لهم (الخادم يرفضه أيضًا).
 * التصور المعتمد: https://claude.ai/artifact/RthDMGeuSYgskUQxafEQDk
 */
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { formatReferralTime } from "@/components/editor/ChiefReferral";

export const CHIEF_BOARD_KEY = "/api/admin/publish-holds/board";

export type ChiefBoardItem = {
  id: string;
  articleId: string;
  articleTitle: string | null;
  words: string[];
  kind?: "banned_word" | "referral";
  requestNote?: string | null;
  requestedStatus: string;
  requestedScheduledAt: string | null;
  actorLabel: string | null;
  actorName?: string | null;
  createdAt: string;
  decidedAt: string | null;
  returnNote: string | null;
  isOpinion?: boolean;
  imageUrl?: string | null;
};

export type ChiefBoard = { canApprove: boolean; pending: ChiefBoardItem[]; returned: ChiefBoardItem[] };

/** لوحة التبويب، مع العدد للبطاقة. */
export function useChiefBoard(enabled: boolean) {
  const query = useQuery<ChiefBoard | null>({
    queryKey: [CHIEF_BOARD_KEY],
    enabled,
    staleTime: 20_000,
    refetchInterval: enabled ? 60_000 : false,
  });
  const board = query.data ?? null;
  return {
    board,
    isLoading: query.isLoading,
    error: query.error as Error | null,
    pendingCount: Array.isArray(board?.pending) ? board!.pending.length : 0,
  };
}

const pill = "no-min-touch-size h-9 rounded-full px-3.5 text-[13px] font-semibold";

function who(item: ChiefBoardItem): string {
  return item.actorName || item.actorLabel || "محرر";
}

function invalidateAll(articleId: string) {
  queryClient.invalidateQueries({ queryKey: [CHIEF_BOARD_KEY] });
  queryClient.invalidateQueries({ queryKey: ["/api/admin/publish-holds"] });
  queryClient.invalidateQueries({ queryKey: ["/api/admin/articles"] });
  queryClient.invalidateQueries({ queryKey: ["/api/admin/articles/metrics"] });
  queryClient.invalidateQueries({ queryKey: [`/api/admin/publish-holds/status?ids=${articleId}`] });
}

export function ChiefReferralBoard({ board, isLoading, error }: { board: ChiefBoard | null; isLoading: boolean; error: Error | null }) {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [returning, setReturning] = useState<ChiefBoardItem | null>(null);
  const [returnNote, setReturnNote] = useState("");
  const [deleting, setDeleting] = useState<ChiefBoardItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const canApprove = Boolean(board?.canApprove);

  const act = useMutation({
    mutationFn: async (input: { item: ChiefBoardItem; path: string; body?: Record<string, unknown> }) => {
      setBusyId(input.item.id);
      return apiRequest(input.path, { method: "POST", body: JSON.stringify(input.body ?? {}) });
    },
    onSuccess: (_data, input) => {
      invalidateAll(input.item.articleId);
    },
    onError: (err: Error) => {
      toast({ title: "تعذر تنفيذ القرار", description: err.message, variant: "destructive" });
    },
    onSettled: () => setBusyId(null),
  });

  const run = (item: ChiefBoardItem, path: string, body: Record<string, unknown> | undefined, done: string) =>
    act.mutate({ item, path, body }, { onSuccess: () => toast({ title: done, description: item.articleTitle ?? undefined }) });

  const openEditor = (item: ChiefBoardItem) => navigate(`/dashboard/articles/${item.articleId}/edit`);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-[22px] bg-white p-10 text-sm text-[#6B7C8F] dark:bg-card" data-testid="chief-board-loading">
        <Loader2 className="h-4 w-4 animate-spin" /> جارٍ التحميل…
      </div>
    );
  }
  if (error || !board) {
    return (
      <div className="rounded-[22px] bg-white p-6 text-sm text-[#C2413B] dark:bg-card" data-testid="chief-board-error">
        تعذر تحميل ما ينتظر رئيس التحرير. {error?.message ?? ""}
      </div>
    );
  }

  const pending = Array.isArray(board.pending) ? board.pending : [];
  const returned = Array.isArray(board.returned) ? board.returned : [];

  const scheduleFuture = (item: ChiefBoardItem) =>
    item.requestedStatus === "scheduled" && item.requestedScheduledAt && new Date(item.requestedScheduledAt).getTime() > Date.now();

  return (
    <div className="overflow-hidden rounded-[22px] bg-white shadow-[0_2px_10px_rgba(27,43,58,0.07)] dark:bg-card" data-testid="chief-board">
      {pending.length === 0 && returned.length === 0 ? (
        <div className="px-6 py-12 text-center" data-testid="chief-board-empty">
          <p className="text-base font-semibold text-[#1B2B3A] dark:text-foreground">لا شيء بانتظار رئيس التحرير الآن</p>
          <p className="mt-1 text-sm text-[#6B7C8F]">الأخبار المحالة والمحجوزة لكلمة محظورة تظهر هنا.</p>
        </div>
      ) : null}

      {pending.map((item) => {
        const referral = item.kind === "referral";
        const busy = busyId === item.id && act.isPending;
        const future = scheduleFuture(item);
        return (
          <div
            key={item.id}
            className="grid grid-cols-1 items-center gap-3.5 border-b border-[#EEF2F6] px-[18px] py-3.5 last:border-b-0 md:grid-cols-[64px_minmax(0,1fr)_auto] dark:border-border"
            data-testid={`chief-row-${item.articleId}`}
          >
            <ChiefThumb url={item.imageUrl} />
            <div className="min-w-0">
              <button type="button" onClick={() => openEditor(item)} className="text-start font-semibold leading-relaxed text-[#1B2B3A] hover:text-[#0B6FA8] dark:text-foreground">
                {item.articleTitle || "خبر بلا عنوان"}
              </button>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12.5px] text-[#6B7C8F]">
                {referral ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F1EEFD] px-2.5 py-0.5 text-xs font-semibold text-[#6D5BD0]">
                    {canApprove ? "إحالة" : <><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" />محال لرئيس التحرير</>}
                  </span>
                ) : (
                  <span className="rounded-full bg-[#FFF4E0] px-2.5 py-0.5 text-xs font-semibold text-[#B45309]">كلمة محظورة</span>
                )}
                {referral ? (
                  <span>
                    أحاله {who(item)} · {formatReferralTime(item.createdAt)} ·{" "}
                    {item.requestedStatus === "scheduled" && item.requestedScheduledAt
                      ? `طلب موعد ${formatReferralTime(item.requestedScheduledAt)}`
                      : "طلب النشر فورًا"}
                  </span>
                ) : (
                  <span>
                    ورد فيه {item.words.map((word) => `«${word}»`).join(" و")} · طلب نشره {who(item)} · {formatReferralTime(item.createdAt)}
                  </span>
                )}
              </div>
              {referral && item.requestNote ? (
                <div className="mt-1.5 rounded-xl bg-[#FAFBFD] px-2.5 py-1.5 text-[13px] text-[#3C4D5E] dark:bg-muted/40 dark:text-muted-foreground">«{item.requestNote}»</div>
              ) : null}
            </div>
            <div className="flex flex-wrap justify-start gap-1.5 md:justify-end">
              {canApprove ? (
                <>
                  {!item.isOpinion && future ? (
                    <Button size="sm" disabled={busy} className={cn(pill, "bg-[#0E8A5F] text-white hover:bg-[#0B7550]")} onClick={() => run(item, `/api/admin/publish-holds/${item.id}/decide`, { action: "schedule" }, "اعتُمدت الجدولة")} data-testid={`chief-schedule-${item.articleId}`}>
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      اعتمد الجدولة {formatReferralTime(item.requestedScheduledAt)}
                    </Button>
                  ) : null}
                  {!item.isOpinion ? (
                    <Button size="sm" disabled={busy} variant={future ? "outline" : "default"} className={cn(pill, !future && "bg-[#0E8A5F] text-white hover:bg-[#0B7550]")} onClick={() => run(item, `/api/admin/publish-holds/${item.id}/decide`, { action: "publish" }, "نُشر الخبر")} data-testid={`chief-publish-${item.articleId}`}>
                      {busy && !future ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      انشر الآن
                    </Button>
                  ) : null}
                  <Button size="sm" variant="outline" className={pill} onClick={() => openEditor(item)}>افتح في المحرر</Button>
                  <Button size="sm" variant="outline" className={pill} disabled={busy} onClick={() => { setReturning(item); setReturnNote(""); }} data-testid={`chief-return-${item.articleId}`}>أعده</Button>
                  <Button size="sm" variant="outline" className={cn(pill, "border-[#F1D3D1] text-[#C2413B] hover:bg-[#FDF2F1]")} disabled={busy} onClick={() => setDeleting(item)} data-testid={`chief-delete-${item.articleId}`}>احذف</Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="outline" className={pill} onClick={() => openEditor(item)} data-testid={`chief-edit-${item.articleId}`}>تعديل</Button>
                  {referral ? (
                    <Button size="sm" variant="ghost" disabled={busy} className={cn(pill, "text-[#0B6FA8]")} onClick={() => run(item, `/api/admin/publish-holds/${item.id}/withdraw`, undefined, "سُحبت الإحالة")} data-testid={`chief-withdraw-${item.articleId}`}>
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                      سحب الإحالة
                    </Button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        );
      })}

      {returned.map((item) => {
        const busy = busyId === item.id && act.isPending;
        const future = scheduleFuture(item);
        return (
          <div
            key={item.id}
            className="grid grid-cols-1 items-center gap-3.5 border-b border-[#EEF2F6] px-[18px] py-3.5 last:border-b-0 md:grid-cols-[64px_minmax(0,1fr)_auto] dark:border-border"
            data-testid={`chief-returned-${item.articleId}`}
          >
            <ChiefThumb url={item.imageUrl} />
            <div className="min-w-0">
              <button type="button" onClick={() => openEditor(item)} className="text-start font-semibold leading-relaxed text-[#1B2B3A] hover:text-[#0B6FA8] dark:text-foreground">
                {item.articleTitle || "خبر بلا عنوان"}
              </button>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12.5px] text-[#6B7C8F]">
                <span className="rounded-full bg-[#FFF4E0] px-2.5 py-0.5 text-xs font-semibold text-[#B45309]">أعاده رئيس التحرير</span>
                {item.returnNote ? <span>«{item.returnNote}»</span> : <span>أحاله {who(item)}</span>}
              </div>
            </div>
            <div className="flex flex-wrap justify-start gap-1.5 md:justify-end">
              <Button size="sm" variant="outline" className={pill} onClick={() => openEditor(item)}>تعديل</Button>
              {!canApprove ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  className={cn(pill, "border-[#CFC6F6] text-[#6D5BD0] hover:bg-[#F1EEFD]")}
                  onClick={() => run(item, "/api/admin/publish-holds/refer", {
                    articleId: item.articleId,
                    requestedStatus: future ? "scheduled" : "published",
                    scheduledAt: future ? item.requestedScheduledAt : null,
                    note: item.requestNote ?? "",
                  }, "أُحيل الخبر مجددًا")}
                  data-testid={`chief-rerefer-${item.articleId}`}
                >
                  أحِل مجددًا
                </Button>
              ) : null}
            </div>
          </div>
        );
      })}

      <AlertDialog open={Boolean(returning)} onOpenChange={(open) => { if (!open) setReturning(null); }}>
        <AlertDialogContent dir="rtl" className="max-w-[420px] rounded-[20px]">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle>أعده لمن أحاله</AlertDialogTitle>
            <AlertDialogDescription>يبقى مسودة، ويصل {returning ? who(returning) : "المحرر"} تنبيه بالسبب.</AlertDialogDescription>
          </AlertDialogHeader>
          <textarea
            rows={3}
            value={returnNote}
            maxLength={500}
            onChange={(event) => setReturnNote(event.target.value)}
            placeholder="السبب باختصار (اختياري)"
            className="w-full resize-none rounded-[14px] border border-[#DCE4EC] px-3 py-2.5 text-[15px]"
            data-testid="input-chief-return-note"
          />
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="rounded-full">إلغاء</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-full bg-[#1E9BE6] hover:bg-[#1789CF]"
              onClick={() => {
                if (returning) run(returning, `/api/admin/publish-holds/${returning.id}/return`, { note: returnNote }, "أُعيد الخبر");
                setReturning(null);
              }}
              data-testid="button-chief-return-confirm"
            >
              أعده
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => { if (!open) setDeleting(null); }}>
        <AlertDialogContent dir="rtl" className="max-w-[420px] rounded-[20px]">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle>حذف الخبر؟</AlertDialogTitle>
            <AlertDialogDescription>ينتقل إلى المؤرشف ويمكن استرجاعه، ويصل من أحاله تنبيه بالقرار.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="rounded-full">إلغاء</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-full bg-[#C2413B] hover:bg-[#A9362F]"
              onClick={() => {
                if (deleting) run(deleting, `/api/admin/publish-holds/${deleting.id}/decide`, { action: "delete" }, "حُذف الخبر");
                setDeleting(null);
              }}
              data-testid="button-chief-delete-confirm"
            >
              احذف
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ChiefThumb({ url }: { url?: string | null }) {
  return url ? (
    <img src={url} alt="" loading="lazy" className="hidden h-12 w-16 rounded-[10px] object-cover md:block" />
  ) : (
    <div className="hidden h-12 w-16 rounded-[10px] bg-gradient-to-br from-[#DCEFFC] to-[#EAF2F9] md:block" aria-hidden="true" />
  );
}
