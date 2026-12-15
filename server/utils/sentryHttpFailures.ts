/**
 * إبلاغ Sentry بردود 5xx «المُعالَجة» والطلبات العالقة.
 *
 * الخلفية (فحص 2026-12-11): Sentry الخادم مفعّل ويعمل، لكنه لا يرى إلا الأخطاء
 * التي تصل إلى `next(err)` فيلتقطها `setupExpressErrorHandler`. أغلب ردود 5xx
 * في الإنتاج لا تمر من هناك:
 *   - آلاف المعالجات تلتقط الخطأ بنفسها وترد `res.status(500|503)` مباشرة
 *     (أكثر من 2000 موضع في server/، مقابل 12 استدعاء captureException فقط)،
 *   - ردود 503 المقصودة (تدهور رشيق، single-flight لـseo-bundle، بوابات الإقلاع)،
 *   - و502 من بروكسي Render حين يعلق الطلب بلا رد (مثل /api/sports/summary)
 *     — وهذا لا يرمي أي خطأ داخل التطبيق إطلاقًا.
 * النتيجة: صفر مشكلات في Sentry لأسبوع كامل بينما Render يسجّل مئات 5xx يوميًا.
 *
 * هذا الوسيط يضيف رصدًا بحسب **المسار** لا بحسب الطلب:
 *   1. عند انتهاء الرد برمز ≥500 لم يمرّ بمعالج أخطاء Express → رسالة Sentry
 *      مجمّعة ببصمة (طريقة + نمط المسار + الرمز).
 *   2. طلب لم يُرد عليه بعد `slowMs` (افتراضيًا 15 ثانية، قبل أن يقطعه البروكسي
 *      بـ502) → تحذير «طلب عالق» ببصمة مستقلة.
 *
 * حماية الحصة: إبلاغ واحد على الأكثر لكل بصمة كل `dedupeWindowMs` لكل نسخة،
 * ويُرفق بالإبلاغ التالي عدد ما أُخفي بينهما. الخريطة محدودة الحجم.
 * لا بيانات شخصية: لا query ولا body ولا مستخدم؛ المسار يُطبَّع إلى نمطه، و
 * `beforeSend` يعقّم الحدث كالمعتاد.
 */
import type { NextFunction, Request, RequestHandler, Response, ErrorRequestHandler } from "express";

export type HttpFailureKind = "status" | "slow";

export interface HttpFailureReport {
  kind: HttpFailureKind;
  method: string;
  route: string;
  status?: number;
  durationMs: number;
  suppressedSinceLast: number;
  /**
   * 503 مقصود مع Retry-After («يُحمَّل حاليًا، أعد المحاولة»): كاش بارد بعد
   * إقلاع أو تبريد مزوّد. يُبلَّغ تحذيرًا لا خطأً حتى لا يطلق تنبيه الأولوية العالية.
   */
  retryable?: boolean;
}

export interface HttpFailureReporterOptions {
  report: (failure: HttpFailureReport) => void;
  now?: () => number;
  slowMs?: number;
  dedupeWindowMs?: number;
  maxKeys?: number;
  setTimer?: (fn: () => void, ms: number) => { unref?: () => void } | unknown;
  clearTimer?: (handle: unknown) => void;
}

/** مسارات حالتها 503 جزء من عقدها (بوابات الإقلاع والإيقاف) — ليست أعطالًا. */
const IGNORED_PATHS = new Set(["/health", "/ready", "/healthz", "/livez"]);

/** علامة يضعها معالج الأخطاء: الخطأ مرّ بـSentry عبر setupExpressErrorHandler. */
const FORWARDED_FLAG = "sabqErrorForwardedToSentry";

const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NUMERIC_SEGMENT = /^\d+$/;
const HEX_ID_SEGMENT = /^[0-9a-f]{16,}$/i;
const SAFE_SEGMENT = /^[a-z0-9_.-]{1,40}$/i;
/** عنصر نائب في نمط Express نفسه (`:slug`، `:id?`). */
const ROUTE_PARAM_SEGMENT = /^:[a-z0-9_]{1,40}\??$/i;

/**
 * نمط مسار ثابت الأبعاد يصلح بصمةً: أرقام وUUID ومعرّفات hex وأي مقطع غير
 * لاتيني أو طويل (slugs عربية) تُستبدل بعناصر نائبة، فلا تنفجر المجموعات
 * ولا يُرسل slug أو معرّف إلى Sentry.
 */
