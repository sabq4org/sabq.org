/**
 * «محاسب سبق»: ربط بوت المحاسبة الخارجي بطلبات «إعلانات سبق» (shared/sabqAdsAccounting.ts).
 * - التنبيه: بريد البوت + ويب هوك موقّع (HMAC) عند: طلب جديد، تأكيد السداد، الإلغاء، وصول المستند.
 *   الحمولة بلا بيانات شخصية: البوت يقرأ التفاصيل عبر الموصل بعمليات ممنوحة له وحده.
 * - البوت يرفع عرض السعر (قبل السداد) والفاتورة (بعده) PDF إلى التخزين الخاص.
 * - الإرسال للمعلن بضغطة من «بانتظار السداد»، أو تلقائيًا إن فُعّل المفتاح.
 * كل التنبيهات «أفضل جهد»: لا تُفشل الطلب الأصلي.
 */
import { createHmac, randomBytes } from "node:crypto";
import https from "node:https";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "../db";
import { advertiserTransactions, botEditorOperations, nativeAds, sabqAdAccountingDocs, systemSettings } from "@shared/schema";
import {
  ACCOUNTANT_READ_OPS,
  ACCOUNTANT_WRITE_OPS,
  ACCOUNTING_DOC_LABELS,
  ACCOUNTING_EVENT_LABELS,
  ACCOUNTING_PDF_MAX_BYTES,
  DEFAULT_ACCOUNTING_SETTINGS,
  SABQ_ADS_ACCOUNTING_SETTINGS_KEY,
  looksLikePdf,
  parseAccountingSettings,
  webhookSignedPayload,
  type AccountingDocKind,
  type AccountingDocUpload,
  type AccountingDocView,
  type AccountingEvent,
  type AccountingOrderState,
  type AccountingSettings,
  type AccountingSettingsSave,
} from "@shared/sabqAdsAccounting";
import { receiptNumber, splitReceiptAmounts } from "@shared/advertiserPortal";
import type { InvoiceSnapshot } from "@shared/sabqAdsInvoice";
import { ObjectStorageService, isPrivateObjectStorageConfigured } from "../objectStorage";
import { sendEmailNotification } from "./email";
import { SabqAdsError, getAd } from "./sabqAdsService";
import { markTransferSent, prepareTransferDetails } from "./sabqAdsTransfer";
import { parseAllowedUrl, safeLookup } from "./sabqAdsAutofill";
import { grantBotOperations, listRegisteredBots } from "./mcp/botsAdminService";

type AdRow = typeof nativeAds.$inferSelect;
type TxRow = typeof advertiserTransactions.$inferSelect;
type DocRow = typeof sabqAdAccountingDocs.$inferSelect;

const SITE = (process.env.FRONTEND_URL || "https://sabq.org").replace(/\/+$/, "");
const FILE_LINK_TTL_SEC = 600;
const iso = (d: Date | string | null | undefined) => (d == null ? null : new Date(d).toISOString());
const sar = (h: number) => (h / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ─── الإعدادات ───

let cache: { at: number; value: AccountingSettings } | null = null;

/** fresh: يتجاوز الكاش (قبل أي كتابة، حتى لا تكتب نسخة من الخادم إعدادات قديمة فوق تعديل أحدث). */
export async function getAccountingSettings(opts?: { fresh?: boolean }): Promise<AccountingSettings> {
  if (!opts?.fresh && cache && Date.now() - cache.at < 15_000) return cache.value;
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, SABQ_ADS_ACCOUNTING_SETTINGS_KEY)).limit(1);
  const value = row ? parseAccountingSettings(row.value) : DEFAULT_ACCOUNTING_SETTINGS;
  cache = { at: Date.now(), value };
  return value;
}

async function writeSettings(value: AccountingSettings): Promise<AccountingSettings> {
  await db
    .insert(systemSettings)
    .values({ key: SABQ_ADS_ACCOUNTING_SETTINGS_KEY, value, category: "ads", isPublic: false })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: new Date() } });
  cache = { at: Date.now(), value };
  return value;
}

/** رابط ويب هوك مقبول: https فقط، بلا عناوين داخلية. */
export function allowedWebhookUrl(raw: string): URL | null {
  const u = parseAllowedUrl(raw);
  return u && u.protocol === "https:" ? u : null;
}

