/**
 * «إعلانات سبق»: الخدمة الموحدة للبنرات والمحتوى المدفوع (2026-12-13).
 * النموذج المعتمد: https://claude.ai/artifact/8Rc7w4GAdfzCZBtphdkWxm
 *
 * الإعلانات تبقى في جدول native_ads نفسه (الطلبات الذاتية من /advertise تصل إليه)،
 * مع أعمدة إضافية للنوع والمكان والهدف والظهور المرئي، وجدول أحداث يمنع التكرار.
 * منطق نقي هنا يستعمله الخادم والواجهة والاختبارات.
 */

export const SABQ_ADS_BOT = { name: "لافت", mascot: "zest" } as const;

export const SABQ_AD_KINDS = ["native", "banner"] as const;
export type SabqAdKind = (typeof SABQ_AD_KINDS)[number];

export const SABQ_AD_PLACEMENTS = ["article_bottom", "home_feed", "article_side", "home_top"] as const;
export type SabqAdPlacement = (typeof SABQ_AD_PLACEMENTS)[number];

export const SABQ_AD_PLACEMENT_LABELS: Record<SabqAdPlacement, string> = {
  article_bottom: "أسفل الخبر",
  home_feed: "بين أخبار الرئيسية",
  article_side: "جانب الخبر",
  home_top: "أعلى الرئيسية",
};

/** المحتوى المدفوع يظهر بطاقةً داخل المحتوى، والبنر صورة إعلانية في مكانه. */
export const SABQ_AD_PLACEMENTS_BY_KIND: Record<SabqAdKind, SabqAdPlacement[]> = {
  native: ["article_bottom", "home_feed"],
  banner: ["article_side", "home_top"],
};

export const SABQ_AD_KIND_LABELS: Record<SabqAdKind, string> = { native: "محتوى مدفوع", banner: "بنر" };

export const SABQ_AD_EVENT_TYPES = ["loaded", "viewable", "click"] as const;
export type SabqAdEventType = (typeof SABQ_AD_EVENT_TYPES)[number];

/** المعيار المتعارف عليه للظهور المرئي: نصف الإعلان على الشاشة ثانية متصلة. */
export const VIEWABLE_RATIO = 0.5;
export const VIEWABLE_MS = 1000;

export const SABQ_AD_DURATIONS = [
  { id: "week", label: "أسبوع", days: 7 },
  { id: "two_weeks", label: "أسبوعان", days: 14 },
  { id: "month", label: "شهر", days: 30 },
] as const;
export const SABQ_AD_GOALS = [25_000, 50_000, 100_000] as const;

export const SABQ_AD_REJECT_REASONS = [
  "الصورة غير واضحة أو بمقاس غير مناسب",
  "الرابط لا يعمل",
  "المحتوى يخالف سياسة النشر في سبق",
  "ادعاء طبي أو مالي يحتاج ترخيصًا",
  "بيانات المعلن ناقصة",
] as const;

export function isSabqAdKind(v: unknown): v is SabqAdKind {
  return typeof v === "string" && (SABQ_AD_KINDS as readonly string[]).includes(v);
}
export function isSabqAdPlacement(v: unknown): v is SabqAdPlacement {
  return typeof v === "string" && (SABQ_AD_PLACEMENTS as readonly string[]).includes(v);
}
export function placementFitsKind(kind: SabqAdKind, placement: SabqAdPlacement): boolean {
  return SABQ_AD_PLACEMENTS_BY_KIND[kind].includes(placement);
}

