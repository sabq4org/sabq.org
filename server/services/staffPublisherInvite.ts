import { and, eq } from "drizzle-orm";
import { publisherApplications, publishers, users } from "@shared/schema";
import { db } from "../db";
import { sendEmailNotification } from "./email";
import { latestApplicationMailSent, StaffPublishersError } from "./staffPublishersService";

// An approval is already final. Follow-up can only send instructions to the
// original login address. It neither repeats approval nor changes credentials.
export async function retryPublisherInvite(id: string): Promise<boolean> {
  const [row] = await db.select({ email: users.email, login: publisherApplications.loginEmail })
    .from(publisherApplications)
    .innerJoin(users, eq(users.id, publisherApplications.createdUserId))
    .innerJoin(publishers, and(eq(publishers.id, publisherApplications.createdPublisherId), eq(publishers.userId, users.id)))
    .where(and(eq(publisherApplications.id, id), eq(publisherApplications.status, "approved"),
      eq(publishers.isActive, true), eq(users.status, "active")))
    .limit(1);
  if (!row?.email || row.email.trim().toLowerCase() !== row.login.trim().toLowerCase()
      || (await latestApplicationMailSent([id])).get(id) !== false) {
    throw new StaffPublishersError(409, "conflict", "لا توجد دعوة متعثرة قابلة لإعادة الإرسال لهذا الطلب.");
  }
  const url = "https://sabq.org/forgot-password";
  const instructions = "أهلًا بك في ناشري سبق. تم قبول طلب انضمام وكالتك. لتعيين كلمة مرور، أدخل بريدك هذا في صفحة استعادة كلمة المرور واتبع التعليمات التي ستصلك.";
  try {
    const result = await sendEmailNotification({
      to: row.email,
      subject: "تعليمات الدخول إلى بوابة ناشري سبق",
      text: instructions + "\n" + url,
      html: '<div dir="rtl" lang="ar"><p>' + instructions + '</p><a href="' + url + '">تعيين كلمة المرور</a></div>',
    });
    return result.success;
  } catch {
    return false;
  }
}
