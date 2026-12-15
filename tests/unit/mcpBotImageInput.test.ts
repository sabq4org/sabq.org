import { afterEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { botDraftImageInput } from "../../server/services/mcp/botDraftImageInput";

function context(body: unknown) {
  const req = { path: "/images/from-url", body } as Request;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
  const next = vi.fn();
  return { req, res, next };
}
afterEach(() => vi.restoreAllMocks());
describe("JSON image URL input", () => {
  it("rejects private and untrusted URLs before fetching", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    for (const url of ["http://127.0.0.1/a", "https://169.254.169.254/a", "https://untrusted.invalid/a"]) {
      const { req, res, next } = context({ url });
      await botDraftImageInput(req, res, next);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(next).not.toHaveBeenCalled();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("disallows redirects, caps streamed bytes and passes the image to the shared handler", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new globalThis.Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }));
    const { req, next } = context({ url: "https://media.sabq.org/a.jpg" });
    await botDraftImageInput(req, {} as Response, next);
    expect(fetchMock).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ redirect: "error", signal: expect.any(AbortSignal) }));
    expect(req.file).toMatchObject({ buffer: Buffer.from([1, 2, 3]), mimetype: "image/jpeg" });
    expect(next).toHaveBeenCalledOnce();
    fetchMock.mockResolvedValueOnce(new globalThis.Response(new Uint8Array(10 * 1024 * 1024 + 1), { headers: { "content-type": "image/jpeg" } }));
    const large = context({ url: "https://media.sabq.org/a.jpg" });
    await botDraftImageInput(large.req, large.res, large.next);
    expect(large.res.status).toHaveBeenCalledWith(400);
    expect(large.next).not.toHaveBeenCalled();
  });
});
