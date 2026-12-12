import { useState, useEffect, useRef, useCallback } from "react";
import { OPEN_SEARCH_EVENT } from "@/lib/searchEvents";
import { formatArticleTimestamp } from "@/lib/formatTime";
import { Search, X, Loader2, Clock, TrendingUp, ArrowLeft } from "lucide-react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { trackSearch } from "@/lib/analytics";

interface SearchResult {
  id: string;
  title: string;
  slug: string;
  englishSlug?: string;
  imageUrl?: string;
  publishedAt?: string;
  excerpt?: string;
  categoryName?: string;
  categorySlug?: string;
  views?: number;
  matchType: "title" | "content";
}

interface SearchResponse {
  results: SearchResult[];
  query: string;
  titleMatches: number;
  contentMatches: number;
}

interface SearchDialogProps {
  buttonClassName?: string;
  buttonVariant?: "default" | "destructive" | "outline" | "secondary" | "ghost";
  iconClassName?: string;
}

export function SearchDialog({ buttonClassName, buttonVariant = "ghost", iconClassName }: SearchDialogProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query);
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (open && inputRef.current) {
      const timer = setTimeout(() => inputRef.current?.focus(), 100);
      return () => clearTimeout(timer);
    }
    if (!open) {
      setQuery("");
      setDebouncedQuery("");
    }
  }, [open]);

  // Keyboard shortcut: Ctrl/Cmd + K to open
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // فتح البحث من صفحة أخرى بنص جاهز (مثل «ابحث في كل الأرشيف» في صفحة الأخبار).
  // الترويسة تضع نسختين (جوال وسطح مكتب)؛ تستجيب الظاهرة منهما فقط.
  useEffect(() => {
    const handleOpen = (e: Event) => {
      if (!triggerRef.current || triggerRef.current.offsetParent === null) return;
      const q = (e as CustomEvent<{ q?: string }>).detail?.q;
      if (typeof q === "string") setQuery(q);
      setOpen(true);
    };
    window.addEventListener(OPEN_SEARCH_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_SEARCH_EVENT, handleOpen);
  }, []);

  const { data, isLoading, isFetching, isError } = useQuery<SearchResponse>({
    queryKey: ["/api/search", { q: debouncedQuery }],
    enabled: debouncedQuery.length >= 2,
  });

  // Measure a completed search once the API has settled. Tracking on the
  // debounce counted every intermediate phrase while the reader was typing.
  const trackedSearchRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) trackedSearchRef.current = null;
  }, [open]);

  useEffect(() => {
    if (
      !open ||
      debouncedQuery.length < 2 ||
      query.trim() !== debouncedQuery.trim() ||
      isLoading ||
      isFetching ||
      isError ||
      !data ||
      data.query.trim().replace(/[\u064B-\u065F\u0670]/g, "").toLowerCase() !== debouncedQuery.trim().replace(/[\u064B-\u065F\u0670]/g, "").toLowerCase() ||
      trackedSearchRef.current === debouncedQuery
    ) {
      return;
    }
    trackSearch(debouncedQuery);
    trackedSearchRef.current = debouncedQuery;
  }, [data, debouncedQuery, isError, isFetching, isLoading, open, query]);

  const handleResultClick = useCallback(() => {
    setOpen(false);
  }, []);

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "";
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    if (isNaN(date.getTime())) return "";
    // نفس صياغة البطاقات («منذ ساعتين» لا «منذ 2 ساعة») خلال الأسبوع الأول.
    if (diffMs < 7 * 24 * 60 * 60 * 1000) return formatArticleTimestamp(date, { format: "relative", locale: "ar" });
    return date.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { month: "short", day: "numeric" });
  };

  return (
    <>
      <Button
        ref={triggerRef}
        variant={buttonVariant}
        size="icon"
        onClick={() => setOpen(true)}
        className={buttonClassName || "shrink-0"}
        data-testid="button-search"
        aria-label="بحث"
      >
        <Search className={iconClassName || "h-5 w-5"} aria-hidden="true" />
      </Button>
      
      <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-2xl p-0 gap-0 overflow-hidden top-[20%] translate-y-0" dir="rtl" closeLabel="إغلاق البحث">
        <VisuallyHidden>
          <DialogTitle>البحث في الأخبار</DialogTitle>
        </VisuallyHidden>
        
        {/* pe-12 يترك مكان زر الإغلاق المثبت في الزاوية حتى لا يغطي حقل البحث */}
        <div className="flex items-center gap-3 p-4 pe-12 border-b">
          <Search className="h-5 w-5 text-muted-foreground shrink-0" />
          <Input
            ref={inputRef}
            type="text"
            placeholder="ابحث في الأخبار..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="border-0 focus-visible:ring-0 text-base px-0"
            data-testid="input-search"
          />
          {query && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setQuery("")}
              className="shrink-0"
              data-testid="button-clear-search"
              aria-label="مسح نص البحث"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          )}
          {(isLoading || isFetching) && (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground shrink-0" />
          )}
        </div>

        <ScrollArea className="max-h-[60vh]">
          <div className="p-2">
            {!debouncedQuery && (
              <div className="p-6 text-center text-muted-foreground">
                <Search className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p className="text-sm">اكتب كلمة للبحث في العناوين والأخبار</p>
              </div>
            )}

            {debouncedQuery && !isLoading && data?.results.length === 0 && (
              <div className="p-6 text-center text-muted-foreground">
                <Search className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p className="font-medium mb-1">لا توجد نتائج</p>
                <p className="text-sm">جرّب كلمات مختلفة</p>
              </div>
            )}

            {data?.results && data.results.length > 0 && (
              <div className="space-y-1">
                {data.titleMatches > 0 && data.contentMatches > 0 && (
                  <p className="text-xs text-muted-foreground px-3 py-1">
                    {data.titleMatches} نتيجة في العناوين • {data.contentMatches} نتيجة في المحتوى
                  </p>
                )}
                
                {data?.results?.map((result) => (
                  <Link
                    key={result.id}
                    href={`/article/${result.englishSlug || result.slug}`}
                    onClick={handleResultClick}
                  >
                    <div
                      className="flex flex-row-reverse gap-3 p-3 rounded-lg hover-elevate cursor-pointer"
                      dir="rtl"
                      data-testid={`search-result-${result.id}`}
                    >
                      <ArrowLeft className="h-4 w-4 text-muted-foreground shrink-0 self-center" />
                      <div className="flex-1 min-w-0 text-right">
                        <h3 className="font-medium text-sm line-clamp-2 mb-1">
                          {result.title}
                        </h3>
                        <div className="flex flex-row-reverse items-center gap-2 text-xs text-muted-foreground">
                          {result.categoryName && (
                            <Badge variant="secondary" className="text-xs px-1.5 py-0">
                              {result.categoryName}
                            </Badge>
                          )}
                          <span className="flex flex-row-reverse items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDate(result.publishedAt)}
                          </span>
                          {result.views && result.views >= 10000 && (
                            <span className="flex flex-row-reverse items-center gap-1 text-orange-500">
                              <TrendingUp className="h-3 w-3" />
                              {(result.views / 1000).toFixed(1)}k
                            </span>
                          )}
                          {result.matchType === "content" && (
                            <span className="text-primary/60">في المحتوى</span>
                          )}
                        </div>
                      </div>
                      {result.imageUrl && (
                        <div className="shrink-0 w-16 h-16 rounded-md overflow-hidden bg-muted">
                          <img
                            src={result.imageUrl}
                            alt=""
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        </div>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </ScrollArea>

        <div className="p-3 border-t bg-muted/30">
          <p className="text-xs text-muted-foreground text-center">
            اضغط Enter للبحث • ESC للإغلاق
          </p>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
