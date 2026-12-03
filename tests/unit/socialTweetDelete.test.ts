import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/services/staffDeskEventsService", () => ({
  recordTweetDraftEvent: vi.fn(async () => undefined),
  recordTweetScheduledEvent: vi.fn(async () => undefined),
  recordTweetPublishedEvent: vi.fn(async () => undefined),
}));

import {
  deletePublishedPublerPost,
  findPublerRowForDelete,
} from "../../server/services/socialPublishing/publerApiClient";
import { toEditorTweetStatus } from "../../server/services/socialPublishing/editorTweetService";
import { SocialProviderError } from "../../server/services/socialPublishing/types";
import { botDeskTweetDeleteSchema } from "../../shared/botDesk";
import type { SocialPost } from "../../shared/schema";

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const TEXT = "الأرصاد: أمطار رعدية على 7 مناطق حتى الجمعة، ودعوة لتجنب مجاري السيول";
const row = (over: Record<string, unknown> = {}) => ({
  id: "pub-1",
  account_id: "acc-1",
  text: TEXT,
  post_link: "https://x.com/sabqorg/status/111",
  ...over,
});

describe("findPublerRowForDelete", () => {
  it("بمعرف التغريدة: يطابق post_link تماماً ولا يكتفي بالنص", () => {
    const rows = [row({ id: "pub-0", post_link: "https://x.com/sabqorg/status/999" }), row()];
    expect(findPublerRowForDelete(rows, { tweetId: "111", text: TEXT, accountId: "acc-1" })).toEqual({ id: "pub-1" });
    expect(findPublerRowForDelete(rows, { tweetId: "222", text: TEXT, accountId: "acc-1" }).id).toBeNull();
  });

  it("يتجاهل صفوف حساب آخر", () => {
    const rows = [row({ account_id: "other" })];
    expect(findPublerRowForDelete(rows, { tweetId: "111", text: TEXT, accountId: "acc-1" }).id).toBeNull();
  });

  it("بلا معرف تغريدة: النص يكفي إن طابق صفاً واحداً، والغموض يُرفض", () => {
    expect(findPublerRowForDelete([row({ post_link: null })], { tweetId: null, text: TEXT })).toEqual({ id: "pub-1" });
    const two = [row({ id: "a", post_link: null }), row({ id: "b", post_link: null })];
    expect(findPublerRowForDelete(two, { tweetId: null, text: TEXT })).toEqual({ id: null, ambiguous: true });
  });

  it("بلا معرف تغريدة: لا يقبل تشابه المقدمة ولا رابط الخبر وحده", () => {
    const update = row({ post_link: null, text: `${TEXT} — تحديث: الدفاع المدني يرفع التحذير` });
    expect(findPublerRowForDelete([update], { tweetId: null, text: TEXT }).id).toBeNull();
    const link = "https://sabq.org/s/abc";
    const sameLink = row({ post_link: null, text: `خبر آخر تماماً عن الطقس ${link}` });
    expect(findPublerRowForDelete([sameLink], { tweetId: null, text: `${TEXT} ${link}`, linkUrl: link }).id).toBeNull();
    const exact = row({ post_link: null, text: `${TEXT}\n${link}` });
    expect(findPublerRowForDelete([exact], { tweetId: null, text: `${TEXT} ${link}`, linkUrl: link })).toEqual({ id: "pub-1" });
  });
});

