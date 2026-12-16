// «القائمة الجانبية الحية» في لوحة التحكم (2026-12-16، تصور معتمد).
// طلب واحد كل دقيقة: GET /api/admin/sidebar-pulse. منطق خالص بلا قاعدة بيانات.
// كل رقم محجوب بصلاحية مساره الأصلي في الخادم؛ هنا الترتيب والعناوين والمجاميع فقط.

/** مفتاح system_settings لإيقاف الأرقام الحية فورًا (غياب الصف = تعمل). */
export const SIDEBAR_PULSE_SETTING = "dashboard_sidebar_pulse_enabled";

/** المرّات: العميل كل 60 ثانية، والخادم يحفظ نتيجة كل عضو 30 ثانية. */
export const SIDEBAR_PULSE_REFRESH_MS = 60_000;
export const SIDEBAR_PULSE_USER_TTL_MS = 30_000;

export interface SidebarPulsePending {
  /** مسودات المراسلين بانتظار المراجعة (تبويب «الأخبار» في المكتب). */
  reporters: number;
  /** أخبار البريد الذكي بانتظار القرار. */
  email: number;
  /** مقالات رأي بانتظار المكتب. */
  opinion: number;
  /** طلبات تعديل المراسلين. */
  editRequests: number;
  /** مقترحات التغريدات. */
  social: number;
  /** رسائل الكتّاب غير المقروءة. */
  tickets: number;
  /** أخبار موقوفة بكلمة محظورة (لمن يعتمدها فقط). */
  holds: number;
}

export interface SidebarPulseResponse {
  /** false = المفتاح مطفأ: العميل يخفي الأرقام ويبقي القائمة كما هي. */
  enabled: boolean;
  pending: SidebarPulsePending;
  /** هل يملك العضو أي طابور قرار؟ يحدد ظهور «بانتظار قرارك» (فارغ أو ممتلئ). */
  hasDecisionQueue: boolean;
  /** مهامي المفتوحة (لم تكتمل ولم تؤرشف). */
  tasksOpen: number;
  /** غير المقروء في جرس «مكتب سبق». */
  notificationsUnread: number;
  /** الرادار: لمسؤول النظام وحين يعمل الرادار. */
  radar: { newToday: number } | null;
  /** «نشرة سبق»: مسودة جاهزة تنتظر الاعتماد (لمن يملك articles.publish). */
  audioBulletin: { awaiting: boolean; title: string | null } | null;
  /** إنفاق الذكاء من السقف الشهري العام (ai_hub.view). */
  aiSpend: { percent: number; spentUsd: number; limitUsd: number } | null;
  generatedAt: string;
}

export type SidebarPendingKey = keyof SidebarPulsePending;

export interface SidebarPendingRow {
  key: SidebarPendingKey;
  label: string;
  path: string;
  count: number;
  /** red = موقوف بكلمة محظورة، والباقي كهرماني. */
  tone: "amber" | "red";
}

/** ترتيب «بانتظار قرارك» كما في التصور المعتمد. */
const PENDING_ROWS: ReadonlyArray<Omit<SidebarPendingRow, "count">> = [
  { key: "reporters", label: "مسودات المراسلين", path: "/desk#news", tone: "amber" },
  { key: "email", label: "أخبار البريد", path: "/desk#news", tone: "amber" },
  { key: "opinion", label: "مقالات رأي للمراجعة", path: "/desk#opinion", tone: "amber" },
  { key: "editRequests", label: "طلبات تعديل", path: "/desk#news", tone: "amber" },
  { key: "social", label: "مقترحات التغريدات", path: "/dashboard/social-publishing", tone: "amber" },
  { key: "tickets", label: "رسائل الكتّاب", path: "/desk#messages", tone: "amber" },
  { key: "holds", label: "موقوفة بكلمة محظورة", path: "/dashboard/publish-banned-words", tone: "red" },
];

export function safeCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function emptySidebarPending(): SidebarPulsePending {
  return { reporters: 0, email: 0, opinion: 0, editRequests: 0, social: 0, tickets: 0, holds: 0 };
}

/** الصفوف غير الصفرية فقط، بالترتيب المعتمد. */
export function buildSidebarPendingRows(pending: SidebarPulsePending | null | undefined): SidebarPendingRow[] {
  if (!pending) return [];
  return PENDING_ROWS.flatMap((row) => {
    const count = safeCount(pending[row.key]);
    return count > 0 ? [{ ...row, count }] : [];
  });
}

export function sumSidebarPending(pending: SidebarPulsePending | null | undefined): number {
  return buildSidebarPendingRows(pending).reduce((sum, row) => sum + row.count, 0);
}

/** نسبة الإنفاق من السقف (0–999، عدد صحيح). سقف غير صالح = null. */
export function spendPercent(spentUsd: number, limitUsd: number): number | null {
  if (!Number.isFinite(limitUsd) || limitUsd <= 0) return null;
  const spent = Number.isFinite(spentUsd) && spentUsd > 0 ? spentUsd : 0;
  return Math.min(999, Math.round((spent / limitUsd) * 100));
}

/** رقم الشارة: «99+» فوق 99. */
export function formatPulseCount(count: number): string {
  const n = safeCount(count);
  return n > 99 ? "99+" : String(n);
}

/** القيمة المخزّنة في system_settings: false أو {enabled:false} تطفئ. غيرها يعمل. */
export function isSidebarPulseSettingOn(value: unknown): boolean {
  if (value === false || value === "false" || value === "off") return false;
  if (value && typeof value === "object" && (value as { enabled?: unknown }).enabled === false) return false;
  return true;
}

/** «حِبر الساعة» كما في NewsroomPulseHero: بوم صباحًا، حِبر ظهرًا، أطلس مساءً. */
export function sidebarMascotForHour(hour: number): { key: "pom" | "zip" | "atlas"; name: string } {
  if (hour >= 5 && hour < 12) return { key: "pom", name: "بوم" };
  if (hour >= 12 && hour < 18) return { key: "zip", name: "حِبر" };
  return { key: "atlas", name: "أطلس" };
}

/** اسم الشهر الميلادي بالعربية لبطاقة الإنفاق. */
const AR_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
export function arabicMonthName(monthIndex: number): string {
  return AR_MONTHS[((monthIndex % 12) + 12) % 12];
}
