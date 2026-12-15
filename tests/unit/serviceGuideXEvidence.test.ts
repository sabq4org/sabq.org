import { afterEach, describe, expect, it, vi } from "vitest";
import { readDeskPost } from "../../server/services/serviceGuideXEvidence";

const id = "2131984830195724414";

function payload(overrides: Record<string, unknown> = {}) {
  return {
    url: `https://x.com/Citizen_care/status/${id}`,
    author_name: "خدمة المستفيدين",
    author_url: "https://x.com/Citizen_care",
    provider_name: "X",
    type: "rich",
    html: `<blockquote class="twitter-tweet"><p lang="ar" dir="rtl">أهلاً بك<br>راجع حالة الدفعة.</p><a href="https://x.com/Citizen_care/status/${id}?ref_src=twsrc%5Etfw">December 13, 2026</a></blockquote>`,
    ...overrides,
  };
}

function mockPayload(value: unknown) {
  return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(value), {
    headers: { "content-type": "application/json" },
  }));
}

afterEach(() => vi.restoreAllMocks());

describe("readDeskPost", () => {
  it("reads the complete paragraph and preserves the canonical handle case", async () => {
    const fetchMock = mockPayload(payload());
    await expect(readDeskPost("@citizen_care", id)).resolves.toEqual({
      text: "أهلاً بك راجع حالة الدفعة.",
      url: `https://x.com/Citizen_care/status/${id}`,
    });
    expect(fetchMock).toHaveBeenCalledWith(
      `https://publish.x.com/oembed?url=${encodeURIComponent(`https://x.com/Citizen_care/status/${id}`)}&omit_script=true`,
      expect.objectContaining({ redirect: "error" }),
    );
  });

  it.each(["other_account", "@citizen-care"]) ("rejects unapproved account %s", async (handle) => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    await expect(readDeskPost(handle, id)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts the other approved handles only with their canonical author URL", async () => {
    mockPayload(payload({
      url: `https://x.com/HRSD_Care/status/${id}`,
      author_url: "https://x.com/HRSD_Care",
      html: `<blockquote class="twitter-tweet"><p>راجع حالة الطلب.</p><a href="https://x.com/HRSD_Care/status/${id}">status</a></blockquote>`,
    }));
    await expect(readDeskPost("HRSD_Care", id)).resolves.toMatchObject({
      url: `https://x.com/HRSD_Care/status/${id}`,
    });
  });

  it.each([
    { provider_name: "Twitter" },
    { author_url: "https://x.com/other" },
    { url: `https://x.com/Citizen_care/status/999999999999999` },
    { html: `<blockquote class="twitter-tweet"><p>نص بلا إحالة</p></blockquote>` },
  ])("rejects an oEmbed identity mismatch", async (change) => {
    mockPayload(payload(change));
    await expect(readDeskPost("Citizen_care", id)).rejects.toThrow();
  });

  it.each([
    "راجع https://sabq.org/faq",
    "تواصل مع @another_account",
    "رقم الطلب 12345678901",
  ])("rejects links, mentions, and personal identifiers in post text: %s", async (text) => {
    mockPayload(payload({ html: `<blockquote class="twitter-tweet"><p>${text}</p><a href="https://x.com/Citizen_care/status/${id}">status</a></blockquote>` }));
    await expect(readDeskPost("Citizen_care", id)).rejects.toThrow();
  });

  it("keeps only an opaque token for an exact X short link", async () => {
    const link = "https://t.co/abcdefgh12";
    mockPayload(payload({ html: `<blockquote class="twitter-tweet"><p>راجع الدليل الرسمي عبر الرابط <a href="${link}">${link}</a></p><a href="https://x.com/Citizen_care/status/${id}">status</a></blockquote>` }));
    const post = await readDeskPost("Citizen_care", id);
    expect(post.text).toContain("[tco:abcdefgh12]");
    expect(post.text).not.toContain(link);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("rejects media and links embedded inside the paragraph", async () => {
    mockPayload(payload({ html: `<blockquote class="twitter-tweet"><p>نص <a href="https://t.co/a">رابط</a><img src="https://x.com/a.jpg"></p><a href="https://x.com/Citizen_care/status/${id}">status</a></blockquote>` }));
    await expect(readDeskPost("Citizen_care", id)).rejects.toThrow();
  });

  it("rejects an oversized response and never follows a redirect", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("x".repeat(600 * 1024), {
      headers: { "content-type": "application/json", "content-length": String(600 * 1024) },
    }));
    await expect(readDeskPost("Citizen_care", id)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("publish.x.com/oembed"), expect.objectContaining({ redirect: "error" }));
  });
});
