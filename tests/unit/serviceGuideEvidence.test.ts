import { afterEach, describe, expect, it, vi } from "vitest";
import { getGuideEvidence, normalizeGuideText, validateSource, verifyGuideEvidence } from "../../server/services/serviceGuideEvidence";

const SOURCE = { url: "https://portal.ca.gov.sa/" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("verifyGuideEvidence", () => {
  it("normalizes invisible RTL marks and Arabic-Indic digits", () => {
    expect(normalizeGuideText("\u200fتبدأ\u200b في ١٤٤٦/٠٥\u061cهـ\u202a.")).toBe("تبدأ في 1446/05هـ.");
  });

  it("returns normalized complete visible sentence units", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
      `<main>مقدمة مباشرة. <p>تبدأ الخدمة في ١٤٤٦هـ؛ ثم تُراجع البيانات.</p>
        <p>فقرة ثانية لا تُضم إلى الأولى.</p><div hidden>نص مخفي.</div></main>`,
      { headers: { "content-type": "text/html" } },
    ));

    const result = await getGuideEvidence(SOURCE);

    expect(result.units).toEqual([
      "مقدمة مباشرة.",
      "تبدأ الخدمة في 1446هـ؛ ثم تُراجع البيانات.",
      "فقرة ثانية لا تُضم إلى الأولى.",
    ]);
    expect(result.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(result.checkedAt).toBeInstanceOf(Date);
  });

  it("rejects empty or malformed PDF responses instead of screening HTML error pages", async () => {
    const pdfSource = { url: "https://payslip.etimad.sa/docs/PubularQuestions.pdf#page=2" };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<html>not a PDF</html>", {
      headers: { "content-type": "application/pdf" },
    }));

    await expect(getGuideEvidence(pdfSource)).rejects.toThrow();
    expect(() => validateSource({ url: `${pdfSource.url}x` })).toThrow();
  });

  it("rejects a numeric-only claim even when the source has a matching number", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
      "<p>الدفعة رقم 7 متاحة للمستفيدين.</p>",
      { headers: { "content-type": "text/html" } },
    ));

    await expect(verifyGuideEvidence(SOURCE, ["7"])).rejects.toThrow();
  });

  it("checks each claim in visible text and returns a content digest", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
      `<!doctype html><html><body>
        <nav aria-hidden="true">هذا النص لا يثبت شيئًا</nav>
        <main><p>افتح صفحة الأهلية للاطلاع على نتيجة آخر دورة وتفاصيلها.</p>
        <p style="display:none">لا تعتمد على هذا النص المخفي</p></main>
      </body></html>`,
      { headers: { "content-type": "text/html" } },
    ));

    const result = await verifyGuideEvidence(SOURCE, [
      "افتح صفحة الأهلية للاطلاع على نتيجة آخر دورة وتفاصيلها.",
    ]);

    expect(fetchMock).toHaveBeenCalledWith(SOURCE.url, expect.objectContaining({ redirect: "error" }));
    expect(result.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(result.checkedAt).toBeInstanceOf(Date);
  });

  it("does not join paragraphs or accept a partial number or a negation-stripped claim", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(
      "<main><p>تبدأ الخدمة في يوم</p><p>27 من الشهر.</p><p>لا يشمل المواطنين في هذه الحالة.</p><p>يشمل المواطنين في حالة أخرى.</p></main>",
      { headers: { "content-type": "text/html" } },
    ));

    await expect(verifyGuideEvidence(SOURCE, ["تبدأ الخدمة في يوم 27 من الشهر."])).rejects.toThrow();
    await expect(verifyGuideEvidence(SOURCE, ["7"])).rejects.toThrow();
    await expect(verifyGuideEvidence(SOURCE, ["يشمل المواطنين"])).rejects.toThrow();
  });

  it("requires the complete sentence, including a trailing qualifier", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(
      "<main><p>يشمل المواطنين في حالة أخرى.</p></main>",
      { headers: { "content-type": "text/html" } },
    ));

    await expect(verifyGuideEvidence(SOURCE, ["يشمل المواطنين"])).rejects.toThrow();
    await expect(verifyGuideEvidence(SOURCE, ["يشمل المواطنين في حالة أخرى"])).resolves.toMatchObject({ digest: expect.any(String) });
  });

  it("rejects a non-HTTPS or unlisted source before making a request", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");

    await expect(verifyGuideEvidence({ url: "http://portal.ca.gov.sa/" }, ["نص"])).rejects.toThrow();
    await expect(verifyGuideEvidence({ url: "https://example.com/" }, ["نص"])).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects a body over the configured byte cap", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("<p>نص</p>", {
      headers: { "content-type": "text/html", "content-length": String(10 * 1024 * 1024) },
    }));

    await expect(verifyGuideEvidence(SOURCE, ["نص"])).rejects.toThrow();
  });

  it("stops contacting a failing host after three failed requests", async () => {
    const unavailable = { url: "https://www.moe.gov.sa/" };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
    for (let i = 0; i < 4; i++) await expect(verifyGuideEvidence(unavailable, ["النص"])).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
