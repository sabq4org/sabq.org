/**
 * جدول `auth_codes`: مخزن قصير العمر لرموز التحقق وتحديات 2FA حين لا يوجد Redis.
 * الإنتاج يعمل بنسختين من الـAPI بلا REDIS_URL، فالذاكرة المحلية كانت ترفض الرمز
 * الصحيح كلما وصل طلب التحقق إلى النسخة التي لم ترسله.
 *
 * المفتاح يُحفظ HMAC فقط: لا رقم جوال ولا بريد ولا توكن تحدٍّ مقروء في الجدول.
 */
import crypto from "node:crypto";
import { and, eq, gt, lt, lte, sql } from "drizzle-orm";
import { authCodes } from "@shared/schema";
import { db } from "../db";

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
let lastCleanupAt = 0;

function hashKey(key: string): string {
  const secret = process.env.OTP_HASH_SECRET || process.env.SESSION_SECRET || "sabq-auth-codes";
  return crypto.createHmac("sha256", secret).update(key).digest("hex");
}

// الوقت من قاعدة البيانات وحدها حتى لا يؤثر فرق الساعات بين النسخ.
const expiryIn = (ttlSeconds: number) => sql`now() + ${ttlSeconds}::double precision * interval '1 second'`;

export async function tableGet(key: string): Promise<string | null> {
  const [row] = await db
    .select({ value: authCodes.value })
    .from(authCodes)
    .where(and(eq(authCodes.keyHash, hashKey(key)), gt(authCodes.expiresAt, sql`now()`)))
    .limit(1);
  return row?.value ?? null;
}

export async function tableSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  const expiresAt = expiryIn(ttlSeconds);
  await db
    .insert(authCodes)
    .values({ keyHash: hashKey(key), value, expiresAt })
    .onConflictDoUpdate({ target: authCodes.keyHash, set: { value, expiresAt } });
  cleanupExpired();
}

/** SET NX: صحيح لطلب واحد فقط ما دام المفتاح ساريًا، ولو توازت الطلبات بين النسخ. */
export async function tableSetIfAbsent(key: string, value: string, ttlSeconds: number): Promise<boolean> {
  const expiresAt = expiryIn(ttlSeconds);
  const rows = await db
    .insert(authCodes)
    .values({ keyHash: hashKey(key), value, expiresAt })
    .onConflictDoUpdate({
      target: authCodes.keyHash,
      set: { value, expiresAt },
      setWhere: lte(authCodes.expiresAt, sql`now()`),
    })
    .returning({ keyHash: authCodes.keyHash });
  return rows.length === 1;
}

export async function tableDelete(key: string): Promise<void> {
  await db.delete(authCodes).where(eq(authCodes.keyHash, hashKey(key)));
}

/** تنظيف المنتهي في الخلفية، مرة كل 5 دقائق لكل نسخة؛ فشله لا يمس الدخول. */
function cleanupExpired(): void {
  const now = Date.now();
  if (now - lastCleanupAt < CLEANUP_INTERVAL_MS) return;
  lastCleanupAt = now;
  void db
    .delete(authCodes)
    .where(lt(authCodes.expiresAt, sql`now()`))
    .catch((err: unknown) => {
      console.warn("[AuthCodes] cleanup failed:", err instanceof Error ? err.name : "unknown");
    });
}
