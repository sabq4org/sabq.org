// أدوات مشتركة لصفحتي «سجل الإشعارات» و«ملف إشعارات الوكالة» (2026-12-14).
// الألوان من النموذج المعتمد: فاتح، أزرق سبق، أرقام لاتينية، توقيت الرياض.

import type { ReactNode } from "react";
import {
  EMAIL_STATUS_META,
  PUBLISHER_NOTIFICATION_KIND_LABELS,
  isPublisherNotificationKind,
  type ExpectedItem,
  type PublisherEmailStatus,
  type StatusTone,
} from "@shared/publisherNotificationLog";

export type LogEntry = {
  id: string;
  publisherId: string;
  agencyName: string;
  kind: string | null;
  title: string;
  body: string;
  emailSubject: string | null;
  emailStatus: PublisherEmailStatus | "legacy";
  emailProvider: string | null;
  emailError: string | null;
  emailStatusAt: string | null;
  bellTotal: number;
  bellRead: number;
  createdAt: string;
  legacy: boolean;
};

export type LogPage = { logReady: boolean; logStartedAt: string | null; entries: LogEntry[]; total: number };

export type AlertsRunSummary = {
  at: string;
  publishersChecked: number;
  alertsSent: number;
  emailFailures: number;
  renewalRemindersEnabled: boolean;
};

export type AffectedAgency = {
  publisherId: string;
  agencyName: string;
  title: string;
  date: string;
  state: ExpectedItem["state"];
};

export type NotificationOverview = {
  logReady: boolean;
  lastRun: AlertsRunSummary | null;
  renewalRemindersEnabled: boolean;
  dueWithin7: number;
  affected: AffectedAgency[];
  last30: { total: number; agencies: number; delivered: number; accepted: number; failed: number; notSent: number };
};

export type PublisherNotificationFile = {
  publisher: {
    id: string;
    agencyName: string;
    hasEmail: boolean;
    membersCount: number;
    isActive: boolean;
    package: { name: string; isUnlimited: boolean; expiryDate: string | null } | null;
  };
  renewalRemindersEnabled: boolean;
  expected: ExpectedItem[];
  log: LogPage;
};

// ─── الألوان ───────────────────────────────────────────────────────────────

export const TONE_CLASS: Record<StatusTone, string> = {
  ok: "text-[#13734E] bg-[#E8F6EF]",
  info: "text-[#0B6FA8] bg-[#E6F4FD]",
  bad: "text-[#BF3038] bg-[#FDECEC]",
  warn: "text-[#946000] bg-[#FFF6E5]",
  mute: "text-[#55667A] bg-[#F1F4F8]",
};

export const TONE_DOT: Record<StatusTone, string> = {
  ok: "bg-[#1E9BE6]",
  info: "bg-[#1E9BE6]",
  bad: "bg-[#BF3038]",
  warn: "bg-[#E0A100]",
  mute: "bg-[#B5C0CC]",
};

