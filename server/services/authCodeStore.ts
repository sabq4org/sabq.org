/**
 * مخزن مشترك قصير العمر لرموز التحقق وتحديات 2FA. الترتيب:
 *   1. Redis إن كان متصلًا.
 *   2. جدول `auth_codes` في Postgres (وضع الإنتاج الحالي: نسختان بلا Redis).
 *   3. ذاكرة العملية: فقط إن لم يُنشأ الجدول بعد (أو بلا صلاحية عليه).
 * خطأ قاعدة عابر يُرمى للمستدعي ولا يتحول إلى الذاكرة: التحول الصامت يعيد
 * رفض الرموز الصحيحة ويضاعف حد المحاولات.
 */
import { getRedisClient } from "../redis";
import { tableDelete, tableGet, tableSet, tableSetIfAbsent } from "./authCodeTable";

const memory = new Map<string, { value: string; expiresAt: number }>();
let lastMissingTableWarningAt = 0;

function memoryGet(key: string): string | null {
  const now = Date.now();
  for (const [k, e] of memory) if (e.expiresAt <= now) memory.delete(k);
  return memory.get(key)?.value ?? null;
}
function memorySet(key: string, value: string, ttlSeconds: number): void {
  memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}

/** 42P01 = الجدول غير موجود، 42501 = بلا صلاحية. Drizzle يضع خطأ Postgres في cause. */
function isTableUnavailable(err: unknown): boolean {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  const code = e?.code ?? e?.cause?.code;
  return code === "42P01" || code === "42501";
}

async function viaTable<T>(run: () => Promise<T>, fallback: () => T): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (!isTableUnavailable(err)) throw err;
    const now = Date.now();
    if (now - lastMissingTableWarningAt > 60_000) {
      lastMissingTableWarningAt = now;
      console.error("[AuthCodes] auth_codes table unavailable — using per-process memory (run migrations/20261222_auth_codes.sql)");
    }
    return fallback();
  }
}

export async function authCodeGet(key: string): Promise<string | null> {
  const redis = getRedisClient();
  if (redis) return redis.get(key);
  return viaTable(() => tableGet(key), () => memoryGet(key));
}

export async function authCodeSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.set(key, value, { expiration: { type: "EX", value: ttlSeconds } });
    return;
  }
  await viaTable(() => tableSet(key, value, ttlSeconds), () => memorySet(key, value, ttlSeconds));
}

/** يحجز المفتاح إن لم يكن محجوزًا. ذرّي بين النسخ. */
export async function authCodeClaim(key: string, ttlSeconds: number): Promise<boolean> {
  const redis = getRedisClient();
  if (redis) return (await redis.setLock(key, "1", ttlSeconds * 1000)) === "OK";
  return viaTable(
    () => tableSetIfAbsent(key, "1", ttlSeconds),
    () => {
      if (memoryGet(key) !== null) return false;
      memorySet(key, "1", ttlSeconds);
      return true;
    },
  );
}

export async function authCodeDelete(key: string): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.del(key);
    return;
  }
  await viaTable(() => tableDelete(key), () => { memory.delete(key); });
}

/** للاختبارات فقط. */
export function __resetAuthCodeMemory(): void {
  memory.clear();
}
