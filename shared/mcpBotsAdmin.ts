/**
 * عقد صفحة «صلاحيات البوتات» (/dashboard/mcp-bots): إنشاء بوتات الموصل وضبط صلاحياتها
 * دون SQL. يقرأها الخادم (server/routes/mcpBotsAdmin.ts) والواجهة معًا.
 */
import { z } from "zod";
import { MCP_PRIVATE_READ_DOMAINS, type McpBotPolicy, type McpOperation, type McpTier } from "./mcpDashboard";

/** صلاحية الدخول للصفحة. المسؤولون يملكونها ضمنيًا («*»)، وتُمنح لغيرهم من ملف المستخدم. */
export const MCP_BOTS_MANAGE_PERMISSION = "mcp_bots.manage";

/** شخصيات «Flufs» المتاحة للبوتات (client/public/desk-assets/mascots/<key>.webp). */
export const MCP_BOT_MASCOTS = [
  { key: "ash", nameAr: "آش" },
  { key: "sprig", nameAr: "سبريغ" },
  { key: "nugget", nameAr: "نَغِت" },
  { key: "zip", nameAr: "زِب" },
  { key: "pip", nameAr: "بِب" },
  { key: "bea", nameAr: "بيا" },
  { key: "atlas", nameAr: "أطلس" },
  { key: "jojo", nameAr: "جوجو" },
  { key: "romy", nameAr: "رومي" },
  { key: "zest", nameAr: "زِست" },
] as const;
export const MCP_GUARD_MASCOT = "scout";
export const MCP_BOT_MASCOT_KEYS = MCP_BOT_MASCOTS.map((m) => m.key) as [string, ...string[]];

export function mascotUrl(key: string | null | undefined): string {
  const safe = key && /^[a-z]{2,20}$/.test(key) ? key : "nugget";
  return `/desk-assets/mascots/${safe}.webp`;
}

export const MCP_BOT_LEVELS = ["read", "custom", "full"] as const;
export type McpBotLevel = (typeof MCP_BOT_LEVELS)[number];

const opId = z.string().trim().min(5).max(300).regex(/^(GET|POST|PUT|PATCH|DELETE) \/api\//);
const domainKey = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,60}$/);
/** القراءة تقبل أيضًا حزم «preset:» القديمة (كتبها المالك بـ SQL) حتى يُحفظ بوت قائم دون أن يُرفض. */
const readEntry = z.union([opId, z.string().regex(/^preset:[a-z_]{2,30}$/)]);

/** حفظ صلاحيات بوت قائم. القوائم صريحة بالمعرّف؛ «domains» يفتح المجال كله (بلا الحساس). */
export const mcpBotSaveSchema = z.strictObject({
  name: z.string().trim().min(2).max(60),
  mascot: z.enum(MCP_BOT_MASCOT_KEYS).nullable().optional(),
  level: z.enum(MCP_BOT_LEVELS),
  disabled: z.boolean(),
  domains: z.record(domainKey, z.enum(["read", "write"])).refine((v) => Object.keys(v).length <= 500),
  read: z.array(readEntry).max(2000),
  write: z.array(opId).max(2000),
  sensitive: z.array(opId).max(2000),
  deny: z.array(opId).max(2000),
  /** يدير البوتات عبر الموصل. غيابه يُبقي القيمة السابقة. */
  manageBots: z.boolean().optional(),
  /** يختار أي وكالة (ناشر) عند النشر ويُخصم من رصيدها. لا يُقبل إلا من الصفحة. غيابه يُبقي القيمة السابقة. */
  anyPublisher: z.boolean().optional(),
  /** هوية إكس المشتركة. لا تُقبل إلا من الصفحة (البوتات لا تغيّرها). */
  botApis: z.strictObject({ social: z.string().trim().min(1).max(80).optional() }).optional(),
});
export type McpBotSave = z.infer<typeof mcpBotSaveSchema>;

export const mcpBotCreateSchema = z.strictObject({
  name: z.string().trim().min(2).max(60),
  mascot: z.enum(MCP_BOT_MASCOT_KEYS),
  role: z.string().trim().min(2).max(60),
  level: z.enum(MCP_BOT_LEVELS),
});
export type McpBotCreate = z.infer<typeof mcpBotCreateSchema>;

