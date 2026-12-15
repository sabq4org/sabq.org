import { eq, sql } from "drizzle-orm";
import { db } from "../db";
import { userPreferences } from "@shared/schema";
import { sanitizeReadingSettings, type ReadingSettings } from "@shared/readingSettings";

/** The reader's saved «إعدادات القراءة», or null when the account never saved any. */
export async function getReadingSettings(userId: string): Promise<ReadingSettings | null> {
  const [row] = await db
    .select({ readingSettings: userPreferences.readingSettings })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return row?.readingSettings ? sanitizeReadingSettings(row.readingSettings) : null;
}

/** Saves the settings on the reader's user_preferences row, creating the row if needed. */
export async function saveReadingSettings(userId: string, input: unknown): Promise<ReadingSettings> {
  const settings = sanitizeReadingSettings(input);
  await db
    .insert(userPreferences)
    .values({ userId, readingSettings: settings })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { readingSettings: settings, updatedAt: sql`now()` },
    });
  return settings;
}
