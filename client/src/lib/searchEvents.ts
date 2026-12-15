/** يفتح نافذة البحث في الترويسة بنص جاهز (تستمع لها SearchDialog). */
export const OPEN_SEARCH_EVENT = "sabq:open-search";

export function openSiteSearch(q: string) {
  window.dispatchEvent(new CustomEvent(OPEN_SEARCH_EVENT, { detail: { q } }));
}