export const mcpBotRoleSchema = z.strictObject({ role: z.string().trim().min(2).max(60) });
export const mcpEnabledSchema = z.strictObject({ enabled: z.boolean() });

/** أدوار الإدارة العليا: الموصل يرفض حساباتها، فلا تُسند لبوت. */
export const MCP_BLOCKED_ROLE_NAMES = ["admin", "system_admin", "system.admin", "superadmin"];
export function isRoleAllowedForBot(roleName: string): boolean {
  return roleName !== "service_desk_supervisor" && !MCP_BLOCKED_ROLE_NAMES.includes(roleName);
}

// ───────────────────────── تجميع الكتالوج للعرض ─────────────────────────

export interface McpAreaDef {
  key: string;
  labelAr: string;
  hintAr: string;
  domains: string[];
}

/** أقسام الصفحة. أي مجال غير مذكور يظهر في «أخرى»، فلا يختفي شيء من الكتالوج. */
export const MCP_AREAS: McpAreaDef[] = [
  { key: "service-desk", labelAr: "مكتب مُعين", hintAr: "عمليتا الرصد للراصد وعمليتا التحرير لمُعين", domains: ["service-desk"] },
  { key: "service-guides", labelAr: "دليل سبق للخدمات", hintAr: "موجز المصادر وإعداد الإجابات والأخبار ونشرها وتحديث الأدلة", domains: ["service-guides"] },
  { key: "edit", labelAr: "التحرير والأخبار", hintAr: "المقالات والتصنيفات والوسائط والقصص والعاجل", domains: ["smart-blocks", "polls", "focal-points", "plus-preview", "public-byline", "story-cards", "thumbnails", "editorial-research", "publish-banned-words", "suspicious-words", "coverage-gaps", "editor-alerts", "smart-terms", "auto-image", "editorial-images", "infographic-studio", "publish-holds", "media-assets", "editor-presence", "editor-ui", "draft-locks", "news", "images", "video", "article-images", "article-id", "keyword", "trending-keywords", "news-map", "smart-edit-runs", "article-editor-permissions", "subtasks", "task-comments", "task-attachments", "irab", "homepage", "homepage-lite", "sahraa-tv-block", "national-day-block", "hajj-block", "celebration-mode", "balloon-mode", "live", "entity-types", "geo-locations", "moment", "digest", "daily-brief", "shortlinks", "media-store", "image-styles", "nano-banana", "service-pages", "rss", "rss-feeds", "official-letters", "articles", "categories", "media", "media-library", "stories", "shorts", "breaking-ticker", "coverage", "tasks", "tags", "blocks", "muqtarab", "article-edit-requests", "article-edit-locks", "logos", "logo-library", "infographics", "data-stories", "deep-analysis", "omq", "smart-entities", "entity-pages", "keywords", "publish-first", "drafts", "angles", "timeline", "audio-bulletin", "podcasts", "videos", "gallery", "smart-links"] },
  { key: "opinion", labelAr: "الرأي والكتّاب", hintAr: "مقالات الرأي ومساحة الكاتب وتذاكر الكتّاب", domains: ["opinion-writer-announcements", "opinion-author-applications", "angle-submissions", "opinion-writer-files", "opinion-writer-feedback", "opinion-extras", "opinion-writer-voices", "opinion-front", "authors", "contributor", "opinion", "opinion-author", "opinion-authors", "opinion-tickets", "opinion-writers", "writers", "angle-writers"] },
  { key: "langs", labelAr: "النسخ الإنجليزية والأردية", hintAr: "مقالات وتصنيفات EN وUR", domains: ["en-auto-translate", "en", "ur"] },
  { key: "sports", labelAr: "الرياضة", hintAr: "المباريات والبطولات والتوقعات", domains: ["sports-names", "sports-tournaments", "transfer-center", "sportmonks-news", "wc-2026-numbers-report", "sports", "world-cup", "gulf-cup", "asian-cup", "kings-cup", "predictions", "matches", "teams", "leagues", "prediction-core"] },
  { key: "pubs", labelAr: "الناشرون والوكالات", hintAr: "الوكالات والأرصدة والنشر باسم وكالة", domains: ["publishers", "publisher", "publisher-applications", "publisher-reports", "publisher-campaigns", "publisher-choices", "wallet", "credits"] },
  { key: "ai", labelAr: "الذكاء الاصطناعي", hintAr: "آي فوكس والرادار ومركز الذكاء والتوصيات", domains: ["visual-ai", "ai-tasks", "ai-tools", "smart-classification", "elevenlabs", "notebooklm", "deepseek-lab", "ai-staff", "prompt-studio", "editorial-ai", "ai-metrics", "ai-insights", "sentiment", "email-agent", "audio-newsletters", "ai", "ai-hub", "ifox", "radar", "news-radar", "recommendations", "smart-edit", "smart-edit-usage", "agents", "agent-studio", "embeddings", "summaries"] },
  { key: "comms", labelAr: "التواصل والتنبيهات", hintAr: "النشرات والإشعارات والإعلانات الداخلية والمناوبة", domains: ["whatsapp", "meetings-archive", "topic-comments", "online-moderators", "fix-notification-settings", "notification-status", "test-email-templates", "contact", "events", "focus-sessions", "newsletter", "smart-newsletter", "notifications", "notification-analytics", "announcements", "staff-communications", "contact-messages", "email-templates", "duty-chat", "content-duty", "meetings", "ops-room", "social", "social-publishing", "push"] },
  { key: "people", labelAr: "المستخدمون والقرّاء والتعليقات", hintAr: "بيانات شخصية: تُحجب إلا بمنح العملية صراحة", domains: ["moderation", "staff-profiles", "user-admin", "reporters", "reporter", "correspondent-applications", "interests", "account", "personalization", "activities", "moderator", "my", "add-my-interest", "personal-feed", "segments", "security", "users", "readers", "staff", "members", "subscribers", "roles", "permissions", "comments", "surveys", "user", "profile", "me"] },
  { key: "stats", labelAr: "الإحصاءات والتقارير", hintAr: "القراءات والمؤشرات والتقارير وتجارب A/B", domains: ["advanced-analytics", "seo-weekly", "behavior", "update-views", "update-read-time", "update-completion-rate", "apm", "lite-feed", "stats", "dashboard", "analytics", "article-analytics", "ab-tests", "reports", "kpis", "economy", "seo", "search-console"] },
  { key: "ads", labelAr: "الإعلانات والمتجر والولاء", hintAr: "الإعلانات المحلية والمعلنون والمدفوعات وبرنامج الولاء", domains: ["native-ads", "advertiser", "advertiser-payments", "loyalty", "loyalty-admin", "store"] },
  { key: "system", labelAr: "النظام والإعدادات", hintAr: "الثيمات والتقويم والسجلات والإعدادات العامة", domains: ["integrations", "setup", "diagnostics", "systems-catalog", "version", "storage", "cache", "cache-invalidation", "edge", "edge-exists", "public", "legacy-redirects", "accessibility", "calendar-feed", "rsl", "search", "system", "settings", "system-settings", "themes", "calendar", "world-days", "promises", "infath", "threads", "threads-linked", "mawaeed", "gulf-events", "activity-logs", "ads", "payments", "invoices", "banned-words"] },
];