/** إعلانات قديمة قبل الأعمدة الجديدة: محتوى مدفوع أسفل الخبر. */
/** صور المعلنين القديمة محفوظة بمسار /uploads/ المحلي؛ تعمل عبر /public-objects/. */
export function normalizeAdImageUrl(url: string | null | undefined): string {
  if (!url) return "";
  if (url.startsWith("/public-objects/") || url.startsWith("/api/media/proxy/") || /^https?:\/\//.test(url)) return url;
  if (url.startsWith("/uploads/")) return `/public-objects/${url.slice("/uploads/".length)}`;
  return url;
}

export function normalizePlacement(raw: unknown): SabqAdPlacement {
  return isSabqAdPlacement(raw) ? raw : "article_bottom";
}

const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|whatsapp|telegram|curl|wget|python|httpclient|axios|node-fetch|go-http|java\//i;

/** زوار آليون لا يُحسب ظهورهم ولا نقرهم. المستخدم بلا UA يُعامل آليًا. */
export function isLikelyBot(userAgent: string | null | undefined): boolean {
  if (!userAgent || userAgent.trim().length < 12) return true;
  return BOT_UA.test(userAgent);
}

export type SabqAdDisplayStatus = "pending" | "running" | "scheduled" | "near_goal" | "done" | "paused" | "rejected" | "draft";

export const SABQ_AD_DISPLAY_LABELS: Record<SabqAdDisplayStatus, string> = {
  pending: "بانتظار قرارك",
  running: "يعمل",
  scheduled: "مجدول",
  near_goal: "قارب الانتهاء",
  done: "انتهى",
  paused: "موقوف",
  rejected: "مرفوض",
  draft: "مسودة",
};

export interface SabqAdStatusInput {
  status: string;
  startDate: Date | string;
  endDate: Date | string | null;
  goalImpressions: number | null;
  viewableImpressions: number;
}

const toMs = (v: Date | string | null): number | null => {
  if (v == null) return null;
  const t = v instanceof Date ? v.getTime() : Date.parse(v);
  return Number.isNaN(t) ? null : t;
};

/** الحالة كما تظهر للمحرر، من الحالة المخزنة والتواريخ والهدف. */
export function displayStatus(ad: SabqAdStatusInput, now: Date = new Date()): SabqAdDisplayStatus {
  if (ad.status === "pending_approval" || ad.status === "pending") return "pending";
  if (ad.status === "rejected") return "rejected";
  if (ad.status === "paused") return "paused";
  // طلب ذاتي لم يُدفع بعد: لا يظهر للمحرر ولا للقراء.
  if (ad.status === "draft" || ad.status === "pending_payment") return "draft";
  if (ad.status === "expired") return "done";
  const t = now.getTime();
  const start = toMs(ad.startDate);
  const end = toMs(ad.endDate);
  if (ad.goalImpressions && ad.viewableImpressions >= ad.goalImpressions) return "done";
  if (end != null && end < t) return "done";
  if (start != null && start > t) return "scheduled";
  const goalNear = ad.goalImpressions ? ad.viewableImpressions / ad.goalImpressions >= 0.85 : false;
  const endNear = end != null && end - t <= 2 * 86_400_000;
  return goalNear || endNear ? "near_goal" : "running";
}

/** هل يُعرض الإعلان للقراء الآن؟ (مكمل لشروط الاستعلام). */
export function isServable(ad: SabqAdStatusInput, now: Date = new Date()): boolean {
  if (ad.status !== "active") return false;
  const s = displayStatus(ad, now);
  return s === "running" || s === "near_goal";
}

export function percentOfGoal(viewable: number, goal: number | null): number {
  if (!goal || goal <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((viewable / goal) * 100)));
}

export function ctr(clicks: number, viewable: number): number {
  if (!viewable) return 0;
  return Math.round((clicks / viewable) * 10_000) / 100;
}

/**
 * ما صُرف من الميزانية حتى الآن (بالهللات، قبل الضريبة): المدفوع شاملًا الضريبة × نسبة ما ظهر من الهدف.
 * null إن لم يكن للإعلان هدف ظهور أو لم يُدفع شيء.
 */
export function spentHalalas(paidWithVatHalalas: number, viewable: number, goal: number | null | undefined): number | null {
  if (!goal || goal <= 0 || !paidWithVatHalalas) return null;
  const base = Math.round(paidWithVatHalalas / (1 + SABQ_ADS_VAT_RATE));
  return Math.round(base * Math.min(1, Math.max(0, viewable) / goal));
}

/** تكلفة النقرة الفعلية = ما صُرف ÷ النقرات (بالهللات)، أو null بلا نقرات. */
export function costPerClickHalalas(spent: number | null, clicks: number): number | null {
  if (spent == null || !clicks) return null;
  return Math.round(spent / clicks);
}

const nf = new Intl.NumberFormat("en-US");
export const fmtNum = (n: number) => nf.format(Math.round(n || 0));

