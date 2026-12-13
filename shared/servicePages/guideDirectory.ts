/**
 * منطق صفحة فهرس «دليل سبق للخدمات» (/services/guide) المشترك بين واجهة القارئ ونسخة الزواحف:
 * لون كل موضوع، ونوع كل رابط (موعد أو إجابة مُعين)، وتصفية البحث، وشريط المواعيد القادمة.
 * دوال نقية بلا React ولا شبكة.
 */
import { diffIsoDays } from "../mawaeed/dates";
import { pulseBlocks, shortSeriesTitle } from "../mawaeed/home";
import type { MawaeedSeriesBlock } from "../mawaeed/present";
import { normalizeArabicTitle } from "./articleLink";
import type { GuidePage } from "./guides";

export type DirectoryGroup = GuidePage["guide"]["groups"][number];
export type DirectoryLink = DirectoryGroup["links"][number];

/** درجة لونية لكل موضوع؛ ألوان المواعيد الخمسة تطابق data-kind في مواعيدك. */
export type GuideTone = "salary" | "citizen" | "security" | "pension" | "edu" | "housing" | "gov" | "bills";

const TONE_BY_HUB: Record<string, GuideTone> = {
  "guide-salaries": "salary",
  "guide-citizen": "citizen",
  "guide-security": "security",
  "guide-pensions": "pension",
  "guide-education": "edu",
  "guide-housing": "housing",
  "guide-government": "gov",
  "guide-bills": "bills",
};

export function topicTone(group: Pick<DirectoryGroup, "hub">): GuideTone {
  const slug = group.hub?.href.split("/").pop() ?? "";
  return TONE_BY_HUB[slug] ?? "gov";
}

/** رابط صفحة موعد (‎/services/*-date) أو سؤال أجاب عنه مُعين (ينتهي بعلامة استفهام). */
export function linkKind(link: DirectoryLink): "date" | "answer" | null {
  if (/-date$/.test(link.href)) return "date";
  if (/[؟?]\s*$/.test(link.label)) return "answer";
  return null;
}

/** عدد الخدمات والإجابات المميزة في الفهرس. */
export function directoryCount(groups: readonly DirectoryGroup[]): number {
  return new Set(groups.flatMap((group) => group.links.map((link) => link.href))).size;
}

export type FilteredGroup = DirectoryGroup & { matched: boolean };

/**
 * يصفّي المواضيع والروابط بكلمات البحث بعد التسوية العربية. موضوع يطابق عنوانه أو وصفه يظهر بكل روابطه.
 * `matched` تعني أن الروابط المعروضة نتيجة بحث فتُعرض كلها بلا طيّ.
 */
// كلمات السؤال التي لا تميّز خدمة عن أخرى؛ تُحذف قبل المطابقة.
const QUESTION_WORDS = new Set([
  "متي", "كيف", "هل", "ما", "ماذا", "لماذا", "ليش", "وش", "ايش", "اين", "وين", "كم", "من", "في", "على", "عن", "الي", "او",
  "و", "يا", "لي", "لا", "لم", "لن", "ان", "اي", "كل", "انا", "عندي", "ابي", "ابغي", "اريد", "ممكن", "طريقه", "طريقة", "موعد", "تاريخ", "يوم", "هذا", "هذه", "الشهر", "شهر",
]);

