/**
 * جالب رادار v2 — RSS/Atom فقط، بلا ذكاء اصطناعي. يعيد المواد بشكل موحد مع
 * تاريخ النشر الخام كما في الخلاصة (الحداثة تُقرر لاحقًا في المنطق الصافي).
 */
import Parser from "rss-parser";
import { parseFeedDate } from "../radar/parsing";
import { stripTitleSuffix } from "@shared/newsRadar";

const FETCH_TIMEOUT_MS = 15_000;
export const MAX_ITEMS_PER_SOURCE = 40;

const parser = new Parser({
  timeout: FETCH_TIMEOUT_MS,
  headers: {
    "User-Agent": "Mozilla/5.0 (compatible; SabqNewsRadar/2.0; +https://sabq.org)",
    Accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8",
  },
  customFields: { item: [["source", "feedSource"]] },
});

export interface FetchedItem {
  link: string;
  title: string;
  description: string | null;
  publisher: string | null;
  publishedAt: Date | null;
}

function clean(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export async function fetchFeed(url: string, sourceName: string): Promise<FetchedItem[]> {
  const feed = await parser.parseURL(url);
  const isGoogleNews = url.includes("news.google.com/rss");
  const items: FetchedItem[] = [];
  for (const item of feed.items ?? []) {
    const rawSource = (item as any).feedSource;
    const feedPublisher = clean(typeof rawSource === "string" ? rawSource : rawSource?._, 120) || null;
    // «BBC — Middle East» و«BBC — World» ناشر واحد في العدّ المستقل
    const publisher = isGoogleNews ? feedPublisher : sourceName.split(" — ")[0].trim();
    const title = clean(stripTitleSuffix(String(item.title ?? ""), publisher), 300);
    const link = String(item.link ?? "").trim();
    if (!title || !/^https?:\/\//.test(link)) continue;
    // ملخص Google News قائمة روابط تكرر العنوان — لا قيمة له
    const description = isGoogleNews
      ? null
      : clean(item.contentSnippet ?? (item as any).summary ?? item.content, 600) || null;
    items.push({
      link,
      title,
      description,
      publisher,
      publishedAt: parseFeedDate(item.pubDate ?? item.isoDate) ?? null,
    });
  }
  items.sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
  return items.slice(0, MAX_ITEMS_PER_SOURCE);
}
