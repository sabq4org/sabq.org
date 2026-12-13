import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { presentMawaeed } from "@shared/mawaeed/present";
import type { OccurrenceRecord, SeriesRecord } from "@shared/mawaeed/model";

vi.mock("../../server/services/serviceGuideCoverage", () => ({
  withGuideCoverage: (model: unknown) => model,
}));

vi.mock("../../server/services/serviceGuideStore", () => ({
  loadGuideEntries: mocks.loadGuideEntries,
}));

const mocks = vi.hoisted(() => ({
  getPublicPage: vi.fn(),
  loadGuideEntries: vi.fn(),
  renderServiceOgPng: vi.fn(),
}));

vi.mock("../../server/services/mawaeedService", () => ({ getPublicPage: mocks.getPublicPage }));
vi.mock("../../server/services/servicePageOgImage", () => ({ renderServiceOgPng: mocks.renderServiceOgPng }));

import { GUIDE_ENTRIES } from "@shared/servicePages/guideEntries";
import { buildServicePageEdgeMeta } from "../../server/services/servicePageEdgeMeta";
import router from "../../server/routes/servicePages";

const NOW = new Date("2026-10-15T12:00:00+03:00");

const school: SeriesRecord = {
  id: "s-school",
  slug: "school-calendar-1448",
  kind: "school_holiday",
  titleAr: "التقويم الدراسي 1448",
  summaryAr: "ملخص",
  sortOrder: 1,
  published: true,
  contentUpdatedAt: "2026-09-27T00:00:00.000+03:00",
};

function row(id: string, titleAr: string, startsOn: string, regionGroup: OccurrenceRecord["regionGroup"]): OccurrenceRecord {
  return {
    id,
    seriesId: school.id,
    titleAr,
    startsOn,
    endsOn: null,
    sourceUrl: "https://moe.gov.sa",
    sourceTitle: "وزارة التعليم",
    certainty: "confirmed",
    status: "scheduled",
    published: true,
    regionGroup,
    hijriLabel: null,
    publicNote: null,
    ruleNote: null,
  };
}

const occurrences = [
  row("non-western", "الإجازة الإضافية (الإدارات غير الغربية)", "2026-10-25", "riyadh_most"),
  row("autumn", "إجازة الخريف", "2026-11-20", "all"),
];

const app = express();
app.use(router);
const server = createServer(app);
let base = "";

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

beforeEach(() => {
  mocks.loadGuideEntries.mockReset().mockResolvedValue(GUIDE_ENTRIES);
  mocks.getPublicPage.mockReset();
  mocks.renderServiceOgPng.mockReset();
  mocks.getPublicPage.mockImplementation(async (slug: string, region: string | null) => {
    const presented = presentMawaeed({ pageSlug: slug, region, now: NOW, series: [school], occurrences });
    return presented.notFound ? null : presented.view;
  });
  mocks.renderServiceOgPng.mockResolvedValue(Buffer.from("png"));
});

describe("service pages API region", () => {
  it("links a new published guide from the date JSON and edge, keeping dates available on guide errors", async () => {
    const extra = { ...GUIDE_ENTRIES[0], group: "education", slug: "new-education", title: "دليل التعليم الجديد" };
    mocks.loadGuideEntries.mockResolvedValue([...GUIDE_ENTRIES, extra]);
    const url = base + "/api/service-pages/school-calendar-date";
    const page = await (await fetch(url)).json();
    expect(page.guideLinks).toContainEqual({ label: extra.title, href: "/services/new-education" });
    expect((await buildServicePageEdgeMeta("school-calendar-date"))?.semanticHtml).toContain("/services/new-education");
    mocks.loadGuideEntries.mockRejectedValueOnce(new Error("unavailable"));
    const fallback = await (await fetch(url)).json();
    expect(fallback.next).toEqual(page.next);
    expect(fallback.guideLinks).not.toContainEqual({ label: extra.title, href: "/services/new-education" });
  });

  it("passes the region through JSON, calendar and share image", async () => {
    const json = await (await fetch(`${base}/api/service-pages/school-calendar-date?region=makkah`)).json();
    expect(mocks.getPublicPage).toHaveBeenCalledWith("school-calendar-1448", "makkah");
    expect(json.region).toBe("makkah");
    expect(json.next.startsOn).toBe("2026-11-20");

    const ics = await fetch(`${base}/api/service-pages/school-calendar-date/calendar.ics?region=makkah`);
    expect(ics.headers.get("content-disposition")).toContain("school-calendar-date-makkah.ics");
    const body = await ics.text();
    expect(body).not.toContain("DTSTART;VALUE=DATE:20261025");

    await fetch(`${base}/api/service-pages/school-calendar-date/og.png?region=makkah`);
    expect(mocks.renderServiceOgPng).toHaveBeenCalledWith(expect.objectContaining({ gregorianLabel: expect.stringContaining("20") }));
    expect(mocks.renderServiceOgPng.mock.calls[0][0].gregorianLabel).toContain("نوفمبر");
  });

  it("defaults to Riyadh without a region and for pages that do not vary by region", async () => {
    const json = await (await fetch(`${base}/api/service-pages/school-calendar-date`)).json();
    expect(json.region).toBe("riyadh");
    expect(json.next.startsOn).toBe("2026-10-25");
    await fetch(`${base}/api/service-pages/school-calendar-date?region=../../etc`);
    expect(mocks.getPublicPage).toHaveBeenLastCalledWith("school-calendar-1448", "riyadh");
  });

  it("serves the four-extra-day calendar for Riyadh and the other non-western regions", async () => {
    const nonWestern = ["riyadh", "sharqia", "qassim", "asir", "tabuk", "hail", "north", "jazan", "najran", "baha", "jawf", "ahsaa"];
    for (const region of nonWestern) {
      const suffix = region === "riyadh" ? "" : `?region=${region}`;
      const json = await (await fetch(`${base}/api/service-pages/school-calendar-date${suffix}`)).json();
      expect(mocks.getPublicPage).toHaveBeenLastCalledWith("school-calendar-1448", region);
      expect(json.region).toBe(region);
      expect(json.next.startsOn).toBe("2026-10-25");
    }
  });
});

describe("guide API and edge metadata", () => {
  it("serves the directory and procedures without a dates database request", async () => {
    for (const id of ["guide", "guide-citizen", ...GUIDE_ENTRIES.map((entry) => entry.slug)]) {
      const response = await fetch(`${base}/api/service-pages/${id}`);
      expect(response.status).toBe(200);
      const page = await response.json();
      expect(page.id).toBe(id);
      expect(page.guide).toBeDefined();
      const edge = await buildServicePageEdgeMeta(id);
      expect(edge?.canonical).toBe(page.canonical);
      expect(edge?.semanticHtml).toContain(page.h1);
      expect(edge?.robots).not.toContain("noindex");
    }
    expect((await fetch(`${base}/api/service-pages/guide/calendar.ics`)).status).toBe(404);
    expect((await fetch(`${base}/api/service-pages/not-a-service`)).status).toBe(404);
    expect(mocks.getPublicPage).not.toHaveBeenCalled();
  });
});
