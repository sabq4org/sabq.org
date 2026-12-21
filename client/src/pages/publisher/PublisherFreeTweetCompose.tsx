import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLocation, useSearch } from "wouter";
import { CalendarDays, Check, Clock, Eye, Film, ImagePlus, Link2, Loader2, PenLine, Plus, Send, X as XIcon } from "lucide-react";
import { usePublisherAccess } from "@/hooks/usePublisherAccess";
import { PublisherLayout } from "@/components/publisher/PublisherLayout";
import { ObjectUploader } from "@/components/ObjectUploader";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { PageTop, PortalHero, PortalPage, Sec } from "@/components/publishers-portal/PortalUi";
import type { PortalTip } from "@/components/publishers-portal/GuideBot";
import { shortDateTime } from "@/components/publishers-portal/agencyUi";
import { validateXPostText, X_MAX_WEIGHTED_LENGTH } from "@shared/socialPostText";

type Mode = "off" | "approval" | "direct";
type Media = "none" | "images" | "video";
type When = "now" | "time";

interface FreeTweetStatus {
  mode: Mode;
  allowedActions: Array<"submit" | "publish_now" | "schedule">;
  accountConnected: boolean;
  accountHandle: string;
  agencyName: string;
  videoSupported: boolean;
  /** رصيد متجر الناشرين: metered = تُخصم كل تغريدة جديدة من remaining. */
  store?: { source: "manual" | "store" | "none"; metered: boolean; remaining: number | null };
  post: {
    id: string;
    status: string;
    text: string;
    linkUrl: string | null;
    mediaKind: string;
    mediaUrls: string[];
    requestedAt: string | null;
  } | null;
}

interface SaveResult {
  outcome: "submitted" | "updated" | "published" | "scheduled";
  post: { id: string; externalPostUrl?: string | null; scheduledAt?: string | null };
}

const MAX_IMAGES = 4;
const MAX_VIDEO_BYTES = 512 * 1024 * 1024;

function toLocalInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const DAY_NAMES = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** مواعيد مقترحة سريعة: الليلة 9 م، غدًا 10 ص، بعد غد 8 م (ما لم تكن قريبة جدًا). */
function suggestedSlots(now = new Date()): Array<{ label: string; at: Date }> {
  const at = (dayOffset: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  const hourText = (h: number) => `${h > 12 ? h - 12 : h}:00 ${h >= 12 ? "م" : "ص"}`;
  const list = [
    { day: 0, hour: 21, name: "اليوم" },
    { day: 1, hour: 10, name: "غدًا" },
    { day: 2, hour: 20, name: "" },
  ];
  return list
    .map(({ day, hour, name }) => {
      const d = at(day, hour);
      return { label: `${name || DAY_NAMES[d.getDay()]} ${hourText(hour)}`, at: d };
    })
    .filter((s) => s.at.getTime() > now.getTime() + 30 * 60_000);
}

function renderTweetText(text: string) {
  return text.split(/(#[^\s#]+)/g).map((part, i) =>
    part.startsWith("#") ? (
      <span key={i} className="lk">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** تغريدة مفردة: الوكالة تكتب تغريدة لا ترتبط بخبر، على حساب سبق في إكس. */
export default function PublisherFreeTweetCompose() {
  usePublisherAccess();
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const search = useSearch();
  const postId = new URLSearchParams(search).get("post");
  const statusKey = postId ? `/api/publisher/portal/social/free?post=${encodeURIComponent(postId)}` : "/api/publisher/portal/social/free";
  const { data, isLoading, error } = useQuery<FreeTweetStatus>({ queryKey: [statusKey] });

  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [media, setMedia] = useState<Media>("none");
  const [images, setImages] = useState<string[]>([]);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [when, setWhen] = useState<When>("now");
  const [slot, setSlot] = useState<string | null>(null);
  const [whenLocal, setWhenLocal] = useState("");
  const [uploading, setUploading] = useState(false);
  const [done, setDone] = useState<SaveResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const loadedFor = useRef<string | null>(null);

  const mode: Mode = data?.mode ?? "off";
  const approval = mode === "approval";
  const direct = mode === "direct";

  // الخاصية مغلقة: الصفحة لا تخص الوكالة، تعود إلى «النشر الاجتماعي»
  useEffect(() => {
    if (data && data.mode === "off") navigate("/dashboard/publisher/social", { replace: true });
  }, [data, navigate]);

  // تعديل تغريدة بانتظار الموافقة: تعبئة الحقول مرة واحدة
  useEffect(() => {
    const p = data?.post;
    if (!p || loadedFor.current === p.id) return;
    loadedFor.current = p.id;
    setText(p.text);
    setLink(p.linkUrl ?? "");
    if (p.mediaKind === "image") {
      setMedia("images");
      setImages(p.mediaUrls.slice(0, MAX_IMAGES));
    } else if (p.mediaKind === "video") {
      setMedia("video");
      setVideoUrl(p.mediaUrls[0] ?? null);
    }
    if (p.requestedAt) {
      setWhen("time");
      setWhenLocal(toLocalInput(new Date(p.requestedAt)));
    }
  }, [data?.post]);

  const slots = useMemo(() => suggestedSlots(), []);
  const scheduledAt = useMemo(() => {
    if (when !== "time") return null;
    if (slot) return slots.find((s) => s.label === slot)?.at ?? null;
    if (!whenLocal) return null;
    const d = new Date(whenLocal);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [when, slot, slots, whenLocal]);
  const timeValid = !scheduledAt || scheduledAt.getTime() > Date.now() + 2 * 60_000;

  const linkTrim = link.trim();
  const linkOk = !linkTrim || /^https?:\/\/\S+\.\S+/i.test(linkTrim);
  const validation = validateXPostText(text, linkOk && linkTrim ? linkTrim : null);
  const left = X_MAX_WEIGHTED_LENGTH - validation.weightedLength;
  const pct = Math.min(100, (validation.weightedLength / X_MAX_WEIGHTED_LENGTH) * 100);
  const ringColor = left < 0 ? "#BF3038" : left < 20 ? "#F0A92E" : "#1E9BE6";
  const mediaUrls = media === "images" ? images : media === "video" && videoUrl ? [videoUrl] : [];
  const mediaMissing = media !== "none" && mediaUrls.length === 0;
  const blocked =
    !text.trim() || left < 0 || !linkOk || mediaMissing || uploading || (when === "time" && (!scheduledAt || !timeValid));

  const save = useMutation({
    mutationFn: () => {
      const action = approval ? "submit" : when === "time" ? "schedule" : "publish_now";
      return apiRequest<SaveResult>("/api/publisher/portal/social/free", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postId: data?.post?.id ?? null,
          text: text.trim(),
          linkUrl: linkTrim || null,
          media,
          mediaUrls,
          requestedAt: scheduledAt ? scheduledAt.toISOString() : null,
          action,
        }),
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["/api/publisher/portal/social/posts"] });
      queryClient.invalidateQueries({ queryKey: [statusKey] });
      setDone(res);
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    onError: (err: Error) => toast({ variant: "destructive", title: "تعذر الحفظ", description: err.message }),
  });

  const uploadImages = async (files: FileList | null) => {
    if (!files?.length) return;
    const picked = Array.from(files).slice(0, MAX_IMAGES - images.length);
    setUploading(true);
    try {
      for (const file of picked) {
        if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) {
          toast({ variant: "destructive", title: "صورة غير مقبولة", description: `${file.name}: صورة حتى 10 ميجابايت` });
          continue;
        }
        const form = new FormData();
        form.append("file", file);
        const uploaded = await apiRequest<{ url: string }>("/api/media/upload", { method: "POST", body: form, isFormData: true });
        setImages((prev) => [...prev, uploaded.url].slice(0, MAX_IMAGES));
      }
    } catch (err) {
      toast({ variant: "destructive", title: "تعذر رفع الصورة", description: err instanceof Error ? err.message : "" });
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const restart = () => {
    setDone(null);
    setText("");
    setLink("");
    setMedia("none");
    setImages([]);
    setVideoUrl(null);
    setWhen("now");
    setSlot(null);
    setWhenLocal("");
    loadedFor.current = null;
    if (postId) navigate("/dashboard/publisher/social/new", { replace: true });
  };

  const crumb = (
    <>
      <Link href="/dashboard/publisher/social">النشر الاجتماعي</Link> › تغريدة جديدة
    </>
  );

  if (isLoading || !data || mode === "off") {
    return (
      <PublisherLayout>
        <PortalPage bot="atlas" pageKey="agency-free-tweet">
          <PageTop crumb={crumb} title="تغريدة جديدة" />
          <div className="pp-grp">
            <div className="pp-empty">{error ? (error as Error).message : "جارٍ التحميل…"}</div>
          </div>
        </PortalPage>
      </PublisherLayout>
    );
  }

  if (done) {
    const scheduled = done.outcome === "scheduled";
    const published = done.outcome === "published";
    const sentForApproval = done.outcome === "submitted" || done.outcome === "updated";
    const headline = published
      ? "نُشرت التغريدة على حساب سبق"
      : scheduled
        ? `جُدولت التغريدة ${shortDateTime(done.post.scheduledAt ?? null)}`
        : done.outcome === "updated"
          ? "عُدّلت التغريدة وما زالت بانتظار موافقة سبق"
          : "أُرسلت التغريدة لموافقة سبق";
    return (
      <PublisherLayout>
        <PortalPage
          bot="atlas"
          pageKey="agency-free-tweet-done"
          tips={[{ say: sentForApproval ? <>وصلت لفريق سبق. أخبركم حين يقررون.</> : <>تمت. ستجدونها أعلى «تغريداتكم».</>, home: true }]}
        >
          <PageTop crumb={crumb} title="تغريدة جديدة" />
          <PortalHero
            compact
            eyebrow="حساب سبق على إكس"
            big={published ? "نُشرت" : scheduled ? "جُدولت" : "أُرسلت"}
            unit={sentForApproval ? "لفريق سبق" : undefined}
            say={
              sentForApproval
                ? "يصلكم إشعار وبريد عند نشرها أو الاعتذار عنها، مع ملاحظة الفريق إن وُجدت."
                : "التغريدة في سجل النشر الاجتماعي باسم وكالتكم واسمكم."
            }
          />
          <div className="pp-grp">
            <div className="pp-okbox" data-testid="free-tweet-done">
              <div className="ic">
                <Check size={30} />
              </div>
              <b style={{ fontSize: 18, display: "block" }}>{headline}</b>
              <p className="pp-sub" style={{ margin: "6px 0 16px" }}>
                {sentForApproval
                  ? "يمكنكم تعديلها أو سحبها ما دامت بانتظار الموافقة."
                  : "يمكنكم إلغاء المجدولة قبل موعدها من «تغريداتكم»."}
              </p>
              <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                <Link href="/dashboard/publisher/social" className="pp-btn s">
                  تغريداتكم
                </Link>
                {published && done.post.externalPostUrl ? (
                  <a className="pp-btn sb" href={done.post.externalPostUrl} target="_blank" rel="noreferrer">
                    <Eye size={18} />
                    عرض على إكس
                  </a>
                ) : null}
                <button type="button" className="pp-btn p" onClick={restart} data-testid="button-free-tweet-again">
                  <PenLine size={18} />
                  تغريدة أخرى
                </button>
              </div>
            </div>
          </div>
        </PortalPage>
      </PublisherLayout>
    );
  }

  const tips: PortalTip[] = [];
  if (!data.accountConnected) {
    tips.push({ say: <>حساب سبق في إكس غير متصل الآن. يمكنكم الكتابة، والإرسال يتعذر حتى يعيده فريق سبق.</>, home: true });
  }
  tips.push({ say: <>أراقب الطول وأنتم تكتبون: الدائرة تمتلئ حتى 280، وتصفرّ قبل الحد.</>, target: "counter" });
  tips.push({ say: approval ? <>تقترحون موعدًا، ويقرر فريق سبق.</> : <>تنشرونها الآن أو تجدولونها.</>, target: "when" });

  const editing = Boolean(data.post);
  const actionLabel = approval ? (editing ? "احفظ التعديل" : "أرسل لموافقة سبق") : when === "time" ? "جدولها" : "انشرها الآن";
  const previewWhen = approval
    ? "بعد موافقة سبق"
    : when === "time"
      ? scheduledAt
        ? `تُنشر ${shortDateTime(scheduledAt.toISOString())}`
        : "اختاروا الموعد"
      : "تُنشر الآن";
  const shownLink = linkOk && linkTrim ? linkTrim.replace(/^https?:\/\//, "") : "";

  return (
    <PublisherLayout>
      <PortalPage bot="atlas" tips={tips} pageKey="agency-free-tweet">
        <PageTop
          crumb={crumb}
          title={editing ? "تعديل التغريدة" : "تغريدة جديدة"}
          sub="تغريدة على حساب سبق في إكس، لا ترتبط بخبر."
          actions={
            <>
              {data.store?.source === "store" ? (
                <span className="pp-tag t-v" style={{ fontSize: 13, padding: "4px 12px" }} data-testid="free-tweet-store-balance">
                  {data.store.metered ? `رصيدكم: ${data.store.remaining ?? 0} تغريدة مفردة` : "مع باقتكم المفتوحة: لا تُخصم"}
                </span>
              ) : null}
              <span className={`pp-tag ${approval ? "t-a" : "t-g"}`} style={{ fontSize: 13, padding: "4px 12px" }}>
                {approval ? "تمر على فريق سبق قبل النشر" : "تُنشر دون مراجعة"}
              </span>
            </>
          }
        />
        <PortalHero
          compact
          eyebrow={
            <>
              حساب سبق على إكس · <bdi dir="ltr">@{data.accountHandle}</bdi>
            </>
          }
          big={approval ? "بموافقة سبق" : "فورية"}
          unit={approval ? "قبل النشر" : "باسم وكالتكم"}
          say={
            approval
              ? "اكتبوا الإعلان أو التهنئة كما تريدون ظهورها. أراجع الطول وأعرضها لكم كما ستظهر، ثم تصل لفريق سبق."
              : "ما تكتبونه هنا يظهر على حساب سبق مباشرة. اقرؤوا المعاينة جيدًا قبل النشر."
          }
        />

        <div className="pp-comp">
          <div>
            <div className="pp-grp" style={{ marginBottom: 12 }}>
              <div className="pp-ta">
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="اكتبوا التغريدة…"
                  aria-label="نص التغريدة"
                  maxLength={2000}
                  data-testid="input-free-tweet-text"
                />
                <div className="ft">
                  <span className="pp-left">نص التغريدة كما يظهر على حساب سبق</span>
                  <span style={{ display: "flex", gap: 8, alignItems: "center" }} data-pp-target="counter">
                    <div className="pp-cring" style={{ ["--p" as string]: pct, ["--c" as string]: ringColor }}>
                      <span />
                    </div>
                    <span className="pp-left pp-num" style={{ color: left < 0 ? "var(--pp-r)" : undefined }} data-testid="text-free-tweet-left">
                      {left}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="pp-grp">
              <div className="pp-row pp-col">
                <p className="pp-lbl">رابط (اختياري)</p>
                <div className="pp-fld">
                  <Link2 size={18} />
                  <input
                    value={link}
                    onChange={(e) => setLink(e.target.value)}
                    placeholder="https://"
                    aria-label="رابط"
                    inputMode="url"
                    data-testid="input-free-tweet-link"
                  />
                </div>
                {!linkOk ? <small style={{ color: "var(--pp-r)", marginTop: 6 }}>اكتبوا الرابط كاملًا يبدأ بـ https://</small> : null}
              </div>

              <div className="pp-row pp-col">
                <p className="pp-lbl">الصورة أو الفيديو</p>
                <div>
                  <div className="pp-pseg" role="radiogroup" aria-label="الوسائط">
                    <button type="button" className={media === "none" ? "on" : ""} onClick={() => setMedia("none")} data-testid="button-media-none">
                      بلا وسائط
                    </button>
                    <button type="button" className={media === "images" ? "on" : ""} onClick={() => setMedia("images")} data-testid="button-media-images">
                      <ImagePlus size={16} />
                      صور
                    </button>
                    <button
                      type="button"
                      className={media === "video" ? "on" : ""}
                      onClick={() => setMedia("video")}
                      disabled={!data.videoSupported}
                      title={data.videoSupported ? undefined : "نشر الفيديو غير متاح حاليًا"}
                      data-testid="button-media-video"
                    >
                      <Film size={16} />
                      فيديو
                    </button>
                  </div>
                </div>
                {media === "images" ? (
                  <>
                    <div className="pp-pics">
                      {images.map((url, i) => (
                        <div key={url + i} style={{ backgroundImage: `url(${url})` }}>
                          <button type="button" aria-label="إزالة الصورة" onClick={() => setImages((prev) => prev.filter((_, j) => j !== i))}>
                            <XIcon size={13} />
                          </button>
                        </div>
                      ))}
                      {images.length < MAX_IMAGES ? (
                        <button type="button" className="add" onClick={() => fileInput.current?.click()} disabled={uploading} aria-label="أضف صورة" data-testid="button-add-image">
                          {uploading ? <Loader2 size={18} className="animate-spin" /> : <Plus size={18} />}
                        </button>
                      ) : null}
                    </div>
                    <small className="pp-left">حتى 4 صور</small>
                    <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => uploadImages(e.target.files)} />
                  </>
                ) : media === "video" ? (
                  <>
                    <div className="pp-pics">
                      {videoUrl ? (
                        <div className="add vid" style={{ width: "auto", padding: "0 14px", position: "relative" }}>
                          <Film size={16} /> مقطع مرفوع
                          <button type="button" aria-label="إزالة الفيديو" onClick={() => setVideoUrl(null)} style={{ position: "static", marginInlineStart: 6 }}>
                            <XIcon size={13} />
                          </button>
                        </div>
                      ) : (
                        <ObjectUploader
                          maxNumberOfFiles={1}
                          maxFileSize={MAX_VIDEO_BYTES}
                          allowedFileTypes={[".mp4", ".mov", ".m4v"]}
                          onGetUploadParameters={async () => {
                            const res = await apiRequest<{ uploadURL: string }>("/api/publisher/portal/social/media/upload-url", { method: "POST" });
                            return { method: "PUT" as const, url: res.uploadURL };
                          }}
                          onComplete={(result: any) => {
                            const uploaded: string | undefined = result.successful?.[0]?.uploadURL;
                            if (uploaded) setVideoUrl(uploaded.split("?")[0]);
                          }}
                          size="sm"
                        >
                          <Film className="ml-1 h-4 w-4" />
                          رفع فيديو
                        </ObjectUploader>
                      )}
                    </div>
                    <small className="pp-left">فيديو واحد حتى 512 م.ب</small>
                  </>
                ) : null}
              </div>

              <div className="pp-row pp-col" data-pp-target="when">
                <p className="pp-lbl">{approval ? "متى تُنشر؟ (اقتراح لفريق سبق)" : "متى تُنشر؟"}</p>
                <div>
                  <div className="pp-pseg" role="radiogroup" aria-label="متى تُنشر">
                    <button type="button" className={when === "now" ? "on" : ""} onClick={() => setWhen("now")} data-testid="button-when-now">
                      {approval ? "بعد الموافقة مباشرة" : "الآن"}
                    </button>
                    <button
                      type="button"
                      className={when === "time" ? "on" : ""}
                      onClick={() => {
                        setWhen("time");
                        if (!slot && !whenLocal && slots[0]) setSlot(slots[0].label);
                      }}
                      data-testid="button-when-time"
                    >
                      {approval ? <Clock size={16} /> : <CalendarDays size={16} />}
                      {approval ? "أقترح موعدًا" : "جدولها"}
                    </button>
                  </div>
                </div>
                {when === "time" ? (
                  <div className="pp-when">
                    {slots.map((s) => (
                      <button
                        key={s.label}
                        type="button"
                        className={`pp-chip${slot === s.label ? " on" : ""}`}
                        onClick={() => {
                          setSlot(s.label);
                          setWhenLocal("");
                        }}
                      >
                        {s.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`pp-chip${!slot ? " on" : ""}`}
                      onClick={() => {
                        setSlot(null);
                        if (!whenLocal) setWhenLocal(toLocalInput(new Date(Date.now() + 60 * 60_000)));
                      }}
                    >
                      <CalendarDays size={15} />
                      وقت آخر
                    </button>
                    {!slot ? (
                      <input
                        type="datetime-local"
                        value={whenLocal}
                        min={toLocalInput(new Date(Date.now() + 5 * 60_000))}
                        onChange={(e) => setWhenLocal(e.target.value)}
                        aria-label="موعد النشر"
                        data-testid="input-free-tweet-when"
                      />
                    ) : null}
                  </div>
                ) : null}
                {when === "time" && scheduledAt && !timeValid ? (
                  <small style={{ color: "var(--pp-r)", marginTop: 6 }}>اختاروا موعدًا بعد دقائق من الآن على الأقل.</small>
                ) : null}
              </div>

              <div className="pp-actb">
                <span className="hint">
                  {approval ? "تبقى قابلة للتعديل والسحب حتى يقرر فريق سبق." : "تُحفظ في سجل النشر الاجتماعي باسم وكالتكم واسم كاتبها."}
                </span>
                <Link href="/dashboard/publisher/social" className="pp-btn s">
                  إلغاء
                </Link>
                <button
                  type="button"
                  className="pp-btn p"
                  disabled={blocked || save.isPending}
                  onClick={() => save.mutate()}
                  data-testid="button-free-tweet-send"
                >
                  {save.isPending ? <Loader2 size={18} className="animate-spin" /> : when === "time" && !approval ? <CalendarDays size={18} /> : <Send size={18} />}
                  {actionLabel}
                </button>
              </div>
            </div>
          </div>

          <div>
            <Sec
              title={
                <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                  <Eye size={18} />
                  كما ستظهر
                </span>
              }
            />
            <div className="pp-xcard" data-testid="free-tweet-preview">
              <div className="pp-xh">
                <div className="pp-xav">سبق</div>
                <div>
                  <b>صحيفة سبق</b>
                  <small>@{data.accountHandle}</small>
                </div>
              </div>
              <div className="pp-xt">
                {text.trim() ? renderTweetText(text) : <span style={{ color: "var(--pp-ink3)" }}>نص التغريدة يظهر هنا</span>}
                {shownLink ? (
                  <>
                    {"\n"}
                    <span className="lk" dir="ltr">
                      {shownLink.length > 38 ? `${shownLink.slice(0, 30)}…` : shownLink}
                    </span>
                  </>
                ) : null}
              </div>
              {media === "images" && images.length ? (
                <div className={`pp-ximg${images.length > 1 ? " n2" : ""}`}>
                  {images.map((url, i) => (
                    <div key={url + i} style={{ backgroundImage: `url(${url})` }} />
                  ))}
                </div>
              ) : media === "video" && videoUrl ? (
                <div className="pp-ximg vid">
                  <Film size={34} />
                </div>
              ) : null}
              <div className="pp-xm">
                <span>{previewWhen}</span>
                <span>معاينة</span>
              </div>
            </div>
            <p className="pp-note2">التغريدة المفردة لا تُخصم من باقة الأخبار. الوسوم (#) والروابط تُحسب ضمن 280 حرفًا.</p>
          </div>
        </div>
      </PortalPage>
    </PublisherLayout>
  );
}
