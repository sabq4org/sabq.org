/**
 * روابط الوسوم داخل متن الخبر: أول ذكر لاسم وسم مرتب يصير رابطًا لصفحته (/keyword/:slug).
 * المرشحون: وسوم نشطة في جدول tags لها 5 أخبار منشورة أو أكثر خلال سنة، سواء رُبطت
 * بالخبر عبر article_tags أو وردت في كلماته المفتاحية (seo.keywords). الكلمات الحرة
 * وحدها لا تُربط لأن صفحاتها لا تُفهرس. تُستبعد الأسماء التي لها صفحة كيان أو قيادة.
 * العقد: docs/systems/seo-ssr/SYSTEM.md
 */
import { sql } from "drizzle-orm";
import { buildTagLinkRules, normalizeArabic, type TagLinkRuleInput } from "@shared/entityPages";
import { executeWithStatementTimeout } from "../db";
import { getEntityLinkRuleInputs } from "./entityPagesService";

export const TAG_LINK_MIN_PUBLISHED = 5;
const TAG_LINK_LIMIT = 300;
const TTL_MS = 10 * 60 * 1000;
const QUERY_TIMEOUT_MS = 8000;
const LEADER_NAMES = ["خادم الحرمين الشريفين", "الملك سلمان", "ولي العهد", "محمد بن سلمان", "الأمير محمد بن سلمان"];

/**
 * موقوف 2026-12-16: استعلام المرشحين (مسح سنة من الأخبار وكلماتها) يتجاوز مهلة 8 ثوانٍ
 * في كل مرة، ولا يُحفظ الفشل فيُعاد مع كل طلب: نحو 1,450 مرة في الساعة، وتأخير
 * seo-bundle حتى 8 ثوانٍ. روابط الكيانات لا تتأثر. للإعادة: true بعد جعل الاستعلام
 * أخف (أو حسابه في مهمة خلفية) وحفظ الفشل مؤقتًا.
 */
export const TAG_LINKS_ENABLED = false;

let memo: { at: number; value: Promise<TagLinkRuleInput[]> } | null = null;

function rowsOf(result: unknown): any[] {
  return ((result as any)?.rows ?? result ?? []) as any[];
}

async function loadTagCandidates(): Promise<{ slug: string; name: string; count: number }[]> {
  const result = await executeWithStatementTimeout(sql`
    WITH recent AS (
      SELECT a.id, a.seo FROM articles a
      WHERE a.status = 'published' AND a.published_at > now() - interval '365 days'
    ),
    kw AS (
      SELECT DISTINCT r.id, k.kw
      FROM recent r
      CROSS JOIN LATERAL jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(r.seo -> 'keywords') = 'array' THEN r.seo -> 'keywords' ELSE '[]'::jsonb END
      ) AS k(kw)
    ),
    hits AS (
      SELECT t.id AS tag_id, kw.id AS article_id
      FROM tags t JOIN kw ON kw.kw = t.name_ar OR kw.kw = t.slug
      WHERE t.status = 'active'
      UNION
      SELECT t.id, r.id
      FROM tags t
      JOIN article_tags at ON at.tag_id = t.id
      JOIN recent r ON r.id = at.article_id
      WHERE t.status = 'active'
    )
    SELECT t.slug, t.name_ar AS name, count(*)::int AS count
    FROM hits JOIN tags t ON t.id = hits.tag_id
    WHERE t.name_ar IS NOT NULL AND length(t.name_ar) >= 3
    GROUP BY t.slug, t.name_ar
    HAVING count(*) >= ${TAG_LINK_MIN_PUBLISHED}
    ORDER BY count(*) DESC
    LIMIT ${TAG_LINK_LIMIT}
  `, QUERY_TIMEOUT_MS);
  return rowsOf(result).map((r) => ({ slug: String(r.slug), name: String(r.name).trim(), count: Number(r.count) }));
}

/** يحذف وسمًا اسمه اسم كيان له صفحة أو اسم من القيادة: الكيان أولى بالرابط. */
export function excludeEntityNames(tags: { slug: string; name: string }[], entityPhrases: string[]): TagLinkRuleInput[] {
  const taken = new Set([...entityPhrases, ...LEADER_NAMES].map((p) => normalizeArabic(p.trim())));
  const seen = new Set<string>();
  const out: TagLinkRuleInput[] = [];
  for (const t of tags) {
    const key = normalizeArabic(t.name);
    if (!key || taken.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push({ slug: t.slug, name: t.name });
  }
  return out;
}

export function getTagLinkRuleInputs(): Promise<TagLinkRuleInput[]> {
  if (!TAG_LINKS_ENABLED) return Promise.resolve([]);
  if (memo && Date.now() - memo.at < TTL_MS) return memo.value;
  const value = (async () => {
    const [tags, entities] = await Promise.all([loadTagCandidates(), getEntityLinkRuleInputs().catch(() => [])]);
    return excludeEntityNames(tags, entities.flatMap((e) => [...e.phrases, e.name || ""]));
  })().catch((error) => {
    memo = null;
    throw error;
  });
  memo = { at: Date.now(), value };
  return value;
}

export async function getTagLinkRules() {
  return buildTagLinkRules(await getTagLinkRuleInputs());
}
