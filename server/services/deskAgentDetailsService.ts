// تفاصيل وكيل في «غرفة الوكلاء» — GET {/api/desk,/api/v1/staff}/agents/:id/today (2026-12-01).
// قراءة فقط: ما فعله الوكيل اليوم (يوم الرياض) صفًّا صفًّا، مع اسم الموظف المرتبط.
// أسماء فقط، لا بريد ولا هواتف. الحد DESK_AGENT_DETAIL_LIMIT صفًّا لكل وكيل.
// المنطق الخالص (الصلاحية والملخص والتجميع) في shared/deskAgents.ts.

import { sql, type SQL } from "drizzle-orm";
import {
  DESK_AGENT_DETAIL_LIMIT,
  DESK_AGENT_META,
  deskAgentStats,
  deskMetaLine,
  deskPersonName,
  groupDeskAgentItems,
  riyadhClock,
  riyadhDayLabel,
  riyadhPeriodLabel,
  summarizeDeskAgentDetail,
  type DeskAgentDetailItem,
  type DeskAgentDetailResponse,
  type DeskAgentId,
  type DeskAgentTagTone,
} from "@shared/deskAgents";
import { DUTY_ALERT_KINDS, DUTY_ALERT_LABELS, dutyAlertText, type DutyAlertKind } from "@shared/contentDutyAlerts";
import type { StaffCapabilities } from "@shared/staffApp";
import { db } from "../db";
import { riyadhDayRange } from "../utils/riyadhDay";
import { resolveDutyViewer, rosteredIdsNow } from "./contentDuty/dutyMetricsService";

type Row = Record<string, unknown>;

const FETCH = DESK_AGENT_DETAIL_LIMIT + 1;

function str(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s ? s : null;
}

function iso(v: unknown): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function clip(text: string | null, max = 220): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function siteUrl(): string {
  return (process.env.PUBLIC_SITE_URL || process.env.FRONTEND_URL || "https://sabq.org").replace(/\/+$/, "");
}

/** رابط الصفحة العامة للمادة المنشورة فقط. */
export function deskPublicUrl(kind: "ar" | "en" | "ur" | "opinion", status: unknown, slug: unknown): string | null {
  const s = str(slug);
  if (status !== "published" || !s) return null;
  const path = kind === "en" ? "en/article" : kind === "ur" ? "ur/article" : kind === "opinion" ? "opinion" : "article";
  return `${siteUrl()}/${path}/${encodeURIComponent(s)}`;
}

function tag(label: string, tone: DeskAgentTagTone): DeskAgentDetailItem["tag"] {
  return { label, tone };
}

async function rows(query: SQL): Promise<Row[]> {
  const result = await db.execute<Row>(query);
  return result.rows;
}

interface ReadResult {
  items: DeskAgentDetailItem[];
  groupLabel?: (key: string) => string;
  groupStyle?: DeskAgentDetailResponse["groupStyle"];
}

interface ReadContext {
  start: Date;
  now: Date;
  capabilities: StaffCapabilities;
  userId: string;
}

// ── بوت النشر: أخبار source=bot نُشرت اليوم، ومن نشرها عبر «نشر سبق» ──
async function readPublisher({ start }: ReadContext): Promise<ReadResult> {
  const r = await rows(sql`
    SELECT a.id, a.title, a.slug, a.english_slug, a.status, a.published_at,
           c.name_ar AS category, u.first_name, u.last_name
      FROM articles a
      LEFT JOIN categories c ON c.id = a.category_id
      LEFT JOIN LATERAL (
        SELECT o.actor_key FROM article_publish_operations o
         WHERE o.article_id = a.id AND o.status = 'succeeded' AND o.actor_key LIKE 'personal:%'
         ORDER BY o.completed_at DESC NULLS LAST
         LIMIT 1
      ) op ON true
      LEFT JOIN users u ON u.id = COALESCE(substring(op.actor_key FROM 10), a.submitter_id)
     WHERE a.source = 'bot' AND a.status = 'published' AND a.published_at >= ${start}
     ORDER BY a.published_at DESC
     LIMIT ${FETCH}
  `);
  const items = r.map((row): DeskAgentDetailItem => {
    const person = deskPersonName(row.first_name, row.last_name);
    const at = iso(row.published_at);
    const group = person ?? "حساب البوت العام";
    return {
      id: String(row.id),
      title: clip(str(row.title)),
      subtitle: str(row.category),
      person,
      at,
      tag: null,
      group,
      url: deskPublicUrl("ar", row.status, row.english_slug ?? row.slug),
      meta: deskMetaLine([str(row.category), group]),
      metaTone: null,
      dot: "blue",
      section: riyadhPeriodLabel(at),
    };
  });
  return { items, groupStyle: "chips" };
}

