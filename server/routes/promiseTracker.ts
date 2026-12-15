/**
 * «سجل الوعود» (/dashboard/promises) وبوته «وفيّ».
 *
 * الصلاحيات: من يملك articles.publish أو articles.edit_any يرى السجل كاملًا ويعدّل أي وعد
 * ويؤكد ما ينتظر. غيرهم (المراسل صاحب الخبر) يرى ويعدّل الوعود المسندة إليه فقط.
 * مسح الأرشيف لمن يملك الصلاحيتين معًا.
 */
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { requireAuth, userHasPermission } from "../rbac";
import { PROMISE_STATUSES, PROMISE_DATE_TYPES } from "@shared/promiseTracker";
import {
  PromiseError,
  assertCanEdit,
  decideLink,
  getPromise,
  listAssignableOwners,
  listPromises,
  reviewPending,
  updatePromise,
} from "../services/promiseTrackerService";
import { getArchiveScanState, isPromiseTrackerDisabled, startArchiveScan } from "../jobs/promiseTrackerJob";

const router = Router();

function userIdOf(req: Request): string {
  return (req as unknown as { user?: { id?: string } }).user?.id ?? "";
}

async function canManage(userId: string): Promise<boolean> {
  const [a, b] = await Promise.all([userHasPermission(userId, "articles.publish"), userHasPermission(userId, "articles.edit_any")]);
  return a || b;
}

async function canScanArchive(userId: string): Promise<boolean> {
  const [a, b] = await Promise.all([userHasPermission(userId, "articles.publish"), userHasPermission(userId, "articles.edit_any")]);
  return a && b;
}

function noStore(res: Response) {
  res.set("Cache-Control", "private, no-store");
}

function fail(res: Response, error: unknown, label: string) {
  if (error instanceof PromiseError) return res.status(error.httpStatus).json({ message: error.message });
  if (error instanceof z.ZodError) return res.status(400).json({ message: "بيانات غير صالحة" });
  console.error(`[PromiseTracker] ${label}:`, error);
  return res.status(500).json({ message: "حدث خطأ غير متوقع" });
}

router.get("/api/promises", requireAuth, async (req, res) => {
  noStore(res);
  try {
    const userId = userIdOf(req);
    const manage = await canManage(userId);
    const onlyMine = !manage || req.query.mine === "1";
    const data = await listPromises({ viewerId: userId, onlyMine });
    res.json({
      ...data,
      viewerId: userId,
      canManage: manage,
      canScanArchive: manage && (await canScanArchive(userId)),
      paused: isPromiseTrackerDisabled(),
      archiveScan: getArchiveScanState(),
    });
  } catch (error) {
    fail(res, error, "list");
  }
});

router.get("/api/promises/owners", requireAuth, async (req, res) => {
  noStore(res);
  try {
    if (!(await canManage(userIdOf(req)))) return res.status(403).json({ message: "غير مسموح" });
    res.json(await listAssignableOwners());
  } catch (error) {
    fail(res, error, "owners");
  }
});

router.get("/api/promises/archive-scan", requireAuth, async (req, res) => {
  noStore(res);
  res.json(getArchiveScanState());
});

router.post("/api/promises/archive-scan", requireAuth, async (req, res) => {
  noStore(res);
  try {
    if (!(await canScanArchive(userIdOf(req)))) return res.status(403).json({ message: "مسح الأرشيف لرئيس التحرير والمدير" });
    if (isPromiseTrackerDisabled()) return res.status(409).json({ message: "الخدمة متوقفة مؤقتًا" });
    const { days } = z.object({ days: z.number().int().min(1).max(366) }).strict().parse(req.body ?? {});
    res.status(202).json(startArchiveScan(days));
  } catch (error) {
    fail(res, error, "archive-scan");
  }
});

router.get("/api/promises/:id", requireAuth, async (req, res) => {
  noStore(res);
  try {
    const userId = userIdOf(req);
    const data = await getPromise(req.params.id);
    if (!(await canManage(userId)) && data.promise.ownerId !== userId) return res.status(403).json({ message: "غير مسموح" });
    res.json(data);
  } catch (error) {
    fail(res, error, "get");
  }
});

const patchSchema = z
  .object({
    status: z.enum(PROMISE_STATUSES).optional(),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    dateType: z.enum(PROMISE_DATE_TYPES).optional(),
    what: z.string().min(4).max(300).optional(),
    ownerId: z.string().min(1).nullable().optional(),
  })
  .strict();

router.patch("/api/promises/:id", requireAuth, async (req, res) => {
  noStore(res);
  try {
    const userId = userIdOf(req);
    const manage = await canManage(userId);
    const patch = patchSchema.parse(req.body ?? {});
    if (patch.ownerId !== undefined && !manage) return res.status(403).json({ message: "تغيير المسؤول للمحررين فقط" });
    await assertCanEdit(req.params.id, userId, manage);
    res.json(await updatePromise(req.params.id, patch, userId));
  } catch (error) {
    fail(res, error, "patch");
  }
});

router.post("/api/promises/:id/review", requireAuth, async (req, res) => {
  noStore(res);
  try {
    const userId = userIdOf(req);
    if (!(await canManage(userId))) return res.status(403).json({ message: "التأكيد للمحررين" });
    const { accept } = z.object({ accept: z.boolean() }).strict().parse(req.body ?? {});
    await reviewPending(req.params.id, accept, userId);
    res.json({ ok: true });
  } catch (error) {
    fail(res, error, "review");
  }
});

router.post("/api/promises/links/:linkId/decide", requireAuth, async (req, res) => {
  noStore(res);
  try {
    const userId = userIdOf(req);
    if (!(await canManage(userId))) return res.status(403).json({ message: "الربط للمحررين" });
    const { accept } = z.object({ accept: z.boolean() }).strict().parse(req.body ?? {});
    await decideLink(req.params.linkId, accept, userId);
    res.json({ ok: true });
  } catch (error) {
    fail(res, error, "link");
  }
});

export default router;
