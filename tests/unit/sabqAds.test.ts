import { describe, expect, it } from "vitest";
import {
  bestHourWindow,
  checkAdContent,
  ctr,
  displayStatus,
  estimateGoalDay,
  isLikelyBot,
  isServable,
  normalizePlacement,
  percentOfGoal,
  placementFitsKind,
  riyadhDay,
  kindForPlacement,
  maskEmail,
  normalizeSaudiMobile,
  orderStatusOf,
  priceWithVat,
} from "../../shared/sabqAds";
import { extractPreview, isBlockedAddress, parseAllowedUrl } from "../../server/services/sabqAdsAutofill";

const NOW = new Date("2026-12-13T09:00:00Z");
const base = { status: "active", startDate: "2026-12-10T00:00:00Z", endDate: "2026-12-30T00:00:00Z", goalImpressions: 50_000, viewableImpressions: 10_000 };

describe("«إعلانات سبق»: الحالات", () => {
  it("يعرض الحالة المفهومة للمحرر", () => {
    expect(displayStatus({ ...base, status: "pending_approval" }, NOW)).toBe("pending");
    expect(displayStatus(base, NOW)).toBe("running");
    expect(displayStatus({ ...base, viewableImpressions: 45_000 }, NOW)).toBe("near_goal");
    expect(displayStatus({ ...base, endDate: "2026-12-14T12:00:00Z" }, NOW)).toBe("near_goal");
    expect(displayStatus({ ...base, viewableImpressions: 50_000 }, NOW)).toBe("done");
    expect(displayStatus({ ...base, startDate: "2026-12-15T00:00:00Z" }, NOW)).toBe("scheduled");
    expect(displayStatus({ ...base, endDate: "2026-12-12T00:00:00Z" }, NOW)).toBe("done");
  });

  it("يعرض الإعلان العامل فقط", () => {
    expect(isServable(base, NOW)).toBe(true);
    expect(isServable({ ...base, status: "paused" }, NOW)).toBe(false);
    expect(isServable({ ...base, viewableImpressions: 60_000 }, NOW)).toBe(false);
    expect(isServable({ ...base, startDate: "2026-12-20T00:00:00Z" }, NOW)).toBe(false);
  });
});

describe("«إعلانات سبق»: الأرقام", () => {
  it("النسب", () => {
    expect(percentOfGoal(34_120, 50_000)).toBe(68);
    expect(percentOfGoal(70_000, 50_000)).toBe(100);
    expect(percentOfGoal(10, null)).toBe(0);
    expect(ctr(287, 34_120)).toBe(0.84);
    expect(ctr(5, 0)).toBe(0);
  });

  it("يوم الرياض", () => {
    expect(riyadhDay(new Date("2026-12-13T22:30:00Z"))).toBe("2026-12-14");
  });

  it("يتوقع يوم بلوغ الهدف بالمعدل", () => {
    // 3 أيام بـ 30,000 = 10,000 يوميًا؛ المتبقي 20,000 = يومان.
    expect(estimateGoalDay({ viewable: 30_000, goal: 50_000, startDate: "2026-12-10T09:00:00Z", now: NOW })).toBe("2026-12-15");
    expect(estimateGoalDay({ viewable: 0, goal: 50_000, startDate: "2026-12-10T09:00:00Z", now: NOW })).toBeNull();
    expect(estimateGoalDay({ viewable: 10, goal: null, startDate: "2026-12-10T09:00:00Z", now: NOW })).toBeNull();
  });

  it("أفضل ساعتين للنقر", () => {
    expect(bestHourWindow([20, 20, 21, 21, 21, 9])).toBe("بين 8 و10 مساءً");
    expect(bestHourWindow([1, 2])).toBeNull();
  });
});

describe("«إعلانات سبق»: الأماكن والفحص", () => {
  it("المكان يناسب النوع", () => {
    expect(placementFitsKind("native", "article_bottom")).toBe(true);
    expect(placementFitsKind("native", "home_top")).toBe(false);
    expect(placementFitsKind("banner", "article_side")).toBe(true);
    expect(normalizePlacement("weird")).toBe("article_bottom");
  });

  it("فحص لافت بقواعد ثابتة", () => {
    expect(checkAdContent({ title: "عروض الشتاء في العلا", imageUrl: "https://x/y.jpg", destinationUrl: "https://example.sa" }).ok).toBe(true);
    const bad = checkAdContent({ title: "علاج نهائي مضمون", imageUrl: "", destinationUrl: "http://example.sa" });
    expect(bad.ok).toBe(false);
    expect(bad.notes.join(" ")).toMatch(/صورة/);
    expect(bad.notes.join(" ")).toMatch(/https/);
    expect(bad.notes.join(" ")).toMatch(/ادعاء/);
  });

  it("يميز البوتات", () => {
    expect(isLikelyBot("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)")).toBe(true);
    expect(isLikelyBot("HeadlessChrome/120")).toBe(true);
    expect(isLikelyBot("")).toBe(true);
    expect(isLikelyBot("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")).toBe(false);
  });
});

