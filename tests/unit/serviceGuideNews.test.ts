import { describe, expect, it } from "vitest";
import { decidePublish } from "../../server/services/publishGateRules";

describe("service news approval", () => {
  const gate = { allowed: true, code: "NO_PUBLISHER", publisher: null };
  const input = { gate, nextStatus: "published", permissions: ["service_guides.publish_news"] };
  const scoped = { ...input, serviceGuideNews: true } as const;
  it("does not authorize regular articles or scheduling", () => {
    expect(decidePublish(input)?.httpStatus).toBe(403);
    expect(decidePublish(scoped)).toBeNull();
    expect(decidePublish({ ...scoped, nextStatus: "scheduled" })?.httpStatus).toBe(403);
  });
  it("requires the specific permission and rejects a personal denial or agency", () => {
    expect(decidePublish({ ...scoped, permissions: ["articles.publish"] })?.httpStatus).toBe(403);
    for (const code of ["articles.publish", "service_guides.publish_news"]) {
      expect(decidePublish({ ...scoped, deniedPermissionCodes: [code] })?.httpStatus).toBe(403);
    }
    expect(decidePublish({ ...scoped, gate: { ...gate, publisher: { autoPublish: true } } })?.httpStatus).toBe(403);
  });
});
