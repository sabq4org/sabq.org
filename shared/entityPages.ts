// صفحات الشخصيات والمدن والجهات (/entity/:slug و /entities).
// البيانات في جدول smart_entities القائم: الكيان يصير صفحة عامة فقط إذا
// كان في metadata.page وصف صالح لها. لا أعمدة جديدة.
// دوال نقية بلا اعتماديات خادم، تعمل في المتصفح والخادم.
import { z } from "zod";

export const ENTITY_KINDS = ["person", "region", "city", "body"] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export const ENTITY_KIND_LABELS: Record<EntityKind, string> = {
  person: "شخصية",
  region: "منطقة",
  city: "مدينة",
  body: "جهة",
};

/** عناوين أقسام الصفحة الجامعة بالترتيب. */
export const ENTITY_INDEX_GROUPS: { id: string; label: string; match: (p: EntityPageMeta) => boolean }[] = [
  { id: "emirs", label: "الأمراء", match: (p) => p.kind === "person" && p.group === "emirs" },
  { id: "ministers", label: "الوزراء", match: (p) => p.kind === "person" && p.group === "ministers" },
  { id: "cities", label: "المناطق والمدن", match: (p) => p.kind === "region" || p.kind === "city" },
  { id: "bodies", label: "الجهات والمشروعات", match: (p) => p.kind === "body" },
];

const fact = z.object({
  label: z.string().min(1).max(40),
  value: z.string().min(1).max(120),
  href: z.string().max(200).optional(),
});

const related = z.object({
  slug: z.string().min(1).max(120),
  note: z.string().max(60).optional(),
});

export const entityPageMetaSchema = z.object({
  kind: z.enum(ENTITY_KINDS),
  /** الاسم الكامل باللقب الرسمي للعنوان الرئيس، مثل «صاحب السمو الملكي الأمير ...». */
  fullTitle: z.string().max(200).optional(),
  /** سطر المنصب تحت الاسم. */
  role: z.string().max(160).optional(),
  /** شارة النوع، مثل «أمير منطقة» أو «مقر إمارة». */
  badge: z.string().max(40).optional(),
  /** emirs | ministers | ... لتجميع الصفحة الجامعة. */
  group: z.string().max(30).optional(),
  /** slug صفحة المنطقة التي ينتمي إليها الكيان. */
  region: z.string().max(120).optional(),
  /** تعريف قصير بتصرّف من المصدر (لا نسخ حرفي). */
  lead: z.string().max(600).optional(),
  sourceName: z.string().max(60).optional(),
  sourceUrl: z.string().url().max(400).optional(),
  /** تاريخ آخر اطلاع على المصدر YYYY-MM-DD. */
  checkedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** مصدر الصورة الرسمية (واس، موقع الجهة...) يظهر سطرًا صغيرًا تحتها. */
  imageCredit: z
    .object({
      name: z.string().min(1).max(60),
      url: z.string().url().max(400).optional(),
      /** تاريخ رفع الصورة YYYY-MM-DD. */
      at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    })
    .optional(),
  facts: z.array(fact).max(6).optional(),
  related: z.array(related).max(8).optional(),
  /** عبارات البحث في عناوين أخبار سبق. الافتراضي: الاسم والأسماء البديلة. */
  newsTerms: z.array(z.string().min(2).max(80)).max(12).optional(),
  /** كلمات إن وردت في العنوان استُبعد الخبر (نيوم المشروع ≠ نادي نيوم). */
  excludeWords: z.array(z.string().min(2).max(40)).max(40).optional(),
  /** عبارات الربط التلقائي في متن الأخبار. الافتراضي: الاسم والأسماء البديلة. */
  linkPhrases: z.array(z.string().min(2).max(80)).max(12).optional(),
  /** كلمات قريبة من الذكر تمنع الربط في ذلك الموضع. */
  linkSkipWords: z.array(z.string().min(2).max(40)).max(40).optional(),
  /** false يوقف الربط التلقائي لهذا الكيان مع بقاء صفحته. */
  autoLink: z.boolean().optional(),
});

export type EntityPageMeta = z.infer<typeof entityPageMetaSchema>;

/** يقرأ وصف الصفحة من metadata. يعيد null إن لم يكن الكيان صفحة عامة. */
export function readEntityPageMeta(metadata: unknown): EntityPageMeta | null {
  if (!metadata || typeof metadata !== "object") return null;
  const parsed = entityPageMetaSchema.safeParse((metadata as { page?: unknown }).page);
  return parsed.success ? parsed.data : null;
}

export function entityPath(slug: string): string {
  return `/entity/${encodeURIComponent(slug)}`;
}

function uniq(list: (string | null | undefined)[]): string[] {
  const out: string[] = [];
  for (const raw of list) {
    const v = (raw || "").trim();
    if (v.length >= 2 && !out.includes(v)) out.push(v);
  }
  return out;
}

export function entityNewsTerms(name: string, aliases: string[], page: EntityPageMeta): string[] {
  return uniq(page.newsTerms?.length ? page.newsTerms : [name, ...aliases]);
}

