import { desc, isNotNull } from "drizzle-orm";
import { GUIDE_ENTRIES, type GuideEntry } from "@shared/servicePages/guideEntries";
import { guidePublications as pub } from "@shared/servicePages/guideSchema";

// Never read drafts in a public request. A failed read must not replace corrected
// answers with their older static text or turn a published URL into a cached 404.
export async function loadGuideEntries(): Promise<GuideEntry[]> {
  const { db } = await import("../db");
  const rows = await db.selectDistinctOn([pub.slug], { entry: pub.entry })
    .from(pub).where(isNotNull(pub.entry)).orderBy(pub.slug, desc(pub.version));
  const entries = new Map(GUIDE_ENTRIES.map(entry => [entry.slug, entry]));
  for (const { entry } of rows) {
    if (entry) entries.set(entry.slug, entry);
  }
  return Array.from(entries.values());
}
