// خدمة إدارة كتّاب الرأي: قائمة الكتّاب بإحصائياتهم، اليوم الأسبوعي المخصص،
// وحساب موعد النشر القادم بتوقيت الرياض.
// Per ADR-001 all Drizzle access lives here; the route module is HTTP-only.
import { and, asc, desc, eq, exists, gt, gte, inArray, notInArray, or, sql } from "drizzle-orm";
import { db } from "../db";
import {
  articles,
  notificationsInbox,
  opinionSlotChanges,
  opinionWriterSchedules,
  roles,
  userRoles,
  users,
  type UpsertOpinionWriterSchedule,
} from "@shared/schema";
import { OPINION_WRITERS_PER_DAY_CAP } from "@shared/opinionWriterConstants";
import { buildOpinionDraftNotice } from "./opinionDraftDeskNotice";
import {
  mediaLicenseFlags,
  resolveMediaLicenseReviewStatus,
} from "./mediaLicenseService";
import {
  applyGapReset,
  findScheduleGapConflicts,
  occupiedScheduleInstantOf,
  opinionResubmitReviewPatch,
  resolveWriterScheduleBannerState,
} from "./opinionScheduleRules";

export { opinionResubmitReviewPatch };

export { OPINION_WRITERS_PER_DAY_CAP };

const DAY_MS = 24 * 60 * 60 * 1000;
// السعودية بلا توقيت صيفي — إزاحة ثابتة +03:00
const RIYADH_OFFSET_MS = 3 * 60 * 60 * 1000;
// الحد الأدنى بين مقالتين للكاتب نفسه (أسبوع مع تسامح ساعات)
const MIN_GAP_MS = 6 * DAY_MS + 12 * 60 * 60 * 1000;
/** يجب أن تصل المقالة قبل موعد النشر بهذا الهامش */
const SUBMIT_LEAD_MS = 2 * DAY_MS;
/** نافذة التذكير: قبل آخر موعد للإرسال (وليس بعد فواته) */
const REMINDER_WINDOW_MS = 2 * DAY_MS;

/**
 * مقالة «أُرسلت» وتنتظر التحرير: مراجعة معلّقة، أو مسودة موبايل قديمة
 * بلا reviewStatus (إرسال iOS/Android كان يحفظ draft فقط قبل الإصلاح).
 */
export const awaitingEditorialSql = sql`(
  ${articles.reviewStatus} = 'pending_review'
  OR (
    ${articles.status} = 'draft'
    AND ${articles.source} IN ('ios-app', 'android-app')
    AND ${articles.reviewStatus} IS NULL
  )
)`;

export type WriterScheduleInfo = {
  weekday: number;
  publishTime: string;
  active: boolean;
  notes: string | null;
};

export type OpinionWriterSummary = {
  id: string;
  name: string;
  email: string | null;
  /** توثيق البريد والجوال — لمتابعة من يستطيع الدخول بالجوال */
  emailVerified: boolean;
  phoneNumber: string | null;
  phoneVerified: boolean;
  profileImageUrl: string | null;
  jobTitle: string | null;
  gender: string | null;
  schedule: WriterScheduleInfo | null;
  publishedCount: number;
  pendingCount: number;
  totalViews: number;
  lastArticle: { id: string; title: string; slug: string | null; publishedAt: string } | null;
  nextScheduled: { id: string; title: string; scheduledAt: string } | null;
  nextSlot: string | null;
  commitment: "ok" | "due_soon" | "late" | "awaiting_first" | "unassigned";
  /** الترخيص المهني (هيئة تنظيم الإعلام) المرفوع من مساحة الكاتب */
  mediaLicense: {
    /** مرسل وضمن الصلاحية ومعتمد من الإدارة */
    hasLicense: boolean;
    expired: boolean;
    /** ساري ويتبقّى شهران أو أقل */
    expiringSoon: boolean;
    /** الإدارة طلبت إعادة رفع الملف */
    needsCorrection: boolean;
    /** أعاد الرفع وينتظر موافقة الإدارة */
    pendingReview: boolean;
    adminNote: string | null;
    number: string | null;
    submittedAt: string | null;
    expiresAt: string | null;
    hasFile: boolean;
  };
};

/**
 * أعمدة timestamp تُخزَّن UTC بلا منطقة زمنية؛ نتائج sql`` الخام تصل نصاً
 * ويفسّرها new Date بتوقيت الجهاز — نثبّت التفسير على UTC دائماً.
 */
