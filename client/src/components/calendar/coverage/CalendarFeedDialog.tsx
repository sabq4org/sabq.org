/**
 * «اشترك في تقويمك»: رابط سري يضيف مناسبات سبق إلى تقويم Google أو Apple.
 * الرمز يظهر مرة واحدة عند إنشائه (الخادم لا يحفظ إلا بصمته)، فيُحفظ في هذه الجلسة فقط لعرضه.
 */
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiRequest, apiUrl, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface FeedView {
  id: string;
  includeWorldDays: boolean;
  includeEvents: boolean;
  includeMyTasks: boolean;
  lastUsedAt: string | null;
}

type FeedKey = "includeWorldDays" | "includeEvents" | "includeMyTasks";

const OPTIONS: Array<{ key: FeedKey; title: string; hint: string }> = [
  { key: "includeWorldDays", title: "الأيام العالمية", hint: "الدولية والوطنية والدينية، بالتاريخ الهجري الصحيح كل عام" },
  { key: "includeEvents", title: "مناسبات الغرفة", hint: "ما أُضيف في تقويم سبق" },
  { key: "includeMyTasks", title: "مهامي", hint: "مواعيد تسليم مهامي في خطط التغطية" },
];

function feedHttpsUrl(token: string): string {
  const path = `/api/calendar-feed/${token}.ics`;
  const url = apiUrl(path);
  return url.startsWith("http") ? url : `${window.location.origin}${path}`;
}

export function CalendarFeedDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { toast } = useToast();
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const { data } = useQuery<{ feed: FeedView | null }>({ queryKey: ["/api/calendar-feed"], enabled: open });
  const feed = data?.feed ?? null;
  const [draft, setDraft] = useState<Record<FeedKey, boolean>>({ includeWorldDays: true, includeEvents: true, includeMyTasks: false });
  const values: Record<FeedKey, boolean> = feed
    ? { includeWorldDays: feed.includeWorldDays, includeEvents: feed.includeEvents, includeMyTasks: feed.includeMyTasks }
    : draft;

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/calendar-feed"] });
  const onError = (e: unknown) => toast({ title: "تعذّر الحفظ", description: e instanceof Error ? e.message : undefined, variant: "destructive" });

  const create = useMutation({
    mutationFn: () => apiRequest<{ token: string }>("/api/calendar-feed", { method: "POST", body: JSON.stringify(values) }),
    onSuccess: (res) => {
      setToken(res.token);
      setCopied(false);
      void refresh();
    },
    onError,
  });
  const update = useMutation({
    mutationFn: (patch: Partial<Record<FeedKey, boolean>>) => apiRequest("/api/calendar-feed", { method: "PATCH", body: JSON.stringify(patch) }),
    onSuccess: () => void refresh(),
    onError,
  });
  const revoke = useMutation({
    mutationFn: () => apiRequest("/api/calendar-feed", { method: "DELETE" }),
    onSuccess: () => {
      setToken(null);
      void refresh();
      toast({ title: "أُلغي الرابط", description: "لن يتحدّث التقويم المشترك بعد الآن." });
    },
    onError,
  });

  const toggle = (key: FeedKey) => {
    if (feed) update.mutate({ [key]: !values[key] });
    else setDraft((d) => ({ ...d, [key]: !d[key] }));
  };

  const https = token ? feedHttpsUrl(token) : null;
  const webcal = https ? https.replace(/^https?:/, "webcal:") : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" dir="rtl" data-testid="calendar-feed-dialog">
        <DialogHeader className="text-right">
          <DialogTitle>اشترك في تقويمك</DialogTitle>
          <DialogDescription>رابط خاص بك يضيف المناسبات إلى تقويم Google أو Apple، ويتحدّث وحده كل بضع ساعات.</DialogDescription>
        </DialogHeader>
        <div>
          {OPTIONS.map((o) => (
            <div key={o.key} className="flex items-center justify-between gap-3 border-t border-border/60 py-3 text-sm">
              <div>
                {o.title}
                <small className="block text-xs text-muted-foreground">{o.hint}</small>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={values[o.key]}
                aria-label={o.title}
                onClick={() => toggle(o.key)}
                className={`no-min-touch-size relative h-6 w-10 shrink-0 rounded-full transition-colors ${values[o.key] ? "bg-primary" : "bg-slate-300"}`}
              >
                <span className={`absolute top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow transition-all ${values[o.key] ? "right-[19px]" : "right-[3px]"}`} />
              </button>
            </div>
          ))}
        </div>

        {https && webcal ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-full bg-slate-50 py-1.5 pe-1.5 ps-3">
              <code className="min-w-0 flex-1 truncate text-xs text-muted-foreground" dir="ltr">{webcal}</code>
              <button
                type="button"
                className="no-min-touch-size h-8 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(webcal);
                    setCopied(true);
                  } catch {
                    toast({ title: "انسخ الرابط يدويًا", description: webcal });
                  }
                }}
                data-testid="button-copy-feed"
              >
                {copied ? "✓ نُسخ" : "نسخ"}
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center rounded-full bg-sky-50 px-3 text-xs font-semibold text-sky-800"
              >
                أضف إلى Google
              </a>
              <a href={webcal} className="inline-flex h-8 items-center rounded-full bg-sky-50 px-3 text-xs font-semibold text-sky-800">
                أضف إلى Apple
              </a>
              <a href={https} download="sabq-calendar.ics" className="inline-flex h-8 items-center rounded-full border border-border bg-white px-3 text-xs font-semibold">
                تنزيل ملف .ics
              </a>
            </div>
            <p className="text-xs text-muted-foreground">احتفظ بالرابط الآن: لأمانه لا يُعرض مرة أخرى. إن فقدته أنشئ رابطًا جديدًا.</p>
          </div>
        ) : feed ? (
          <div className="space-y-2 rounded-2xl bg-slate-50 px-4 py-3 text-sm">
            <p>لديك رابط فعّال{feed.lastUsedAt ? "، ويقرؤه تقويمك" : ""}. لأمانه لا يُعرض مرة أخرى.</p>
            <button
              type="button"
              onClick={() => create.mutate()}
              disabled={create.isPending}
              className="no-min-touch-size h-8 rounded-full bg-primary px-3 text-xs font-semibold text-primary-foreground"
            >
              أنشئ رابطًا جديدًا (يوقف القديم)
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => create.mutate()}
            disabled={create.isPending}
            className="no-min-touch-size h-10 w-full rounded-full bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-60"
            data-testid="button-create-feed"
          >
            أنشئ رابط الاشتراك
          </button>
        )}

        <p className="text-xs text-muted-foreground">
          الرابط سري ولا يظهر فيه اسمك. لا يحوي ملاحظات داخلية ولا أسماء المكلّفين.
        </p>
        {(feed || token) && (
          <button
            type="button"
            onClick={() => revoke.mutate()}
            className="no-min-touch-size h-8 self-start rounded-full border border-border bg-white px-3 text-xs font-semibold text-destructive"
            data-testid="button-revoke-feed"
          >
            إلغاء الرابط
          </button>
        )}
      </DialogContent>
    </Dialog>
  );
}
