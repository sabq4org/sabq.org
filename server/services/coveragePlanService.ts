/**
 * خطط التغطية في «تقويم سبق» (المرحلة 3): قاعدة البيانات.
 *
 * المناسبة = يوم عالمي (موعده محسوب من world_days بالميلادي أو الهجري) أو مناسبة في calendar_events.
 * الخطة = موعد واحد لمناسبة في يوم بعينه (coverage_plans)، ومهامها في coverage_tasks.
 * migration: migrations/20261128_calendar_coverage_plans.sql
 */
import { and, asc, eq, gte, inArray, lte, ne, notInArray, or, sql } from "drizzle-orm";
import { db } from "../db";
import {
  articles,
  calendarEvents,
  coveragePlans,
  coverageTasks,
  roles,
  userRoles,
  users,
  type CoveragePlan,
  type CoverageTask,
} from "@shared/schema";
import {
  addDays,
  daysBetween,
  occurrencesInRange,
  riyadhEndOfDay,
  riyadhStartOfDay,
  riyadhYmd,
  toYmd,
  worldDayOccasionInput,
  ymdToIso,
  type Ymd,
} from "@shared/occasionDates";
import {
  COVERAGE_ASSIGNABLE_ROLES,
  buildLoadGrid,
  coverageTemplate,
  defaultDueDate,
  planReadiness,
  type CoverageTaskStatus,
  type CoverageTaskType,
  type OccasionKind,
  type PlanReadiness,
} from "@shared/coveragePlan";
import { storage } from "../storage";
import { worldDaysInRange } from "./worldDayOccurrences";

export class CoverageError extends Error {
  constructor(message: string, readonly httpStatus = 400) {
    super(message);
  }
}

export interface Occasion {
  kind: OccasionKind;
  id: string;
  title: string;
  /** YYYY-MM-DD بتوقيت الرياض. */
  date: string;
  /** للأيام العالمية: international/national/religious. للمناسبات: GLOBAL/NATIONAL/INTERNAL. */
  category: string;
  importance: number | null;
}

// ───────── المناسبات ─────────

async function calendarEventsInRange(from: Ymd, to: Ymd) {
  return db
    .select({
      id: calendarEvents.id,
      title: calendarEvents.title,
      type: calendarEvents.type,
      importance: calendarEvents.importance,
      dateStart: calendarEvents.dateStart,
    })
    .from(calendarEvents)
    .where(and(gte(calendarEvents.dateStart, riyadhStartOfDay(from)), lte(calendarEvents.dateStart, riyadhEndOfDay(to))))
    .orderBy(asc(calendarEvents.dateStart))
    .limit(500);
}

/** المناسبات التي تبدأ في النطاق: الأيام العالمية النشطة ومناسبات التقويم. */
export async function listOccasionsInRange(from: Ymd, to: Ymd): Promise<Occasion[]> {
  const [allDays, events] = await Promise.all([
    storage.getAllWorldDays({ isActive: true }),
    calendarEventsInRange(from, to),
  ]);
  const out: Occasion[] = worldDaysInRange(allDays, from, to).map((d) => ({
    kind: "world_day",
    id: d.id,
    title: d.nameAr,
    date: d.date,
    category: d.category,
    importance: null,
  }));
  for (const e of events) {
    const ymd = toYmd(e.dateStart);
    if (!ymd) continue;
    out.push({ kind: "calendar_event", id: e.id, title: e.title, date: ymdToIso(ymd), category: e.type, importance: e.importance });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "ar"));
}

/** يتحقق أن المناسبة موجودة وأن التاريخ موعد فعلي لها، ويعيد اسمها. */
export async function resolveOccasion(kind: OccasionKind, id: string, date: Ymd): Promise<Occasion> {
  if (kind === "world_day") {
    const day = await storage.getWorldDayById(id);
    if (!day) throw new CoverageError("اليوم العالمي غير موجود", 404);
    const hits = occurrencesInRange(worldDayOccasionInput(day), date, date);
    if (hits.length === 0) throw new CoverageError("هذا التاريخ ليس موعدًا لهذا اليوم العالمي");
    return { kind, id, title: day.nameAr, date: ymdToIso(date), category: day.category, importance: null };
  }
  const [event] = await db
    .select({ id: calendarEvents.id, title: calendarEvents.title, type: calendarEvents.type, importance: calendarEvents.importance, dateStart: calendarEvents.dateStart })
    .from(calendarEvents)
    .where(eq(calendarEvents.id, id))
    .limit(1);
  if (!event) throw new CoverageError("المناسبة غير موجودة", 404);
  const start = toYmd(event.dateStart);
  if (!start || ymdToIso(start) !== ymdToIso(date)) throw new CoverageError("هذا التاريخ ليس موعد المناسبة");
  return { kind, id, title: event.title, date: ymdToIso(date), category: event.type, importance: event.importance };
}

