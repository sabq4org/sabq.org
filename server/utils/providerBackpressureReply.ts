import type { Response } from "express";
import {
  getApiFootballRetryAfterMs,
  isApiFootballBackpressureError,
} from "../services/apiFootballClient";
import { warnThrottled } from "./throttledWarn";

const MIN_RETRY_SECONDS = 2;
const MAX_RETRY_SECONDS = 60;

/**
 * بعد كل نشر يبدأ كاش withSWR فارغًا على كل نسخة، ويطلق التسخين موجة نداءات
 * تفتح تهدئة API-Football (15ث). أي طلب في تلك النافذة كان يرد 502 «تعذّر»
 * رغم أن العطل مؤقت ومقصود. هنا نرده 503 + Retry-After + no-store: عقد «أعد
 * المحاولة بعد قليل» الذي يعرفه العملاء ويبلّغه Sentry تحذيرًا لا خطأ.
 *
 * يرجع true إن تولّى الرد؛ أي خطأ آخر يبقى للمستدعي (502 كما هو).
 */
export function replyProviderBackpressure(
  res: Response,
  error: unknown,
  logTag: string,
  message: string,
): boolean {
  if (!isApiFootballBackpressureError(error)) return false;
  const seconds = Math.min(
    MAX_RETRY_SECONDS,
    Math.max(MIN_RETRY_SECONDS, Math.ceil(getApiFootballRetryAfterMs() / 1000)),
  );
  warnThrottled(
    `provider-backpressure:${logTag}`,
    `[${logTag}] provider cooling down, cold cache → 503 (Retry-After ${seconds}s): ${(error as Error).message}`,
  );
  res.set("Cache-Control", "no-store");
  res.set("Retry-After", String(seconds));
  res.status(503).json({ message, retryAfterSeconds: seconds });
  return true;
}