export function parseDbTimestamp(v: string | Date | null | undefined): Date | null {
  if (!v) return null;
  const d =
    v instanceof Date
      ? v
      : new Date(
          (() => {
            const s = v.includes("T") ? v : v.replace(" ", "T");
            return /(?:[zZ]|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s}Z`;
          })(),
        );
  return Number.isNaN(d.getTime()) ? null : d;
}

/** toISOString آمن — لا يُسقط قائمة الكتّاب بسبب تاريخ فاسد في صف واحد. */
function toIsoOrNull(v: string | Date | null | undefined): string | null {
  const d = parseDbTimestamp(v);
  return d ? d.toISOString() : null;
}

export function riyadhDateParts(d: Date): { y: number; m: number; d: number; weekday: number } {
  const shifted = new Date(d.getTime() + RIYADH_OFFSET_MS);
  return {
    y: shifted.getUTCFullYear(),
    m: shifted.getUTCMonth() + 1,
    d: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(), // 0=الأحد بعد الإزاحة
  };
}

/** يبني تاريخ UTC من يوم رياضي محدد + وقت HH:mm بتوقيت الرياض */
export function riyadhDateTime(y: number, m: number, d: number, publishTime: string): Date {
  const mm = String(m).padStart(2, "0");
  const dd = String(d).padStart(2, "0");
  // اقبل HH:mm أو HH:mm:ss — غير ذلك → 06:00 افتراضي
  const time = /^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(publishTime.trim())
    ? publishTime.trim().slice(0, 5)
    : "06:00";
  return new Date(`${y}-${mm}-${dd}T${time}:00+03:00`);
}

/**
 * أول موعد قادم يوافق اليوم المخصص للكاتب، بعد "الأرضية" (آخر نشر/جدولة + أسبوع).
 * يبحث حتى 5 أسابيع للأمام.
 */
export function computeNextSlot(
  weekday: number,
  publishTime: string,
  floor: Date | null,
  now: Date = new Date(),
): Date | null {
  const today = riyadhDateParts(now);
  for (let i = 0; i < 35; i++) {
    const candidateDay = new Date(Date.UTC(today.y, today.m - 1, today.d + i));
    if (candidateDay.getUTCDay() !== weekday) continue;
    const candidate = riyadhDateTime(
      candidateDay.getUTCFullYear(),
      candidateDay.getUTCMonth() + 1,
      candidateDay.getUTCDate(),
      publishTime,
    );
    if (candidate.getTime() <= now.getTime()) continue;
    if (floor && candidate.getTime() - floor.getTime() < MIN_GAP_MS) continue;
    return candidate;
  }
  return null;
}

/**
 * لحظة آخر تغيير لموعد الكاتب الأسبوعي، عبر «فرصة تغيير الموعد» أو بتعديل الإدارة
 * (`opinion_writer_schedules.updated_at` لا يتحرك إلا بتغيير اليوم أو الوقت، انظر
 * upsertWriterSchedule). المقالات التي نُشرت أو شُغلت قبلها لا تُحسب في الفاصل
 * الأسبوعي، فينزل أول مقال على الموعد الجديد مباشرة ولو كان آخر مقال على الموعد
 * القديم قبل أقل من أسبوع (2026-11-26، وتعديل الإدارة 2026-12-05).
 */
export async function getWriterGapResetAt(writerIds: string[]): Promise<Map<string, Date>> {
  const ids = [...new Set(writerIds.filter(Boolean))];
  if (ids.length === 0) return new Map();
  const [changeRows, scheduleRows] = await Promise.all([
    db
      .select({ writerId: opinionSlotChanges.writerId, at: sql<string | null>`max(${opinionSlotChanges.createdAt})` })
      .from(opinionSlotChanges)
      .where(inArray(opinionSlotChanges.writerId, ids))
      .groupBy(opinionSlotChanges.writerId),
    db
      .select({ writerId: opinionWriterSchedules.writerId, at: opinionWriterSchedules.updatedAt })
      .from(opinionWriterSchedules)
      .where(inArray(opinionWriterSchedules.writerId, ids)),
  ]);
  const out = new Map<string, Date>();
  for (const row of [...changeRows, ...scheduleRows]) {
    const at = parseDbTimestamp(row.at);
    if (!at) continue;
    const prev = out.get(row.writerId);
    if (!prev || at.getTime() > prev.getTime()) out.set(row.writerId, at);
  }
  return out;
}

async function fetchWriterUsers(writerId?: string) {
  const isOpinionAuthor = or(
    eq(users.role, "opinion_author"),
    exists(
      db
        .select({ one: sql`1` })
        .from(userRoles)
        .innerJoin(roles, eq(userRoles.roleId, roles.id))
        .where(and(eq(userRoles.userId, users.id), eq(roles.name, "opinion_author"))),
    ),
  );
  return db
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
      emailVerified: users.emailVerified,
      phoneNumber: users.phoneNumber,
      phoneVerified: users.phoneVerified,
      profileImageUrl: users.profileImageUrl,
      jobTitle: users.jobTitle,
      gender: users.gender,
      mediaLicenseNumber: users.mediaLicenseNumber,
      mediaLicenseFileKey: users.mediaLicenseFileKey,
      mediaLicenseSubmittedAt: users.mediaLicenseSubmittedAt,
      mediaLicenseExpiresAt: users.mediaLicenseExpiresAt,
      mediaLicenseAdminNote: users.mediaLicenseAdminNote,
      mediaLicenseCorrectionRequestedAt: users.mediaLicenseCorrectionRequestedAt,
      mediaLicenseReviewStatus: users.mediaLicenseReviewStatus,
      scheduleWeekday: opinionWriterSchedules.weekday,
      schedulePublishTime: opinionWriterSchedules.publishTime,
      scheduleActive: opinionWriterSchedules.active,
      scheduleNotes: opinionWriterSchedules.notes,
      scheduleCreatedAt: opinionWriterSchedules.createdAt,
    })
    .from(users)
    .leftJoin(opinionWriterSchedules, eq(opinionWriterSchedules.writerId, users.id))
    .where(writerId ? and(isOpinionAuthor, eq(users.id, writerId)) : isOpinionAuthor)
    .orderBy(asc(users.firstName));
}

export async function listOpinionWriters(): Promise<OpinionWriterSummary[]> {
  const writerRows = await fetchWriterUsers();
  if (writerRows.length === 0) return [];
  const ids = writerRows.map((w) => w.id);
  const now = new Date();

  const gapResetByWriter = await getWriterGapResetAt(ids);
  const [stats, lastArticles, nextScheduled] = await Promise.all([
    db
      .select({
        authorId: articles.authorId,
        publishedCount: sql<number>`count(*) filter (where ${articles.status} = 'published')::int`,
        pendingCount: sql<number>`count(*) filter (where ${awaitingEditorialSql})::int`,
        totalViews: sql<number>`coalesce(sum(${articles.views}) filter (where ${articles.status} = 'published'), 0)::int`,
        maxScheduledAt: sql<string | null>`max(${articles.scheduledAt}) filter (where ${articles.status} = 'scheduled')`,
      })
      .from(articles)
      .where(and(eq(articles.articleType, "opinion"), inArray(articles.authorId, ids)))
      .groupBy(articles.authorId),
    db
      .selectDistinctOn([articles.authorId], {
        authorId: articles.authorId,
        id: articles.id,
        title: articles.title,
        slug: articles.slug,
        publishedAt: articles.publishedAt,
      })
      .from(articles)
      .where(
        and(
          eq(articles.articleType, "opinion"),
          inArray(articles.authorId, ids),
          eq(articles.status, "published"),
        ),
      )
      .orderBy(articles.authorId, desc(articles.publishedAt)),
    db
      .selectDistinctOn([articles.authorId], {
        authorId: articles.authorId,
        id: articles.id,
        title: articles.title,
        scheduledAt: articles.scheduledAt,
      })
      .from(articles)
      .where(
        and(
          eq(articles.articleType, "opinion"),
          inArray(articles.authorId, ids),
          eq(articles.status, "scheduled"),
          gte(articles.scheduledAt, now),
        ),
      )
      .orderBy(articles.authorId, asc(articles.scheduledAt)),
  ]);

  const statsByWriter = new Map(stats.map((s) => [s.authorId, s]));
  const lastByWriter = new Map(lastArticles.map((a) => [a.authorId, a]));
  const nextByWriter = new Map(nextScheduled.map((a) => [a.authorId, a]));

  return writerRows.map((w) => {
    const s = statsByWriter.get(w.id);
    const last = lastByWriter.get(w.id);
    const next = nextByWriter.get(w.id);
    const schedule: WriterScheduleInfo | null =
      w.scheduleWeekday !== null && w.scheduleWeekday !== undefined
        ? {
            weekday: w.scheduleWeekday,
            publishTime: w.schedulePublishTime ?? "06:00",
            active: w.scheduleActive ?? true,
            notes: w.scheduleNotes ?? null,
          }
        : null;

    const lastPublishedAt = last?.publishedAt ? new Date(last.publishedAt) : null;
    const maxScheduledAt = parseDbTimestamp(s?.maxScheduledAt);
    const floor = applyGapReset(
      lastPublishedAt && maxScheduledAt
        ? new Date(Math.max(lastPublishedAt.getTime(), maxScheduledAt.getTime()))
        : lastPublishedAt ?? maxScheduledAt,
      gapResetByWriter.get(w.id),
    );

    const nextSlot =
      schedule && schedule.active
        ? computeNextSlot(schedule.weekday, schedule.publishTime, floor, now)
        : null;

    const hasUpcoming = Boolean(next) || (s?.pendingCount ?? 0) > 0;
    // فترة سماح: تخصيص اليوم حديث (< أسبوع) لا يجعل الكاتب "متأخراً" فوراً
    const scheduleIsFresh =
      w.scheduleCreatedAt != null && now.getTime() - w.scheduleCreatedAt.getTime() < 7 * DAY_MS;
    const submitDeadlineMs = nextSlot ? nextSlot.getTime() - SUBMIT_LEAD_MS : null;
    let commitment: OpinionWriterSummary["commitment"];
    if (!schedule || !schedule.active) commitment = "unassigned";
    else if (!lastPublishedAt && !hasUpcoming) commitment = "awaiting_first";
    else if (hasUpcoming) commitment = "ok";
    else if (
      !scheduleIsFresh &&
      ((submitDeadlineMs != null && now.getTime() >= submitDeadlineMs) ||
        (lastPublishedAt && now.getTime() - lastPublishedAt.getTime() > 8 * DAY_MS))
    )
      commitment = "late";
    else if (
      submitDeadlineMs != null &&
      now.getTime() < submitDeadlineMs &&
      submitDeadlineMs - now.getTime() <= REMINDER_WINDOW_MS
    )
      commitment = "due_soon";
    else commitment = "ok";

    const submitted = Boolean(
      w.mediaLicenseNumber && w.mediaLicenseFileKey && w.mediaLicenseSubmittedAt,
    );
    const reviewStatus = resolveMediaLicenseReviewStatus(w);
    const needsCorrection = reviewStatus === "needs_correction";
    const pendingReview = reviewStatus === "pending_review";
    const licenseFlags = mediaLicenseFlags(submitted, w.mediaLicenseExpiresAt ?? null, now);
    const hasLicense = licenseFlags.hasLicense && reviewStatus === "approved";

    return {
      id: w.id,
      name: [w.firstName, w.lastName].filter(Boolean).join(" ") || w.email || w.id,
      email: w.email,
      emailVerified: Boolean(w.emailVerified),
      phoneNumber: w.phoneNumber,
      phoneVerified: Boolean(w.phoneVerified),
      profileImageUrl: w.profileImageUrl,
      jobTitle: w.jobTitle,
      gender: w.gender,
      schedule,
      publishedCount: s?.publishedCount ?? 0,
      pendingCount: s?.pendingCount ?? 0,
      totalViews: s?.totalViews ?? 0,
      lastArticle: (() => {
        const publishedAt = toIsoOrNull(last?.publishedAt);
        if (!last || !publishedAt) return null;
        return {
          id: last.id,
          title: last.title,
          slug: last.slug,
          publishedAt,
        };
      })(),
      nextScheduled: (() => {
        const scheduledAt = toIsoOrNull(next?.scheduledAt);
        if (!next || !scheduledAt) return null;
        return {
          id: next.id,
          title: next.title,
          scheduledAt,
        };
      })(),
      nextSlot: toIsoOrNull(nextSlot),
      commitment,
      mediaLicense: {
        hasLicense,
        expired: licenseFlags.expired,
        expiringSoon: licenseFlags.expiringSoon && reviewStatus === "approved",
        needsCorrection,
        pendingReview,
        adminNote:
          needsCorrection || pendingReview
            ? w.mediaLicenseAdminNote?.trim() || null
            : null,
        number: w.mediaLicenseNumber ?? null,
        submittedAt: toIsoOrNull(w.mediaLicenseSubmittedAt),
        expiresAt: licenseFlags.expiresAtIso,
        hasFile: Boolean(w.mediaLicenseFileKey),
      },
    };
  });
}

/** مفتاح ملف الترخيص الخاص — للأدمن فقط عبر رابط موقّت. */
export async function getWriterMediaLicenseFileKey(writerId: string): Promise<string | null> {
  const [row] = await db
    .select({ mediaLicenseFileKey: users.mediaLicenseFileKey })
    .from(users)
    .where(eq(users.id, writerId))
    .limit(1);
  return row?.mediaLicenseFileKey ?? null;
}

/** لا يُنقل مقال يحين نشره خلال ساعة، ولا يُنقل إلى موعد قبل ساعة من الآن. */
export const MOVE_MIN_LEAD_MS = 60 * 60 * 1000;

export type MovedArticle = { id: string; fromAt: string; toAt: string };

type DbOrTx = Pick<typeof db, "select" | "update">;

/**
 * ينقل مقالات الكاتب المجدولة (التي يبقى على نشرها أكثر من ساعة) إلى موعده
 * الأسبوعي الجديد: أقرب موعد يحترم الفاصل بعد آخر مقال لن ينتقل، ثم الذي يليه
 * أسبوعًا بأسبوع. يستعمله تغيير الكاتب في «الفرصة» وتعديل الإدارة للموعد.
 */
export async function moveWriterScheduledArticles(
  tx: DbOrTx,
  writerId: string,
  weekday: number,
  publishTime: string,
  now = new Date(),
): Promise<MovedArticle[]> {
  const leadNow = new Date(now.getTime() + MOVE_MIN_LEAD_MS);
  const upcoming = await tx
    .select({ id: articles.id, scheduledAt: articles.scheduledAt })
    .from(articles)
    .where(and(
      eq(articles.authorId, writerId),
      eq(articles.articleType, "opinion"),
      eq(articles.status, "scheduled"),
      gt(articles.scheduledAt, leadNow),
    ))
    .orderBy(asc(articles.scheduledAt));
  const moved: MovedArticle[] = [];
  if (upcoming.length === 0) return moved;
  // ما نُشر على الموعد القديم لا يؤخّر الموعد الجديد (getWriterGapResetAt)؛
  // يُحسب فقط مقال مجدول لن ينتقل لأنه يبقى عليه أقل من ساعة.
  const [last] = await tx
    .select({
      at: sql<string | null>`max(case
        when ${articles.status} = 'scheduled' and ${articles.scheduledAt} <= ${leadNow.toISOString()}::timestamp then ${articles.scheduledAt}
      end)`,
    })
    .from(articles)
    .where(and(eq(articles.authorId, writerId), eq(articles.articleType, "opinion")));
  let floor: Date | null = last?.at ? new Date(last.at) : null;
  for (const a of upcoming) {
    // نافذة البحث تتقدم مع كل مقال حتى لا تنفد بعد خمسة أسابيع.
    const searchFrom = floor && floor.getTime() > leadNow.getTime() ? floor : leadNow;
    const toAt = computeNextSlot(weekday, publishTime, floor, searchFrom);
    if (!toAt || !a.scheduledAt) break;
    if (toAt.getTime() !== a.scheduledAt.getTime()) {
      await tx.update(articles).set({ scheduledAt: toAt, updatedAt: now }).where(eq(articles.id, a.id));
      moved.push({ id: a.id, fromAt: a.scheduledAt.toISOString(), toAt: toAt.toISOString() });
    }
    floor = toAt;
  }
  return moved;
}

/**
 * حفظ موعد الكاتب الأسبوعي (اختيار الكاتب يومه أول مرة، أو تعديل الإدارة).
 * `updated_at` يتحرك فقط حين يتغير اليوم أو الوقت، فهو لحظة إعادة ضبط الفاصل
 * (getWriterGapResetAt). وحين يتغير الموعد والجدول نشط تنتقل مقالات الكاتب
 * المجدولة إليه، كما في تغيير الكاتب عبر «الفرصة».
 */
export async function upsertWriterSchedule(
  writerId: string,
  data: UpsertOpinionWriterSchedule,
  updatedBy: string,
  now = new Date(),
): Promise<WriterScheduleInfo & { moved: MovedArticle[] }> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(opinionWriterSchedules)
      .where(eq(opinionWriterSchedules.writerId, writerId))
      .limit(1);
    const nextTime = data.publishTime ?? existing?.publishTime ?? "06:00";
    const slotChanged =
      !existing || existing.weekday !== data.weekday || existing.publishTime !== nextTime;
    const [row] = await tx
      .insert(opinionWriterSchedules)
      .values({
        writerId,
        weekday: data.weekday,
        publishTime: data.publishTime ?? "06:00",
        active: data.active ?? true,
        notes: data.notes ?? null,
        updatedBy,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: opinionWriterSchedules.writerId,
        set: {
          weekday: data.weekday,
          // تحديد يوم = تفعيل ضمني ما لم يُطلب الإيقاف صراحة
          active: data.active ?? true,
          ...(data.publishTime !== undefined ? { publishTime: data.publishTime } : {}),
          ...(data.notes !== undefined ? { notes: data.notes } : {}),
          updatedBy,
          ...(slotChanged ? { updatedAt: now } : {}),
        },
      })
      .returning();
    const moved =
      existing && slotChanged && row.active
        ? await moveWriterScheduledArticles(tx, writerId, row.weekday, row.publishTime, now)
        : [];
    return {
      weekday: row.weekday,
      publishTime: row.publishTime,
      active: row.active,
      notes: row.notes,
      moved,
    };
  });
}

/** عدد الكتّاب النشطين على كل يوم — لإظهار الازدحام قبل اختيار الكاتب يومه */
export async function getWriterDayLoads(): Promise<number[]> {
  const rows = await db
    .select({
      weekday: opinionWriterSchedules.weekday,
      count: sql<number>`count(*)::int`,
    })
    .from(opinionWriterSchedules)
    .where(eq(opinionWriterSchedules.active, true))
    .groupBy(opinionWriterSchedules.weekday);
  const loads = Array(7).fill(0) as number[];
  for (const r of rows) loads[r.weekday] = r.count;
  return loads;
}

/** هل امتلأ يوم النشر؟ (≥ حد المقالات/الكتّاب لكل يوم) */
export function isWriterDayFull(load: number): boolean {
  return load >= OPINION_WRITERS_PER_DAY_CAP;
}

/**
 * اختيار الكاتب يومه بنفسه — مرة واحدة فقط: أي صف موجود (حتى المعطَّل،
 * لأنه قرار إداري) يمنع الاختيار الذاتي ويُحال الكاتب للإدارة.
 */
export async function selfAssignWriterSchedule(
  writerId: string,
  weekday: number,
): Promise<
  | { ok: true; schedule: WriterScheduleInfo }
  | { ok: false; status: number; message: string }
> {
  const [existing] = await db
    .select({ id: opinionWriterSchedules.id })
    .from(opinionWriterSchedules)
    .where(eq(opinionWriterSchedules.writerId, writerId))
    .limit(1);
  if (existing) {
    return {
      ok: false,
      status: 409,
      message: "يومك محدد مسبقاً — لتغييره تواصل مع إدارة التحرير",
    };
  }
  const loads = await getWriterDayLoads();
  if (isWriterDayFull(loads[weekday] ?? 0)) {
    return {
      ok: false,
      status: 409,
      message: `يوم النشر ممتلئ (${OPINION_WRITERS_PER_DAY_CAP}/${OPINION_WRITERS_PER_DAY_CAP}) — اختر يوماً آخر`,
    };
  }
  const { moved: _moved, ...schedule } = await upsertWriterSchedule(writerId, { weekday }, writerId);
  return { ok: true, schedule };
}

/** هل يستطيع الكاتب اختيار يومه بنفسه؟ (لا يوجد أي صف جدولة له) */
export async function canSelfAssignSchedule(writerId: string): Promise<boolean> {
  const [existing] = await db
    .select({ id: opinionWriterSchedules.id })
    .from(opinionWriterSchedules)
    .where(eq(opinionWriterSchedules.writerId, writerId))
    .limit(1);
  return !existing;
}

/** الموعد المقترح القادم لكاتب — يُستخدم لتعبئة الجدولة تلقائياً عند المراجعة */
export async function getNextSlotForWriter(
  writerId: string,
  excludeArticleId?: string | null,
): Promise<{
  weekday: number;
  publishTime: string;
  nextSlot: string;
} | null> {
  const slots = await getNextSlotsForWriters([writerId], { excludeArticleId });
  return slots[writerId] ?? null;
}

/**
 * موعد الأسبوع القادم لدفعة كتّاب — قائمة المسودات تستدعيه مرة واحدة
 * بدل طلب next-slot لكل صف.
 */
export async function getNextSlotsForWriters(
  writerIds: string[],
  options?: {
    excludeArticleId?: string | null;
    /**
     * للقوائم: مسودات الرد الحالي التي يوزّعها attachWriterWeeklySlots بنفسها
     * على الموعد ثم الأسابيع التالية. تُستثنى من الأرضية حتى لا تحجز المسودة
     * موعدها بنفسها فتُعرض بعد أسبوع (2026-10-16). المسودات الجارية خارج الرد
     * (صفحة أخرى أو فلتر) تبقى تحجز مواعيدها.
     */
    distributedDraftIds?: string[];
  },
): Promise<Record<string, { weekday: number; publishTime: string; nextSlot: string }>> {
  const unique = [...new Set(writerIds.filter((id) => typeof id === "string" && id.length > 0))];
  if (unique.length === 0) return {};

  const schedules = await db
    .select()
    .from(opinionWriterSchedules)
    .where(and(
      inArray(opinionWriterSchedules.writerId, unique),
      eq(opinionWriterSchedules.active, true),
    ));
  if (schedules.length === 0) return {};

  const scheduledWriterIds = schedules.map((row) => row.writerId);
  const excludeArticleId = options?.excludeArticleId?.trim();
  const distributedDraftIds = (options?.distributedDraftIds ?? []).filter(Boolean);
  const floorWhere = [
    eq(articles.articleType, "opinion"),
    inArray(articles.authorId, scheduledWriterIds),
  ];
  if (excludeArticleId) floorWhere.push(sql`${articles.id} <> ${excludeArticleId}`);
  const floorRows = await db
    .select({
      authorId: articles.authorId,
      floor: sql<string | null>`greatest(
        max(${articles.publishedAt}) filter (where ${articles.status} = 'published'),
        max(${articles.scheduledAt}) filter (where ${articles.status} = 'scheduled'),
        max(coalesce(${articles.scheduledAt}, ${articles.updatedAt})) filter (
          where ${articles.status} not in ('published', 'archived')
            and (${articles.reviewStatus} in ('pending_review', 'approved'))
            ${distributedDraftIds.length ? sql`and ${notInArray(articles.id, distributedDraftIds)}` : sql``}
        )
      )`,
    })
    .from(articles)
    .where(and(...floorWhere))
    .groupBy(articles.authorId);

  const gapResetByWriter = await getWriterGapResetAt(scheduledWriterIds);
  const floorByWriter = new Map(
    floorRows.map((row) => [
      row.authorId,
      applyGapReset(parseDbTimestamp(row.floor), row.authorId ? gapResetByWriter.get(row.authorId) : null),
    ]),
  );

  const now = new Date();
  const result: Record<string, { weekday: number; publishTime: string; nextSlot: string }> = {};
  for (const schedule of schedules) {
    if (result[schedule.writerId]) continue;
    const nextSlot = computeNextSlot(
      schedule.weekday,
      schedule.publishTime,
      floorByWriter.get(schedule.writerId) ?? null,
      now,
    );
    if (!nextSlot) continue;
    result[schedule.writerId] = {
      weekday: schedule.weekday,
      publishTime: schedule.publishTime,
      nextSlot: nextSlot.toISOString(),
    };
  }
  return result;
}

export type WriterArticleRow = {
  id: string;
  title: string;
  slug: string | null;
  status: string;
  reviewStatus: string | null;
  publishedAt: string | null;
  scheduledAt: string | null;
  createdAt: string | null;
  views: number;
  likes: number;
  comments: number;
};

export async function getWriterArticlesWithStats(
  writerId: string,
  page: number,
  limit: number,
): Promise<{
  writer: { id: string; name: string; profileImageUrl: string | null } | null;
  articles: WriterArticleRow[];
  totals: { totalArticles: number; totalViews: number; totalLikes: number; totalComments: number };
  pagination: { page: number; limit: number; total: number };
}> {
  const [writerRow] = await fetchWriterUsers(writerId);
  if (!writerRow) {
    return {
      writer: null,
      articles: [],
      totals: { totalArticles: 0, totalViews: 0, totalLikes: 0, totalComments: 0 },
      pagination: { page, limit, total: 0 },
    };
  }

  const baseWhere = and(eq(articles.articleType, "opinion"), eq(articles.authorId, writerId));

  const [rows, [totals]] = await Promise.all([
    db
      .select({
        id: articles.id,
        title: articles.title,
        slug: articles.slug,
        status: articles.status,
        reviewStatus: articles.reviewStatus,
        publishedAt: articles.publishedAt,
        scheduledAt: articles.scheduledAt,
        createdAt: articles.createdAt,
        views: articles.views,
        likes: sql<number>`(select count(*)::int from reactions r where r.article_id = ${articles.id} and r.type = 'like')`,
        comments: sql<number>`(select count(*)::int from comments c where c.article_id = ${articles.id})`,
      })
      .from(articles)
      .where(baseWhere)
      .orderBy(desc(sql`coalesce(${articles.publishedAt}, ${articles.scheduledAt}, ${articles.createdAt})`))
      .limit(limit)
      .offset((page - 1) * limit),
    db
      .select({
        totalArticles: sql<number>`count(*)::int`,
        totalViews: sql<number>`coalesce(sum(${articles.views}) filter (where ${articles.status} = 'published'), 0)::int`,
        totalLikes: sql<number>`coalesce((select count(*)::int from reactions r join articles a2 on a2.id = r.article_id where a2.author_id = ${writerId} and a2.article_type = 'opinion' and r.type = 'like'), 0)`,
        totalComments: sql<number>`coalesce((select count(*)::int from comments c join articles a3 on a3.id = c.article_id where a3.author_id = ${writerId} and a3.article_type = 'opinion'), 0)`,
      })
      .from(articles)
      .where(baseWhere),
  ]);

  return {
    writer: {
      id: writerRow.id,
      name:
        [writerRow.firstName, writerRow.lastName].filter(Boolean).join(" ") ||
        writerRow.email ||
        writerRow.id,
      profileImageUrl: writerRow.profileImageUrl,
    },
    articles: rows.map((r) => ({
      ...r,
      publishedAt: r.publishedAt ? new Date(r.publishedAt).toISOString() : null,
      scheduledAt: r.scheduledAt ? new Date(r.scheduledAt).toISOString() : null,
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
    })),
    totals: totals ?? { totalArticles: 0, totalViews: 0, totalLikes: 0, totalComments: 0 },
    pagination: { page, limit, total: totals?.totalArticles ?? 0 },
  };
}

export type WriterActivePipelineArticle = {
  id: string;
  title: string;
  status: string;
  reviewStatus: string | null;
  scheduledAt: string | null;
  updatedAt: string | null;
  stage: "scheduled" | "pending_review" | "approved";
};

export function formatActivePipelineBlockMessage(active: WriterActivePipelineArticle): string {
  if (active.stage === "scheduled") {
    return `يوجد لديك مقالة مجدولة للنشر حالياً («${active.title}») — يمكنك حفظ مسودة، لكن لا يمكن إرسالها حتى يتم نشر المقالة المجدولة.`;
  }
  return `يوجد لديك مقالة في انتظار مراجعة وجدولة هيئة التحرير («${active.title}») — يمكنك حفظ مسودة، لكن لا يمكن إرسالها حتى يكتمل نشر المقالة الحالية.`;
}

export async function assertOpinionAuthorPipelineOpen(
  writerId: string | null | undefined,
  articleType: string | null | undefined,
  excludeArticleId?: string,
): Promise<{ ok: true } | { ok: false; status: number; message: string; code: string }> {
  if (articleType !== "opinion" || !writerId) return { ok: true };
  const active = await getWriterActivePipelineArticle(writerId, excludeArticleId);
  if (!active) return { ok: true };
  return {
    ok: false,
    status: 409,
    message: formatActivePipelineBlockMessage(active),
    code: "OPINION_PIPELINE_BUSY",
  };
}

/**
 * يتحقق مما إذا كان للكاتب مقال رأي قيد المراجعة/الاعتماد أو مجدول للنشر حالياً.
 * يُستخدم عند الإرسال فقط؛ حفظ المسودة يبقى متاحاً.
 */
export async function getWriterActivePipelineArticle(
  writerId: string,
  excludeArticleId?: string,
): Promise<WriterActivePipelineArticle | null> {
  if (!writerId) return null;
  const conditions = [
    eq(articles.articleType, "opinion"),
    eq(articles.authorId, writerId),
    or(
      eq(articles.status, "scheduled"),
      and(
        eq(articles.status, "draft"),
        or(awaitingEditorialSql, eq(articles.reviewStatus, "approved")),
      ),
    ),
  ];
  if (excludeArticleId) {
    conditions.push(sql`${articles.id} <> ${excludeArticleId}`);
  }
  const [row] = await db
    .select({
      id: articles.id,
      title: articles.title,
      status: articles.status,
      reviewStatus: articles.reviewStatus,
      scheduledAt: articles.scheduledAt,
      updatedAt: articles.updatedAt,
    })
    .from(articles)
    .where(and(...conditions))
    .orderBy(
      desc(sql`case when ${articles.status} = 'scheduled' then 1 else 0 end`),
      desc(articles.scheduledAt),
      desc(articles.updatedAt),
    )
    .limit(1);

  if (!row) return null;
  const stage: WriterActivePipelineArticle["stage"] =
    row.status === "scheduled"
      ? "scheduled"
      : row.reviewStatus === "approved"
        ? "approved"
        : "pending_review";
  return {
    id: row.id,
    title: row.title,
    status: row.status,
    reviewStatus: row.reviewStatus,
    scheduledAt: toIsoOrNull(row.scheduledAt),
    updatedAt: toIsoOrNull(row.updatedAt),
    stage,
  };
}

/**
 * إشعار الكاتب وهيئة التحرير عند إرسال مقال رأي للمراجعة والجدولة (وليس عند الجدولة).
 */
export async function notifyOpinionArticleSubmittedForReview(article: {
  id: string;
  title: string;
  slug: string;
  authorId: string | null;
}): Promise<void> {
  if (!article.authorId) return;
  try {
    const { authorName } = await loadOpinionDraftAuthorName(article.authorId);

    const titleText = "تم إرسال مقالتك لهيئة التحرير";
    const bodyText = `وصلت مقالتك «${article.title}» إلى هيئة التحرير، وهي الآن في انتظار المراجعة وتحديد موعد الجدولة.`;

    await db.insert(notificationsInbox).values({
      userId: article.authorId,
      type: "OpinionSubmittedForReview",
      title: titleText,
      body: bodyText,
      deeplink: "/dashboard/opinion-author",
      read: false,
      metadata: {
        articleId: article.id,
        articleTitle: article.title,
        articleSlug: article.slug,
      },
    });

    const { notificationBus } = await import("../notificationBus");
    notificationBus.emit("new-notification", {
      userId: article.authorId,
      type: "OpinionSubmittedForReview",
      title: titleText,
      body: bodyText,
    });

    const { nextSlot, notice: deskNotice } = await buildOpinionDraftDeskNotice({
      articleId: article.id,
      articleTitle: article.title,
      authorId: article.authorId,
      authorName,
    });

    const { sendDraftSubmittedNotification } = await import("../notificationService");
    await sendDraftSubmittedNotification(
      { id: article.id, title: article.title, slug: article.slug },
      authorName,
      article.authorId,
      {
        title: deskNotice.title,
        body: deskNotice.body,
        metadata: { articleType: "opinion", nextSlot },
      },
    );

    // مركز تنبيهات «مكتب سبق» (الخط الزمني).
    void import("./staffDeskEventsService")
      .then(({ recordOpinionDraftEvent }) =>
        recordOpinionDraftEvent({
          articleId: article.id,
          title: article.title,
          authorId: article.authorId,
          authorName,
        }),
      )
      .catch((err) => console.error("[opinion-writers] desk timeline event failed:", err));

    // تطبيق الديسك وبريد البوت في الخلفية: لا يؤخّران ولا يُفشلان الإرسال.
    void notifyOpinionDraftDeskChannels({
      articleId: article.id,
      articleTitle: article.title,
      authorId: article.authorId,
      authorName,
      nextSlot,
      notice: deskNotice,
    });
  } catch (err) {
    console.error("[opinion-writers] notifyOpinionArticleSubmittedForReview failed:", err);
  }
}

async function loadOpinionDraftAuthorName(authorId: string): Promise<{ authorName: string }> {
  const [author] = await db
    .select({ firstName: users.firstName, lastName: users.lastName })
    .from(users)
    .where(eq(users.id, authorId))
    .limit(1);
  const authorName = author
    ? [author.firstName, author.lastName].filter(Boolean).join(" ") || "كاتب رأي"
    : "كاتب رأي";
  return { authorName };
}

/** نص تنبيه المكتب + الموعد الثابت القادم (يُستثنى المقال نفسه من «الأرضية» حتى لا يحجز موعده بنفسه). */
async function buildOpinionDraftDeskNotice(input: {
  articleId: string;
  articleTitle: string;
  authorId: string;
  authorName: string;
}): Promise<{ nextSlot: string | null; notice: ReturnType<typeof buildOpinionDraftNotice> }> {
  let nextSlot: string | null = null;
  try {
    nextSlot = (await getNextSlotForWriter(input.authorId, input.articleId))?.nextSlot ?? null;
  } catch (slotErr) {
    console.error("[opinion-writers] next slot for submit notice failed:", slotErr);
  }
  const notice = buildOpinionDraftNotice({
    authorName: input.authorName,
    articleTitle: input.articleTitle,
    nextSlot,
  });
  return { nextSlot, notice };
}

export interface OpinionDraftDeskChannelsResult {
  /** عدد أجهزة تطبيق الديسك التي قبلت الـ push. */
  pushSent: number;
  /** عدد مستلمي بريد البوت المهيّئين. */
  emailRecipients: number;
  /** وصل البريد لمستلم واحد على الأقل (حسب مزوّد البريد). */
  emailSent: boolean;
}

/**
 * إعادة تنبيه المكتب لمسودة رأي قائمة (POST /api/v1/staff/opinion/:id/renotify):
 * نفس نص التنبيه، ويُرسل push الديسك وبريد البوت فقط — بلا إشعار للكاتب ولا
 * إشعارات المحررين داخل الموقع ولا أي كتابة على المقال.
 */
export async function resendOpinionDraftDeskAlert(article: {
  id: string;
  title: string;
  authorId: string | null;
}): Promise<OpinionDraftDeskChannelsResult> {
  const { authorName } = article.authorId
    ? await loadOpinionDraftAuthorName(article.authorId)
    : { authorName: "كاتب رأي" };
  const { nextSlot, notice } = article.authorId
    ? await buildOpinionDraftDeskNotice({
        articleId: article.id,
        articleTitle: article.title,
        authorId: article.authorId,
        authorName,
      })
    : { nextSlot: null, notice: buildOpinionDraftNotice({ authorName, articleTitle: article.title, nextSlot: null }) };
  return notifyOpinionDraftDeskChannels({
    articleId: article.id,
    articleTitle: article.title,
    authorId: article.authorId,
    authorName,
    nextSlot,
    notice,
  });
}

/**
 * Push «مكتب سبق» لمن يملك opinion.review أو articles.schedule، وبريد
 * `[sabq-desk] type=opinion_draft id=<articleId>` لمستلمي بوت الديسك
 * (DESK_BOT_ALERT_EMAILS + editor_alerts.deskBotAlertEmails). لا يرمي.
 */
export async function notifyOpinionDraftDeskChannels(input: {
  articleId: string;
  articleTitle: string;
  authorId: string | null;
  authorName: string;
  nextSlot: string | null;
  notice: { title: string; body: string; slotLine: string };
}): Promise<OpinionDraftDeskChannelsResult> {
  const deskBotAlerts = await import("./deskBotAlerts");
  const [pushSent, email] = await Promise.all([
    (async (): Promise<number> => {
      try {
        const { notifyStaffDeskOfOpinionDraft } = await import("./staffAppPushService");
        const sent = await notifyStaffDeskOfOpinionDraft({
          articleId: input.articleId,
          title: input.notice.title,
          body: input.notice.body,
          authorId: input.authorId,
          nextSlot: input.nextSlot,
        });
        return Number(sent) || 0;
      } catch (pushErr) {
        console.error("[opinion-writers] desk push for opinion draft failed:", pushErr);
        return 0;
      }
    })(),
    (async (): Promise<{ recipients: number; delivered: number }> => {
      try {
        const recipients = await deskBotAlerts.getDeskBotAlertRecipients();
        if (recipients.length === 0) return { recipients: 0, delivered: 0 };
        const payload = deskBotAlerts.buildDeskOpinionDraftAlertEmail({
          articleId: input.articleId,
          articleTitle: input.articleTitle,
          authorName: input.authorName,
          authorId: input.authorId,
          slotLine: input.notice.slotLine,
          nextSlotIso: input.nextSlot,
        });
        const delivered = await deskBotAlerts.sendDeskAlertEmails(
          recipients,
          payload,
          "[opinion-writers] desk bot email",
        );
        return { recipients: recipients.length, delivered: Number(delivered) || 0 };
      } catch (mailErr) {
        console.error("[opinion-writers] desk bot email for opinion draft failed:", mailErr);
        return { recipients: 0, delivered: 0 };
      }
    })(),
    (async (): Promise<void> => {
      try {
        const authorDisplayName =
          input.authorName?.trim() && input.authorName.trim() !== "كاتب رأي"
            ? input.authorName.trim()
            : null;
        await deskBotAlerts.sendDeskAlertWebhook(
          {
            type: "opinion_draft",
            id: input.articleId,
            title: deskBotAlerts.clipDeskAlertExcerpt(input.articleTitle || "مقال رأي", 120),
            author: authorDisplayName,
            url: deskBotAlerts.buildDeskOpinionDraftAlertUrl(input.articleId),
          },
          { logPrefix: "[opinion-writers] desk bot webhook" },
        );
      } catch (webhookErr) {
        console.warn("[opinion-writers] desk bot webhook for opinion draft failed:", webhookErr);
      }
    })(),
  ]);
  return { pushSent, emailRecipients: email.recipients, emailSent: email.delivered > 0 };
}

export type OpinionWriterGapConflict = {
  articleId: string;
  title: string | null;
  status: string;
  at: Date;
};

/**
 * مقالات الكاتب نفسه (عدا المقال نفسه) التي تخرق الفاصل الأسبوعي مع الموعد.
 * المصدر الوحيد لرفض 409 في الجدولة ولتحذير writer_gap في slot-check.
 */
export async function findWriterGapConflicts(
  articleId: string,
  authorId: string | null | undefined,
  scheduledAt: Date,
): Promise<OpinionWriterGapConflict[]> {
  if (!authorId) return [];
  const others = await db
    .select({
      id: articles.id,
      title: articles.title,
      status: articles.status,
      reviewStatus: articles.reviewStatus,
      publishedAt: articles.publishedAt,
      scheduledAt: articles.scheduledAt,
      updatedAt: articles.updatedAt,
    })
    .from(articles)
    .where(and(
      eq(articles.articleType, "opinion"),
      eq(articles.authorId, authorId),
      sql`${articles.id} <> ${articleId}`,
    ));
  const resetAt = (await getWriterGapResetAt([authorId])).get(authorId);
  const counted = resetAt
    ? others.filter((row) => {
        const instant = occupiedScheduleInstantOf(row);
        return !instant || instant.getTime() >= resetAt.getTime();
      })
    : others;
  return findScheduleGapConflicts(scheduledAt, counted).map(({ row, at }) => ({
    articleId: row.id,
    title: row.title ?? null,
    status: row.status,
    at,
  }));
}

/**
 * جدولة مقال رأي معتمد لموعد مستقبلي (بديل النشر الفوري).
 * يلتقطه ناشر المجدولات في notificationWorker كل دقيقتين.
 * overrideWeeklyGap يتخطى فحص الفاصل الأسبوعي فقط؛ بقية الشروط كما هي.
 */
export async function scheduleApprovedOpinionArticle(
  articleId: string,
  scheduledAt: Date,
  options: { overrideWeeklyGap?: boolean } = {},
): Promise<
  | {
      ok: true;
      article: {
        id: string;
        title: string;
        slug: string;
        englishSlug: string | null;
        articleType: string | null;
        status: string;
        scheduledAt: Date | null;
        publishedAt: Date | null;
        authorId: string | null;
        reporterId: string | null;
        submitterId: string | null;
      };
      /** true فقط إذا وُجد تعارض فعلي وتخطاه overrideWeeklyGap. */
      overrodeWeeklyGap: boolean;
    }
  | { ok: false; status: number; message: string }
> {
  const [existing] = await db
    .select({
      id: articles.id,
      status: articles.status,
      reviewStatus: articles.reviewStatus,
      authorId: articles.authorId,
    })
    .from(articles)
    .where(and(eq(articles.id, articleId), eq(articles.articleType, "opinion")))
    .limit(1);
  if (!existing) return { ok: false, status: 404, message: "مقال الرأي غير موجود" };
  if (existing.reviewStatus !== "approved" && existing.reviewStatus !== "pending_review")
    return { ok: false, status: 400, message: "يجب اعتماد المقال قبل جدولته" };
  if (existing.status === "published")
    return { ok: false, status: 400, message: "المقال منشور بالفعل" };
  if (scheduledAt.getTime() <= Date.now())
    return { ok: false, status: 400, message: "موعد الجدولة يجب أن يكون في المستقبل" };

  const gapConflicts = await findWriterGapConflicts(articleId, existing.authorId, scheduledAt);
  if (gapConflicts.length > 0 && options.overrideWeeklyGap !== true) {
    return {
      ok: false,
      status: 409,
      message: "هذا الموعد قريب من مقال آخر للكاتب نفسه. اختر أسبوعاً مختلفاً.",
    };
  }
  const overrodeWeeklyGap = gapConflicts.length > 0;

  const [updated] = await db
    .update(articles)
    .set({
      status: "scheduled",
      publishType: "scheduled",
      reviewStatus: "approved",
      scheduledAt,
      updatedAt: new Date(),
    })
    .where(eq(articles.id, articleId))
    .returning({
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      englishSlug: articles.englishSlug,
      articleType: articles.articleType,
      status: articles.status,
      scheduledAt: articles.scheduledAt,
      publishedAt: articles.publishedAt,
      authorId: articles.authorId,
      reporterId: articles.reporterId,
      submitterId: articles.submitterId,
    });
  if (overrodeWeeklyGap) {
    console.warn("[opinion-schedule] weekly gap overridden", {
      articleId,
      scheduledAt: scheduledAt.toISOString(),
      conflicts: gapConflicts.map((c) => c.articleId),
    });
  }
  return { ok: true, article: updated, overrodeWeeklyGap };
}

export type WriterScheduleBanner = {
  weekday: number;
  publishTime: string;
  nextPublishAt: string;
  submitDeadline: string;
  state: "ok" | "reminder" | "late";
  hasUpcoming: boolean;
  lastPublishedAt: string | null;
};

/** بيانات البانر الثابت في لوحة الكاتب. null = لا يوجد يوم مخصص فتُخفى الرسالة. */
export async function getWriterScheduleBanner(
  writerId: string,
): Promise<WriterScheduleBanner | null> {
  const [schedule] = await db
    .select()
    .from(opinionWriterSchedules)
    .where(eq(opinionWriterSchedules.writerId, writerId))
    .limit(1);
  if (!schedule || !schedule.active) return null;

  const now = new Date();
  const [agg] = await db
    .select({
      lastPublishedAt: sql<string | null>`max(${articles.publishedAt}) filter (where ${articles.status} = 'published')`,
      upcomingCount: sql<number>`count(*) filter (where ${articles.status} = 'scheduled' or (${articles.status} = 'draft' and (${awaitingEditorialSql} or ${articles.reviewStatus} = 'approved')))::int`,
      inReviewCount: sql<number>`count(*) filter (where ${articles.status} not in ('published', 'archived') and (${awaitingEditorialSql} or ${articles.reviewStatus} = 'approved'))::int`,
      maxScheduledAt: sql<string | null>`max(${articles.scheduledAt}) filter (where ${articles.status} = 'scheduled')`,
    })
    .from(articles)
    .where(and(eq(articles.articleType, "opinion"), eq(articles.authorId, writerId)));

  const lastPublishedAt = parseDbTimestamp(agg?.lastPublishedAt);
  const maxScheduledAt = parseDbTimestamp(agg?.maxScheduledAt);
  const hasInReview = (agg?.inReviewCount ?? 0) > 0;
  const hasUpcoming = (agg?.upcomingCount ?? 0) > 0 || hasInReview;

  const gapResetAt = (await getWriterGapResetAt([writerId])).get(writerId);
  const floor = applyGapReset(
    lastPublishedAt && maxScheduledAt
      ? new Date(Math.max(lastPublishedAt.getTime(), maxScheduledAt.getTime()))
      : lastPublishedAt ?? maxScheduledAt,
    gapResetAt,
  );
  const nextSlot = computeNextSlot(schedule.weekday, schedule.publishTime, floor, now);
  if (!nextSlot) return null;

  const submitDeadline = new Date(nextSlot.getTime() - SUBMIT_LEAD_MS);

  // فترة سماح: لا نُظهر "متأخر" لكاتب خُصص له يومه قبل أقل من أسبوع.
  // والمقال قيد المراجعة لا يُحسب متأخراً حتى لو فات موعد الإرسال.
  const scheduleIsFresh =
    schedule.createdAt != null && now.getTime() - schedule.createdAt.getTime() < 7 * DAY_MS;
  const state = resolveWriterScheduleBannerState({
    hasUpcoming,
    hasInReview,
    scheduleIsFresh,
    nowMs: now.getTime(),
    submitDeadlineMs: submitDeadline.getTime(),
    lastPublishedAtMs: lastPublishedAt ? lastPublishedAt.getTime() : null,
    reminderWindowMs: REMINDER_WINDOW_MS,
    lateAfterPublishMs: 8 * DAY_MS,
  });

  return {
    weekday: schedule.weekday,
    publishTime: schedule.publishTime,
    nextPublishAt: nextSlot.toISOString(),
    submitDeadline: submitDeadline.toISOString(),
    state,
    hasUpcoming,
    lastPublishedAt: lastPublishedAt ? lastPublishedAt.toISOString() : null,
  };
}

export type OpinionWeekBoardEntry = {
  writerId: string;
  name: string;
  /** موعد النشر المخصص في هذا الأسبوع (ISO) */
  slotAt: string;
  /** published نُشر · scheduled جُدول · arrived وصلت المسودة · missing لم تصل · late فات الموعد بلا نشر */
  state: "published" | "scheduled" | "arrived" | "missing" | "late";
  /** مقال الأسبوع إن وُجد (للفتح من الشريط) */
  articleId: string | null;
};

export type OpinionWeekBoardDay = {
  /** YYYY-MM-DD بتوقيت الرياض */
  date: string;
  weekday: number;
  entries: OpinionWeekBoardEntry[];
};

/** مسودة الكاتب تُحسب «وصلت» لموعد هذا الأسبوع إن حُفظت خلال هذه المدة */
const WEEK_BOARD_DRAFT_WINDOW_MS = 10 * DAY_MS;

/**
 * شريط أسبوع كتّاب الرأي في قائمة المسودات: سبعة أيام تبدأ اليوم بتوقيت الرياض،
 * وفي كل يوم الكتّاب المستحقون وحالة مقالهم. استعلامان فقط مهما كان عدد الكتّاب.
 */
export async function getOpinionWeekBoard(now: Date = new Date()): Promise<OpinionWeekBoardDay[]> {
  const today = riyadhDateParts(now);
  const days: OpinionWeekBoardDay[] = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(Date.UTC(today.y, today.m - 1, today.d + i));
    const date = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, "0")}-${String(day.getUTCDate()).padStart(2, "0")}`;
    return { date, weekday: day.getUTCDay(), entries: [] };
  });

  const schedules = await db
    .select({
      writerId: opinionWriterSchedules.writerId,
      weekday: opinionWriterSchedules.weekday,
      publishTime: opinionWriterSchedules.publishTime,
      firstName: users.firstName,
      lastName: users.lastName,
      email: users.email,
    })
    .from(opinionWriterSchedules)
    .innerJoin(users, eq(users.id, opinionWriterSchedules.writerId))
    .where(eq(opinionWriterSchedules.active, true));
  if (schedules.length === 0) return days;

  const windowStart = riyadhDateTime(today.y, today.m, today.d, "00:00");
  const windowEnd = new Date(windowStart.getTime() + 7 * DAY_MS);
  const draftSince = new Date(now.getTime() - WEEK_BOARD_DRAFT_WINDOW_MS);
  const writerIds = [...new Set(schedules.map((s) => s.writerId))];

  const rows = await db
    .select({
      id: articles.id,
      authorId: articles.authorId,
      status: articles.status,
      publishedAt: articles.publishedAt,
      scheduledAt: articles.scheduledAt,
      updatedAt: articles.updatedAt,
    })
    .from(articles)
    .where(and(
      eq(articles.articleType, "opinion"),
      inArray(articles.authorId, writerIds),
      or(
        and(eq(articles.status, "published"), gte(articles.publishedAt, windowStart)),
        and(eq(articles.status, "scheduled"), gte(articles.scheduledAt, windowStart)),
        and(eq(articles.status, "draft"), gte(articles.updatedAt, draftSince)),
      ),
    ))
    .orderBy(desc(articles.updatedAt));

  const byWriter = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!row.authorId) continue;
    const list = byWriter.get(row.authorId) ?? [];
    list.push(row);
    byWriter.set(row.authorId, list);
  }

  const dayKey = (d: Date) => {
    const p = riyadhDateParts(d);
    return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
  };

  for (const schedule of schedules) {
    const day = days.find((d) => d.weekday === schedule.weekday);
    if (!day) continue;
    const [y, m, d] = day.date.split("-").map(Number);
    const slotAt = riyadhDateTime(y, m, d, schedule.publishTime);
    const own = byWriter.get(schedule.writerId) ?? [];
    const published = own.find((a) => a.status === "published" && a.publishedAt && dayKey(a.publishedAt) === day.date);
    const scheduled = own.find((a) => a.status === "scheduled" && a.scheduledAt && a.scheduledAt < windowEnd);
    const draft = own.find((a) => a.status === "draft");
    const hit = published ?? scheduled ?? draft ?? null;
    const state: OpinionWeekBoardEntry["state"] = published
      ? "published"
      : scheduled
        ? "scheduled"
        : slotAt.getTime() <= now.getTime()
          ? "late"
          : draft
            ? "arrived"
            : "missing";
    const name = `${schedule.firstName ?? ""} ${schedule.lastName ?? ""}`.trim() || schedule.email || "كاتب";
    day.entries.push({ writerId: schedule.writerId, name, slotAt: slotAt.toISOString(), state, articleId: hit?.id ?? null });
  }

  for (const day of days) day.entries.sort((a, b) => a.slotAt.localeCompare(b.slotAt));
  return days;
}
