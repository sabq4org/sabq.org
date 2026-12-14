// منطق نقي لسجل إشعارات الوكالات (2026-12-14): أنواع الإشعار، وحالات البريد،
// وقراءة Webhook ‏MailerSend، و«التالي المتوقع» لكل وكالة. بلا قاعدة بيانات.

export const PUBLISHER_NOTIFICATION_KINDS = [
  "renewal_due",
  "credits_low",
  "credits_exhausted",
  "no_active_package",
  "window_ending",
  "window_closed",
  "monthly_report",
  "renewal_offer",
  "package_activated",
] as const;
export type PublisherNotificationKind = (typeof PUBLISHER_NOTIFICATION_KINDS)[number];

/** تجميع الأنواع كما في قائمة «النوع» في الصفحة. */
export const PUBLISHER_NOTIFICATION_GROUPS = {
  renewal: { label: "قرب انتهاء الباقة", kinds: ["renewal_due"] },
  window: { label: "نافذة النشر", kinds: ["window_ending", "window_closed"] },
  credits: { label: "الرصيد والباقة", kinds: ["credits_low", "credits_exhausted", "no_active_package"] },
  report: { label: "التقرير الشهري", kinds: ["monthly_report"] },
  renewal_flow: { label: "التجديد والتفعيل", kinds: ["renewal_offer", "package_activated"] },
} as const satisfies Record<string, { label: string; kinds: readonly PublisherNotificationKind[] }>;
export type PublisherNotificationGroup = keyof typeof PUBLISHER_NOTIFICATION_GROUPS;

export const PUBLISHER_NOTIFICATION_KIND_LABELS: Record<PublisherNotificationKind, string> = {
  renewal_due: "قرب انتهاء الباقة",
  credits_low: "الرصيد",
  credits_exhausted: "الرصيد",
  no_active_package: "الباقة",
  window_ending: "نافذة النشر",
  window_closed: "نافذة النشر",
  monthly_report: "التقرير الشهري",
  renewal_offer: "التجديد",
  package_activated: "التجديد",
};

export function isPublisherNotificationKind(value: unknown): value is PublisherNotificationKind {
  return typeof value === "string" && (PUBLISHER_NOTIFICATION_KINDS as readonly string[]).includes(value);
}

export function isPublisherNotificationGroup(value: unknown): value is PublisherNotificationGroup {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PUBLISHER_NOTIFICATION_GROUPS, value);
}

/** نوع الإشعار من مفتاح منع التكرار (`credits_low:<id>`، `renewal_due:<id>:30` …). */
export function kindFromAlertKey(alertKey: string | null | undefined): PublisherNotificationKind | null {
  if (!alertKey) return null;
  const prefix = alertKey.split(":")[0];
  return isPublisherNotificationKind(prefix) ? prefix : null;
}

// ─── حالة البريد ───────────────────────────────────────────────────────────

export const EMAIL_STATUSES = [
  "not_applicable",
  "no_email",
  "suppressed",
  "failed",
  "accepted",
  "delivered",
  "soft_bounced",
  "bounced",
  "spam_complaint",
] as const;
export type PublisherEmailStatus = (typeof EMAIL_STATUSES)[number];

export type StatusTone = "ok" | "info" | "bad" | "warn" | "mute";

export const EMAIL_STATUS_META: Record<PublisherEmailStatus, { label: string; tone: StatusTone }> = {
  delivered: { label: "وصل", tone: "ok" },
  accepted: { label: "أُرسل للمزوّد", tone: "info" },
  soft_bounced: { label: "ارتداد مؤقت", tone: "warn" },
  bounced: { label: "فشل: ارتداد دائم", tone: "bad" },
  spam_complaint: { label: "وصل وبُلّغ كمزعج", tone: "bad" },
  failed: { label: "فشل الإرسال", tone: "bad" },
  suppressed: { label: "محجوب بعد ارتداد سابق", tone: "bad" },
  no_email: { label: "لم يُرسل", tone: "warn" },
  not_applicable: { label: "بلا بريد", tone: "mute" },
};

/** مرشحات الحالة أعلى السجل → حالات البريد التي تشملها. */
export const EMAIL_STATUS_FILTERS = {
  delivered: ["delivered"],
  accepted: ["accepted"],
  failed: ["failed", "bounced", "soft_bounced", "suppressed", "spam_complaint"],
  not_sent: ["no_email"],
} as const satisfies Record<string, readonly PublisherEmailStatus[]>;
export type EmailStatusFilter = keyof typeof EMAIL_STATUS_FILTERS;

export function isEmailStatusFilter(value: unknown): value is EmailStatusFilter {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(EMAIL_STATUS_FILTERS, value);
}

/** حدث Webhook ‏MailerSend → حالة البريد في السجل، أو null لحدث لا يغيّرها (sent/opened/clicked…). */
export function emailStatusFromWebhookEvent(eventType: string): PublisherEmailStatus | null {
  switch (eventType) {
    case "activity.delivered":
      return "delivered";
    case "activity.soft_bounced":
      return "soft_bounced";
    case "activity.hard_bounced":
      return "bounced";
    case "activity.spam_complaint":
      return "spam_complaint";
    default:
      return null;
  }
}

/**
 * هل يُستبدل الوضع الحالي بالحدث الجديد؟ الأحداث قد تصل بغير ترتيبها: لا يرجع
 * «وصل» إلى «ارتداد مؤقت»، ولا يمحو «وصل» ارتدادًا دائمًا أو شكوى.
 */
