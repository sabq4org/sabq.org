/**
 * دفع موجّه لتطبيق بعينه عند وجود أكثر من تطبيق على حساب العضو نفسه.
 *
 * لا نستعمل sportsAlertsService هنا لأنه يحصر التوصيل في حزمة VARA. هذه
 * الطبقة لا تستهدف إلا الصفوف التي تحمل bundleId مطابقًا صراحةً. أثناء
 * ترحيل Android نقبل وسم المجلس القديم وحزم تطبيق سبق الأصلية الجديدة، مع
 * إبقاء VARA خارج هذا الجمهور.
 */
import { and, eq, inArray } from "drizzle-orm";
import { pushDevices } from "@shared/schema";
import { db } from "../db";
import {
  createCustomNotificationPayload,
  deactivateInvalidDevices,
  sendPushNotification,
} from "./apnsService";
import {
  sendToFcmTargets,
} from "./fcmService";
import { SABQ_ANDROID_BUNDLE_IDS } from "./fcmRouting";
import {
  GULF_CUP_BUNDLE_ID,
  SABQ_DESK_BUNDLE_ID,
  SABQ_READER_BUNDLE_ID,
} from "./deviceRegistrationPolicy";

export { GULF_CUP_BUNDLE_ID, SABQ_DESK_BUNDLE_ID, SABQ_READER_BUNDLE_ID };

export interface UserAppPushMessage {
  title: string;
  body: string;
  type: string;
  deeplink: string;
  data?: Record<string, string>;
  collapseId?: string;
  /** passive = الساعات الهادئة في الديسك: يصل بلا صوت ولا يضيء الشاشة. */
  interruptionLevel?: "passive" | "active" | "time-sensitive";
  /** فئة إشعار APNs (أزرار iOS)؛ لا أثر لها على أندرويد. */
  category?: string;
  articleId?: string;
  /**
   * رقم أيقونة التطبيق (aps.badge، iOS فقط). إشعارات «مكتب سبق» تحسبه
   * تلقائيًا عند غيابه؛ بقية التطبيقات لا ترسل رقمًا إلا إذا مُرِّر صراحة.
   */
  badge?: number;
}

const DESK_BADGE_TIMEOUT_MS = 3000;

/**
 * رقم أيقونة «مكتب سبق» للمستلم: مجموع GET /api/v1/staff/counts نفسه.
 * استيراد متأخر (الخدمة تستورد staffAppService الذي يستورد هذا الملف).
 * أي فشل أو تأخر = undefined، فيُرسل الإشعار بلا رقم ولا يتعطل.
 */
