/**
 * دورة رادار v2 (كل 5 دقائق على القائد فقط):
 * 1) جلب المصادر التي حان موعدها (RSS فقط، السوشيال معطّل).
 * 2) لكل مادة جديدة: الحداثة الصارمة ← استبعاد المنافذ السعودية ← الممر ← ضمها
 *    لقصة قائمة أو إنشاء قصة. كل هذا بلا ذكاء اصطناعي.
 * 3) تحليل القصص المؤهلة فقط، دفعات من 15، ضمن سقف كلفة يومي.
 */
import pLimit from "p-limit";
import {
  NEWS_RADAR_DEFAULTS,
  addToTokenIndex,
  buildTokenIndex,
  canonicalUrl,
  classifyItem,
  eventTokens,
  findMatchingStory,
  freshnessStatus,
  mergeLane,
  publisherKey,
  shouldAnalyze,
  type NewsRadarLane,
  type NewsRadarSourceLane,
  type StoryCandidate,
} from "@shared/newsRadar";
import type { NewsRadarSourceRow } from "@shared/schema";
import { analyzeBatch, type AnalysisInput } from "./analyst";
import { fetchFeed, type FetchedItem } from "./fetcher";
import {
  attachToStory,
  bumpDaily,
  cleanupOld,
  createStory,
  getDaily,
  insertItems,
  isNewsRadarEnabled,
  itemsForStories,
  knownUrlKeys,
  pendingStories,
  recentStoriesForMatching,
  recordSourceFetch,
  saveAnalysis,
  sourcesDue,
  type NewItemRow,
  LOCK_BUSY,
  withCycleLock,
} from "./repo";

const FETCH_CONCURRENCY = 4;
const MAX_ANALYZE_BATCHES_PER_CYCLE = 6;

export function dailyCostCapUsd(): number {
  const n = Number(process.env.NEWS_RADAR_DAILY_COST_CAP_USD);
  return Number.isFinite(n) && n >= 0 ? n : NEWS_RADAR_DEFAULTS.dailyCostCapUsd;
}

export interface NewsRadarCycleSummary {
  sources: number;
  fetchErrors: number;
  newItems: number;
  fresh: number;
  newStories: number;
  attached: number;
  analyzed: number;
  costUsd: number;
  capReached: boolean;
}

interface WorkingStory extends StoryCandidate {
  lane: NewsRadarLane;
  publishers: string[];
  isNew: boolean;
  dirty: boolean;
  becameSaudi?: boolean;
}

/** يجلب مصدرًا ويسجل صحته (يُستخدم أيضًا في «افحص المصادر» بلا إدراج) */
export async function fetchAndRecord(source: NewsRadarSourceRow): Promise<FetchedItem[] | null> {
  try {
    const items = await fetchFeed(source.url, source.name);
    const newest = items.reduce<Date | null>(
      (max, it) => (it.publishedAt && (!max || it.publishedAt > max) ? it.publishedAt : max),
      null
    );
    await recordSourceFetch(source.id, { ok: true, itemCount: items.length, newestItemAt: newest });
    return items;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await recordSourceFetch(source.id, { ok: false, error: message });
    return null;
  }
}

