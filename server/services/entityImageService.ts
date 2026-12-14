/**
 * «صورة الكيان»: يضع صورة رسمية لصفحة شخصية أو جهة أو مدينة (/entity/:slug)
 * من رابط عام أو بايتات base64، مع اسم المصدر. يحوّل الصورة WebP بمقاس الصفحة،
 * يرفعها بمسار صور الأخبار (media.sabq.org أو Cloudflare Images)، ثم يحدّث
 * smart_entities.image_url و metadata.page.imageCredit.
 * العقد: docs/systems/seo-ssr/SYSTEM.md
 */
import sharp, { type Metadata } from "sharp";
import { and, eq, sql } from "drizzle-orm";
import { smartEntities } from "@shared/schema";
import { entityPageMetaSchema, readEntityPageMeta } from "@shared/entityPages";
import { db } from "../db";
import { newsImageStorageService } from "./newsImageStorageService";
import { clearEntityPagesCache } from "./entityPagesService";
import {
  PUBLIC_IMAGE_MAX_BYTES,
  PUBLIC_IMAGE_MIME_TYPES,
  PublicImageFetchError,
  fetchPublicImage,
} from "../utils/publicImageFetch";

export const ENTITY_IMAGE_MIN_SIDE = 200;
export const ENTITY_IMAGE_MAX_SIDE = 800;

export type EntityImageInput = {
  url?: string;
  dataBase64?: string;
  mimeType?: string;
  sourceName: string;
  sourceUrl?: string;
};

export class EntityImageError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** يتحقق من جسم الطلب ويعيد مدخلًا نظيفًا، أو يرمي EntityImageError 400. */
export function parseEntityImageInput(body: unknown): EntityImageInput {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new EntityImageError(400, "validation_error", "جسم الطلب غير صالح");
  }
  const allowed = new Set(["url", "dataBase64", "mimeType", "sourceName", "sourceUrl"]);
  const b = body as Record<string, unknown>;
  const extra = Object.keys(b).filter((k) => !allowed.has(k));
  if (extra.length) throw new EntityImageError(400, "validation_error", `حقول غير معروفة: ${extra.join("، ")}`);
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : undefined);
  const url = str(b.url) || undefined;
  const dataBase64 = str(b.dataBase64) || undefined;
  if (!url === !dataBase64) {
    throw new EntityImageError(400, "validation_error", "أرسل رابط الصورة (url) أو بياناتها (dataBase64)، واحدًا منهما فقط");
  }
  const sourceName = str(b.sourceName);
  if (!sourceName || sourceName.length > 60) {
    throw new EntityImageError(400, "validation_error", "اسم مصدر الصورة مطلوب (حتى 60 حرفًا)، مثل «واس» أو «موقع الوزارة»");
  }
  const sourceUrl = str(b.sourceUrl) || undefined;
  if (sourceUrl && (!/^https?:\/\//i.test(sourceUrl) || sourceUrl.length > 400)) {
    throw new EntityImageError(400, "validation_error", "رابط مصدر الصورة غير صالح");
  }
  const mimeType = str(b.mimeType)?.toLowerCase();
  if (dataBase64) {
    if (!mimeType || !(PUBLIC_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType)) {
      throw new EntityImageError(400, "invalid_image", "نوع الصورة يجب أن يكون JPEG أو PNG أو WebP");
    }
    if (dataBase64.length > Math.ceil(PUBLIC_IMAGE_MAX_BYTES / 3) * 4) {
      throw new EntityImageError(400, "too_large", "الصورة أكبر من 8 ميغابايت");
    }
  }
  return { url, dataBase64, mimeType, sourceName, sourceUrl };
}

