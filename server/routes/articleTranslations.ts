import { Router } from "express";
import { requireAuth, requirePermission } from "../rbac";
import { safeErrorPayload } from "../utils/safeError";
import { findEnTranslation } from "../services/enArticleTranslationService";
import {
  findUrTranslation,
  translateArticleToUrdu,
  UrTranslationError,
} from "../services/urArticleTranslationService";

/**
 * نافذة «ترجمة» في لوحة التحكم العربية: حالة الخبر في النسختين (إنجليزي / أوردو)
 * وزر الترجمة إلى الأوردو. زر الإنجليزية يبقى على
 * POST /api/admin/articles/:id/translate-to-english في routes.ts.
 */
const router = Router();
const guard = [requireAuth, requirePermission("articles.publish")];

function noStore(_req: any, res: any, next: any) {
  res.setHeader("Cache-Control", "private, no-store");
  next();
}

type EditionStatus = { id: string; title: string; status: string; url: string | null } | null;

function editionStatus(
  row: { id: string; title: string; slug: string; englishSlug: string | null; status: string } | null,
  prefix: "/en/article" | "/ur/article",
): EditionStatus {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    url: row.status === "published" ? `${prefix}/${row.englishSlug || row.slug}` : null,
  };
}

router.get("/api/admin/articles/:id/translations", noStore, ...guard, async (req, res) => {
  try {
    const [en, ur] = await Promise.all([findEnTranslation(req.params.id), findUrTranslation(req.params.id)]);
    res.json({ en: editionStatus(en, "/en/article"), ur: editionStatus(ur, "/ur/article") });
  } catch (error) {
    res.status(500).json(safeErrorPayload(error, "تعذّر قراءة حالة الترجمة", "article-translations"));
  }
});

router.post("/api/admin/articles/:id/translate-to-urdu", noStore, ...guard, async (req: any, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ message: "Unauthorized" });
    const result = await translateArticleToUrdu({ articleId: req.params.id, actorUserId: userId });
    res.json({
      message: "تمت ترجمة الخبر ونشره في النسخة الأوردية",
      urArticleId: result.urArticle.id,
      urArticleTitle: result.urArticle.title,
      url: `/ur/article/${result.urArticle.englishSlug || result.urArticle.slug}`,
      urCategoryId: result.urCategoryId,
    });
  } catch (error) {
    if (error instanceof UrTranslationError && error.code !== "AI_FAILED") {
      const statusCode = error.code === "ALREADY_TRANSLATED" ? 409 : error.code === "NOT_FOUND" ? 404 : 400;
      return res.status(statusCode).json({ message: error.message, urArticleId: error.existing?.id });
    }
    res.status(500).json(safeErrorPayload(error, "فشلت عملية الترجمة إلى الأوردو", "translate-article-urdu"));
  }
});

export default router;
