/**
 * موصل MCP للوحة التحكم — منطق نقي مشترك (بلا قاعدة بيانات ولا Express).
 *
 * الفكرة: كتالوج العمليات يُستخرج آليًا من مسارات الـAPI (كل وظائف اللوحة)،
 * لكن التنفيذ لا يتم إلا لعملية مذكورة صراحةً في سياسة البوت (أو في حزمة مسمّاة).
 * العمليات الحساسة لا تُنفَّذ إلا لبوت مُنح «full» أو ذُكرت العملية في قائمة «sensitive» الخاصة به.
 * docs/systems/mcp-connector/SYSTEM.md
 */

export const MCP_POLICY_SETTING_KEY = "mcp_bots_policy";
export const MCP_ENDPOINT_PATH = "/api/mcp";
export const MCP_SERVER_NAME = "sabq-dashboard-mcp";
export const MCP_SERVER_VERSION = "1.0.0";
export const MCP_SUPPORTED_PROTOCOL_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;

export type McpTier = "read" | "write" | "sensitive";
export type McpHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface McpOperation {
  /** المعرّف الذي يمرره البوت: «METHOD /path/:param». */
  id: string;
  method: McpHttpMethod;
  path: string;
  domain: string;
  tier: McpTier;
  pathParams: string[];
}

export interface McpBotPolicy {
  name: string;
  /** أسماء الهويات القديمة التي يختارها مالك البوت لواجهات البوتات. */
  /** هوية إكس المشتركة فقط. المسودات تعمل دائمًا بحساب البوت (#2374). يضبطها إنسان من الصفحة. */
  botApis?: { social?: string };
  /** عمليات قراءة مسموحة: معرّفات صريحة أو «preset:<اسم>». */
  read: string[];
  /** عمليات كتابة مسموحة: معرّفات صريحة فقط. */
  write: string[];
  /** عمليات حساسة مسموحة (نشر، حذف، أدوار…): معرّفات صريحة فقط. */
  sensitive: string[];
  /**
   * صلاحية كاملة: كل عمليات الكتالوج (قراءة وكتابة وحساسة) بلا حجب بيانات شخصية.
   * الضابط عندها دور حساب البوت في اللوحة (RBAC). الدخول والتوكنات وكلمات المرور خارج الكتالوج دائمًا.
   */
  full: boolean;
  /**
   * منح على مستوى المجال (من صفحة «صلاحيات البوتات»): «read» يفتح عمليات القراءة في المجال،
   * و«write» يفتح القراءة والكتابة. العمليات الحساسة لا تُفتح بالمجال أبدًا، بل بمعرّف صريح في sensitive.
   * يشمل أي عملية تُضاف للمجال لاحقًا تلقائيًا. البيانات الشخصية تبقى محجوبة عبره.
   */
  domains: Record<string, "read" | "write">;
  /** عمليات مستثناة صراحة (تغلب على المجال والحزم، لا على «full»). */
  deny: string[];
  /** إيقاف البوت دون حذف سياسته. */
  disabled: boolean;
  /** «read» = قراءة فقط: يرفض أي كتابة حتى لو مُنحت بالخطأ. */
  level: "read" | "custom" | "full";
  /** شخصية البوت في الصفحة (مفتاح من MCP_BOT_MASCOTS). */
  mascot: string | null;
  /** أُنشئ حسابه من صفحة «صلاحيات البوتات». */
  managed: boolean;
  /**
   * يدير البوتات عبر أداة sabq_bots في الموصل (كل ما تفعله صفحة «صلاحيات البوتات»، بما فيها
   * تعديل نفسه وإصدار التوكنات). يُفعَّل من الصفحة لبوت بعينه بقرار المالك (2026-12-06).
   */
  manageBots: boolean;
  /**
   * يختار أي وكالة (ناشر) عند النشر عبر الموصل ويُخصم من رصيدها، دون مستوى «كامل».
   * يضبطه إنسان من صفحة «صلاحيات البوتات» فقط (2026-12-06).
   */
  anyPublisher?: boolean;
}

export interface McpPolicy {
  enabled: boolean;
  bots: Record<string, McpBotPolicy>;
}

const METHODS: ReadonlySet<string> = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

/**
 * مسارات لا تدخل الكتالوج أبدًا: الدخول والهوية والتوكنات والجلسات، وواجهات
 * البوتات والتطبيقات (لها توكناتها)، والويبهوك، والموصل نفسه.
 */