// ───────── الخطط والمهام ─────────

async function findPlan(kind: OccasionKind, id: string, date: string): Promise<CoveragePlan | undefined> {
  const [plan] = await db
    .select()
    .from(coveragePlans)
    .where(and(eq(coveragePlans.occasionKind, kind), eq(coveragePlans.occasionId, id), eq(coveragePlans.occurrenceDate, date)))
    .limit(1);
  return plan;
}

export async function ensurePlan(kind: OccasionKind, id: string, date: Ymd, userId: string | null): Promise<CoveragePlan> {
  const iso = ymdToIso(date);
  const existing = await findPlan(kind, id, iso);
  if (existing) return existing;
  const occasion = await resolveOccasion(kind, id, date);
  await db
    .insert(coveragePlans)
    .values({ occasionKind: kind, occasionId: id, occurrenceDate: iso, occasionTitle: occasion.title, createdBy: userId })
    .onConflictDoNothing();
  const plan = await findPlan(kind, id, iso);
  if (!plan) throw new CoverageError("تعذّر إنشاء الخطة", 500);
  return plan;
}

function displayName(first: string | null, last: string | null): string {
  return [first, last].filter(Boolean).join(" ").trim() || "زميل";
}

export interface CoverageTaskView extends CoverageTask {
  assigneeName: string | null;
  articleTitle: string | null;
}

async function tasksWithNames(where: ReturnType<typeof and>): Promise<CoverageTaskView[]> {
  const rows = await db
    .select({
      task: coverageTasks,
      firstName: users.firstName,
      lastName: users.lastName,
      articleTitle: articles.title,
    })
    .from(coverageTasks)
    .leftJoin(users, eq(users.id, coverageTasks.assigneeId))
    .leftJoin(articles, eq(articles.id, coverageTasks.articleId))
    .where(where)
    .orderBy(asc(coverageTasks.dueDate), asc(coverageTasks.createdAt));
  return rows.map((r) => ({
    ...r.task,
    assigneeName: r.task.assigneeId ? displayName(r.firstName, r.lastName) : null,
    articleTitle: r.articleTitle ?? null,
  }));
}

export async function getPlanDetail(kind: OccasionKind, id: string, date: Ymd, now = new Date()) {
  const occasion = await resolveOccasion(kind, id, date);
  const plan = await findPlan(kind, id, occasion.date);
  const tasks = plan ? await tasksWithNames(and(eq(coverageTasks.planId, plan.id))) : [];
  const today = riyadhYmd(now);
  return {
    occasion,
    plan: plan ?? null,
    tasks,
    readiness: planReadiness(tasks, { skipped: plan?.skipped, today }),
    daysUntil: daysBetween(today, date),
  };
}

export interface TaskInput {
  title?: unknown;
  taskType?: unknown;
  assigneeId?: unknown;
  dueDate?: unknown;
  status?: unknown;
  articleId?: unknown;
  notes?: unknown;
}

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const v = value.replace(/\s+/g, " ").trim();
  return v ? v.slice(0, max) : null;
}

async function assertAssignable(userId: string): Promise<void> {
  const ok = await listAssignableUsers({ ids: [userId] });
  if (ok.length === 0) throw new CoverageError("لا يمكن إسناد المهمة لهذا الحساب");
}

export async function createTask(
  plan: CoveragePlan,
  input: TaskInput & { taskType: CoverageTaskType },
  userId: string,
  now = new Date(),
): Promise<CoverageTask> {
  const title = cleanText(input.title, 300);
  if (!title) throw new CoverageError("عنوان المهمة مطلوب");
  const occurrence = toYmd(plan.occurrenceDate)!;
  const due = typeof input.dueDate === "string" && toYmd(input.dueDate)
    ? toYmd(input.dueDate)!
    : defaultDueDate(occurrence, input.taskType, riyadhYmd(now));
  const assigneeId = typeof input.assigneeId === "string" && input.assigneeId ? input.assigneeId : null;
  if (assigneeId) await assertAssignable(assigneeId);
  const [task] = await db
    .insert(coverageTasks)
    .values({
      planId: plan.id,
      title,
      taskType: input.taskType,
      assigneeId,
      dueDate: ymdToIso(due),
      notes: cleanText(input.notes, 1000),
      createdBy: userId,
    })
    .returning();
  if (plan.skipped) await db.update(coveragePlans).set({ skipped: false, updatedAt: new Date() }).where(eq(coveragePlans.id, plan.id));
  return task;
}

