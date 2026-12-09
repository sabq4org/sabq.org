import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";

/**
 * نافذة «ترجمة الخبر»: سطر للإنجليزية وسطر للأوردو، ولكل لغة حالتها
 * (لم يُترجم بعد / جارٍ / مترجم مع رابط الخبر)، فلا تتكرر الترجمة.
 * النموذج المعتمد: https://claude.ai/artifact/Mahh3a3kZzb2zmgHXPWeMy
 */

type Edition = { id: string; title: string; status: string; url: string | null } | null;
type TranslationsStatus = { en: Edition; ur: Edition };
type Lang = "en" | "ur";

const LANGS: Array<{
  key: Lang;
  label: string;
  badge: string;
  badgeClass: string;
  endpoint: string;
  successTitle: string;
}> = [
  {
    key: "en",
    label: "الإنجليزية",
    badge: "EN",
    badgeClass: "bg-[#E6F4FD] text-[#0B6FA8] font-bold",
    endpoint: "translate-to-english",
    successTitle: "نُشر الخبر في النسخة الإنجليزية",
  },
  {
    key: "ur",
    label: "الأوردو",
    badge: "اردو",
    badgeClass: "bg-[#EEF8F1] text-[#1F7A45] font-semibold",
    endpoint: "translate-to-urdu",
    successTitle: "نُشر الخبر في النسخة الأوردية",
  },
];

function statusQueryKey(articleId: string) {
  return ["/api/admin/articles", articleId, "translations"] as const;
}

function LanguageRow({
  articleId,
  lang,
  edition,
  loadingStatus,
}: {
  articleId: string;
  lang: (typeof LANGS)[number];
  edition: Edition;
  loadingStatus: boolean;
}) {
  const { toast } = useToast();
  const mutation = useMutation({
    mutationFn: () =>
      apiRequest<{ enArticleTitle?: string; urArticleTitle?: string }>(
        `/api/admin/articles/${articleId}/${lang.endpoint}`,
        { method: "POST" },
      ),
    onSuccess: (data) => {
      toast({ title: lang.successTitle, description: data?.enArticleTitle || data?.urArticleTitle || undefined });
      queryClient.invalidateQueries({ queryKey: statusQueryKey(articleId) });
    },
    onError: (error: any) => {
      // 409 = مترجم سابقًا: نحدّث الحالة بدل إظهار خطأ مخيف.
      queryClient.invalidateQueries({ queryKey: statusQueryKey(articleId) });
      toast({
        title: "تعذّرت الترجمة",
        description: error?.message || "حاول مرة أخرى",
        variant: "destructive",
      });
    },
  });

  const done = Boolean(edition);
  const busy = mutation.isPending;
  let statusText = "لم يُترجم بعد";
  let statusClass = "text-[#5B6B7A]";
  if (busy) statusText = "جارٍ الترجمة، قرابة نصف دقيقة";
  else if (done && edition?.status === "published") {
    statusText = "منشور";
    statusClass = "text-[#1F7A45]";
  } else if (done) {
    statusText = "مترجم، بانتظار النشر في لوحتها";
    statusClass = "text-[#1F7A45]";
  }

  return (
    <div className="flex items-center gap-3.5 px-4 py-4" data-testid={`translate-row-${lang.key}`}>
      <div
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] text-[15px] ${lang.badgeClass}`}
        dir={lang.key === "en" ? "ltr" : "rtl"}
        aria-hidden="true"
      >
        {lang.badge}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-base font-semibold text-[#1B2B3A]">{lang.label}</span>
        <span className={`text-[13px] ${statusClass}`}>{loadingStatus ? "…" : statusText}</span>
      </div>
      {busy ? (
        <span className="flex h-11 items-center gap-2 rounded-full bg-[#E6F4FD] px-4 text-sm font-semibold text-[#0B6FA8]">
          <Loader2 className="h-4 w-4 animate-spin" />
          جارٍ الترجمة
        </span>
      ) : done ? (
        edition?.url ? (
          <a
            href={edition.url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-11 items-center rounded-full border border-[#CFE7F8] px-4 text-sm font-semibold text-[#0B6FA8] hover:text-[#08557F]"
            data-testid={`translate-open-${lang.key}`}
          >
            افتح الخبر
          </a>
        ) : null
      ) : (
        <Button
          onClick={() => mutation.mutate()}
          disabled={loadingStatus}
          className="h-11 rounded-full bg-[#1E9BE6] px-5 text-[15px] font-semibold text-white hover:bg-[#1789CF]"
          data-testid={`translate-start-${lang.key}`}
        >
          ترجم وانشر
        </Button>
      )}
    </div>
  );
}

export function TranslateArticleDialog({
  articleId,
  articleTitle,
  open,
  onOpenChange,
}: {
  articleId: string;
  articleTitle?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data, isLoading } = useQuery<TranslationsStatus | null>({
    queryKey: statusQueryKey(articleId),
    queryFn: () => apiRequest<TranslationsStatus>(`/api/admin/articles/${articleId}/translations`),
    enabled: open,
    staleTime: 0,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[520px] rounded-[22px] border-0 bg-white p-7 shadow-[0_18px_48px_rgba(27,43,58,0.12)]" dir="rtl">
        <DialogHeader className="space-y-1.5 pr-8 text-right">
          <span className="text-[13px] text-[#5B6B7A]">ترجمة الخبر</span>
          <DialogTitle className="text-xl font-bold leading-relaxed text-[#1B2B3A]">
            {articleTitle ? `«${articleTitle}»` : "اختر النسخة"}
          </DialogTitle>
          <DialogDescription className="text-sm text-[#5B6B7A]">
            اختر النسخة. الترجمة صحفية بأسلوب كل لغة، وتُنشر في صفحتها الرئيسية فور انتهائها.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col divide-y divide-[#EEF2F6] rounded-[18px] border border-[#EEF2F6]">
          {LANGS.map((lang) => (
            <LanguageRow
              key={lang.key}
              articleId={articleId}
              lang={lang}
              edition={data?.[lang.key] ?? null}
              loadingStatus={isLoading}
            />
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] text-[#5B6B7A]">كل لغة تُترجم مرة واحدة فقط.</span>
          <Button
            variant="outline"
            className="h-11 rounded-full border-[#EEF2F6] px-5"
            onClick={() => onOpenChange(false)}
          >
            إغلاق
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