const DENIED_PATH_PATTERNS: RegExp[] = [
  /^\/api\/(login|logout|register|signup|csrf-token)\b/,
  /^\/api\/auth\b/,
  /\/(2fa|two-factor|twofactor|otp|password|passwords|reset-password|forgot-password|sessions?|session-revocations?|impersonat\w*|login-as)\b/i,
  /\/(tokens?|api-keys?|secrets?|credentials?|webhooks?)\b/i,
  /bot-publisher-tokens/,
  /^\/api\/internal\/(?!bot-(?:drafts|desk|social)(?:\/|$))/,
  /^\/api\/internal\/bot-(?:drafts(?:\/en)?|social)\/images\/?$/,
  /^\/api\/internal\/bot-desk\/social\/tweets\/video-upload-url\/?$/,
  /^\/api\/v1\//,
  /^\/api\/mcp\b/,
  // البوت لا يدير البوتات: صفحة «صلاحيات البوتات» خارج الكتالوج دائمًا.
  /^\/api\/admin\/mcp-bots\b/,
  // ولا يدير الموصلات الخارجية (أسرار خدمات وتسجيل دخول): صفحة «الموصلات» للبشر فقط.
  /^\/api\/admin\/connectors\b/,
  /^\/api\/admin\/service-guides\b/i,
  /^\/api\/test\//,
  /^\/api\/(desk|oauth|apple|google)\//,
  /\/(stream|events|sse)$/i,
  /\/(upload|uploads|presign\w*|export|download)\b/i,
];

/**
 * كلمات تجعل العملية «حساسة»: لا تُنفَّذ إلا بمنح صريح («sensitive» أو «full») في سياسة البوت.
 */
const SENSITIVE_WORDS =
  /(^|[/-])(publish|unpublish|schedule|delete|destroy|remove|purge|archive|restore|ban|unban|suspend|block|lock|unlock|role|roles|permission|permissions|grant|revoke|rotate|settings|config|push|broadcast|send|notify|email|sms|whatsapp|payment|payments|refund|invoice|billing|approve|reject|promote|demote|merge|bulk|batch|import|reset|cache|flush|force|takeover|verdict)([/-]|$)/i;

/**
 * عمليات حساسة رغم أن مسارها بلا كلمة حساسة: تغريدة مكتب سبق تنشر فورًا لمن يملك النشر الفوري،
 * وتحرير مقال رأي منشور.
 */
const ALWAYS_SENSITIVE_PATHS = [
  /^\/api\/internal\/bot-desk\/social\/tweets\/?$/,
  /^\/api\/internal\/bot-drafts\/opinion\/published\/:id\/?$/,
  // الترجمة تنشر مادة إنجليزية فورًا، والإنعاش يعيد رفع خبر منشور.
  /^\/api\/internal\/bot-drafts\/(en\/)?:id\/(translate-to-english|resurface)\/?$/,
];

/**
 * عمليات تعديل مقال تصير حساسة إن كانت المادة منشورة (يُفحص في الخادم قبل التنفيذ).
 * المفتاح معرّف العملية، والقيمة جدول المقالات (عربي/إنجليزي/أردو). المسودات تبقى «كتابة».
 */
export const MCP_PUBLISHED_EDIT_OPERATIONS: Readonly<Record<string, "ar" | "en" | "ur">> = {
  "PATCH /api/admin/articles/:id": "ar",
  "PUT /api/dashboard/articles/:id": "ar",
  "PATCH /api/dashboard/opinion/:id": "ar",
  "PATCH /api/admin/ifox/articles/:id": "ar",
  "PATCH /api/internal/bot-drafts/:id": "ar",
  "PATCH /api/en/dashboard/articles/:id": "en",
  "PATCH /api/en/articles/:id": "en",
  "PATCH /api/internal/bot-drafts/en/:id": "en",
  "PATCH /api/ur/dashboard/articles/:id": "ur",
  // توليد الغلاف يحفظ الصورة على المادة.
  "POST /api/internal/bot-drafts/:id/cover/generate": "ar",
  "POST /api/internal/bot-drafts/en/:id/cover/generate": "en",
  // طلب التعديل يعيد المنشور أو المجدول إلى مسودة.
  "POST /api/internal/bot-drafts/:id/request-revision": "ar",
  "POST /api/internal/bot-drafts/en/:id/request-revision": "en",
};

/** حالات إضافية (فوق published) تجعل العملية حساسة. طلب التعديل يُلغي جدولة المجدول أيضًا. */
export const MCP_PUBLISHED_EDIT_EXTRA_STATUSES: Readonly<Record<string, readonly string[]>> = {
  "POST /api/internal/bot-drafts/:id/request-revision": ["scheduled"],
  "POST /api/internal/bot-drafts/en/:id/request-revision": ["scheduled"],
};

