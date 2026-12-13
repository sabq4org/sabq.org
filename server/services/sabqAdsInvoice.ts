/**
 * بيانات الفاتورة الضريبية للمعلن (2026-12-13).
 * - الملفات (الشهادة الضريبية والعنوان الوطني) في التخزين الخاص تحت sabq-ads-invoice-docs/،
 *   ولا يراها إلا الفريق برابط موقّع قصير.
 * - آخر بيانات المنشأة تُحفظ في advertiser_profiles لتُعاد في الطلب القادم،
 *   ونسخة منها في metadata.invoice لعملية الطلب نفسها.
 */
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { advertiserProfiles } from "@shared/schema";
import {
  type InvoiceInput,
  type InvoiceSnapshot,
  type NationalAddress,
} from "@shared/sabqAdsInvoice";
import { ObjectStorageService, isPrivateObjectStorageConfigured } from "../objectStorage";
import { SabqAdsError } from "./sabqAdsService";
import { verifyReceiptFile } from "./sabqAdsTransfer";
import { getRedisClient } from "../redis";

const DOC_PREFIX = "sabq-ads-invoice-docs";

/**
 * سجل الملفات المرفوعة فعلًا: الطلب لا يقبل معرّف ملف لم يُرفع عبر /invoice-doc (حتى لا تظهر للفريق
 * «✓ شهادة» لملف غير موجود). Redis مشترك بين النسختين؛ الذاكرة احتياط محلي فقط.
 */
const DOC_TTL_SECONDS = 2 * 24 * 3600;
const docMemory = new Map<string, number>();
const docRegistryKey = (docId: string) => `sabq-ads:invoice-doc:${docId}`;

async function rememberDoc(docId: string): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.set(docRegistryKey(docId), "1", { expiration: { type: "EX", value: DOC_TTL_SECONDS } });
    return;
  }
  docMemory.set(docId, Date.now() + DOC_TTL_SECONDS * 1000);
}

async function docWasUploaded(docId: string): Promise<boolean> {
  const redis = getRedisClient();
  if (redis) return (await redis.get(docRegistryKey(docId))) !== null;
  const exp = docMemory.get(docId);
  return exp !== undefined && exp > Date.now();
}

/** المفتاح الذي يعيده uploadPrivateDocument على R2/S3 لهذا المعرّف. */
export function invoiceDocKey(docId: string): string {
  return `.private/${DOC_PREFIX}/${docId}`;
}

export async function storeInvoiceDoc(buffer: Buffer): Promise<{ docId: string; contentType: string }> {
  const file = await verifyReceiptFile(buffer).catch((err: unknown) => {
    // رسالة فحص الإيصال تذكر «الإيصال»: نعيد صياغتها لوثائق الفاتورة.
    if (err instanceof SabqAdsError && /الإيصال/.test(err.message)) throw new SabqAdsError("ارفع صورة أو ملف PDF للوثيقة");
    throw err;
  });
  if (!isPrivateObjectStorageConfigured()) throw new SabqAdsError("رفع الملفات غير متاح الآن. حاول بعد قليل.", 503);
  const docId = `${randomBytes(16).toString("hex")}.${file.ext}`;
  const stored = await new ObjectStorageService().uploadPrivateDocument(`${DOC_PREFIX}/${docId}`, file.buffer, file.contentType);
  if (stored.path !== invoiceDocKey(docId)) console.warn("[sabq-ads] unexpected invoice doc key", stored.path);
  await rememberDoc(docId);
  return { docId, contentType: file.contentType };
}

export interface SavedInvoice {
  type: "tax" | "simplified" | null;
  legalName: string | null;
  vatNumber: string | null;
  address: NationalAddress | null;
  hasVatCertificate: boolean;
  hasNationalAddress: boolean;
  updatedAt: string | null;
}

type ProfileInvoiceRow = {
  invoiceType: string | null;
  invoiceLegalName: string | null;
  vatNumber: string | null;
  nationalAddress: unknown;
  vatCertificateKey: string | null;
  nationalAddressDocKey: string | null;
  invoiceInfoUpdatedAt: Date | null;
};

const invoiceCols = {
  invoiceType: advertiserProfiles.invoiceType,
  invoiceLegalName: advertiserProfiles.invoiceLegalName,
  vatNumber: advertiserProfiles.vatNumber,
  nationalAddress: advertiserProfiles.nationalAddress,
  vatCertificateKey: advertiserProfiles.vatCertificateKey,
  nationalAddressDocKey: advertiserProfiles.nationalAddressDocKey,
  invoiceInfoUpdatedAt: advertiserProfiles.invoiceInfoUpdatedAt,
};