export async function saveAccountingSettings(input: AccountingSettingsSave): Promise<AccountingSettings> {
  const prev = await getAccountingSettings({ fresh: true });
  if (input.webhookUrl && !allowedWebhookUrl(input.webhookUrl)) throw new SabqAdsError("رابط الويب هوك يجب أن يبدأ بـ https وأن يكون عنوانًا عامًا.");
  if (input.enabled && !input.botUserId) throw new SabqAdsError("اختر حساب «محاسب سبق» من قائمة البوتات أولًا.");
  if (input.botUserId) {
    const bots = await listRegisteredBots();
    if (!bots.some((b) => b.userId === input.botUserId)) throw new SabqAdsError("البوت غير مسجّل في «صلاحيات البوتات».", 404);
    if (input.botUserId !== prev.botUserId || !prev.enabled) {
      // يأخذ البوت عمليات المحاسبة الثلاث فقط، بمعرّف صريح (فلا تُحجب عنه بيانات الفاتورة).
      try {
        await grantBotOperations(input.botUserId, { read: ACCOUNTANT_READ_OPS, write: ACCOUNTANT_WRITE_OPS });
      } catch (err) {
        throw new SabqAdsError((err as Error).message || "تعذر منح البوت صلاحياته", 409);
      }
    }
  }
  return writeSettings({ ...prev, ...input, botEmail: input.botEmail.trim(), webhookUrl: input.webhookUrl.trim() });
}

/** مفتاح توقيع جديد: يُعاد كاملًا هذه المرة فقط. */
export async function rotateWebhookKey(): Promise<string> {
  const prev = await getAccountingSettings({ fresh: true });
  const key = `whsec_${randomBytes(24).toString("base64url")}`;
  await writeSettings({ ...prev, webhookKey: key });
  return key;
}

export async function isAccountantBot(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const s = await getAccountingSettings();
  return s.enabled && s.botUserId === userId;
}

// ─── بيانات الطلب ───

async function latestDeposit(adId: string): Promise<TxRow | undefined> {
  const [tx] = await db
    .select()
    .from(advertiserTransactions)
    .where(and(eq(advertiserTransactions.adId, adId), eq(advertiserTransactions.type, "deposit")))
    .orderBy(desc(advertiserTransactions.createdAt))
    .limit(1);
  return tx;
}

async function loadOrder(adId: string): Promise<{ ad: AdRow; tx: TxRow }> {
  const ad = await getAd(adId);
  if (!ad || !ad.isSelfServe) throw new SabqAdsError("الطلب غير موجود", 404);
  const tx = await latestDeposit(ad.id);
  if (!tx) throw new SabqAdsError("لا توجد عملية دفع لهذا الطلب", 409);
  return { ad, tx };
}

type OrderPhase = "awaiting_payment" | "paid" | "cancelled";
function phaseOf(ad: AdRow, tx: TxRow): OrderPhase {
  if (tx.status === "completed") return "paid";
  if (ad.status === "pending_payment" && ["pending", "failed"].includes(tx.status)) return "awaiting_payment";
  return "cancelled";
}

function docView(d: DocRow): AccountingDocView {
  return {
    id: d.id,
    kind: d.kind as AccountingDocKind,
    number: d.docNumber,
    totalHalalas: d.totalHalalas,
    vatHalalas: d.vatHalalas,
    status: d.status as AccountingDocView["status"],
    sentAt: iso(d.sentAt),
    sentAuto: d.sentAuto,
    createdAt: iso(d.createdAt)!,
  };
}

async function docsFor(adIds: string[]): Promise<DocRow[]> {
  if (!adIds.length) return [];
  return db
    .select()
    .from(sabqAdAccountingDocs)
    .where(and(inArray(sabqAdAccountingDocs.adId, adIds), ne(sabqAdAccountingDocs.status, "void")))
    .orderBy(desc(sabqAdAccountingDocs.createdAt));
}

function latestOf(docs: DocRow[], adId: string, kind: AccountingDocKind): DocRow | undefined {
  return docs.find((d) => d.adId === adId && d.kind === kind);
}

interface QueueItem {
  id: string;
  orderNumber: string;
  title: string;
  totalSar: number;
  createdAt: string;
  paidAt: string | null;
}