export function isMcpHttpMethod(value: string): value is McpHttpMethod {
  return METHODS.has(value);
}

export function isDeniedMcpPath(path: string): boolean {
  return DENIED_PATH_PATTERNS.some((pattern) => pattern.test(path));
}

export function classifyMcpTier(method: McpHttpMethod, path: string): McpTier {
  if (method === "DELETE") return "sensitive";
  // كل ما يخص المستخدمين والقرّاء (بيانات شخصية) يُعامل كحساس عند الكتابة.
  if (method !== "GET" && /\/(users|readers|staff|members|subscribers)\b/.test(path)) return "sensitive";
  if (SENSITIVE_WORDS.test(path)) return method === "GET" ? "read" : "sensitive";
  if (method !== "GET" && ALWAYS_SENSITIVE_PATHS.some((pattern) => pattern.test(path))) return "sensitive";
  return method === "GET" ? "read" : "write";
}

/** المجال: أول مقطع بعد /api/admin أو /api/dashboard أو /api. */
export function mcpDomainOf(path: string): string {
  const m = /^\/api\/(?:admin\/|dashboard\/|internal\/)?([a-z0-9][a-z0-9-_]*)/i.exec(path);
  return (m?.[1] ?? "other").toLowerCase();
}

export function mcpPathParams(path: string): string[] {
  return Array.from(path.matchAll(/:([A-Za-z0-9_]+)/g), (m) => m[1]);
}

