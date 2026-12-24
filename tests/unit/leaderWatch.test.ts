import { describe, expect, it } from "vitest";
import { classifySample, decide, MIN_VALID_SAMPLES, watch } from "../../scripts/ci/leader-watch.mjs";

const followers = (n: number) => Array<"follower">(n).fill("follower");

describe("مراقب القيادة", () => {
  it("قائد واحد بين ردود النسخ التابعة يكفي", () => {
    expect(decide([...followers(20), "leader"])).toBe("ok");
  });

  it("لا قائد في عدد كافٍ من الردود = المهام متوقفة", () => {
    expect(decide(followers(MIN_VALID_SAMPLES))).toBe("no-leader");
  });

  it("ردود سليمة قليلة لا تكفي لإعلان غياب القائد", () => {
    expect(decide([...followers(MIN_VALID_SAMPLES - 1), "invalid", "invalid"])).toBe("unreachable");
    expect(decide(["invalid"])).toBe("unreachable");
  });

  it("خادم يقلع أو رد بلا حقل leader ليس دليلًا على غياب القائد", () => {
    expect(classifySample(503, { status: "starting" })).toBe("invalid");
    expect(classifySample(200, { status: "ok" })).toBe("invalid");
    expect(classifySample(200, { leader: false })).toBe("follower");
    expect(classifySample(200, { leader: true })).toBe("leader");
  });

  it("يتجاوز فجوة النشر: يستمر في السؤال ثم يتوقف عند أول قائد", async () => {
    const replies = ["invalid", "follower", "follower", "leader", "follower"] as const;
    let calls = 0;
    const result = await watch({ url: "", windowMs: 1_000, intervalMs: 1, read: async () => replies[calls++] });
    expect(result).toEqual({ state: "ok", samples: ["invalid", "follower", "follower", "leader"] });
  });
});
