// طلبات تسجيل الناشرين (الرابط العام /publisher/register) — استعلامات Drizzle
// لمسارات server/routes/publisherApplications.ts (ADR-001).
// القبول ينشئ في معاملة واحدة: مستخدمًا بدور «publisher» + سجل الناشر + ربط الطلب،
// بنفس شكل مسار الإدارة POST /api/admin/publishers، مع كلمة مرور مؤقتة
// (mustChangePassword) تُرسل لبريد الدخول بدل كلمة يختارها المتقدم. وإن أنشأ المتقدم
// حساب قارئ بنفس البريد بعد التقديم حُوِّل الحساب نفسه (publisherLoginAccount).
import { and, count, desc, eq, sql } from "drizzle-orm";
import bcrypt from "bcrypt";
import { nanoid } from "nanoid";
import { db } from "../db";
import { invalidateUserPermissionCache } from "../rbac";
import { normalizePhone } from "./phoneAuth";
import { isPlainReader, loginEmailBlocked, loginEmailReader } from "./publisherLoginAccount";
import {
  publisherApplications,
  publisherCreditLogs,
  publisherCredits,
  publishers,
  roles,
  userRoles,
  users,
  type InsertPublisherApplication,
  type Publisher,
  type PublisherApplication,
} from "@shared/schema";
import {
  individualApprovalProblem,
  individualPackageName,
  type ApprovePublisherApplicationInput,
  type IndividualPackageSize,
} from "@shared/publisherApplications";

export class PublisherApplicationError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function hasPendingPublisherApplication(loginEmail: string, email: string): Promise<boolean> {
  const [row] = await db
    .select({ id: publisherApplications.id })
    .from(publisherApplications)
    .where(
      and(
        eq(publisherApplications.status, "pending"),
        sql`(lower(${publisherApplications.loginEmail}) = ${loginEmail.toLowerCase()} or lower(${publisherApplications.email}) = ${email.toLowerCase()})`,
      ),
    )
    .limit(1);
  return !!row;
}

/**
 * هل بريد الدخول مسجّل لحساب قائم في سبق؟ يُرفض عند التقديم (2026-12-02).
 * الحساب الذي يُنشأ بعد التقديم يعالجه القبول نفسه.
 */
export async function isLoginEmailRegistered(loginEmail: string): Promise<boolean> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(sql`lower(${users.email}) = ${loginEmail.trim().toLowerCase()}`)
    .limit(1);
  return !!row;
}

export async function createPublisherApplication(
  data: InsertPublisherApplication,
): Promise<PublisherApplication> {
  try {
    const [row] = await db
      .insert(publisherApplications)
      .values({ ...data, email: data.email.toLowerCase(), loginEmail: data.loginEmail.toLowerCase() })
      .returning();
    return row;
  } catch (error) {
    // الفهرسان الفريدان الجزئيان يرفضان طلبًا معلقًا ثانيًا وصل مع الأول في اللحظة نفسها.
    const code = (error as { code?: string; cause?: { code?: string } })?.code
      ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") {
      throw new PublisherApplicationError(409, "لديكم طلب قيد المراجعة بنفس البريد. سنرد عليكم قريبًا.");
    }
    throw error;
  }
}

export type PublisherApplicationRow = PublisherApplication & {
  /** حساب يمنع القبول: فريق سبق أو وكالة أو حساب موقوف. */
  loginEmailInUse: boolean;
  /** حساب قارئ عادي يُحوَّل إلى ناشر عند القبول. */
  loginEmailReader: boolean;
  reviewerName: string | null;
};

const loginEmailInUse = loginEmailBlocked(publisherApplications.loginEmail);
const loginEmailIsReader = loginEmailReader(publisherApplications.loginEmail);
const reviewerName = sql<string | null>`(select trim(coalesce(u.first_name,'') || ' ' || coalesce(u.last_name,'')) from users u where u.id = ${publisherApplications.reviewedBy})`;

