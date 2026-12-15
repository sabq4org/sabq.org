/**
 * صفحات الشخصيات والمدن والجهات: JSON عام للصفحة والصفحة الجامعة وقواعد
 * الربط التلقائي، وخريطة موقع. التحرير من لوحة الروابط الذكية، عدا «صورة الكيان»
 * (POST /api/admin/entity-pages/:slug/image) المتاحة لموصل البوتات أيضًا.
 * العقد: docs/systems/seo-ssr/SYSTEM.md
 */
import { Router, type Response } from "express";
import * as Sentry from "@sentry/node";
import {
  getEntityArticles,
  getEntityBySlug,
  getEntityIndex,
  getEntityLinkRuleInputs,
  getEntityPage,
  listEntitySitemapEntries,
} from "../services/entityPagesService";
import { EntityImageError, parseEntityImageInput, setEntityImage } from "../services/entityImageService";
import { getTagLinkRuleInputs } from "../services/tagLinksService";
import { EntityTextError, parseEntityTextInput, setEntityText } from "../services/entityTextService";
import { getEntityDashboard, recordEntityPageView } from "../services/entityPageViewsService";
import { logActivity, requireAuth, requirePermission } from "../rbac";
import { PERMISSION_CODES } from "@shared/rbac-constants";

const router = Router();
const PUBLIC_CACHE = "public, max-age=60, s-maxage=300, stale-while-revalidate=600";

function fail(res: Response, error: unknown, label: string) {
  console.error(`[entity-pages] ${label}`, error);
  Sentry.captureException(error, { tags: { subsystem: "entity-pages" } });
  res.status(500).json({ message: "تعذر تحميل الصفحة" });
}

router.get("/api/entity-pages", async (_req, res) => {
  try {
    res.setHeader("Cache-Control", PUBLIC_CACHE);
    res.json(await getEntityIndex());
  } catch (error) {
    fail(res, error, "index");
  }
});

router.get("/api/entity-pages/link-rules", async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "public, max-age=600, s-maxage=600");
    // روابط الوسوم إضافة: فشلها لا يُسقط روابط الكيانات.
    const [rules, tagRules] = await Promise.all([
      getEntityLinkRuleInputs(),
      getTagLinkRuleInputs().catch((error) => {
        console.error("[entity-pages] tag link rules", error);
        return [];
      }),
    ]);
    res.json({ rules, tagRules });
  } catch (error) {
    fail(res, error, "link-rules");
  }
});

router.get("/api/entity-pages/:slug", async (req, res) => {
  try {
    const view = await getEntityPage(req.params.slug);
    if (!view) return res.status(404).json({ message: "الصفحة غير موجودة" });
    res.setHeader("Cache-Control", PUBLIC_CACHE);
    res.json(view);
  } catch (error) {
    fail(res, error, "page");
  }
});

const MAX_OFFSET = 2000;

router.get("/api/entity-pages/:slug/articles", async (req, res) => {
  try {
    const entity = await getEntityBySlug(req.params.slug);
    if (!entity) return res.status(404).json({ message: "الصفحة غير موجودة" });
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.max(1, Math.min(30, Number(req.query.limit) || 20));
    res.setHeader("Cache-Control", PUBLIC_CACHE);
    // نهاية صريحة للتصفح بعد MAX_OFFSET بدل تكرار الصفحة نفسها.
    if (offset > MAX_OFFSET) return res.json({ articles: [], hasMore: false, nextOffset: offset });
    const page = await getEntityArticles(entity, limit, offset);
    res.json({ ...page, hasMore: page.hasMore && page.nextOffset <= MAX_OFFSET });
  } catch (error) {
    fail(res, error, "articles");
  }
});

/**
 * «صورة الكيان»: رابط صورة رسمية (أو base64) + اسم مصدرها. الخادم يجلبها بحماية SSRF
 * ويحوّلها WebP ويحفظها، ويسجل العملية في سجل النشاط. كتابة عادية في كتالوج الموصل.
 */
router.post(
  "/api/admin/entity-pages/:slug/image",
  requireAuth,
  requirePermission(PERMISSION_CODES.ARTICLES_SMART_LINKS),
  async (req, res) => {
    const userId = (req.user as { id?: string } | undefined)?.id;
    if (!userId) return res.status(401).json({ message: "غير مسجل الدخول" });
    let closedEarly = false;
    res.on("close", () => {
      if (!res.writableFinished) closedEarly = true;
    });
    try {
      const input = parseEntityImageInput(req.body);
      const result = await setEntityImage(req.params.slug, input, userId, () => closedEarly);
      await logActivity({
        userId,
        action: "entity_page.image_set",
        entityType: "smart_entity",
        entityId: result.slug,
        oldValue: { imageUrl: result.previousImageUrl },
        newValue: { imageUrl: result.imageUrl, imageCredit: result.imageCredit },
        metadata: { ip: req.ip, userAgent: req.get("user-agent") || undefined, ...(input.url ? { sourceImage: input.url.slice(0, 400) } : {}) },
      }).catch(() => undefined);
      res.json({ ok: true, ...result, pageUrl: `/entity/${result.slug}` });
    } catch (error) {
      if (error instanceof EntityImageError) return res.status(error.status).json({ code: error.code, message: error.message });
      fail(res, error, "image");
    }
  },
);

