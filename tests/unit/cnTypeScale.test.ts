import { describe, expect, it } from "vitest";
import { cn } from "../../client/src/lib/utils";

// text-caption و text-meta أحجام خط مخصّصة (tailwind.config.ts)؛ يجب ألا يحذفها cn
// ولا أن تحذف لون النص عند الدمج.
describe("cn with custom font sizes", () => {
  it("keeps the text colour next to text-caption", () => {
    expect(cn("text-xs text-primary-foreground", "text-caption")).toBe("text-primary-foreground text-caption");
  });
  it("keeps text-caption next to a later text colour", () => {
    expect(cn("text-xs text-caption", "text-black")).toBe("text-caption text-black");
  });
  it("treats text-meta as a size that replaces text-sm", () => {
    expect(cn("text-sm text-muted-foreground", "text-meta")).toBe("text-muted-foreground text-meta");
  });
});