export function makeMcpOperation(method: string, path: string): McpOperation | null {
  const upper = method.toUpperCase();
  if (!isMcpHttpMethod(upper)) return null;
  if (!path.startsWith("/api/") || /[*(?]/.test(path)) return null;
  if (isDeniedMcpPath(path)) return null;
  return {
    id: `${upper} ${path}`,
    method: upper,
    path,
    domain: mcpDomainOf(path),
    tier: classifyMcpTier(upper, path),
    pathParams: mcpPathParams(path),
  };
}

const SAFE_PARAM = /^[\p{L}\p{N}_.~@:-]{1,200}$/u;

/** يبني المسار الفعلي من القالب، ويرفض أي قيمة قد تغيّر المسار. */
export function buildMcpConcretePath(template: string, params: Record<string, unknown> | undefined): string {
  return template.replace(/:([A-Za-z0-9_]+)/g, (_match, name: string) => {
    const raw = params?.[name];
    if (typeof raw !== "string" && typeof raw !== "number") throw new Error(`missing path parameter: ${name}`);
    const value = String(raw);
    if (!SAFE_PARAM.test(value) || value.includes("..")) throw new Error(`invalid path parameter: ${name}`);
    return encodeURIComponent(value);
  });
}

/** يحوّل معطيات الاستعلام إلى نص آمن (قيم بسيطة فقط). */
export function buildMcpQueryString(query: Record<string, unknown> | undefined): string {
  if (!query) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (!/^[A-Za-z0-9_.[\]-]{1,64}$/.test(key)) throw new Error(`invalid query key: ${key}`);
    if (value === undefined || value === null) continue;
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) {
      if (!["string", "number", "boolean"].includes(typeof item)) throw new Error(`invalid query value: ${key}`);
      search.append(key, String(item));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

/**
 * حزم قراءة مسمّاة تمنح دفعة عمليات قراءة آمنة دون ذكرها واحدة واحدة.
 * لا تضم بيانات شخصية للقرّاء أو الموظفين ولا السجلات أو الإعدادات.
 */
export const MCP_READ_PRESETS: Record<string, { labelAr: string; domains: string[] }> = {
  newsroom: {
    // التعليقات خارج الحزمة: ردود الإشراف تحمل بريد المعلّقين وأسماءهم (تُمنح بمعرّف صريح).
    labelAr: "غرفة الأخبار: المقالات والتصنيفات والشريط العاجل",
    domains: ["articles", "categories", "breaking-ticker", "opinion", "tags", "blocks", "stories", "shorts", "muqtarab"],
  },
  stats: {
    labelAr: "الإحصاءات: أرقام المقالات والقراءة واللوحة",
    domains: ["stats", "dashboard", "article-analytics", "analytics", "smart-edit-usage", "notification-analytics"],
  },
  publishers: {
    labelAr: "الناشرون والوكالات",
    domains: ["publishers", "publisher-applications", "publisher-reports", "publisher-campaigns"],
  },
};

/** مجالات قراءتها فيها بيانات شخصية أو سرية: لا تدخل أي حزمة، وتُمنح بمعرّف صريح فقط. */
export const MCP_PRIVATE_READ_DOMAINS = new Set([
  "users", "readers", "staff", "members", "subscribers", "roles", "permissions", "activity-logs",
  "service-desk", "bot-desk", "settings", "system-settings", "contact-messages", "comments", "payments", "invoices", "ai-hub", "email-templates",
]);

/** مسارات قراءة فيها بيانات شخصية داخل مجال عام (عناوين IP، بريد، هاتف…): بمعرّف صريح فقط. */
const PRIVATE_READ_PATH = /(^|[/-])(ip|ips|ip-views|emails?|phones?|contacts?|personal|pii|audit|logs?|devices?|sessions?)([/-]|$)/i;

function presetCovers(presetName: string, op: McpOperation): boolean {
  const preset = MCP_READ_PRESETS[presetName];
  if (!preset || op.tier !== "read") return false;
  if (MCP_PRIVATE_READ_DOMAINS.has(op.domain) || PRIVATE_READ_PATH.test(op.path)) return false;
  return preset.domains.includes(op.domain);
}

export type McpDecision =
  | { allowed: true; via: "explicit" | "preset" | "full" | "domain" }
  | { allowed: false; reason: "sensitive" | "not_granted" | "not_registered" | "bot_disabled" | "read_only" };

export function decideMcpOperation(bot: McpBotPolicy | null | undefined, op: McpOperation): McpDecision {
  if (!bot) return { allowed: false, reason: "not_registered" };
  if (bot.disabled) return { allowed: false, reason: "bot_disabled" };
  if (bot.full) return { allowed: true, via: "full" };
  if (bot.level === "read" && op.tier !== "read") return { allowed: false, reason: "read_only" };
  if (bot.deny.includes(op.id)) return { allowed: false, reason: "not_granted" };
  // المنح الحساس الصريح يكفي وحده، حتى لعملية كتابة متعددة الأغراض (مثل PATCH مقال لتغيير حالته).
  if (op.tier !== "read" && bot.sensitive.includes(op.id)) return { allowed: true, via: "explicit" };
  if (op.tier === "sensitive") return bot.sensitive.includes(op.id) ? { allowed: true, via: "explicit" } : { allowed: false, reason: "sensitive" };
  const domainGrant = bot.domains[op.domain];
  if (op.tier === "write") {
    if (bot.write.includes(op.id)) return { allowed: true, via: "explicit" };
    return domainGrant === "write" ? { allowed: true, via: "domain" } : { allowed: false, reason: "not_granted" };
  }
  if (bot.read.includes(op.id)) return { allowed: true, via: "explicit" };
  if (domainGrant === "read" || domainGrant === "write") return { allowed: true, via: "domain" };
  const byPreset = bot.read.some((entry) => entry.startsWith("preset:") && presetCovers(entry.slice("preset:".length), op));
  return byPreset ? { allowed: true, via: "preset" } : { allowed: false, reason: "not_granted" };
}

/**
 * بوت الموصل ذو الصلاحية الكاملة، أو الممنوح «يختار أي وكالة»، يختار أي ناشر (وكالة) عند النشر، كما يفعل Grok
 * في مسار المسودات بطلب المالك. الموصل المطفأ لا يمنح شيئًا.
 */
export function mcpBotChoosesAnyPublisher(policy: McpPolicy, userId: string): boolean {
  const bot = policy.bots[userId];
  return Boolean(policy.enabled && bot && !bot.disabled && (bot.full === true || bot.anyPublisher === true));
}

/** هل يُسمح للبوت بحقول حساسة (حالة/نشر/أدوار…) في جسم هذه العملية؟ */
export function mcpAllowsSensitiveFields(bot: McpBotPolicy | null | undefined, op: McpOperation): boolean {
  return Boolean(bot && !bot.disabled && (bot.full || bot.sensitive.includes(op.id)));
}

/**
 * حقول في جسم الكتابة تحوّل مسارًا متعدد الأغراض (مثل PATCH مقال) إلى عملية حساسة:
 * نشر أو جدولة أو أرشفة أو حذف أو تغيير حالة أو ظهور أو أدوار أو بيانات دخول.
 * وجود أي منها (في أي عمق حتى 4) يرفض الكتابة ما لم يُمنح البوت العملية كحساسة أو «full».
 */
const SENSITIVE_BODY_KEY =
  /^(status|state|review_?status|visibility|is_?(published|active|hidden|deleted|archived|banned|suspended|featured|breaking)|published(_?at)?|publish\w*|schedul\w*|archiv\w*|delet\w*|remov\w*|role|roles|role_?ids?|permissions?|password\w*|token\w*|secret\w*|e_?mail|phone\w*|verdict|approv\w*|reject\w*|force|override\w*|send\w*|notify\w*|push\w*)$/i;

export function findSensitiveBodyKeys(body: unknown, depth = 0, out: string[] = []): string[] {
  if (depth > 4 || !body || typeof body !== "object") return out;
  for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
    if (SENSITIVE_BODY_KEY.test(key) && !out.includes(key)) out.push(key);
    if (value && typeof value === "object") findSensitiveBodyKeys(value, depth + 1, out);
  }
  return out;
}

/** مفاتيح تُحجب دائمًا من الردود، ومفاتيح بيانات شخصية تُحجب ما لم تُمنح العملية بمعرّف صريح. */
const ALWAYS_REDACT_KEY = /(password|passwd|token|secret|api_?key|otp|two_?factor|session_?id|hash)/i;
const PII_KEY = /(e_?mail|phone|mobile|ip_?address|^ip$|client_?ip|national_?id|address)/i;
export const MCP_REDACTED = "[محجوب]";

export function redactMcpResponse(value: unknown, allowPii: boolean, depth = 0): unknown {
  if (depth > 12 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => redactMcpResponse(item, allowPii, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (ALWAYS_REDACT_KEY.test(key) || (!allowPii && PII_KEY.test(key))) out[key] = item === null || item === undefined ? item : MCP_REDACTED;
    else out[key] = redactMcpResponse(item, allowPii, depth + 1);
  }
  return out;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.length <= 300).slice(0, 2000) : [];
}

function domainGrants(value: unknown): Record<string, "read" | "write"> {
  const out: Record<string, "read" | "write"> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [domain, grant] of Object.entries(value as Record<string, unknown>).slice(0, 500)) {
    if (/^[a-z0-9][a-z0-9_-]{0,60}$/.test(domain) && (grant === "read" || grant === "write")) out[domain] = grant;
  }
  return out;
}

