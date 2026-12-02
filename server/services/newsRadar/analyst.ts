/**
 * محلل رادار v2 — نداء واحد لكل دفعة قصص (حتى 15)، لا لكل مادة.
 * السعودي: news-radar-saudi (GPT-6.1 Terra، دقة الحكم على الاتجاه).
 * البقية: news-radar (GPT-6 Luna). كلاهما عبر محور النماذج وبلا Claude.
 */
import { aiGateway } from "../../ai/gateway";
import { parseNewsRadarAnalysis, type NewsRadarAnalysis } from "@shared/newsRadar";

export const NEWS_RADAR_FEATURE = "news-radar";
export const NEWS_RADAR_SAUDI_FEATURE = "news-radar-saudi";

export interface AnalysisInput {
  id: string;
  lane: string;
  title: string;
  description: string | null;
  publishers: string[];
  publishedAt: Date;
}

const LANE_AR: Record<string, string> = {
  saudi: "السعودية في الإعلام الأجنبي",
  region: "المنطقة والجيوسياسة",
  world: "حدث عالمي",
  sport: "رياضة",
};

const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 16) + " UTC";

export function buildPrompt(stories: AnalysisInput[], saudi: boolean, now: Date = new Date()): string {
  const list = stories
    .map((s, i) =>
      [
        `${i + 1}. id: ${s.id}`,
        `   الممر: ${LANE_AR[s.lane] ?? s.lane}`,
        `   الناشرون: ${s.publishers.slice(0, 6).join(", ")}`,
        `   نُشر: ${fmt(s.publishedAt)}`,
        `   العنوان: ${s.title}`,
        s.description ? `   المقتطف: ${s.description.slice(0, 400)}` : "",
      ]
        .filter(Boolean)
        .join("\n")
    )
    .join("\n");

  const sentimentRule = saudi
    ? `- sentiment: اتجاه التغطية تجاه السعودية: "positive" أو "neutral" أو "negative".
  إيجابي = يبرز إنجازًا أو دورًا أو استثمارًا بنبرة مؤيدة. سلبي = انتقاد أو اتهام أو صورة سلبية. محايد = نقل وصفي.
- reasonAr: سبب الحكم على الاتجاه في جملة قصيرة.`
    : `- sentiment: null دائمًا.
- reasonAr: لماذا يهم القارئ السعودي والخليجي، في جملة قصيرة.`;

  return `أنت محرر رصد في صحيفة سبق السعودية. الوقت الآن ${fmt(now)}. أمامك قصص من إعلام أجنبي، كل قصة جُمعت من عدة مصادر.
لكل قصة أعد:
- titleAr: عنوان عربي صحفي واضح من 6 إلى 14 كلمة، ترجمة للمعنى لا للكلمات، وانسب الادعاء لقائله.
- summaryAr: نبذة عربية من جملتين تشرح الخبر دون أي معلومة غير موجودة في العنوان أو المقتطف.
${sentimentRule}
- importance: من 0 إلى 100: أهميته لجمهور سبق (شأن سعودي/خليجي، أمن المنطقة والطاقة، حدث عالمي كبير، رياضة كبرى). الشأن المحلي الأجنبي الضيق أقل من 30.
- isOld: true إذا كان الحدث نفسه قديمًا (ذكرى، أرشيف، إعادة تدوير) رغم حداثة تاريخ النشر.

القصص:
${list}

أعد JSON فقط: {"items":[{"id":"...","titleAr":"...","summaryAr":"...","sentiment":${saudi ? '"neutral"' : "null"},"reasonAr":"...","importance":0,"isOld":false}]}`;
}

export interface BatchResult {
  analyses: NewsRadarAnalysis[];
  model: string;
  costUsd: number;
  /** استجابة مبتورة: لا تحليلات، لكن تكلفتها تُحتسب في السقف اليومي */
  truncated?: boolean;
}

export async function analyzeBatch(stories: AnalysisInput[], saudi: boolean): Promise<BatchResult> {
  if (!stories.length) return { analyses: [], model: "", costUsd: 0 };
  const response = await aiGateway.complete({
    feature: saudi ? NEWS_RADAR_SAUDI_FEATURE : NEWS_RADAR_FEATURE,
    prompt: buildPrompt(stories, saudi),
    options: { maxTokens: 300 * stories.length + 400, jsonMode: true },
  });
  if (response.truncated) {
    console.warn(`[NewsRadar] truncated response from ${response.modelId}; batch of ${stories.length} stays pending`);
    return { analyses: [], model: response.modelId, costUsd: response.estimatedCostUsd || 0, truncated: true };
  }
  const ids = new Set(stories.map((s) => s.id));
  return {
    analyses: parseNewsRadarAnalysis(response.content, saudi).filter((a) => ids.has(a.id)),
    model: response.modelId,
    costUsd: response.estimatedCostUsd || 0,
  };
}
