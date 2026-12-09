// تنبيه انتهاء توكنات نشر سبق (2026-11-30).
// التوكن المنتهي يوقف الأداة التي تستخدمه فجأة (بوت النشر، عين المناوبة...). نرسل تنبيهًا في جرس
// لوحة التحكم قبل الانتهاء بـ14 يومًا ثم بـ3 أيام، لمن أصدر التوكن ولصاحب الحساب.
// منع التكرار بلا جدول جديد: صف في activity_logs (action = publisher_token_expiry_alert،
// entity = التوكن، new_value.stage) يُكتب مع التنبيهات في معاملة واحدة. لا نعتمد على صف
// التنبيه لأن المستخدم يستطيع مسح تنبيهاته.
// توكن عمره أصلًا ≤14 يومًا لا يأخذ تنبيه الـ14 يومًا (يُنبَّه عند 3 أيام فقط).

import { and, asc, eq, gt, inArray, isNull, lte } from "drizzle-orm";
import { db } from "../db";
import { activityLogs, botPublisherTokens, notificationsInbox, users } from "@shared/schema";
import { notificationBus } from "../notificationBus";

export const TOKEN_EXPIRY_ALERT_ACTION = "publisher_token_expiry_alert";
export const TOKEN_EXPIRY_NOTIFICATION_TYPE = "publisher_token_expiry";
export const TOKEN_EXPIRY_DEEPLINK = "/dashboard/publisher-tokens";
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
const FIRST_STAGE_DAYS = 14;
const FINAL_STAGE_DAYS = 3;
/** حد أمان فقط: النافذة 15 يومًا محدودة أصلًا، والحد يُطبق بعد ترتيب الأقرب انتهاءً. */
const MAX_CANDIDATES = 1000;

export type TokenExpiryStage = "14d" | "3d";

function riyadhDaysBetween(from: Date, to: Date): number {
  const fromDay = Math.floor((from.getTime() + RIYADH_OFFSET_MS) / DAY_MS);
  const toDay = Math.floor((to.getTime() + RIYADH_OFFSET_MS) / DAY_MS);
  return toDay - fromDay;
}

/** المرحلة المستحقة الآن لتوكن نشط، أو null. */
export function tokenExpiryStage(
  token: { expiresAt: Date; createdAt: Date },
  now: Date = new Date(),
): TokenExpiryStage | null {
  if (token.expiresAt.getTime() <= now.getTime()) return null;
  const daysLeft = riyadhDaysBetween(now, token.expiresAt);
  if (daysLeft <= FINAL_STAGE_DAYS) return "3d";
  if (daysLeft > FIRST_STAGE_DAYS) return null;
  const lifetimeDays = riyadhDaysBetween(token.createdAt, token.expiresAt);
  return lifetimeDays > FIRST_STAGE_DAYS ? "14d" : null;
}

function daysPhrase(days: number): string {
  if (days <= 0) return "اليوم";
  if (days === 1) return "غدًا";
  if (days === 2) return "بعد يومين";
  if (days <= 10) return `بعد ${days} أيام`;
  return `بعد ${days} يومًا`;
}

