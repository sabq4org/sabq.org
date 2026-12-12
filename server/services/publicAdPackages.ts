import { eq } from "drizzle-orm";
import { advertiserPackages as packages } from "@shared/schema";
import type { PublicAdPackage } from "@shared/advertisingOffers";
import { db } from "../db";
import { withCache } from "../memoryCache";

// The existing wallet endpoint seeds default rows on an empty table. Public
// landing pages and crawler reads must never create offers.
export async function getPublicAdPackages(): Promise<PublicAdPackage[]> {
  const key = "advertiser:public-packages:v1";
  return withCache(key, 60_000, async () => db.select({
    nameAr: packages.nameAr,
    priceHalalas: packages.priceHalalas,
    impressions: packages.impressions,
    bonusImpressions: packages.bonusImpressions,
  }).from(packages).where(eq(packages.isActive, true))
    .orderBy(packages.sortOrder, packages.id).limit(50));
}