// ── المترجم: صفوف en/ur أُنشئت اليوم من خبر عربي ──
async function readTranslator({ start }: ReadContext): Promise<ReadResult> {
  const r = await rows(sql`
    SELECT * FROM (
      SELECT 'en' AS lang, t.id, t.title, t.slug, t.status, t.created_at,
             t.seo_metadata ->> 'trigger' AS trigger, src.title AS source_title,
             u.first_name, u.last_name
        FROM en_articles t
        LEFT JOIN articles src ON src.id = t.seo_metadata ->> 'sourceArticleId'
        LEFT JOIN users u ON u.id = t.seo_metadata ->> 'generatedBy'
       WHERE t.created_at >= ${start} AND t.seo_metadata ->> 'sourceArticleId' IS NOT NULL
      UNION ALL
      SELECT 'ur' AS lang, t.id, t.title, t.slug, t.status, t.created_at,
             t.seo_metadata ->> 'trigger' AS trigger, src.title AS source_title,
             u.first_name, u.last_name
        FROM ur_articles t
        LEFT JOIN articles src ON src.id = t.seo_metadata ->> 'sourceArticleId'
        LEFT JOIN users u ON u.id = t.seo_metadata ->> 'generatedBy'
       WHERE t.created_at >= ${start} AND t.seo_metadata ->> 'sourceArticleId' IS NOT NULL
    ) x
    ORDER BY created_at DESC
    LIMIT ${FETCH}
  `);
  const items = r.map((row): DeskAgentDetailItem => {
    const lang = row.lang === "ur" ? "ur" : "en";
    const auto = row.trigger === "auto";
    const person = auto ? null : deskPersonName(row.first_name, row.last_name);
    const source = str(row.source_title);
    return {
      id: String(row.id),
      title: clip(str(row.title)),
      subtitle: source ? `عن: ${clip(source, 160)}` : null,
      person,
      at: iso(row.created_at),
      tag: auto ? tag("آلي", "neutral") : tag(row.status === "published" ? "يدوي" : "يدوي · مسودة", "ok"),
      group: lang,
      url: deskPublicUrl(lang, row.status, row.slug),
      meta: deskMetaLine([source ? `عن: ${clip(source, 160)}` : null, person]),
      metaTone: null,
      dot: "blue",
      // القائمة مقسومة بمبدّل English | اردو، فلا أقسام.
      section: null,
    };
  });
  return {
    items,
    groupStyle: "tiles",
    groupLabel: (k) => (k === "ur" ? "اردو" : "English"),
  };
}

const TWEET_STATUS: Record<string, { label: string; tone: DeskAgentTagTone }> = {
  published: { label: "نُشرت", tone: "ok" },
  draft: { label: "تنتظرك", tone: "wait" },
  scheduled: { label: "مجدولة", tone: "wait" },
  publishing: { label: "تُنشر الآن", tone: "wait" },
  canceled: { label: "رُفضت", tone: "bad" },
  rejected: { label: "رُفضت", tone: "bad" },
  failed: { label: "فشلت", tone: "bad" },
};

// ── بوت التغريدات: مقترحات اليوم وحالتها ومن اعتمدها أو رفضها ──
async function readTweets({ start }: ReadContext): Promise<ReadResult> {
  const r = await rows(sql`
    SELECT p.id, p.text, p.status, p.created_at, p.external_post_url, a.title AS article_title,
           u.first_name, u.last_name
      FROM social_posts p
      LEFT JOIN articles a ON a.id = p.article_id
      LEFT JOIN users u ON u.id = COALESCE(p.published_by_user_id, p.canceled_by_user_id)
     WHERE p.created_at >= ${start}
     ORDER BY p.created_at DESC
     LIMIT ${FETCH}
  `);
  const items = r.map((row): DeskAgentDetailItem => {
    const status = String(row.status ?? "");
    const s = TWEET_STATUS[status] ?? { label: status || "—", tone: "neutral" as const };
    const external = str(row.external_post_url);
    const subtitle = str(row.article_title) ? `عن: ${clip(str(row.article_title), 160)}` : null;
    const person = deskPersonName(row.first_name, row.last_name);
    const at = iso(row.created_at);
    const notice = s.tone === "wait" || s.tone === "bad" ? s.tone : null;
    return {
      id: String(row.id),
      title: clip(str(row.text)),
      subtitle,
      person,
      at,
      tag: tag(s.label, s.tone),
      group: s.label,
      url: external && external.startsWith("https://") ? external : null,
      meta: deskMetaLine([subtitle, person, notice ? s.label : null]),
      metaTone: notice,
      dot: s.tone === "bad" ? "red" : "blue",
      section: riyadhPeriodLabel(at),
    };
  });
  return { items, groupStyle: "chips" };
}