async function resolveDeskBadge(userId: string): Promise<number | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { getStaffDeskBadgeForUser } = await import("./staffDeskCountsService");
    const badge = await Promise.race([
      getStaffDeskBadgeForUser(userId),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), DESK_BADGE_TIMEOUT_MS);
      }),
    ]);
    return typeof badge === "number" ? badge : undefined;
  } catch {
    return undefined;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface UserAppPushResult {
  attempted: number;
  sent: number;
  failed: number;
  errors: string[];
}

/** يرسل إشعارًا إلى أجهزة المستخدم المسجّلة للحزمة المطلوبة فقط. */
export async function sendPushToUserApp(
  userId: string,
  bundleId: string,
  message: UserAppPushMessage,
): Promise<UserAppPushResult> {
  return sendPushToUserApps(userId, [bundleId], message);
}

export interface PushDeviceInfo {
  token: string;
  provider: string;
  bundleId: string | null;
  platform: string;
  appVersion: string | null;
}

async function sendPushToUserApps(
  userId: string,
  bundleIds: string[],
  message: UserAppPushMessage,
  deviceFilter?: (device: PushDeviceInfo) => boolean,
): Promise<UserAppPushResult> {
  const rows = await db
    .select({
      token: pushDevices.deviceToken,
      provider: pushDevices.tokenProvider,
      bundleId: pushDevices.bundleId,
      platform: pushDevices.platform,
      appVersion: pushDevices.appVersion,
    })
    .from(pushDevices)
    .where(
      and(
        eq(pushDevices.userId, userId),
        inArray(pushDevices.bundleId, bundleIds),
        eq(pushDevices.isActive, true),
      ),
    );

  // قد يبقى أكثر من صف قديم بالتوكن نفسه؛ منع التكرار هنا خط دفاع أخير.
  // صفوف أندرويد القديمة سُجّلت خطأً كـ apns (التطبيق لم يرسل provider)؛
  // حزمة أندرويد تعني FCM دائمًا مهما قال العمود.
  const normalized = rows.map((row) =>
    row.bundleId && SABQ_ANDROID_BUNDLE_IDS.has(row.bundleId) ? { ...row, provider: "fcm" } : row,
  );
  const eligible = deviceFilter ? normalized.filter(deviceFilter) : normalized;
  const devices = Array.from(
    new Map(eligible.map((row) => [`${row.provider}:${row.token}`, row])).values(),
  );
  if (devices.length === 0) return { attempted: 0, sent: 0, failed: 0, errors: [] };

  const result: UserAppPushResult = {
    attempted: devices.length,
    sent: 0,
    failed: 0,
    errors: [],
  };

  const apns = devices.filter((row) => row.provider === "apns");
  if (apns.length > 0) {
    // «مكتب سبق» وحده: الرقم مع الإشعار يساوي مجموع /counts للمستلم.
    const isDeskOnly = bundleIds.length === 1 && bundleIds[0] === SABQ_DESK_BUNDLE_ID;
    const badge = message.badge ?? (isDeskOnly ? await resolveDeskBadge(userId) : undefined);
    const payload = createCustomNotificationPayload(message.title, message.body, {
      deeplink: message.deeplink,
      type: message.type,
      priority: message.interruptionLevel ?? "active",
      category: message.category,
      articleId: message.articleId,
      ...(badge !== undefined ? { badge } : {}),
    });
    if (message.interruptionLevel === "passive") payload.aps.sound = undefined;
    Object.assign(payload, message.data ?? {});

    const responses = await Promise.all(
      apns.map((row) =>
        sendPushNotification(row.token, payload, {
          topic: row.bundleId ?? bundleIds[0],
          pushType: "alert",
          // APNs alert pushes use immediate transport priority; the user-facing
          // interruption level (active/time-sensitive) remains in aps separately.
          priority: "10",
          collapseId: message.collapseId,
        }),
      ),
    );
    const invalidTokens: string[] = [];
    for (const [index, response] of responses.entries()) {
      if (response.success) result.sent++;
      else {
        result.failed++;
        if (response.reason) result.errors.push(response.reason);
        if (response.reason === "Unregistered" || response.reason === "BadDeviceToken") {
          invalidTokens.push(apns[index].token);
        }
      }
    }
    if (invalidTokens.length > 0) await deactivateInvalidDevices(invalidTokens);
  }

  const fcm = devices.filter((row) => row.provider === "fcm");
  if (fcm.length > 0) {
    const response = await sendToFcmTargets(
      fcm.map((row) => ({ token: row.token, bundleId: row.bundleId })),
      {
        title: message.title,
        body: message.body,
        data: {
          type: message.type,
          deeplink: message.deeplink,
          ...message.data,
        },
      },
      undefined,
      {
        androidDataOnly: true,
        // A kickoff reminder that was offline for hours is misinformation;
        // the inbox copy remains available without a stale tray banner.
        ttlSeconds: message.type === "gc.majlis.reminder" ? 15 * 60 : 24 * 60 * 60,
        collapseKey: message.collapseId,
      },
    );
    result.sent += response.successCount;
    result.failed += response.failureCount;
    result.errors.push(
      ...response.results.flatMap((item) => (item.error ? [item.error] : [])),
    );
    const invalidTokens = response.results
      .filter((item) => item.errorCategory === "invalid_token" || item.errorCategory === "unregistered")
      .map((item) => item.token);
    if (invalidTokens.length > 0) await deactivateInvalidDevices(invalidTokens);
  }

  return result;
}

/**
 * إشعار لتطبيق القارئ «سبق» على المنصتين: iOS (com.sabq.sabqorg) وأندرويد
 * (com.sabqorg.sabq). تطبيق «مكتب سبق» والتطبيقات الرياضية خارج الجمهور.
 */
export function sendPushToSabqReaderApps(
  userId: string,
  message: UserAppPushMessage,
): Promise<UserAppPushResult> {
  return sendPushToUserApps(
    userId,
    [SABQ_READER_BUNDLE_ID, ...SABQ_ANDROID_BUNDLE_IDS],
    message,
  );
}

/**
 * مثل sendPushToSabqReaderApps لكن لأجهزة يقبلها المرشّح فقط (مثلًا نسخة
 * التطبيق التي تفهم رابطًا جديدًا).
 */
export function sendPushToSabqReaderAppsWhere(
  userId: string,
  message: UserAppPushMessage,
  deviceFilter: (device: PushDeviceInfo) => boolean,
): Promise<UserAppPushResult> {
  return sendPushToUserApps(
    userId,
    [SABQ_READER_BUNDLE_ID, ...SABQ_ANDROID_BUNDLE_IDS],
    message,
    deviceFilter,
  );
}

export function sendGulfCupPush(
  userId: string,
  message: UserAppPushMessage,
): Promise<UserAppPushResult> {
  return sendPushToUserApps(
    userId,
    [GULF_CUP_BUNDLE_ID, ...SABQ_ANDROID_BUNDLE_IDS],
    message,
  );
}
