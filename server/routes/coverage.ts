/**
 * خطط التغطية في «تقويم سبق» (المرحلة 3): الرادار، والخطة ومهامها، ومهامي، وضغط الأسبوع،
 * وزوايا الأرشيف، ورابط الاشتراك في التقويم.
 *
 * الصلاحيات: القراءة لمن يرى التقويم، والتخطيط والإسناد لـ calendar:assign_tasks،
 * والزوايا بالذكاء الاصطناعي لـ calendar:generate_ai. المكلَّف بمهمة يغيّر حالتها.
 */
import { Router, type Request, type Response } from "express";
import { requireAnyPermission, requireAuth, requirePermission, userHasPermission } from "../rbac";
import { addDays, daysBetween, riyadhYmd, toYmd, type Ymd } from "@shared/occasionDates";
import { isCoverageTaskType, isOccasionKind, type OccasionKind } from "@shared/coveragePlan";
import {
  CoverageError,
  applyTemplate,
  createTask,
  deleteTask,
  ensurePlan,
  getLoad,
  getPlanDetail,
  getRadar,
  listAssignableUsers,
  listMyTasks,
  setPlanSkipped,
  updateTask,
} from "../services/coveragePlanService";
import { findArchiveCoverage, generateAngles, listAngles, markAngleAccepted } from "../services/coverageAnglesService";
import { buildFeedForToken, createFeed, getActiveFeed, revokeFeeds, updateFeedOptions } from "../services/calendarFeedService";
import { storage } from "../storage";

const router = Router();

const canView = requireAnyPermission("calendar:view", "calendar:create", "calendar:edit", "calendar:assign_tasks");
const canAssign = requirePermission("calendar:assign_tasks");

const MAX_RADAR_DAYS = 62;

function userIdOf(req: Request): string {
  return (req as unknown as { user?: { id?: string } }).user?.id ?? "";
}

function noStore(res: Response) {
  res.set("Cache-Control", "private, no-store");
}

function fail(res: Response, error: unknown, label: string) {
  if (error instanceof CoverageError) return res.status(error.httpStatus).json({ message: error.message });
  console.error(`[Coverage] ${label}:`, error);
  return res.status(500).json({ message: "حدث خطأ غير متوقع" });
}

function occasionParams(source: Record<string, unknown>): { kind: OccasionKind; id: string; date: Ymd } {
  const kind = source.kind;
  const id = source.id;
  const date = typeof source.date === "string" ? toYmd(source.date) : null;
  if (!isOccasionKind(kind) || typeof id !== "string" || !id || !date) {
    throw new CoverageError("حدد المناسبة وتاريخها");
  }
  return { kind, id, date };
}

function rangeParams(query: Record<string, unknown>, fallbackDays: number): { from: Ymd; to: Ymd } {
  const today = riyadhYmd();
  const from = (typeof query.from === "string" && toYmd(query.from)) || today;
  let to = (typeof query.to === "string" && toYmd(query.to)) || addDays(from, fallbackDays - 1);
  if (daysBetween(from, to) < 0) to = from;
  if (daysBetween(from, to) > MAX_RADAR_DAYS) to = addDays(from, MAX_RADAR_DAYS);
  return { from, to };
}

// ───────── الرادار والخطة ─────────

router.get("/api/coverage/radar", canView, async (req, res) => {
  try {
    noStore(res);
    const { from, to } = rangeParams(req.query as Record<string, unknown>, 7);
    res.json({ items: await getRadar(from, to) });
  } catch (error) {
    fail(res, error, "radar");
  }
});

router.get("/api/coverage/plan", canView, async (req, res) => {
  try {
    noStore(res);
    const { kind, id, date } = occasionParams(req.query as Record<string, unknown>);
    res.json(await getPlanDetail(kind, id, date));
  } catch (error) {
    fail(res, error, "plan");
  }
});

router.post("/api/coverage/plan/template", canAssign, async (req, res) => {
  try {
    const { kind, id, date } = occasionParams(req.body ?? {});
    const plan = await ensurePlan(kind, id, date, userIdOf(req));
    const created = await applyTemplate(plan, userIdOf(req));
    res.json({ created: created.length });
  } catch (error) {
    fail(res, error, "template");
  }
});

router.post("/api/coverage/plan/skip", canAssign, async (req, res) => {
  try {
    const { kind, id, date } = occasionParams(req.body ?? {});
    const plan = await ensurePlan(kind, id, date, userIdOf(req));
    const updated = await setPlanSkipped(plan, req.body?.skipped !== false);
    res.json({ plan: updated });
  } catch (error) {
    fail(res, error, "skip");
  }
});

router.post("/api/coverage/tasks", canAssign, async (req, res) => {
  try {
    const body = req.body ?? {};
    const { kind, id, date } = occasionParams(body);
    if (!isCoverageTaskType(body.taskType)) throw new CoverageError("نوع المهمة غير صحيح");
    const plan = await ensurePlan(kind, id, date, userIdOf(req));
    const task = await createTask(plan, { ...body, taskType: body.taskType }, userIdOf(req));
    if (typeof body.angleId === "string" && kind === "world_day") {
      await markAngleAccepted(body.angleId, userIdOf(req)).catch(() => undefined);
    }
    res.status(201).json({ task });
  } catch (error) {
    fail(res, error, "create task");
  }
});

