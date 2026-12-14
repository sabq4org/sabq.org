import { db } from "../db";
import { accessibilityEvents } from "@shared/schema";
import type { AccessibilityEventInput } from "@shared/accessibilityTelemetry";

export async function recordAccessibilityEvent(
  event: AccessibilityEventInput,
  sessionId: string,
  userId: string | null,
): Promise<void> {
  await db.insert(accessibilityEvents).values({ ...event, sessionId, userId });
}
