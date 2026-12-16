/**
 * «الموصلات» — بوتات سبق تستخدم خدمات خارجية عبر MCP (سبق هنا «عميل» MCP).
 * عكس /api/mcp (بوتات خارجية → سبق). النظام: docs/systems/connectors/SYSTEM.md
 * النموذج المعتمد: https://claude.ai/artifact/6NaHaMx9G4fVwy4eZuJ73Y (2026-12-16).
 *
 * منطق صافٍ مشترك بين الخادم والصفحة: المعرض، وأنواع العرض، وقواعد الإذن لكل أداة.
 */
import { z } from "zod";

export const CONNECTORS_MANAGE_PERMISSION = "connectors.manage";
export const CONNECTORS_USE_PERMISSION = "connectors.use";

/** بوت الصفحة «وصّال» (Pip). */
export const CONNECTORS_MASCOT = "pip";

export type ConnectorAuthType = "oauth" | "key" | "none";
/** إذن الأداة: ممنوع / قراءة (يقرأ وحده) / تنفيذ بموافقتك (بطاقة «نفّذ»). */
export type ConnectorToolMode = "off" | "read" | "approve";
export type ConnectorStatus = "draft" | "active" | "paused" | "auth_expired" | "error";
export type ConnectorCategory = "monitoring" | "infra" | "email" | "social" | "voice" | "data" | "dev" | "search";

export const CONNECTOR_CATEGORY_AR: Record<ConnectorCategory, string> = {
  monitoring: "المراقبة",
  infra: "الاستضافة والشبكة",
  email: "البريد",
  social: "التواصل",
  voice: "الصوت والرسائل",
  data: "البيانات والرياضة",
  dev: "التطوير",
  search: "البحث والظهور",
};

export interface ConnectorGalleryItem {
  key: string;
  name: string;
  monogram: string;
  /** خلفية فاتحة ولون حرف (نمط النموذج المعتمد). */
  tint: string;
  ink: string;
  category: ConnectorCategory;
  descAr: string;
  /** ما تستخدمه سبق من الخدمة اليوم. */
  usedForAr: string;
  /** رابط MCP رسمي متحقق منه، أو null إن لم تنشر الخدمة رابطًا (يضيفه المسؤول من موقعها). */
  url: string | null;
  auth: ConnectorAuthType | "either";
  noteAr?: string;
}

/**
 * كل الخدمات التي تعمل معها سبق اليوم (حصر الكود ومتغيرات البيئة، 2026-12-16).
 * الروابط من توثيق كل خدمة؛ ما لم نتحقق من رابطه يبقى null.
 * نماذج الذكاء (OpenAI وAnthropic وGemini وHUMAIN) ليست هنا: هي عقول البوتات لا موصلات لها.
 */
