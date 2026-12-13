/**
 * دخول المعلنين برمز من 6 أرقام يصل بالبريد (بلا كلمة مرور).
 * المعلن الذي طلب إعلانه من «أعلن معنا» ليس له كلمة مرور يعرفها، فهذا طريقه الوحيد للوحة.
 *
 * - الرمز مهشّر (sha256 + سر + salt) في Redis (ذاكرة محليًا) بمفتاح advcode:{email}، صالح 10 دقائق.
 * - 5 محاولات تحقق لكل رمز، كل محاولة تحجز خانة SET NX مستقلة (الطلبات المتوازية لا تتجاوز الحد).
 * - حد إرسال: رسالة كل 60 ثانية، و5 رسائل لكل بريد خلال 15 دقيقة.
 * - لا نكشف هل البريد مسجل: الرد واحد، والرسالة تُرسل فقط لحساب معلن فعّال.
 * النموذج المعتمد: https://claude.ai/artifact/5UC7wY18GGGWfXK5qzSxAU
 */
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { advertiserProfiles } from "@shared/schema";
import { getRedisSessionAdapter } from "../redis";
import { sendEmailNotification } from "./email";

export const ADV_CODE_TTL_SECONDS = 10 * 60;
export const ADV_CODE_MAX_ATTEMPTS = 5;
export const ADV_CODE_COOLDOWN_SECONDS = 60;
export const ADV_CODE_WINDOW_SECONDS = 15 * 60;
export const ADV_CODE_MAX_PER_WINDOW = 5;

interface CodeRecord {
  hash: string;
  salt: string;
  advertiserId: string;
  expiresAt: number;
}
interface SendLog {
  count: number;
  lastSentAt: number;
  windowEndsAt: number;
}

const memory = new Map<string, { value: string; expiresAt: number }>();
function sweep() {
  const now = Date.now();
  for (const [k, e] of memory) if (e.expiresAt <= now) memory.delete(k);
}
async function kvGet(key: string): Promise<string | null> {
  const redis = getRedisSessionAdapter();
  if (redis) return redis.get(key);
  sweep();
  const e = memory.get(key);
  return e && e.expiresAt > Date.now() ? e.value : null;
}
async function kvSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  const redis = getRedisSessionAdapter();
  if (redis) {
    await redis.set(key, value, { expiration: { type: "EX", value: ttlSeconds } });
    return;
  }
  memory.set(key, { value, expiresAt: Date.now() + ttlSeconds * 1000 });
}
async function kvDel(key: string): Promise<void> {
  const redis = getRedisSessionAdapter();
  if (redis) {
    await redis.del(key);
    return;
  }
  memory.delete(key);
}
async function claimSlot(key: string, ttlSeconds: number): Promise<boolean> {
  const redis = getRedisSessionAdapter();
  if (redis) return (await redis.setLock(key, "1", ttlSeconds * 1000)) === "OK";
  sweep();
  if (memory.has(key)) return false;
  memory.set(key, { value: "1", expiresAt: Date.now() + ttlSeconds * 1000 });
  return true;
}

