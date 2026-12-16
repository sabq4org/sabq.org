/**
 * تشفير أسرار الموصلات — AES-256-GCM، نفس نمط socialPublishing/tokenCrypto.
 * المفتاح مشتق من CONNECTORS_SECRET (وإلا SESSION_SECRET كاحتياط) فلا يلزم متغير جديد.
 * الأسرار لا تُعاد للصفحة أبدًا؛ تُعرض آخر أربعة أحرف فقط.
 */
import crypto from "crypto";

export type ConnectorSecret =
  | { kind: "key"; key: string }
  | {
      kind: "oauth";
      accessToken: string;
      refreshToken?: string;
      /** ms since epoch */
      expiresAt?: number;
      clientId: string;
      clientSecret?: string;
      tokenEndpoint: string;
      resource?: string;
    };

/** حالة تسجيل دخول جارية (بين «سجّل الدخول» والعودة من الخدمة). */
export interface OAuthPending {
  verifier: string;
  clientId: string;
  clientSecret?: string;
  tokenEndpoint: string;
  redirectUri: string;
  resource: string;
  userId: string;
}

function cryptoKey(): Buffer | null {
  const secret = process.env.CONNECTORS_SECRET || process.env.SESSION_SECRET;
  if (!secret) return null;
  return crypto.createHash("sha256").update(`sabq-connectors:${secret}`).digest();
}

export function encryptionReady(): boolean {
  return cryptoKey() !== null;
}

export function encryptJson(value: unknown): string {
  const key = cryptoKey();
  if (!key) throw new Error("مفتاح تشفير الموصلات غير مضبوط على الخادم");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${ct.toString("base64")}`;
}

export function decryptJson<T>(encrypted: string | null | undefined): T | null {
  if (!encrypted) return null;
  const key = cryptoKey();
  if (!key) return null;
  try {
    const [version, ivB64, tagB64, ctB64] = encrypted.split(":");
    if (version !== "v1") return null;
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const plain = Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]).toString("utf8");
    return JSON.parse(plain) as T;
  } catch {
    return null;
  }
}

export function secretHint(secret: string): string {
  const s = secret.trim();
  return s.length >= 8 ? `…${s.slice(-4)}` : "…";
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

/** ينظف نص الخطأ من أي رمز أو مفتاح قبل تخزينه أو عرضه. */
export function redactSecrets(input: string, maxLength = 400): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/(access_token|refresh_token|client_secret|code_verifier|code|api_key|apikey|key|token)=[^&\s"']+/gi, "$1=[redacted]")
    .replace(/"(access_token|refresh_token|client_secret|api_key|token)"\s*:\s*"[^"]*"/gi, '"$1":"[redacted]"')
    .slice(0, maxLength);
}