// ── مراقب الجدولة: الأخبار والتغريدات المجدولة القادمة (حسب صلاحية القارئ) ──
async function readSchedule({ now, capabilities }: ReadContext): Promise<ReadResult> {
  const news = capabilities.canNews || capabilities.canPublisherNews;
  const opinion = capabilities.canOpinion.view;
  const social = capabilities.canSocial.view;
  const parts: SQL[] = [];
  if (news || opinion) {
    parts.push(sql`
      SELECT a.id, a.title AS text, a.scheduled_at,
             CASE WHEN a.article_type = 'opinion' THEN 'opinion' ELSE 'news' END AS kind,
             c.name_ar AS subtitle, u.first_name, u.last_name
        FROM articles a
        LEFT JOIN categories c ON c.id = a.category_id
        LEFT JOIN users u ON u.id = COALESCE(a.reporter_id, a.author_id)
       WHERE a.status = 'scheduled' AND a.scheduled_at >= ${now}
         AND ${news && opinion ? sql`true` : news ? sql`a.article_type <> 'opinion'` : sql`a.article_type = 'opinion'`}
    `);
  }
  if (social) {
    parts.push(sql`
      SELECT p.id, p.text, p.scheduled_at, 'tweet' AS kind,
             a.title AS subtitle, u.first_name, u.last_name
        FROM social_posts p
        LEFT JOIN articles a ON a.id = p.article_id
        LEFT JOIN users u ON u.id = p.created_by_user_id
       WHERE p.status = 'scheduled' AND p.scheduled_at >= ${now}
    `);
  }
  if (parts.length === 0) return { items: [] };
  const r = await rows(sql`
    SELECT * FROM (${sql.join(parts, sql` UNION ALL `)}) s
    ORDER BY scheduled_at ASC
    LIMIT ${FETCH}
  `);
  const labels: Record<string, string> = { news: "خبر", opinion: "رأي", tweet: "تغريدة" };
  const items = r.map((row): DeskAgentDetailItem => {
    const kind = String(row.kind);
    const subtitle = str(row.subtitle) ? clip(str(row.subtitle), 160) : null;
    const person = deskPersonName(row.first_name, row.last_name);
    const dayTagValue = dayTag(row.scheduled_at, now);
    const meta =
      kind === "opinion"
        ? deskMetaLine([labels.opinion, person ? `بقلم ${person}` : null])
        : kind === "tweet"
          ? deskMetaLine([labels.tweet, subtitle ? `عن: ${clip(subtitle, 80)}` : null])
          : deskMetaLine([labels.news, subtitle, person]);
    return {
      id: String(row.id),
      title: clip(str(row.text)),
      subtitle,
      person,
      at: iso(row.scheduled_at),
      // النوع ظاهر في الشرائح؛ الوسم يبيّن اليوم إن لم يكن اليوم (للنسخ السابقة من التطبيق).
      tag: dayTagValue,
      group: kind,
      url: null,
      meta,
      metaTone: null,
      dot: kind === "opinion" ? "purple" : "blue",
      section: dayTagValue?.label ?? "اليوم",
    };
  });
  return { items, groupStyle: "chips", groupLabel: (k) => labels[k] ?? k };
}

function dayTag(v: unknown, now: Date): DeskAgentDetailItem["tag"] {
  const at = v instanceof Date ? v : v ? new Date(String(v)) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  const label = riyadhDayLabel(at, now);
  return label ? tag(label, "neutral") : null;
}

