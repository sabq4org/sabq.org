/**
 * تسجيل الدخول للموصلات (OAuth 2.1 كما يطلبه MCP): اكتشاف خادم الدخول، تسجيل سبق كعميل
 * تلقائيًا، PKCE، ثم تبادل الرمز وتحديثه. كل الطلبات عبر safeFetch (حارس SSRF).
 */
import crypto from "crypto";
import { McpCallError, safeFetch } from "./mcpClient";
import { redactSecrets } from "./secrets";
import { validateConnectorUrl } from "@shared/connectors";

interface AuthServerMeta {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  registrationEndpoint?: string;
  scopes?: string[];
}

function b64url(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function newPkce(): { verifier: string; challenge: string } {
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export function newState(): string {
  return b64url(crypto.randomBytes(32));
}

async function getJson(url: string): Promise<Record<string, unknown> | null> {
  try {
    const { res, text } = await safeFetch(url, { headers: { Accept: "application/json" }, timeoutMs: 10_000 });
    if (!res.ok) return null;
    const j = JSON.parse(text);
    return j && typeof j === "object" ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function wellKnown(base: string, suffix: string): string[] {
  const u = new URL(base);
  const path = u.pathname.replace(/\/$/, "");
  const urls = [];
  if (path && path !== "/") urls.push(`${u.origin}/.well-known/${suffix}${path}`);
  urls.push(`${u.origin}/.well-known/${suffix}`);
  return urls;
}

/** خادم الدخول للموصل: من بيانات المورد المحمي، وإلا من أصل الرابط نفسه (المواصفة القديمة). */
export async function discoverAuthServer(mcpUrl: string): Promise<AuthServerMeta & { resource: string }> {
  let resource = mcpUrl;
  let issuer: string | null = null;
  let scopes: string[] | undefined;
  for (const u of wellKnown(mcpUrl, "oauth-protected-resource")) {
    const meta = await getJson(u);
    if (meta) {
      const servers = Array.isArray(meta.authorization_servers) ? (meta.authorization_servers as unknown[]) : [];
      if (typeof servers[0] === "string") issuer = servers[0];
      if (typeof meta.resource === "string") resource = meta.resource;
      if (Array.isArray(meta.scopes_supported)) scopes = (meta.scopes_supported as unknown[]).filter((s): s is string => typeof s === "string");
      break;
    }
  }
  const base = issuer ?? new URL(mcpUrl).origin;
  for (const u of [...wellKnown(base, "oauth-authorization-server"), ...wellKnown(base, "openid-configuration")]) {
    const m = await getJson(u);
    if (m && typeof m.authorization_endpoint === "string" && typeof m.token_endpoint === "string") {
      // نقاط الدخول تأتي من الخدمة نفسها: https عامة فقط، وإلا قد يُفتح رابط javascript: في متصفح المسؤول.
      const authorizationEndpoint = httpsEndpoint(m.authorization_endpoint);
      const tokenEndpoint = httpsEndpoint(m.token_endpoint);
      const registrationEndpoint = typeof m.registration_endpoint === "string" ? httpsEndpoint(m.registration_endpoint) : undefined;
      if (!authorizationEndpoint || !tokenEndpoint || (typeof m.registration_endpoint === "string" && !registrationEndpoint)) {
        throw new McpCallError("الخدمة أعلنت روابط دخول غير آمنة، فرفضتها سبق.", null);
      }
      return {
        resource,
        authorizationEndpoint,
        tokenEndpoint,
        registrationEndpoint: registrationEndpoint ?? undefined,
        scopes,
      };
    }
  }
  throw new McpCallError("هذه الخدمة لا تعلن طريقة تسجيل دخول. جرّب «مفتاح أو رمز» بدلًا منها.", null);
}

/** تسجيل عميل ديناميكي (RFC 7591). */
export async function registerClient(registrationEndpoint: string, redirectUri: string): Promise<{ clientId: string; clientSecret?: string }> {
  const { res, text } = await safeFetch(registrationEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_name: "Sabq Connectors",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    }),
    timeoutMs: 10_000,
  });
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(text);
  } catch {
    /* ignore */
  }
  if (!res.ok || typeof j.client_id !== "string") {
    throw new McpCallError(`رفضت الخدمة تسجيل سبق كعميل (${res.status})`, res.status);
  }
  return { clientId: j.client_id, clientSecret: typeof j.client_secret === "string" ? j.client_secret : undefined };
}

/** رابط https عام صالح (بلا بيانات دخول ولا عنوان داخلي)، أو null. */
export function httpsEndpoint(raw: string): string | null {
  const v = validateConnectorUrl(raw);
  return v.ok ? v.url : null;
}

export function buildAuthorizeUrl(input: {
  authorizationEndpoint: string;
  clientId: string;
  redirectUri: string;
  challenge: string;
  state: string;
  resource: string;
  scopes?: string[];
}): string {
  const u = new URL(input.authorizationEndpoint);
  if (u.protocol !== "https:") throw new McpCallError("رابط الدخول غير آمن", null);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", input.clientId);
  u.searchParams.set("redirect_uri", input.redirectUri);
  u.searchParams.set("code_challenge", input.challenge);
  u.searchParams.set("code_challenge_method", "S256");
  u.searchParams.set("state", input.state);
  u.searchParams.set("resource", input.resource);
  if (input.scopes?.length) u.searchParams.set("scope", input.scopes.join(" "));
  return u.toString();
}

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
}

async function tokenRequest(tokenEndpoint: string, form: Record<string, string>): Promise<TokenSet> {
  const { res, text } = await safeFetch(tokenEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams(form).toString(),
    timeoutMs: 15_000,
  });
  let j: Record<string, unknown> = {};
  try {
    j = JSON.parse(text);
  } catch {
    /* ignore */
  }
  if (!res.ok || typeof j.access_token !== "string") {
    const reason = typeof j.error === "string" ? j.error : String(res.status);
    throw new McpCallError(`لم تمنح الخدمة رمز الدخول (${redactSecrets(reason, 80)})`, res.status, res.status === 400 || res.status === 401);
  }
  const expiresIn = typeof j.expires_in === "number" ? j.expires_in : Number(j.expires_in) || 0;
  return {
    accessToken: j.access_token,
    refreshToken: typeof j.refresh_token === "string" ? j.refresh_token : undefined,
    expiresAt: expiresIn > 0 ? Date.now() + expiresIn * 1000 : undefined,
  };
}

export function exchangeCode(input: {
  tokenEndpoint: string;
  code: string;
  verifier: string;
  clientId: string;
  clientSecret?: string;
  redirectUri: string;
  resource: string;
}): Promise<TokenSet> {
  return tokenRequest(input.tokenEndpoint, {
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: input.redirectUri,
    client_id: input.clientId,
    code_verifier: input.verifier,
    resource: input.resource,
    ...(input.clientSecret ? { client_secret: input.clientSecret } : {}),
  });
}

export function refreshTokens(input: { tokenEndpoint: string; refreshToken: string; clientId: string; clientSecret?: string; resource?: string }): Promise<TokenSet> {
  return tokenRequest(input.tokenEndpoint, {
    grant_type: "refresh_token",
    refresh_token: input.refreshToken,
    client_id: input.clientId,
    ...(input.resource ? { resource: input.resource } : {}),
    ...(input.clientSecret ? { client_secret: input.clientSecret } : {}),
  });
}