export function StatusChip({ tone, children, testId }: { tone: StatusTone; children: ReactNode; testId?: string }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-semibold ${TONE_CLASS[tone]}`}
      data-testid={testId}
    >
      {children}
    </span>
  );
}

export function KindChip({ kind }: { kind: string | null }) {
  return (
    <span className="inline-block whitespace-nowrap rounded-full bg-[#E6F4FD] px-2.5 py-0.5 text-xs font-semibold text-[#0B6FA8]">
      {kindLabel(kind)}
    </span>
  );
}

/** أرقام وتواريخ لاتينية داخل نص عربي */
export function Num({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <span dir="ltr" className={`[unicode-bidi:isolate] tabular-nums ${className}`}>
      {children}
    </span>
  );
}

// ─── النصوص ────────────────────────────────────────────────────────────────

export function kindLabel(kind: string | null): string {
  return kind && isPublisherNotificationKind(kind) ? PUBLISHER_NOTIFICATION_KIND_LABELS[kind] : "إشعار";
}

const RIYADH = "Asia/Riyadh";
const dateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: RIYADH, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: RIYADH, hour: "2-digit", minute: "2-digit", hour12: false });
const secFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: RIYADH,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

export const riyadhDate = (iso: string | Date) => dateFmt.format(new Date(iso));
export const riyadhTime = (iso: string | Date) => timeFmt.format(new Date(iso));
export const riyadhSeconds = (iso: string | Date) => secFmt.format(new Date(iso));

/** «اليوم» / «أمس» / التاريخ، بتوقيت الرياض */
export function riyadhDayLabel(iso: string, now = new Date()): string {
  const d = riyadhDate(iso);
  if (d === riyadhDate(now)) return "اليوم";
  if (d === riyadhDate(new Date(now.getTime() - 86_400_000))) return "أمس";
  return d;
}

export function membersLabel(n: number): string {
  if (n <= 0) return "لا أعضاء";
  if (n === 1) return "عضو واحد";
  if (n === 2) return "عضوان";
  if (n <= 10) return `${n} أعضاء`;
  return `${n} عضوًا`;
}

export function emailChip(entry: Pick<LogEntry, "emailStatus">): { label: string; tone: StatusTone } {
  if (entry.emailStatus === "legacy") return { label: "قبل السجل", tone: "mute" };
  return EMAIL_STATUS_META[entry.emailStatus] ?? { label: entry.emailStatus, tone: "mute" };
}

export function emailNote(entry: LogEntry): string {
  switch (entry.emailStatus) {
    case "legacy":
      return "حالة البريد غير معروفة";
    case "delivered":
      return entry.emailStatusAt ? `سُلّم ${riyadhSeconds(entry.emailStatusAt)}` : "أكّد المزوّد التسليم";
    case "accepted":
      return "لم يصل تأكيد التسليم";
    case "no_email":
      return "لا بريد مسجّل للوكالة";
    case "bounced":
      return "العنوان لا يستقبل";
    case "soft_bounced":
      return "صندوق ممتلئ أو رفض مؤقت";
    case "spam_complaint":
      return "بلّغ المستلم أنه مزعج";
    case "suppressed":
      return "العنوان محجوب بعد ارتداد سابق";
    case "failed":
      return "رفضه المزوّد أو تعذّر الاتصال به";
    case "not_applicable":
      return "إشعار داخل البوابة فقط";
    default:
      return "";
  }
}

const PROVIDER_LABEL: Record<string, string> = { mailersend: "MailerSend", sendgrid: "SendGrid" };

/** سطر البريد المفصل في ملف الوكالة */
export function emailDetail(entry: LogEntry): string {
  if (entry.emailStatus === "accepted" || entry.emailStatus === "delivered" || entry.emailStatus === "soft_bounced" || entry.emailStatus === "bounced" || entry.emailStatus === "spam_complaint") {
    const provider = entry.emailProvider ? PROVIDER_LABEL[entry.emailProvider] ?? entry.emailProvider : "المزوّد";
    const accepted = `قَبِله ${provider} ${riyadhSeconds(entry.createdAt)}`;
    if (entry.emailStatus === "accepted") return `${accepted} · لم يصل تأكيد التسليم بعد`;
    if (entry.emailStatus === "delivered" && entry.emailStatusAt) return `${accepted} · أكّد التسليم ${riyadhSeconds(entry.emailStatusAt)}`;
    return `${accepted} · ${emailNote(entry)}`;
  }
  if (entry.emailStatus === "failed" && entry.emailError) return `${emailNote(entry)}: ${entry.emailError}`;
  return emailNote(entry);
}

export function bellChipShort(entry: Pick<LogEntry, "bellTotal" | "bellRead">): { label: string; tone: StatusTone } {
  if (entry.bellTotal <= 0) return { label: "لا أعضاء", tone: "warn" };
  return entry.bellRead > 0 ? { label: "قُرئ", tone: "ok" } : { label: "لم يُقرأ", tone: "info" };
}

export function bellNote(entry: Pick<LogEntry, "bellTotal" | "bellRead">): string {
  if (entry.bellTotal <= 0) return "لم يُسجَّل في الجرس";
  const base = membersLabel(entry.bellTotal);
  return entry.bellRead > 0 && entry.bellTotal > 1 ? `${base} · قرأه ${entry.bellRead}` : base;
}

export function bellDetail(entry: Pick<LogEntry, "bellTotal" | "bellRead">): string {
  if (entry.bellTotal <= 0) return "لا أعضاء في البوابة وقت الإرسال";
  const unread = entry.bellTotal - entry.bellRead;
  if (unread <= 0) return "قرأه كل الأعضاء";
  return unread === 1 ? "عضو لم يقرأه" : `${membersLabel(unread)} لم يقرؤوه`;
}