export const CONNECTOR_GALLERY: ConnectorGalleryItem[] = [
  { key: "sentry", name: "Sentry", monogram: "Se", tint: "#F1ECFB", ink: "#5B3FA8", category: "monitoring", descAr: "أخطاء الموقع والتطبيقات وتتبّعها", usedForAr: "مراقبة أخطاء الخادم والتطبيقات", url: "https://mcp.sentry.dev/mcp", auth: "oauth" },
  { key: "cloudflare-observability", name: "Cloudflare — المراقبة", monogram: "Cf", tint: "#FFF1E6", ink: "#A8510B", category: "infra", descAr: "سجلات العامل وطلبات الحافة", usedForAr: "الحافة والتخزين المؤقت وصفحات الموقع", url: "https://observability.mcp.cloudflare.com/mcp", auth: "oauth" },
  { key: "cloudflare-bindings", name: "Cloudflare — الموارد", monogram: "Cf", tint: "#FFF1E6", ink: "#A8510B", category: "infra", descAr: "R2 وKV والعمّال", usedForAr: "صور الأخبار على R2", url: "https://bindings.mcp.cloudflare.com/mcp", auth: "oauth" },
  { key: "render", name: "Render", monogram: "Re", tint: "#EEF1FE", ink: "#3D4FB5", category: "infra", descAr: "حالة خادم api.sabq.org وسجلاته ونشراته", usedForAr: "خادم الواجهة البرمجية", url: "https://mcp.render.com/mcp", auth: "key", noteAr: "مفتاح API من إعدادات حسابك في Render" },
  { key: "neon", name: "Neon", monogram: "Ne", tint: "#E8F6EF", ink: "#13734E", category: "infra", descAr: "قاعدة البيانات: الحالة والاستعلامات البطيئة", usedForAr: "قاعدة بيانات سبق", url: "https://mcp.neon.tech/mcp", auth: "either" },
  { key: "github", name: "GitHub", monogram: "GH", tint: "#F1F4F7", ink: "#1B2B3A", category: "dev", descAr: "المستودع والطلبات والقضايا", usedForAr: "كود سبق وطلبات الدمج", url: "https://api.githubcopilot.com/mcp/", auth: "either", noteAr: "تسجيل دخول، أو رمز وصول شخصي" },
  { key: "mailerlite", name: "MailerLite", monogram: "ML", tint: "#E8F6EF", ink: "#13734E", category: "email", descAr: "النشرات والمشتركون والحملات", usedForAr: "النشرة البريدية للقراء", url: "https://mcp.mailerlite.com/mcp", auth: "oauth" },
  { key: "upstash", name: "Upstash", monogram: "Up", tint: "#E8F6EF", ink: "#13734E", category: "infra", descAr: "Redis للجلسات والتخزين المؤقت", usedForAr: "جلسات الدخول", url: null, auth: "key", noteAr: "انسخ رابط الموصل من لوحة Upstash" },
  { key: "elevenlabs", name: "ElevenLabs", monogram: "11", tint: "#F1F4F7", ink: "#1B2B3A", category: "voice", descAr: "الأصوات والتعليق الصوتي", usedForAr: "صوت الملخصات والكتّاب", url: null, auth: "key", noteAr: "انسخ رابط الموصل من لوحة ElevenLabs" },
  { key: "twilio", name: "Twilio", monogram: "Tw", tint: "#FDECEC", ink: "#BF3038", category: "voice", descAr: "الرسائل النصية وواتساب", usedForAr: "رموز الدخول والرسائل", url: null, auth: "key", noteAr: "انسخ رابط الموصل من توثيق Twilio" },
  { key: "search-console", name: "Google Search Console", monogram: "GS", tint: "#E6F4FD", ink: "#0B6FA8", category: "search", descAr: "ظهور سبق في بحث Google", usedForAr: "تقرير السيو الأسبوعي", url: null, auth: "key", noteAr: "لا موصل رسمي بعد: نبنيه لاحقًا" },
  { key: "publer", name: "Publer", monogram: "Pu", tint: "#EEF1FE", ink: "#3D4FB5", category: "social", descAr: "جدولة منشورات الشبكات", usedForAr: "النشر في الشبكات الاجتماعية", url: null, auth: "key", noteAr: "لا موصل رسمي بعد" },
  { key: "x", name: "X", monogram: "X", tint: "#F1F4F7", ink: "#1B2B3A", category: "social", descAr: "تغريدات حساب سبق", usedForAr: "تغريد الأخبار", url: null, auth: "key", noteAr: "لا موصل رسمي بعد" },
  { key: "telegram", name: "Telegram", monogram: "Tg", tint: "#E6F4FD", ink: "#0B6FA8", category: "social", descAr: "قناة سبق في تيليجرام", usedForAr: "قناة الأخبار", url: null, auth: "key", noteAr: "لا موصل رسمي بعد" },
  { key: "mailersend", name: "MailerSend", monogram: "MS", tint: "#EEF1FE", ink: "#3D4FB5", category: "email", descAr: "بريد الإشعارات", usedForAr: "رسائل الدخول والتنبيهات", url: null, auth: "key", noteAr: "لا موصل رسمي بعد" },
  { key: "sportmonks", name: "SportMonks", monogram: "SM", tint: "#E8F6EF", ink: "#13734E", category: "data", descAr: "بيانات المباريات والبطولات", usedForAr: "الرياضة والتوقعات", url: null, auth: "key", noteAr: "لا موصل رسمي بعد" },
];

export function galleryItem(key: string | null | undefined): ConnectorGalleryItem | undefined {
  return key ? CONNECTOR_GALLERY.find((g) => g.key === key) : undefined;
}

// ───────── قواعد الأمان المشتركة ─────────

/** رابط الموصل: https فقط، ولا عناوين داخلية أو أرقام IP خاصة. */
export function validateConnectorUrl(raw: string): { ok: true; url: string } | { ok: false; messageAr: string } {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return { ok: false, messageAr: "الرابط غير صالح" };
  }
  if (u.protocol !== "https:") return { ok: false, messageAr: "الرابط يجب أن يبدأ بـ https" };
  if (u.username || u.password) return { ok: false, messageAr: "لا تضع اسم مستخدم أو كلمة مرور داخل الرابط" };
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (isInternalHost(host)) return { ok: false, messageAr: "لا يُسمح بعناوين داخلية" };
  u.hash = "";
  return { ok: true, url: u.toString() };
}