const DOMAIN_LABELS_AR: Record<string, string> = {
  "service-desk": "مكتب مُعين",
  "service-guides": "دليل سبق للخدمات",
  "entity-pages": "صفحات الشخصيات والجهات",
  articles: "المقالات", categories: "التصنيفات", media: "الوسائط والصور", stories: "القصص", shorts: "المقاطع القصيرة",
  "breaking-ticker": "الشريط العاجل", coverage: "التغطيات", tasks: "المهام", tags: "الوسوم", blocks: "كتل الواجهة",
  muqtarab: "مقترب", opinion: "الرأي", "opinion-author": "مساحة الكاتب", "opinion-tickets": "تذاكر الكتّاب",
  en: "الإنجليزية", ur: "الأردية", sports: "الرياضة", "world-cup": "كأس العالم", "gulf-cup": "كأس الخليج",
  "asian-cup": "كأس آسيا", "kings-cup": "كأس الملك", predictions: "التوقعات", publishers: "الناشرون",
  publisher: "بوابة الوكالة", "publisher-applications": "طلبات الوكالات", "publisher-choices": "اختيار الناشر",
  wallet: "المحفظة والرصيد", ai: "الذكاء الاصطناعي", "ai-hub": "مركز الذكاء", ifox: "آي فوكس", radar: "الرادار",
  "news-radar": "رادار الأخبار", recommendations: "التوصيات", newsletter: "النشرة البريدية",
  "smart-newsletter": "النشرة الذكية", notifications: "الإشعارات", announcements: "الإعلانات الداخلية",
  "staff-communications": "مراسلات الموظفين", "contact-messages": "رسائل التواصل", "email-templates": "قوالب البريد",
  "duty-chat": "محادثة المناوبة", "content-duty": "مناوبة المحتوى", users: "المستخدمون", comments: "التعليقات",
  surveys: "الاستبيانات", roles: "الأدوار", stats: "الإحصاءات", dashboard: "لوحة التحكم", analytics: "التحليلات",
  "ab-tests": "تجارب A/B", economy: "الاقتصاد والأسواق", system: "النظام", settings: "الإعدادات", themes: "الثيمات",
  calendar: "التقويم", promises: "سجل الوعود", infath: "إنفاذ", threads: "سلاسل سبق", "threads-linked": "ربط السلاسل بالأخبار", mawaeed: "مواعيد", "activity-logs": "سجل النشاط",
  "banned-words": "الكلمات المحظورة", "data-stories": "قصص البيانات", "smart-entities": "الكيانات الذكية",
  "article-edit-requests": "طلبات التعديل", meetings: "الاجتماعات", "ops-room": "غرفة العمليات",
  moderation: "الإشراف", "staff-profiles": "ملفات المنسوبين", "official-letters": "الخطابات الرسمية",
  "email-agent": "وكيل البريد", "advanced-analytics": "التحليلات المتقدمة", "smart-blocks": "الكتل الذكية",
  "loyalty-admin": "إدارة الولاء", loyalty: "الولاء", rss: "مصادر RSS", "rss-feeds": "خلاصات RSS",
  "native-ads": "الإعلانات المحلية", advertiser: "المعلنون", "advertiser-payments": "مدفوعات المعلنين", store: "المتجر",
  "visual-ai": "الذكاء البصري", polls: "الاستطلاعات", whatsapp: "واتساب", reporters: "المراسلون", reporter: "المراسل",
  "user-admin": "إدارة المستخدمين", "media-store": "مخزن الوسائط", "ai-tasks": "مهام الذكاء", "seo-weekly": "تقرير SEO الأسبوعي",
  "opinion-writer-announcements": "إعلانات الكتّاب", "opinion-author-applications": "طلبات الكتّاب", "angle-submissions": "مشاركات الزوايا",
  "suspicious-words": "الكلمات المشبوهة", "focal-points": "نقاط التركيز", "story-cards": "بطاقات القصص", thumbnails: "الصور المصغّرة",
  "sports-tournaments": "البطولات", "transfer-center": "مركز الانتقالات", integrations: "التكاملات", "editor-alerts": "تنبيهات المحرر",
};

