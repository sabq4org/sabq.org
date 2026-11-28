/**
 * «زوايا من الأرشيف» لمناسبة يوم عالمي (المرحلة 3 من «تقويم سبق»).
 *
 * 1) ما نشرته سبق حول الموعد نفسه في السنتين الماضيتين (بحث في العناوين، نافذة ضيقة حول التاريخ).
 * 2) زوايا لم نكتبها، من نموذج التحرير عبر بوابة الذكاء الاصطناعي، عند الطلب فقط،
 *    وتُحفظ في world_day_suggestions (النوع «angle:<نوع المهمة>») فلا تُدفع تكلفتها مرتين.
 */
import { and, desc, eq, gte, ilike, lte, or, sql } from "drizzle-orm";
import { db } from "../db";
import { articles, worldDaySuggestions, type WorldDay, type WorldDaySuggestion } from "@shared/schema";
import {
  addDays,
  riyadhEndOfDay,
  riyadhStartOfDay,
  worldDayOccasionInput,
  ymdToIso,
  type AnnualOccasionInput,
  type Ymd,
} from "@shared/occasionDates";
import { archiveSearchTerms, isCoverageTaskType, pastOccurrences, type CoverageTaskType } from "@shared/coveragePlan";
import { aiGateway } from "../ai/gateway";
import { storage } from "../storage";
import { CoverageError } from "./coveragePlanService";

export const COVERAGE_ANGLES_FEATURE = "calendar-coverage-angles";
const ANGLE_PREFIX = "angle:";
/** زوايا هذا الموعد: ما وُلّد خلال 330 يومًا قبله (فلا تظهر زوايا العام الماضي). */
const ANGLES_WINDOW_DAYS = 330;

export interface ArchiveItem {
  id: string;
  title: string;
  slug: string;
  englishSlug: string | null;
  articleType: string;
  publishedAt: string | null;
  year: number;
}

/** ما نشرناه حول الموعد نفسه قبل سنة وسنتين: من 21 يومًا قبله إلى 7 أيام بعده. */
export async function findArchiveCoverage(
  day: Pick<WorldDay, "nameAr"> & AnnualOccasionInput,
  occurrence: Ymd,
  limit = 12,
): Promise<ArchiveItem[]> {
  const terms = archiveSearchTerms(day.nameAr);
  const anchors = pastOccurrences(worldDayOccasionInput(day), occurrence);
  if (terms.length === 0 || anchors.length === 0) return [];
  const windows = anchors.map((exact) => ({
    from: riyadhStartOfDay(addDays(exact, -21)),
    to: riyadhEndOfDay(addDays(exact, 7)),
  }));
  const titleMatch = or(...terms.map((t) => ilike(articles.title, `%${t}%`)))!;
  const inWindows = or(...windows.map((w) => and(gte(articles.publishedAt, w.from), lte(articles.publishedAt, w.to))))!;
  const rows = await db
    .select({
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      englishSlug: articles.englishSlug,
      articleType: articles.articleType,
      publishedAt: articles.publishedAt,
    })
    .from(articles)
    .where(and(eq(articles.status, "published"), inWindows, titleMatch))
    .orderBy(desc(articles.publishedAt))
    .limit(limit * 2);
  const seen = new Set<string>();
  const out: ArchiveItem[] = [];
  for (const r of rows) {
    const key = r.title.replace(/\s+/g, " ").trim();
    if (seen.has(key)) continue;
    seen.add(key);
    const at = r.publishedAt ? new Date(r.publishedAt) : null;
    out.push({
      id: r.id,
      title: r.title,
      slug: r.slug,
      englishSlug: r.englishSlug ?? null,
      articleType: r.articleType,
      publishedAt: at ? at.toISOString() : null,
      year: at ? at.getUTCFullYear() : occurrence.year - 1,
    });
    if (out.length >= limit) break;
  }
  return out;
}

export interface CoverageAngle {
  id: string;
  taskType: CoverageTaskType;
  title: string;
  summary: string | null;
  status: string;
  createdAt: string;
}

function toAngle(s: WorldDaySuggestion): CoverageAngle | null {
  if (!s.suggestionType.startsWith(ANGLE_PREFIX)) return null;
  const type = s.suggestionType.slice(ANGLE_PREFIX.length);
  return {
    id: s.id,
    taskType: isCoverageTaskType(type) ? type : "report",
    title: s.title,
    summary: s.summary ?? null,
    status: s.status,
    createdAt: new Date(s.createdAt).toISOString(),
  };
}