export function isInternalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (!h.includes(".") && !h.includes(":")) return true;
  if (h.includes(":")) {
    // IPv6: loopback / unspecified / link-local / unique-local / IPv4-mapped
    return h === "::1" || h === "::" || /^fe80:/.test(h) || /^f[cd][0-9a-f]{2}:/.test(h) || h.startsWith("::ffff:");
  }
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  );
}

/**
 * الإذن الفعلي لأداة: ممنوع ما لم يُختر صراحة، والأداة التي تغيّر شيئًا لا تصير «قراءة» أبدًا
 * (تُعامل «تنفيذ بموافقتك» على الأقل).
 */
export function effectiveToolMode(mode: ConnectorToolMode | undefined, readOnly: boolean): ConnectorToolMode {
  if (!mode || mode === "off") return "off";
  if (mode === "read" && !readOnly) return "approve";
  return mode;
}

function shortHash(text: string, len: number): string {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h.toString(36).padStart(len, "0").slice(-len);
}

/** اسم الأداة كما يراه نموذج البوت (≤48 حرفًا، يطابق عمود action_key). */
export function connectorToolKey(connectorSlug: string, toolName: string): string {
  const normalized = connectorSlug.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "x";
  // معرّف طويل يُقص، فتُلحق به بصمة من المعرّف كاملًا حتى لا يتطابق موصلان يشتركان في البداية.
  const slug = normalized.length <= 14 ? normalized : `${normalized.slice(0, 9)}_${shortHash(connectorSlug, 4)}`;
  const tool = toolName.replace(/[^A-Za-z0-9_]+/g, "_").replace(/^_|_$/g, "") || "tool";
  const full = `cx_${slug}__${tool}`;
  if (full.length <= 48) return full;
  const suffix = shortHash(toolName, 6);
  return `cx_${slug}__${tool.slice(0, 48 - 6 - slug.length - 6)}_${suffix}`;
}

export function slugifyConnectorName(name: string): string {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return s || "connector";
}

// ───────── أنواع العرض (API ↔ الصفحة) ─────────

export interface ConnectorToolView {
  name: string;
  title: string;
  description: string;
  readOnly: boolean;
  mode: ConnectorToolMode;
  usesToday: number;
}

export interface ConnectorCallView {
  id: string;
  tool: string;
  agentName: string | null;
  kind: "read" | "action" | "test";
  ok: boolean;
  errorAr: string | null;
  durationMs: number | null;
  createdAt: string;
}

export interface ConnectorView {
  id: string;
  slug: string;
  name: string;
  galleryKey: string | null;
  url: string;
  authType: ConnectorAuthType;
  status: ConnectorStatus;
  enabled: boolean;
  hasSecret: boolean;
  /** آخر أربعة أحرف من المفتاح فقط، لتعرف أي مفتاح محفوظ. */
  secretHint: string | null;
  allowedAgentIds: string[];
  dailyLimit: number;
  lastError: string | null;
  lastErrorAt: string | null;
  lastSyncAt: string | null;
  usesToday: number;
  tools: ConnectorToolView[];
  createdAt: string;
}

export interface ConnectorAgentOption {
  id: string;
  name: string;
  avatarKey: string;
}

export interface ConnectorsOverview {
  connectors: ConnectorView[];
  agents: ConnectorAgentOption[];
  gallery: ConnectorGalleryItem[];
  pendingApprovals: number;
  callsToday: number;
  /** false = مفتاح التشفير غير مضبوط على الخادم، فلا يُحفظ أي مفتاح. */
  encryptionReady: boolean;
}

// ───────── مدخلات API ─────────

export const connectorCreateSchema = z
  .object({
    name: z.string().trim().min(2).max(60),
    url: z.string().trim().min(8).max(500),
    galleryKey: z.string().trim().max(40).nullish(),
    authType: z.enum(["oauth", "key", "none"]),
    secret: z.string().max(4000).optional(),
  })
  .strict();

export const connectorUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(60).optional(),
    enabled: z.boolean().optional(),
    allowedAgentIds: z.array(z.string().max(64)).max(100).optional(),
    dailyLimit: z.number().int().min(1).max(5000).optional(),
    toolModes: z.record(z.string().max(200), z.enum(["off", "read", "approve"])).optional(),
    secret: z.string().min(1).max(4000).optional(),
  })
  .strict();
