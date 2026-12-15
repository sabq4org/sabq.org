/**
 * «إعدادات القراءة» saved on the reader's account.
 *
 *   GET /api/me/reading-settings       web (Passport session)
 *   PUT /api/me/reading-settings
 *   GET /api/v1/me/reading-settings    apps (Bearer, app_member_sessions)
 *   PUT /api/v1/me/reading-settings
 *
 * GET answers { settings: null } when the account never saved any, so the
 * client keeps the device's own choice and uploads it. PUT refuses an unknown
 * key or value with 400 INVALID_READING_SETTINGS (nothing is saved); keys left
 * out keep their saved value.
 */
import { Router, type Request, type Response } from "express";
import { isAuthenticated } from "../auth";
import { verifyMemberBearer } from "../services/memberSessionService";
import { getReadingSettings, saveReadingSettings } from "../services/readingSettingsService";
import { DEFAULT_READING_SETTINGS, validateReadingSettingsPatch } from "@shared/readingSettings";

const router = Router();

function noStore(res: Response) {
  res.set("Cache-Control", "private, no-store");
}

function sessionUserId(req: Request): string | null {
  const user = req.user as { id?: string } | undefined;
  return user?.id ?? null;
}

async function sendSettings(res: Response, userId: string) {
  res.json({ settings: await getReadingSettings(userId) });
}

async function storeSettings(req: Request, res: Response, userId: string) {
  const body = req.body as { settings?: unknown } | undefined;
  const check = validateReadingSettingsPatch(body?.settings ?? body);
  if (!check.ok) {
    return res.status(400).json({
      success: false,
      code: "INVALID_READING_SETTINGS",
      field: check.field,
      message: "قيمة غير مدعومة في إعدادات القراءة",
    });
  }
  const current = (await getReadingSettings(userId)) ?? DEFAULT_READING_SETTINGS;
  res.json({ settings: await saveReadingSettings(userId, { ...current, ...check.patch }) });
}

router.get("/api/me/reading-settings", isAuthenticated, async (req, res) => {
  noStore(res);
  const userId = sessionUserId(req);
  if (!userId) return res.status(401).json({ message: "تسجيل الدخول مطلوب" });
  try {
    await sendSettings(res, userId);
  } catch (error) {
    console.error("[ReadingSettings] get failed:", error);
    res.status(500).json({ message: "تعذر جلب إعدادات القراءة" });
  }
});

router.put("/api/me/reading-settings", isAuthenticated, async (req, res) => {
  noStore(res);
  const userId = sessionUserId(req);
  if (!userId) return res.status(401).json({ message: "تسجيل الدخول مطلوب" });
  try {
    await storeSettings(req, res, userId);
  } catch (error) {
    console.error("[ReadingSettings] save failed:", error);
    res.status(500).json({ message: "تعذر حفظ إعدادات القراءة" });
  }
});

router.get("/api/v1/me/reading-settings", async (req, res) => {
  noStore(res);
  try {
    const session = await verifyMemberBearer(req);
    if (!session) return res.status(401).json({ success: false, message: "تسجيل الدخول مطلوب" });
    await sendSettings(res, session.userId);
  } catch (error) {
    console.error("[ReadingSettings Mobile] get failed:", error);
    res.status(500).json({ success: false, message: "تعذر جلب إعدادات القراءة" });
  }
});

router.put("/api/v1/me/reading-settings", async (req, res) => {
  noStore(res);
  try {
    const session = await verifyMemberBearer(req);
    if (!session) return res.status(401).json({ success: false, message: "تسجيل الدخول مطلوب" });
    await storeSettings(req, res, session.userId);
  } catch (error) {
    console.error("[ReadingSettings Mobile] save failed:", error);
    res.status(500).json({ success: false, message: "تعذر حفظ إعدادات القراءة" });
  }
});

export default router;
