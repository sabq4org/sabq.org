// روابط صفحتي خادم الحرمين الشريفين وولي العهد داخل متن الخبر.
// تُطبَّق وقت العرض (لا تُكتب في قاعدة البيانات): أول ذكر لكل منهما في الخبر
// يصير رابطًا إلى صفحته، فتشمل الأخبار القديمة والجديدة معًا، وإزالتها تعني
// حذف استدعاء الدالة فقط. دالة نقية بلا اعتماديات لتعمل في المتصفح والخادم.

export const LEADER_PAGES = {
  king: "/leaders/king-salman",
  crownPrince: "/leaders/crown-prince",
} as const;

const L = "[\\p{L}\\p{M}]";
const START = `(?<!${L})`;
const END = `(?!${L})`;
const ABDULAZIZ = "عبد ?العزيز";

type Rule = { href: string; patterns: RegExp[] };

// الأطول أولًا: الاسم الكامل قبل المختصر.
const RULES: Rule[] = [
  {
    href: LEADER_PAGES.king,
    patterns: [
      new RegExp(`${START}الملك سلمان بن ${ABDULAZIZ}(?: آل سعود)?${END}`, "u"),
      // «الملك سلمان بن حمد» وأمثاله ليس المقصود.
      new RegExp(`${START}الملك سلمان${END}(?!\\s+بن\\s+(?!${ABDULAZIZ}))`, "u"),
      // اللقب وحده. إن تلاه «الملك ...» فالرابط على الاسم نفسه، و«الملك فهد»
      // في خبر تاريخي ليس المقصود أصلًا.
      new RegExp(`${START}خادم الحرمين الشريفين${END}(?!\\s+الملك${END})`, "u"),
    ],
  },
  {
    href: LEADER_PAGES.crownPrince,
    patterns: [
      new RegExp(`${START}الأمير محمد بن سلمان بن ${ABDULAZIZ}(?: آل سعود)?${END}`, "u"),
      new RegExp(`${START}الأمير محمد بن سلمان${END}(?!\\s+بن\\s+(?!${ABDULAZIZ}))`, "u"),
    ],
  },
];

// كلمة قبل الاسم تجعله اسم جهة لا شخصًا: «مركز الملك سلمان للإغاثة»،
// «كأس خادم الحرمين الشريفين»، «كلية الأمير محمد بن سلمان».
const ENTITY_WORDS = [
  "مركز", "مجمع", "مطار", "جامعة", "جائزة", "جوائز", "حديقة", "طريق", "مدينة", "واحة",
  "قاعدة", "استاد", "ملعب", "محمية", "ميثاق", "جمعية", "برنامج", "منحة", "مستشفى",
  "كلية", "حي", "شارع", "جسر", "مسجد", "جامع", "كأس", "توسعة", "مشروع", "مؤسسة",
  "صندوق", "معهد", "مدرسة", "مدارس", "مكتبة", "قصر", "بطولة", "وقف", "مبادرة", "مسابقة",
  "مهرجان", "ميدان", "دارة", "كرسي", "وسام", "قلادة", "مستشفيات", "أكاديمية", "منتزه",
  "متنزه", "نادي", "مختبر", "واجهة", "ممشى", "منصة", "قاعة", "مقر", "سد",
];

function isEntityName(before: string): boolean {
  const prev = before.trimEnd().split(/\s+/).pop() ?? "";
  const word = prev.replace(/[^\p{L}\p{M}]/gu, "");
  return word.length > 0 && ENTITY_WORDS.some((w) => word === w || (word.endsWith(w) && word.length <= w.length + 3));
}

// context = آخر نص ظاهر قبل هذا المقطع داخل الفقرة نفسها، حتى لا يضيع
// «مركز» في «مركز <strong>الملك سلمان</strong>».
function findMention(text: string, rule: Rule, context: string): { index: number; length: number } | null {
  let best: { index: number; length: number } | null = null;
  for (const pattern of rule.patterns) {
    const re = new RegExp(pattern.source, "gu");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (!isEntityName(context + text.slice(0, m.index))) {
        if (!best || m.index < best.index) best = { index: m.index, length: m[0].length };
        break;
      }
    }
  }
  return best;
}

// لا روابط داخل رابط قائم أو تضمين أو عنوان أو اقتباس منقول.
const SKIP_TAGS = new Set([
  "a", "script", "style", "iframe", "blockquote", "code", "pre", "button", "textarea",
  "svg", "h1", "h2", "h3", "h4", "h5", "h6", "select", "option", "noscript", "figcaption",
]);
// وسوم تنهي الجملة: بعدها لا يُحمل سياق «مركز …» إلى ما يليها.
const BLOCK_TAGS = new Set([
  "p", "div", "li", "ul", "ol", "br", "td", "th", "tr", "table", "section", "article",
  "figure", "hr", "dd", "dt", "header", "footer", "aside", "main", "img",
]);
// وسم كامل مع احترام القيم بين علامات التنصيص (قد تحوي «>»)، أو تعليق HTML.
const TAG_RE = /(<!--[\s\S]*?-->|<(?:[^>"']|"[^"]*"|'[^']*')*>)/;
const VOID_TAGS = new Set(["br", "img", "hr", "input", "source", "meta", "link", "wbr", "col", "area", "embed", "param", "track"]);

function linkText(text: string, pending: Rule[], done: Set<string>, context: string): string {
  let hit: { rule: Rule; index: number; length: number } | null = null;
  for (const rule of pending) {
    if (done.has(rule.href)) continue;
    const m = findMention(text, rule, context);
    if (m && (!hit || m.index < hit.index)) hit = { rule, ...m };
  }
  if (!hit) return text;
  done.add(hit.rule.href);
  const before = text.slice(0, hit.index);
  const name = text.slice(hit.index, hit.index + hit.length);
  const after = text.slice(hit.index + hit.length);
  return (
    linkText(before, pending, done, context) +
    `<a href="${hit.rule.href}" class="leader-link">${name}</a>` +
    linkText(after, pending, done, context + before + name)
  );
}

/** يحوّل أول ذكر لخادم الحرمين الشريفين ولولي العهد في متن خبر عربي إلى رابط لصفحته. */
export function linkLeaderMentions(html: string): string {
  if (!html) return html;
  const pending = RULES.filter((r) => !html.includes(`href="${r.href}"`));
  if (!pending.length) return html;
  const done = new Set<string>();
  const parts = html.split(TAG_RE);
  const stack: string[] = [];
  let context = "";
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    if (i % 2 === 1) {
      const m = /^<\s*(\/)?\s*([a-zA-Z0-9-]+)/.exec(part);
      if (!m) continue;
      const tag = m[2].toLowerCase();
      if (BLOCK_TAGS.has(tag)) context = "";
      if (!SKIP_TAGS.has(tag) || VOID_TAGS.has(tag) || part.endsWith("/>")) continue;
      if (m[1]) {
        const at = stack.lastIndexOf(tag);
        if (at !== -1) stack.length = at;
      } else {
        stack.push(tag);
      }
      continue;
    }
    if (stack.length) continue;
    parts[i] = linkText(part, pending, done, context);
    context = (context + part).slice(-40);
    if (done.size === pending.length) break;
  }
  return parts.join("");
}
