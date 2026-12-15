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

type Rule = { href: string; patterns: RegExp[]; skipWords?: string[]; className?: string; prefixWords?: readonly string[]; notAfter?: RegExp; requireAfter?: RegExp; foreignGuard?: boolean };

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

// صفحات الكيانات: «مدينة أبها» و«مشروع ذا لاين» هي الكيان نفسه، فلا تمنع هذه الكلمات الربط.
const PAGE_ENTITY_WORDS = ENTITY_WORDS.filter(
  (w) => !["مدينة", "مشروع", "برنامج", "مبادرة", "مقر", "توسعة"].includes(w),
);

function isEntityName(before: string, words: readonly string[] = ENTITY_WORDS): boolean {
  const prev = before.trimEnd().split(/\s+/).pop() ?? "";
  const word = prev.replace(/[^\p{L}\p{M}]/gu, "");
  return word.length > 0 && words.some((w) => word === w || (word.endsWith(w) && word.length <= w.length + 3));
}

// context = آخر نص ظاهر قبل هذا المقطع داخل الفقرة نفسها، حتى لا يضيع
// «مركز» في «مركز <strong>الملك سلمان</strong>».
// كلمة قريبة من الذكر تجعله غير المقصود: «أبها» في خبر مباراة هو النادي لا المدينة.
function nearSkipWord(rule: Rule, context: string, text: string, index: number, length: number): boolean {
  if (!rule.skipWords?.length) return false;
  const around = (context + text.slice(0, index)).slice(-60) + " " + text.slice(index + length, index + length + 60);
  return rule.skipWords.some((w) => around.includes(w));
}

// صفة دولة أخرى بعد الاسم: «وزارة الخارجية الأمريكية»، «وزارة الخارجية والهجرة المصرية»،
// «وزارة الخارجية والهجرة وشؤون المصريين بالخارج». الاسم هنا جهة أجنبية لا الكيان السعودي.
const FOREIGN_NATIONALITY = new RegExp(
  "^(?:ال|لل|بال)(?:" +
    [
      "مصري", "[أا]مري?كي", "[إا]يراني", "[إا]ماراتي", "قطري", "كويتي", "بحريني", "عماني",
      "يمني", "عراقي", "سوري", "لبناني", "[أا]ردني", "فلسطيني", "[إا]سرائيلي", "تركي",
      "روسي", "صيني", "فرنسي", "بريطاني", "[أا]لماني", "[إا]يطالي", "[إا]سباني", "ياباني",
      "هندي", "باكستاني", "[أا]وكراني", "سوداني", "ليبي", "تونسي", "جزائري", "مغربي",
      "موريتاني", "صومالي", "[إا]ثيوبي", "كوري", "كندي", "[أا]سترالي", "برازيلي",
      "[إا]ندونيسي", "ماليزي", "[أا]فغاني", "نيجيري", "سويسري", "هولندي", "بلجيكي",
      "يوناني", "بولندي", "سويدي", "نرويجي", "[أا]رجنتيني", "مكسيكي", "[إا]ريتري", "جيبوتي",
    ].join("|") +
    ")(?:ة|ين|ون|تان|تين)?$",
  "u",
);

/** ما بعد الاسم يدل على جهة دولة أخرى: صفة الدولة مباشرة، أو بعد تتمة للاسم بالواو. */
export function followedByForeignNationality(after: string): boolean {
  const clause = after.split(/[.،,؛;:!؟?()«»"\n]/)[0] ?? "";
  const words = clause.trim().split(/\s+/).slice(0, 4);
  for (const raw of words) {
    const word = raw.replace(/[^\p{L}\p{M}]/gu, "");
    if (!word) return false;
    if (FOREIGN_NATIONALITY.test(word)) return true;
    // «والهجرة»، «وشؤون»: تتمة لاسم جهة أطول. غير ذلك («الهجوم الإيراني») فعل أو مفعول، لا الاسم.
    if (!word.startsWith("و")) return false;
  }
  return false;
}

function findMention(text: string, rule: Rule, context: string): { index: number; length: number } | null {
  let best: { index: number; length: number } | null = null;
  for (const pattern of rule.patterns) {
    const re = new RegExp(pattern.source, "gu");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const before = context + text.slice(0, m.index);
      if (rule.notAfter?.test(before)) continue;
      // اسم بمعنى عام لا يُربط إلا بعد كلمة دالة، ولو فصلها عنه وسم تنسيق («مهاجم <strong>الشباب</strong>»).
      if (rule.requireAfter && !rule.requireAfter.test(before)) continue;
      if (rule.foreignGuard && followedByForeignNationality(text.slice(m.index + m[0].length))) continue;
      if (!isEntityName(before, rule.prefixWords) && !nearSkipWord(rule, context, text, m.index, m[0].length)) {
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

function linkText(text: string, pending: Rule[], done: Set<string>, context: string, max: number): string {
  if (done.size >= max) return text;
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
    linkText(before, pending, done, context, max) +
    `<a href="${hit.rule.href}" class="${hit.rule.className ?? "leader-link"}">${name}</a>` +
    linkText(after, pending, done, context + before + name, max)
  );
}

/** أقصى عدد لروابط صفحات الكيانات والوسوم معًا في الخبر الواحد (غير صفحتي القيادة). */
export const MAX_ENTITY_LINKS_PER_ARTICLE = 5;

/**
 * يحوّل أول ذكر لخادم الحرمين الشريفين ولولي العهد في متن خبر عربي إلى رابط لصفحته،
 * ومعهما أول ذكر لكل كيان من entityRules (صفحات /entity، من shared/entityPages.ts)
 * بحد أقصى MAX_ENTITY_LINKS_PER_ARTICLE.
 */
export function linkLeaderMentions(html: string, entityRules: readonly Rule[] = [], tagRules: readonly Rule[] = []): string {
  if (!html) return html;
  const leaders = RULES.filter((r) => !html.includes(`href="${r.href}"`));
  const entities = entityRules
    .filter((r) => !html.includes(`href="${r.href}"`))
    .map((r) => ({ ...r, className: r.className ?? "entity-link", prefixWords: r.prefixWords ?? PAGE_ENTITY_WORDS }));
  // الوسوم بعد الكيانات وبالحد نفسه: الكيان أولى بالاسم، والمجموع لا يتجاوز الحد.
  const tags = tagRules
    .filter((r) => !html.includes(`href="${r.href}"`))
    .map((r) => ({ ...r, className: r.className ?? "keyword-link", prefixWords: r.prefixWords ?? ENTITY_WORDS }));
  let used = 0;
  if (leaders.length) html = linkPass(html, leaders, leaders.length).html;
  if (entities.length) {
    const r = linkPass(html, entities, MAX_ENTITY_LINKS_PER_ARTICLE);
    html = r.html;
    used = r.count;
  }
  if (tags.length && used < MAX_ENTITY_LINKS_PER_ARTICLE) html = linkPass(html, tags, MAX_ENTITY_LINKS_PER_ARTICLE - used).html;
  return html;
}

function linkPass(html: string, pending: Rule[], max: number): { html: string; count: number } {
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
    parts[i] = linkText(part, pending, done, context, max);
    context = (context + part).slice(-60);
    if (done.size >= Math.min(max, pending.length)) break;
  }
  return { html: parts.join(""), count: done.size };
}
