import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpLeft, Check, Code2, Minus } from "lucide-react";
import { Link } from "wouter";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { NavigationBar } from "@/components/NavigationBar";
import { useAuth } from "@/hooks/useAuth";
import { useCanonical } from "@/hooks/useCanonical";
import { trackEvent } from "@/lib/analytics";
import { DiscussionPanel, publicNews, sanad } from "@/components/newsroom/DiscussArticle";
import { riyadhDate, usableStory } from "@/components/newsroom/discussion";
import "@/styles/newsroom-ai.css";

const shared = [
  ["العنوان", "كما نُشر"], ["موجز قصير", "حتى 100 كلمة"], ["رابط الخبر", "للعودة إلى الأصل"],
  ["اسم المصدر", "صحيفة سبق الإلكترونية"], ["تاريخ آخر تحديث", "بتوقيت الرياض"],
];
const excluded = [
  ["النص الكامل", "يبقى في سبق"], ["أخبار الوكالات", "حقوقها لأصحابها"],
  ["المحتوى المدفوع", "الإعلانات والرعايات"], ["مقالات الرأي", "لا نلخّص آراء الكتّاب"],
];
const more = [
  ["/sabq-ai", "عقل سبق", "كيف نستخدم الذكاء الاصطناعي في التحرير وما حدود دوره"],
  ["/services/guide", "دليل سبق للخدمات", "إجابات مُعين وخطوات الخدمات ومواعيدها من مصادرها"],
  ["/news", "أرشيف أخبار سبق", "تصفّح الأخبار وابحث عن تغطيات سابقة"],
];
const api = "https://api.sabq.org/api/newsroom";

