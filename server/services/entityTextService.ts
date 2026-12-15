/**
 * «نص صفحة الكيان»: يعدّل الحقول النصية لصفحة شخصية أو جهة أو مدينة (/entity/:slug)
 * داخل smart_entities.metadata.page: النبذة (lead) واللقب الكامل والمنصب ورابط المصدر.
 * لا يمس بقية وصف الصفحة ولا صفحتي القيادة (/leaders/*) لأنهما ثابتتان في الكود.
 * العقد: docs/systems/seo-ssr/SYSTEM.md
 */
import { and, eq, sql } from "drizzle-orm";
import { smartEntities } from "@shared/schema";
import { entityPageMetaSchema, readEntityPageMeta } from "@shared/entityPages";
import { db } from "../db";
import { clearEntityPagesCache } from "./entityPagesService";

export const ENTITY_LEAD_MIN = 40;
export const ENTITY_LEAD_MAX = 350;

/**
 * حقول جسم الطلب. «position» يُحفظ في page.role: الاسم «role» محجوز في موصل البوتات
 * لتغيير أدوار المستخدمين (SENSITIVE_BODY_KEY في shared/mcpDashboard.ts) فيُرفض هناك.
 */
export const ENTITY_TEXT_FIELDS = ["lead", "fullTitle", "position", "sourceName", "sourceUrl"] as const;
type EntityTextBodyField = (typeof ENTITY_TEXT_FIELDS)[number];
/** مفاتيح metadata.page التي تكتبها العملية. */
export type EntityTextField = "lead" | "fullTitle" | "role" | "sourceName" | "sourceUrl";
export type EntityTextInput = Partial<Record<EntityTextField, string>>;
const PAGE_KEY: Record<EntityTextBodyField, EntityTextField> = { lead: "lead", fullTitle: "fullTitle", position: "role", sourceName: "sourceName", sourceUrl: "sourceUrl" };

export class EntityTextError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const ARABIC_LETTER = /[ء-ي]/g;
const HTML_TAG = /<[^>]+>/;
const LINK_IN_TEXT = /https?:\/\/|www\./i;

function bad(message: string): never {
  throw new EntityTextError(400, "validation_error", message);
}

/** يتحقق من نص عربي قصير: بلا وسوم ولا روابط، وأغلب حروفه عربية. */
function checkArabicText(label: string, value: string, min: number, max: number): string {
  const v = value.replace(/\s+/g, " ").trim();
  if (v.length < min || v.length > max) bad(`${label} بين ${min} و${max} حرفًا (الحالي ${v.length})`);
  if (HTML_TAG.test(v)) bad(`${label} نص عادي بلا وسوم HTML`);
  if (LINK_IN_TEXT.test(v)) bad(`${label} بلا روابط؛ ضع الرابط في sourceUrl`);
  const letters = v.replace(/[^\p{L}]/gu, "").length;
  const arabic = (v.match(ARABIC_LETTER) || []).length;
  if (!letters || arabic / letters < 0.7) bad(`${label} يجب أن يكون بالعربية`);
  return v;
}

/** يتحقق من جسم الطلب ويعيد الحقول المرسلة فقط، أو يرمي EntityTextError 400. */
export function parseEntityTextInput(body: unknown): EntityTextInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) bad("جسم الطلب غير صالح");
  const b = body as Record<string, unknown>;
  const extra = Object.keys(b).filter((k) => !(ENTITY_TEXT_FIELDS as readonly string[]).includes(k));
  if (extra.length) bad(`حقول غير مسموحة: ${extra.join("، ")}. المسموح: ${ENTITY_TEXT_FIELDS.join("، ")}`);
  const out: EntityTextInput = {};
  for (const key of ENTITY_TEXT_FIELDS) {
    if (b[key] === undefined) continue;
    if (typeof b[key] !== "string") bad(`${key} يجب أن يكون نصًا`);
  }
  if (typeof b.lead === "string") out.lead = checkArabicText("النبذة (lead)", b.lead, ENTITY_LEAD_MIN, ENTITY_LEAD_MAX);
  if (typeof b.fullTitle === "string") out.fullTitle = checkArabicText("اللقب الكامل (fullTitle)", b.fullTitle, 3, 200);
  if (typeof b.position === "string") out[PAGE_KEY.position] = checkArabicText("المنصب (position)", b.position, 2, 160);
  if (typeof b.sourceName === "string") out.sourceName = checkArabicText("اسم المصدر (sourceName)", b.sourceName, 2, 60);
  // الرابط والاسم معًا: رابط جديد مع اسم المصدر القديم ينسب النص لغير مصدره.
  if (typeof b.sourceUrl === "string" && typeof b.sourceName !== "string") bad("أرسل sourceName مع sourceUrl، مثل «سعوديبيديا» أو «موقع وزارة المالية»");
  if (typeof b.sourceUrl === "string") {
    const u = b.sourceUrl.trim();
    let ok = false;
    try {
      ok = new URL(u).protocol === "https:" && u.length <= 400;
    } catch {
      ok = false;
    }
    if (!ok) bad("رابط المصدر (sourceUrl) يجب أن يكون https وحتى 400 حرف");
    out.sourceUrl = u;
  }
  if (!Object.keys(out).length) bad(`أرسل حقلًا واحدًا على الأقل من: ${ENTITY_TEXT_FIELDS.join("، ")}`);
  return out;
}

export type EntityTextResult = {
  slug: string;
  changed: EntityTextField[];
  previous: EntityTextInput;
  current: EntityTextInput;
};

export async function setEntityText(slug: string, input: EntityTextInput): Promise<EntityTextResult> {
  const [row] = await db
    .select({ id: smartEntities.id, slug: smartEntities.slug, metadata: smartEntities.metadata })
    .from(smartEntities)
    .where(eq(smartEntities.slug, slug))
    .limit(1);
  const page = row ? readEntityPageMeta(row.metadata) : null;
  if (!row || !page) throw new EntityTextError(404, "not_found", "لا توجد صفحة كيان بهذا المعرّف");

  // تحقق قبل الحفظ: قيمة لا تطابق المخطط تُخفي الصفحة كلها (readEntityPageMeta).
  if (!entityPageMetaSchema.safeParse({ ...page, ...input }).success) bad("القيم لا تطابق وصف الصفحة");

  const previous: EntityTextInput = {};
  for (const key of Object.keys(input) as EntityTextField[]) previous[key] = page[key];

  // دمج ذري للحقول المرسلة وحدها داخل metadata.page، فلا يُعاد بقية الوصف إلى نسخة قديمة.
  await db
    .update(smartEntities)
    .set({
      metadata: sql`jsonb_set(${smartEntities.metadata}, '{page}', (${smartEntities.metadata} -> 'page') || ${JSON.stringify(input)}::jsonb, true)`,
      updatedAt: new Date(),
    })
    .where(and(eq(smartEntities.id, row.id), sql`jsonb_typeof(${smartEntities.metadata} -> 'page') = 'object'`));
  clearEntityPagesCache();

  return { slug: row.slug, changed: Object.keys(input) as EntityTextField[], previous, current: input };
}
