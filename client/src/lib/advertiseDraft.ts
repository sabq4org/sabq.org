/**
 * مسودة «أعلن معنا» في sessionStorage، مشتركة بين الصفحة ولوحة المعلن
 * (زر «جدّده» و«عدّله وأرسله» يملآن المسودة ثم يفتحان خطوة التجهيز).
 */
export const ADVERTISE_DRAFT_SLOT = "sabq-advertise-draft-v1";

export function saveAdvertiseDraft(patch: Record<string, string>): void {
  try {
    const raw = sessionStorage.getItem(ADVERTISE_DRAFT_SLOT);
    const prev = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    sessionStorage.setItem(ADVERTISE_DRAFT_SLOT, JSON.stringify({ ...prev, ...patch }));
  } catch {
    /* التخزين غير متاح: يبدأ المعلن من صفحة فارغة */
  }
}