describe("deletePublishedPublerPost", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const input = {
    externalPostId: "111",
    externalPostUrl: "https://x.com/sabqorg/status/111",
    text: TEXT,
    linkUrl: null,
    publishedAt: new Date("2026-12-03T12:00:00Z"),
  };

  it("يجد الصف ثم يستدعي destroy_single وينتظر المهمة", async () => {
    vi.stubEnv("PUBLER_API_KEY", "k");
    vi.stubEnv("PUBLER_WORKSPACE_ID", "w");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { posts: [row()] }))
      .mockResolvedValueOnce(jsonResponse(200, { job_id: "job-9" }))
      .mockResolvedValueOnce(jsonResponse(200, { data: { status: "complete", result: { payload: {} } } }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(deletePublishedPublerPost("acc-1", input, { pollOptions: { intervalMs: 0 } })).resolves.toEqual({
      publerPostId: "pub-1",
      jobId: "job-9",
    });
    const [deleteUrl, deleteInit] = fetchMock.mock.calls[1];
    expect(String(deleteUrl)).toBe("https://app.publer.com/api/v1/posts/pub-1/destroy_single");
    expect(deleteInit.method).toBe("DELETE");
    expect(String(fetchMock.mock.calls[2][0])).toContain("/job_status/job-9");
  });

  it("صف بحالة published_deleted (محاولة سابقة) = محذوفة بلا استدعاء حذف", async () => {
    vi.stubEnv("PUBLER_API_KEY", "k");
    vi.stubEnv("PUBLER_WORKSPACE_ID", "w");
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes("state=published_deleted")) return jsonResponse(200, { posts: [row()] });
      return jsonResponse(200, { posts: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(deletePublishedPublerPost("acc-1", input)).resolves.toEqual({ publerPostId: "pub-1", jobId: "" });
    expect(fetchMock.mock.calls.every(([, init]) => (init as RequestInit).method === "GET")).toBe(true);
  });

  it("بلا معرف تغريدة: نصان متطابقان في صفحتين = غموض بلا حذف", async () => {
    vi.stubEnv("PUBLER_API_KEY", "k");
    vi.stubEnv("PUBLER_WORKSPACE_ID", "w");
    const fetchMock = vi.fn(async (url: string) => {
      const u = String(url);
      if (u.includes("state=published&")) {
        if (u.endsWith("page=0")) return jsonResponse(200, { posts: [row({ id: "a", post_link: null })] });
        if (u.endsWith("page=1")) return jsonResponse(200, { posts: [row({ id: "b", post_link: null })] });
      }
      return jsonResponse(200, { posts: [] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const noId = { ...input, externalPostId: "publer:job-1", externalPostUrl: null };
    await expect(deletePublishedPublerPost("acc-1", noId)).rejects.toThrow(/أكثر من تغريدة/);
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit).method === "DELETE")).toBe(false);
  });

  it("لا صف مطابق = خطأ واضح بلا حذف", async () => {
    vi.stubEnv("PUBLER_API_KEY", "k");
    vi.stubEnv("PUBLER_WORKSPACE_ID", "w");
    const fetchMock = vi.fn(async () => jsonResponse(200, { posts: [] }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(deletePublishedPublerPost("acc-1", input)).rejects.toBeInstanceOf(SocialProviderError);
    expect(fetchMock.mock.calls.some(([, init]) => (init as RequestInit).method === "DELETE")).toBe(false);
  });
});

describe("حالة التغريدة المحذوفة لصاحبها", () => {
  it("deleted تظهر بسببها ووقتها", () => {
    const post = {
      id: "p1",
      articleId: null,
      status: "deleted",
      text: TEXT,
      lastError: "معلومة خاطئة",
      updatedAt: new Date("2026-12-03T12:43:00Z"),
      publishedAt: new Date("2026-12-03T12:31:00Z"),
      externalPostUrl: "https://x.com/sabqorg/status/111",
      scheduledAt: null,
      requestedAt: null,
      canceledByUserId: "u1",
      createdByUserId: "u1",
    } as unknown as SocialPost;
    expect(toEditorTweetStatus(post)).toMatchObject({
      state: "deleted",
      reason: "معلومة خاطئة",
      deletedAt: "2026-12-03T12:43:00.000Z",
    });
  });

  it("مخطط الحذف: سبب اختياري حتى 300 حرف ولا حقول أخرى", () => {
    expect(botDeskTweetDeleteSchema.parse({})).toEqual({});
    expect(botDeskTweetDeleteSchema.safeParse({ reason: "x".repeat(301) }).success).toBe(false);
    expect(botDeskTweetDeleteSchema.safeParse({ force: true }).success).toBe(false);
  });
});