/** كلمات البحث بعد التطبيع وحذف علامات الاستفهام وكلمات السؤال العامة. */
export function searchWords(query: string): string[] {
  const words = normalizeArabicTitle(query.replace(/[؟?!،,.:؛"'()«»]/g, " ")).split(" ").filter(Boolean);
  const useful = words.filter((word) => !QUESTION_WORDS.has(word));
  return useful.length ? useful : words;
}

// جذر تقريبي للمطابقة: يحذف «و/ف/ب/ل» و«ال» من البداية و«ة/ه» من النهاية.
function stem(word: string): string {
  let out = word;
  if (out.length > 3 && /^[وفبل]ال/.test(out)) out = out.slice(1);
  if (out.length > 3 && out.startsWith("ال")) out = out.slice(2);
  if (out.length > 3 && /[ةه]$/.test(out)) out = out.slice(0, -1);
  return out;
}

function score(text: string, stems: readonly string[]): number {
  return stems.reduce((sum, word) => sum + (text.includes(word) ? 1 : 0), 0);
}

/**
 * تصفية البحث. إن طابقت كل الكلمات روابط، تظهر هي. وإلا (سؤال كامل مثل «متى ينزل حساب المواطن؟»)
 * تظهر الروابط الأكثر تطابقًا مع كلمات السؤال، والموضوعات مرتبة من الأقرب.
 */
export function filterGroups(groups: readonly DirectoryGroup[], query: string): FilteredGroup[] {
  const words = searchWords(query);
  if (!words.length) return groups.map((group) => ({ ...group, matched: false }));
  const stems = words.map(stem);
  const scored = groups.map((group) => {
    const head = normalizeArabicTitle(`${group.title} ${group.summary} ${group.hub?.label ?? ""}`);
    const headScore = score(head, stems);
    const links = group.links.map((link) => ({ link, value: score(normalizeArabicTitle(`${group.title} ${link.label}`), stems) }));
    return { group, headScore, links };
  });
  const all = stems.length;
  const strict = scored.flatMap(({ group, headScore, links }) => {
    const hit = links.filter((entry) => entry.value === all).map((entry) => entry.link);
    if (hit.length) return [{ ...group, links: hit, matched: true }];
    if (headScore === all) return [{ ...group, matched: true }];
    return [];
  });
  if (strict.length) return strict;
  // في المطابقة الجزئية لا تُحسب الكلمات القصيرة جدًا، فهي تظهر داخل كلمات كثيرة.
  if (!stems.some((word) => word.length >= 3)) return [];
  const best = Math.max(0, ...scored.flatMap(({ headScore, links }) => [headScore, ...links.map((entry) => entry.value)]));
  if (best === 0) return [];
  return scored
    .map(({ group, headScore, links }) => {
      const hit = links.filter((entry) => entry.value === best).map((entry) => entry.link);
      if (hit.length) return { rank: best, value: { ...group, links: hit, matched: true } };
      if (headScore === best) return { rank: best - 0.5, value: { ...group, matched: true } };
      return null;
    })
    .filter((entry): entry is { rank: number; value: FilteredGroup } => entry !== null)
    .sort((a, b) => b.rank - a.rank)
    .map((entry) => entry.value);
}

/** عدد الروابط في نتائج البحث. */
export function resultCount(groups: readonly FilteredGroup[]): number {
  return groups.reduce((sum, group) => sum + group.links.length, 0);
}

/** أسئلة أجاب عنها مُعين، بلا تكرار، حتى `limit`. */
export function answerLinks(groups: readonly DirectoryGroup[], limit = 4): (DirectoryLink & { topic: string })[] {
  const seen = new Set<string>();
  const out: (DirectoryLink & { topic: string })[] = [];
  for (const group of groups) {
    for (const link of group.links) {
      if (linkKind(link) !== "answer" || seen.has(link.href)) continue;
      seen.add(link.href);
      out.push({ ...link, topic: group.title });
    }
  }
  return out.slice(0, limit);
}

export type UpcomingDate = {
  href: string;
  label: string;
  kind: MawaeedSeriesBlock["kind"];
  days: number;
  ongoing: boolean;
  when: string;
  certain: boolean;
};

/** المواعيد القادمة من الأقرب، مع عدد الأيام المتبقية بتوقيت الرياض. */
export function upcomingDates(series: readonly MawaeedSeriesBlock[], todayIso: string): UpcomingDate[] {
  return pulseBlocks([...series]).flatMap((block) => {
    const next = block.next;
    if (!next || next.isPast) return [];
    const days = Math.max(0, diffIsoDays(todayIso, next.startsOn));
    return [{
      href: block.href,
      label: block.kind === "school_holiday" ? next.title : shortSeriesTitle(block),
      kind: block.kind,
      days,
      ongoing: next.isOngoing,
      when: next.gregorianLabel,
      certain: next.certainty === "confirmed",
    }];
  });
}
