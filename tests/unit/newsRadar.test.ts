import { describe, expect, it } from "vitest";
import {
  addToTokenIndex,
  buildTokenIndex,
  canonicalUrl,
  classifyItem,
  eventTokens,
  findMatchingStory,
  freshnessStatus,
  isSameEvent,
  isSaudiOutlet,
  isSourceStale,
  mergeLane,
  parseNewsRadarAnalysis,
  publisherKey,
  shouldAnalyze,
  stripTitleSuffix,
} from "@shared/newsRadar";

const now = new Date("2026-12-02T12:00:00Z");
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

describe("canonicalUrl", () => {
  it("drops tracking params, www, hash and trailing slash", () => {
    expect(canonicalUrl("https://www.bbc.co.uk/news/world-123/?utm_source=rss&at_medium=x#top")).toBe(
      "https://bbc.co.uk/news/world-123"
    );
  });
  it("keeps meaningful query params", () => {
    expect(canonicalUrl("https://example.com/a?id=5&utm_campaign=z")).toBe("https://example.com/a?id=5");
  });
});

describe("freshness — the old radar accepted undated and 48h-old items", () => {
  it("rejects items with no date", () => {
    expect(freshnessStatus(null, now)).toBe("no_date");
  });
  it("accepts items inside 24h and rejects older", () => {
    expect(freshnessStatus(hoursAgo(23), now)).toBe("fresh");
    expect(freshnessStatus(hoursAgo(25), now)).toBe("stale");
  });
  it("treats far-future dates as untrustworthy", () => {
    expect(freshnessStatus(new Date(now.getTime() + 3 * 3_600_000), now)).toBe("no_date");
    expect(freshnessStatus(new Date(now.getTime() + 10 * 60_000), now)).toBe("fresh");
  });
  it("flags a feed whose newest item is days old (Arab News case)", () => {
    expect(isSourceStale(new Date("2026-10-26T20:43:42Z"), now)).toBe(true);
    expect(isSourceStale(hoursAgo(5), now)).toBe(false);
  });
});

describe("duplicate detection — same event, different outlets", () => {
  const titles = [
    "Saudi PIF-backed firm signs AI data-centre deal with US chipmaker - Reuters",
    "Saudi PIF-backed firm signs AI data center deal with US chipmaker",
    "Saudi Arabia's PIF-backed company signs data-centre deal with American chipmaker",
  ];

  it("strips the Google News publisher suffix", () => {
    expect(stripTitleSuffix(titles[0], "Reuters")).toBe("Saudi PIF-backed firm signs AI data-centre deal with US chipmaker");
  });

  it("matches rewordings of the same event", () => {
    const a = eventTokens(stripTitleSuffix(titles[0], "Reuters"));
    expect(isSameEvent(a, eventTokens(titles[1]))).toBe(true);
    expect(isSameEvent(a, eventTokens(titles[2]))).toBe(true);
  });

  it("does not merge different Saudi stories just because they say Saudi Arabia", () => {
    const a = eventTokens("Saudi Arabia hosts Gaza ceasefire talks in Riyadh");
    const b = eventTokens("Saudi Arabia announces new tourism visa rules");
    expect(isSameEvent(a, b)).toBe(false);
  });

  it("findMatchingStory picks the matching story through the token index", () => {
    const candidates = [
      { id: "s1", tokens: eventTokens("Houthis claim drone attack on vessel in the Red Sea") },
      { id: "s2", tokens: eventTokens("OPEC+ keeps output steady as Riyadh signals patience") },
    ];
    const index = buildTokenIndex(candidates);
    expect(findMatchingStory(eventTokens("OPEC+ keeps oil output steady, Riyadh signals patience on prices"), candidates, index)).toBe("s2");
    expect(findMatchingStory(eventTokens("Magnitude 7.1 earthquake strikes off Japan"), candidates, index)).toBeNull();
  });

  it("finds a story through tokens added after it was created", () => {
    const story = { id: "s1", tokens: eventTokens("Riyadh hosts Gaza ceasefire talks") };
    const candidates = [story];
    const index = buildTokenIndex(candidates);
    // مادة ثانية تضيف كلمات جديدة للقصة
    const extra = eventTokens("Hamas Israel delegations arrive Riyadh ceasefire talks");
    const before = story.tokens.length;
    story.tokens = Array.from(new Set([...story.tokens, ...extra]));
    const third = eventTokens("Hamas Israel delegations arrive for talks");
    expect(findMatchingStory(third, candidates, index)).toBeNull(); // الفهرس القديم يفوتها
    addToTokenIndex(index, 0, story.tokens.slice(before));
    expect(findMatchingStory(third, candidates, index)).toBe("s1");
  });

  it("counts Reuters once whether named or by domain", () => {
    expect(publisherKey("Reuters")).toBe(publisherKey(null, "https://www.reuters.com/world/x"));
  });
});

describe("lanes", () => {
  it("routes Saudi mentions from foreign outlets to the Saudi lane", () => {
    expect(classifyItem({ title: "Riyadh Season draws record crowds", link: "https://bbc.com/x", publisher: "BBC", sourceLane: "world" })).toEqual({ lane: "saudi" });
  });
  it("excludes Saudi and Saudi-owned outlets", () => {
    expect(isSaudiOutlet("Arab News", "https://www.arabnews.com/node/1")).toBe(true);
    expect(isSaudiOutlet(null, "https://www.spa.gov.sa/123")).toBe(true);
    expect(classifyItem({ title: "Saudi minister meets envoy", link: "https://www.arabnews.com/n", publisher: "Arab News", sourceLane: "google_saudi" })).toEqual({ reject: "saudi_outlet" });
  });
  it("drops non-Saudi results from the Google Saudi search", () => {
    expect(classifyItem({ title: "Stocks rise in Tokyo", link: "https://news.google.com/x", publisher: "CNBC", sourceLane: "google_saudi" })).toEqual({ reject: "off_topic" });
  });
  it("detects region topics from world feeds", () => {
    expect(classifyItem({ title: "Houthis claim attack in Red Sea", link: "https://bbc.com/y", publisher: "BBC", sourceLane: "world" })).toEqual({ lane: "region" });
  });
  it("Saudi wins when stories merge", () => {
    expect(mergeLane("world", "saudi")).toBe("saudi");
    expect(mergeLane("saudi", "region")).toBe("saudi");
  });
  it("world news needs 3 independent publishers before paying for analysis", () => {
    expect(shouldAnalyze("world", 2)).toBe(false);
    expect(shouldAnalyze("world", 3)).toBe(true);
    expect(shouldAnalyze("saudi", 1)).toBe(true);
    expect(shouldAnalyze("sport", 1)).toBe(false);
  });
});

describe("parseNewsRadarAnalysis", () => {
  it("parses fenced JSON and clamps values", () => {
    const raw = '```json\n{"items":[{"id":"a","titleAr":"عنوان","summaryAr":"نبذة","sentiment":"NEGATIVE","reasonAr":"انتقاد","importance":140,"isOld":false},{"id":"b","titleAr":""}]}\n```';
    const out = parseNewsRadarAnalysis(raw, true);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: "a", sentiment: "negative", importance: 100 });
  });
  it("defaults missing sentiment to neutral for the Saudi lane only", () => {
    const raw = '{"items":[{"id":"a","titleAr":"x","importance":50}]}';
    expect(parseNewsRadarAnalysis(raw, true)[0].sentiment).toBe("neutral");
    expect(parseNewsRadarAnalysis(raw, false)[0].sentiment).toBeNull();
  });
});
