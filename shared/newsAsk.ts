/**
 * «اسأل سبق عن الخبر»: منطق نقي مشترك بين الخادم والواجهة.
 * «سَنَد» يجيب من نص الخبر المنشور في سبق وتغطيات القصة نفسها وأدلة سبق المرتبطة فقط،
 * وكل جملة في الإجابة مربوطة بمصدر مرقّم من سبق.
 */
import { questionKey, validateQuestion, hasPersonalData } from "./servicePages/guideAsk";

export { questionKey, validateQuestion, hasPersonalData };

/** حد نص الخبر الذي يُعطى للنموذج (كلمات)، وحد ملخص كل تغطية سابقة. */
export const ASK_ARTICLE_WORDS = 1200;
export const ASK_SIBLING_WORDS = 80;
export const ASK_MAX_SIBLINGS = 4;
export const ASK_MAX_GUIDES = 3;
export const ASK_ANSWER_MAX_CHARS = 600;

export type NewsAskSourceKind = "article" | "story" | "guide";
export type NewsAskSource = { n: number; kind: NewsAskSourceKind; title: string; url: string; date?: string };

export type NewsAskResult =
  | { status: "answered"; answer: string; sources: NewsAskSource[] }
  | { status: "miss" }
  | { status: "personal" };

export type NewsAskArticle = { title: string; url: string; publishedAt: string; text: string };
export type NewsAskSibling = { title: string; url: string; publishedAt: string; summary: string };
export type NewsAskGuide = { title: string; url: string; summary: string; steps: readonly string[] };

type Ref = { kind: NewsAskSourceKind; title: string; url: string; date?: string };
export type NewsAskContext = { text: string; refs: Map<string, Ref> };

export function limitWords(text: string, words: number): string {
  const parts = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  return parts.length > words ? `${parts.slice(0, words).join(" ")} …` : parts.join(" ");
}

function day(iso: string): string {
  return iso ? iso.slice(0, 10) : "";
}

/** نص المصادر الذي يُعطى للنموذج: [A] الخبر، [S1..] تغطيات القصة، [G1..] أدلة سبق. */
export function buildNewsAskContext(
  article: NewsAskArticle,
  siblings: readonly NewsAskSibling[],
  guides: readonly NewsAskGuide[],
): NewsAskContext {
  const refs: NewsAskContext["refs"] = new Map();
  const blocks: string[] = [];
  refs.set("A", { kind: "article", title: article.title, url: article.url, date: day(article.publishedAt) });
  blocks.push(`[A] الخبر الحالي — ${article.title} (نُشر ${day(article.publishedAt)})\n${limitWords(article.text, ASK_ARTICLE_WORDS)}`);
  siblings.slice(0, ASK_MAX_SIBLINGS).forEach((item, index) => {
    const ref = `S${index + 1}`;
    refs.set(ref, { kind: "story", title: item.title, url: item.url, date: day(item.publishedAt) });
    blocks.push(`[${ref}] تغطية سابقة في سبق — ${item.title} (نُشرت ${day(item.publishedAt)})\n${limitWords(item.summary, ASK_SIBLING_WORDS)}`);
  });
  guides.slice(0, ASK_MAX_GUIDES).forEach((guide, index) => {
    const ref = `G${index + 1}`;
    refs.set(ref, { kind: "guide", title: guide.title, url: guide.url });
    const steps = guide.steps.slice(0, 6).map((step, i) => `${i + 1}. ${step}`);
    blocks.push([`[${ref}] دليل سبق للخدمات — ${guide.title}`, guide.summary, ...steps].join("\n"));
  });
  return { text: blocks.join("\n\n"), refs };
}

export const NEWS_ASK_SYSTEM_PROMPT = `أنت «سَنَد»، مساعد صحيفة سبق السعودية داخل صفحة الخبر.
تجيب عن سؤال القارئ من مصادر سبق المرفقة فقط. كل مصدر يبدأ برمز: [A] الخبر الحالي، [S1] وما بعده تغطيات سابقة للقصة نفسها في سبق، [G1] وما بعده أدلة سبق للخدمات.
القواعد:
- لا تستخدم أي معلومة من خارج المصادر المرفقة، ولا تخمّن رقمًا أو تاريخًا أو اسمًا أو شرطًا.
- إن لم تجب المصادر عن السؤال إجابة واضحة فأعد found=false، ولا تحاول الإجابة من معرفتك.
- اكتب بالعربية الفصحى المبسطة، مباشرة بلا مقدمات ولا تحية، في جملتين إلى أربع جمل (أقل من 500 حرف).
- ضع بعد كل معلومة رقم مصدرها بين قوسين مربعين بالرمز نفسه، مثل [A] أو [S1].
- انقل الأرقام والتواريخ كما وردت في المصدر، واذكر إن كانت متوقعة.
- لا تبدِ رأيًا سياسيًا أو دينيًا، ولا تقدّم نصيحة مالية أو طبية أو قانونية شخصية؛ انقل ما ورد في المصادر فقط.
- لا تطلب من القارئ بيانات شخصية.
- refs قائمة الرموز التي استخدمتها فعلًا، بترتيب ورودها.
أعد JSON فقط بهذا الشكل: {"found": true, "answer": "...", "refs": ["A", "S1"]} أو {"found": false}`;