/**
 * «نص صفحة الكيان»: النبذة (lead) واللقب الكامل والمنصب ورابط المصدر فقط. يرجع الصفحة
 * بعد التحديث، ويسجل القيم السابقة في سجل النشاط للرجوع. كتابة عادية في كتالوج الموصل.
 */
router.patch(
  "/api/admin/entity-pages/:slug",
  requireAuth,
  requirePermission(PERMISSION_CODES.ARTICLES_SMART_LINKS),
  async (req, res) => {
    const userId = (req.user as { id?: string } | undefined)?.id;
    if (!userId) return res.status(401).json({ message: "غير مسجل الدخول" });
    try {
      const input = parseEntityTextInput(req.body);
      const result = await setEntityText(req.params.slug, input);
      await logActivity({
        userId,
        action: "entity_page.text_set",
        entityType: "smart_entity",
        entityId: result.slug,
        oldValue: result.previous,
        newValue: result.current,
        metadata: { ip: req.ip, userAgent: req.get("user-agent") || undefined },
      }).catch(() => undefined);
      // قراءة بعد الحفظ للتأكد (ذاكرة هذه النسخة مُسحت في setEntityText).
      const saved = await getEntityBySlug(result.slug);
      const p = saved?.page;
      res.json({
        ok: true,
        slug: result.slug,
        changed: result.changed,
        previous: result.previous,
        page: p ? { name: saved.name, lead: p.lead ?? null, fullTitle: p.fullTitle ?? null, role: p.role ?? null, sourceUrl: p.sourceUrl ?? null } : null,
        pageUrl: `/entity/${result.slug}`,
      });
    } catch (error) {
      if (error instanceof EntityTextError) return res.status(error.status).json({ code: error.code, message: error.message });
      fail(res, error, "text");
    }
  },
);

/**
 * عدّاد مشاهدة صفحة كيان أو صفحة قيادة (sendBeacon، معفى من CSRF، بلا جلسة).
 * يتجاهل الزواحف والصفحات غير المعروفة ويمنع التكرار للزائر نفسه.
 */
router.post("/api/entity-pages/:slug/view", async (req, res) => {
  try {
    const body = (req.body && typeof req.body === "object" ? req.body : {}) as { fromArticle?: unknown; vid?: unknown };
    // معرّف الجلسة العشوائي أولًا (زوار الشبكة الواحدة مختلفون)، ثم IP + المتصفح احتياطًا.
    const vid = typeof body.vid === "string" && /^[A-Za-z0-9]{12,64}$/.test(body.vid) ? body.vid : null;
    const visitorKey = vid
      ? `v:${vid}`
      : `${req.get("x-sabq-client-ip") || req.get("cf-connecting-ip") || req.ip || ""}|${(req.get("user-agent") || "").slice(0, 120)}`;
    const result = await recordEntityPageView({
      slug: String(req.params.slug || ""),
      fromArticle: body.fromArticle === true,
      userAgent: req.get("user-agent"),
      visitorKey,
    });
    res.setHeader("Cache-Control", "no-store");
    res.status(result === "unknown" ? 404 : 204).end();
  } catch (error) {
    // العدّ لا يجب أن يزعج القارئ: يُسجَّل الخطأ ويُرد بلا محتوى.
    console.error("[entity-pages] view", error);
    Sentry.captureException(error, { tags: { subsystem: "entity-pages", op: "view" } });
    res.status(204).end();
  }
});

/** لوحة «صفحات الكيانات»: كل الصفحات مع مشاهداتها ونواقصها. */
router.get(
  "/api/admin/entity-pages/dashboard",
  requireAuth,
  requirePermission(PERMISSION_CODES.ARTICLES_SMART_LINKS),
  async (req, res) => {
    try {
      const days = Number(req.query.days) === 30 ? 30 : 7;
      res.setHeader("Cache-Control", "private, no-store");
      res.json(await getEntityDashboard(days));
    } catch (error) {
      fail(res, error, "dashboard");
    }
  },
);

router.get("/sitemap-entities.xml", async (_req, res) => {
  try {
    const entries = await listEntitySitemapEntries();
    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
    for (const e of entries) xml += `  <url><loc>${e.loc}</loc><lastmod>${e.lastmod}</lastmod><changefreq>daily</changefreq><priority>0.6</priority></url>\n`;
    xml += "</urlset>";
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=1800, s-maxage=1800");
    res.send(xml);
  } catch (error) {
    console.error("[entity-pages] sitemap", error);
    res.status(500).send("Error generating sitemap");
  }
});

export default router;
