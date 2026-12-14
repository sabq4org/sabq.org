import { describe, expect, it, vi } from "vitest";
import {
  EMAIL_STATUS_FILTERS,
  bellStatus,
  countDueWithin,
  emailStatusFromWebhookEvent,
  expectedPublisherNotifications,
  kindFromAlertKey,
  mailerSendMessageIdFromWebhook,
  nextMonthlyReportAt,
  shouldApplyWebhookStatus,
} from "@shared/publisherNotificationLog";

vi.mock("../../server/db", () => ({ db: {} }));
vi.mock("../../server/services/emailSuppressionService", () => ({ isEmailSuppressed: async () => false }));

const DAY = 86_400_000;

describe("kindFromAlertKey", () => {
  it("maps every alert key the daily job writes", () => {
    expect(kindFromAlertKey("renewal_due:c1:90")).toBe("renewal_due");
    expect(kindFromAlertKey("credits_low:c1")).toBe("credits_low");
    expect(kindFromAlertKey("credits_exhausted:c1")).toBe("credits_exhausted");
    expect(kindFromAlertKey("no_active_package:p1")).toBe("no_active_package");
    expect(kindFromAlertKey("window_ending:p1:2026-12-20")).toBe("window_ending");
    expect(kindFromAlertKey("window_closed:p1")).toBe("window_closed");
    expect(kindFromAlertKey("something_new:x")).toBeNull();
    expect(kindFromAlertKey(null)).toBeNull();
  });
});

describe("MailerSend webhook → email status", () => {
  it("reads delivery and bounce events, ignores opens/clicks", () => {
    expect(emailStatusFromWebhookEvent("activity.delivered")).toBe("delivered");
    expect(emailStatusFromWebhookEvent("activity.hard_bounced")).toBe("bounced");
    expect(emailStatusFromWebhookEvent("activity.soft_bounced")).toBe("soft_bounced");
    expect(emailStatusFromWebhookEvent("activity.spam_complaint")).toBe("spam_complaint");
    expect(emailStatusFromWebhookEvent("activity.opened")).toBeNull();
    expect(emailStatusFromWebhookEvent("activity.sent")).toBeNull();
  });

  it("never downgrades a final status when events arrive out of order", () => {
    expect(shouldApplyWebhookStatus("accepted", "delivered")).toBe(true);
    expect(shouldApplyWebhookStatus("soft_bounced", "delivered")).toBe(true);
    expect(shouldApplyWebhookStatus("delivered", "soft_bounced")).toBe(false);
    expect(shouldApplyWebhookStatus("bounced", "delivered")).toBe(false);
    expect(shouldApplyWebhookStatus("delivered", "spam_complaint")).toBe(true);
    expect(shouldApplyWebhookStatus("no_email", "delivered")).toBe(false);
    expect(shouldApplyWebhookStatus("delivered", "delivered")).toBe(false);
  });

  it("finds the message id in the activity payload", () => {
    expect(
      mailerSendMessageIdFromWebhook({ type: "activity.delivered", data: { email: { message: { id: " m-1 " } } } }),
    ).toBe("m-1");
    expect(mailerSendMessageIdFromWebhook({ data: { recipient: "x" } })).toBeNull();
    expect(mailerSendMessageIdFromWebhook(null)).toBeNull();
  });

  it("status filters cover every failure state", () => {
    expect([...EMAIL_STATUS_FILTERS.failed].sort()).toEqual(
      ["bounced", "failed", "soft_bounced", "spam_complaint", "suppressed"].sort(),
    );
    expect(EMAIL_STATUS_FILTERS.not_sent).toEqual(["no_email"]);
  });
});

describe("bellStatus", () => {
  it("labels read counts", () => {
    expect(bellStatus(0, 0).tone).toBe("warn");
    expect(bellStatus(3, 0)).toEqual({ label: "لم يُقرأ", tone: "info" });
    expect(bellStatus(3, 2)).toEqual({ label: "قرأه 2 من 3", tone: "ok" });
  });
});