// ── مرسل الإشعارات: دفعات اليوم (لا صفوف الأجهزة المفردة) ──
async function readPush({ start }: ReadContext): Promise<ReadResult> {
  const r = await rows(sql`
    SELECT l.id, l.message_title, l.message_body, l.status, l.created_at,
           a.title AS article_title, u.first_name, u.last_name
      FROM push_notification_logs l
      LEFT JOIN articles a ON a.id = l.article_id
      LEFT JOIN push_campaigns pc ON pc.id = l.campaign_id
      LEFT JOIN users u ON u.id = pc.created_by
     WHERE l.created_at >= ${start} AND l.operation_type <> 'send_to_device'
     ORDER BY l.created_at DESC
     LIMIT ${FETCH}
  `);
  const items = r.map((row): DeskAgentDetailItem => {
    const status = String(row.status ?? "");
    const t =
      status === "failed"
        ? tag("فشل", "bad")
        : status === "sent" || status === "delivered"
          ? tag("أُرسل", "ok")
          : tag("قيد الإرسال", "wait");
    const subtitle = str(row.message_body) ? clip(str(row.message_body), 160) : null;
    const person = deskPersonName(row.first_name, row.last_name);
    const at = iso(row.created_at);
    const notice = t && (t.tone === "bad" || t.tone === "wait") ? t.tone : null;
    return {
      id: String(row.id),
      title: clip(str(row.message_title) ?? str(row.article_title)),
      subtitle,
      person,
      at,
      tag: t,
      group: null,
      url: null,
      meta: deskMetaLine([subtitle, person, notice ? t?.label : null]),
      metaTone: notice,
      dot: notice === "bad" ? "red" : "blue",
      section: riyadhPeriodLabel(at),
    };
  });
  return { items };
}

// ── وكيل البريد: رسائل اليوم، وما صار منها مسودة ──
async function readEmail({ start }: ReadContext): Promise<ReadResult> {
  const r = await rows(sql`
    SELECT e.id, e.subject, e.sender, e.processed_at, e.article_id, a.title AS article_title
      FROM email_agent_processed e
      LEFT JOIN articles a ON a.id = e.article_id
     WHERE e.processed_at >= ${start}
     ORDER BY e.processed_at DESC
     LIMIT ${FETCH}
  `);
  const items = r.map((row): DeskAgentDetailItem => {
    const draft = Boolean(row.article_id);
    const subtitle = draft && str(row.article_title) ? `مسودة: ${clip(str(row.article_title), 160)}` : str(row.sender);
    const at = iso(row.processed_at);
    return {
      id: String(row.id),
      title: clip(str(row.subject) ?? "(بلا عنوان)"),
      subtitle,
      person: null,
      at,
      tag: draft ? tag("صار مسودة", "ok") : tag("لم يُعتمد", "neutral"),
      group: null,
      url: null,
      meta: deskMetaLine([subtitle]),
      metaTone: null,
      dot: "blue",
      section: riyadhPeriodLabel(at),
    };
  });
  return { items };
}

