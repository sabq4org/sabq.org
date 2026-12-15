/**
 * اختيار المحرر لمكان وصول إشعار «خبر جديد / طلب تعديل» (12-07).
 * مخزن في system_settings (مفتاح editorial.push_target:<userId>) بلا تغيير في
 * المخطط، مثل تفضيلات «مكتب سبق» (staffAlertPrefsService). غياب الصف = auto.
 */
import { and, eq, inArray } from "drizzle-orm";
import { pushDevices, systemSettings } from "@shared/schema";
import { STAFF_APP_BUNDLE_ID } from "@shared/staffApp";
import { normalizeEditorialPushTarget, type EditorialPushTarget } from "@shared/editorialSupervisorPush";
import { db } from "../db";

export const EDITORIAL_PUSH_TARGET_KEY_PREFIX = "editorial.push_target:";

export function editorialPushTargetKey(userId: string): string {
  return `${EDITORIAL_PUSH_TARGET_KEY_PREFIX}${userId}`;
}

export async function getEditorialPushTargets(userIds: string[]): Promise<Map<string, EditorialPushTarget>> {
  const unique = [...new Set(userIds.filter(Boolean))];
  const out = new Map<string, EditorialPushTarget>();
  for (const id of unique) out.set(id, "auto");
  if (unique.length === 0) return out;
  try {
    const rows = await db
      .select({ key: systemSettings.key, value: systemSettings.value })
      .from(systemSettings)
      .where(inArray(systemSettings.key, unique.map(editorialPushTargetKey)));
    for (const row of rows) {
      out.set(row.key.slice(EDITORIAL_PUSH_TARGET_KEY_PREFIX.length), normalizeEditorialPushTarget(row.value));
    }
  } catch (err) {
    // تعذر القراءة = الافتراضي، فلا يضيع إشعار.
    console.error("[EditorialPushPrefs] lookup failed:", err);
  }
  return out;
}

export async function getEditorialPushTarget(userId: string): Promise<EditorialPushTarget> {
  return (await getEditorialPushTargets([userId])).get(userId) ?? "auto";
}

export async function setEditorialPushTarget(userId: string, target: EditorialPushTarget): Promise<EditorialPushTarget> {
  await db
    .insert(systemSettings)
    .values({ key: editorialPushTargetKey(userId), value: { target }, category: "editorial", isPublic: false })
    .onConflictDoUpdate({ target: systemSettings.key, set: { value: { target }, updatedAt: new Date() } });
  return target;
}

/** من لديه «مكتب سبق» مثبتًا ونشطًا. */
export async function usersWithActiveDesk(userIds: string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .select({ userId: pushDevices.userId })
    .from(pushDevices)
    .where(
      and(
        inArray(pushDevices.userId, userIds),
        eq(pushDevices.bundleId, STAFF_APP_BUNDLE_ID),
        eq(pushDevices.isActive, true),
      ),
    );
  return new Set(rows.map((r) => r.userId).filter((id): id is string => !!id));
}