describe("expectedPublisherNotifications", () => {
  const now = new Date("2026-12-14T07:00:00Z");
  const open = {
    id: "c1",
    isUnlimited: true,
    startDate: new Date("2026-01-01T00:00:00Z"),
    expiryDate: new Date("2027-03-12T00:00:00Z"),
  };
  const base = { now, hasEmail: true, renewalHandled: false, sentAlertKeys: new Set<string>() };

  it("open package: 90/30/7 milestones; a passed one while paused is missed_paused", () => {
    const items = expectedPublisherNotifications({ ...base, remindersEnabled: false, current: open });
    const renewal = items.filter((i) => i.key.startsWith("renewal_due:"));
    expect(renewal.map((i) => i.key)).toEqual(["renewal_due:c1:90", "renewal_due:c1:30", "renewal_due:c1:7"]);
    expect(renewal.map((i) => i.state)).toEqual(["missed_paused", "paused", "paused"]);
    expect(items.at(-1)?.key).toBe("monthly_report");
  });

  it("limited package: only 30/7; enabled reminders will send", () => {
    const items = expectedPublisherNotifications({
      ...base,
      remindersEnabled: true,
      current: { ...open, isUnlimited: false },
    });
    expect(items.filter((i) => i.key.startsWith("renewal_due:")).map((i) => i.state)).toEqual(["will_send", "will_send"]);
  });

  it("a sent key shows as sent; a live renewal skips reminders", () => {
    const sent = expectedPublisherNotifications({
      ...base,
      remindersEnabled: true,
      current: open,
      sentAlertKeys: new Set(["renewal_due:c1:90"]),
    });
    expect(sent[0].state).toBe("sent");
    const handled = expectedPublisherNotifications({ ...base, remindersEnabled: true, current: open, renewalHandled: true });
    expect(handled.filter((i) => i.key.startsWith("renewal_due:")).every((i) => i.state === "skipped_renewal")).toBe(true);
  });

  it("no agency email → reminders and report are bell only", () => {
    const items = expectedPublisherNotifications({ ...base, hasEmail: false, remindersEnabled: true, current: open });
    expect(items.at(-1)?.state).toBe("no_email");
    expect(items[1].state).toBe("no_email");
  });

  it("countDueWithin counts only upcoming renewal reminders", () => {
    const soon = { ...open, expiryDate: new Date(now.getTime() + 10 * DAY) };
    const items = expectedPublisherNotifications({ ...base, remindersEnabled: false, current: soon });
    expect(countDueWithin(items, now, 7)).toBe(1); // the 7-day reminder in 3 days
  });

  it("next monthly report is the 1st at 08:00 Riyadh", () => {
    expect(nextMonthlyReportAt(now).toISOString()).toBe("2027-01-01T05:00:00.000Z");
    // 1 يناير 01:00 الرياض: تقرير اليوم 08:00 لم يُرسل بعد
    expect(nextMonthlyReportAt(new Date("2026-12-31T22:00:00Z")).toISOString()).toBe("2027-01-01T05:00:00.000Z");
    // بعد إرساله: الشهر التالي
    expect(nextMonthlyReportAt(new Date("2027-01-01T05:00:00Z")).toISOString()).toBe("2027-02-01T05:00:00.000Z");
  });
});

describe("readMessageIdHeader", () => {
  it("reads the MailerSend id from a Headers object or a plain object", async () => {
    const { readMessageIdHeader } = await import("../../server/services/email");
    expect(readMessageIdHeader(new Headers({ "X-Message-Id": "abc" }))).toBe("abc");
    expect(readMessageIdHeader({ "x-message-id": "def" })).toBe("def");
    expect(readMessageIdHeader({ "x-message-id": ["ghi"] })).toBe("ghi");
    expect(readMessageIdHeader(undefined)).toBeNull();
    expect(readMessageIdHeader({})).toBeNull();
  });
});