export function domainLabelAr(domain: string): string {
  return DOMAIN_LABELS_AR[domain] ?? domain;
}

export function areaOfDomain(domain: string): string {
  return MCP_AREAS.find((a) => a.domains.includes(domain))?.key ?? "other";
}

const ACTION_WORDS_AR: Array<[RegExp, string]> = [
  [/(^|\/)publish$/, "نشر"], [/(^|\/)unpublish$/, "سحب النشر"], [/(^|\/)schedule$/, "جدولة"],
  [/(^|\/)archive$/, "أرشفة"], [/(^|\/)restore$/, "استعادة"], [/(^|\/)approve$/, "اعتماد"], [/(^|\/)reject$/, "رفض"],
  [/(^|\/)feature$/, "تمييز"], [/(^|\/)translate-to-english$/, "ترجمة للإنجليزية"], [/(^|\/)translate-to-urdu$/, "ترجمة للأردية"],
  [/(^|\/)stats$/, "إحصاءات"], [/(^|\/)metrics$/, "مؤشرات"], [/(^|\/)search$/, "بحث"], [/(^|\/)roles?$/, "الأدوار"],
  [/(^|\/)bulk-[a-z-]+$/, "عملية جماعية"], [/(^|\/)permanent$/, "حذف نهائي"],
];