/** ما ينتظر البوت: طلبات بلا عرض سعر، ومدفوعة بلا فاتورة (آخر 90 يومًا). */
export async function accountingQueue(): Promise<{ needsQuote: QueueItem[]; needsInvoice: QueueItem[] }> {
  const rows = await db
    .select({ ad: nativeAds, tx: advertiserTransactions })
    .from(nativeAds)
    .innerJoin(advertiserTransactions, and(eq(advertiserTransactions.adId, nativeAds.id), eq(advertiserTransactions.type, "deposit")))
    .where(
      and(
        eq(nativeAds.isSelfServe, true),
        sql`${advertiserTransactions.createdAt} > now() - interval '90 days'`,
        sql`((${nativeAds.status} = 'pending_payment' and ${advertiserTransactions.status} in ('pending','failed')) or (${advertiserTransactions.status} = 'completed' and ${nativeAds.status} <> 'cancelled'))`,
        // آخر عملية لكل إعلان فقط، وبلا مستند مطلوب بعد: الشرطان قبل الحد حتى لا تحجب الطلبات المنجزة الأقدمَ المنتظرة.
        sql`not exists (select 1 from ${advertiserTransactions} newer where newer.ad_id = ${nativeAds.id} and newer.type = 'deposit' and newer.created_at > ${advertiserTransactions.createdAt})`,
        sql`not exists (select 1 from ${sabqAdAccountingDocs} d where d.ad_id = ${nativeAds.id} and d.status <> 'void' and d.kind = case when ${advertiserTransactions.status} = 'completed' then 'invoice' else 'quote' end)`,
      ),
    )
    .orderBy(desc(advertiserTransactions.createdAt))
    .limit(300);
  // آخر عملية لكل إعلان فقط.
  const seen = new Set<string>();
  const latest = rows.filter((r) => (seen.has(r.ad.id) ? false : (seen.add(r.ad.id), true)));
  const docs = await docsFor(latest.map((r) => r.ad.id));
  const item = (r: (typeof latest)[number]): QueueItem => ({
    id: r.ad.id,
    orderNumber: receiptNumber(r.tx.id, r.tx.createdAt),
    title: r.ad.title,
    totalSar: r.tx.amountHalalas / 100,
    createdAt: iso(r.tx.createdAt)!,
    paidAt: r.tx.status === "completed" ? iso((r.tx.metadata as { confirmedAt?: string } | null)?.confirmedAt ?? r.tx.createdAt) : null,
  });
  return {
    needsQuote: latest.filter((r) => r.tx.status !== "completed" && !latestOf(docs, r.ad.id, "quote")).map(item),
    needsInvoice: latest.filter((r) => r.tx.status === "completed" && r.ad.status !== "cancelled" && !latestOf(docs, r.ad.id, "invoice")).map(item),
  };
}

/** تفاصيل طلب للبوت: بيانات الفاتورة كما أرسلها المعلن، والملفان برابطين قصيري العمر. */
export async function accountingOrderDetails(adId: string) {
  const { ad, tx } = await loadOrder(adId);
  const meta = (tx.metadata ?? {}) as { invoice?: InvoiceSnapshot; packageName?: string; impressions?: number; confirmedAt?: string };
  const inv = meta.invoice ?? null;
  const split = splitReceiptAmounts(tx.amountHalalas, meta as Record<string, unknown>);
  const storage = new ObjectStorageService();
  const link = async (key: string | null | undefined) => (key ? storage.getPrivateFileDownloadURL(key, FILE_LINK_TTL_SEC).catch(() => null) : null);
  const [vatCertificateUrl, nationalAddressUrl, docs] = await Promise.all([link(inv?.vatCertificateKey), link(inv?.nationalAddressKey), docsFor([ad.id])]);
  return {
    id: ad.id,
    orderNumber: receiptNumber(tx.id, tx.createdAt),
    phase: phaseOf(ad, tx),
    adTitle: ad.title,
    packageName: meta.packageName ?? null,
    impressions: Number(meta.impressions) || null,
    amounts: { baseSar: split.base / 100, vatSar: split.vat / 100, totalSar: split.total / 100, currency: "SAR" },
    orderedAt: iso(tx.createdAt),
    paidAt: tx.status === "completed" ? iso(meta.confirmedAt ?? tx.createdAt) : null,
    customer: {
      legalName: inv?.legalName ?? null,
      vatNumber: inv?.vatNumber ?? null,
      nationalAddress: inv?.address ?? null,
      contactName: ad.advertiserName,
      company: ad.advertiserCompany,
      email: ad.advertiserEmail,
      phone: ad.advertiserPhone,
    },
    files: {
      vatCertificateUrl,
      nationalAddressUrl,
      expiresInSeconds: FILE_LINK_TTL_SEC,
    },
    documents: docs.map(docView),
  };
}

