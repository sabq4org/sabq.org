/**
 * واجهة رادار v2 للمسارات: النظرة العامة، القصص، المصادر، والأفعال.
 * «حوّل لمسودة» ينشئ مقالًا بحالة draft بلا أي نداء ذكاء اصطناعي.
 */
import { nanoid } from "nanoid";
import pLimit from "p-limit";
import { storage } from "../../storage";
import { NEWS_RADAR_DEFAULTS, isSourceStale } from "@shared/newsRadar";
import { dailyCostCapUsd, fetchAndRecord } from "./cycle";
import {
  getDaily,
  getStory,
  isNewsRadarEnabled,
  itemsForStories,
  listSources,
  markStory,
  visibleStories,
} from "./repo";

// حساب «صحيفة سبق» — نفس مراسل الرادار القديم ومحرر المقالات
const SABQ_NEWSPAPER_REPORTER_ID = process.env.RADAR_REPORTER_ID || "RnP7eDOAl5T5rGpib9_8d";

export interface NewsRadarStoryView {
  id: string;
  lane: string;
  status: string;
  sentiment: string | null;
  titleOriginal: string;
  linkOriginal: string;
  titleAr: string | null;
  summaryAr: string | null;
  reasonAr: string | null;
  importance: number | null;
  firstPublishedAt: string;
  lastSeenAt: string;
  draftArticleId: string | null;
  sources: { publisher: string; link: string; publishedAt: string | null }[];
}

export async function listStoryViews(): Promise<NewsRadarStoryView[]> {
  const stories = (await visibleStories()).filter(
    (s) => s.lane === "saudi" || (s.importance ?? 0) >= NEWS_RADAR_DEFAULTS.minImportance
  );
  const items = await itemsForStories(stories.map((s) => s.id));
  const byStory = new Map<string, NewsRadarStoryView["sources"]>();
  for (const it of items) {
    if (!it.storyId) continue;
    const list = byStory.get(it.storyId) ?? [];
    const publisher = it.publisher || new URL(it.link).hostname.replace(/^www\./, "");
    // ناشر واحد مرة واحدة في القائمة (أول رابط له)
    if (!list.some((x) => x.publisher === publisher)) {
      list.push({ publisher, link: it.link, publishedAt: it.publishedAt?.toISOString() ?? null });
    }
    byStory.set(it.storyId, list);
  }
  return stories.map((s) => ({
    id: s.id,
    lane: s.lane,
    status: s.status,
    sentiment: s.sentiment,
    titleOriginal: s.titleOriginal,
    linkOriginal: s.linkOriginal,
    titleAr: s.titleAr,
    summaryAr: s.summaryAr,
    reasonAr: s.reasonAr,
    importance: s.importance,
    firstPublishedAt: s.firstPublishedAt.toISOString(),
    lastSeenAt: s.lastSeenAt.toISOString(),
    draftArticleId: s.draftArticleId,
    sources: byStory.get(s.id) ?? [{ publisher: "", link: s.linkOriginal, publishedAt: null }],
  }));
}

export async function getOverview() {
  const [enabled, daily, sources] = await Promise.all([isNewsRadarEnabled(), getDaily(), listSources()]);
  const now = new Date();
  return {
    enabled,
    today: daily,
    costCapUsd: dailyCostCapUsd(),
    models: { general: "gpt-6-luna", saudi: "gpt-6.1-terra" },
    rules: {
      maxAgeHours: NEWS_RADAR_DEFAULTS.maxAgeHours,
      visibleHours: NEWS_RADAR_DEFAULTS.visibleHours,
      noDate: "dropped",
    },
    social: { enabled: false },
    sources: sources.map((s) => ({
      id: s.id,
      name: s.name,
      lane: s.lane,
      kind: s.kind,
      isActive: s.isActive,
      lastSuccessAt: s.lastSuccessAt?.toISOString() ?? null,
      newestItemAt: s.newestItemAt?.toISOString() ?? null,
      lastItemCount: s.lastItemCount,
      lastError: s.lastError,
      stale: isSourceStale(s.newestItemAt, now),
    })),
  };
}

/** فحص جلب فقط لكل المصادر النشطة — بلا إدراج وبلا ذكاء اصطناعي، يعمل والرادار متوقف */
export async function checkAllSources() {
  const sources = (await listSources()).filter((s) => s.isActive && s.kind === "rss");
  const limit = pLimit(4);
  await Promise.all(sources.map((s) => limit(() => fetchAndRecord(s))));
  return getOverview();
}

export async function ignoreStory(id: string, userId: string): Promise<boolean> {
  const story = await getStory(id);
  if (!story) return false;
  await markStory(id, { status: "ignored", actedBy: userId });
  return true;
}

function arabicSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^؀-ۿ\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 140);
  return `${base}-${nanoid(8)}`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export async function createDraftFromStory(id: string, userId: string): Promise<string | null> {
  const story = await getStory(id);
  if (!story) return null;
  if (story.draftArticleId) return story.draftArticleId;
  const items = await itemsForStories([id]);
  const title = story.titleAr || story.titleOriginal;
  const links = Array.from(new Map(items.map((i) => [i.publisher || i.link, i])).values()).slice(0, 10);
  const content = [
    story.summaryAr ? `<p>${escapeHtml(story.summaryAr)}</p>` : "",
    `<p><em>${escapeHtml(story.titleOriginal)}</em></p>`,
    `<p>المصادر:</p><ul>${links
      .map((i) => `<li><a href="${escapeHtml(i.link)}" rel="noopener">${escapeHtml(i.publisher || i.link)}</a></li>`)
      .join("")}</ul>`,
  ].join("");
  const categories = await storage.getAllCategories();
  const slugPref = story.lane === "sport" ? "sports" : story.lane === "saudi" ? "local" : "world";
  const category =
    categories.find((c: any) => c.slug === slugPref) ?? categories.find((c: any) => c.slug === "world") ?? categories[0];
  if (!category) throw new Error("[NewsRadar] no categories");

  const created = await storage.createArticle({
    title,
    slug: arabicSlug(title),
    content,
    excerpt: (story.summaryAr || "").slice(0, 200) || undefined,
    locale: "ar",
    categoryId: category.id,
    authorId: userId,
    reporterId: SABQ_NEWSPAPER_REPORTER_ID,
    articleType: "news",
    newsType: "regular",
    publishType: "instant",
    status: "draft",
    sourceUrl: story.linkOriginal,
    sourceMetadata: {
      type: "news-radar",
      storyId: story.id,
      originalTitle: story.titleOriginal,
      sentiment: story.sentiment,
    },
  } as any); // authorId خارج insertArticleSchema — نفس نمط مُصدِّر الرادار القديم
  await markStory(id, { status: "drafted", actedBy: userId, draftArticleId: created.id });
  return created.id;
}