export async function listAngles(worldDayId: string, occurrence: Ymd): Promise<CoverageAngle[]> {
  const since = riyadhStartOfDay(addDays(occurrence, -ANGLES_WINDOW_DAYS));
  const rows = await db
    .select()
    .from(worldDaySuggestions)
    .where(
      and(
        eq(worldDaySuggestions.worldDayId, worldDayId),
        sql`${worldDaySuggestions.suggestionType} like ${ANGLE_PREFIX + "%"}`,
        gte(worldDaySuggestions.createdAt, since),
      ),
    )
    .orderBy(desc(worldDaySuggestions.createdAt))
    .limit(12);
  return rows.map(toAngle).filter((a): a is CoverageAngle => !!a && a.status !== "rejected");
}

const SYSTEM_PROMPT = `أنت مدير تحرير في صحيفة «سبق» السعودية. تقترح زوايا تغطية لمناسبة قادمة.
القواعد:
- زوايا جديدة لم تُكتب في المواد السابقة المرفقة، لا إعادة لأخبار الاحتفاليات والبيانات الرسمية.
- قريبة من القارئ السعودي، قابلة للتنفيذ خلال أيام، ولا تفترض أرقامًا غير منشورة.
- عنوان صحفي قصير (حتى 12 كلمة) وجملة أو جملتان عن الفكرة والمصادر الممكنة.
- نوع كل زاوية واحد من: report, infographic, opinion, social, feature, video.
أجب بـ JSON فقط بالشكل: {"angles":[{"type":"report","title":"...","summary":"..."}]}`;

function parseAngles(raw: string): Array<{ type: CoverageTaskType; title: string; summary: string }> {
  const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return [];
  }
  const list = Array.isArray((parsed as { angles?: unknown })?.angles) ? (parsed as { angles: unknown[] }).angles : [];
  const out: Array<{ type: CoverageTaskType; title: string; summary: string }> = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const title = typeof o.title === "string" ? o.title.trim().slice(0, 200) : "";
    if (!title) continue;
    out.push({
      type: isCoverageTaskType(o.type) ? o.type : "report",
      title,
      summary: typeof o.summary === "string" ? o.summary.trim().slice(0, 600) : "",
    });
    if (out.length >= 5) break;
  }
  return out;
}

export async function generateAngles(worldDayId: string, occurrence: Ymd, userId: string) {
  const day = await storage.getWorldDayById(worldDayId);
  if (!day) throw new CoverageError("اليوم العالمي غير موجود", 404);
  const archive = await findArchiveCoverage(day, occurrence, 15);
  const archiveText = archive.length
    ? archive.map((a) => `- ${a.title} (${a.publishedAt?.slice(0, 10) ?? a.year}، ${a.articleType})`).join("\n")
    : "- لا مواد سابقة في الأرشيف عن هذه المناسبة.";
  const response = await aiGateway.complete({
    feature: COVERAGE_ANGLES_FEATURE,
    userId,
    timeoutMs: 60_000,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content:
          `المناسبة: ${day.nameAr}${day.nameEn ? ` (${day.nameEn})` : ""}\n` +
          `موعدها: ${ymdToIso(occurrence)}\n` +
          (day.description ? `وصفها: ${day.description}\n` : "") +
          `ما نشرته سبق حول الموعد نفسه في السنتين الماضيتين:\n${archiveText}\n\n` +
          `اقترح 4 زوايا تغطية مختلفة الأنواع.`,
      },
    ],
    options: { jsonMode: true, maxTokens: 1500, cacheSystemPrompt: true },
  });
  const angles = parseAngles(response.content || "");
  if (angles.length === 0) throw new CoverageError("لم يُرجع النموذج زوايا صالحة، حاول مرة أخرى", 502);
  for (const a of angles) {
    await storage.createWorldDaySuggestion({
      worldDayId,
      suggestionType: `${ANGLE_PREFIX}${a.type}`,
      title: a.title,
      summary: a.summary || null,
      aiProvider: String(response.provider).slice(0, 30),
      confidenceScore: null,
      status: "pending",
    });
  }
  return { angles: await listAngles(worldDayId, occurrence), archive };
}

export async function markAngleAccepted(angleId: string, userId: string): Promise<void> {
  await storage.updateWorldDaySuggestionStatus(angleId, "accepted", userId);
}

export const __test = { parseAngles };