/** وصف عربي تقريبي للعملية من الفعل والمسار، والمعرّف الإنجليزي يظهر تحته دائمًا. */
export function operationLabelAr(method: string, path: string, domain: string): string {
  const guideLabels: Record<string, string> = {
    "/api/service-desk/signals": "الراصد · تسليم رصد من إكس",
    "/api/service-desk/runs": "الراصد · تسجيل نتيجة الجولة",
    "/api/service-desk/queue": "مُعين · قراءة فرص المكتب",
    "/api/service-desk/work": "مُعين · استلام وتحرير الفرص",
    "/api/service-guides/brief": "قراءة موجز الدليل ومصادره",
    "/api/service-guides/drafts": "إعداد مسودة خدمية",
    "/api/service-guides/news/:id/publish": "نشر خبر خدمي",
    "/api/service-guides/answers/:id/publish": "نشر إجابة جديدة",
    "/api/service-guides/answers/:id/revisions/:revisionId/publish": "تحديث إجابة منشورة",
    "/api/admin/entity-pages/:slug/image": "رفع صورة الكيان ومصدرها",
    "/api/admin/entity-pages/:slug": "تعديل نبذة الكيان ولقبه ومصدره",
  };
  if (guideLabels[path]) return guideLabels[path];
  const tail = path.replace(/\/+$/, "");
  for (const [re, label] of ACTION_WORDS_AR) if (re.test(tail)) return `${label} · ${domainLabelAr(domain)}`;
  const last = tail.split("/").pop() ?? "";
  const isItem = last.startsWith(":");
  const base = domainLabelAr(domain);
  if (method === "GET") return isItem ? `قراءة عنصر من ${base}` : `قائمة ${base}${last && !last.startsWith(":") && last !== domain ? ` (${last})` : ""}`;
  if (method === "POST") return isItem ? `إجراء على ${base}` : `إنشاء في ${base}${last && last !== domain ? ` (${last})` : ""}`;
  if (method === "PUT" || method === "PATCH") return `تعديل في ${base}`;
  if (method === "DELETE") return `حذف من ${base}`;
  return base;
}

// ───────────────────────── أشكال الردود ─────────────────────────

export interface McpCatalogOperationView {
  id: string;
  method: string;
  path: string;
  tier: McpTier;
  labelAr: string;
}
export interface McpCatalogDomainView {
  key: string;
  labelAr: string;
  private: boolean;
  counts: { read: number; write: number; sensitive: number };
  operations: McpCatalogOperationView[];
}
export interface McpCatalogAreaView {
  key: string;
  labelAr: string;
  hintAr: string;
  domains: McpCatalogDomainView[];
}
export interface McpCatalogView {
  total: number;
  areas: McpCatalogAreaView[];
}

export interface McpBotRoleOption {
  name: string;
  labelAr: string;
  allowed: boolean;
}

export interface McpBotView {
  userId: string;
  name: string;
  mascot: string | null;
  level: McpBotLevel;
  full: boolean;
  disabled: boolean;
  managed: boolean;
  manageBots: boolean;
  anyPublisher: boolean;
  botApis?: McpBotPolicy["botApis"];
  domains: Record<string, "read" | "write">;
  read: string[];
  write: string[];
  sensitive: string[];
  deny: string[];
  account: { exists: boolean; role: string | null; roleLabelAr: string | null; superuser: boolean; active: boolean };
  tokens: Array<{ id: string; prefix: string; expiresAt: string; lastUsedAt: string | null }>;
  recent: Array<{ at: string; op: string | null; tool: string | null; outcome: string; reason: string | null }>;
}