async function profileInvoice(advertiserId: string): Promise<(ProfileInvoiceRow & { email: string }) | null> {
  const [row] = await db
    .select({ ...invoiceCols, email: advertiserProfiles.email })
    .from(advertiserProfiles)
    .where(eq(advertiserProfiles.id, advertiserId))
    .limit(1);
  return row ?? null;
}

function toSaved(row: ProfileInvoiceRow | null): SavedInvoice {
  return {
    type: row?.invoiceType === "tax" || row?.invoiceType === "simplified" ? row.invoiceType : null,
    legalName: row?.invoiceLegalName ?? null,
    vatNumber: row?.vatNumber ?? null,
    address: (row?.nationalAddress as NationalAddress | null) ?? null,
    hasVatCertificate: Boolean(row?.vatCertificateKey),
    hasNationalAddress: Boolean(row?.nationalAddressDocKey),
    updatedAt: row?.invoiceInfoUpdatedAt ? row.invoiceInfoUpdatedAt.toISOString() : null,
  };
}

export async function getSavedInvoice(advertiserId: string): Promise<SavedInvoice & { email: string } | null> {
  const row = await profileInvoice(advertiserId);
  return row ? { ...toSaved(row), email: row.email } : null;
}

/**
 * يحوّل مدخلات الطلب إلى نسخة محفوظة. الملف الناقص يؤخذ من حساب المعلن فقط إن كان
 * صاحب الجلسة هو صاحب البريد نفسه (sessionAdvertiserId === advertiserId).
 */
export async function resolveInvoice(
  input: InvoiceInput,
  advertiserId: string,
  sessionAdvertiserId: string | null,
): Promise<InvoiceSnapshot> {
  if (input.type === "simplified") return { type: "simplified" };
  for (const [doc, label] of [
    [input.vatCertificateDoc, "الشهادة الضريبية"],
    [input.nationalAddressDoc, "وثيقة العنوان الوطني"],
  ] as const) {
    if (doc && !(await docWasUploaded(doc))) throw new SabqAdsError(`انتهت صلاحية ملف ${label} المرفوع. ارفعه مرة أخرى.`);
  }
  let vatCertificateKey = input.vatCertificateDoc ? invoiceDocKey(input.vatCertificateDoc) : null;
  let nationalAddressKey = input.nationalAddressDoc ? invoiceDocKey(input.nationalAddressDoc) : null;
  if ((!vatCertificateKey || !nationalAddressKey) && sessionAdvertiserId && sessionAdvertiserId === advertiserId) {
    const saved = await profileInvoice(advertiserId);
    vatCertificateKey ||= saved?.vatCertificateKey ?? null;
    nationalAddressKey ||= saved?.nationalAddressDocKey ?? null;
  }
  if (!vatCertificateKey) throw new SabqAdsError("ارفع الشهادة الضريبية (صورة أو PDF)");
  if (!nationalAddressKey) throw new SabqAdsError("ارفع وثيقة العنوان الوطني (صورة أو PDF)");
  return {
    type: "tax",
    legalName: input.legalName,
    vatNumber: input.vatNumber,
    address: { ...input.address, additionalNumber: input.address.additionalNumber ?? "" },
    vatCertificateKey,
    nationalAddressKey,
  };
}

/** يحفظ آخر بيانات فاتورة في حساب المعلن. الفاتورة المبسطة لا تمسح بيانات منشأة محفوظة. */
export async function saveProfileInvoice(advertiserId: string, snap: InvoiceSnapshot, opts: { explicit?: boolean } = {}): Promise<void> {
  if (snap.type !== "tax") {
    // من الطلب: لا نغيّر نوعًا محفوظًا. من «فواتيري»: اختيار المعلن الصريح (البيانات تبقى للرجوع).
    if (!opts.explicit) {
      const row = await profileInvoice(advertiserId);
      if (row?.invoiceType) return;
    }
    await db.update(advertiserProfiles).set({ invoiceType: "simplified", invoiceInfoUpdatedAt: new Date() }).where(eq(advertiserProfiles.id, advertiserId));
    return;
  }
  await db
    .update(advertiserProfiles)
    .set({
      invoiceType: "tax",
      invoiceLegalName: snap.legalName ?? null,
      vatNumber: snap.vatNumber ?? null,
      nationalAddress: snap.address ?? null,
      vatCertificateKey: snap.vatCertificateKey ?? null,
      nationalAddressDocKey: snap.nationalAddressKey ?? null,
      invoiceInfoUpdatedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(advertiserProfiles.id, advertiserId));
}