// ─── رفع المستند ───

export function decodePdf(b64: string): Buffer {
  const clean = b64.replace(/^data:application\/pdf;base64,/, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) throw new SabqAdsError("بيانات الملف ليست base64 صحيحة");
  const buf = Buffer.from(clean, "base64");
  if (buf.length > ACCOUNTING_PDF_MAX_BYTES) throw new SabqAdsError("الملف أكبر من 5 ميجا");
  if (!looksLikePdf(buf)) throw new SabqAdsError("الملف ليس PDF");
  return buf;
}

export async function uploadAccountingDoc(adId: string, input: AccountingDocUpload, botUserId: string): Promise<{ doc: AccountingDocView; sent: boolean; sendError: string | null }> {
  const { ad, tx } = await loadOrder(adId);
  const phase = phaseOf(ad, tx);
  if (input.kind === "quote" && phase !== "awaiting_payment") throw new SabqAdsError("عرض السعر يُرفع لطلب ينتظر السداد فقط.", 409);
  if (input.kind === "invoice" && phase !== "paid") throw new SabqAdsError("الفاتورة تُرفع بعد تأكيد السداد فقط.", 409);
  const totalHalalas = Math.round(input.totalSar * 100);
  if (input.kind === "invoice" && Math.abs(totalHalalas - tx.amountHalalas) > 100) {
    throw new SabqAdsError(`مبلغ الفاتورة يختلف عن المسدد (${sar(tx.amountHalalas)} ر.س).`, 409);
  }
  const pdf = decodePdf(input.pdfBase64);
  if (!isPrivateObjectStorageConfigured()) throw new SabqAdsError("التخزين الخاص غير متاح الآن.", 503);
  const key = `sabq-ads-accounting/${ad.id}/${input.kind}-${Date.now()}.pdf`;
  const stored = await new ObjectStorageService().uploadPrivateDocument(key, pdf, "application/pdf");

  let row: DocRow;
  try {
    row = await db.transaction(async (t) => {
      // عرض سعر جديد يحل محل غير المرسل (التصحيح قبل الإرسال).
      await t
        .update(sabqAdAccountingDocs)
        .set({ status: "void" })
        .where(and(eq(sabqAdAccountingDocs.adId, ad.id), eq(sabqAdAccountingDocs.kind, input.kind), eq(sabqAdAccountingDocs.status, "ready")));
      const [inserted] = await t
        .insert(sabqAdAccountingDocs)
        .values({
          adId: ad.id,
          transactionId: tx.id,
          kind: input.kind,
          docNumber: input.number,
          totalHalalas,
          vatHalalas: input.vatSar == null ? null : Math.round(input.vatSar * 100),
          storageKey: stored.path,
          externalRef: input.externalRef || null,
          uploadedBy: botUserId,
        })
        .returning();
      return inserted;
    });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw new SabqAdsError(`المستند ${input.number} مرفوع من قبل لهذا الطلب.`, 409);
    throw err;
  }

  const settings = await getAccountingSettings();
  const auto = input.kind === "quote" ? settings.autoSendQuote : settings.autoSendInvoice;
  if (!auto) return { doc: docView(row), sent: false, sendError: null };
  try {
    const sent = await sendAccountingDoc(row.id, botUserId, true);
    return { doc: sent, sent: true, sendError: null };
  } catch (err) {
    // يبقى «جاهز» ويظهر للفريق بزر «أرسل».
    return { doc: docView(row), sent: false, sendError: (err as Error).message };
  }
}

// ─── الإرسال للمعلن ───