export async function listPublisherApplications(status?: string): Promise<{
  applications: PublisherApplicationRow[];
  counts: { pending: number; approved: number; rejected: number };
}> {
  const where = status && status !== "all" ? eq(publisherApplications.status, status) : undefined;
  const select = () =>
    db.select({ application: publisherApplications, loginEmailInUse, loginEmailReader: loginEmailIsReader, reviewerName }).from(publisherApplications);
  // كل الطلبات المعلقة دائمًا (لا يختفي طلب ينتظر المراجعة)، وأحدث 200 من المراجَعة.
  const applications =
    where
      ? await select().where(where).orderBy(desc(publisherApplications.createdAt)).limit(500)
      : [
          ...(await select()
            .where(eq(publisherApplications.status, "pending"))
            .orderBy(desc(publisherApplications.createdAt))),
          ...(await select()
            .where(sql`${publisherApplications.status} <> 'pending'`)
            .orderBy(desc(publisherApplications.createdAt))
            .limit(200)),
        ];

  const statusRows = await db
    .select({ status: publisherApplications.status, n: count() })
    .from(publisherApplications)
    .groupBy(publisherApplications.status);
  const counts = { pending: 0, approved: 0, rejected: 0 };
  for (const r of statusRows) {
    if (r.status in counts) counts[r.status as keyof typeof counts] = Number(r.n);
  }

  return {
    applications: applications.map((r) => ({
      ...r.application,
      loginEmailInUse: Boolean(r.loginEmailInUse),
      loginEmailReader: Boolean(r.loginEmailReader),
      reviewerName: r.reviewerName || null,
    })),
    counts,
  };
}

export async function getPublisherApplication(id: string): Promise<PublisherApplication | undefined> {
  const [row] = await db.select().from(publisherApplications).where(eq(publisherApplications.id, id));
  return row;
}

