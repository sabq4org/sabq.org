// «التقرير الشهري» لمدير المحتوى: يحسب أرقام الشهر من سجلات غرفة المناوبة ويحفظها
// في content_duty_monthly_reports. المنطق الخالص والتعريفات في shared/contentDutyMonthlyReport.ts.
// الحساب يدوي بزر من المسؤول (لا وظيفة مجدولة)، ويُعاد على المسودات فقط: المعتمد لا يتغير.
import { and, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { db } from "../../db";
import {
  articleEditRequests,
  articleVersions,
  articles,
  categories,
  contentDutyMonthlyReports,
  dutyChatMessages,
  smartEditRuns,
  staffActivityMinutes,
  users,
} from "@shared/schema";
import {
  addDays,
  initialOf,
  minuteLabel,
  respondedAtOf,
  riyadhClock,
  riyadhDateKey,
  riyadhMidnight,
  riyadhWeekday,
  workCountFrom,
  type DutyOccurrence,
  type ShiftReport,
} from "@shared/contentDuty";
import {
  MONTHLY_EARLY_LEAVE_MIN,
  MONTHLY_AI_SYSTEM,
  aiPromptPayload,
  buildRuleNotes,
  dayStatus,
  medianOf,
  monthRange,
  pct,
  previousMonth,
  round1,
  teamMedians,
  type MonthlyComparable,
  type MonthlyDay,
  type MonthlyReportMetrics,
} from "@shared/contentDutyMonthlyReport";
import { retainedPct } from "@shared/smartEditRuns";
import { ContentDutyNotReadyError, displayName, getThresholds, listActiveShifts, listExceptions } from "./dutyRosterStore";
import { countsForDuty, loadDutyData, loadRoster, reportFor, trackingSince } from "./dutyMetricsService";
import { completeEditorText } from "../../ai/editorGatewayText";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export class MonthlyReportInputError extends Error {}

function rethrow(error: unknown): never {
  const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
  if (code === "42P01" || code === "42501") throw new ContentDutyNotReadyError();
  throw error;
}

interface ShiftFacts {
  occ: DutyOccurrence;
  countFrom: number;
  report: ShiftReport;
  tracked: boolean;
  future: boolean;
  direct: Array<{ articleId: string; at: number }>;
  scheduledIds: string[];
  editedIds: string[];
  saves: number;
  unpublished: number;
  decisions: Array<{ key: string; minutes: number }>;
  siteCount: number;
}

interface UserMonth {
  userId: string;
  facts: ShiftFacts[];
}

// ---------- الحساب ----------

async function sitePublishTimes(from: number, to: number): Promise<number[]> {
  const rows = await db
    .select({ at: articles.publishedAt })
    .from(articles)
    .where(and(countsForDuty, eq(articles.status, "published"), gte(articles.publishedAt, new Date(from)), lt(articles.publishedAt, new Date(to))));
  return rows.flatMap((r) => (r.at ? [new Date(r.at).getTime()] : [])).sort((a, b) => a - b);
}

function countBetween(sorted: readonly number[], from: number, to: number): number {
  const lower = (x: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return lower(to) - lower(from);
}

/** يحسب حقائق كل وردية في الشهر، يومًا بيوم (تحميل واحد لكل يوم لكل المناوبين فيه). */
async function collectShiftFacts(occurrences: DutyOccurrence[], all: DutyOccurrence[], now: number, since: number): Promise<Map<string, UserMonth>> {
  const thresholds = await getThresholds();
  const byUser = new Map<string, UserMonth>();
  const byDate = new Map<string, DutyOccurrence[]>();
  for (const o of occurrences) {
    const list = byDate.get(o.dutyDate) ?? [];
    list.push(o);
    byDate.set(o.dutyDate, list);
  }
  const monthFrom = Math.min(...occurrences.map((o) => workCountFrom(o, all)));
  const monthTo = Math.max(...occurrences.map((o) => o.end));
  const site = await sitePublishTimes(monthFrom, Math.min(monthTo, now));

  for (const [, dayOccs] of Array.from(byDate.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    const past = dayOccs.filter((o) => o.start < now);
    for (const o of dayOccs.filter((x) => x.start >= now)) {
      const um = byUser.get(o.userId) ?? { userId: o.userId, facts: [] };
      byUser.set(o.userId, um);
      // وردية قادمة: تدخل في التقويم وساعات الجدول فقط.
      um.facts.push({
        occ: o, countFrom: o.start, report: null as unknown as ShiftReport, tracked: false, future: true,
        direct: [], scheduledIds: [], editedIds: [], saves: 0, unpublished: 0, decisions: [], siteCount: 0,
      });
    }
    if (past.length === 0) continue;
    const from = Math.min(...past.map((o) => workCountFrom(o, all)));
    const to = Math.min(now, Math.max(...past.map((o) => o.end))) + MINUTE;
    const data = await loadDutyData(from, to, past.map((o) => o.userId), now);
    for (const o of past) {
      const countFrom = workCountFrom(o, all);
      const until = Math.min(o.end, now);
      const inWin = (t: number) => t >= countFrom && t < until;
      const report = reportFor(o, data, now, thresholds, all, since);
      const own = (data.ownVersions.get(o.userId) ?? []).filter((v) => inWin(v.at));
      const inferredIds = new Set((data.inferredPublishes.get(o.userId) ?? []).filter((v) => inWin(v.at)).map((v) => v.articleId));
      const firstPublish = new Map<string, number>();
      const directIds = new Set<string>();
      for (const v of own.filter((x) => x.action === "published").sort((a, b) => a.at - b.at)) {
        if (!firstPublish.has(v.articleId)) firstPublish.set(v.articleId, v.at);
      }
      // مادة لها نشر مسجّل باسمه (لا مستنتج فقط) تُعدّ نشرًا مباشرًا.
      const inferredAt = new Set((data.inferredPublishes.get(o.userId) ?? []).map((v) => `${v.articleId}:${v.at}`));
      for (const v of own) if (v.action === "published" && !inferredAt.has(`${v.articleId}:${v.at}`)) directIds.add(v.articleId);
      const direct = Array.from(directIds).map((id) => ({ articleId: id, at: firstPublish.get(id) as number }));
      const scheduledIds = Array.from(inferredIds).filter((id) => !directIds.has(id));
      const edits = own.filter((v) => v.action !== "published" && v.action !== "unpublished" && v.action !== "archived");
      const decisions = data.items
        .filter((i) => {
          const at = respondedAtOf(i);
          return i.decidedBy === o.userId && at !== null && inWin(at);
        })
        .map((i) => ({ key: `${i.articleId}:${i.decidedAt ?? ""}`, minutes: Math.max(0, Math.round(((respondedAtOf(i) as number) - i.waitingSince) / MINUTE)) }));
      const um = byUser.get(o.userId) ?? { userId: o.userId, facts: [] };
      byUser.set(o.userId, um);
      um.facts.push({
        occ: o,
        countFrom,
        report,
        tracked: o.start >= since,
        future: false,
        direct,
        scheduledIds,
        editedIds: Array.from(new Set(edits.map((v) => v.articleId))),
        saves: edits.length,
        unpublished: own.filter((v) => v.action === "unpublished").length,
        decisions,
        siteCount: countBetween(site, countFrom, until),
      });
    }
  }
  return byUser;
}

interface UserExtras {
  name: string;
  jobTitle: string | null;
  avatarUrl: string | null;
  actionMinutes: number[];
  editRequests: number;
  editRequestsWithinHour: number;
  opinionReviews: number;
  smartEditRuns: number;
  smartRetained: number[];
  chatReadMins: number[];
  acksAsked: number;
  acksDone: number;
}

async function loadExtras(userIds: string[], from: number, to: number): Promise<Map<string, UserExtras>> {
  const out = new Map<string, UserExtras>();
  if (userIds.length === 0) return out;
  const f = new Date(from);
  const t = new Date(to);
  const [people, minutes, requests, reviews, runs, chats] = await Promise.all([
    db.select({ id: users.id, firstName: users.firstName, lastName: users.lastName, jobTitle: users.jobTitle, avatar: users.profileImageUrl })
      .from(users).where(inArray(users.id, userIds)),
    db.select({ userId: staffActivityMinutes.userId, minute: staffActivityMinutes.minute })
      .from(staffActivityMinutes)
      .where(and(inArray(staffActivityMinutes.userId, userIds), eq(staffActivityMinutes.kind, "action"), gte(staffActivityMinutes.minute, f), lt(staffActivityMinutes.minute, t))),
    db.select({ by: articleEditRequests.decidedBy, createdAt: articleEditRequests.createdAt, decidedAt: articleEditRequests.decidedAt })
      .from(articleEditRequests)
      .innerJoin(articles, eq(articles.id, articleEditRequests.articleId))
      .where(and(countsForDuty, inArray(articleEditRequests.decidedBy, userIds), inArray(articleEditRequests.status, ["approved", "rejected"]), gte(articleEditRequests.decidedAt, f), lt(articleEditRequests.decidedAt, t))),
    db.select({ by: articles.reviewedBy, n: sql<number>`count(*)::int` })
      .from(articles)
      .where(and(eq(articles.articleType, "opinion"), inArray(articles.reviewedBy, userIds), gte(articles.reviewedAt, f), lt(articles.reviewedAt, t)))
      .groupBy(articles.reviewedBy),
    db.select({ userId: smartEditRuns.userId, adoption: smartEditRuns.adoption })
      .from(smartEditRuns)
      .leftJoin(articles, eq(articles.id, smartEditRuns.articleId))
      .where(and(countsForDuty, inArray(smartEditRuns.userId, userIds), eq(smartEditRuns.status, "success"), gte(smartEditRuns.createdAt, f), lt(smartEditRuns.createdAt, t)))
      .catch(() => [] as Array<{ userId: string | null; adoption: unknown }>),
    db.select({ to: dutyChatMessages.recipientId, kind: dutyChatMessages.kind, createdAt: dutyChatMessages.createdAt, readAt: dutyChatMessages.readAt, ackedAt: dutyChatMessages.ackedAt })
      .from(dutyChatMessages)
      .where(and(inArray(dutyChatMessages.recipientId, userIds), ne(dutyChatMessages.senderId, dutyChatMessages.recipientId), gte(dutyChatMessages.createdAt, f), lt(dutyChatMessages.createdAt, t)))
      .catch(() => [] as Array<{ to: string; kind: string; createdAt: Date; readAt: Date | null; ackedAt: Date | null }>),
  ]);
  for (const p of people) {
    out.set(p.id, {
      name: displayName(p),
      jobTitle: p.jobTitle?.trim() || null,
      avatarUrl: p.avatar?.trim() || null,
      actionMinutes: [],
      editRequests: 0,
      editRequestsWithinHour: 0,
      opinionReviews: 0,
      smartEditRuns: 0,
      smartRetained: [],
      chatReadMins: [],
      acksAsked: 0,
      acksDone: 0,
    });
  }
  for (const m of minutes) out.get(m.userId)?.actionMinutes.push(new Date(m.minute).getTime());
  for (const r of requests) {
    const e = r.by ? out.get(r.by) : undefined;
    if (!e || !r.decidedAt) continue;
    e.editRequests++;
    if (new Date(r.decidedAt).getTime() - new Date(r.createdAt).getTime() <= HOUR) e.editRequestsWithinHour++;
  }
  for (const r of reviews) if (r.by && out.get(r.by)) (out.get(r.by) as UserExtras).opinionReviews = Number(r.n) || 0;
  for (const r of runs) {
    const e = r.userId ? out.get(r.userId) : undefined;
    if (!e) continue;
    e.smartEditRuns++;
    const kept = retainedPct(r.adoption as Parameters<typeof retainedPct>[0]);
    if (typeof kept === "number") e.smartRetained.push(kept);
  }
  for (const c of chats) {
    const e = out.get(c.to);
    if (!e) continue;
    if (c.readAt) e.chatReadMins.push(Math.max(0, Math.round((new Date(c.readAt).getTime() - new Date(c.createdAt).getTime()) / MINUTE)));
    if (c.kind === "alert") {
      e.acksAsked++;
      if (c.ackedAt) e.acksDone++;
    }
  }
  return out;
}

async function loadPublishedDetails(ids: string[]) {
  if (ids.length === 0) return new Map<string, { title: string; views: number; category: string | null }>();
  const rows: Array<{ id: string; title: string; views: number; category: string | null }> = [];
  for (let i = 0; i < ids.length; i += 1000) {
    const chunk = ids.slice(i, i + 1000);
    rows.push(...await db
      .select({ id: articles.id, title: articles.title, views: articles.views, category: categories.nameAr })
      .from(articles)
      .leftJoin(categories, eq(categories.id, articles.categoryId))
      .where(inArray(articles.id, chunk)));
  }
  return new Map(rows.map((r) => [r.id, { title: r.title, views: Number(r.views) || 0, category: r.category }]));
}

function dominantShift(shifts: Array<{ userId: string; startMinute: number; endMinute: number; days: number[] }>, userId: string) {
  const own = shifts.filter((s) => s.userId === userId).sort((a, b) => b.days.length - a.days.length);
  return own[0] ?? null;
}

/** مفتاح الوردية الأصلية: الجزء الثاني بعد التغطية الجزئية يحمل «~2» في مفتاحه. */
function shiftKeyOf(f: { occ: { key: string } }): string {
  return f.occ.key.replace("~2:", ":");
}

function shiftCount(list: { occ: { key: string } }[]): number {
  return new Set(list.map(shiftKeyOf)).size;
}

/** جزء واحد لكل وردية أصلية: الأول (للبداية) أو الأخير (للمغادرة). */
function edgeSegments<T extends { occ: { key: string; start: number } }>(list: T[], edge: "first" | "last"): T[] {
  const picked = new Map<string, T>();
  for (const f of list) {
    const k = shiftKeyOf(f);
    const cur = picked.get(k);
    if (!cur || (edge === "first" ? f.occ.start < cur.occ.start : f.occ.start > cur.occ.start)) picked.set(k, f);
  }
  return Array.from(picked.values()).sort((a, b) => a.occ.start - b.occ.start);
}

export async function computeMonthlyMetrics(month: string, now = Date.now()) {
  const range = monthRange(month);
  const from = riyadhMidnight(range.from);
  const to = riyadhMidnight(`${range.next}-01`);
  if (from > now) throw new MonthlyReportInputError("لا يمكن إصدار تقرير لشهر لم يبدأ");
  const [{ occurrences: allOccs }, since, shifts, exceptions, thresholds] = await Promise.all([
    loadRoster(from - 2 * 24 * HOUR, to),
    trackingSince(),
    listActiveShifts(),
    listExceptions(range.from, range.to),
    getThresholds(),
  ]);
  const occs = allOccs.filter((o) => o.dutyDate >= range.from && o.dutyDate <= range.to);
  const userIds = Array.from(new Set([...occs.map((o) => o.userId), ...exceptions.map((e) => e.userId)]));
  if (occs.length === 0 || userIds.length === 0) return { month, metrics: new Map<string, MonthlyReportMetrics>() };

  const byUser = await collectShiftFacts(occs, allOccs, now, since);
  const extras = await loadExtras(userIds, from, Math.min(to, now));
  const allDirect = Array.from(new Set(Array.from(byUser.values()).flatMap((u) => u.facts.flatMap((f) => f.direct.map((d) => d.articleId)))));
  const details = await loadPublishedDetails(allDirect);
  const lastKey = riyadhDateKey(Math.min(to - 1, now));
  const trackingKey = riyadhDateKey(since);

  const partial = new Map<string, Omit<MonthlyReportMetrics, "team" | "previous" | "notes">>();
  const startMinutes = new Map<string, number | null>();
  for (const userId of userIds) {
    const facts = byUser.get(userId)?.facts ?? [];
    const ex = extras.get(userId);
    if (!ex) continue;
    const dom = dominantShift(shifts, userId);
    startMinutes.set(userId, dom ? dom.startMinute : facts[0] ? Number(riyadhClock(facts[0].occ.start).slice(0, 2)) * 60 : null);
    const done = facts.filter((f) => !f.future);
    // تغطية جزئية في منتصف الوردية تقسمها جزأين لصاحبها: الجزءان وردية واحدة في العدّ،
    // والبداية تُقاس من الجزء الأول والمغادرة من الأخير.
    const trackedFacts = done.filter((f) => f.tracked);
    const trackedShifts = edgeSegments(trackedFacts, "first");
    const active = trackedShifts.filter((f) => f.report.presence.firstActivityAt !== null);
    const lateFacts = active.filter((f) => f.report.presence.lateStartMin > thresholds.lateStartMin);
    const lastActive = edgeSegments(trackedFacts, "last").filter((f) => f.report.presence.firstActivityAt !== null);
    let pastCells = 0;
    let presentCells = 0;
    let actionCells = 0;
    for (const f of trackedFacts) for (const c of f.report.cells) {
      if (c === "future" || c === "untracked") continue;
      pastCells++;
      if (c !== "absent") presentCells++;
      if (c === "action") actionCells++;
    }
    const early = lastActive.filter((f) => f.occ.end <= now && (f.report.presence.earlyLeaveMin ?? 0) > MONTHLY_EARLY_LEAVE_MIN);
    const windows = facts.map((f) => [f.countFrom, f.occ.end] as const);
    const offShift = ex.actionMinutes.filter((t) => !windows.some(([a, b]) => t >= a && t < b)).length;

    // الأيام
    const days: MonthlyDay[] = [];
    for (let key = range.from; key <= range.to; key = addDays(key, 1)) {
      const dayFacts = facts.filter((f) => f.occ.dutyDate === key).sort((a, b) => a.occ.start - b.occ.start);
      const f = dayFacts.find((x) => x.occ.coveredUserId === null) ?? dayFacts[0];
      const weekday = riyadhWeekday(key);
      const hasShift = shifts.some((s) => s.userId === userId && s.days.includes(weekday));
      const exc = exceptions.find((e) => e.dutyDate === key && e.userId === userId);
      const status = dayStatus({
        hasShift,
        worked: Boolean(f),
        cover: Boolean(f && f.occ.coveredUserId),
        leave: Boolean(hasShift && exc && !exc.coverUserId),
        coveredByOther: Boolean(hasShift && exc && exc.coverUserId),
        future: Boolean(f?.future) || key > lastKey,
        tracked: Boolean(f?.tracked),
        firstActivity: Boolean(f && !f.future && f.report.presence.firstActivityAt !== null),
        lateStartMin: f && !f.future ? f.report.presence.lateStartMin : 0,
        lateLimitMin: thresholds.lateStartMin,
      });
      const first = f && !f.future ? f.report.presence.firstActivityAt : null;
      days.push({
        date: key,
        status,
        startedAt: first !== null ? riyadhClock(first) : null,
        lateMin: f && !f.future && status === "late" ? f.report.presence.lateStartMin : null,
      });
    }

    // الإنتاج
    const directAll = new Map<string, number>();
    for (const f of done) for (const d of f.direct) if (!directAll.has(d.articleId)) directAll.set(d.articleId, d.at);
    const scheduled = new Set(done.flatMap((f) => f.scheduledIds).filter((id) => !directAll.has(id)));
    const edited = new Set(done.flatMap((f) => f.editedIds));
    const decisionsMap = new Map<string, number>();
    for (const f of done) for (const d of f.decisions) if (!decisionsMap.has(d.key)) decisionsMap.set(d.key, d.minutes);
    const siteDuringShifts = done.reduce((a, f) => a + f.siteCount, 0);

    // النشر حسب ساعة الوردية: متوسط المنشور في كل ساعة على الورديات التي غطّتها.
    const hourCount = new Map<number, number>();
    const hourShifts = new Map<number, number>();
    for (const f of done) {
      const seen = new Set<number>();
      for (let t = f.occ.start; t < Math.min(f.occ.end, now); t += HOUR) seen.add(Number(riyadhClock(t).slice(0, 2)));
      seen.forEach((h) => hourShifts.set(h, (hourShifts.get(h) ?? 0) + 1));
      for (const d of f.direct) {
        const h = Number(riyadhClock(Math.max(d.at, f.occ.start)).slice(0, 2));
        hourCount.set(h, (hourCount.get(h) ?? 0) + 1);
      }
    }
    const startHour = dom ? Math.floor(dom.startMinute / 60) : 0;
    const hourly = Array.from(hourShifts.entries())
      .sort((a, b) => ((a[0] - startHour + 24) % 24) - ((b[0] - startHour + 24) % 24))
      .map(([h, n]) => ({ label: `${String(h).padStart(2, "0")}:00`, value: Math.round(((hourCount.get(h) ?? 0) / n) * 10) / 10 }));

    const catCounts = new Map<string, number>();
    let views = 0;
    let top: { title: string; views: number } | null = null;
    for (const id of Array.from(directAll.keys())) {
      const d = details.get(id);
      if (!d) continue;
      const name = d.category ?? "بلا قسم";
      catCounts.set(name, (catCounts.get(name) ?? 0) + 1);
      views += d.views;
      if (!top || d.views > top.views) top = { title: d.title, views: d.views };
    }
    const sortedCats = Array.from(catCounts.entries()).sort((a, b) => b[1] - a[1]);
    const cats = sortedCats.slice(0, 4).map(([name, count]) => ({ name, count }));
    const restCats = sortedCats.slice(4).reduce((a, [, c]) => a + c, 0);
    if (restCats > 0) cats.push({ name: "أخرى", count: restCats });

    const workedCount = shiftCount(done);
    const trackedWorked = trackedShifts.length;
    const responseMedian = medianOf(Array.from(decisionsMap.values()));
    const leftAtHandoff = done.reduce((a, f) => a + (f.report.leftAtHandoff ?? 0), 0);
    const onTime = active.length - lateFacts.length;
    const noActivity = trackedShifts.length - active.length;
    const rates: MonthlyComparable = {
      publishedPerShift: workedCount ? round1(directAll.size / workedCount) : null,
      sharePct: pct(directAll.size, siteDuringShifts),
      editedPerShift: workedCount ? round1(edited.size / workedCount) : null,
      decisionsPerShift: workedCount ? round1(decisionsMap.size / workedCount) : null,
      responseMedianMin: responseMedian === null ? null : Math.round(responseMedian),
      onTimePct: pct(onTime, trackedWorked),
      presentPct: pct(presentCells, pastCells),
      actionPct: pct(actionCells, pastCells),
      leftAtHandoff,
    };
    const hours = Math.round(facts.reduce((a, f) => a + (f.occ.end - f.occ.start), 0) / HOUR);
    partial.set(userId, {
      v: 1,
      month,
      from: range.from,
      to: lastKey < range.to ? lastKey : range.to,
      generatedAt: now,
      trackingFrom: trackingKey > range.from && trackingKey <= range.to ? trackingKey : null,
      person: { name: ex.name, jobTitle: ex.jobTitle, avatarUrl: ex.avatarUrl, initial: initialOf(ex.name) },
      shiftLabel: dom ? `${minuteLabel(dom.startMinute)} – ${minuteLabel(dom.endMinute)}` : null,
      shifts: {
        scheduled: shiftCount(facts),
        worked: workedCount,
        covers: shiftCount(facts.filter((f) => f.occ.coveredUserId)),
        leaves: days.filter((d) => d.status === "leave").length,
        coveredByOthers: days.filter((d) => d.status === "covered_by_other").length,
        untracked: workedCount - trackedWorked,
        hours,
      },
      attendance: {
        onTime,
        late: lateFacts.length,
        lateAvgMin: lateFacts.length ? Math.round(lateFacts.reduce((a, f) => a + f.report.presence.lateStartMin, 0) / lateFacts.length) : null,
        noActivity,
        presentPct: rates.presentPct,
        actionPct: rates.actionPct,
        gapMedianMin: (() => {
          const g = medianOf(active.map((f) => f.report.presence.longestGap?.minutes ?? 0));
          return g === null ? null : Math.round(g);
        })(),
        earlyLeaves: early.length,
        earlyLeaveAvgMin: early.length ? Math.round(early.reduce((a, f) => a + (f.report.presence.earlyLeaveMin ?? 0), 0) / early.length) : null,
        offShiftActionMin: offShift,
      },
      days,
      perShift: edgeSegments(trackedFacts, "first").map((f) => {
        let p = 0;
        let a = 0;
        let n = 0;
        const cells = trackedFacts.filter((x) => shiftKeyOf(x) === shiftKeyOf(f)).flatMap((x) => x.report.cells);
        for (const c of cells) {
          if (c === "future" || c === "untracked") continue;
          n++;
          if (c !== "absent") p++;
          if (c === "action") a++;
        }
        return { date: f.occ.dutyDate, presentPct: pct(p, n), actionPct: pct(a, n) };
      }),
      output: {
        published: directAll.size,
        scheduled: scheduled.size,
        siteDuringShifts,
        editedArticles: edited.size,
        saves: done.reduce((a, f) => a + f.saves, 0),
        hourly,
        categories: cats,
      },
      desk: {
        decisions: decisionsMap.size,
        responseMedianMin: rates.responseMedianMin,
        leftAtHandoff,
        editRequests: ex.editRequests,
        editRequestsWithinHour: ex.editRequestsWithinHour,
        opinionReviews: ex.opinionReviews,
      },
      tools: {
        smartEditRuns: ex.smartEditRuns,
        smartEditRetainedPct: ex.smartRetained.length ? Math.round(ex.smartRetained.reduce((a, b) => a + b, 0) / ex.smartRetained.length) : null,
        unpublished: done.reduce((a, f) => a + f.unpublished, 0),
        views,
        topArticle: top,
        chatReadMedianMin: (() => {
          const m = medianOf(ex.chatReadMins);
          return m === null ? null : Math.round(m);
        })(),
        acksAsked: ex.acksAsked,
        acksDone: ex.acksDone,
      },
      rates,
    });
  }

  const pool = Array.from(partial.entries()).map(([userId, p]) => ({ userId, startMinute: startMinutes.get(userId) ?? null, worked: p.shifts.worked - p.shifts.untracked, rates: p.rates }));
  const previous = await loadPrevious(month, Array.from(partial.keys()));
  const metrics = new Map<string, MonthlyReportMetrics>();
  for (const [userId, p] of Array.from(partial.entries())) {
    const team = teamMedians({ userId, startMinute: startMinutes.get(userId) ?? null }, pool);
    const notes = buildRuleNotes({ ...p, team });
    metrics.set(userId, { ...p, team, previous: previous.get(userId) ?? null, notes });
  }
  return { month, metrics };
}

async function loadPrevious(month: string, userIds: string[]): Promise<Map<string, MonthlyReportMetrics["previous"]>> {
  const prev = previousMonth(month);
  const out = new Map<string, MonthlyReportMetrics["previous"]>();
  if (userIds.length === 0) return out;
  const rows = await db
    .select({ userId: contentDutyMonthlyReports.userId, metrics: contentDutyMonthlyReports.metrics })
    .from(contentDutyMonthlyReports)
    .where(and(inArray(contentDutyMonthlyReports.userId, userIds), eq(contentDutyMonthlyReports.month, `${prev}-01`)));
  for (const r of rows) {
    const m = r.metrics as unknown as MonthlyReportMetrics;
    if (!m?.rates) continue;
    out.set(r.userId, { ...m.rates, published: m.output?.published ?? 0, month: prev });
  }
  return out;
}

// ---------- الحفظ والقراءة ----------

export interface MonthlyReportRow {
  id: string;
  userId: string;
  month: string;
  status: "draft" | "approved";
  metrics: MonthlyReportMetrics;
  aiSummary: string | null;
  aiModel: string | null;
  aiGeneratedAt: string | null;
  managerNote: string | null;
  colleagueComment: string | null;
  colleagueCommentedAt: string | null;
  generatedAt: string;
  approvedAt: string | null;
  approvedByName: string | null;
}

const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);

function toRow(r: typeof contentDutyMonthlyReports.$inferSelect, approvedByName: string | null = null): MonthlyReportRow {
  return {
    id: r.id,
    userId: r.userId,
    month: String(r.month).slice(0, 7),
    status: r.status === "approved" ? "approved" : "draft",
    metrics: r.metrics as unknown as MonthlyReportMetrics,
    aiSummary: r.aiSummary,
    aiModel: r.aiModel,
    aiGeneratedAt: iso(r.aiGeneratedAt),
    managerNote: r.managerNote,
    colleagueComment: r.colleagueComment,
    colleagueCommentedAt: iso(r.colleagueCommentedAt),
    generatedAt: iso(r.generatedAt) as string,
    approvedAt: iso(r.approvedAt),
    approvedByName,
  };
}

/** يحسب الشهر ويحفظ مسودة لكل مناوب. المعتمد لا يُعاد حسابه (يُعاد فتحه أولًا). */
export async function generateMonthlyReports(month: string, actorId: string): Promise<{ generated: number; skippedApproved: number }> {
  try {
    const { metrics } = await computeMonthlyMetrics(month);
    let generated = 0;
    let skippedApproved = 0;
    for (const [userId, m] of Array.from(metrics.entries())) {
      const res = await db
        .insert(contentDutyMonthlyReports)
        .values({ userId, month: `${month}-01`, metrics: m as unknown as Record<string, unknown>, generatedBy: actorId })
        .onConflictDoUpdate({
          target: [contentDutyMonthlyReports.userId, contentDutyMonthlyReports.month],
          set: {
            metrics: m as unknown as Record<string, unknown>,
            generatedBy: actorId,
            generatedAt: new Date(),
            updatedAt: new Date(),
            // الأرقام تغيرت: الفقرة الآلية القديمة لم تعد صحيحة.
            aiSummary: null,
            aiModel: null,
            aiGeneratedAt: null,
          },
          setWhere: eq(contentDutyMonthlyReports.status, "draft"),
        })
        .returning({ id: contentDutyMonthlyReports.id });
      if (res.length) generated++;
      else skippedApproved++;
    }
    return { generated, skippedApproved };
  } catch (error) {
    rethrow(error);
  }
}

export async function listMonthlyReports(opts: { month?: string; userId?: string; approvedOnly?: boolean }) {
  try {
    const conds = [];
    if (opts.month) conds.push(eq(contentDutyMonthlyReports.month, `${opts.month}-01`));
    if (opts.userId) conds.push(eq(contentDutyMonthlyReports.userId, opts.userId));
    if (opts.approvedOnly) conds.push(eq(contentDutyMonthlyReports.status, "approved"));
    const rows = await db
      .select()
      .from(contentDutyMonthlyReports)
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(contentDutyMonthlyReports.month))
      .limit(200);
    return rows.map((r) => {
      const row = toRow(r);
      const m = row.metrics;
      return {
        id: row.id,
        userId: row.userId,
        month: row.month,
        status: row.status,
        generatedAt: row.generatedAt,
        approvedAt: row.approvedAt,
        hasAi: Boolean(row.aiSummary),
        name: m.person?.name ?? "بلا اسم",
        initial: m.person?.initial ?? "؟",
        avatarUrl: m.person?.avatarUrl ?? null,
        jobTitle: m.person?.jobTitle ?? null,
        worked: m.shifts?.worked ?? 0,
        published: m.output?.published ?? 0,
        sharePct: m.rates?.sharePct ?? null,
        onTimePct: m.rates?.onTimePct ?? null,
      };
    }).sort((a, b) => b.month.localeCompare(a.month) || a.name.localeCompare(b.name, "ar"));
  } catch (error) {
    rethrow(error);
  }
}

export async function getMonthlyReport(id: string): Promise<MonthlyReportRow | null> {
  try {
    const [r] = await db.select().from(contentDutyMonthlyReports).where(eq(contentDutyMonthlyReports.id, id)).limit(1);
    if (!r) return null;
    let approver: string | null = null;
    if (r.approvedBy) {
      const [u] = await db.select({ firstName: users.firstName, lastName: users.lastName }).from(users).where(eq(users.id, r.approvedBy)).limit(1);
      approver = u ? displayName(u) : null;
    }
    return toRow(r, approver);
  } catch (error) {
    rethrow(error);
  }
}

export async function updateMonthlyReport(id: string, patch: { managerNote?: string | null; aiSummary?: string | null }) {
  const set: Partial<typeof contentDutyMonthlyReports.$inferInsert> = { updatedAt: new Date() };
  if (patch.managerNote !== undefined) set.managerNote = patch.managerNote;
  if (patch.aiSummary !== undefined) set.aiSummary = patch.aiSummary;
  const res = await db.update(contentDutyMonthlyReports).set(set)
    .where(and(eq(contentDutyMonthlyReports.id, id), eq(contentDutyMonthlyReports.status, "draft")))
    .returning({ id: contentDutyMonthlyReports.id });
  return res.length > 0;
}

export async function setMonthlyReportStatus(id: string, status: "draft" | "approved", actorId: string) {
  const res = await db.update(contentDutyMonthlyReports)
    .set(status === "approved"
      ? { status, approvedBy: actorId, approvedAt: new Date(), updatedAt: new Date() }
      : { status, approvedBy: null, approvedAt: null, updatedAt: new Date() })
    .where(eq(contentDutyMonthlyReports.id, id))
    .returning({ id: contentDutyMonthlyReports.id });
  return res.length > 0;
}

export async function commentOnMonthlyReport(id: string, userId: string, comment: string | null) {
  const res = await db.update(contentDutyMonthlyReports)
    .set({ colleagueComment: comment, colleagueCommentedAt: comment ? new Date() : null, updatedAt: new Date() })
    .where(and(eq(contentDutyMonthlyReports.id, id), eq(contentDutyMonthlyReports.userId, userId), eq(contentDutyMonthlyReports.status, "approved")))
    .returning({ id: contentDutyMonthlyReports.id });
  return res.length > 0;
}

/** فقرة آلية قصيرة من الأرقام فقط (بلا اسم). تكلفتها نحو 3 سنتات للتقرير. */
export async function generateMonthlyAiSummary(id: string): Promise<MonthlyReportRow | null> {
  const row = await getMonthlyReport(id);
  if (!row) return null;
  if (row.status !== "draft") throw new MonthlyReportInputError("التقرير معتمد: أعد فتحه أولًا");
  const res = await completeEditorText("duty-monthly-report", {
    system: MONTHLY_AI_SYSTEM,
    user: `أرقام الشهر (JSON):\n${JSON.stringify(aiPromptPayload(row.metrics))}`,
    maxTokens: 600,
    cacheSystemPrompt: true,
  });
  const text = res.content.replace(/\s+/g, " ").trim().slice(0, 1200);
  if (!text) throw new Error("empty AI response");
  await db.update(contentDutyMonthlyReports)
    .set({ aiSummary: text, aiModel: res.modelId, aiGeneratedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(contentDutyMonthlyReports.id, id), eq(contentDutyMonthlyReports.status, "draft")));
  return getMonthlyReport(id);
}

/** الأشهر التي يمكن إصدار تقرير لها: من شهر بدء التسجيل حتى الشهر الحالي. */
export async function availableMonths(now = Date.now()): Promise<string[]> {
  const since = await trackingSince();
  const out: string[] = [];
  let m = riyadhDateKey(now).slice(0, 7);
  const first = riyadhDateKey(Math.min(since, now)).slice(0, 7);
  for (let i = 0; i < 24 && m >= first; i++) {
    out.push(m);
    m = previousMonth(m);
  }
  return out;
}