export async function ingest(
  fetched: { source: NewsRadarSourceRow; items: FetchedItem[] }[],
  now: Date = new Date()
): Promise<Pick<NewsRadarCycleSummary, "newItems" | "fresh" | "newStories" | "attached">> {
  const all = fetched.flatMap(({ source, items }) =>
    items.map((item) => ({ source, item, urlKey: canonicalUrl(item.link) }))
  );
  const known = await knownUrlKeys(Array.from(new Set(all.map((a) => a.urlKey))));
  const seen = new Set<string>();
  const fresh = all.filter((a) => {
    if (known.has(a.urlKey) || seen.has(a.urlKey)) return false;
    seen.add(a.urlKey);
    return true;
  });
  if (!fresh.length) return { newItems: 0, fresh: 0, newStories: 0, attached: 0 };

  const existing = await recentStoriesForMatching(now);
  const stories: WorkingStory[] = existing.map((s) => ({
    id: s.id,
    tokens: s.tokens ?? [],
    lane: s.lane as NewsRadarLane,
    publishers: s.publishers ?? [],
    isNew: false,
    dirty: false,
  }));
  const index = buildTokenIndex(stories);

  const rows: NewItemRow[] = [];
  let freshCount = 0;
  let newStories = 0;
  let attached = 0;

  // الأقدم أولًا: القصة تحمل عنوان أول من نشر
  fresh.sort((a, b) => (a.item.publishedAt?.getTime() ?? 0) - (b.item.publishedAt?.getTime() ?? 0));

  for (const { source, item, urlKey } of fresh) {
    const base = {
      sourceId: source.id,
      urlKey,
      link: item.link,
      title: item.title,
      description: item.description,
      publisher: item.publisher,
      publishedAt: item.publishedAt,
    };
    const freshness = freshnessStatus(item.publishedAt, now);
    if (freshness !== "fresh") {
      rows.push({ ...base, storyId: null, status: freshness });
      continue;
    }
    const verdict = classifyItem({
      title: item.title,
      description: item.description,
      publisher: item.publisher,
      link: item.link,
      sourceLane: source.lane as NewsRadarSourceLane,
    });
    if ("reject" in verdict) {
      rows.push({ ...base, storyId: null, status: verdict.reject });
      continue;
    }
    freshCount++;
    const tokens = eventTokens(item.title);
    const pubKey = publisherKey(item.publisher, item.link) || source.id;
    const matchId = findMatchingStory(tokens, stories, index);
    let story = matchId ? stories.find((s) => s.id === matchId) : undefined;

    if (story) {
      attached++;
      const merged = mergeLane(story.lane, verdict.lane);
      if (merged === "saudi" && story.lane !== "saudi") story.becameSaudi = true;
      story.lane = merged;
      if (!story.publishers.includes(pubKey)) story.publishers = [...story.publishers, pubKey];
      const before = story.tokens.length;
      story.tokens = Array.from(new Set([...story.tokens, ...tokens])).slice(0, 40);
      // الكلمات المضافة تدخل الفهرس فورًا، وإلا فاتت المطابقةَ مادةٌ ثالثة تشترك معها فقط
      addToTokenIndex(index, stories.indexOf(story), story.tokens.slice(before));
      story.dirty = true;
    } else {
      const id = await createStory({
        lane: verdict.lane,
        titleOriginal: item.title,
        linkOriginal: item.link,
        tokens,
        publishers: [pubKey],
        firstPublishedAt: item.publishedAt!,
      });
      story = { id, tokens, lane: verdict.lane, publishers: [pubKey], isNew: true, dirty: false };
      stories.push(story);
      addToTokenIndex(index, stories.length - 1, tokens);
      newStories++;
    }
    rows.push({ ...base, storyId: story.id, status: "fresh" });
  }

  for (const story of stories) {
    if (!story.dirty) continue;
    await attachToStory(
      story.id,
      { lane: story.lane, publishers: story.publishers, tokens: story.tokens, reanalyze: story.becameSaudi },
      now
    );
  }
  const inserted = await insertItems(rows);
  await bumpDaily({ fetched: inserted, fresh: freshCount, stories: newStories }, now);
  return { newItems: inserted, fresh: freshCount, newStories, attached };
}