export async function applyTemplate(plan: CoveragePlan, userId: string, now = new Date()): Promise<CoverageTask[]> {
  const existing = await db.select({ taskType: coverageTasks.taskType }).from(coverageTasks).where(eq(coverageTasks.planId, plan.id));
  const have = new Set(existing.map((t) => t.taskType));
  const created: CoverageTask[] = [];
  for (const item of coverageTemplate(plan.occasionTitle)) {
    if (have.has(item.taskType)) continue;
    created.push(await createTask(plan, { title: item.title, taskType: item.taskType }, userId, now));
  }
  return created;
}

export async function getTask(taskId: string) {
  const [row] = await db
    .select({ task: coverageTasks, plan: coveragePlans })
    .from(coverageTasks)
    .innerJoin(coveragePlans, eq(coveragePlans.id, coverageTasks.planId))
    .where(eq(coverageTasks.id, taskId))
    .limit(1);
  return row;
}

/**
 * تحديث مهمة. صاحب صلاحية التعيين يغيّر كل شيء؛ المكلَّف بالمهمة يغيّر حالتها وربط المادة فقط.
 */
export async function updateTask(
  taskId: string,
  input: TaskInput,
  actor: { userId: string; canManage: boolean },
): Promise<CoverageTask> {
  const row = await getTask(taskId);
  if (!row) throw new CoverageError("المهمة غير موجودة", 404);
  const isAssignee = row.task.assigneeId === actor.userId;
  if (!actor.canManage && !isAssignee) throw new CoverageError("غير مصرح لك بتعديل هذه المهمة", 403);

  const patch: Partial<typeof coverageTasks.$inferInsert> = { updatedAt: new Date() };
  if (input.status !== undefined) {
    if (typeof input.status !== "string" || !["planned", "in_progress", "done", "cancelled"].includes(input.status)) {
      throw new CoverageError("حالة غير صحيحة");
    }
    patch.status = input.status as CoverageTaskStatus;
    patch.completedAt = input.status === "done" ? new Date() : null;
  }
  if (input.articleId !== undefined) {
    if (input.articleId === null || input.articleId === "") patch.articleId = null;
    else if (typeof input.articleId === "string") {
      const [a] = await db.select({ id: articles.id }).from(articles).where(eq(articles.id, input.articleId)).limit(1);
      if (!a) throw new CoverageError("المادة غير موجودة");
      patch.articleId = a.id;
    }
  }
  const managerOnly = ["title", "taskType", "assigneeId", "dueDate", "notes"] as const;
  if (managerOnly.some((k) => input[k] !== undefined) && !actor.canManage) {
    throw new CoverageError("تغيير المهمة أو مسؤولها لمن يملك صلاحية تعيين المهام", 403);
  }
  if (input.title !== undefined) {
    const title = cleanText(input.title, 300);
    if (!title) throw new CoverageError("عنوان المهمة مطلوب");
    patch.title = title;
  }
  if (input.taskType !== undefined) {
    if (typeof input.taskType !== "string" || !["report", "infographic", "opinion", "social", "feature", "video", "other"].includes(input.taskType)) {
      throw new CoverageError("نوع المهمة غير صحيح");
    }
    patch.taskType = input.taskType;
  }
  if (input.assigneeId !== undefined) {
    const next = typeof input.assigneeId === "string" && input.assigneeId ? input.assigneeId : null;
    if (next) await assertAssignable(next);
    patch.assigneeId = next;
    // مسؤول جديد يستحق تذكيراته من جديد.
    if (next !== row.task.assigneeId) patch.remindersSent = {};
  }
  if (input.dueDate !== undefined) {
    const due = typeof input.dueDate === "string" ? toYmd(input.dueDate) : null;
    if (!due) throw new CoverageError("موعد التسليم غير صحيح");
    patch.dueDate = ymdToIso(due);
  }
  if (input.notes !== undefined) patch.notes = cleanText(input.notes, 1000);

  const [updated] = await db.update(coverageTasks).set(patch).where(eq(coverageTasks.id, taskId)).returning();
  return updated;
}

export async function deleteTask(taskId: string): Promise<void> {
  const row = await getTask(taskId);
  if (!row) throw new CoverageError("المهمة غير موجودة", 404);
  await db.delete(coverageTasks).where(eq(coverageTasks.id, taskId));
}

