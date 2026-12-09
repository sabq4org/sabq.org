import { describe, expect, it } from "vitest";
import {
  isEditorialPushTarget,
  normalizeEditorialPushTarget,
  resolveEditorialPushRoutes,
} from "../../shared/editorialSupervisorPush";

describe("resolveEditorialPushRoutes", () => {
  it("auto sends to Desk when installed, otherwise to the Sabq app (no duplicate)", () => {
    expect(resolveEditorialPushRoutes("auto", true)).toEqual({ reader: false, desk: true });
    expect(resolveEditorialPushRoutes("auto", false)).toEqual({ reader: true, desk: true });
  });
  it("honours an explicit choice regardless of Desk", () => {
    expect(resolveEditorialPushRoutes("reader", true)).toEqual({ reader: true, desk: false });
    expect(resolveEditorialPushRoutes("desk", false)).toEqual({ reader: false, desk: true });
    expect(resolveEditorialPushRoutes("both", true)).toEqual({ reader: true, desk: true });
  });
});

describe("push target values", () => {
  it("accepts only known targets", () => {
    expect(isEditorialPushTarget("both")).toBe(true);
    expect(isEditorialPushTarget("email")).toBe(false);
    expect(isEditorialPushTarget(undefined)).toBe(false);
  });
  it("normalizes stored rows to auto when missing or broken", () => {
    expect(normalizeEditorialPushTarget({ target: "reader" })).toBe("reader");
    expect(normalizeEditorialPushTarget({ target: "x" })).toBe("auto");
    expect(normalizeEditorialPushTarget(null)).toBe("auto");
    expect(normalizeEditorialPushTarget("desk")).toBe("desk");
  });
});