export async function analyzePending(): Promise<Pick<NewsRadarCycleSummary, "analyzed" | "costUsd" | "capReached">> {
  const cap = dailyCostCapUsd();
  let analyzed = 0;
  let costUsd = 0;
  const pending = (await pendingStories(200)).filter((s) => shouldAnalyze(s.lane as NewsRadarLane, s.publisherCount));
  if (!pending.length) return { analyzed, costUsd, capReached: false };

  const items = await itemsForStories(pending.map((s) => s.id));
  const firstItem = new Map<string, (typeof items)[number]>();
  for (const it of items) if (it.storyId && !firstItem.has(it.storyId)) firstItem.set(it.storyId, it);

  const toInput = (s: (typeof pending)[number]): AnalysisInput => ({
    id: s.id,
    lane: s.lane,
    title: s.titleOriginal,
    description: firstItem.get(s.id)?.description ?? null,
    publishers: s.publishers ?? [],
    publishedAt: s.firstPublishedAt,
  });
  const saudi = pending.filter((s) => s.lane === "saudi").map(toInput);
  const others = pending.filter((s) => s.lane !== "saudi").map(toInput);
  const batches: { saudi: boolean; stories: AnalysisInput[] }[] = [];
  for (const [isSaudi, list] of [[true, saudi], [false, others]] as const) {
    for (let i = 0; i < list.length; i += NEWS_RADAR_DEFAULTS.batchSize) {
      batches.push({ saudi: isSaudi, stories: list.slice(i, i + NEWS_RADAR_DEFAULTS.batchSize) });
    }
  }

  for (const batch of batches.slice(0, MAX_ANALYZE_BATCHES_PER_CYCLE)) {
    const spent = (await getDaily()).costUsd;
    if (spent >= cap) return { analyzed, costUsd, capReached: true };
    if (!(await isNewsRadarEnabled())) break;
    try {
      const result = await analyzeBatch(batch.stories, batch.saudi);
      const perStory = result.analyses.length ? result.costUsd / result.analyses.length : 0;
      for (const a of result.analyses) {
        await saveAnalysis(a.id, {
          titleAr: a.titleAr,
          summaryAr: a.summaryAr,
          sentiment: a.sentiment,
          reasonAr: a.reasonAr,
          importance: a.importance,
          isOld: a.isOld,
          model: result.model,
          costUsd: perStory,
        });
      }
      analyzed += result.analyses.length;
      costUsd += result.costUsd;
      // تُسجَّل التكلفة حتى لو بُترت الاستجابة، ليبقى السقف اليومي صادقًا
      await bumpDaily({ analyzed: result.analyses.length, costUsd: result.costUsd });
      if (result.truncated) break;
    } catch (error) {
      console.error("[NewsRadar] analysis batch failed:", error instanceof Error ? error.message : error);
    }
  }
  return { analyzed, costUsd, capReached: false };
}

let lastCleanup = 0;

/** يُعاد عند وجود دورة جارية في نسخة أخرى أو في الطلب نفسه */
export const CYCLE_BUSY = "busy" as const;

/**
 * نقطة الدخول الوحيدة للدورة (الجدولة و«تشغيل الآن»): قفل استشاري في Postgres
 * يمنع دورتين متوازيتين عبر النسختين، فلا تُدفع تكلفة تحليل القصص نفسها مرتين.
 */
export async function runNewsRadarCycle(): Promise<NewsRadarCycleSummary | null | typeof CYCLE_BUSY> {
  const result = await withCycleLock(runCycleUnlocked);
  return result === LOCK_BUSY ? CYCLE_BUSY : result;
}

async function runCycleUnlocked(): Promise<NewsRadarCycleSummary | null> {
  if (!(await isNewsRadarEnabled())) return null;
  const due = await sourcesDue();
  const limit = pLimit(FETCH_CONCURRENCY);
  let fetchErrors = 0;
  const fetched = (
    await Promise.all(
      due.map((source) =>
        limit(async () => {
          const items = await fetchAndRecord(source);
          if (!items) fetchErrors++;
          return items ? { source, items } : null;
        })
      )
    )
  ).filter((x): x is { source: NewsRadarSourceRow; items: FetchedItem[] } => x !== null);

  const ingestSummary = await ingest(fetched);
  const analysis = await analyzePending();

  if (Date.now() - lastCleanup > 6 * 3_600_000) {
    lastCleanup = Date.now();
    await cleanupOld().catch((e) => console.error("[NewsRadar] cleanup failed:", e));
  }
  return { sources: due.length, fetchErrors, ...ingestSummary, ...analysis };
}
