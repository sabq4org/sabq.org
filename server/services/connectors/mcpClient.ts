/**
 * عميل MCP مختصر (Streamable HTTP) بلا اعتماديات جديدة:
 * initialize ← notifications/initialized ← tools/list | tools/call. الرد JSON أو SSE.
 * كل اتصال يمر بحارس SSRF: https فقط، ولا عناوين داخلية بعد حل الاسم، ولا تحويلات.
 */
import { lookup } from "dns/promises";
import { isInternalHost } from "@shared/connectors";
import { redactSecrets } from "./secrets";

const PROTOCOL_VERSION = "2025-06-18";
const MAX_BODY_BYTES = 2_000_000;
const DEFAULT_TIMEOUT_MS = 20_000;

export class McpCallError extends Error {
  constructor(
    message: string,
    public status: number | null,
    /** 401/403 أو رفض الرمز: يحتاج تسجيل دخول من جديد. */
    public authFailed = false,
  ) {
    super(message);
  }
}

export interface McpToolInfo {
  name: string;
  title?: string;
  description?: string;
  readOnly: boolean;
  inputSchema?: unknown;
}

/** يمنع الاتصال بعناوين داخلية حتى لو كان الاسم يشير إليها (DNS). */
export async function assertPublicUrl(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (u.protocol !== "https:") throw new McpCallError("الرابط يجب أن يكون https", null);
  if (isInternalHost(u.hostname)) throw new McpCallError("لا يُسمح بعناوين داخلية", null);
  try {
    const addrs = await lookup(u.hostname, { all: true });
    if (!addrs.length || addrs.some((a) => isInternalHost(a.address))) {
      throw new McpCallError("الرابط يشير إلى عنوان داخلي", null);
    }
  } catch (err) {
    if (err instanceof McpCallError) throw err;
    throw new McpCallError("تعذر الوصول إلى عنوان الخدمة", null);
  }
  return u;
}

/** fetch آمن: حارس SSRF + مهلة + بلا تحويلات + حد لحجم الرد. */
export async function safeFetch(url: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<{ res: Response; text: string }> {
  await assertPublicUrl(url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, redirect: "manual", signal: controller.signal });
    if (res.status >= 300 && res.status < 400) {
      throw new McpCallError("الخدمة حوّلت الطلب إلى عنوان آخر؛ تأكد من الرابط", res.status);
    }
    const text = await readLimited(res);
    return { res, text };
  } catch (err) {
    if (err instanceof McpCallError) throw err;
    if ((err as Error)?.name === "AbortError") throw new McpCallError("انتهت مهلة الاتصال بالخدمة", null);
    throw new McpCallError("تعذر الاتصال بالخدمة", null);
  } finally {
    clearTimeout(timer);
  }
}

async function readLimited(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new McpCallError("رد الخدمة أكبر من المسموح", res.status);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

/** يستخرج رسالة JSON-RPC ذات الـid من رد JSON أو SSE. */
export function parseRpcBody(text: string, contentType: string, id: number): Record<string, unknown> | null {
  const candidates: unknown[] = [];
  if (contentType.includes("text/event-stream")) {
    for (const block of text.split(/\r?\n\r?\n/)) {
      const data = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trimStart())
        .join("\n");
      if (!data) continue;
      try {
        candidates.push(JSON.parse(data));
      } catch {
        /* حدث غير JSON */
      }
    }
  } else if (text.trim()) {
    try {
      candidates.push(JSON.parse(text));
    } catch {
      return null;
    }
  }
  const flat = candidates.flatMap((c) => (Array.isArray(c) ? c : [c]));
  for (const msg of flat) {
    if (msg && typeof msg === "object" && (msg as { id?: unknown }).id === id) return msg as Record<string, unknown>;
  }
  return null;
}

interface Session {
  url: string;
  token: string | null;
  sessionId: string | null;
  protocol: string;
  nextId: number;
}

