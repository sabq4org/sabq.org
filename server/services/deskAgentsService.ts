// «غرفة الوكلاء» — GET /api/desk/agents (مكتب سبق على الويب، 2026-11-30).
// قراءة فقط: COUNT وMAX من الجداول التي يترك فيها كل وكيل أثر عمله.
// لا عناوين مواد ولا بيانات أشخاص. كل وكيل معزول: فشل استعلامه يعيد
// today=null فتظهر حالته «تعذّرت القراءة» ولا يسقط الرد.
// المنطق الخالص (الحالة والنص) في shared/deskAgents.ts.

import { sql, type SQL } from "drizzle-orm";
import {
  DESK_AGENT_IDS,
  buildDeskAgent,
  type DeskAgentId,
  type DeskAgentRaw,
  type DeskAgentsResponse,
} from "@shared/deskAgents";
import { db } from "../db";
import { riyadhDayRange } from "../utils/riyadhDay";

const LOG_PREFIX = "[DeskAgents]";
/** الغرفة نفسها لكل الأعضاء، فتكفي نسخة واحدة لكل نسخة خادم لمدة قصيرة. */
const CACHE_MS = 20_000;

type Row = Record<string, unknown>;

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function iso(v: unknown): string | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function one(query: SQL): Promise<Row> {
  const result = await db.execute<Row>(query);
  return result.rows[0] ?? {};
}

type Reader = (start: Date, now: Date) => Promise<Omit<DeskAgentRaw, "id">>;

const READERS: Record<DeskAgentId, Reader> = {
  // مقترحات التغريد: كل مسودة تُنشأ في social_posts.
  tweets: async (start) => {
    const r = await one(sql`
      SELECT
        COUNT(*) FILTER (WHERE created_at >= ${start}) AS today,
        MAX(created_at) FILTER (WHERE created_at >= ${start}) AS last_at,
        COUNT(*) FILTER (WHERE status = 'draft') AS pending
      FROM social_posts
      WHERE created_at >= ${start} OR status = 'draft'
    `);
    return { today: num(r.today), lastAt: iso(r.last_at), extra: num(r.pending) };
  },
  // الجدولة: الأخبار والتغريدات المجدولة القادمة.
  schedule: async (_start, now) => {
    const r = await one(sql`
      SELECT SUM(c) AS total, MIN(next_at) AS next_at FROM (
        SELECT COUNT(*) AS c, MIN(scheduled_at) AS next_at
          FROM articles WHERE status = 'scheduled' AND scheduled_at >= ${now}
        UNION ALL
        SELECT COUNT(*) AS c, MIN(scheduled_at) AS next_at
          FROM social_posts WHERE status = 'scheduled' AND scheduled_at >= ${now}
      ) s
    `);
    return { today: num(r.total), lastAt: null, nextAt: iso(r.next_at), extra: num(r.total) };
  },
  // الإشعارات: سجل FCM للدفعات والمواضيع (لا صفوف الأجهزة المفردة).
  push: async (start) => {
    const r = await one(sql`
      SELECT COUNT(*) AS today, MAX(created_at) AS last_at,
             COUNT(*) FILTER (WHERE status = 'failed') AS errors
        FROM push_notification_logs
       WHERE created_at >= ${start} AND operation_type <> 'send_to_device'
    `);
    return { today: num(r.today), lastAt: iso(r.last_at), errors: num(r.errors) };
  },
  // بوت النشر: أخبار source=bot نُشرت اليوم.
  publisher: async (start) => {
    const r = await one(sql`
      SELECT COUNT(*) AS today, MAX(published_at) AS last_at
        FROM articles
       WHERE source = 'bot' AND status = 'published' AND published_at >= ${start}
    `);
    return { today: num(r.today), lastAt: iso(r.last_at) };
  },
  // «جهّز وجدول»: حالة كل عملية في system_settings.
  opinionPrep: async (start) => {
    const r = await one(sql`
      SELECT COUNT(*) AS today, MAX(updated_at) AS last_at
        FROM system_settings
       WHERE key LIKE 'staff_app.opinion_prep:%' AND updated_at >= ${start}
    `);
    return { today: num(r.today), lastAt: iso(r.last_at) };
  },
  // المترجم: صفوف en/ur المربوطة بخبر عربي (seo_metadata.sourceArticleId).
  translator: async (start) => {
    const r = await one(sql`
      SELECT
        (SELECT COUNT(*) FROM en_articles WHERE created_at >= ${start} AND seo_metadata ->> 'sourceArticleId' IS NOT NULL) AS en,
        (SELECT COUNT(*) FROM ur_articles WHERE created_at >= ${start} AND seo_metadata ->> 'sourceArticleId' IS NOT NULL) AS ur,
        GREATEST(
          (SELECT MAX(created_at) FROM en_articles WHERE created_at >= ${start} AND seo_metadata ->> 'sourceArticleId' IS NOT NULL),
          (SELECT MAX(created_at) FROM ur_articles WHERE created_at >= ${start} AND seo_metadata ->> 'sourceArticleId' IS NOT NULL)
        ) AS last_at
    `);
    const en = num(r.en);
    const ur = num(r.ur);
    return { today: en + ur, lastAt: iso(r.last_at), extra: ur };
  },
  // وكيل البريد: كل رسالة عالجها، ومنها ما صار مسودة خبر.
  email: async (start) => {
    const r = await one(sql`
      SELECT COUNT(*) AS today, MAX(processed_at) AS last_at,
             COUNT(*) FILTER (WHERE article_id IS NOT NULL) AS drafts
        FROM email_agent_processed
       WHERE processed_at >= ${start}
    `);
    return { today: num(r.today), lastAt: iso(r.last_at), extra: num(r.drafts) };
  },
  // عين المناوبة: تنبيهات غرفة المناوبة.
  duty: async (start) => {
    const r = await one(sql`
      SELECT COUNT(*) AS today, MAX(created_at) AS last_at,
             COUNT(*) FILTER (WHERE last_error IS NOT NULL AND delivered_at IS NULL) AS errors
        FROM content_duty_alerts
       WHERE created_at >= ${start}
    `);
    return { today: num(r.today), lastAt: iso(r.last_at), errors: num(r.errors) };
  },
};

let cache: { at: number; value: DeskAgentsResponse } | null = null;
let inflight: Promise<DeskAgentsResponse> | null = null;

async function readAll(now: Date): Promise<DeskAgentsResponse> {
  const { start } = riyadhDayRange(now);
  const raws = await Promise.all(
    DESK_AGENT_IDS.map(async (id): Promise<DeskAgentRaw> => {
      try {
        return { id, ...(await READERS[id](start, now)) };
      } catch (error) {
        console.error(`${LOG_PREFIX} ${id} failed:`, error instanceof Error ? error.message : error);
        return { id, today: null, lastAt: null };
      }
    }),
  );
  return { generatedAt: now.toISOString(), agents: raws.map((raw) => buildDeskAgent(raw, now)) };
}

export async function getDeskAgents(): Promise<DeskAgentsResponse> {
  const nowMs = Date.now();
  if (cache && nowMs - cache.at < CACHE_MS) return cache.value;
  if (!inflight) {
    inflight = readAll(new Date(nowMs))
      .then((value) => {
        cache = { at: Date.now(), value };
        return value;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}