export function normalizeRoutePath(path: string): string {
  const segments = path.split("/").map((segment) => {
    if (!segment) return segment;
    if (ROUTE_PARAM_SEGMENT.test(segment)) return segment;
    if (NUMERIC_SEGMENT.test(segment)) return ":id";
    if (UUID_SEGMENT.test(segment)) return ":uuid";
    if (HEX_ID_SEGMENT.test(segment)) return ":id";
    if (!SAFE_SEGMENT.test(segment)) return ":param";
    return segment;
  });
  const normalized = segments.join("/");
  return normalized.length > 200 ? `${normalized.slice(0, 200)}…` : normalized;
}

/** نمط Express المطابق إن وُجد (`/api/articles/:slug`)، وإلا المسار مطبَّعًا. */
export function routeKeyFor(req: Pick<Request, "path" | "baseUrl"> & { route?: { path?: unknown } }): string {
  const routePath = req.route?.path;
  if (typeof routePath === "string" && routePath) {
    return normalizeRoutePath(`${req.baseUrl || ""}${routePath}`);
  }
  return normalizeRoutePath(`${req.baseUrl || ""}${req.path || ""}`);
}

export function shouldReportStatus(status: number, path: string): boolean {
  if (status < 500 || status > 599) return false;
  return !IGNORED_PATHS.has(path);
}

/**
 * 503 مع Retry-After هو عقد «أعد المحاولة بعد قليل» الذي ترسله المسارات عمدًا
 * (ملخص الرياضة وملف اللاعب أثناء كاش بارد أو تبريد API-Football). يبقى مرئيًا
 * في Sentry لكن بمستوى تحذير، لا خطأ يطلق تنبيه الأولوية العالية.
 */
export function isRetryableUnavailable(
  status: number,
  res: { getHeader?: (name: string) => unknown },
): boolean {
  if (status !== 503) return false;
  const value = typeof res.getHeader === "function" ? res.getHeader("Retry-After") : undefined;
  return value !== undefined && value !== null && String(value).trim() !== "";
}

/** يُركَّب **قبل** `Sentry.setupExpressErrorHandler` حتى لا يُبلَّغ الخطأ نفسه مرتين. */
export const markErrorForwardedToSentry: ErrorRequestHandler = (err, _req, res, next) => {
  res.locals[FORWARDED_FLAG] = true;
  next(err);
};

export function createHttpFailureReporter(options: HttpFailureReporterOptions): RequestHandler {
  const now = options.now ?? Date.now;
  const slowMs = options.slowMs ?? 15_000;
  const dedupeWindowMs = options.dedupeWindowMs ?? 10 * 60_000;
  const maxKeys = options.maxKeys ?? 500;
  const setTimer = options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((handle: unknown) => clearTimeout(handle as NodeJS.Timeout));

  const lastSent = new Map<string, { at: number; suppressed: number }>();

  function emit(fingerprintKey: string, failure: Omit<HttpFailureReport, "suppressedSinceLast">): void {
    const at = now();
    const entry = lastSent.get(fingerprintKey);
    if (entry && at - entry.at < dedupeWindowMs) {
      entry.suppressed++;
      return;
    }
    const suppressedSinceLast = entry?.suppressed ?? 0;
    lastSent.delete(fingerprintKey);
    lastSent.set(fingerprintKey, { at, suppressed: 0 });
    while (lastSent.size > maxKeys) {
      const oldest = lastSent.keys().next().value;
      if (oldest === undefined) break;
      lastSent.delete(oldest);
    }
    try {
      options.report({ ...failure, suppressedSinceLast });
    } catch {
      // الرصد أفضل جهد: لا يكسر الطلب أبدًا.
    }
  }

  return (req: Request, res: Response, next: NextFunction) => {
    if (IGNORED_PATHS.has(req.path)) return next();

    const start = now();
    let done = false;

    const timer = setTimer(() => {
      if (done || res.headersSent) return;
      const route = routeKeyFor(req);
      emit(`slow|${req.method}|${route}`, {
        kind: "slow",
        method: req.method,
        route,
        durationMs: now() - start,
      });
    }, slowMs);
    (timer as { unref?: () => void } | undefined)?.unref?.();

    const finish = () => {
      if (done) return;
      done = true;
      clearTimer(timer);
    };

    res.on("finish", () => {
      finish();
      const status = res.statusCode;
      if (!shouldReportStatus(status, req.path)) return;
      if (res.locals?.[FORWARDED_FLAG]) return;
      const route = routeKeyFor(req);
      const retryable = isRetryableUnavailable(status, res);
      emit(`status|${req.method}|${route}|${status}${retryable ? "|retry" : ""}`, {
        kind: "status",
        method: req.method,
        route,
        status,
        durationMs: now() - start,
        ...(retryable ? { retryable: true } : {}),
      });
    });
    res.on("close", finish);

    next();
  };
}