/** يقرأ بايتات الصورة ويحوّلها WebP بمقاس الصفحة. يرفض ما ليس صورة أو الصغير جدًا. */
export async function prepareEntityImage(buffer: Buffer): Promise<{ webp: Buffer; width: number; height: number }> {
  let meta: Metadata;
  try {
    meta = await sharp(buffer, { limitInputPixels: 40_000_000 }).metadata();
  } catch {
    throw new EntityImageError(400, "invalid_image", "الملف ليس صورة صالحة");
  }
  if (!meta.format || !["jpeg", "png", "webp"].includes(meta.format)) {
    throw new EntityImageError(400, "invalid_image", "نوع الصورة يجب أن يكون JPEG أو PNG أو WebP");
  }
  const w = meta.width || 0;
  const h = meta.height || 0;
  if (Math.min(w, h) < ENTITY_IMAGE_MIN_SIDE) {
    throw new EntityImageError(400, "image_too_small", `الصورة صغيرة (${w}×${h})؛ أقل ضلع ${ENTITY_IMAGE_MIN_SIDE} بكسل`);
  }
  const { data, info } = await sharp(buffer, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize({ width: ENTITY_IMAGE_MAX_SIDE, height: ENTITY_IMAGE_MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 85 })
    .toBuffer({ resolveWithObject: true });
  return { webp: data, width: info.width, height: info.height };
}

function riyadhDate(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(now);
}

export type EntityImageResult = {
  slug: string;
  imageUrl: string;
  previousImageUrl: string | null;
  width: number;
  height: number;
  imageCredit: { name: string; url?: string; at: string };
};

/**
 * isCancelled: يعيد true إن أُغلق الطلب (مهلة جسر الموصل مثلًا)، فلا تُرفع الصورة
 * ولا تتغير الصفحة بعد أن تلقى المرسل فشلًا.
 */
export async function setEntityImage(
  slug: string,
  input: EntityImageInput,
  actorId: string,
  isCancelled: () => boolean = () => false,
): Promise<EntityImageResult> {
  const [row] = await db
    .select({ id: smartEntities.id, slug: smartEntities.slug, imageUrl: smartEntities.imageUrl, metadata: smartEntities.metadata })
    .from(smartEntities)
    .where(eq(smartEntities.slug, slug))
    .limit(1);
  const page = row ? readEntityPageMeta(row.metadata) : null;
  if (!row || !page) throw new EntityImageError(404, "not_found", "لا توجد صفحة كيان بهذا المعرّف");

  let raw: Buffer;
  if (input.url) {
    try {
      raw = (await fetchPublicImage(input.url)).buffer;
    } catch (error) {
      if (error instanceof PublicImageFetchError) {
        throw new EntityImageError(error.code === "blocked_host" ? 400 : 422, error.code, error.message);
      }
      throw error;
    }
  } else {
    raw = Buffer.from(input.dataBase64 || "", "base64");
    if (!raw.length) throw new EntityImageError(400, "invalid_image", "بيانات base64 غير صالحة");
  }
  const { webp, width, height } = await prepareEntityImage(raw);
  if (isCancelled()) throw new EntityImageError(499, "cancelled", "أُلغي الطلب قبل حفظ الصورة");

  const upload = await newsImageStorageService.upload({
    buffer: webp,
    filename: `entity-${row.slug}.webp`,
    mimeType: "image/webp",
    purpose: "article-entity-image",
    metadata: { uploadedBy: actorId, entitySlug: row.slug },
    rolloutKey: row.slug,
  });
  if (!upload.success || !upload.deliveryUrl) {
    throw new EntityImageError(502, "upload_failed", "تعذر حفظ الصورة، حاول مرة أخرى");
  }

  const imageCredit = { name: input.sourceName, ...(input.sourceUrl ? { url: input.sourceUrl } : {}), at: riyadhDate() };
  // تحقق قبل الحفظ: قيمة لا تطابق المخطط تُخفي الصفحة كلها (readEntityPageMeta).
  const nextPage = entityPageMetaSchema.safeParse({ ...page, imageCredit });
  if (!nextPage.success) throw new EntityImageError(400, "validation_error", "بيانات مصدر الصورة غير صالحة");
  if (isCancelled()) throw new EntityImageError(499, "cancelled", "أُلغي الطلب قبل حفظ الصورة");

  // تحديث ذري لحقل imageCredit وحده داخل JSON الحالي، فلا يُعاد وصف الصفحة إلى نسخة
  // قُرئت قبل الجلب والرفع إن عدّلها محرر في الأثناء.
  await db
    .update(smartEntities)
    .set({
      imageUrl: upload.deliveryUrl,
      metadata: sql`jsonb_set(${smartEntities.metadata}, '{page,imageCredit}', ${JSON.stringify(imageCredit)}::jsonb, true)`,
      updatedAt: new Date(),
    })
    .where(and(eq(smartEntities.id, row.id), sql`jsonb_typeof(${smartEntities.metadata} -> 'page') = 'object'`));
  clearEntityPagesCache();

  return { slug: row.slug, imageUrl: upload.deliveryUrl, previousImageUrl: row.imageUrl, width, height, imageCredit };
}