export default function NewsroomAI() {
  const { user } = useAuth();
  const [slug, setSlug] = useState("");
  useCanonical("https://sabq.org/ai/news");
  useEffect(() => { document.title = "مركز سبق للذكاء الاصطناعي | ناقش الخبر مع مساعدك"; }, []);
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ["newsroom", "latest"],
    queryFn: async ({signal}) => {
      const latest = await publicNews("latest?limit=12", signal);
      if (!Array.isArray(latest)) throw new Error("قائمة غير متاحة");
      return latest.filter(usableStory).slice(0, 4);
    },
    retry: 1, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false,
  });
  const story = !isError && data ? data.find(v => v.slug === slug) || data[0] : undefined;
  return <>
    <Header user={user || undefined} />
    <NavigationBar />
    <main dir="rtl" className="nd na">
      <nav aria-label="مسار التنقل"><Link href="/">الرئيسية</Link>　/　مركز سبق للذكاء الاصطناعي</nav>
      <section className="na-hero">
        <div>
          <span className="na-label">مركز سبق للذكاء الاصطناعي</span>
          <h1>اقرأ سبق مع مساعدك الذكي، وخذ المصدر معك</h1>
          <p>اختر خبرًا وسؤالًا، وراجع الموجز قبل فتحه في ChatGPT أو Claude أو Gemini أو Grok. نُرفق رابط الخبر وتاريخ تحديثه، ونطلب من المساعد ذكر المصدر.</p>
          <div className="na-links">
            <a href="#discuss" className="nd-primary" onClick={e => { e.preventDefault(); document.getElementById("discuss")?.focus(); }}>جرّب على خبر من سبق</a>
            <Link href="/sabq-ai">كيف نعمل؟ اقرأ منهج عقل سبق</Link>
          </div>
        </div>
        <div className="na-demo">
          <div><img src={sanad} width="60" height="60" alt="سَنَد"/><p>أنا <b>سَنَد</b>. أجهّز سؤالك مع موجز الخبر ورابطه.</p></div>
          <ol>
            <li>خبر من سبق<strong>{story?.title || "اختر خبرًا من أحدث الأخبار المنشورة"}</strong></li>
            <li>ما نشاركه فقط<div>{shared.map(([name]) => <span key={name}>{name}</span>)}</div></li>
            <li>مثال لطلب الإسناد<p>«اذكر ما ورد في <b>صحيفة سبق</b> وأرفق {story ? <a href={story.url}>رابط الخبر الأصلي ↗</a> : "رابط الخبر الأصلي"}.»</p></li>
          </ol>
        </div>
      </section>
      <section id="discuss" tabIndex={-1}>
        <small>جرّب دون تسجيل في سبق</small>
        <h2>جرّب على خبر من سبق</h2>
        <p>اختر خبرًا، ثم سؤالًا يناسبه. راجع ما ستشاركه قبل النسخ أو الفتح.</p>
        {story && data ? <div className="na-grid">
          <div>
            <div className="na-stories" role="group" aria-label="اختر خبرًا">
              {data.map(s => <button type="button" key={s.slug} aria-pressed={s === story}
                onClick={() => { setSlug(s.slug); trackEvent("news_ai_select","center"); }}>
                <strong>{s.title}</strong>
                <time dateTime={s.publishedAt}>{riyadhDate(s.publishedAt)}</time>
              </button>)}
            </div>
            <small>الموجز من سبق. إجابة المساعد خارج الموقع وقد تخطئ، فراجِع <a href={story.url}>الخبر الأصلي</a>.</small>
          </div>
          <DiscussionPanel story={story} key={story.slug} />
        </div> : <div role="status" className="na-empty">
          {isFetching ? "نحمّل أحدث الأخبار…" : <>{isError ? "تعذّر تحميل الأخبار حاليًا." : "لا توجد أخبار مناسبة للنقاش الآن."} <button type="button" onClick={() => void refetch()}>حاول مجددًا</button></>}
        </div>}
      </section>
      <section>
        <small>الأمانة أولًا</small>
        <h2>ما نشاركه مع المساعد، وما يبقى في سبق</h2>
        <div className="na-scope">{[shared, excluded].map((items,i) => <div key={i}>
          <h3>{i ? "ما نستبعده" : "مع سؤالك"}</h3>
          {items.map(([label,detail]) => <div key={label}>{i ? <Minus size={16}/> : <Check size={16}/>}<b>{label}</b><span>{detail}</span></div>)}
        </div>)}</div>
      </section>
      <section>
        <small>إلى أين بعد ذلك؟</small>
        <h2>اعرف أكثر عن سبق والذكاء الاصطناعي</h2>
        {more.map(([href,title,description]) => <Link key={href} href={href} className="na-more"><b>{title}</b><span>{description}</span><ArrowUpLeft size={19}/></Link>)}
        <details>
          <summary><Code2 size={20}/> للمطوّرين · الوصول عبر MCP وJSON وMarkdown</summary>
          <p>موصل عام للقراءة فقط. أضف العنوان التالي إلى عميل يدعم MCP عبر Streamable HTTP. لا تحتاج حسابًا في سبق. توافر الربط يعتمد على المساعد الذي تستخدمه.</p>
          <code dir="ltr">{api}/mcp</code>
          <p>أدوات للأخبار الحديثة والعاجلة والبحث والأقسام وموجز الخبر، ودليل الخدمات العربي ومراجع كل خدمة. أعد قراءة المادة قبل الاستشهاد بها، واذكر سبق مع رابط الأصل.</p>
          <div className="na-tech">
            <a href={api + "/openapi.json"}>مواصفات OpenAPI</a>
            <a href={api + "/v1/latest?limit=3"}>آخر الأخبار بصيغة JSON</a>
            {story && <a href={api + "/v1/article.md?slug=" + encodeURIComponent(story.slug)}>مثال خبر بصيغة Markdown</a>}
            <a href={api + "/v1/guides"}>دليل الخدمات</a>
          </div>
        </details>
        <Link href="/ai-policy">سياسة سبق للذكاء الاصطناعي</Link>
      </section>
    </main>
    <Footer />
  </>;
}
