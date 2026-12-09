import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {} }));

import {
  hidePublisherFromPublicPassport,
  omitPublicArticlePublisher,
  type PassportResponse,
} from "../../server/services/articlePassportService";

const agency = {
  id: "100b9402-42dc-4cb9-8410-ca5b48940c11",
  agencyName: "وكالة إعلام العربية",
  agencyNameEn: "PR Arabia",
  logoUrl: "https://example.com/logo.png",
};

function passport(overrides: Partial<PassportResponse> = {}): PassportResponse {
  return {
    language: "ar",
    viewer: { isStaff: false },
    article: { isPublisherNews: true },
    source: {
      channel: "publisher",
      rawSource: "manual",
      sourceUrl: null,
      inbound: null,
      additionalLinks: [],
    },
    people: {
      author: null,
      submitter: null,
      reporter: null,
      reviewer: null,
      verifier: null,
      publisherApprover: null,
    },
    publisher: agency,
    timeline: [],
    ...overrides,
  } as unknown as PassportResponse;
}

describe("hidePublisherFromPublicPassport", () => {
  it("strips the publisher object and the ناشر inbound channel for the public", () => {
    const out = hidePublisherFromPublicPassport(passport(), false);
    expect(out.publisher).toBeNull();
    expect(out.source.channel).toBe("manual");
    expect(JSON.stringify(out)).not.toContain("وكالة إعلام العربية");
    expect(JSON.stringify(out)).not.toContain(agency.id);
  });

  it("falls back to external when the only intake signal is a source URL", () => {
    const out = hidePublisherFromPublicPassport(
      passport({
        source: {
          channel: "publisher",
          rawSource: null,
          sourceUrl: "https://example.com/release",
          inbound: null,
          additionalLinks: [],
        },
      } as Partial<PassportResponse>),
      false,
    );
    expect(out.publisher).toBeNull();
    expect(out.source.channel).toBe("external");
  });

  it("leaves staff passports unchanged, including the agency name", () => {
    const input = passport();
    const out = hidePublisherFromPublicPassport(input, true);
    expect(out.publisher).toEqual(agency);
    expect(out.source.channel).toBe("publisher");
  });
});

describe("omitPublicArticlePublisher", () => {
  it("removes publisher from a public article payload and keeps the byline fields", () => {
    const article = {
      id: "a1",
      englishSlug: "b8wrxhs",
      isPublisherNews: true,
      publisherId: agency.id,
      publisher: agency,
      author: { firstName: "صحيفة", lastName: "سبق" },
    };
    const out = omitPublicArticlePublisher(article);
    expect(out).not.toHaveProperty("publisher");
    expect(out.author).toEqual({ firstName: "صحيفة", lastName: "سبق" });
    expect(out.publisherId).toBe(agency.id);
    expect(out.isPublisherNews).toBe(true);
  });

  it("is a no-op when publisher is already absent or the value is nullish", () => {
    expect(omitPublicArticlePublisher(undefined)).toBeUndefined();
    expect(omitPublicArticlePublisher(null)).toBeNull();
    const bare = { id: "a1", title: "x" };
    expect(omitPublicArticlePublisher(bare)).toBe(bare);
  });
});
