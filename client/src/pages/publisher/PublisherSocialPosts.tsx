import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";
import { ExternalLink, Share2 } from "lucide-react";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { formatNumber } from "@/lib/format";
import type { VsUsual } from "@/components/publisher/ArticleInsights";
import { Num, PageTop, PortalHero, PortalPage, Sec } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { Thumb, ratioText, shortDateTime } from "@/components/publishers-portal/agencyUi";

interface AgencySocialPost {
  id: string;
  articleId: string | null;
  articleTitle: string | null;
  articleImageUrl?: string | null;
  status: string;
  text: string;
  includeLink: boolean;
  imageSource: string;
  mediaKind: string;
  mediaUrls: string[];
  requestedAt: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  externalPostUrl: string | null;
  createdAt: string;
  createdByName: string | null;
  withdrawn: boolean;
  note: string | null;
}

interface PublishedArticle {
  id: string;
  title: string;
  imageUrl?: string | null;
  views: number | null;
  publishedAt: string | null;
  vsUsual?: VsUsual | null;
  socialPostLive?: boolean;
}

const STATUS: Record<string, [string, string]> = {
  draft: ["بانتظار الموافقة", "t-a"],
  scheduled: ["مجدولة", "t-b"],
  processing: ["قيد النشر", "t-b"],
  published: ["نُشرت", "t-g"],
  failed: ["تعذر النشر", "t-r"],
  canceled: ["مرفوضة", "t-r"],
};

function mediaLabel(p: AgencySocialPost) {
  const media =
    p.mediaKind === "video"
      ? "فيديو"
      : p.mediaKind === "image"
        ? p.mediaUrls.length > 1
          ? `${p.mediaUrls.length} صور`
          : "صورة"
        : p.imageSource === "article"
          ? "صورة الخبر"
          : "بلا وسائط";
  return `${media} · ${p.includeLink ? "برابط" : "بدون رابط"}`;
}

const hoursLeft = (publishedAt: string | null) => {
  if (!publishedAt) return null;
  const left = 72 * 3600_000 - (Date.now() - new Date(publishedAt).getTime());
  return left > 0 ? Math.max(1, Math.ceil(left / 3600_000)) : null;
};

