// كاش الذاكرة لخرائط أخبار Google (3 دقائق، نسخة لكل لغة). منفصل عن كائن Express
// حتى تستطيع أرشفة البوت والترجمة إسقاطه فور تغيّر status دون انتظار المهلة.
import type { NewsSitemapLang } from "../utils/newsSitemap";

export interface NewsSitemapMemoryEntry {
  xml: string;
  ts: number;
}

const entries = new Map<NewsSitemapLang, NewsSitemapMemoryEntry>();

export function readNewsSitemapMemoryCache(lang: NewsSitemapLang): NewsSitemapMemoryEntry | null {
  return entries.get(lang) ?? null;
}

export function writeNewsSitemapMemoryCache(lang: NewsSitemapLang, value: NewsSitemapMemoryEntry): void {
  entries.set(lang, value);
}

/** يسقط نسخ اللغات كلها: المستدعون (نشر، أرشفة، ترجمة) لا يمررون اللغة. */
export function clearNewsSitemapMemoryCache(): void {
  entries.clear();
}
