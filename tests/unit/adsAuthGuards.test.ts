import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { requireAdmin, requireAdvertiser } from "../../server/ads-routes";

vi.mock("../../server/db", () => ({ db: {} }));

function response() {
  const status = vi.fn().mockReturnThis();
  const json = vi.fn().mockReturnThis();
  return { status, json } as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
  };
}

function request(authenticated: Request["isAuthenticated"], role?: string) {
  return { isAuthenticated: authenticated, user: role ? { role } : undefined } as unknown as Request;
}

describe("ads authorization guards", () => {
  it.each([
    ["advertiser", requireAdvertiser],
    ["admin", requireAdmin],
  ])("returns 401 when %s guard has no isAuthenticated function", (_name, guard) => {
    const res = response();
    const next = vi.fn();

    guard({ user: { role: "admin" } } as unknown as Request, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ["advertiser", requireAdvertiser],
    ["admin", requireAdmin],
  ])("returns 401 when %s guard receives false authentication", (_name, guard) => {
    const res = response();
    const next = vi.fn();

    guard(request(() => false, "admin"), res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 403 for an authenticated role not allowed by either guard", () => {
    for (const guard of [requireAdvertiser, requireAdmin]) {
      const res = response();
      const next = vi.fn();

      guard(request(() => true, "viewer"), res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    }
  });

  it.each([
    ["advertiser", requireAdvertiser, "advertiser"],
    ["admin", requireAdmin, "admin"],
  ])("passes an authenticated %s role", (_name, guard, role) => {
    const res = response();
    const next = vi.fn();

    guard(request(() => true, role), res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });
});