function formatRiyadhDate(date: Date): string {
  const shifted = new Date(date.getTime() + RIYADH_OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}

export function buildTokenExpiryCopy(input: {
  label: string | null;
  accountName: string;
  expiresAt: Date;
  now: Date;
  forIssuer: boolean;
}): { title: string; body: string } {
  const label = input.label?.trim() || "بدون وصف";
  const when = daysPhrase(riyadhDaysBetween(input.now, input.expiresAt));
  const title = `توكن «${label}» ينتهي ${when}`;
  const action = input.forIssuer
    ? "دوّره الآن من صفحة توكنات نشر سبق حتى لا تتوقف الأداة التي تستخدمه."
    : "تواصل مع مدير النظام لتدويره حتى لا تتوقف الأداة التي تستخدمه.";
  return {
    title,
    body: `حساب ${input.accountName} · ينتهي ${formatRiyadhDate(input.expiresAt)}. ${action}`,
  };
}

function displayName(user: { firstName: string | null; lastName: string | null; email: string | null }): string {
  return [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.email || "الحساب";
}

/** دورة واحدة: لا ترمي أبدًا. تعيد عدد التنبيهات المكتوبة. */
export async function runPublisherTokenExpiryAlertsTick(now: Date = new Date()): Promise<number> {
  try {
    const horizon = new Date(now.getTime() + (FIRST_STAGE_DAYS + 1) * DAY_MS);
    const candidates = await db
      .select({
        id: botPublisherTokens.id,
        userId: botPublisherTokens.userId,
        issuedBy: botPublisherTokens.issuedBy,
        label: botPublisherTokens.label,
        expiresAt: botPublisherTokens.expiresAt,
        createdAt: botPublisherTokens.createdAt,
        firstName: users.firstName,
        lastName: users.lastName,
        email: users.email,
      })
      .from(botPublisherTokens)
      .innerJoin(users, eq(users.id, botPublisherTokens.userId))
      .where(
        and(
          isNull(botPublisherTokens.revokedAt),
          gt(botPublisherTokens.expiresAt, now),
          lte(botPublisherTokens.expiresAt, horizon),
        ),
      )
      .orderBy(asc(botPublisherTokens.expiresAt))
      .limit(MAX_CANDIDATES);

    const due = candidates
      .map((row) => ({ row, stage: tokenExpiryStage(row, now) }))
      .filter((item): item is { row: (typeof candidates)[number]; stage: TokenExpiryStage } => item.stage !== null);
    if (due.length === 0) return 0;

    const sentLogs = await db
      .select({ entityId: activityLogs.entityId, newValue: activityLogs.newValue })
      .from(activityLogs)
      .where(
        and(
          eq(activityLogs.action, TOKEN_EXPIRY_ALERT_ACTION),
          eq(activityLogs.entityType, "bot_publisher_token"),
          inArray(activityLogs.entityId, due.map((item) => item.row.id)),
        ),
      );
    const sent = new Set(sentLogs.map((log) => `${log.entityId}:${String(log.newValue?.stage ?? "")}`));

    let written = 0;
    for (const { row, stage } of due) {
      if (sent.has(`${row.id}:${stage}`)) continue;
      const accountName = displayName(row);
      const recipients = new Map<string, boolean>();
      if (row.issuedBy) recipients.set(row.issuedBy, true);
      if (!recipients.has(row.userId)) recipients.set(row.userId, false);

      const payloads: Array<{ userId: string; title: string; body: string; deeplink: string | null }> = [];
      for (const [userId, forIssuer] of recipients) {
        const copy = buildTokenExpiryCopy({ label: row.label, accountName, expiresAt: row.expiresAt, now, forIssuer });
        payloads.push({ userId, ...copy, deeplink: forIssuer ? TOKEN_EXPIRY_DEEPLINK : null });
      }

      try {
        await db.transaction(async (tx) => {
          await tx.insert(activityLogs).values({
            userId: null,
            action: TOKEN_EXPIRY_ALERT_ACTION,
            entityType: "bot_publisher_token",
            entityId: row.id,
            newValue: { stage, expiresAt: row.expiresAt.toISOString(), recipients: payloads.length },
            createdAt: now,
          });
          await tx.insert(notificationsInbox).values(
            payloads.map((payload) => ({
              userId: payload.userId,
              type: TOKEN_EXPIRY_NOTIFICATION_TYPE,
              title: payload.title,
              body: payload.body,
              deeplink: payload.deeplink,
              read: false,
              metadata: { tokenId: row.id, stage },
            })),
          );
        });
      } catch (error) {
        console.error("[PublisherTokenExpiry] write failed:", error instanceof Error ? error.message : error);
        continue;
      }
      written += payloads.length;
      for (const payload of payloads) {
        notificationBus.emit(payload.userId, {
          type: TOKEN_EXPIRY_NOTIFICATION_TYPE,
          title: payload.title,
          body: payload.body,
          deeplink: payload.deeplink,
        });
      }
    }
    if (written > 0) console.log(`[PublisherTokenExpiry] sent ${written} alert(s)`);
    return written;
  } catch (error) {
    console.error("[PublisherTokenExpiry] tick failed:", error instanceof Error ? error.message : error);
    return 0;
  }
}
