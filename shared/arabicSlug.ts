/** رابط عربي من العنوان — نفس منطق `client/src/lib/slug.ts` (يحافظ على العربية). بلا قاعدة. */
export const MAX_ARTICLE_SLUG_LENGTH = 150;

export function arabicSlugFromTitle(text: string): string {
  if (!text || typeof text !== "string") return "";
  return text
    .toLowerCase()
    .replace(/[^؀-ۿa-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .substring(0, MAX_ARTICLE_SLUG_LENGTH);
}