/** يوم الرياض YYYY-MM-DD. */
export function riyadhDay(d: Date = new Date()): string {
  return new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

/** ساعة الرياض 0–23. */
export function riyadhHourOf(d: Date): number {
  return new Date(d.getTime() + 3 * 3_600_000).getUTCHours();
}

/** يقدّر يوم بلوغ الهدف بمعدل الأيام الماضية. null إن لم يكفِ المعدل. */
export function estimateGoalDay(input: { viewable: number; goal: number | null; startDate: Date | string; now?: Date }): string | null {
  const now = input.now ?? new Date();
  if (!input.goal || input.viewable >= input.goal) return null;
  const start = toMs(input.startDate);
  if (start == null) return null;
  const days = Math.max(1, (now.getTime() - start) / 86_400_000);
  const perDay = input.viewable / days;
  if (perDay <= 0) return null;
  const left = Math.ceil((input.goal - input.viewable) / perDay);
  if (left > 365) return null;
  return riyadhDay(new Date(now.getTime() + left * 86_400_000));
}

/** نافذة الساعتين الأكثر نقرًا، نصًا عربيًا. */
export function bestHourWindow(hours: number[]): string | null {
  if (hours.length < 5) return null;
  const counts = new Array(24).fill(0);
  for (const h of hours) if (h >= 0 && h < 24) counts[h]++;
  let best = 0;
  let at = 0;
  for (let h = 0; h < 24; h++) {
    const c = counts[h] + counts[(h + 1) % 24];
    if (c > best) {
      best = c;
      at = h;
    }
  }
  const label = (h: number) => {
    const x = h % 12 === 0 ? 12 : h % 12;
    const part = h < 12 ? "صباحًا" : h < 17 ? "ظهرًا" : "مساءً";
    return { x, part };
  };
  const a = label(at);
  const b = label((at + 2) % 24);
  return a.part === b.part ? `بين ${a.x} و${b.x} ${a.part}` : `بين ${a.x} ${a.part} و${b.x} ${b.part}`;
}

/** فحص «لافت» للطلب قبل عرضه على المحرر. قواعد ثابتة بلا ذكاء اصطناعي. */
export interface SabqAdCheck {
  ok: boolean;
  notes: string[];
}

const RISKY_CLAIMS = [/علاج|يشفي|شفاء تام|مضمونة? ?100|نتائج مضمونة|أرباح مضمونة|ربح مضمون|عائد مضمون|بدون مخاطر|تخسيس سريع|خسارة \d+ ?كيلو/];

export function checkAdContent(input: { title: string; description?: string | null; imageUrl?: string | null; destinationUrl?: string | null }): SabqAdCheck {
  const notes: string[] = [];
  const text = `${input.title ?? ""} ${input.description ?? ""}`;
  if (!input.imageUrl) notes.push("لا توجد صورة");
  if (!input.destinationUrl || !/^https:\/\//i.test(input.destinationUrl)) notes.push("الرابط ليس آمنًا (https)");
  if ((input.title ?? "").trim().length < 8) notes.push("العنوان قصير جدًا");
  if (RISKY_CLAIMS.some((re) => re.test(text))) notes.push("فيه ادعاء طبي أو مالي، راجعه");
  return { ok: notes.length === 0, notes };
}

// ─── صفحة «أعلن معنا» (/advertise) ───
// النموذج المعتمد: https://claude.ai/artifact/Mwj2XxgXL9tGu5xyEPW8SR

export const SABQ_ADS_VAT_RATE = 0.15;

/** ضريبة القيمة المضافة 15% فوق سعر الباقة (بالهللات)، كما في advertiserPayments. */
export function priceWithVat(baseHalalas: number): { base: number; vat: number; total: number } {
  const base = Math.max(0, Math.round(baseHalalas || 0));
  const vat = Math.round(base * SABQ_ADS_VAT_RATE);
  return { base, vat, total: base + vat };
}

/**
 * إعلانات «أعلن معنا» أسفل الخبر فقط (2026-12-14): بقية أماكن الموقع حصرية لشركة DMS.
 * النموذج المعتمد: https://claude.ai/artifact/TW55UyXWvZrFt5Wmd5Cty4
 */
export const SELF_SERVE_PLACEMENT: SabqAdPlacement = "article_bottom";
export const SELF_SERVE_PLACEMENTS: SabqAdPlacement[] = [SELF_SERVE_PLACEMENT];

/** أقصى مدة يؤجَّل إليها بدء الإعلان. */
export const MAX_START_DELAY_DAYS = 60;

/**
 * يوم البدء الذي يختاره المعلن (YYYY-MM-DD بتوقيت الرياض) إلى لحظة منتصف ليل الرياض.
 * null = «فور الموافقة» (فارغ، أو يوم مضى أو اليوم، أو صيغة غير صحيحة). يرمي إن تجاوز الحد الأقصى.
 */
export function parseStartDay(raw: unknown, now: Date = new Date()): Date | null {
  if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [y, m, d] = raw.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  if (day.getUTCFullYear() !== y || day.getUTCMonth() !== m - 1 || day.getUTCDate() !== d) return null;
  const at = new Date(day.getTime() - 3 * 3600_000);
  if (at.getTime() <= now.getTime()) return null;
  if (at.getTime() - now.getTime() > MAX_START_DELAY_DAYS * 86400_000) throw new RangeError(`البدء خلال ${MAX_START_DELAY_DAYS} يومًا على الأكثر`);
  return at;
}

export function kindForPlacement(p: SabqAdPlacement): SabqAdKind {
  return SABQ_AD_PLACEMENTS_BY_KIND.banner.includes(p) ? "banner" : "native";
}

export type SabqAdOrderStatus = "pending_payment" | "reviewing" | "live" | "paused" | "rejected" | "done" | "cancelled";

/** حالة الطلب كما تظهر للمعلن في صفحة ما بعد الدفع. */
export function orderStatusOf(ad: SabqAdStatusInput, now: Date = new Date()): SabqAdOrderStatus {
  if (ad.status === "pending_payment") return "pending_payment";
  if (ad.status === "cancelled") return "cancelled";
  if (ad.status === "rejected") return "rejected";
  if (ad.status === "pending_approval" || ad.status === "pending" || ad.status === "draft") return "reviewing";
  const shown = displayStatus(ad, now);
  if (shown === "done") return "done";
  if (shown === "paused") return "paused";
  return "live";
}

/** يخفي معظم البريد: ab•••@domain.com */
export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes("@")) return "";
  const [user, domain] = email.split("@");
  return `${user.slice(0, 2)}•••@${domain}`;
}

/** رقم جوال سعودي بصيغة 5XXXXXXXX، أو null. يقبل 05… و+9665… و9665… */
export function normalizeSaudiMobile(raw: string | null | undefined): string | null {
  const d = String(raw ?? "")
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[^\d]/g, "");
  const m = d.match(/^(?:00966|966|0)?(5\d{8})$/);
  return m ? m[1] : null;
}