/** تغريدات الوكالة على حساب سبق، والأخبار التي ما زال يمكن طلب تغريدة لها. */
export default function PublisherSocialPosts() {
  usePublisherAccess();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const { data, isLoading } = useQuery<{ posts: AgencySocialPost[] }>({ queryKey: ["/api/publisher/portal/social/posts"] });
  const posts = Array.isArray(data?.posts) ? data!.posts : [];
  const { data: published } = useQuery<{ articles: PublishedArticle[] }>({
    queryKey: ["/api/publisher/portal/articles", { status: "published", page: 1, limit: 30 }],
  });
  const eligible = (Array.isArray(published?.articles) ? published!.articles : [])
    .map((a) => ({ a, left: hoursLeft(a.publishedAt) }))
    .filter((x) => x.left !== null && !x.a.socialPostLive)
    .sort((x, y) => (y.a.vsUsual?.ratio ?? 0) - (x.a.vsUsual?.ratio ?? 0));

  const withdraw = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/publisher/portal/social/posts/${id}/withdraw`, { method: "POST" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/publisher/portal/social/posts"] });
      toast({ title: "سُحبت التغريدة" });
    },
    onError: (err: Error) => toast({ variant: "destructive", title: "تعذر السحب", description: err.message }),
  });

  const monthKey = new Date().toISOString().slice(0, 7);
  const thisMonth = posts.filter((p) => (p.requestedAt || p.createdAt || "").slice(0, 7) === monthKey && !p.withdrawn);
  const waiting = posts.filter((p) => p.status === "draft" && !p.withdrawn).length;

  const tips: PortalTip[] = [];
  if (eligible[0]) {
    tips.push({
      say: <>أبدأ بهذا الخبر؟ أجهّز التغريدة من عنوانه وصورته، وتعدّلونها قبل الإرسال. باقٍ {formatNumber(eligible[0].left ?? 0)} ساعة.</>,
      target: `tw-${eligible[0].a.id}`,
      action: { label: "جهّز التغريدة", run: () => navigate(`/dashboard/publisher/articles/${eligible[0].a.id}/social`) },
    });
  }
  const rejected = posts.find((p) => p.status === "canceled" && !p.withdrawn && p.articleId);
  if (rejected) {
    tips.push({
      say: <>رُفضت هذه التغريدة{rejected.note ? " وتحتها ملاحظة سبق" : ""}. عدّلوها وأعيدوا الإرسال.</>,
      target: `post-${rejected.id}`,
      action: { label: "أعد الإرسال", run: () => navigate(`/dashboard/publisher/articles/${rejected.articleId}/social`) },
    });
  }
  if (!tips.length) {
    tips.push({ say: <>يمكن طلب تغريدة لأي خبر منشور خلال 72 ساعة من نشره، من هنا أو من «أخباري».</>, home: true });
  }

  return (
    <PublisherLayout>
      <PortalPage bot="atlas" tips={tips} pageKey="agency-social">
        <PageTop crumb="النشر الاجتماعي" title="النشر الاجتماعي" sub="تغريدات أخباركم على حساب سبق في إكس." />

        <PortalHero
          compact
          eyebrow="حساب سبق على إكس"
          big={
            <>
              <Num>{formatNumber(thisMonth.length)}</Num> {thisMonth.length >= 3 && thisMonth.length <= 10 ? "تغريدات" : "تغريدة"}
            </>
          }
          unit={
            <>
              هذا الشهر · <Num>{formatNumber(waiting)}</Num> بانتظار الموافقة
            </>
          }
          say={
            eligible.length ? (
              <>
                {eligible.length === 1 ? "خبر واحد" : `${formatNumber(eligible.length)} أخبار`} ما زال يمكن طلب تغريدة له.
                {eligible[0].a.vsUsual && eligible[0].a.vsUsual.ratio >= 1.5 ? <> الأقوى قُرئ {ratioText(eligible[0].a.vsUsual.ratio)} المعتاد، أقترح البدء به.</> : null}
              </>
            ) : (
              <>لا أخبار داخل مهلة الـ72 ساعة الآن. انشروا خبرًا ثم اطلبوا له تغريدة.</>
            )
          }
        />

        <Sec title="أخبار يمكن طلب تغريدة لها" aside="خلال 72 ساعة من النشر" />
        <div className="pp-cards" style={{ marginBottom: 18 }}>
          {eligible.length === 0 ? (
            <div className="pp-grp" style={{ margin: 0 }}>
              <div className="pp-empty">لا أخبار داخل المهلة الآن.</div>
            </div>
          ) : (
            eligible.slice(0, 6).map(({ a, left }) => (
              <div key={a.id} className="pp-card" data-pp-target={`tw-${a.id}`}>
                <Thumb src={a.imageUrl} />
                <div className="pp-tx">
                  <b>{a.title}</b>
                  <div className="pp-meta">
                    <span className="pp-num">{formatNumber(a.views ?? 0)} قراءة</span>
                    {a.vsUsual ? <span className="pp-num">{ratioText(a.vsUsual.ratio)} المعتاد</span> : null}
                  </div>
                </div>
                <span className="pp-cnt">باقٍ {formatNumber(left ?? 0)} س</span>
                <Link href={`/dashboard/publisher/articles/${a.id}/social`} className="pp-btn sm p" data-testid={`button-request-tweet-${a.id}`}>
                  <Share2 size={16} />
                  اطلب تغريدة
                </Link>
              </div>
            ))
          )}
        </div>

        <Sec title="تغريداتكم" />
        <div className="pp-grp">
          {isLoading ? (
            <div className="pp-empty">جارٍ التحميل…</div>
          ) : posts.length === 0 ? (
            <div className="pp-empty">لا توجد تغريدات بعد.</div>
          ) : (
            posts.map((p) => {
              const [label, tone] = p.withdrawn ? ["سحبتموها", "t-n"] : STATUS[p.status] ?? STATUS.draft;
              const when =
                p.status === "published" && p.publishedAt
                  ? `نُشرت ${shortDateTime(p.publishedAt)}`
                  : p.status === "scheduled" && p.scheduledAt
                    ? `مجدولة ${shortDateTime(p.scheduledAt)}`
                    : p.status === "draft" && p.requestedAt
                      ? `طُلبت ${shortDateTime(p.requestedAt)}`
                      : null;
              const img = p.mediaKind === "image" ? p.mediaUrls[0] : p.articleImageUrl ?? null;
              return (
                <div key={p.id} className="pp-row" style={{ alignItems: "flex-start" }} data-pp-target={`post-${p.id}`} data-testid={`row-social-${p.id}`}>
                  <Thumb src={img} size={{ w: 64, h: 64 }} />
                  <div className="pp-tw">
                    <div className="x">
                      <b style={{ color: "var(--pp-ink)" }}>صحيفة سبق</b>
                      <span dir="ltr">@sabqorg</span>
                    </div>
                    {p.text}
                    <div className="pp-meta">
                      {p.articleTitle ? <span>{p.articleTitle}</span> : null}
                      <span>{mediaLabel(p)}</span>
                      {when ? <span className="pp-num">{when}</span> : null}
                      {p.createdByName ? <span>{p.createdByName}</span> : null}
                    </div>
                    {p.note ? <div className="pp-meta" style={{ color: "var(--pp-r)" }}>ملاحظة سبق: {p.note}</div> : null}
                  </div>
                  <div className="pp-end" style={{ flexDirection: "column", alignItems: "flex-end" }}>
                    <span className={`pp-tag ${tone}`}>{label}</span>
                    {p.status === "published" && p.externalPostUrl ? (
                      <a className="pp-btn sm s" href={p.externalPostUrl} target="_blank" rel="noreferrer">
                        <ExternalLink size={15} />
                        عرض على إكس
                      </a>
                    ) : null}
                    {p.status === "draft" && p.articleId && !p.withdrawn ? (
                      <Link href={`/dashboard/publisher/articles/${p.articleId}/social`} className="pp-btn sm s">
                        تعديل
                      </Link>
                    ) : null}
                    {p.status === "scheduled" ? (
                      <button
                        type="button"
                        className="pp-btn sm s"
                        disabled={withdraw.isPending}
                        onClick={() => withdraw.mutate(p.id)}
                        data-testid={`button-withdraw-${p.id}`}
                      >
                        إلغاء
                      </button>
                    ) : null}
                    {p.status === "canceled" && !p.withdrawn && p.articleId ? (
                      <Link href={`/dashboard/publisher/articles/${p.articleId}/social`} className="pp-btn sm sb">
                        أعد الإرسال
                      </Link>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </PortalPage>
    </PublisherLayout>
  );
}
