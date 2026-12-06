// مفتاح «المحرر الجديد» في system_settings (ADR-001: الاستعلامات هنا لا في المسار).
import { eq } from "drizzle-orm";
import { db } from "../db";
import { systemSettings } from "@shared/schema";
import {
  EDITOR_V2_DEFAULT,
  EDITOR_V2_SETTING_KEY,
  editorV2FromSetting,
  type EditorUiFlags,
} from "@shared/editorUiFlags";

const TTL_MS = 5_000;
let cache: { at: number; flags: EditorUiFlags } | null = null;

export function clearEditorUiFlagsCache(): void {
  cache = null;
}

export async function getEditorUiFlags(): Promise<EditorUiFlags> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.flags;
  try {
    const [row] = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, EDITOR_V2_SETTING_KEY))
      .limit(1);
    const flags = { editorV2: editorV2FromSetting(row?.value) };
    cache = { at: Date.now(), flags };
    return flags;
  } catch (error) {
    console.error("[editor-ui] flag read failed, using default", error);
    return { editorV2: EDITOR_V2_DEFAULT };
  }
}

export async function setEditorV2(enabled: boolean): Promise<EditorUiFlags> {
  const value = { enabled };
  const [existing] = await db
    .select({ id: systemSettings.id })
    .from(systemSettings)
    .where(eq(systemSettings.key, EDITOR_V2_SETTING_KEY))
    .limit(1);
  if (existing) {
    await db
      .update(systemSettings)
      .set({ value, category: "editorial", updatedAt: new Date() })
      .where(eq(systemSettings.key, EDITOR_V2_SETTING_KEY));
  } else {
    await db.insert(systemSettings).values({
      key: EDITOR_V2_SETTING_KEY,
      value,
      category: "editorial",
      isPublic: false,
    });
  }
  clearEditorUiFlagsCache();
  return { editorV2: enabled };
}