export function shouldApplyWebhookStatus(current: string, next: PublisherEmailStatus): boolean {
  if (current === next) return false;
  if (current === "bounced" || current === "spam_complaint") return false;
  if (current === "delivered") return next === "spam_complaint";
  return current === "accepted" || current === "soft_bounced";
}

/** معرف الرسالة في حدث MailerSend: data.email.message.id (ويطابق ترويسة X-Message-Id عند الإرسال). */
export function mailerSendMessageIdFromWebhook(body: unknown): string | null {
  const b = (body ?? {}) as any;
  const d = b.data ?? {};
  const candidates = [d?.email?.message?.id, d?.message?.id, d?.message_id, b?.message_id];
  for (const c of candidates) if (typeof c === "string" && c.trim()) return c.trim();
  return null;
}

// ─── الجرس ─────────────────────────────────────────────────────────────────

export function bellStatus(total: number, read: number): { label: string; tone: StatusTone } {
  if (total <= 0) return { label: "لا أعضاء", tone: "warn" };
  if (read <= 0) return { label: "لم يُقرأ", tone: "info" };
  return { label: `قرأه ${read} من ${total}`, tone: "ok" };
}

// ─── التالي المتوقع ────────────────────────────────────────────────────────

const DAY = 86_400_000;

export type ExpectedState = "will_send" | "paused" | "sent" | "missed" | "missed_paused" | "skipped_renewal" | "no_email";

export const EXPECTED_STATE_META: Record<ExpectedState, { label: string; tone: StatusTone }> = {
  will_send: { label: "سيُرسل", tone: "ok" },
  paused: { label: "موقوف", tone: "warn" },
  sent: { label: "أُرسل", tone: "ok" },
  missed: { label: "لم يُرسل", tone: "warn" },
  missed_paused: { label: "لم يُرسل: موقوف", tone: "warn" },
  skipped_renewal: { label: "لا حاجة: طلب تجديد أو باقة لاحقة", tone: "mute" },
  no_email: { label: "جرس فقط: لا بريد", tone: "warn" },
};

export type ExpectedItem = {
  key: string;
  title: string;
  /** ISO */
  date: string;
  state: ExpectedState;
};

export type ExpectedInput = {
  now: Date;
  remindersEnabled: boolean;
  hasEmail: boolean;
  /** الباقة الحالية (بدأت ولم تنتهِ) */
  current: { id: string; isUnlimited: boolean; startDate: Date; expiryDate: Date | null } | null;
  /** طلب تجديد حي أو باقة لاحقة مفعلة: يوقف التذكير في الخادم */
  renewalHandled: boolean;
  /** مفاتيح renewal_due التي سُجل إرسالها */
  sentAlertKeys: ReadonlySet<string>;
};

export function renewalMilestoneDays(isUnlimited: boolean): number[] {
  return isUnlimited ? [90, 30, 7] : [30, 7];
}

/**
 * موعد التقرير الشهري القادم: أول الشهر 08:00 بتوقيت الرياض (05:00 UTC)،
 * موعد هذا الشهر إن لم يمضِ بعد، وإلا الشهر التالي (كجدولة 0 8 1 * *).
 */
export function nextMonthlyReportAt(now: Date): Date {
  const riyadh = new Date(now.getTime() + 3 * 3_600_000);
  const thisMonth = new Date(Date.UTC(riyadh.getUTCFullYear(), riyadh.getUTCMonth(), 1, 5, 0, 0));
  if (thisMonth.getTime() > now.getTime()) return thisMonth;
  return new Date(Date.UTC(riyadh.getUTCFullYear(), riyadh.getUTCMonth() + 1, 1, 5, 0, 0));
}

/**
 * مواعيد تذكير التجديد للباقة الحالية (ما مضى منها وما سيأتي) والتقرير الشهري.
 * يطابق شرط الخادم: التذكير يُفحص يوميًا 09:00 ويُرسل عند دخول الباقة كل موعد.
 */
export function expectedPublisherNotifications(input: ExpectedInput): ExpectedItem[] {
  const out: ExpectedItem[] = [];
  const { current, now } = input;
  if (current?.expiryDate) {
    for (const days of renewalMilestoneDays(current.isUnlimited)) {
      const due = new Date(current.expiryDate.getTime() - days * DAY);
      if (due.getTime() < current.startDate.getTime()) continue;
      const key = `renewal_due:${current.id}:${days}`;
      let state: ExpectedState;
      if (input.sentAlertKeys.has(key)) state = "sent";
      else if (due.getTime() <= now.getTime())
        state = input.renewalHandled ? "skipped_renewal" : input.remindersEnabled ? "missed" : "missed_paused";
      else if (input.renewalHandled) state = "skipped_renewal";
      else if (!input.remindersEnabled) state = "paused";
      else state = input.hasEmail ? "will_send" : "no_email";
      out.push({ key, title: `تذكير ${days === 7 ? "7 أيام" : `${days} يومًا`} قبل الانتهاء`, date: due.toISOString(), state });
    }
  }
  out.push({
    key: "monthly_report",
    title: "التقرير الشهري",
    date: nextMonthlyReportAt(now).toISOString(),
    state: input.hasEmail ? "will_send" : "no_email",
  });
  return out;
}

/** عدد تذكيرات التجديد المستحقة خلال الأيام القادمة (للبطاقة العلوية). */
export function countDueWithin(items: ExpectedItem[], now: Date, days: number): number {
  const until = now.getTime() + days * DAY;
  return items.filter((i) => {
    if (!i.key.startsWith("renewal_due:")) return false;
    const t = new Date(i.date).getTime();
    return t > now.getTime() && t <= until && i.state !== "skipped_renewal";
  }).length;
}