export async function setPlanSkipped(plan: CoveragePlan, skipped: boolean): Promise<CoveragePlan> {
  const [updated] = await db
    .update(coveragePlans)
    .set({ skipped, updatedAt: new Date() })
    .where(eq(coveragePlans.id, plan.id))
    .returning();
  return updated;
}

// ───────── الرادار ─────────

export interface RadarItem extends Occasion {
  planId: string | null;
  readiness: PlanReadiness;
}

function occasionKey(kind: string, id: string, date: string) {
  return `${kind}:${id}:${date}`;
}

async function plansForOccasions(occasions: Occasion[]) {
  if (occasions.length === 0) return { plans: new Map<string, CoveragePlan>(), tasksByPlan: new Map<string, CoverageTask[]>() };
  const dates = [...new Set(occasions.map((o) => o.date))];
  const planRows = await db.select().from(coveragePlans).where(inArray(coveragePlans.occurrenceDate, dates));
  const plans = new Map(planRows.map((p) => [occasionKey(p.occasionKind, p.occasionId, String(p.occurrenceDate)), p]));
  const tasksByPlan = new Map<string, CoverageTask[]>();
  if (planRows.length > 0) {
    const taskRows = await db.select().from(coverageTasks).where(inArray(coverageTasks.planId, planRows.map((p) => p.id)));
    for (const t of taskRows) {
      const list = tasksByPlan.get(t.planId) ?? [];
      list.push(t);
      tasksByPlan.set(t.planId, list);
    }
  }
  return { plans, tasksByPlan };
}

export async function getRadar(from: Ymd, to: Ymd, now = new Date()): Promise<RadarItem[]> {
  const occasions = await listOccasionsInRange(from, to);
  const { plans, tasksByPlan } = await plansForOccasions(occasions);
  const today = riyadhYmd(now);
  return occasions.map((o) => {
    const plan = plans.get(occasionKey(o.kind, o.id, o.date));
    return {
      ...o,
      planId: plan?.id ?? null,
      readiness: planReadiness(plan ? tasksByPlan.get(plan.id) ?? [] : [], { skipped: plan?.skipped, today }),
    };
  });
}

// ───────── مهامي وضغط الغرفة ─────────

export async function listMyTasks(userId: string, now = new Date()) {
  const today = riyadhYmd(now);
  const since = ymdToIso(addDays(today, -7));
  const rows = await db
    .select({ task: coverageTasks, plan: coveragePlans })
    .from(coverageTasks)
    .innerJoin(coveragePlans, eq(coveragePlans.id, coverageTasks.planId))
    .where(
      and(
        eq(coverageTasks.assigneeId, userId),
        ne(coverageTasks.status, "cancelled"),
        // القادم كله، وما أُنجز أو تأخر في الأسبوع الماضي.
        or(gte(coveragePlans.occurrenceDate, ymdToIso(today)), gte(coverageTasks.dueDate, since)),
      ),
    )
    .orderBy(asc(coveragePlans.occurrenceDate), asc(coverageTasks.dueDate))
    .limit(200);
  return rows.map((r) => ({
    ...r.task,
    occasionKind: r.plan.occasionKind,
    occasionId: r.plan.occasionId,
    occasionTitle: r.plan.occasionTitle,
    occurrenceDate: String(r.plan.occurrenceDate),
  }));
}

export async function getLoad(from: Ymd, dayCount: number, now = new Date()) {
  const to = addDays(from, dayCount - 1);
  const [taskRows, occasions] = await Promise.all([
    db
      .select({ assigneeId: coverageTasks.assigneeId, dueDate: coverageTasks.dueDate, status: coverageTasks.status })
      .from(coverageTasks)
      .where(and(gte(coverageTasks.dueDate, ymdToIso(from)), lte(coverageTasks.dueDate, ymdToIso(to)))),
    getRadar(from, to, now),
  ]);
  const grid = buildLoadGrid(taskRows.map((t) => ({ ...t, dueDate: String(t.dueDate) })), from, dayCount);
  const ids = grid.rows.map((r) => r.assigneeId).filter((x): x is string => !!x);
  const people = ids.length
    ? await db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, role: users.role }).from(users).where(inArray(users.id, ids))
    : [];
  const byId = new Map(people.map((p) => [p.id, p]));
  return {
    ...grid,
    rows: grid.rows.map((r) => {
      const p = r.assigneeId ? byId.get(r.assigneeId) : undefined;
      return { ...r, name: r.assigneeId ? displayName(p?.firstName ?? null, p?.lastName ?? null) : null, role: p?.role ?? null };
    }),
    occasions: occasions.map((o) => ({ kind: o.kind, id: o.id, title: o.title, date: o.date, state: o.readiness.state })),
  };
}

