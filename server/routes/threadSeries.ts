/**
 * «سلاسل سبق» — قراءة عامة لصفحات /threads، ولوحة خلف articles.publish.
 */
import { Router, type Request, type Response } from "express";
import * as Sentry from "@sentry/node";
import { ZodError } from "zod";
import { threadLinkSchema, threadUpdateSchema, type ThreadAdminSeries } from "@shared/threadSeries";
import { requirePermission } from "../rbac";
import { purgeContentSurfaces } from "../services/cloudflarePurge";
import {
  ThreadSeriesError,
  addTweet,
  createFromLink,
  getAdminSeries,
  getLinkedMap,
  getPublicSeries,
  listAdminSeries,
  listPublicSeries,
  setSeriesStatus,
  startPartSave,
  updateSeries,
} from "../services/threadSeriesService";

const router = Router();
const PUBLIC_CACHE = "public, max-age=30, s-maxage=60";
const LINKED_CACHE = "public, max-age=120, s-maxage=300";
const ADMIN = "/api/threads/admin/series";
const canManage = requirePermission("articles.publish");

function sendError(res: Response, error: unknown) {
  // خطأ عابر لا يبقى في الكاش العام.
  res.setHeader("Cache-Control", "no-store");
  if (error instanceof ZodError) {
    return res.status(400).json({ message: error.issues[0]?.message || "بيانات غير صالحة" });
  }
  if (error instanceof ThreadSeriesError) {
    return res.status(error.status).json({ message: error.message });
  }
  console.error("[threads]", error);
  Sentry.captureException(error, { tags: { subsystem: "thread-series" } });
  return res.status(500).json({ message: "تعذر تنفيذ الطلب" });
}

async function purgeSeries(slug: string) {
  try {
    await purgeContentSurfaces(
      [
        "/threads",
        `/threads/${slug}`,
        "/api/threads",
        `/api/threads/${slug}`,
        "/api/threads-linked",
        `/api/edge/seo-meta?path=${encodeURIComponent("/threads")}`,
        `/api/edge/seo-meta?path=${encodeURIComponent(`/threads/${slug}`)}`,
      ],
      { immediate: true },
    );
  } catch (error) {
    console.error("[threads] purge failed", error);
  }
}

function admin(handler: (req: Request, userId: string) => Promise<unknown>, status = 200) {
  return async (req: Request, res: Response) => {
    try {
      const userId = (req.user as { id?: string } | undefined)?.id;
      if (!userId) return res.status(401).json({ message: "Unauthorized" });
      const body = await handler(req, userId);
      res.setHeader("Cache-Control", "private, no-store");
      res.status(status).json(body);
    } catch (error) {
      sendError(res, error);
    }
  };
}

async function purged(series: ThreadAdminSeries): Promise<ThreadAdminSeries> {
  if (series.publishedAt) await purgeSeries(series.slug);
  return series;
}

router.get(ADMIN, canManage, admin(() => listAdminSeries()));
router.post(ADMIN, canManage, admin((req, userId) => createFromLink(userId, threadLinkSchema.parse(req.body).url), 201));
router.get(`${ADMIN}/:id`, canManage, admin((req) => getAdminSeries(req.params.id)));
router.patch(`${ADMIN}/:id`, canManage, admin(async (req, userId) =>
  purged(await updateSeries(userId, req.params.id, threadUpdateSchema.parse(req.body)))));
router.post(`${ADMIN}/:id/tweets`, canManage, admin((req, userId) =>
  addTweet(userId, req.params.id, threadLinkSchema.parse(req.body).url), 201));
router.post(`${ADMIN}/:id/parts/:partId/save`, canManage, admin((req) =>
  startPartSave(req.params.id, req.params.partId), 202));
router.post(`${ADMIN}/:id/publish`, canManage, admin(async (req, userId) =>
  purged(await setSeriesStatus(userId, req.params.id, "published"))));
router.post(`${ADMIN}/:id/hide`, canManage, admin(async (req, userId) =>
  purged(await setSeriesStatus(userId, req.params.id, "hidden"))));

router.get("/api/threads", async (_req, res) => {
  try {
    const list = await listPublicSeries();
    res.setHeader("Cache-Control", PUBLIC_CACHE);
    res.json(list);
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/api/threads-linked", async (_req, res) => {
  try {
    const map = await getLinkedMap();
    res.setHeader("Cache-Control", LINKED_CACHE);
    res.json(map);
  } catch (error) {
    sendError(res, error);
  }
});

router.get("/api/threads/:slug", async (req, res) => {
  try {
    const view = await getPublicSeries(req.params.slug);
    if (!view) throw new ThreadSeriesError(404, "السلسلة غير موجودة");
    res.setHeader("Cache-Control", PUBLIC_CACHE);
    res.json(view);
  } catch (error) {
    sendError(res, error);
  }
});

export default router;