async function post(s: Session, body: Record<string, unknown>, timeoutMs?: number): Promise<Record<string, unknown> | null> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
    "MCP-Protocol-Version": s.protocol,
    "User-Agent": "SabqConnectors/1.0",
  };
  if (s.token) headers.Authorization = `Bearer ${s.token}`;
  if (s.sessionId) headers["Mcp-Session-Id"] = s.sessionId;
  const { res, text } = await safeFetch(s.url, { method: "POST", headers, body: JSON.stringify(body), timeoutMs });
  if (res.status === 401 || res.status === 403) {
    throw new McpCallError(`رفضت الخدمة الدخول (${res.status})`, res.status, true);
  }
  if (!res.ok && res.status !== 202) {
    throw new McpCallError(`ردت الخدمة بخطأ ${res.status}: ${redactSecrets(text, 160)}`, res.status);
  }
  const sid = res.headers.get("mcp-session-id");
  if (sid) s.sessionId = sid;
  if (body.id === undefined) return null;
  const msg = parseRpcBody(text, res.headers.get("content-type") ?? "", body.id as number);
  if (!msg) throw new McpCallError("رد الخدمة غير مفهوم", res.status);
  if (msg.error) {
    const e = msg.error as { message?: string; code?: number };
    const authish = e.code === -32001 || /unauthori[sz]ed|invalid[_ ]token|expired/i.test(e.message ?? "");
    throw new McpCallError(`خطأ من الخدمة: ${redactSecrets(String(e.message ?? "غير معروف"), 200)}`, res.status, authish);
  }
  return (msg.result ?? {}) as Record<string, unknown>;
}

async function open(url: string, token: string | null): Promise<Session> {
  const s: Session = { url, token, sessionId: null, protocol: PROTOCOL_VERSION, nextId: 1 };
  const init = await post(s, {
    jsonrpc: "2.0",
    id: s.nextId++,
    method: "initialize",
    params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "sabq-connectors", version: "1.0.0" } },
  });
  if (typeof init?.protocolVersion === "string") s.protocol = init.protocolVersion;
  await post(s, { jsonrpc: "2.0", method: "notifications/initialized" }).catch(() => null);
  return s;
}

export async function listTools(url: string, token: string | null): Promise<McpToolInfo[]> {
  const s = await open(url, token);
  const out: McpToolInfo[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const r = await post(s, { jsonrpc: "2.0", id: s.nextId++, method: "tools/list", params: cursor ? { cursor } : {} });
    const tools = Array.isArray(r?.tools) ? (r!.tools as Array<Record<string, unknown>>) : [];
    for (const t of tools) {
      if (typeof t.name !== "string" || !t.name) continue;
      const ann = (t.annotations ?? {}) as { readOnlyHint?: boolean; title?: string };
      out.push({
        name: t.name.slice(0, 200),
        title: typeof t.title === "string" ? t.title.slice(0, 120) : typeof ann.title === "string" ? ann.title.slice(0, 120) : undefined,
        description: typeof t.description === "string" ? t.description.slice(0, 600) : undefined,
        readOnly: ann.readOnlyHint === true,
        inputSchema: t.inputSchema,
      });
    }
    cursor = typeof r?.nextCursor === "string" ? r.nextCursor : undefined;
    if (!cursor || out.length >= 300) break;
  }
  return out;
}

export interface ToolCallOutput {
  text: string;
  isError: boolean;
}

/** يستدعي أداة ويعيد نصًا مختصرًا (الأجزاء النصية والبيانات المنظمة). */
export async function callTool(url: string, token: string | null, name: string, args: Record<string, unknown>): Promise<ToolCallOutput> {
  const s = await open(url, token);
  const r = await post(s, { jsonrpc: "2.0", id: s.nextId++, method: "tools/call", params: { name, arguments: args } }, 45_000);
  const parts: string[] = [];
  for (const c of Array.isArray(r?.content) ? (r!.content as Array<Record<string, unknown>>) : []) {
    if (c.type === "text" && typeof c.text === "string") parts.push(c.text);
    else if (c.type === "resource" && c.resource && typeof (c.resource as { text?: unknown }).text === "string") {
      parts.push((c.resource as { text: string }).text);
    } else if (c.type) parts.push(`[${String(c.type)}]`);
  }
  if (!parts.length && r?.structuredContent) parts.push(JSON.stringify(r.structuredContent));
  const text = parts.join("\n").trim();
  return { text: text.length > 8000 ? `${text.slice(0, 7999)}…` : text, isError: r?.isError === true };
}
