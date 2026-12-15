import { guidesForDate } from "@shared/servicePages/guides";
import type { ServicePageModel } from "@shared/servicePages/present";
import { loadGuideEntries } from "./serviceGuideStore";

// An unavailable guide register must not interrupt dates or their countdowns.
export async function withPublishedGuideLinks(model: ServicePageModel | null) {
  if (!model) return null;
  try {
    return { ...model, guideLinks: guidesForDate(model.id, await loadGuideEntries()) };
  } catch {
    console.warn("[service-guides] using static date links");
    return model;
  }
}
