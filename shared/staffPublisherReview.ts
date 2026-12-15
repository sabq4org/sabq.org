/**
 * عقد مراجعة مادة الوكالة في تطبيق «ناشرو سبق».
 *
 * الحضور مؤقت؛ لا يمثل عضوية أو صلاحية ولا يُستخدم لاتخاذ قرار نشر. أما
 * النسخة السابقة فلا تُنشأ من المادة الحالية، بل تُقرأ من article_versions.
 */

export interface StaffPublisherReviewPrevious {
  title: string;
  content: string;
  /** وقت حفظ النسخة الفعلية، بصيغة ISO-8601. */
  at: string;
}

export interface StaffPublisherReviewer {
  id: string;
  name: string;
}

export interface StaffPublisherReview {
  previous: StaffPublisherReviewPrevious | null;
  reviewers: StaffPublisherReviewer[];
}

export interface StaffPublisherReviewVersionRow {
  snapshot: unknown;
  createdAt: Date | string | null | undefined;
  versionNumber?: number | null;
}

function snapshotText(snapshot: unknown): { title: string; content: string } | null {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
  const value = snapshot as Record<string, unknown>;
  // لا نستخدم parseStoredSnapshot هنا: القيم المفقودة لا يجوز تحويلها إلى
  // سلسلة فارغة، وإلا بدت لقطة مختلقة كأنها نسخة محفوظة فعلًا.
  if (typeof value.title !== "string" || typeof value.content !== "string") return null;
  return { title: value.title, content: value.content };
}

function validDate(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * يختار النسخة المحفوظة السابقة للمحتوى الحالي.
 *
 * السجلات مرتبة من الأحدث إلى الأقدم. عند وجود قرار إعادة سابق موثق (وقت
 * وملاحظة) نأخذ آخر لقطة حقيقية قبله؛ وإلا نطابق النسخة الحالية بالعُنوان
 * والمتن معًا ثم نأخذ أول نسخة أقدم صالحة. عند غياب الدليل نعيد null بدل
 * تخمين أن أحدث صف هو «السابق».
 */
export function selectPreviousPublisherReviewVersion(
  versions: readonly StaffPublisherReviewVersionRow[],
  current: { title: string; content: string },
  review?: { reviewedAt?: Date | string | null; notes?: string | null },
): StaffPublisherReviewPrevious | null {
  // عند إعادة إرسال مادة سبق أن أعادها المحرر، تكون publisherReviewedAt هي
  // لحظة القرار السابق. نعرض آخر لقطة حقيقية قبلها فقط إذا كانت الملاحظة
  // السابقة موجودة؛ بذلك لا نعرض لقطة من التعديل الجديد على أنها «قبل الإعادة».
  const reviewedAt = validDate(review?.reviewedAt);
  const notes = typeof review?.notes === "string" ? review.notes.trim() : "";
  if (reviewedAt && notes) {
    const cutoff = new Date(reviewedAt).getTime();
    for (const version of versions) {
      const text = snapshotText(version.snapshot);
      const at = validDate(version.createdAt);
      if (text && at && new Date(at).getTime() <= cutoff) return { ...text, at };
    }
    return null;
  }
  // وجود ملاحظة بلا وقت صالح لا يبرر اختيار نسخة عشوائية من السجل.
  if (notes && !reviewedAt) return null;

  const currentIndex = versions.findIndex((version) => {
    const text = snapshotText(version.snapshot);
    return text?.title === current.title && text.content === current.content;
  });
  if (currentIndex < 0) return null;

  for (let index = currentIndex + 1; index < versions.length; index += 1) {
    const version = versions[index];
    const text = snapshotText(version.snapshot);
    const at = validDate(version.createdAt);
    if (text && at) return { ...text, at };
  }
  return null;
}
