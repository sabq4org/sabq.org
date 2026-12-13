/**
 * حواجز الأدلة في نموذج مواعيدك العام.
 *
 * لا نكتب إلى قاعدة البيانات هنا. قد يصل الصف من قاعدة قديمة أو من تعديل
 * محرر، لذلك نطبع الرابط والحالة العامة قبل أن يراها أي مستهلك (الصفحة،
 * صفحات الخدمة، HTML الحافة وJSON). الحالة «متوقع» هي الخيار الآمن حين
 * يكون المصدر لا يثبت دفعة السنة المقصودة.
 */

import { pastWord, type Certainty, type SeriesKind } from "./model";

export const LEGACY_SALARY_SOURCE_URL = "https://www.mof.gov.sa/mediacenter/Payroll/Pages/2026.aspx";
export const CURRENT_SALARY_SOURCE_URL =
  "https://www.mof.gov.sa/documents/328541/589906/تعليمات%20تنفيذ%20الميزانية%20العامة%20للدولة%20للعام%202026م.pdf?download=true#page=83";

export type PublicEvidenceInput = {
  kind: SeriesKind;
  startsOn: string;
  certainty: Certainty;
  sourceUrl: string;
  sourceTitle: string;
};

export type PublicEvidence = {
  sourceUrl: string;
  certainty: Certainty;
};

// Only the audited source/date pairs are stale. A replacement announcement
// supplied by the editor must take precedence, even if its URL has no year.
function futureDateNeedsExpectation(input: PublicEvidenceInput): boolean {
  if (input.certainty !== "confirmed") return false;
  if (input.kind === "salary") {
    return !input.startsOn.startsWith("2026-") && normalizePublicSourceUrl(input.sourceUrl) === CURRENT_SALARY_SOURCE_URL;
  }
  if (input.startsOn === "2027-01-01" && !input.sourceTitle.includes("2027")) {
    if (input.kind === "pension") return input.sourceUrl === "https://x.com/GosiCare/status/2086848891798827379";
    if (input.kind === "social_security") {
      return input.sourceUrl === encodeURI("https://www.hrsd.gov.sa/media-center/news/معايير\u00a0وخطوات-للأهلية");
    }
  }
  return input.kind === "citizen_account" && input.startsOn === "2027-03-10" &&
    input.sourceUrl === "https://x.com/citizenaccount/status/2097792187396157787";
}

export function normalizePublicSourceUrl(sourceUrl: string): string {
  const withoutTrailingSlash = sourceUrl.replace(/\/$/, "");
  if (withoutTrailingSlash === LEGACY_SALARY_SOURCE_URL) return CURRENT_SALARY_SOURCE_URL;
  return sourceUrl;
}

export function publicEvidence(input: PublicEvidenceInput): PublicEvidence {
  return {
    sourceUrl: normalizePublicSourceUrl(input.sourceUrl),
    certainty: futureDateNeedsExpectation(input) ? "expected" : input.certainty,
  };
}

export function publicPastLabel(kind: SeriesKind, certainty: Certainty): string {
  if (certainty === "expected") return "انقضى الموعد المتوقع";
  return pastWord(kind);
}