// ── مجهّز الرأي: عمليات «جهّز وجدول» اليوم ──
async function readOpinionPrep({ start }: ReadContext): Promise<ReadResult> {
  const r = await rows(sql`
    SELECT s.key, s.updated_at, s.value ->> 'status' AS status, s.value ->> 'scheduledAt' AS scheduled_at,
           a.title, a.slug, a.status AS article_status, a.scheduled_at AS a_scheduled_at, a.published_at AS a_published_at,
           w.first_name AS w_first, w.last_name AS w_last,
           u.first_name, u.last_name
      FROM system_settings s
      LEFT JOIN articles a ON a.id = substring(s.key FROM 24)
      LEFT JOIN users w ON w.id = a.author_id
      LEFT JOIN users u ON u.id = s.value ->> 'actorId'
     WHERE s.key LIKE 'staff_app.opinion_prep:%' AND s.updated_at >= ${start}
     ORDER BY s.updated_at DESC
     LIMIT ${FETCH}
  `);
  // ملاحظة علي 2026-12-01: الترتيب والوقت حسب موعد النشر، والأقسام بالأيام لا «صباحًا/مساءً».
  // الموعد من المقال نفسه (قد يُعاد جدولته بعد التجهيز)، وإلا من حفظ المجهّز.
  const now = new Date();
  const items = r.map((row): DeskAgentDetailItem & { sortAt: number } => {
    const status = String(row.status ?? "");
    const writer = deskPersonName(row.w_first, row.w_last);
    const published = row.article_status === "published";
    const publishAt = published
      ? iso(row.a_published_at)
      : iso(row.a_scheduled_at) ?? (status === "done" ? iso(row.scheduled_at) : null);
    const preparedAt = iso(row.updated_at);
    const t =
      status === "failed"
        ? tag("تعذّر", "bad")
        : status !== "done"
          ? tag("يجهّز الآن", "wait")
          : tag(published ? "نُشر" : "جُدول", "ok");
    const notice = t && (t.tone === "bad" || t.tone === "wait") ? t.tone : null;
    const publishDay = publishAt ? riyadhDayLabel(new Date(publishAt), now) : null;
    return {
      id: String(row.key),
      title: clip(str(row.title) ?? "مقال رأي"),
      subtitle: writer ? `بقلم ${writer}` : null,
      person: deskPersonName(row.first_name, row.last_name),
      at: publishAt ?? preparedAt,
      tag: t,
      group: null,
      url: deskPublicUrl("opinion", row.article_status, row.slug),
      meta: deskMetaLine([writer ? `بقلم ${writer}` : null, preparedAt ? `جُهّز ${riyadhClock(preparedAt)}` : null, notice ? t?.label : null]),
      metaTone: notice,
      dot: notice === "bad" ? "red" : "purple",
      section: publishAt ? `${published ? "نُشر" : "يُنشر"} ${publishDay ?? "اليوم"}` : "لم يُجدول بعد",
      sortAt: publishAt ? Date.parse(publishAt) : Number.MAX_SAFE_INTEGER,
    };
  });
  items.sort((a, b) => a.sortAt - b.sortAt);
  return { items: items.map(({ sortAt: _sortAt, ...item }) => item) };
}

// ── عين المناوبة: تنبيهات اليوم. المسؤول يرى الكل، ومدير المحتوى تنبيهاته فقط ──
async function readDuty({ start, userId }: ReadContext, scope: "all" | "own"): Promise<ReadResult> {
  const r = await rows(sql`
    SELECT d.id, d.kind, d.payload, d.created_at, d.delivered_at, d.last_error, d.occurrence_key,
           u.first_name, u.last_name
      FROM content_duty_alerts d
      LEFT JOIN users u ON u.id = d.user_id
     WHERE d.created_at >= ${start}
       ${scope === "own" ? sql`AND d.user_id = ${userId}` : sql``}
     ORDER BY d.created_at DESC
     LIMIT ${FETCH}
  `);
  const shifts = new Map<string, { name: string | null; startAt: number | null; endAt: number | null; latest: number }>();
  const items = r.map((row): DeskAgentDetailItem & { shift: string; ms: number } => {
    const kind = String(row.kind ?? "");
    const known = (DUTY_ALERT_KINDS as readonly string[]).includes(kind) ? (kind as DutyAlertKind) : null;
    const person = deskPersonName(row.first_name, row.last_name);
    const payload = row.payload && typeof row.payload === "object" ? (row.payload as Record<string, unknown>) : {};
    // المحرك يحفظ النص جاهزًا في payload.text والأرقام في payload.data (dutyAlertsEngine.ts).
    let text: string | null = str(payload.text);
    if (!text && known) {
      const data = payload.data && typeof payload.data === "object" ? (payload.data as Record<string, unknown>) : {};
      try {
        const built = dutyAlertText(known, person ?? str(payload.userName) ?? "المناوب", data);
        text = built.includes("NaN") ? null : built;
      } catch {
        text = null;
      }
    }
    // الوصول هو الحال الطبيعي فلا وسم له؛ نُظهر فقط ما يحتاج انتباهًا.
    const t = row.delivered_at
      ? null
      : row.last_error
        ? tag("تعذّر الإرسال", "bad")
        : tag("بانتظار الإرسال", "wait");
    const shownPerson = person && text?.includes(person) ? null : person;
    // كل وردية قسم مستقل (ملاحظة علي 2026-12-01): المفتاح occurrence_key، وحدودها من أرقام التنبيه.
    const data = payload.data && typeof payload.data === "object" ? (payload.data as Record<string, unknown>) : {};
    const ms = Date.parse(iso(row.created_at) ?? "") || 0;
    const shift = str(row.occurrence_key) ?? `alert:${String(row.id)}`;
    const cur = shifts.get(shift) ?? { name: null, startAt: null, endAt: null, latest: 0 };
    cur.name ??= person ?? str(payload.userName);
    const num = (k: string) => (Number.isFinite(Number(data[k])) && data[k] !== null ? Number(data[k]) : null);
    cur.startAt ??= num("startAt");
    cur.endAt ??= num("endAt");
    cur.latest = Math.max(cur.latest, ms);
    shifts.set(shift, cur);
    const subtitle = text ? clip(text, 200) : null;
    const notice = t && (t.tone === "bad" || t.tone === "wait") ? t.tone : null;
    return {
      id: String(row.id),
      title: known ? DUTY_ALERT_LABELS[known] : kind,
      subtitle,
      // النص يذكر الاسم غالبًا، فلا نكرره في سطر مستقل.
      person: shownPerson,
      at: iso(row.created_at),
      tag: t,
      group: null,
      url: null,
      meta: deskMetaLine([shownPerson, subtitle, t?.label]),
      metaTone: notice,
      dot: notice === "bad" ? "red" : kind === "started" ? "green" : "blue",
      section: null,
      shift,
      ms,
    };
  });
  const label = (k: string) => {
    const sh = shifts.get(k);
    if (!sh || k.startsWith("alert:")) return "تنبيهات عامة";
    const clock = (v: number | null) => (v === null ? null : riyadhClock(new Date(v).toISOString()));
    const range = sh.startAt !== null ? (sh.endAt !== null ? `${clock(sh.startAt)}–${clock(sh.endAt)}` : `من ${clock(sh.startAt)}`) : null;
    return deskMetaLine([sh.name ? `وردية ${sh.name}` : "وردية", range]) ?? "وردية";
  };
  // الأحدث أولًا: الورديات بآخر تنبيه فيها، وداخل الوردية بالوقت.
  items.sort((a, b) => (shifts.get(b.shift)?.latest ?? 0) - (shifts.get(a.shift)?.latest ?? 0) || (a.shift === b.shift ? b.ms - a.ms : a.shift.localeCompare(b.shift)));
  return { items: items.map(({ shift, ms: _ms, ...item }) => ({ ...item, section: label(shift) })) };
}

