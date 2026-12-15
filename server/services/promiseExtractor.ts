/**
 * «وفيّ» يقرأ خبرًا منشورًا: يستخرج الوعود ذات الموعد، ويحدد إن كان الخبر يتابع وعدًا قائمًا
 * (تحقق، تأجل، أُلغي، مرتبط). قراءة واحدة بنموذج صغير لكل خبر عبر بوابة الذكاء الاصطناعي.
 */
import { aiGateway } from "../ai/gateway";
import { stripHtmlToText } from "./proofreadService";
import { formatGregorianAr, riyadhYmd, ymdToIso, type Ymd } from "@shared/occasionDates";
import { parseExtraction, pickCandidates, type ExtractedFollowUp, type ExtractedPromise, type OpenPromiseRef } from "@shared/promiseTracker";

export const PROMISE_EXTRACT_FEATURE = "promise-tracker-extract";
const MAX_BODY_CHARS = 6000;

const SYSTEM_PROMPT = `أنت «وفيّ»، بوت «سجل الوعود» في صحيفة سبق. تقرأ خبرًا منشورًا وتستخرج الوعود فقط.

الوعد: إعلان جهة (حكومية أو خاصة) أن شيئًا محددًا سيحدث مستقبلًا: إطلاق، افتتاح، تشغيل، بدء تسجيل، اكتمال مشروع، صدور قرار أو نتائج.
ليس وعدًا: الأمنيات العامة، والتوقعات الاقتصادية والطقس، والأحداث الرياضية المجدولة، والمواعيد الإجرائية الروتينية (مواعيد دوام، أوقات صلاة)، وما حدث فعلًا.

التاريخ:
- explicit: تاريخ صريح (8 ديسمبر، 1 يناير 2027). احسب السنة من تاريخ نشر الخبر.
- estimated: تقديري (خلال 30 يومًا، بعد شهرين، الربع الأول، نهاية العام، الأسبوع المقبل). حوّله إلى تاريخ واحد: «خلال/بعد N يومًا» = تاريخ النشر + N، والفترة (ربع، شهر، نهاية العام) = آخر يوم فيها. اكتب طريقة الحساب في dateBasis.
- open: بلا تاريخ (قريبًا، مستقبلًا). dueDate = null.

confidence من 0 إلى 100: كم أنت متأكد أنه وعد حقيقي بموعد يستحق المتابعة.
what: جملة قصيرة تبدأ بمصدر (إطلاق، افتتاح، تشغيل...) دون اسم الجهة.
quote: الجملة الأصلية من الخبر حرفيًا.
entityKind: gov للجهات الحكومية وشبه الحكومية، private للشركات.

متابعة الوعود القائمة: إن كان الخبر يتحدث عن وعد من القائمة المرفقة، أضفه في followUps بالمعرّف نفسه:
fulfilled إذا أعلن الخبر أنه تحقق فعلًا، postponed إذا أعلن موعدًا جديدًا (newDueDate)، cancelled إذا أُلغي، related إذا كان عن المشروع نفسه دون حسم.

أجب بـ JSON فقط:
{"promises":[{"what":"","entity":"","entityKind":"gov","sector":"","quote":"","dateType":"explicit","dueDate":"YYYY-MM-DD","dateBasis":"","confidence":0}],"followUps":[{"promiseId":"","outcome":"related","newDueDate":null,"note":""}]}
إن لم يوجد شيء: {"promises":[],"followUps":[]}`;

export async function extractPromises(
  article: { id: string; title: string; content: string; publishedAt: Date | null },
  openPromises: OpenPromiseRef[],
): Promise<{ promises: ExtractedPromise[]; followUps: ExtractedFollowUp[] }> {
  const published: Ymd = riyadhYmd(article.publishedAt ?? new Date());
  const body = stripHtmlToText(article.content || "").slice(0, MAX_BODY_CHARS);
  if (body.length < 80) return { promises: [], followUps: [] };
  const candidates = pickCandidates(article.title, body, openPromises, article.id);
  const list = candidates.length
    ? `\n\nوعود قائمة قد يتابعها الخبر:\n${candidates.map((c) => `- ${c.id}: ${c.entity}: ${c.what}${c.dueDate ? ` (موعده ${c.dueDate})` : ""}`).join("\n")}`
    : "";
  const response = await aiGateway.complete({
    feature: PROMISE_EXTRACT_FEATURE,
    timeoutMs: 45_000,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `تاريخ نشر الخبر: ${ymdToIso(published)} (${formatGregorianAr(published, { weekday: true })}).\n\nالعنوان: ${article.title}\n\nالنص:\n${body}${list}`,
      },
    ],
    options: { jsonMode: true, maxTokens: 1500 },
  });
  let parsed: unknown = {};
  try {
    const text = response.content.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
    parsed = JSON.parse(text);
  } catch {
    throw new Error("PROMISE_EXTRACT_BAD_JSON");
  }
  return parseExtraction(parsed, published, new Set(candidates.map((c) => c.id)));
}
