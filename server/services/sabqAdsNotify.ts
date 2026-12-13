/**
 * «إعلانات سبق»: تنبيهات «لافت» — طلب معلن جديد، دفعة مكتملة، قرار القبول/الرفض، وتقرير الأحد.
 * كل التنبيهات «أفضل جهد»: لا تُفشل الطلب الأصلي أبدًا.
 */
import { storage } from "../storage";
import { sendEmailNotification } from "./email";
import { STAFF_ADMIN_ALERT_PERMISSION, listStaffPermissionRecipientUserIds, sendStaffAdminPush } from "./staffAppPushService";
import { SABQ_ADS_BOT, SABQ_AD_PLACEMENT_LABELS, fmtNum, normalizePlacement } from "@shared/sabqAds";

const SITE = "https://sabq.org";

export function reportUrl(token: string): string {
  return `${SITE}/ads-report/${encodeURIComponent(token)}`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

async function notifyStaff(input: { type: string; title: string; body: string; adId: string; collapse: string }) {
  try {
    const ids = await listStaffPermissionRecipientUserIds(STAFF_ADMIN_ALERT_PERMISSION);
    await Promise.all(
      ids.map((userId) =>
        storage
          .createNotification({
            userId,
            type: input.type,
            title: input.title,
            body: input.body,
            deeplink: "/dashboard/ads?tab=requests",
            metadata: { adId: input.adId, bot: SABQ_ADS_BOT.name },
          })
          .catch((err) => console.error("[sabq-ads] inbox notify failed", err)),
      ),
    );
  } catch (err) {
    console.error("[sabq-ads] staff recipients failed", err);
  }
  await sendStaffAdminPush("adminAlerts", {
    title: input.title,
    body: input.body,
    type: "admin_alert",
    deeplink: "sabqdesk://alerts",
    collapseId: input.collapse,
    interruptionLevel: "active",
  }).catch((err) => console.error("[sabq-ads] desk push failed", err));
}

export function notifyNewAdvertiserRequest(ad: { id: string; title: string; advertiserName: string }): void {
  void notifyStaff({
    type: "sabq_ads_request",
    title: `${SABQ_ADS_BOT.name}: طلب إعلان جديد`,
    body: `${ad.advertiserName} — «${ad.title.slice(0, 80)}» ينتظر قرارك`,
    adId: ad.id,
    collapse: `sabq-ads-req-${ad.id}`,
  });
}

export function notifyAdvertiserPaid(ad: { id: string; title: string; advertiserName: string }, amountSar: number): void {
  void notifyStaff({
    type: "sabq_ads_paid",
    title: `${SABQ_ADS_BOT.name}: دفع المعلن`,
    body: `${ad.advertiserName} دفع ${fmtNum(amountSar)} ريال لإعلان «${ad.title.slice(0, 60)}»`,
    adId: ad.id,
    collapse: `sabq-ads-paid-${ad.id}`,
  });
}

/** رفض طلب مدفوع: المبلغ يُعاد يدويًا من لوحة Tap، فننبه الإدارة بالمبلغ. */
export function notifyRefundNeeded(ad: { id: string; title: string; advertiserName: string }, amountSar: number): void {
  void notifyStaff({
    type: "sabq_ads_refund",
    title: `${SABQ_ADS_BOT.name}: أعد المبلغ للمعلن`,
    body: `رُفض إعلان «${ad.title.slice(0, 60)}» من ${ad.advertiserName} بعد الدفع. أعد ${fmtNum(amountSar)} ريال من لوحة Tap.`,
    adId: ad.id,
    collapse: `sabq-ads-refund-${ad.id}`,
  });
}

/** رسالة المعلن بعد الدفع من «أعلن معنا»: استلمنا، ورابط التقرير. */
export async function emailAdvertiserOrderPaid(
  ad: { title: string; advertiserName: string; advertiserEmail: string | null; reportToken: string | null; status: string },
  amountSar: number,
): Promise<void> {
  if (!ad.advertiserEmail) return;
  const reviewing = ad.status === "pending_approval";
  const lines = [
    `مرحبًا ${ad.advertiserName}،`,
    `استلمنا دفعتك (${fmtNum(amountSar)} ريال شامل الضريبة) لإعلان «${ad.title}».`,
    reviewing
      ? `يراجعه فريق سبق الآن، وعادة في اليوم نفسه. إن لم نعتمده نعيد المبلغ كاملًا.`
      : `أضفنا ظهور الباقة إلى إعلانك.`,
    ad.reportToken ? `رابط تقرير إعلانك (احتفظ به): ${reportUrl(ad.reportToken)}` : "",
  ].filter(Boolean);
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.8;color:#1B2B3A">${lines
    .map((l) => `<p>${escapeHtml(l)}</p>`)
    .join("")}<p style="color:#6B7A89;font-size:13px">إعلانات سبق</p></div>`;
  await sendEmailNotification({ to: ad.advertiserEmail, subject: `استلمنا طلب إعلانك «${ad.title}»`, text: lines.join("\n\n"), html }).catch((err) =>
    console.error("[sabq-ads] paid email failed", err),
  );
}

export async function emailAdvertiserDecision(ad: {
  title: string;
  advertiserName: string;
  advertiserEmail: string | null;
  status: string;
  rejectionReason: string | null;
  reportToken: string | null;
}, opts: { refundSar?: number } = {}): Promise<void> {
  if (!ad.advertiserEmail) return;
  const approved = ad.status === "active";
  const subject = approved ? `إعلانك «${ad.title}» يعمل الآن على سبق` : `إعلانك «${ad.title}» يحتاج تعديلًا`;
  const lines = approved
    ? [
        `مرحبًا ${ad.advertiserName}،`,
        `اعتمدنا إعلانك وبدأ ظهوره على سبق.`,
        ad.reportToken ? `تابع أرقامه في أي وقت من هذا الرابط: ${reportUrl(ad.reportToken)}` : "",
        `يصلك ملخص أسبوعي كل أحد.`,
      ]
    : opts.refundSar
      ? [
          `مرحبًا ${ad.advertiserName}،`,
          `لم نعتمد الإعلان. السبب: ${ad.rejectionReason || "—"}`,
          `سنعيد لك المبلغ كاملًا (${fmtNum(opts.refundSar)} ريال) إلى وسيلة الدفع نفسها خلال أيام.`,
          `يسعدنا استقبال إعلان معدّل من صفحة: ${SITE}/advertise`,
        ]
      : [`مرحبًا ${ad.advertiserName}،`, `لم نعتمد الإعلان بعد. السبب: ${ad.rejectionReason || "—"}`, `عدّل الإعلان وأرسله مرة أخرى، ونراجعه في اليوم نفسه.`];
  const text = lines.filter(Boolean).join("\n\n");
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.8;color:#1B2B3A">${lines
    .filter(Boolean)
    .map((l) => `<p>${escapeHtml(l)}</p>`)
    .join("")}<p style="color:#6B7A89;font-size:13px">إعلانات سبق</p></div>`;
  await sendEmailNotification({ to: ad.advertiserEmail, subject, text, html }).catch((err) =>
    console.error("[sabq-ads] decision email failed", err),
  );
}

