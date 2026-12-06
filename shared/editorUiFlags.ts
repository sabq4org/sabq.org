/**
 * مفتاح تشغيل واجهة محرر الأخبار الجديدة مع البوت «حِبر».
 * صف واحد في system_settings، وغيابه يعني أن المحرر الجديد مفعّل.
 * الإطفاء يعيد المحرر السابق لكل المحررين خلال ثوانٍ، بلا إعادة نشر.
 */
export const EDITOR_V2_SETTING_KEY = "article_editor_v2";
export const EDITOR_V2_DEFAULT = true;

export interface EditorUiFlags {
  editorV2: boolean;
}

export function editorV2FromSetting(value: unknown): boolean {
  if (value == null) return EDITOR_V2_DEFAULT;
  if (typeof value === "boolean") return value;
  if (typeof value === "object" && value && "enabled" in value) {
    return (value as { enabled?: unknown }).enabled !== false;
  }
  return EDITOR_V2_DEFAULT;
}

/** هوية بوت المحرر (Zip من Flufs). */
export const EDITOR_BOT = {
  name: "حِبر",
  image: "/desk-assets/mascots/zip.webp",
} as const;
