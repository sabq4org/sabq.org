import { describe, expect, it } from "vitest";
import {
  readerDeviceSupportsSupervisorPush,
  supervisorPushDeepLink,
} from "@shared/editorialSupervisorPush";
import { shouldNotifyNewsSubmitted } from "@shared/newsSubmitNotify";

describe("readerDeviceSupportsSupervisorPush", () => {
  it("gates iOS by marketing version", () => {
    expect(readerDeviceSupportsSupervisorPush({ provider: "apns", platform: "ios", appVersion: "10.4.4" })).toBe(false);
    expect(readerDeviceSupportsSupervisorPush({ provider: "apns", platform: "ios", appVersion: "10.5.0" })).toBe(true);
    expect(readerDeviceSupportsSupervisorPush({ provider: "apns", platform: "ios", appVersion: "11.0" })).toBe(true);
  });

  it("gates Android by the versionCode in parentheses", () => {
    expect(readerDeviceSupportsSupervisorPush({ provider: "fcm", platform: "android", appVersion: "10.12.2 (167)" })).toBe(false);
    expect(readerDeviceSupportsSupervisorPush({ provider: "fcm", platform: "android", appVersion: "10.13.0 (168)" })).toBe(true);
    // Android without a code is treated as old, even with a high name.
    expect(readerDeviceSupportsSupervisorPush({ provider: "fcm", platform: "android", appVersion: "11.0.0" })).toBe(false);
  });

  it("refuses unknown or empty versions", () => {
    expect(readerDeviceSupportsSupervisorPush({ provider: "apns", appVersion: "" })).toBe(false);
    expect(readerDeviceSupportsSupervisorPush({ provider: "apns", appVersion: null })).toBe(false);
    expect(readerDeviceSupportsSupervisorPush({ provider: "apns", appVersion: "beta" })).toBe(false);
  });
});

describe("supervisorPushDeepLink", () => {
  it("opens the edit request when there is one, otherwise the news preview", () => {
    expect(supervisorPushDeepLink({ kind: "edit_request", articleId: "a1", requestId: "r1" })).toBe("sabq://editorial/edit-request/r1");
    expect(supervisorPushDeepLink({ kind: "draft", articleId: "a1" })).toBe("sabq://editorial/news/a1");
    expect(supervisorPushDeepLink({ kind: "edit_request", articleId: "a1" })).toBe("sabq://editorial/news/a1");
  });
});

describe("shouldNotifyNewsSubmitted", () => {
  it("fires when a news draft moves into review, including a resubmit", () => {
    expect(shouldNotifyNewsSubmitted({ reviewStatus: null }, { reviewStatus: "pending_review", status: "draft" })).toBe(true);
    expect(shouldNotifyNewsSubmitted({ reviewStatus: "needs_changes" }, { reviewStatus: "pending_review", status: "draft" })).toBe(true);
  });

  it("stays quiet for opinion, already-pending, and published rows", () => {
    expect(shouldNotifyNewsSubmitted({ articleType: "opinion", reviewStatus: null }, { reviewStatus: "pending_review" })).toBe(false);
    expect(shouldNotifyNewsSubmitted({ reviewStatus: "pending_review" }, { reviewStatus: "pending_review" })).toBe(false);
    expect(shouldNotifyNewsSubmitted({ reviewStatus: null }, { reviewStatus: "pending_review", status: "published" })).toBe(false);
  });
});