// ───────── من يُسند إليه ─────────

export async function listAssignableUsers(opts: { ids?: string[] } = {}) {
  const roleNames = [...COVERAGE_ASSIGNABLE_ROLES] as string[];
  const rbacIds = db
    .select({ userId: userRoles.userId })
    .from(userRoles)
    .innerJoin(roles, eq(roles.id, userRoles.roleId))
    .where(inArray(roles.name, roleNames));
  const conditions = [eq(users.status, "active"), or(inArray(users.role, roleNames), inArray(users.id, rbacIds))];
  if (opts.ids) conditions.push(inArray(users.id, opts.ids));
  const rows = await db
    .select({ id: users.id, firstName: users.firstName, lastName: users.lastName, role: users.role, profileImageUrl: users.profileImageUrl })
    .from(users)
    .where(and(...conditions))
    .limit(500);
  return rows
    .map((r) => ({ id: r.id, name: displayName(r.firstName, r.lastName), role: r.role, profileImageUrl: r.profileImageUrl }))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

// ───────── للتذكيرات ─────────

/** مهام لم تُنجز ومناسباتها بين الغد وبعد 7 أيام. */
export async function listOpenTasksForReminders(today: Ymd) {
  return db
    .select({ task: coverageTasks, plan: coveragePlans })
    .from(coverageTasks)
    .innerJoin(coveragePlans, eq(coveragePlans.id, coverageTasks.planId))
    .where(
      and(
        gte(coveragePlans.occurrenceDate, ymdToIso(addDays(today, 1))),
        lte(coveragePlans.occurrenceDate, ymdToIso(addDays(today, 7))),
        notInArray(coverageTasks.status, ["done", "cancelled"]),
        sql`${coverageTasks.assigneeId} is not null`,
        eq(coveragePlans.skipped, false),
      ),
    );
}

export async function markReminderSent(taskId: string, key: string, at: Date): Promise<void> {
  await db
    .update(coverageTasks)
    .set({ remindersSent: sql`${coverageTasks.remindersSent} || ${JSON.stringify({ [key]: at.toISOString() })}::jsonb` })
    .where(eq(coverageTasks.id, taskId));
}

/**
 * مناسبات خلال 7 أيام بلا خطة (لا مهام غير ملغاة، وليست «بلا تغطية»)، ولم يُنبَّه عنها بعد.
 * مناسبات التقويم الداخلية (اجتماعات الغرفة) لا تحتاج خطة تغطية.
 */
export async function listOccasionsMissingPlan(today: Ymd): Promise<Occasion[]> {
  const radar = await getRadar(today, addDays(today, 7));
  const candidates = radar.filter(
    (o) => o.readiness.state === "none" && !(o.kind === "calendar_event" && o.category === "INTERNAL"),
  );
  if (candidates.length === 0) return [];
  const planIds = candidates.map((o) => o.planId).filter((x): x is string => !!x);
  const alerted = planIds.length
    ? new Set(
        (await db.select({ id: coveragePlans.id }).from(coveragePlans).where(and(inArray(coveragePlans.id, planIds), sql`${coveragePlans.noPlanAlertedAt} is not null`))).map((r) => r.id),
      )
    : new Set<string>();
  return candidates.filter((o) => !o.planId || !alerted.has(o.planId));
}

export async function markNoPlanAlerted(occasion: Occasion, at: Date): Promise<void> {
  const date = toYmd(occasion.date)!;
  const plan = await ensurePlan(occasion.kind, occasion.id, date, null);
  await db.update(coveragePlans).set({ noPlanAlertedAt: at }).where(eq(coveragePlans.id, plan.id));
}

/** مدير المحتوى؛ وإن لم يوجد حساب بهذا الدور فمديرو النظام. */
export async function listNoPlanAlertRecipients(): Promise<string[]> {
  const find = async (names: string[]) => {
    const rbacIds = db
      .select({ userId: userRoles.userId })
      .from(userRoles)
      .innerJoin(roles, eq(roles.id, userRoles.roleId))
      .where(inArray(roles.name, names));
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.status, "active"), or(inArray(users.role, names), inArray(users.id, rbacIds))))
      .limit(50);
    return rows.map((r) => r.id);
  };
  const managers = await find(["content_manager"]);
  return managers.length > 0 ? managers : find(["system_admin", "admin"]);
}