/** هل العنوان عن الكيان؟ يطابق إحدى العبارات ولا يحوي كلمة مستبعدة. */
export function titleMatchesEntity(title: string, terms: string[], excludeWords: string[] = []): boolean {
  if (!title) return false;
  const t = normalizeArabic(title);
  if (excludeWords.some((w) => t.includes(normalizeArabic(w)))) return false;
  return terms.some((term) => t.includes(normalizeArabic(term)));
}

/** توحيد خفيف للمطابقة فقط: الهمزات والتاء المربوطة والتطويل والمسافة في «عبد ال». */
export function normalizeArabic(s: string): string {
  return s
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/عبد\s+ال/g, "عبدال")
    .replace(/\s+/g, " ");
}

// ===== قواعد الربط التلقائي =====

export type EntityLinkRuleInput = {
  slug: string;
  phrases: string[];
  skipWords?: string[];
  /** للبطاقة الصغيرة التي تظهر عند المرور على الرابط في الخبر. */
  name?: string;
  role?: string | null;
};

/** قاعدة جاهزة للدالة linkEntityMentions في shared/leaderLinks.ts. */
export type EntityLinkRule = {
  href: string;
  /** صنف الرابط في المتن: entity-link (الافتراضي) أو keyword-link للوسوم. */
  className?: string;
  /** كلمات قبل الاسم تجعله جزءًا من اسم جهة أخرى فلا يُربط. */
  prefixWords?: readonly string[];
  patterns: RegExp[];
  skipWords?: string[];
  /** نص سابق للذكر يمنع الربط ولو فصله وسم تنسيق («نائب <strong>أمير…</strong>»). */
  notAfter?: RegExp;
  /** لا يُربط إن تلته صفة دولة أخرى («وزارة الخارجية المصرية»). */
  foreignGuard?: boolean;
};

const L = "[\\p{L}\\p{M}]";

function phrasePattern(phrase: string): RegExp {
  const escaped = phrase
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+")
    // «عبدالعزيز» و«عبد العزيز» سواء.
    .replace(/عبد(\\s\+)?ال/g, "عبد\\s?ال")
    .replace(/[أإآا]/g, "[أإآا]");
  // حرف الجر الملتصق بالاسم: «لأبها»، «بالرياض» لا يُربط لأن ما قبل الاسم حرف.
  // «نائب أمير منطقة …» ليس الأمير نفسه.
  const deputyGuard = /^[أإآا]مير\s/.test(phrase.trim()) ? "(?<!نائب\\s+)" : "";
  // واو العطف وفاؤه لا تمنعان الربط («ومنطقة عسير»)، والرابط على الاسم وحده.
  return new RegExp(`${deputyGuard}(?:(?<=(?:^|[^\\p{L}\\p{M}])[وف])|(?<!${L}))${escaped}(?!${L})`, "u");
}

export function buildEntityLinkRules(inputs: EntityLinkRuleInput[]): EntityLinkRule[] {
  return inputs
    .map((input) => ({
      href: entityPath(input.slug),
      // الأطول أولًا: «أمير منطقة عسير» قبل «عسير».
      patterns: uniq(input.phrases)
        .sort((a, b) => b.length - a.length)
        .map(phrasePattern),
      skipWords: input.skipWords?.length ? input.skipWords : undefined,
      notAfter: input.phrases.some((ph) => /^[أإآا]مير\s/.test(ph.trim())) ? /نائب\s*$/u : undefined,
      foreignGuard: true,
    }))
    .filter((rule) => rule.patterns.length > 0);
}

// ===== روابط الوسوم (صفحات /keyword) =====

/** وسم مرتب نشط له أخبار كافية لتُفهرس صفحته (server/services/tagLinksService.ts). */
export type TagLinkRuleInput = { slug: string; name: string };

/** كلمات قبل اسم الوسم تجعله جزءًا من اسم جهة: «وزارة التعليم» ليست وسم «التعليم». */
const TAG_PREFIX_WORDS = [
  "وزارة", "وزير", "هيئة", "أمانة", "إمارة", "إدارة", "مركز", "جامعة", "مجلس", "صندوق",
  "برنامج", "مؤسسة", "جمعية", "شركة", "مدينة", "نادي", "منتخب", "كأس", "مطار", "مستشفى",
  "كلية", "معهد", "اتحاد", "رابطة", "بنك", "سفارة", "قنصلية", "محافظة", "بلدية",
];

export function keywordPath(slug: string): string {
  return `/keyword/${encodeURIComponent(slug)}`;
}

/** قواعد ربط أول ذكر لاسم الوسم بصفحته. تأتي بعد الكيانات وتتقاسم معها الحد الأقصى. */
export function buildTagLinkRules(inputs: TagLinkRuleInput[]): EntityLinkRule[] {
  return inputs
    .filter((t) => t.slug && (t.name || "").trim().length >= 3 && !/^[\d\s]+$/.test(t.name))
    .map((t) => ({
      href: keywordPath(t.slug),
      className: "keyword-link",
      patterns: [phrasePattern(t.name)],
      prefixWords: TAG_PREFIX_WORDS,
    }));
}