export class DeskAgentDetailForbiddenError extends Error {}

export async function getDeskAgentDetail(
  id: DeskAgentId,
  viewer: { userId: string; capabilities: StaffCapabilities },
  now: Date = new Date(),
): Promise<DeskAgentDetailResponse> {
  const { start } = riyadhDayRange(now);
  const ctx: ReadContext = { start, now, capabilities: viewer.capabilities, userId: viewer.userId };
  let result: ReadResult;
  switch (id) {
    case "publisher":
      result = await readPublisher(ctx);
      break;
    case "translator":
      result = await readTranslator(ctx);
      break;
    case "tweets":
      result = await readTweets(ctx);
      break;
    case "schedule":
      result = await readSchedule(ctx);
      break;
    case "push":
      result = await readPush(ctx);
      break;
    case "email":
      result = await readEmail(ctx);
      break;
    case "opinionPrep":
      result = await readOpinionPrep(ctx);
      break;
    case "duty": {
      const dutyViewer = await resolveDutyViewer(viewer.userId, await rosteredIdsNow());
      if (!dutyViewer || dutyViewer.access === "staff") throw new DeskAgentDetailForbiddenError();
      result = await readDuty(ctx, dutyViewer.access === "lead" ? "all" : "own");
      break;
    }
    default:
      throw new DeskAgentDetailForbiddenError();
  }
  const truncated = result.items.length > DESK_AGENT_DETAIL_LIMIT;
  const items = result.items.slice(0, DESK_AGENT_DETAIL_LIMIT);
  const groups = result.groupStyle ? groupDeskAgentItems(items, result.groupLabel) : [];
  // المربعان بترتيب ثابت (English ثم اردو) لا حسب العدد.
  if (id === "translator") {
    for (const key of ["en", "ur"]) {
      if (!groups.some((g) => g.key === key)) groups.push({ key, label: result.groupLabel?.(key) ?? key, count: 0 });
    }
    groups.sort((a, b) => a.key.localeCompare(b.key));
  }
  const meta = DESK_AGENT_META[id];
  return {
    id,
    ...meta,
    generatedAt: now.toISOString(),
    summary: summarizeDeskAgentDetail(id, items, groups),
    stats: deskAgentStats(id, items, groups),
    groupStyle: groups.length > 0 ? result.groupStyle ?? null : null,
    groups,
    items,
    truncated,
  };
}