export async function emailWithTimeout(o: { to: string; subject: string; lines: string[]; footer?: string }, ms = 15_000): Promise<boolean> {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.8;color:#1B2B3A">${o.lines
    .map((l) => `<p>${esc(l)}</p>`)
    .join("")}<p style="color:#6B7A89;font-size:13px">${esc(o.footer || "إعلانات سبق")}</p></div>`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([
      sendEmailNotification({ to: o.to, subject: o.subject, text: o.lines.join("\n\n"), html }),
      new Promise<{ success: boolean }>((resolve) => {
        timer = setTimeout(() => resolve({ success: false }), ms);
      }),
    ]);
    return r.success;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function publicDocUrl(reportToken: string, docId: string): string {
  return `${SITE}/api/sabq-ads/public/order/${encodeURIComponent(reportToken)}/documents/${encodeURIComponent(docId)}`;
}

/** يرسل المستند للمعلن بالبريد ويعلّمه «أُرسل». عرض السعر يحمل بيانات التحويل معه. */
export async function sendAccountingDoc(docId: string, actorUserId: string, auto = false): Promise<AccountingDocView> {
  const [doc] = await db.select().from(sabqAdAccountingDocs).where(eq(sabqAdAccountingDocs.id, docId)).limit(1);
  if (!doc) throw new SabqAdsError("المستند غير موجود", 404);
  if (doc.status !== "ready") throw new SabqAdsError(doc.status === "sent" ? "أُرسل هذا المستند من قبل." : "هذا المستند أُلغي.", 409);
  const { ad, tx } = await loadOrder(doc.adId);
  if (!ad.advertiserEmail) throw new SabqAdsError("لا يوجد بريد لهذا المعلن.", 409);
  const label = ACCOUNTING_DOC_LABELS[doc.kind as AccountingDocKind];
  const link = ad.reportToken ? publicDocUrl(ad.reportToken, doc.id) : `${SITE}/advertise/dashboard/receipts`;
  let lines: string[];
  if (doc.kind === "quote") {
    if (phaseOf(ad, tx) !== "awaiting_payment") throw new SabqAdsError("الطلب لم يعد ينتظر السداد.", 409);
    const p = await prepareTransferDetails(ad.id, `رقم عرض السعر المرفق: ${doc.docNumber}`);
    lines = [
      `${label} لإعلانك «${ad.title}»: رقم ${doc.docNumber} بمبلغ ${sar(doc.totalHalalas)} ريال شامل الضريبة.`,
      `حمّل عرض السعر (PDF): ${link}`,
      ...p.lines,
    ];
  } else {
    lines = [
      `مرحبًا ${ad.advertiserName}،`,
      `شكرًا لسدادك. هذه ${label} لإعلانك «${ad.title}»: رقم ${doc.docNumber} بمبلغ ${sar(doc.totalHalalas)} ريال.`,
      `حمّل الفاتورة (PDF): ${link}`,
      `تجدها أيضًا في حسابك تحت «الإيصالات»: ${SITE}/advertise/dashboard/receipts`,
    ];
  }
  // نحجز الإرسال أولًا: ضغطتان متزامنتان لا ترسلان بريدين.
  const [claimed] = await db
    .update(sabqAdAccountingDocs)
    .set({ status: "sent", sentAt: new Date(), sentBy: actorUserId, sentAuto: auto })
    .where(and(eq(sabqAdAccountingDocs.id, doc.id), eq(sabqAdAccountingDocs.status, "ready")))
    .returning();
  if (!claimed) throw new SabqAdsError("أُرسل هذا المستند من قبل.", 409);
  const ok = await emailWithTimeout({ to: ad.advertiserEmail, subject: `${label} لإعلانك في سبق: ${doc.docNumber}`, lines });
  if (!ok) {
    await db.update(sabqAdAccountingDocs).set({ status: "ready", sentAt: null, sentBy: null, sentAuto: false }).where(eq(sabqAdAccountingDocs.id, doc.id));
    throw new SabqAdsError("تعذر إرسال البريد، حاول بعد قليل.", 502);
  }
  if (doc.kind === "quote") {
    const prev = Number((tx.metadata as { transferSentCount?: number } | null)?.transferSentCount) || 0;
    await markTransferSent(tx.id, actorUserId, prev).catch((err) => console.error("[sabq-ads] accounting mark-sent failed", err));
  }
  void notifyAccounting("document.sent", ad.id, { documentId: doc.id, kind: doc.kind, number: doc.docNumber });
  return docView(claimed);
}

// ─── التنبيه (بريد + ويب هوك) ───

function postSigned(url: URL, body: string, key: string, event: string): Promise<number> {
  const t = Math.floor(Date.now() / 1000);
  const sig = key ? createHmac("sha256", key).update(webhookSignedPayload(t, body)).digest("hex") : "";
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: "POST",
        lookup: safeLookup,
        timeout: 8_000,
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
          "user-agent": "SabqAccounting/1.0 (+https://sabq.org)",
          "x-sabq-event": event,
          ...(sig ? { "x-sabq-signature": `t=${t},v1=${sig}` } : {}),
        },
      },
      (res) => {
        res.resume();
        resolve(res.statusCode || 0);
      },
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end(body);
  });
}

/** يحدّث lastWebhook وحده داخل JSONB، فلا يعيد كتابة بقية الإعدادات من كاش قديم. */
async function recordWebhook(event: string, status: number | null, ok: boolean): Promise<void> {
  const lastWebhook = { at: new Date().toISOString(), event, status, ok };
  try {
    await db
      .update(systemSettings)
      .set({ value: sql`jsonb_set(${systemSettings.value}, '{lastWebhook}', ${JSON.stringify(lastWebhook)}::jsonb, true)`, updatedAt: new Date() })
      .where(eq(systemSettings.key, SABQ_ADS_ACCOUNTING_SETTINGS_KEY));
    if (cache) cache = { at: cache.at, value: { ...cache.value, lastWebhook } };
  } catch {
    /* تسجيل النتيجة لا يوقف التنبيه */
  }
}

/** حمولة بلا بيانات شخصية: البوت يقرأ التفاصيل عبر الموصل. */
async function payloadFor(event: AccountingEvent, adId: string | null, extra?: Record<string, unknown>) {
  const base = { event, occurredAt: new Date().toISOString(), source: "sabq.org" };
  if (!adId) return { ...base, ...extra };
  const ad = await getAd(adId);
  const tx = ad ? await latestDeposit(ad.id) : undefined;
  return {
    ...base,
    order: ad
      ? { id: ad.id, orderNumber: tx ? receiptNumber(tx.id, tx.createdAt) : null, title: ad.title, totalSar: tx ? tx.amountHalalas / 100 : null }
      : { id: adId },
    ...extra,
  };
}

export async function notifyAccounting(event: AccountingEvent, adId: string | null, extra?: Record<string, unknown>): Promise<{ email: boolean; webhook: number | null }> {
  const out = { email: false, webhook: null as number | null };
  try {
    const s = await getAccountingSettings();
    if (!s.enabled && event !== "test") return out;
    const payload = await payloadFor(event, adId, extra);
    const order = (payload as { order?: { orderNumber?: string | null; title?: string } }).order;
    if (s.emailAlerts && s.botEmail) {
      const lines = [
        `${ACCOUNTING_EVENT_LABELS[event]}${order?.orderNumber ? ` · ${order.orderNumber}` : ""}`,
        ...(order?.title ? [`الإعلان: ${order.title}`] : []),
        ...(adId ? [`معرّف الطلب: ${adId}`] : []),
        "اقرأ التفاصيل عبر موصل سبق: sabq_call GET /api/sabq-ads/accounting/orders/:id",
        JSON.stringify(payload),
      ];
      out.email = await emailWithTimeout({ to: s.botEmail, subject: `محاسب سبق: ${ACCOUNTING_EVENT_LABELS[event]}${order?.orderNumber ? ` ${order.orderNumber}` : ""}`, lines });
    }
    const url = s.webhookUrl ? allowedWebhookUrl(s.webhookUrl) : null;
    if (url) {
      try {
        out.webhook = await postSigned(url, JSON.stringify(payload), s.webhookKey, event);
        await recordWebhook(event, out.webhook, out.webhook >= 200 && out.webhook < 300);
      } catch {
        await recordWebhook(event, null, false);
      }
    }
    if (adId && (event === "order.created" || event === "payment.confirmed")) {
      const tx = await latestDeposit(adId);
      if (tx) {
        await db
          .update(advertiserTransactions)
          .set({ metadata: sql`COALESCE(${advertiserTransactions.metadata}, '{}'::jsonb) || ${JSON.stringify({ accountingNotifiedAt: new Date().toISOString() })}::jsonb` })
          .where(eq(advertiserTransactions.id, tx.id));
      }
    }
  } catch (err) {
    console.error("[sabq-ads] accounting notify failed", (err as Error).message);
  }
  return out;
}

/**
 * تنبيه البوت من نظام آخر (متجر الناشرين): بريده + الويب هوك نفسه الموقّع.
 * الحمولة بلا بيانات شخصية؛ البوت يقرأ التفاصيل عبر الموصل. أفضل جهد.
 */
export async function notifyAccountantBot(o: {
  event: string;
  subject: string;
  lines: string[];
  payload: Record<string, unknown>;
}): Promise<{ email: boolean; webhook: number | null; enabled: boolean }> {
  const out = { email: false, webhook: null as number | null, enabled: false };
  try {
    const s = await getAccountingSettings();
    if (!s.enabled) return out;
    out.enabled = true;
    const body = JSON.stringify({ event: o.event, occurredAt: new Date().toISOString(), source: "sabq.org", ...o.payload });
    if (s.emailAlerts && s.botEmail) {
      out.email = await emailWithTimeout({ to: s.botEmail, subject: o.subject, lines: [...o.lines, body], footer: "محاسب سبق" });
    }
    const url = s.webhookUrl ? allowedWebhookUrl(s.webhookUrl) : null;
    if (url) {
      try {
        out.webhook = await postSigned(url, body, s.webhookKey, o.event);
        await recordWebhook(o.event, out.webhook, out.webhook >= 200 && out.webhook < 300);
      } catch {
        await recordWebhook(o.event, null, false);
      }
    }
  } catch (err) {
    console.error("[accounting] bot alert failed", (err as Error).message);
  }
  return out;
}

// ─── للفريق ───

export interface PaidAwaitingInvoice {
  adId: string;
  orderNumber: string;
  title: string;
  advertiserName: string;
  advertiserCompany: string | null;
  totalHalalas: number;
  paidAt: string | null;
  state: AccountingOrderState;
}

function stateOf(adId: string, docs: DocRow[], tx: TxRow | undefined): AccountingOrderState {
  const q = latestOf(docs, adId, "quote");
  const i = latestOf(docs, adId, "invoice");
  return {
    adId,
    quote: q ? docView(q) : null,
    invoice: i ? docView(i) : null,
    notifiedAt: ((tx?.metadata ?? {}) as { accountingNotifiedAt?: string }).accountingNotifiedAt ?? null,
  };
}

/** لوحة المحاسبة: حالة طلبات «بانتظار السداد»، والمدفوعة التي تنتظر فاتورة أو إرسالها. */
export async function accountingBoard(awaitingAdIds: string[]) {
  const s = await getAccountingSettings();
  const bots = s.botUserId ? await listRegisteredBots().catch(() => []) : [];
  const botName = bots.find((b) => b.userId === s.botUserId)?.name ?? null;
  const paidRows = await db
    .select({ ad: nativeAds, tx: advertiserTransactions })
    .from(nativeAds)
    .innerJoin(advertiserTransactions, and(eq(advertiserTransactions.adId, nativeAds.id), eq(advertiserTransactions.type, "deposit"), eq(advertiserTransactions.status, "completed")))
    .where(and(eq(nativeAds.isSelfServe, true), ne(nativeAds.status, "cancelled"), sql`${advertiserTransactions.createdAt} > now() - interval '60 days'`))
    .orderBy(desc(advertiserTransactions.createdAt))
    .limit(200);
  const ids = Array.from(new Set([...awaitingAdIds, ...paidRows.map((r) => r.ad.id)]));
  const docs = await docsFor(ids);
  const txs = ids.length
    ? await db
        .select()
        .from(advertiserTransactions)
        .where(and(inArray(advertiserTransactions.adId, ids), eq(advertiserTransactions.type, "deposit")))
        .orderBy(desc(advertiserTransactions.createdAt))
    : [];
  const txOf = (adId: string) => txs.find((t) => t.adId === adId);
  const states: Record<string, AccountingOrderState> = {};
  for (const id of awaitingAdIds) states[id] = stateOf(id, docs, txOf(id));
  const seen = new Set<string>();
  const paid: PaidAwaitingInvoice[] = [];
  for (const r of paidRows) {
    if (seen.has(r.ad.id)) continue;
    seen.add(r.ad.id);
    const st = stateOf(r.ad.id, docs, r.tx);
    // يظهر حتى يُرسل للمعلن: لا فاتورة بعد (والمحاسبة مفعلة)، أو فاتورة جاهزة لم تُرسل.
    if (st.invoice?.status === "sent") continue;
    if (!st.invoice && !s.enabled) continue;
    paid.push({
      adId: r.ad.id,
      orderNumber: receiptNumber(r.tx.id, r.tx.createdAt),
      title: r.ad.title,
      advertiserName: r.ad.advertiserName,
      advertiserCompany: r.ad.advertiserCompany,
      totalHalalas: r.tx.amountHalalas,
      paidAt: iso((r.tx.metadata as { confirmedAt?: string } | null)?.confirmedAt ?? r.tx.createdAt),
      state: st,
    });
  }
  return { enabled: s.enabled, botName, autoSendQuote: s.autoSendQuote, autoSendInvoice: s.autoSendInvoice, states, paid };
}

export async function docFileUrlForStaff(docId: string): Promise<string | null> {
  const [doc] = await db.select({ key: sabqAdAccountingDocs.storageKey }).from(sabqAdAccountingDocs).where(eq(sabqAdAccountingDocs.id, docId)).limit(1);
  return doc ? new ObjectStorageService().getPrivateFileDownloadURL(doc.key, 300) : null;
}

/** آخر ما فعله البوت عبر الموصل في عمليات المحاسبة. */
export async function accountantActivity(): Promise<Array<{ at: string; op: string | null; outcome: string; status: number | null }>> {
  const s = await getAccountingSettings();
  if (!s.botUserId) return [];
  const rows = await db
    .select({ at: botEditorOperations.createdAt, outcome: botEditorOperations.outcome, metadata: botEditorOperations.metadata })
    .from(botEditorOperations)
    .where(and(eq(botEditorOperations.actorId, s.botUserId), sql`${botEditorOperations.metadata} ->> 'op' like '%/api/sabq-ads/accounting/%'`))
    .orderBy(desc(botEditorOperations.createdAt))
    .limit(15);
  return rows.map((r) => ({
    at: iso(r.at)!,
    op: typeof r.metadata?.op === "string" ? r.metadata.op : null,
    outcome: r.outcome,
    status: typeof r.metadata?.status === "number" ? r.metadata.status : null,
  }));
}

export async function accountingCandidates() {
  return listRegisteredBots();
}

// ─── للمعلن ───

export interface AdvertiserDocView {
  id: string;
  kind: AccountingDocKind;
  number: string;
  totalHalalas: number;
  adTitle: string;
  sentAt: string | null;
  paid: boolean;
}

export async function advertiserDocs(advertiserId: string): Promise<AdvertiserDocView[]> {
  const rows = await db
    .select({ doc: sabqAdAccountingDocs, title: nativeAds.title, txStatus: advertiserTransactions.status })
    .from(sabqAdAccountingDocs)
    .innerJoin(nativeAds, eq(nativeAds.id, sabqAdAccountingDocs.adId))
    .leftJoin(advertiserTransactions, eq(advertiserTransactions.id, sabqAdAccountingDocs.transactionId))
    .where(and(eq(nativeAds.advertiserId, advertiserId), eq(sabqAdAccountingDocs.status, "sent")))
    .orderBy(desc(sabqAdAccountingDocs.sentAt))
    .limit(100);
  return rows.map((r) => ({
    id: r.doc.id,
    kind: r.doc.kind as AccountingDocKind,
    number: r.doc.docNumber,
    totalHalalas: r.doc.totalHalalas,
    adTitle: r.title,
    sentAt: iso(r.doc.sentAt),
    paid: r.txStatus === "completed",
  }));
}

/** رابط ملف مستند أُرسل للمعلن: بجلسته، أو برمز طلبه السري (رابط البريد). */
export async function sentDocFileUrl(docId: string, owner: { advertiserId?: string; reportToken?: string }): Promise<string | null> {
  const [row] = await db
    .select({ key: sabqAdAccountingDocs.storageKey, advertiserId: nativeAds.advertiserId, token: nativeAds.reportToken })
    .from(sabqAdAccountingDocs)
    .innerJoin(nativeAds, eq(nativeAds.id, sabqAdAccountingDocs.adId))
    .where(and(eq(sabqAdAccountingDocs.id, docId), eq(sabqAdAccountingDocs.status, "sent")))
    .limit(1);
  if (!row) return null;
  const ok = (owner.advertiserId && row.advertiserId === owner.advertiserId) || (owner.reportToken && row.token === owner.reportToken);
  if (!ok) return null;
  return new ObjectStorageService().getPrivateFileDownloadURL(row.key, 300);
}
