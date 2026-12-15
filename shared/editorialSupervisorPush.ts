/**
 * إشعار المحررين داخل تطبيق «سبق» (القارئ) عند وصول خبر من مراسل أو طلب تعديل
 * (2026-12-07). كان يصل «مكتب سبق» وحده.
 *
 * - يصل تطبيق القارئ فقط للنسخ التي تفهم الرابط الجديد؛ النسخ الأقدم كانت ستفتح
 *   شاشة المراسل الخطأ (iOS يرجع إلى articleId). لذلك نقيّد بنسخة التطبيق.
 * - من ثبّت «مكتب سبق» يبقى الإشعار عنده وحده، حتى لا يتكرر على جهازه.
 */

/** أول نسخة iOS (CFBundleShortVersionString) تفتح روابط sabq://editorial/*. */
export const SUPERVISOR_PUSH_MIN_IOS_VERSION = "10.5.0";
/** أول versionCode لأندرويد يفتح روابط sabq://editorial/*. */
export const SUPERVISOR_PUSH_MIN_ANDROID_CODE = 168;

export type SupervisorPushKind = "draft" | "edit_request";

export function supervisorPushDeepLink(input: {
  kind: SupervisorPushKind;
  articleId: string;
  requestId?: string | null;
}): string {
  if (input.kind === "edit_request" && input.requestId) {
    return `sabq://editorial/edit-request/${encodeURIComponent(input.requestId)}`;
  }
  return `sabq://editorial/news/${encodeURIComponent(input.articleId)}`;
}

function parseSemver(raw: string): number[] | null {
  const m = /^\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(raw);
  if (!m) return null;
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

function semverAtLeast(raw: string, min: string): boolean {
  const a = parseSemver(raw);
  const b = parseSemver(min);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return true;
}

/**
 * هل يفهم هذا الجهاز رابط المحرر الجديد؟ أندرويد يسجّل «10.12.2 (167)»،
 * وiOS يسجّل «10.4.4». أي قيمة غير مفهومة = لا.
 */
export function readerDeviceSupportsSupervisorPush(device: {
  provider?: string | null;
  platform?: string | null;
  appVersion?: string | null;
}): boolean {
  const version = (device.appVersion ?? "").trim();
  if (!version) return false;
  const isAndroid = device.provider === "fcm" || device.platform === "android";
  if (isAndroid) {
    const code = /\((\d+)\)\s*$/.exec(version);
    return code ? Number(code[1]) >= SUPERVISOR_PUSH_MIN_ANDROID_CODE : false;
  }
  return semverAtLeast(version, SUPERVISOR_PUSH_MIN_IOS_VERSION);
}

/**
 * أين يصل إشعار «خبر جديد / طلب تعديل» للمحرر (12-07، اختيار كل محرر):
 * - auto: «مكتب سبق» إن كان مثبتًا ونشطًا، وإلا تطبيق «سبق» (الافتراضي، بلا تكرار).
 * - reader: تطبيق «سبق» وحده.
 * - desk: «مكتب سبق» وحده.
 * - both: الاثنان.
 */
export const EDITORIAL_PUSH_TARGETS = ["auto", "reader", "desk", "both"] as const;
export type EditorialPushTarget = (typeof EDITORIAL_PUSH_TARGETS)[number];

export const EDITORIAL_PUSH_TARGET_LABELS: Record<EditorialPushTarget, string> = {
  auto: "تلقائي: مكتب سبق إن كان مثبتًا",
  reader: "تطبيق سبق",
  desk: "مكتب سبق",
  both: "الاثنان",
};

export function isEditorialPushTarget(value: unknown): value is EditorialPushTarget {
  return typeof value === "string" && (EDITORIAL_PUSH_TARGETS as readonly string[]).includes(value);
}

/** قيمة الصف المخزن ← اختيار صالح؛ غيابه أو تلفه = auto. */
export function normalizeEditorialPushTarget(value: unknown): EditorialPushTarget {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>).target : value;
  return isEditorialPushTarget(raw) ? raw : "auto";
}

export function resolveEditorialPushRoutes(
  target: EditorialPushTarget,
  hasActiveDesk: boolean,
): { reader: boolean; desk: boolean } {
  switch (target) {
    case "reader":
      return { reader: true, desk: false };
    case "desk":
      return { reader: false, desk: true };
    case "both":
      return { reader: true, desk: true };
    default:
      return { reader: !hasActiveDesk, desk: true };
  }
}