describe("«املأ من الرابط»: الحماية والاستخراج", () => {
  it("يرفض العناوين الداخلية والبروتوكولات الأخرى", () => {
    for (const bad of [
      "file:///etc/passwd",
      "ftp://example.com",
      "http://localhost/",
      "http://127.0.0.1/",
      "http://10.1.2.3/",
      "http://169.254.169.254/latest/meta-data",
      "http://[::1]/",
      "http://user:pw@example.com/",
      "http://example.com:8080/",
      "http://metadata.internal/",
      "not a url",
    ])
      expect(parseAllowedUrl(bad), bad).toBeNull();
    expect(parseAllowedUrl("https://example.sa/offer")?.hostname).toBe("example.sa");
  });

  it("يحجب نطاقات الشبكة الخاصة", () => {
    expect(isBlockedAddress("192.168.1.10")).toBe(true);
    expect(isBlockedAddress("172.20.0.1")).toBe(true);
    expect(isBlockedAddress("::ffff:127.0.0.1")).toBe(true);
    expect(isBlockedAddress("fd00::1")).toBe(true);
    expect(isBlockedAddress("8.8.8.8")).toBe(false);
  });

  it("يقرأ og ويحوّل الصورة إلى رابط مطلق آمن", () => {
    const html = `<html><head><title>احتياطي</title>
      <meta property="og:title" content="عروض الشتاء &amp; العلا">
      <meta content='خصم 30% على الإقامة' name='description'>
      <meta property="og:image" content="/img/winter.jpg">
      <meta property="og:site_name" content="الواحة"></head></html>`;
    const r = extractPreview(html, "https://example.sa/offer");
    expect(r.title).toBe("عروض الشتاء & العلا");
    expect(r.description).toBe("خصم 30% على الإقامة");
    expect(r.imageUrl).toBe("https://example.sa/img/winter.jpg");
    expect(r.siteName).toBe("الواحة");
    expect(extractPreview("<title>فقط عنوان</title>", "https://a.sa").title).toBe("فقط عنوان");
    expect(extractPreview('<meta property="og:image" content="javascript:alert(1)">', "https://a.sa").imageUrl).toBeNull();
  });
});

describe("«أعلن معنا»: الطلب الذاتي", () => {
  it("يضيف ضريبة 15% فوق سعر الباقة", () => {
    expect(priceWithVat(20000)).toEqual({ base: 20000, vat: 3000, total: 23000 });
    expect(priceWithVat(5000).total).toBe(5750);
  });

  it("يقبل الجوال السعودي بصيغه الشائعة ويرفض غيره", () => {
    for (const v of ["0501234567", "+966501234567", "966 50 123 4567", "00966501234567", "٠٥٠١٢٣٤٥٦٧"]) {
      expect(normalizeSaudiMobile(v)).toBe("501234567");
    }
    expect(normalizeSaudiMobile("0112345678")).toBeNull();
    expect(normalizeSaudiMobile("05012345")).toBeNull();
    expect(normalizeSaudiMobile("")).toBeNull();
  });

  it("حالة الطلب للمعلن: بانتظار الدفع لا يظهر للمحرر ولا يُعرض", () => {
    const unpaid = { ...base, status: "pending_payment", goalImpressions: null, viewableImpressions: 0 };
    expect(orderStatusOf(unpaid, NOW)).toBe("pending_payment");
    expect(displayStatus(unpaid, NOW)).toBe("draft");
    expect(isServable(unpaid, NOW)).toBe(false);
    expect(orderStatusOf({ ...unpaid, status: "pending_approval" }, NOW)).toBe("reviewing");
    expect(orderStatusOf({ ...base }, NOW)).toBe("live");
    expect(orderStatusOf({ ...base, viewableImpressions: 50_000 }, NOW)).toBe("done");
    expect(orderStatusOf({ ...base, status: "rejected" }, NOW)).toBe("rejected");
    expect(orderStatusOf({ ...base, status: "paused" }, NOW)).toBe("paused");
  });

  it("النوع من المكان، وإخفاء البريد", () => {
    expect(kindForPlacement("home_top")).toBe("banner");
    expect(kindForPlacement("home_feed")).toBe("native");
    expect(kindForPlacement("article_bottom")).toBe("native");
    expect(maskEmail("name@company.sa")).toBe("na•••@company.sa");
    expect(maskEmail(null)).toBe("");
  });
});

describe("«إعلانات سبق»: أسفل الخبر فقط (2026-12-14)", () => {
  it("المعلن لا يختار إلا أسفل الخبر", async () => {
    const m = await import("@shared/sabqAds");
    expect(m.SELF_SERVE_PLACEMENTS).toEqual(["article_bottom"]);
  });

  it("يوم البدء: فارغ أو اليوم = فور الموافقة، والغد = منتصف ليل الرياض", async () => {
    const { parseStartDay } = await import("@shared/sabqAds");
    const now = new Date("2026-12-14T05:00:00Z"); // 8 صباحًا بالرياض
    expect(parseStartDay("", now)).toBeNull();
    expect(parseStartDay(null, now)).toBeNull();
    expect(parseStartDay("2026-12-14", now)).toBeNull();
    expect(parseStartDay("2026-02-30", now)).toBeNull();
    expect(parseStartDay("2026-12-15", now)?.toISOString()).toBe("2026-12-14T21:00:00.000Z");
    expect(() => parseStartDay("2027-03-01", now)).toThrow();
  });

  it("ما صُرف وتكلفة النقرة: من المدفوع قبل الضريبة بنسبة الظهور", async () => {
    const { spentHalalas, costPerClickHalalas } = await import("@shared/sabqAds");
    // 575 ر.س شامل الضريبة = 500 قبلها، ظهر 61,920 من 100,000 → 309.60 ر.س
    expect(spentHalalas(57_500, 61_920, 100_000)).toBe(30_960);
    expect(costPerClickHalalas(30_960, 790)).toBe(39);
    expect(spentHalalas(57_500, 200_000, 100_000)).toBe(50_000);
    expect(spentHalalas(0, 10, 100)).toBeNull();
    expect(spentHalalas(57_500, 10, null)).toBeNull();
    expect(costPerClickHalalas(100, 0)).toBeNull();
  });
});