export async function approvePublisherApplication(
  id: string,
  reviewerId: string,
  settings: ApprovePublisherApplicationInput,
): Promise<{
  application: PublisherApplication;
  publisher: Publisher;
  temporaryPassword: string;
  userId: string;
  readerUpgraded: boolean;
}> {
  const temporaryPassword = `${nanoid(4)}-${nanoid(4)}-${nanoid(4)}`;
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);

  const result = await db.transaction(async (tx) => {
    const [application] = await tx
      .select()
      .from(publisherApplications)
      .where(eq(publisherApplications.id, id))
      .for("update");
    if (!application) throw new PublisherApplicationError(404, "الطلب غير موجود");
    if (application.status !== "pending") throw new PublisherApplicationError(400, "تمت معالجة هذا الطلب مسبقًا");

    const loginEmail = application.loginEmail.toLowerCase().trim();
    const [existing] = await tx
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        emailVerified: users.emailVerified,
        phoneNumber: users.phoneNumber,
      })
      .from(users)
      .where(sql`lower(${users.email}) = ${loginEmail}`)
      .limit(1)
      .for("update");
    const individual = application.kind === "individual";
    const packageProblem = individualApprovalProblem(application.kind, settings.packageCredits);
    if (packageProblem) throw new PublisherApplicationError(400, packageProblem);

    const [reader] = existing ? await tx.select({ ok: isPlainReader(existing.id) }).from(roles).limit(1) : [];
    if (existing && !reader?.ok) {
      throw new PublisherApplicationError(
        409,
        individual
          ? "بريد الدخول لحساب من فريق سبق أو وكالة أو حساب موقوف. اطلب بريدًا مختلفًا أو عالج الحساب من إدارة المستخدمين."
          : "بريد الدخول لحساب من فريق سبق أو وكالة أو حساب موقوف. اطلب من الوكالة بريدًا مختلفًا أو عالج الحساب من إدارة المستخدمين.",
      );
    }

    const [publisherRole] = await tx.select({ id: roles.id }).from(roles).where(eq(roles.name, "publisher")).limit(1);
    if (!publisherRole) throw new PublisherApplicationError(500, "دور الناشر غير موجود في النظام");

    const userId = existing?.id ?? nanoid();
    const account = {
      passwordHash,
      role: "publisher",
      isProfileComplete: true,
      status: "active",
      emailVerified: true,
      mustChangePassword: true,
    };
    if (existing) {
      // الجوال وسيلة دخول، وقد يكون أضاف البريد إلى الحساب غير صاحبه قبل أن يوثقه دخول
      // Google: لا يبقى إلا جوال الطلب نفسه. والتحقق بخطوتين يُزال إن لم يُوثَّق البريد.
      // كلمة المرور تتبدل والجلسات تُلغى في كل الأحوال.
      const phone = normalizePhone(existing.phoneNumber ?? "");
      const keepsPhone = !!phone && phone === normalizePhone(application.phoneNumber);
      await tx
        .update(users)
        .set({
          ...account,
          firstName: existing.firstName || application.loginFirstName,
          lastName: existing.lastName || application.loginLastName,
          ...(keepsPhone ? {} : { phoneNumber: null, phoneVerified: false }),
          ...(existing.emailVerified
            ? {}
            : { twoFactorEnabled: false, twoFactorSecret: null, twoFactorBackupCodes: null }),
        })
        .where(eq(users.id, userId));
    } else {
      await tx.insert(users).values({
        ...account,
        id: userId,
        email: loginEmail,
        firstName: application.loginFirstName,
        lastName: application.loginLastName,
        authProvider: "local",
      });
    }
    await tx.insert(userRoles).values({ userId, roleId: publisherRole.id, assignedBy: reviewerId });

    const [publisher] = await tx
      .insert(publishers)
      .values({
        userId,
        kind: individual ? "individual" : "organization",
        agencyName: application.agencyName,
        agencyNameEn: application.agencyNameEn,
        contactPerson: application.contactPerson,
        contactPersonEn: application.contactPersonEn,
        phoneNumber: application.phoneNumber,
        email: application.email,
        logoUrl: application.logoUrl,
        commercialRegistration: individual ? null : application.commercialRegistration,
        taxNumber: individual ? null : application.taxNumber,
        address: individual ? null : application.address,
        isActive: settings.isActive ?? true,
        autoPublish: settings.autoPublish ?? false,
        publishingEndsAt: settings.publishingEndsAt ? new Date(`${settings.publishingEndsAt}T23:59:59+03:00`) : null,
        notes: settings.notes ?? null,
      })
      .returning();

    if (individual && (settings.packageCredits === 10 || settings.packageCredits === 15)) {
      const size = settings.packageCredits as IndividualPackageSize;
      const expiry = settings.publishingEndsAt ? new Date(`${settings.publishingEndsAt}T23:59:59+03:00`) : null;
      const packageName = individualPackageName(size);
      const [credit] = await tx.insert(publisherCredits).values({
        publisherId: publisher.id,
        packageName,
        totalCredits: size,
        usedCredits: 0,
        remainingCredits: size,
        isUnlimited: false,
        period: "one-time",
        startDate: new Date(),
        expiryDate: expiry,
        isActive: true,
        currency: "SAR",
        createdBy: reviewerId,
        notes: "باقة الفرد عند قبول الطلب",
      }).returning();
      await tx.insert(publisherCreditLogs).values({
        publisherId: publisher.id,
        creditPackageId: credit.id,
        actionType: "credit_added",
        creditsBefore: 0,
        creditsChanged: size,
        creditsAfter: size,
        performedBy: reviewerId,
        notes: `تمت إضافة باقة ${packageName}`,
      });
    }

    const [updated] = await tx
      .update(publisherApplications)
      .set({
        status: "approved",
        reviewedBy: reviewerId,
        reviewedAt: new Date(),
        reviewNotes: settings.notes ?? null,
        createdPublisherId: publisher.id,
        createdUserId: userId,
      })
      .where(and(eq(publisherApplications.id, id), eq(publisherApplications.status, "pending")))
      .returning();
    if (!updated) throw new PublisherApplicationError(400, "تمت معالجة هذا الطلب مسبقًا");

    return { application: updated, publisher, temporaryPassword, userId, readerUpgraded: !!existing };
  });

  if (result.readerUpgraded) {
    // القبول ثبت؛ تعثر إلغاء الجلسات لا يمنع إرسال بيانات الدخول.
    try {
      const { invalidateAllUserSessions } = await import("../auth");
      await invalidateAllUserSessions(result.userId);
    } catch (error) {
      console.error("[Publisher Applications] session revocation after upgrade failed:", error);
    }
    invalidateUserPermissionCache(result.userId);
  }
  return result;
}

export async function rejectPublisherApplication(
  id: string,
  reviewerId: string,
  reason: string,
): Promise<PublisherApplication> {
  const [row] = await db
    .update(publisherApplications)
    .set({ status: "rejected", reviewedBy: reviewerId, reviewedAt: new Date(), reviewNotes: reason })
    .where(and(eq(publisherApplications.id, id), eq(publisherApplications.status, "pending")))
    .returning();
  if (!row) {
    const exists = await getPublisherApplication(id);
    throw new PublisherApplicationError(exists ? 400 : 404, exists ? "تمت معالجة هذا الطلب مسبقًا" : "الطلب غير موجود");
  }
  return row;
}