export async function emailWeeklyReport(ad: {
  title: string;
  advertiserName: string;
  advertiserEmail: string | null;
  reportToken: string | null;
  viewableImpressions: number;
  clicks: number;
  goalImpressions: number | null;
  placement: string;
}): Promise<boolean> {
  if (!ad.advertiserEmail || !ad.reportToken) return false;
  const lines = [
    `مرحبًا ${ad.advertiserName}،`,
    `ملخص إعلانك «${ad.title}» (${SABQ_AD_PLACEMENT_LABELS[normalizePlacement(ad.placement)]}) حتى اليوم:`,
    `ظهر فعليًا: ${fmtNum(ad.viewableImpressions)}${ad.goalImpressions ? ` من ${fmtNum(ad.goalImpressions)}` : ""}`,
    `نقرات: ${fmtNum(ad.clicks)}`,
    `التقرير الكامل: ${reportUrl(ad.reportToken)}`,
  ];
  const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.8;color:#1B2B3A">${lines
    .map((l) => `<p>${escapeHtml(l)}</p>`)
    .join("")}<p style="color:#6B7A89;font-size:13px">إعلانات سبق — يصلك هذا الملخص كل أحد</p></div>`;
  const r = await sendEmailNotification({ to: ad.advertiserEmail, subject: `ملخص أسبوعي: «${ad.title}» على سبق`, text: lines.join("\n\n"), html });
  return r.success;
}