function botApiNames(value: unknown): McpBotPolicy["botApis"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const result: NonNullable<McpBotPolicy["botApis"]> = {};
  for (const key of ["social"] as const) {
    const name = raw[key];
    if (name !== undefined) result[key] = typeof name === "string" && name.trim() === name && name.length > 0 && name.length <= 80 ? name : "__invalid__";
  }
  return result;
}

/** يقرأ قيمة system_settings بأمان: أي شكل غير متوقع = موصل مطفأ بلا بوتات. */
export function parseMcpPolicy(value: unknown): McpPolicy {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { enabled: false, bots: {} };
  const raw = value as { enabled?: unknown; bots?: unknown };
  const bots: Record<string, McpBotPolicy> = {};
  if (raw.bots && typeof raw.bots === "object" && !Array.isArray(raw.bots)) {
    for (const [userId, entry] of Object.entries(raw.bots as Record<string, unknown>)) {
      if (!entry || typeof entry !== "object" || !/^[A-Za-z0-9_-]{1,64}$/.test(userId)) continue;
      const e = entry as {
        name?: unknown; read?: unknown; write?: unknown; sensitive?: unknown; full?: unknown;
        domains?: unknown; deny?: unknown; disabled?: unknown; level?: unknown; mascot?: unknown; managed?: unknown; manageBots?: unknown; anyPublisher?: unknown; botApis?: unknown;
      };
      const full = e.full === true;
      bots[userId] = {
        name: typeof e.name === "string" ? e.name.slice(0, 80) : userId,
        botApis: botApiNames(e.botApis),
        read: stringList(e.read),
        write: stringList(e.write),
        sensitive: stringList(e.sensitive),
        full,
        domains: domainGrants(e.domains),
        deny: stringList(e.deny),
        disabled: e.disabled === true,
        level: full ? "full" : e.level === "read" ? "read" : "custom",
        mascot: typeof e.mascot === "string" && /^[a-z]{2,20}$/.test(e.mascot) ? e.mascot : null,
        managed: e.managed === true,
        manageBots: e.manageBots === true,
        ...(e.anyPublisher === true ? { anyPublisher: true } : {}),
      };
    }
  }
  return { enabled: raw.enabled === true, bots };
}

export function negotiateMcpProtocolVersion(requested: unknown): string {
  return typeof requested === "string" && (MCP_SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
    ? requested
    : MCP_SUPPORTED_PROTOCOL_VERSIONS[0];
}

/** يقتطع النص الموجّه للبوت حتى لا يملأ سياقه. */
export function truncateForMcp(text: string, max = 60_000): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}\n…[اقتُطع الرد: ${text.length - max} حرفًا إضافيًا. ضيّق الاستعلام (limit، صفحة، فلتر).]`;
}