function normalizeRef(value: string): string {
  return value.trim().replace(/[[\]]/g, "").toUpperCase();
}

/**
 * يقرأ رد النموذج: يرفض أي إجابة بلا مصدر معروف، ويستبدل رموز المصادر داخل النص
 * بأرقام متتالية [1] [2] تطابق قائمة «المصادر من سبق».
 */
export function parseNewsAskReply(raw: string, refs: NewsAskContext["refs"]): NewsAskResult {
  let data: unknown;
  try {
    data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));
  } catch {
    return { status: "miss" };
  }
  if (!data || typeof data !== "object") return { status: "miss" };
  const record = data as { found?: unknown; answer?: unknown; refs?: unknown };
  if (record.found !== true || typeof record.answer !== "string") return { status: "miss" };
  let answer = record.answer.replace(/\s+/g, " ").trim();
  if (answer.length < 8 || answer.length > ASK_ANSWER_MAX_CHARS) return { status: "miss" };

  const order: string[] = [];
  const add = (ref: string) => {
    const key = normalizeRef(ref);
    if (refs.has(key) && !order.includes(key)) order.push(key);
  };
  for (const match of answer.matchAll(/\[([A-Za-z]\d{0,2})\]/g)) add(match[1]);
  if (Array.isArray(record.refs)) for (const ref of record.refs) if (typeof ref === "string") add(ref);
  if (!order.length) return { status: "miss" };

  answer = answer
    .replace(/\[([A-Za-z]\d{0,2})\]/g, (_, ref: string) => {
      const index = order.indexOf(normalizeRef(ref));
      return index >= 0 ? `[${index + 1}]` : "";
    })
    .replace(/\s+(\[\d+\])/g, "$1")
    .replace(/\s+([.،؛:])/g, "$1")
    // النقطة قبل رقم المصدر حتى لا تنفصل عنه في اتجاه النص العربي.
    .replace(/((?:\[\d+\])+)([.،؛:])/g, "$2$1")
    .replace(/\s+/g, " ")
    .trim();

  const sources = order.map((key, index) => {
    const ref = refs.get(key)!;
    return { n: index + 1, kind: ref.kind, title: ref.title, url: ref.url, ...(ref.date ? { date: ref.date } : {}) };
  });
  return { status: "answered", answer, sources };
}

/** يقسم نص الإجابة إلى أجزاء نصية وأرقام مصادر، لعرض الأرقام روابط صغيرة. */
export function splitCitations(answer: string): Array<{ text: string } | { cite: number }> {
  const parts: Array<{ text: string } | { cite: number }> = [];
  let last = 0;
  for (const match of answer.matchAll(/\[(\d{1,2})\]/g)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: answer.slice(last, index) });
    parts.push({ cite: Number(match[1]) });
    last = index + match[0].length;
  }
  if (last < answer.length) parts.push({ text: answer.slice(last) });
  return parts;
}

// ── أسئلة مقترحة خاصة بكل خبر ─────────────────────────────────────────

export const SUGGEST_MIN = 3;
export const SUGGEST_MAX = 4;
export const SUGGEST_MAX_CHARS = 70;

export const NEWS_ASK_SUGGEST_PROMPT = `أنت «سَنَد»، مساعد صحيفة سبق السعودية.
اكتب أربعة أسئلة قصيرة قد يسألها قارئ عادي بعد قراءة الخبر المرفق.
القواعد:
- كل سؤال يمكن الإجابة عنه من نص الخبر نفسه، ولا يحتاج معلومة من خارجه.
- خاصة بهذا الخبر: اذكر الاسم أو المكان أو الموضوع بدل «هذا الخبر» قدر الإمكان.
- بالعربية الفصحى المبسطة، كل سؤال أقل من 60 حرفًا، وينتهي بعلامة استفهام.
- متنوعة: ماذا حدث، ومن يتأثر أو يستفيد، ومتى أو أين، وما الأرقام أو الخطوات.
- لا رأي ولا تحيّز، ولا أسئلة عن أشخاص بعينهم خارج ما ورد، ولا تطلب بيانات شخصية.
أعد JSON فقط: {"questions": ["...", "...", "...", "..."]}`;

/** يقرأ أسئلة النموذج: 3–4 أسئلة نظيفة غير مكررة، وإلا قائمة فارغة فتظهر المجموعات الجاهزة. */
export function parseSuggestions(raw: string): string[] {
  let data: unknown;
  try {
    data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));
  } catch {
    return [];
  }
  const list = (data as { questions?: unknown } | null)?.questions;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    let q = item.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().replace(/^[-•\d.)\s]+/, "");
    if (q.length < 6 || q.length > SUGGEST_MAX_CHARS || hasPersonalData(q) || /https?:|www\./i.test(q)) continue;
    if (!/[؟?]$/.test(q)) q += "؟";
    q = q.replace(/\?$/, "؟");
    const key = questionKey(q);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(q);
    if (out.length === SUGGEST_MAX) break;
  }
  return out.length >= SUGGEST_MIN ? out : [];
}
