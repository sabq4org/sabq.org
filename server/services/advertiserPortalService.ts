/**
 * لوحة المعلن (/advertise/dashboard): بيانات الإعلانات والأرقام والإيصالات لحساب معلن واحد.
 * الأرقام من الظهور الفعلي على الشاشة (sabq_ad_events / viewable_impressions) لا من «التحميل».
 * النموذج المعتمد: https://claude.ai/artifact/5UC7wY18GGGWfXK5qzSxAU
 */
import { and, desc, eq, gte, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "../db";
import { advertiserProfiles, advertiserTransactions, nativeAds, sabqAdEvents } from "@shared/schema";
import { costPerClickHalalas, ctr, estimateGoalDay, normalizeAdImageUrl, normalizePlacement, orderStatusOf, percentOfGoal, spentHalalas, type SabqAdKind } from "@shared/sabqAds";
import {
  ADVERTISER_PAUSE_MARK,
  maskChargeRef,
  receiptNumber,
  splitReceiptAmounts,
  weekChangePercent,
  type PortalAd,
  type PortalData,
  type PortalReceipt,
} from "@shared/advertiserPortal";
import { SabqAdsError, clearServeCache, lastDays, paidByAd } from "./sabqAdsService";

const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

export async function getPortal(advertiserId: string, now = new Date()): Promise<PortalData | null> {
  const [profile] = await db
    .select({ name: advertiserProfiles.name, company: advertiserProfiles.company, email: advertiserProfiles.email, phone: advertiserProfiles.phone })
    .from(advertiserProfiles)
    .where(eq(advertiserProfiles.id, advertiserId))
    .limit(1);
  if (!profile) return null;

  // طلب لم يُدفع بعد لا يظهر في اللوحة (صفحة ما بعد الدفع تتابعه).
  const rows = await db
    .select()
    .from(nativeAds)
    .where(and(eq(nativeAds.advertiserId, advertiserId), notInArray(nativeAds.status, ["pending_payment", "cancelled"])))
    .orderBy(desc(nativeAds.createdAt))
    .limit(100);
  const ids = rows.map((r) => r.id);
  const days14 = lastDays(14, now);
  const days7 = days14.slice(7);

  const [paid, daily] = await Promise.all([
    paidByAd(ids),
    ids.length
      ? db
          .select({ adId: sabqAdEvents.adId, day: sabqAdEvents.day, type: sabqAdEvents.eventType, n: sql<number>`count(*)::int` })
          .from(sabqAdEvents)
          .where(and(inArray(sabqAdEvents.adId, ids), gte(sabqAdEvents.day, days14[0]), inArray(sabqAdEvents.eventType, ["viewable", "click"])))
          .groupBy(sabqAdEvents.adId, sabqAdEvents.day, sabqAdEvents.eventType)
      : Promise.resolve([] as { adId: string; day: string; type: string; n: number }[]),
  ]);

  const perAdDay = new Map<string, number>();
  let weekViewable = 0;
  let weekClicks = 0;
  let prevClicks = 0;
  for (const r of daily) {
    const day = String(r.day).slice(0, 10);
    const n = Number(r.n) || 0;
    const thisWeek = days7.includes(day);
    if (r.type === "viewable") {
      if (thisWeek) {
        weekViewable += n;
        perAdDay.set(`${r.adId}|${day}`, n);
      }
    } else if (thisWeek) weekClicks += n;
    else prevClicks += n;
  }

  const ads: PortalAd[] = rows.map((r) => {
    const status = orderStatusOf(r, now);
    const spent = spentHalalas(paid.get(r.id) ?? 0, r.viewableImpressions, r.goalImpressions);
    return {
      id: r.id,
      title: r.title,
      description: r.description,
      imageUrl: normalizeAdImageUrl(r.imageUrl),
      destinationUrl: r.destinationUrl,
      callToAction: r.callToAction,
      placement: normalizePlacement(r.placement),
      adKind: (r.adKind === "banner" ? "banner" : "native") as SabqAdKind,
      status,
      pausedByAdvertiser: r.status === "paused" && r.rejectionReason === ADVERTISER_PAUSE_MARK,
      rejectionReason: r.status === "rejected" ? r.rejectionReason : null,
      goal: r.goalImpressions,
      viewable: r.viewableImpressions,
      legacyImpressions: r.impressions,
      clicks: r.clicks,
      ctr: ctr(r.clicks, r.viewableImpressions || r.impressions),
      percent: percentOfGoal(r.viewableImpressions, r.goalImpressions),
      expectedDoneDay: status === "live" ? estimateGoalDay({ viewable: r.viewableImpressions, goal: r.goalImpressions, startDate: r.startDate, now }) : null,
      startDate: iso(r.startDate),
      spentHalalas: spent,
      cpcHalalas: costPerClickHalalas(spent, r.clicks),
      paidHalalas: paid.get(r.id) ?? 0,
      reportToken: status === "pending_payment" ? null : r.reportToken,
      createdAt: iso(r.createdAt)!,
      endedAt: status === "done" ? iso(r.endDate) ?? iso(r.updatedAt) : null,
      last7: days7.map((d) => perAdDay.get(`${r.id}|${d}`) ?? 0),
    };
  });

  const viewable = ads.reduce((s, a) => s + a.viewable, 0);
  const clicks = ads.reduce((s, a) => s + a.clicks, 0);
  return {
    profile: { name: profile.name, company: profile.company, email: profile.email, phone: profile.phone },
    kpis: { live: ads.filter((a) => a.status === "live").length, viewable, clicks, ctr: ctr(clicks, viewable) },
    week: { viewable: weekViewable, clicks: weekClicks, prevClicks, changePercent: weekChangePercent(weekClicks, prevClicks) },
    ads,
  };
}

/** المعلن يوقف إعلانه العامل، أو يستأنف ما أوقفه هو (لا ما أوقفه فريق سبق). */
export async function setAdPausedByAdvertiser(advertiserId: string, adId: string, pause: boolean): Promise<void> {
  const [ad] = await db
    .select({ id: nativeAds.id, status: nativeAds.status, rejectionReason: nativeAds.rejectionReason })
    .from(nativeAds)
    .where(and(eq(nativeAds.id, adId), eq(nativeAds.advertiserId, advertiserId)))
    .limit(1);
  if (!ad) throw new SabqAdsError("الإعلان غير موجود", 404);
  if (pause) {
    if (ad.status !== "active") throw new SabqAdsError("الإعلان لا يعمل الآن", 409);
    await db
      .update(nativeAds)
      .set({ status: "paused", rejectionReason: ADVERTISER_PAUSE_MARK, updatedAt: new Date() })
      .where(and(eq(nativeAds.id, adId), eq(nativeAds.status, "active")));
  } else {
    if (ad.status !== "paused") throw new SabqAdsError("الإعلان ليس موقوفًا", 409);
    if (ad.rejectionReason !== ADVERTISER_PAUSE_MARK) throw new SabqAdsError("أوقفه فريق سبق. تواصل معنا لاستئنافه.", 409);
    await db
      .update(nativeAds)
      .set({ status: "active", rejectionReason: null, updatedAt: new Date() })
      .where(and(eq(nativeAds.id, adId), eq(nativeAds.status, "paused")));
  }
  clearServeCache();
}

function toReceipt(r: {
  id: string;
  createdAt: Date;
  adId: string | null;
  amountHalalas: number;
  chargeId: string | null;
  metadata: Record<string, unknown> | null;
  description: string | null;
  adTitle: string | null;
  adStatus: string | null;
}): PortalReceipt {
  const m = r.metadata ?? {};
  const a = splitReceiptAmounts(r.amountHalalas, m);
  return {
    id: r.id,
    number: receiptNumber(r.id, r.createdAt),
    createdAt: r.createdAt.toISOString(),
    adId: r.adId,
    adTitle: r.adTitle,
    packageName: typeof m.packageName === "string" ? m.packageName : r.description,
    impressions: Number.isFinite(Number(m.impressions)) ? Number(m.impressions) : null,
    baseHalalas: a.base,
    vatHalalas: a.vat,
    totalHalalas: a.total,
    // الرفض بعد الدفع = إعادة يدوية عبر Tap (sabqAdsNotify.notifyRefundNeeded).
    state: r.adStatus === "rejected" ? "refund_due" : "paid",
    chargeRef: maskChargeRef(r.chargeId),
  };
}

const receiptCols = {
  id: advertiserTransactions.id,
  createdAt: advertiserTransactions.createdAt,
  adId: advertiserTransactions.adId,
  amountHalalas: advertiserTransactions.amountHalalas,
  chargeId: advertiserTransactions.chargeId,
  metadata: advertiserTransactions.metadata,
  description: advertiserTransactions.description,
  adTitle: nativeAds.title,
  adStatus: nativeAds.status,
};

export async function listReceipts(advertiserId: string): Promise<PortalReceipt[]> {
  const rows = await db
    .select(receiptCols)
    .from(advertiserTransactions)
    .leftJoin(nativeAds, eq(nativeAds.id, advertiserTransactions.adId))
    .where(
      and(
        eq(advertiserTransactions.advertiserId, advertiserId),
        eq(advertiserTransactions.type, "deposit"),
        eq(advertiserTransactions.status, "completed"),
      ),
    )
    .orderBy(desc(advertiserTransactions.createdAt))
    .limit(200);
  return rows.map(toReceipt);
}

export async function getReceipt(advertiserId: string, id: string): Promise<PortalReceipt | null> {
  const [row] = await db
    .select(receiptCols)
    .from(advertiserTransactions)
    .leftJoin(nativeAds, eq(nativeAds.id, advertiserTransactions.adId))
    .where(
      and(
        eq(advertiserTransactions.id, id),
        eq(advertiserTransactions.advertiserId, advertiserId),
        eq(advertiserTransactions.type, "deposit"),
        eq(advertiserTransactions.status, "completed"),
      ),
    )
    .limit(1);
  return row ? toReceipt(row) : null;
}

export async function updatePortalProfile(advertiserId: string, input: { name?: string; company?: string | null }): Promise<void> {
  const set: Partial<typeof advertiserProfiles.$inferInsert> = { updatedAt: new Date() };
  if (input.name !== undefined) set.name = input.name;
  if (input.company !== undefined) set.company = input.company;
  await db.update(advertiserProfiles).set(set).where(eq(advertiserProfiles.id, advertiserId));
}
