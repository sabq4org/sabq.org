// «يومك في سبق»: ما يُحفظ على جهاز القارئ فقط (زيارته الأخيرة، ما مرّ عليه في
// وضع القصص، وأيام إكمال «الأهم»). لا يُرسل شيء منه للخادم.
import { getReadingHistory } from "@/lib/readingHistory";

const LAST_VISIT = "sabq:brief:last_visit";
const SESSION_PREV = "sabq:brief:prev_visit";
const SEEN = "sabq:brief:seen";
const DONE_DAYS = "sabq:brief:done_days";
const MAX_SEEN = 300;
const MAX_DAYS = 60;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* التخزين ممتلئ أو محظور: الموجز يعمل بدونه */
  }
}

/**
 * الزيارة السابقة (ملّي ثانية) أو null لأول زيارة. تبقى ثابتة طوال الجلسة حتى
 * لا يصفّر تحديثُ الصفحة قائمة «منذ زيارتك».
 */
export function takePreviousVisit(now = Date.now()): number | null {
  if (typeof window === "undefined") return null;
  try {
    const session = window.sessionStorage.getItem(SESSION_PREV);
    let value: number | null;
    if (session !== null) {
      value = session === "" ? null : Number(session);
    } else {
      const prev = Number(window.localStorage.getItem(LAST_VISIT));
      value = Number.isFinite(prev) && prev > 0 && prev < now ? prev : null;
      window.sessionStorage.setItem(SESSION_PREV, value === null ? "" : String(value));
    }
    // آخر زيارة تُحدَّث في كل فتح، وخط أساس الجلسة يبقى ثابتًا.
    window.localStorage.setItem(LAST_VISIT, String(now));
    return value;
  } catch {
    return null;
  }
}

/** ما قرأه على هذا الجهاز: سجل القراءة العام + ما مرّ عليه في وضع القصص. */
export function readArticleIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  const ids = new Set(getReadingHistory().map((e) => e.id));
  for (const id of readJson<string[]>(SEEN, [])) ids.add(id);
  return ids;
}

export function markSeen(id: string): void {
  if (typeof window === "undefined") return;
  const list = readJson<string[]>(SEEN, []).filter((x) => x !== id);
  list.push(id);
  writeJson(SEEN, list.slice(-MAX_SEEN));
}

export function doneDays(): string[] {
  if (typeof window === "undefined") return [];
  const days = readJson<unknown>(DONE_DAYS, []);
  return Array.isArray(days) ? days.filter((d): d is string => typeof d === "string") : [];
}

export function markDayDone(dayKey: string): string[] {
  const days = doneDays();
  if (!days.includes(dayKey)) {
    days.push(dayKey);
    writeJson(DONE_DAYS, days.sort().slice(-MAX_DAYS));
  }
  return doneDays();
}
