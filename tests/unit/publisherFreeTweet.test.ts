import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/services/email", () => ({ sendEmailNotification: vi.fn() }));
vi.mock("../../server/services/editorialNotifications", () => ({ notifyAuthorOfSocialPostStatus: vi.fn() }));
vi.mock("../../server/services/socialPublishing/suggestService", () => ({ suggestSocialPostForArticle: vi.fn() }));
vi.mock("../../server/services/publisherPortalService", () => ({
  listPublisherMembers: vi.fn(),
  notifyAdmins: vi.fn(),
  notifyPublisherMembers: vi.fn(),
}));
import {
  agencyFreeTweetMode,
  freeTweetMediaFields,
  normalizeFreeTweetLink,
} from "../../server/services/publisherFreeTweetService";
import { agencySocialNoticePayload } from "../../server/services/publisherSocialService";

describe("agency free tweet rules", () => {
  it("is closed unless Sabq opened it for the agency", () => {
    expect(agencyFreeTweetMode({ freeTweetMode: "off" })).toBe("off");
    expect(agencyFreeTweetMode({ freeTweetMode: "" })).toBe("off");
    expect(agencyFreeTweetMode({ freeTweetMode: "approval" })).toBe("approval");
    expect(agencyFreeTweetMode({ freeTweetMode: "direct" })).toBe("direct");
  });

  it("accepts only http(s) links and treats an empty field as no link", () => {
    expect(normalizeFreeTweetLink("")).toBeNull();
    expect(normalizeFreeTweetLink("  ")).toBeNull();
    expect(normalizeFreeTweetLink(null)).toBeNull();
    expect(normalizeFreeTweetLink(" https://example.com/a ")).toBe("https://example.com/a");
    expect(() => normalizeFreeTweetLink("javascript:alert(1)")).toThrow();
    expect(() => normalizeFreeTweetLink("example.com")).toThrow();
  });

  it("maps the media choice onto the social post fields", () => {
    expect(freeTweetMediaFields("none", ["a.jpg"])).toEqual({ mediaKind: "none", mediaUrls: [] });
    expect(freeTweetMediaFields("images", [" a.jpg ", ""])).toEqual({ mediaKind: "image", mediaUrls: ["a.jpg"] });
    expect(freeTweetMediaFields("video", ["v.mp4"])).toEqual({ mediaKind: "video", mediaUrls: ["v.mp4"] });
  });

  it("tells the agency about a free tweet with its text, and a story tweet with the story title", () => {
    const post = { text: "شكرًا لكل من حضر ورشة صحافة البيانات", scheduledAt: null };
    expect(agencySocialNoticePayload(post, null, "social_published", null)).toMatchObject({
      title: "نُشرت تغريدتكم المفردة على X",
      body: "«شكرًا لكل من حضر ورشة صحافة البيانات»",
    });
    expect(agencySocialNoticePayload(post, "عنوان الخبر", "social_published", null)).toMatchObject({
      title: "نُشرت تغريدة خبركم على X",
      body: "«عنوان الخبر»",
    });
    expect(agencySocialNoticePayload(post, null, "social_rejected", "صياغة تسويقية")).toMatchObject({
      title: "اعتذر فريق سبق عن تغريدتكم المفردة",
      body: "«شكرًا لكل من حضر ورشة صحافة البيانات» · صياغة تسويقية",
    });
  });
});
