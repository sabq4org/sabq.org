type EditionStory = { isFeatured?: boolean | null; publishedAt?: Date | string | null };

// Keep the first slide and the HTML image hint on the same candidate.
export function editionHeroStories<T extends EditionStory>(rows: T[], lang: "en" | "ur", now = Date.now()): T[] {
  const featured = rows.slice(0, 20).filter(row => row.isFeatured);
  const cutoff = now - 3 * 24 * 60 * 60 * 1000;
  const recent = featured.filter(row => row.publishedAt && new Date(row.publishedAt).getTime() >= cutoff);
  if (recent.length) return recent;
  return lang === "en" && featured.length ? featured : rows.slice(0, 1);
}
