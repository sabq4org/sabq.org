import type { TournamentBlockSlug } from "@/hooks/useTournamentBlockSettings";

export type AnnouncementType = "info" | "success" | "warning" | "danger";
export type AnnouncementDuration = "never" | "1day" | "3days" | "1week" | "custom";

export interface AnnouncementData {
  message: string;
  type: AnnouncementType;
  isActive: boolean;
  expiresAt?: string | null;
  durationType?: AnnouncementDuration;
}

export interface CelebrationModeState {
  enabled: boolean;
  years: number;
}

export const ANNOUNCEMENT_TYPES: Record<AnnouncementType, { label: string; bg: string; fg: string }> = {
  info: { label: "معلومة", bg: "#E6F4FD", fg: "#0B6FA8" },
  success: { label: "نجاح", bg: "#E8F6EF", fg: "#13734E" },
  warning: { label: "تحذير", bg: "#FFF6E5", fg: "#946000" },
  danger: { label: "عاجل", bg: "#FDECEC", fg: "#BF3038" },
};

export const ANNOUNCEMENT_DURATIONS: Record<AnnouncementDuration, string> = {
  never: "بلا انتهاء",
  "1day": "يوم",
  "3days": "3 أيام",
  "1week": "أسبوع",
  custom: "تاريخ محدد",
};

/** نفس حساب الصفحة السابقة: المدة تُحتسب من لحظة الحفظ. */
export function computeAnnouncementExpiry(
  durationType: AnnouncementDuration,
  customIso: string | null | undefined,
  now: Date = new Date(),
): string | null {
  const days = durationType === "1day" ? 1 : durationType === "3days" ? 3 : durationType === "1week" ? 7 : 0;
  if (days) {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    return d.toISOString();
  }
  if (durationType === "custom") return customIso || null;
  return null;
}

/** التنبيه يظهر للزوار إذا كان مفعّلًا ولم تنتهِ مدته. */
export function isAnnouncementLive(a: AnnouncementData | null | undefined, now = Date.now()): boolean {
  if (!a?.isActive || !a.message) return false;
  if (a.expiresAt) {
    const t = Date.parse(a.expiresAt);
    if (!Number.isNaN(t) && t <= now) return false;
  }
  return true;
}

export type BlockStatus = "active" | "scheduled" | "expired" | "disabled";

export function tournamentBlockStatus(
  visible: boolean,
  startAt: string | null,
  endAt: string | null,
  now = Date.now(),
): { status: BlockStatus; label: string; tone: "is-on" | "is-off" | "is-sch" } {
  if (!visible) return { status: "disabled", label: "معطّل يدويًا", tone: "is-off" };
  const s = startAt ? Date.parse(startAt) : NaN;
  const e = endAt ? Date.parse(endAt) : NaN;
  if (!Number.isNaN(s) && now < s) return { status: "scheduled", label: "مجدول للظهور", tone: "is-sch" };
  if (!Number.isNaN(e) && now > e) return { status: "expired", label: "منتهي العرض", tone: "is-off" };
  return { status: "active", label: "يظهر الآن", tone: "is-on" };
}

/** تاريخ ميلادي بأرقام لاتينية بتوقيت الرياض. */
export function formatRiyadh(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const date = d.toLocaleDateString("ar-SA-u-nu-latn-ca-gregory", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Riyadh",
  });
  const time = d.toLocaleTimeString("ar-SA-u-nu-latn", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Riyadh",
  });
  return `${date}، ${time}`;
}

/** قيمة حقل datetime-local بتوقيت الجهاز ↔ ISO. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** موضع نافذة الظهور على خط زمني من 90 يومًا قبل اليوم إلى 270 يومًا بعده. */
export function windowTrack(startAt: string | null, endAt: string | null, now = Date.now()) {
  const day = 86_400_000;
  const from = now - 90 * day;
  const to = now + 270 * day;
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - from) / (to - from)) * 100));
  const s = startAt ? Date.parse(startAt) : NaN;
  const e = endAt ? Date.parse(endAt) : NaN;
  return {
    start: Number.isNaN(s) ? 0 : pct(s),
    end: Number.isNaN(e) ? 100 : pct(e),
    now: pct(now),
  };
}

export interface TournamentConfig {
  slug: TournamentBlockSlug;
  title: string;
  where: string;
  championLabel: string;
  teamsEndpoint: string;
  crest: { bg: string; fg: string; text: string };
}

/** الترتيب كما في التصور المعتمد. */
export const TOURNAMENTS: TournamentConfig[] = [
  {
    slug: "pro-league",
    title: "دوري روشن السعودي",
    where: "الرئيسية",
    championLabel: "بطل دوري روشن",
    teamsEndpoint: "/api/rsl/teams",
    crest: { bg: "#E8F6EF", fg: "#13734E", text: "روشن" },
  },
  {
    slug: "world-cup",
    title: "كأس العالم 2026",
    where: "الويب وتطبيقا iOS وأندرويد",
    championLabel: "بطل المونديال",
    teamsEndpoint: "/api/world-cup/teams",
    crest: { bg: "#E6F4FD", fg: "#0B6FA8", text: "26" },
  },
  {
    slug: "kings-cup",
    title: "كأس خادم الحرمين الشريفين",
    where: "الويب",
    championLabel: "بطل كأس الملك",
    teamsEndpoint: "/api/kings-cup/teams",
    crest: { bg: "#FFF6E5", fg: "#946000", text: "كأس" },
  },
  {
    slug: "asian-cup",
    title: "كأس آسيا 2027",
    where: "الويب · السعودية، يناير 2027",
    championLabel: "بطل كأس آسيا",
    teamsEndpoint: "/api/asian-cup/teams",
    crest: { bg: "#F3ECFD", fg: "#8A4FD8", text: "27" },
  },
  {
    slug: "gulf-cup",
    title: "خليجي 27",
    where: "الويب",
    championLabel: "بطل خليجي 27",
    teamsEndpoint: "/api/gulf-cup/teams",
    crest: { bg: "#E9F7F8", fg: "#0E7480", text: "27" },
  },
];

/** يطابق نص البحث مع كلمات صف (تجاهل الهمزات والتشكيل وحالة الأحرف). */
export function normalizeSearch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .trim();
}

export function matchesSearch(query: string, haystack: string): boolean {
  const q = normalizeSearch(query);
  if (!q) return true;
  const h = normalizeSearch(haystack);
  return q.split(/\s+/).every((w) => h.includes(w));
}
