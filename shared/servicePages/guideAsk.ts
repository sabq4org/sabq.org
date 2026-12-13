/**
 * «اسأل مُعين» في دليل سبق للخدمات: منطق نقي مشترك بين الخادم والواجهة.
 * مُعين يجيب من نصوص الدليل المنشورة ومواعيده فقط، وكل إجابة مربوطة برابط صفحة من الدليل.
 */
import type { GuideEntry } from "./guideEntries";
import { normalizeArabicTitle } from "./articleLink";
import type { UpcomingDate } from "./guideDirectory";

export const ASK_MAX_CHARS = 200;
export const ASK_MIN_CHARS = 4;

export type AskSource = { href: string; label: string };
export type AskResult =
  | { status: "answered"; answer: string; source: AskSource; certainty?: "confirmed" | "expected" }
  | { status: "miss" }
  | { status: "personal" };

export type AskInputCheck = { ok: true; question: string } | { ok: false; message: string };

export function validateQuestion(raw: unknown): AskInputCheck {
  if (typeof raw !== "string") return { ok: false, message: "اكتب سؤالك أولًا." };
  const question = raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (question.length < ASK_MIN_CHARS) return { ok: false, message: "اكتب سؤالك بكلمات أكثر." };
  if (question.length > ASK_MAX_CHARS) return { ok: false, message: `السؤال طويل؛ اختصره إلى ${ASK_MAX_CHARS} حرف.` };
  return { ok: true, question };
}

/** مفتاح تجميع السؤال: يطبّع الحروف ويحذف الترقيم، فيُحسب «متى ينزل حساب المواطن؟» و«متي ينزل حساب المواطن» سؤالًا واحدًا. */
export function questionKey(question: string): string {
  return normalizeArabicTitle(question.replace(/[؟?!،,.:؛"'()«»\-_/\\]/g, " ")).replace(/ة/g, "ه").toLowerCase();
}

/** هوية وطنية/إقامة (10 أرقام تبدأ بـ1 أو 2) أو جوال سعودي أو بريد: لا نرسلها لأي نموذج ولا نحفظها. */
export function hasPersonalData(question: string): boolean {
  const digits = question.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  return /(?:^|\D)[12]\d{9}(?:\D|$)/.test(digits)
    || /(?:^|\D)(?:\+?966|0)?5\d{8}(?:\D|$)/.test(digits.replace(/[\s-]/g, ""))
    || /[^\s@]+@[^\s@]+\.[^\s@]+/.test(question);
}

export type AskContext = { text: string; refs: Map<string, AskSource & { certainty?: "confirmed" | "expected" }> };

/** نص الدليل الذي يُعطى للنموذج، وكل مقطع له رمز (S1، D1…) يجب أن تشير إليه الإجابة. */
export function buildAskContext(entries: readonly GuideEntry[], dates: readonly UpcomingDate[], todayLabel: string): AskContext {
  const refs: AskContext["refs"] = new Map();
  const blocks: string[] = [`اليوم: ${todayLabel} (بتوقيت السعودية).`];
  dates.forEach((date, index) => {
    const ref = `D${index + 1}`;
    const certainty = date.certain ? "confirmed" : "expected";
    refs.set(ref, { href: date.href, label: date.label, certainty });
    const when = date.ongoing ? "جارٍ الآن" : date.days === 0 ? "اليوم" : `بعد ${date.days} يومًا`;
    blocks.push(`[${ref}] موعد ${date.label}: ${date.when} (${when})، ${date.certain ? "مؤكد" : "متوقع"}.`);
  });
  entries.forEach((entry, index) => {
    const ref = `S${index + 1}`;
    const href = `/services/${entry.slug}`;
    refs.set(ref, { href, label: entry.title });
    const lines = [`[${ref}] ${entry.title}`, entry.summary, ...entry.steps.map((step, i) => `${i + 1}. ${step}`)];
    if (entry.followUp) lines.push(`سؤال: ${entry.followUp.question} الجواب: ${entry.followUp.answer}`);
    blocks.push(lines.join("\n"));
  });
  return { text: blocks.join("\n\n"), refs };
}

export const ASK_SYSTEM_PROMPT = `أنت «مُعين»، مساعد دليل سبق للخدمات في السعودية.
تجيب عن سؤال الزائر من نص الدليل المرفق فقط. كل مقطع في الدليل يبدأ برمز مثل [S3] أو [D1].
القواعد:
- لا تستخدم أي معلومة من خارج النص المرفق، ولا تخمّن موعدًا أو مبلغًا أو شرطًا.
- إن لم يجب النص عن السؤال إجابة واضحة فأعد found=false.
- الإجابة بالعربية الفصحى المبسطة، سطران على الأكثر (أقل من 280 حرفًا)، مباشرة بلا مقدمات ولا تحية.
- اذكر التاريخ كما ورد في النص، وقل «متوقع» إن كان متوقعًا.
- ref رمز المقطع الذي أخذت منه الإجابة، مقطع واحد فقط.
- لا تطلب من الزائر بيانات شخصية.
أعد JSON فقط بهذا الشكل: {"found": true, "answer": "...", "ref": "S3"} أو {"found": false}`;

/** يقرأ رد النموذج ويرفض أي إجابة بلا رمز معروف أو نص صالح. */
export function parseAskReply(raw: string, refs: AskContext["refs"]): AskResult {
  let data: unknown;
  try {
    data = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));
  } catch {
    return { status: "miss" };
  }
  if (!data || typeof data !== "object") return { status: "miss" };
  const record = data as { found?: unknown; answer?: unknown; ref?: unknown };
  if (record.found !== true || typeof record.answer !== "string" || typeof record.ref !== "string") return { status: "miss" };
  const source = refs.get(record.ref.trim().replace(/[[\]]/g, "").toUpperCase());
  const answer = record.answer.replace(/\s+/g, " ").trim();
  if (!source || answer.length < 8 || answer.length > 420) return { status: "miss" };
  return { status: "answered", answer, source: { href: source.href, label: source.label }, ...(source.certainty ? { certainty: source.certainty } : {}) };
}