export interface McpBotsOverview {
  enabled: boolean;
  /** أسماء هويات إكس المضبوطة على الخادم (أسماء فقط، بلا أسرار). */
  socialIdentities?: string[];
  bots: McpBotView[];
  roles: McpBotRoleOption[];
  endpoint: string;
}

// ───────────────────────── منطق نقي (يختبر بلا قاعدة) ─────────────────────────

export function buildCatalogView(ops: Iterable<McpOperation>): McpCatalogView {
  const domains = new Map<string, McpCatalogDomainView>();
  let total = 0;
  for (const op of ops) {
    total += 1;
    const d = domains.get(op.domain) ?? {
      key: op.domain,
      labelAr: domainLabelAr(op.domain),
      private: MCP_PRIVATE_READ_DOMAINS.has(op.domain),
      counts: { read: 0, write: 0, sensitive: 0 },
      operations: [],
    };
    d.counts[op.tier] += 1;
    d.operations.push({ id: op.id, method: op.method, path: op.path, tier: op.tier, labelAr: operationLabelAr(op.method, op.path, op.domain) });
    domains.set(op.domain, d);
  }
  const areas: McpCatalogAreaView[] = [...MCP_AREAS.map((a) => ({ key: a.key, labelAr: a.labelAr, hintAr: a.hintAr })), { key: "other", labelAr: "أخرى", hintAr: "مجالات لم تُصنَّف بعد" }]
    .map((a) => ({ ...a, domains: [] as McpCatalogDomainView[] }));
  const byKey = new Map(areas.map((a) => [a.key, a]));
  for (const d of domains.values()) {
    d.operations.sort((x, y) => x.path.localeCompare(y.path) || x.method.localeCompare(y.method));
    byKey.get(areaOfDomain(d.key))!.domains.push(d);
  }
  for (const a of areas) a.domains.sort((x, y) => y.operations.length - x.operations.length);
  return { total, areas: areas.filter((a) => a.domains.length > 0) };
}

/** يطبّق قواعد المستوى قبل الحفظ: «قراءة فقط» لا تحمل كتابة، و«كامل» لا يحتاج قوائم. */
export function normalizeBotSave(input: McpBotSave, previous: McpBotPolicy | undefined): McpBotPolicy {
  const uniq = (list: string[]) => Array.from(new Set(list));
  const base: McpBotPolicy = {
    name: input.name,
    mascot: input.mascot ?? previous?.mascot ?? null,
    managed: previous?.managed ?? false,
    manageBots: input.manageBots ?? previous?.manageBots ?? false,
    anyPublisher: input.anyPublisher ?? previous?.anyPublisher ?? false,
    botApis: input.botApis ?? previous?.botApis,
    disabled: input.disabled,
    level: input.level,
    full: input.level === "full",
    domains: { ...input.domains },
    read: uniq(input.read),
    write: uniq(input.write),
    sensitive: uniq(input.sensitive),
    deny: uniq(input.deny),
  };
  if (input.level === "read") {
    base.write = [];
    base.sensitive = [];
    base.domains = Object.fromEntries(Object.keys(input.domains).map((k) => [k, "read" as const]));
  }
  // الإبقاء على «preset:» القديمة (كتبها المالك بـ SQL) حتى لا يفقد بوت قائم قراءاته.
  if (previous) base.read = uniq([...previous.read.filter((r) => r.startsWith("preset:")), ...base.read]);
  return base;
}

/**
 * حسابات البوتات التي تنشئها صفحة «صلاحيات البوتات» تبدأ معرّفاتها بهذه البادئة. توكناتها
 * للموصل وحده: سياسة الموصل (المستوى، المنح، الإيقاف) لا تُطبَّق على مسارات المسودات
 * ومكتب سبق، فلو قُبلت هناك لتجاوزت قيودها بصلاحيات الدور.
 */
export const MCP_MANAGED_BOT_ID_PREFIX = "bot-";

export function isMcpManagedBotUserId(userId: string | null | undefined): boolean {
  return typeof userId === "string" && userId.startsWith(MCP_MANAGED_BOT_ID_PREFIX);
}
