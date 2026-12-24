import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildSelfThread,
  cleanTweetText,
  compareTweetIds,
  defaultPartLabel,
  mediaChipText,
  partsText,
  threadUpdateSchema,
  tweetsToParts,
  type SourceTweet,
} from "@shared/threadSeries";
import { collectThread, parseFxTweet, parseOfficialPayload } from "../../server/services/threadSeriesSource";
import { isAllowedMediaUrl } from "../../server/services/threadSeriesMedia";

const tweet = (id: string, replyToId: string | null, extra: Partial<SourceTweet> = {}): SourceTweet => ({
  id, replyToId, text: `نص ${id}`, authorHandle: "sabqorg", conversationId: "100", media: [], ...extra,
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("بناء السلسلة", () => {
  it("يرتب سلسلة الكاتب ويستبعد القراء وردوده عليهم", () => {
    const list = [
      tweet("103", "102"),
      tweet("101", "100"),
      tweet("104", "101", { authorHandle: "reader" }),
      tweet("105", "104"),
      tweet("100", null),
      tweet("102", "101", { authorHandle: "SabqOrg" }),
    ];
    expect(buildSelfThread(list, "100").map((t) => t.id)).toEqual(["100", "101", "102", "103"]);
    expect(buildSelfThread(list, "999")).toEqual([]);
  });

  it("يقارن المعرفات الأكبر من نطاق الأرقام الآمن", () => {
    expect(compareTweetIds("1999999999999999998", "1999999999999999999")).toBeLessThan(0);
    expect(compareTweetIds("999", "1000")).toBeLessThan(0);
  });

  it("ينظف النص ويسمي الجزء من أول كلماته", () => {
    expect(cleanTweetText("الصقر &amp; الشوط https://t.co/abc https://t.co/def")).toBe("الصقر & الشوط");
    expect(defaultPartLabel("1/ لحظة الانطلاق ثوانٍ معدودة، وخلفها رحلة", 1)).toBe("لحظة الانطلاق ثوانٍ");
    expect(defaultPartLabel("🔥🔥", 4)).toBe("الجزء 4");
  });

  it("كل وسيط جزء مستقل", () => {
    const image = { type: "image" as const, videoUrl: null, imageUrl: "https://pbs.twimg.com/a.jpg", durationMs: null, width: 1, height: 1 };
    const parts = tweetsToParts([tweet("100", null, { media: [image, image] }), tweet("101", "100")]);
    expect(parts.map((p) => [p.tweetId, p.mediaIndex, p.mediaType])).toEqual([["100", 0, "image"], ["100", 1, "image"], ["101", 0, "none"]]);
  });

  it("العدد بالعربية", () => {
    expect([1, 2, 7, 11, 103].map(partsText)).toEqual(["جزء واحد", "جزآن", "7 أجزاء", "11 جزءًا", "103 أجزاء"]);
    expect(mediaChipText({ videos: 0, images: 2, parts: 5 })).toBe("صورتان");
  });

  it("التعديل يرفض عنوانًا أو اسم جزء فارغًا", () => {
    expect(threadUpdateSchema.safeParse({ title: "  " }).success).toBe(false);
    expect(threadUpdateSchema.safeParse({ parts: [{ id: "a", label: "", text: "", hidden: false }] }).success).toBe(false);
    expect(threadUpdateSchema.safeParse({ onHome: false }).success).toBe(true);
  });
});

const official = (id: string, reply: string | null, more: object = {}) => ({
  id, author_id: "1", conversation_id: "100", text: `نص ${id}`,
  ...(reply ? { referenced_tweets: [{ type: "replied_to", id: reply }] } : {}), ...more,
});
const users = [{ id: "1", username: "sabqorg" }];

describe("قراءة إكس", () => {
  it("يختار أعلى MP4 والنص الطويل", () => {
    const [t] = parseOfficialPayload({
      data: official("100", null, { note_tweet: { text: "النص الكامل" }, attachments: { media_keys: ["7_1"] } }),
      includes: {
        users,
        media: [{
          media_key: "7_1", type: "video", duration_ms: 42000, width: 1280, height: 720, preview_image_url: "https://pbs.twimg.com/p.jpg",
          variants: [
            { content_type: "application/x-mpegURL", url: "https://video.twimg.com/a.m3u8" },
            { content_type: "video/mp4", bit_rate: 256000, url: "https://video.twimg.com/320x180/low.mp4" },
            { content_type: "video/mp4", bit_rate: 2176000, url: "https://video.twimg.com/1280x720/high.mp4" },
          ],
        }],
      },
    });
    expect(t.text).toBe("النص الكامل");
    expect(t.media[0]).toMatchObject({ type: "video", videoUrl: "https://video.twimg.com/1280x720/high.mp4", durationMs: 42000 });
  });

  it("FxTwitter: يقرأ ما ترد عليه التغريدة", () => {
    expect(parseFxTweet({ code: 200, tweet: { id: "101", text: "ن", author: { screen_name: "sabqorg" }, replying_to_status: "100" } }))
      .toMatchObject({ id: "101", replyToId: "100", media: [] });
    expect(parseFxTweet({ code: 404 })).toBeNull();
  });

  it("من تغريدة في الوسط يجمع السلسلة كلها عبر البحث في المحادثة", async () => {
    vi.stubEnv("X_API_BEARER_TOKEN", "test");
    const calls: URL[] = [];
    vi.stubGlobal("fetch", vi.fn(async (raw: string) => {
      const url = new URL(raw);
      calls.push(url);
      const data = url.pathname.endsWith("/tweets/101") ? official("101", "100")
        : url.pathname.endsWith("/tweets/100") ? official("100", null)
        : [official("102", "101"), official("101", "100")];
      return new Response(JSON.stringify({ data, includes: { users } }));
    }));
    const result = await collectThread("101");
    expect(result.complete).toBe(true);
    expect(result.tweets.map((t) => t.id)).toEqual(["100", "101", "102"]);
    const search = calls.find((u) => u.pathname.includes("/search/"))!;
    expect(search.pathname).toBe("/2/tweets/search/all");
    expect(search.searchParams.get("query")).toBe("conversation_id:100 from:sabqorg");
  });

  it("إذا رُفض البحث يصعد من التغريدة الملصقة ويقول إن السلسلة قد تنقص", async () => {
    vi.stubEnv("X_API_BEARER_TOKEN", "test");
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", vi.fn(async (raw: string) => {
      const path = new URL(raw).pathname;
      if (path.includes("/search/")) return new Response("forbidden", { status: 403 });
      const id = path.split("/").pop()!;
      const reply = { "103": "102", "102": "101", "101": "100" }[id] ?? null;
      return new Response(JSON.stringify({ data: official(id, reply), includes: { users } }));
    }));
    const result = await collectThread("103");
    expect(result.complete).toBe(false);
    expect(result.tweets.map((t) => t.id)).toEqual(["100", "101", "102", "103"]);
  });

  it("يفرق بين تغريدة غير موجودة وخدمة متعطلة", async () => {
    vi.stubEnv("X_API_BEARER_TOKEN", "");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
    await expect(collectThread("100")).rejects.toMatchObject({ code: "NOT_FOUND" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    await expect(collectThread("100")).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
});

describe("مصدر الملفات", () => {
  it("لا يفتح إلا مضيفي إكس عبر https", () => {
    expect(isAllowedMediaUrl("https://video.twimg.com/a.mp4", "video")).toBe(true);
    for (const url of [
      "http://video.twimg.com/a.mp4",
      "https://video.twimg.com.evil.test/a.mp4",
      "https://video.twimg.com@169.254.169.254/a.mp4",
      "https://video.twimg.com:8443/a.mp4",
      "https://pbs.twimg.com/a.jpg",
      "nonsense",
    ]) expect(isAllowedMediaUrl(url, "video"), url).toBe(false);
  });
});