export function normalizeAdvertiserEmail(raw: unknown): string | null {
  const v = String(raw ?? "").trim().toLowerCase();
  if (v.length < 5 || v.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null;
}

const codeKey = (email: string) => `advcode:${email}`;
const sendKey = (email: string) => `advcodesend:${email}`;
function secret(): string {
  return process.env.OTP_HASH_SECRET || process.env.SESSION_SECRET || "sabq-advertiser-code";
}
function hashCode(code: string, salt: string): string {
  return crypto.createHash("sha256").update(`${secret()}:adv:${salt}:${code}`).digest("hex");
}
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export const ADV_CODE_SEND_TIMEOUT_MS = 15_000;
export const ADV_CODE_MAX_IN_FLIGHT = 20;
let inFlight = 0;

/** مهلة وحد تزامن حول مزوّد البريد: مزوّد معلّق لا يحبس الطلبات والاتصالات. */
async function sendWithLimits(o: { to: string; subject: string; text: string; html: string }): Promise<{ success: boolean }> {
  if (inFlight >= ADV_CODE_MAX_IN_FLIGHT) return { success: false };
  inFlight++;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      sendEmailNotification(o),
      new Promise<{ success: boolean }>((resolve) => {
        timer = setTimeout(() => resolve({ success: false }), ADV_CODE_SEND_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
    inFlight--;
  }
}

export interface SendCodeResult {
  ok: boolean;
  message: string;
  retryAfterSeconds?: number;
}

/** يرسل رمز الدخول إن كان البريد لحساب معلن فعّال. الرد نفسه في الحالتين. لا يرمي. */
export async function sendAdvertiserLoginCode(email: string): Promise<SendCodeResult> {
  const now = Date.now();
  const generic: SendCodeResult = { ok: true, message: "إن كان البريد مسجلًا لدينا فسيصلك الرمز خلال دقيقة." };
  const raw = await kvGet(sendKey(email));
  let log: SendLog = raw ? JSON.parse(raw) : { count: 0, lastSentAt: 0, windowEndsAt: now + ADV_CODE_WINDOW_SECONDS * 1000 };
  if (log.windowEndsAt <= now) log = { count: 0, lastSentAt: 0, windowEndsAt: now + ADV_CODE_WINDOW_SECONDS * 1000 };
  const since = (now - log.lastSentAt) / 1000;
  if (log.lastSentAt && since < ADV_CODE_COOLDOWN_SECONDS) {
    const wait = Math.ceil(ADV_CODE_COOLDOWN_SECONDS - since);
    return { ok: false, message: `أرسلنا رمزًا قبل قليل. اطلب غيره بعد ${wait} ثانية.`, retryAfterSeconds: wait };
  }
  if (log.count >= ADV_CODE_MAX_PER_WINDOW) {
    const wait = Math.ceil((log.windowEndsAt - now) / 1000);
    return { ok: false, message: "طلبت رموزًا كثيرة. حاول بعد قليل.", retryAfterSeconds: wait };
  }
  // نسجل المحاولة أيًّا كانت النتيجة، حتى لا يصير الحد طريقة لمعرفة البريد المسجل.
  const ttlLeft = Math.max(60, Math.ceil((log.windowEndsAt - now) / 1000));
  await kvSet(sendKey(email), JSON.stringify({ ...log, count: log.count + 1, lastSentAt: now }), ttlLeft);

  const [profile] = await db
    .select({ id: advertiserProfiles.id, name: advertiserProfiles.name, isActive: advertiserProfiles.isActive })
    .from(advertiserProfiles)
    .where(eq(advertiserProfiles.email, email))
    .limit(1);
  if (!profile || !profile.isActive) return { ...generic, retryAfterSeconds: ADV_CODE_COOLDOWN_SECONDS };

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const salt = crypto.randomBytes(8).toString("hex");
  const record: CodeRecord = { hash: hashCode(code, salt), salt, advertiserId: profile.id, expiresAt: now + ADV_CODE_TTL_SECONDS * 1000 };
  const text = [
    `مرحبًا ${profile.name}،`,
    `رمز دخولك إلى حساب المعلن في سبق: ${code}`,
    "صالح 10 دقائق. لا تشاركه مع أحد.",
    "إن لم تطلبه فتجاهل هذه الرسالة.",
  ].join("\n\n");
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.8;color:#1B2B3A">
<p>مرحبًا،</p><p>رمز دخولك إلى حساب المعلن في سبق:</p>
<p style="font-size:30px;font-weight:700;letter-spacing:6px;direction:ltr;text-align:right">${code}</p>
<p>صالح 10 دقائق. لا تشاركه مع أحد.</p><p style="color:#6B7A89;font-size:13px">إن لم تطلبه فتجاهل هذه الرسالة. إعلانات سبق</p></div>`;
  // العنوان بلا الرمز: sendEmailNotification يسجّل العنوان في سجلات الإنتاج.
  const sent = await sendWithLimits({ to: email, subject: "رمز الدخول إلى حساب المعلن في سبق", text, html });
  if (!sent.success) {
    console.error("[advertiser-code] email send failed");
    return { ok: false, message: "تعذر إرسال الرمز الآن. حاول بعد قليل." };
  }
  await kvSet(codeKey(email), JSON.stringify(record), ADV_CODE_TTL_SECONDS);
  return { ...generic, retryAfterSeconds: ADV_CODE_COOLDOWN_SECONDS };
}

export type VerifyCodeResult = { ok: true; advertiserId: string } | { ok: false; message: string };

/** يتحقق من الرمز؛ النجاح يحذفه (استخدام واحد). */
export async function verifyAdvertiserLoginCode(email: string, rawCode: string): Promise<VerifyCodeResult> {
  const code = String(rawCode ?? "")
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/\D/g, "");
  const key = codeKey(email);
  const raw = await kvGet(key);
  if (!raw) return { ok: false, message: "الرمز غير صحيح أو انتهت صلاحيته. اطلب رمزًا جديدًا." };
  const record: CodeRecord = JSON.parse(raw);
  if (record.expiresAt <= Date.now()) {
    await kvDel(key);
    return { ok: false, message: "انتهت صلاحية الرمز. اطلب رمزًا جديدًا." };
  }
  const ttl = Math.max(1, Math.ceil((record.expiresAt - Date.now()) / 1000));
  let slot = 0;
  for (let i = 1; i <= ADV_CODE_MAX_ATTEMPTS; i++) {
    if (await claimSlot(`${key}:try:${record.salt}:${i}`, ttl)) {
      slot = i;
      break;
    }
  }
  if (!slot) {
    await kvDel(key);
    return { ok: false, message: "محاولات كثيرة. اطلب رمزًا جديدًا." };
  }
  if (code.length === 6 && safeEqual(hashCode(code, record.salt), record.hash)) {
    // استهلاك ذرّي: طلبان متزامنان بالرمز الصحيح، أولهما فقط يحجز «used» (SET NX).
    const first = await claimSlot(`${key}:used:${record.salt}`, ttl);
    await kvDel(key);
    if (!first) return { ok: false, message: "استُخدم هذا الرمز. اطلب رمزًا جديدًا." };
    const [profile] = await db
      .select({ id: advertiserProfiles.id, isActive: advertiserProfiles.isActive })
      .from(advertiserProfiles)
      .where(eq(advertiserProfiles.id, record.advertiserId))
      .limit(1);
    if (!profile || !profile.isActive) return { ok: false, message: "الحساب غير متاح. تواصل معنا." };
    return { ok: true, advertiserId: profile.id };
  }
  if (slot >= ADV_CODE_MAX_ATTEMPTS) {
    await kvDel(key);
    return { ok: false, message: "محاولات كثيرة. اطلب رمزًا جديدًا." };
  }
  return { ok: false, message: "الرمز غير صحيح" };
}

/** للاختبارات فقط. */
export function __resetAdvertiserCodeMemory() {
  memory.clear();
}
