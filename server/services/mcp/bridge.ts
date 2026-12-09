/**
 * جسر الموصل إلى مسارات اللوحة: يرسل طلبًا داخليًا (loopback) إلى نفس العملية
 * بهوية الموظف صاحب التوكن، فتطبّق كل المسارات صلاحياتها المعتادة عليه.
 *
 * الأمان: رمز لمرة واحدة (nonce) يعيش في ذاكرة هذه العملية فقط 30 ثانية،
 * مربوط بالطريقة والمسار والمستخدم، ويُقبل فقط من عنوان loopback. Cloudflare
 * لا يصل إلى 127.0.0.1، والرمز لا يخرج من العملية.
 * docs/systems/mcp-connector/SYSTEM.md
 */
import { randomBytes } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { signProxyHeaders } from "../../utils/trustedProxyIp";

export const MCP_BRIDGE_HEADER = "x-sabq-mcp-bridge";
const NONCE_TTL_MS = 30_000;
const MAX_PENDING = 500;
const CALL_TIMEOUT_MS = 30_000;
const MAX_RESPONSE_BYTES = 512 * 1024;

interface PendingBridgeCall {
  userId: string;
  method: string;
  path: string;
  botName: string;
  tokenId?: string;
  expiresAt: number;
}

const pending = new Map<string, PendingBridgeCall>();

function sweep(now = Date.now()) {
  for (const [nonce, call] of pending) if (call.expiresAt <= now) pending.delete(nonce);
}

export function issueBridgeNonce(call: Omit<PendingBridgeCall, "expiresAt">): string {
  sweep();
  if (pending.size >= MAX_PENDING) throw new Error("bridge_busy");
  const nonce = randomBytes(32).toString("base64url");
  pending.set(nonce, { ...call, expiresAt: Date.now() + NONCE_TTL_MS });
  return nonce;
}

/** للاختبارات فقط. */
export function _resetBridgeForTests() {
  pending.clear();
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export function isLoopbackSocket(req: Pick<Request, "socket">): boolean {
  // عنوان المقبس الفعلي، لا req.ip (الذي يتأثر بـX-Forwarded-For).
  return LOOPBACK.has(req.socket?.remoteAddress ?? "");
}

/** فحص خفيف بلا استهلاك: يُستعمل في محددات المعدل التي تعمل قبل المصادقة. */
export function isMcpBridgeCandidate(req: Request): boolean {
  const header = req.headers[MCP_BRIDGE_HEADER];
  return typeof header === "string" && pending.has(header) && isLoopbackSocket(req);
}

/** يستهلك الرمز ويعيد بيانات النداء إن طابق الطريقة والمسار. */
export function consumeBridgeNonce(req: Request): PendingBridgeCall | null {
  const header = req.headers[MCP_BRIDGE_HEADER];
  if (typeof header !== "string") return null;
  const call = pending.get(header);
  if (!call) return null;
  pending.delete(header);
  if (call.expiresAt <= Date.now()) return null;
  if (!isLoopbackSocket(req)) return null;
  const path = (req.originalUrl || req.url).split("?", 1)[0];
  if (call.method !== req.method || call.path !== path) return null;
  return call;
}

export type BridgeUserLoader = (userId: string) => Promise<Express.User | null>;

/**
 * يُركّب في أول سلسلة المصادقة (setupAuth). طلب يحمل الترويسة إما أن يُقبل
 * بهوية الموظف ويتخطى الجلسة، أو يُرفض 403 — لا يكمل كطلب مجهول أبدًا.
 */
export function createBridgeIdentityMiddleware(loadUser: BridgeUserLoader) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.headers[MCP_BRIDGE_HEADER] === undefined) return next();
    const call = consumeBridgeNonce(req);
    if (!call) {
      res.status(403).json({ message: "Forbidden" });
      return;
    }
    try {
      const user = await loadUser(call.userId);
      if (!user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }
      const r = req as unknown as Record<string, unknown>;
      r.user = user;
      r.isAuthenticated = () => true;
      r.isUnauthenticated = () => false;
      r.sabqMcpBridge = { botName: call.botName, userId: call.userId, tokenId: call.tokenId };
      // جلسة صورية لا تُحفظ: بعض المسارات تقرأ req.session، ولا نريد صف جلسة لكل نداء.
      if (!r.session) {
        r.session = {
          save: (cb?: (err?: unknown) => void) => cb?.(),
          regenerate: (cb?: (err?: unknown) => void) => cb?.(),
          destroy: (cb?: (err?: unknown) => void) => cb?.(),
          reload: (cb?: (err?: unknown) => void) => cb?.(),
          touch: () => undefined,
        };
      }
      return next();
    } catch {
      res.status(503).json({ message: "Service unavailable" });
    }
  };
}

export function isMcpBridgeRequest(req: Request): boolean {
  return Boolean((req as Request & { sabqMcpBridge?: unknown }).sabqMcpBridge);
}

export interface BridgeCallResult {
  status: number;
  contentType: string;
  text: string;
  truncated: boolean;
}

function loopbackPort(): number {
  return (globalThis as { __sabqPort?: number }).__sabqPort || parseInt(process.env.PORT || "5000", 10);
}

/** ينفّذ النداء على نفس العملية. لا يمرر أي ترويسة من العميل ولا يتبع التحويلات. */
export async function executeBridgeCall(input: {
  method: string;
  path: string;
  query: string;
  body?: unknown;
  userId: string;
  botName: string;
  tokenId?: string;
}): Promise<BridgeCallResult> {
  const nonce = issueBridgeNonce({ userId: input.userId, method: input.method, path: input.path, botName: input.botName, tokenId: input.tokenId });
  const hasBody = input.method !== "GET" && input.body !== undefined;
  const response = await fetch(`http://127.0.0.1:${loopbackPort()}${input.path}${input.query}`, {
    method: input.method,
    headers: {
      // بوابة الأصل (EDGE_PROXY_GATE_REQUIRED) تقبل النداءات الداخلية الموقّعة كما في الإحماء.
      ...signProxyHeaders(input.method, `${input.path}${input.query}`),
      accept: "application/json",
      [MCP_BRIDGE_HEADER]: nonce,
      ...(hasBody ? { "content-type": "application/json" } : {}),
    },
    body: hasBody ? JSON.stringify(input.body) : undefined,
    redirect: "manual",
    signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (/text\/event-stream|octet-stream|application\/pdf|image\/|audio\/|video\/|zip/i.test(contentType)) {
    await response.body?.cancel().catch(() => undefined);
    return { status: response.status, contentType, text: "[رد غير نصي (ملف أو بث) لا يدعمه الموصل]", truncated: false };
  }
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  let truncated = false;
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) {
        truncated = true;
        await reader.cancel().catch(() => undefined);
        break;
      }
      chunks.push(value);
    }
  }
  return { status: response.status, contentType, text: Buffer.concat(chunks).toString("utf8"), truncated };
}
