// حساب سبق القائم على بريد دخول طلب الناشر: هل يُحوَّل إلى ناشر عند القبول أم يمنعه؟
// التقديم يرفض البريد المسجّل، لكن المتقدم قد يدخل سبق (Google مثلًا) بعد الإرسال
// وقبل المراجعة فيُنشأ له حساب قارئ بنفس البريد (2026-12-23). القارئ العادي يُحوَّل
// حسابه نفسه، مثل قبول المراسل؛ وحسابات الفريق والوكالات والموقوفة تبقى مانعة.
import { sql, type SQL, type SQLWrapper } from "drizzle-orm";

const READER_ROLES = sql`('reader', 'user', 'subscriber')`;

/** شرط على صف users بالاسم المستعار u. مصدر واحد للقائمة والقبول حتى لا يختلفا. */
const plainReader = sql`(
  lower(coalesce(nullif(u.role, ''), 'reader')) in ${READER_ROLES}
  and u.status in ('active', 'pending')
  and u.deleted_at is null
  and not u.account_locked
  and u.linked_publisher_id is null
  and not exists (select 1 from publishers p where p.user_id = u.id)
  and not exists (
    select 1 from user_roles ur join roles r on r.id = ur.role_id
    where ur.user_id = u.id and lower(r.name) not in ${READER_ROLES}
  )
)`;

/** يوجد حساب بهذا البريد لا يجوز تحويله، فلن يكتمل القبول. */
export function loginEmailBlocked(email: SQLWrapper): SQL<boolean> {
  return sql<boolean>`exists (select 1 from users u where lower(u.email) = lower(${email}) and not ${plainReader})`;
}

/** يوجد حساب قارئ عادي بهذا البريد، سيُحوَّل إلى ناشر عند القبول. */
export function loginEmailReader(email: SQLWrapper): SQL<boolean> {
  return sql<boolean>`exists (select 1 from users u where lower(u.email) = lower(${email}) and ${plainReader})`;
}

/** هل حساب المستخدم هذا قارئ عادي يجوز تحويله؟ */
export function isPlainReader(userId: string): SQL<boolean> {
  return sql<boolean>`exists (select 1 from users u where u.id = ${userId} and ${plainReader})`;
}
