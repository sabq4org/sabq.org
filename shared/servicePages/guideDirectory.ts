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
export function filterGroups(groups: readonly DirectoryGroup[], query: string): FilteredGroup[] {
  const words = normalizeArabicTitle(query).split(" ").filter(Boolean);
  if (!words.length) return groups.map((group) => ({ ...group, matched: false }));
  return groups.flatMap((group) => {
    const head = normalizeArabicTitle(`${group.title} ${group.summary} ${group.hub?.label ?? ""}`);
    const links = group.links.filter((link) => {
      const text = normalizeArabicTitle(`${group.title} ${link.label}`);
      return words.every((word) => text.includes(word));
    });
    if (links.length) return [{ ...group, links, matched: true }];
    if (words.every((word) => head.includes(word))) return [{ ...group, matched: true }];
    return [];
  });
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