// المسند إليه (مراسل أو كاتب بلا صلاحيات التقويم) يحدّث مهمته؛ فحص الإسناد والحقول في الخدمة.
router.patch("/api/coverage/tasks/:id", requireAuth, async (req, res) => {
  try {
    const userId = userIdOf(req);
    const canManage = await userHasPermission(userId, "calendar:assign_tasks");
    const task = await updateTask(req.params.id, req.body ?? {}, { userId, canManage });
    res.json({ task });
  } catch (error) {
    fail(res, error, "update task");
  }
});

router.delete("/api/coverage/tasks/:id", canAssign, async (req, res) => {
  try {
    await deleteTask(req.params.id);
    res.json({ ok: true });
  } catch (error) {
    fail(res, error, "delete task");
  }
});

// ───────── مهامي، والضغط، ومن يُسند إليه ─────────

router.get("/api/coverage/my-tasks", requireAuth, async (req, res) => {
  try {
    noStore(res);
    res.json({ tasks: await listMyTasks(userIdOf(req)) });
  } catch (error) {
    fail(res, error, "my tasks");
  }
});

router.get("/api/coverage/load", canAssign, async (req, res) => {
  try {
    noStore(res);
    const { from } = rangeParams(req.query as Record<string, unknown>, 7);
    res.json(await getLoad(from, 7));
  } catch (error) {
    fail(res, error, "load");
  }
});

router.get("/api/coverage/assignees", canAssign, async (_req, res) => {
  try {
    noStore(res);
    res.json({ users: await listAssignableUsers() });
  } catch (error) {
    fail(res, error, "assignees");
  }
});

// ───────── زوايا من الأرشيف (الأيام العالمية) ─────────

router.get("/api/coverage/angles", canView, async (req, res) => {
  try {
    noStore(res);
    const { kind, id, date } = occasionParams(req.query as Record<string, unknown>);
    if (kind !== "world_day") throw new CoverageError("الزوايا للأيام العالمية؛ لمناسبات التقويم «مسودات الذكاء الاصطناعي» في صفحة المناسبة");
    const day = await storage.getWorldDayById(id);
    if (!day) throw new CoverageError("اليوم العالمي غير موجود", 404);
    const [archive, angles] = await Promise.all([findArchiveCoverage(day, date), listAngles(id, date)]);
    res.json({ archive, angles });
  } catch (error) {
    fail(res, error, "angles");
  }
});

router.post("/api/coverage/angles/generate", requirePermission("calendar:generate_ai"), async (req, res) => {
  try {
    const { kind, id, date } = occasionParams(req.body ?? {});
    if (kind !== "world_day") throw new CoverageError("الزوايا للأيام العالمية فقط");
    res.json(await generateAngles(id, date, userIdOf(req)));
  } catch (error) {
    fail(res, error, "generate angles");
  }
});

// ───────── الاشتراك في التقويم ─────────

function feedOptions(body: Record<string, unknown>) {
  return {
    includeWorldDays: body.includeWorldDays !== false,
    includeEvents: body.includeEvents !== false,
    includeMyTasks: body.includeMyTasks === true,
  };
}

router.get("/api/calendar-feed", canView, async (req, res) => {
  try {
    noStore(res);
    res.json({ feed: await getActiveFeed(userIdOf(req)) });
  } catch (error) {
    fail(res, error, "feed get");
  }
});

/** رابط جديد. الرمز يُعرض مرة واحدة فقط (لا يُحفظ إلا بصمته). */
router.post("/api/calendar-feed", canView, async (req, res) => {
  try {
    noStore(res);
    const { token, feed } = await createFeed(userIdOf(req), feedOptions(req.body ?? {}));
    res.status(201).json({ token, feed });
  } catch (error) {
    fail(res, error, "feed create");
  }
});

router.patch("/api/calendar-feed", canView, async (req, res) => {
  try {
    noStore(res);
    res.json({ feed: await updateFeedOptions(userIdOf(req), req.body ?? {}) });
  } catch (error) {
    fail(res, error, "feed update");
  }
});

router.delete("/api/calendar-feed", canView, async (req, res) => {
  try {
    await revokeFeeds(userIdOf(req));
    res.json({ ok: true });
  } catch (error) {
    fail(res, error, "feed revoke");
  }
});

/** الملف نفسه (بلا جلسة): تطلبه تطبيقات التقويم بالرمز السري. */
router.get("/api/calendar-feed/:token.ics", async (req, res) => {
  try {
    const ics = await buildFeedForToken(req.params.token);
    res.set("Cache-Control", "private, no-store");
    res.set("X-Robots-Tag", "noindex");
    if (!ics) return res.status(404).type("text/plain").send("Not found");
    res.type("text/calendar; charset=utf-8").set("Content-Disposition", 'inline; filename="sabq-calendar.ics"').send(ics);
  } catch (error) {
    console.error("[Coverage] feed build:", error);
    res.status(500).type("text/plain").send("Error");
  }
});

export default router;
