// Built-in defaults: the model catalog (with launch pricing, editable from
// the dashboard) and the feature catalog seeded into ai_feature_configs.
// Single source of truth shared by scripts/seed-ai-hub.ts and configStore's
// safe fallback — if the DB is unreachable the gateway still works from here,
// so a broken hub can never take content generation down with it.
//
// Feature→model assignments mirror what each consumer file uses TODAY (zero
// behavior change at rollout). They get trued-up file-by-file during the
// Phase-3 migration; the seed is idempotent (insert-if-missing) so re-running
// it after corrections never overwrites dashboard edits.

import type { ModelRef, ResolvedFeatureConfig, ResolvedModel } from "./types";
import { DEFAULT_GEMINI_FLASH_MODEL } from "../geminiModels";

export interface DefaultModel extends Omit<ResolvedModel, "isActive"> {
  priority: number;
}

export const DEFAULT_MODELS: DefaultModel[] = [
  // ── OpenAI ──
  // جيل gpt-6 (2026-12-02: تخفيف حمل Claude). الأسعار القياسية من developers.openai.com/api/docs/models.
  // يُرسل لهما reasoning_effort=none وبلا temperature (adapters/openai.ts).
  { provider: "openai", modelId: "gpt-6.1-terra", displayName: "GPT-6.1 Terra", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 1, costPer1MOutput: 5, costPerUnit: 0, priority: 5 },
  { provider: "openai", modelId: "gpt-6-luna", displayName: "GPT-6 Luna", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 0.1, costPer1MOutput: 0.5, costPerUnit: 0, priority: 15 },
  { provider: "openai", modelId: "gpt-5.1", displayName: "GPT-5.1", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 1.25, costPer1MOutput: 10, costPerUnit: 0, priority: 10 },
  { provider: "openai", modelId: "o3-mini", displayName: "o3-mini", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 1.1, costPer1MOutput: 4.4, costPerUnit: 0, priority: 30 },
  // gpt-4o وgpt-4o-mini متوقفان من 2027-01-14 ويُستبدلان عند الطلب (server/ai/openaiModels.ts). باقيان لتسعير السجل القديم.
  { provider: "openai", modelId: "gpt-4o", displayName: "GPT-4o", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 2.5, costPer1MOutput: 10, costPerUnit: 0, priority: 40 },
  { provider: "openai", modelId: "gpt-4o-mini", displayName: "GPT-4o mini", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 0.15, costPer1MOutput: 0.6, costPerUnit: 0, priority: 20 },
  { provider: "openai", modelId: "text-embedding-3-large", displayName: "Embedding 3 Large", capabilities: ["embed"], pricingUnit: "tokens", costPer1MInput: 0.13, costPer1MOutput: 0, costPerUnit: 0, priority: 10 },
  { provider: "openai", modelId: "text-embedding-3-small", displayName: "Embedding 3 Small", capabilities: ["embed"], pricingUnit: "tokens", costPer1MInput: 0.02, costPer1MOutput: 0, costPerUnit: 0, priority: 20 },
  { provider: "openai", modelId: "gpt-image-1", displayName: "GPT Image 1", capabilities: ["image"], pricingUnit: "image", costPer1MInput: 0, costPer1MOutput: 0, costPerUnit: 0.04, priority: 10 },
  { provider: "openai", modelId: "dall-e-3", displayName: "DALL·E 3", capabilities: ["image"], pricingUnit: "image", costPer1MInput: 0, costPer1MOutput: 0, costPerUnit: 0.04, priority: 20 },
  { provider: "openai", modelId: "tts-1", displayName: "OpenAI TTS-1", capabilities: ["tts"], pricingUnit: "chars", costPer1MInput: 15, costPer1MOutput: 0, costPerUnit: 0, priority: 10 },
  { provider: "openai", modelId: "gpt-4o-mini-tts", displayName: "GPT-4o mini TTS", capabilities: ["tts"], pricingUnit: "chars", costPer1MInput: 12, costPer1MOutput: 0, costPerUnit: 0, priority: 20 },

  // ── Anthropic ──
  { provider: "anthropic", modelId: "claude-opus-4-1", displayName: "Claude Opus 4.1", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 15, costPer1MOutput: 75, costPerUnit: 0, priority: 30 },
  { provider: "anthropic", modelId: "claude-sonnet-4-6", displayName: "Claude Sonnet 4.6", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 3, costPer1MOutput: 15, costPerUnit: 0, priority: 10 },
  // جيل 5.5 وما بعده: لا temperature، وقواعد التفكير في المحوّل (claudeModelRules.ts). الأسعار من تسعير Anthropic الرسمي.
  { provider: "anthropic", modelId: "claude-sonnet-5-6", displayName: "Claude Sonnet 5.6", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 2, costPer1MOutput: 10, costPerUnit: 0, priority: 5 },
  { provider: "anthropic", modelId: "claude-sonnet-5-5", displayName: "Claude Sonnet 5.5", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 2, costPer1MOutput: 10, costPerUnit: 0, priority: 25 },
  { provider: "anthropic", modelId: "claude-haiku-5-5", displayName: "Claude Haiku 5.5", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 0.1, costPer1MOutput: 0.5, costPerUnit: 0, priority: 15 },
  { provider: "anthropic", modelId: "claude-haiku-4-5", displayName: "Claude Haiku 4.5", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 1, costPer1MOutput: 5, costPerUnit: 0, priority: 20 },

  // ── Google Gemini ──
  { provider: "gemini", modelId: "gemini-3-pro-preview", displayName: "Gemini 3 Pro", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 2, costPer1MOutput: 12, costPerUnit: 0, priority: 10 },
  // gemini-3.8-flash: introductory pricing through 2026-12-31 ($1.50/$7.50 from 2027-01-01) — ai.google.dev/gemini-api/docs/pricing#gemini-3.8-flash
  { provider: "gemini", modelId: DEFAULT_GEMINI_FLASH_MODEL, displayName: "Gemini 3.8 Flash", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 0.75, costPer1MOutput: 3.75, costPerUnit: 0, priority: 20 },
  // Deprecated (auto-routes to gemini-3.5-flash-lite from 2026-12-01). Kept so existing ai_models rows / usage history still resolve pricing.
  { provider: "gemini", modelId: "gemini-2.5-flash", displayName: "Gemini 2.5 Flash", capabilities: ["complete"], pricingUnit: "tokens", costPer1MInput: 0.3, costPer1MOutput: 2.5, costPerUnit: 0, priority: 90 },
  { provider: "gemini", modelId: "gemini-2.5-flash-image", displayName: "Gemini Flash Image (نانو بنانا)", capabilities: ["image"], pricingUnit: "image", costPer1MInput: 0, costPer1MOutput: 0, costPerUnit: 0.039, priority: 30 },

  // ── ElevenLabs ──
  { provider: "elevenlabs", modelId: "eleven_multilingual_v2", displayName: "ElevenLabs Multilingual v2", capabilities: ["tts"], pricingUnit: "chars", costPer1MInput: 30, costPer1MOutput: 0, costPerUnit: 0, priority: 30 },
];

// Model shorthands for chains below.
const GPT_5_1: ModelRef = { provider: "openai", modelId: "gpt-5.1" };
const SONNET: ModelRef = { provider: "anthropic", modelId: "claude-sonnet-4-6" };
const HAIKU: ModelRef = { provider: "anthropic", modelId: "claude-haiku-4-5" };
const SONNET_5_5: ModelRef = { provider: "anthropic", modelId: "claude-sonnet-5-5" };
const SONNET_5_6: ModelRef = { provider: "anthropic", modelId: "claude-sonnet-5-6" };
const HAIKU_5_5: ModelRef = { provider: "anthropic", modelId: "claude-haiku-5-5" };
const GPT_TERRA: ModelRef = { provider: "openai", modelId: "gpt-6.1-terra" };
const GPT_LUNA: ModelRef = { provider: "openai", modelId: "gpt-6-luna" };
const GEMINI_PRO: ModelRef = { provider: "gemini", modelId: "gemini-3-pro-preview" };
const GEMINI_FLASH: ModelRef = { provider: "gemini", modelId: DEFAULT_GEMINI_FLASH_MODEL };
const EMBED_LARGE: ModelRef = { provider: "openai", modelId: "text-embedding-3-large" };
const GPT_IMAGE: ModelRef = { provider: "openai", modelId: "gpt-image-1" };
const NANO_BANANA: ModelRef = { provider: "gemini", modelId: "gemini-2.5-flash-image" };
const OPENAI_TTS: ModelRef = { provider: "openai", modelId: "tts-1" };

// Standard failover chains for text features, keyed by the primary's tier.
const CHAIN_AFTER_GPT: ModelRef[] = [SONNET, GEMINI_PRO];
const CHAIN_AFTER_SONNET: ModelRef[] = [GPT_5_1, GEMINI_PRO];
const CHAIN_AFTER_MINI: ModelRef[] = [HAIKU, GEMINI_FLASH];
// Claude أولًا وGPT احتياطي (2026-11-09: تقليل الاعتماد على GPT في التحرير).
const CHAIN_AFTER_CLAUDE: ModelRef[] = [GPT_5_1, GEMINI_FLASH];
const CHAIN_AFTER_CLAUDE_LIGHT: ModelRef[] = [GPT_LUNA, GEMINI_FLASH];
// 2026-12-02: تخفيف حمل Claude — المهام المساندة (موجز، ترجمة، تصنيف، SEO، تحليل)
// تذهب لـOpenAI أولًا وClaude احتياطي. يبقى على Claude: التحرير العميق
// (editorial-edit) والعناوين (editor-headlines) والتدقيق اللغوي والإعراب وكتّاب الرأي.
const CHAIN_AFTER_TERRA: ModelRef[] = [SONNET_5_6, GEMINI_FLASH];
const CHAIN_AFTER_LUNA: ModelRef[] = [HAIKU_5_5, GEMINI_FLASH];

export interface DefaultFeature {
  featureKey: string;
  displayName: string;
  category: string;
  primary: ModelRef;
  fallbackChain: ModelRef[];
  maxTokens?: number;
  temperature?: number;
  allowFailover?: boolean;
}

export const DEFAULT_FEATURES: DefaultFeature[] = [
  // Direct Agents API session runner; no gateway fallback. Usage retained per research job.
  { featureKey: "editorial-research", displayName: "البحث التحريري الموثق", category: "editorial", primary: { provider: "openai", modelId: "gpt-6-astra" }, fallbackChain: [], allowFailover: false },
  // ── Editorial generation ──
  // نص «نشرة سَبْق» الصوتية؛ بلا temperature لأن نماذج Claude الأحدث ترفضه.
  // النشرة الصوتية عادت إلى Claude في 2026-12-03: gpt-6.1-terra بدّل «استشهد» بـ«قُتل».
  { featureKey: "audio-bulletin-script", displayName: "نص النشرة الصوتية", category: "editorial", primary: SONNET_5_6, fallbackChain: [GPT_TERRA, GEMINI_FLASH], maxTokens: 6000 },
  { featureKey: "newsletter-editorial", displayName: "تحرير سبق في ٣ دقائق", category: "editorial", primary: SONNET, fallbackChain: [GPT_5_1], maxTokens: 3000, temperature: 0.2 },
  // ترجمة الخبر العربي للنسخة الإنجليزية (زر الترجمة + الترجمة الآلية كل ساعتين).
  { featureKey: "en-translate", displayName: "الترجمة للنسخة الإنجليزية", category: "editorial", primary: GPT_TERRA, fallbackChain: CHAIN_AFTER_TERRA, maxTokens: 8000, temperature: 0.3 },
  { featureKey: "ur-translate", displayName: "الترجمة للنسخة الأوردية", category: "editorial", primary: GPT_TERRA, fallbackChain: CHAIN_AFTER_TERRA, maxTokens: 12000, temperature: 0.3 },
  { featureKey: "content-tools", displayName: "أدوات المحتوى الذكية", category: "editorial", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  // التدقيق اللغوي للمحرر (نص + عنوان): بدائل خفيفة وسريعة لأن المهمة قصيرة، والمهلة
  // تُضبط في proofreadService (25ث) بدل الافتراضي.
  // «أعرِب» الصفحة العامة: قراءتان مستقلتان لكل جملة ثم مطابقة (irabService).
  { featureKey: "irab", displayName: "أعرِب — إعراب الجمل", category: "editorial", primary: SONNET_5_6, fallbackChain: [GPT_5_1], maxTokens: 6000 },
  { featureKey: "proofread", displayName: "التدقيق اللغوي", category: "editorial", primary: SONNET_5_6, fallbackChain: CHAIN_AFTER_CLAUDE },
  { featureKey: "data-story", displayName: "قصص البيانات", category: "editorial", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "deep-analysis", displayName: "التحليل العميق (عمق)", category: "editorial", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "muqtarab-ai", displayName: "ذكاء مقترب", category: "editorial", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "ai-article-generator", displayName: "مولّد المقالات", category: "editorial", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "world-cup-news", displayName: "أخبار المونديال", category: "editorial", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "sportmonks-news", displayName: "أخبار SportMonks", category: "editorial", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "kings-cup-news", displayName: "أخبار كأس الملك", category: "editorial", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "saudi-league-story", displayName: "تقرير مباراة الدوري السعودي", category: "sports", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI, maxTokens: 700 },
  { featureKey: "saudi-league-preview", displayName: "معاينة مباراة الدوري السعودي", category: "sports", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI, maxTokens: 600 },
  { featureKey: "sports-snaps", displayName: "لقطات رياضية (VARA)", category: "sports", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI, maxTokens: 600 },
  { featureKey: "sports-intel-scene", displayName: "استخبارات — مشهد المباراة", category: "sports", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "sports-intel-trends", displayName: "استخبارات — التوجّهات", category: "sports", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "sports-intel-prediction", displayName: "استخبارات — ترجيح مختصر", category: "sports", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "sports-intel-digest", displayName: "استخبارات — ملخص يومي", category: "sports", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "sports-intel-copilot", displayName: "استخبارات — المساعد", category: "sports", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "sports-intel-match-pre", displayName: "استخبارات — بطاقة ما قبل المباراة", category: "sports", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "sports-intel-match-live", displayName: "استخبارات — بطاقة مباشرة", category: "sports", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "sports-intel-match-post", displayName: "استخبارات — بطاقة بعد المباراة", category: "sports", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "radar", displayName: "رادار سبق الذكي", category: "editorial", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  // رادار سبق v2 (2026-12-02): OpenAI فقط وبلا Claude (رصيد Claude منخفض). Luna للفرز والتلخيص،
  // وTerra لأخبار السعودية في الإعلام الأجنبي لدقة الحكم على الاتجاه. كل منهما احتياط للآخر.
  { featureKey: "news-radar", displayName: "رادار سبق — تلخيص الأخبار", category: "editorial", primary: GPT_LUNA, fallbackChain: [GPT_TERRA], maxTokens: 5000 },
  { featureKey: "news-radar-saudi", displayName: "رادار سبق — السعودية في الإعلام الأجنبي", category: "editorial", primary: GPT_TERRA, fallbackChain: [GPT_LUNA], maxTokens: 5000 },
  { featureKey: "ifox-content", displayName: "iFox — توليد المحتوى", category: "editorial", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "ifox-quality", displayName: "iFox — فحص الجودة", category: "editorial", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "ifox-strategy", displayName: "iFox — الاستراتيجية", category: "editorial", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },

  // ── Analysis & classification ──
  { featureKey: "meeting-minutes", displayName: "مُدوِّن سبق AI — محضر الاجتماعات", category: "analysis", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT, maxTokens: 4000 },
  // التصنيف مهمة «اختيار من قائمة» لا تحتاج Sonnet (وسيطه 7.6ث مقابل 2.9ث لـgpt-5.1
  // في ai_usage_logs) — وهو الفرع الأبطأ في «التوليد الشامل» (تشخيص 2026-08-28).
  { featureKey: "article-classification", displayName: "تصنيف المقالات", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_LUNA },
  // «اسأل مُعين» في دليل الخدمات العام: إجابة قصيرة من نص الدليل فقط (serviceGuideAsk).
  { featureKey: "service-guide-ask", displayName: "اسأل مُعين — دليل الخدمات", category: "analysis", primary: HAIKU_5_5, fallbackChain: CHAIN_AFTER_CLAUDE_LIGHT, maxTokens: 400 },
  // «اسأل سبق عن الخبر» في صفحة الخبر: إجابة قصيرة من نص الخبر وتغطيات قصته وأدلة سبق فقط (newsAsk).
  { featureKey: "news-ask", displayName: "اسأل سبق — سَنَد في صفحة الخبر", category: "analysis", primary: HAIKU_5_5, fallbackChain: CHAIN_AFTER_CLAUDE_LIGHT, maxTokens: 500 },
  // أسئلة مقترحة خاصة بكل خبر في صندوق «اسأل سبق»: مرة لكل نسخة من الخبر وتُحفظ لكل القراء.
  { featureKey: "news-ask-questions", displayName: "اسأل سبق — أسئلة مقترحة لكل خبر", category: "analysis", primary: HAIKU_5_5, fallbackChain: CHAIN_AFTER_CLAUDE_LIGHT, maxTokens: 300 },
  { featureKey: "promise-tracker-extract", displayName: "سجل الوعود — قراءة الأخبار المنشورة («وفيّ»)", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_LUNA, maxTokens: 1500 },
  { featureKey: "en-auto-translate-select", displayName: "اختيار أخبار الترجمة الإنجليزية", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_LUNA, maxTokens: 3000 },
  { featureKey: "sentiment-analysis", displayName: "تحليل المشاعر", category: "analysis", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "content-analyzer", displayName: "محلل الجودة التحريرية", category: "analysis", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "smart-categories", displayName: "التصنيفات الذكية", category: "analysis", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "smart-category-classifier", displayName: "مصنّف التصنيفات", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "story-matcher", displayName: "مطابقة القصص", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "smart-insights", displayName: "الرؤى الذكية", category: "analysis", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "geo-extraction", displayName: "استخراج المواقع الجغرافية", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "smart-links", displayName: "الروابط الذكية", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "sports-names", displayName: "تعريب الأسماء الرياضية", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "story-cards", displayName: "بطاقات القصص", category: "analysis", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "calendar-ai", displayName: "ذكاء التقويم", category: "analysis", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  // زوايا تغطية مناسبة من «تقويم سبق» مبنية على ما نشرته سبق سابقًا؛ عند الطلب فقط. بلا temperature (نماذج Claude الأحدث ترفضه).
  { featureKey: "calendar-coverage-angles", displayName: "زوايا تغطية المناسبات", category: "editorial", primary: SONNET, fallbackChain: [GPT_5_1], maxTokens: 1500 },
  { featureKey: "media-caption", displayName: "أوصاف الوسائط", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  // «جهّز وجدول» في تطبيق الديسك: موجز ونقاط وكلمات مفتاحية وSEO لمقال الرأي في نداء واحد
  { featureKey: "opinion-desk-prepare", displayName: "تجهيز مقال الرأي (مكتب سبق)", category: "editorial", primary: GPT_TERRA, fallbackChain: CHAIN_AFTER_TERRA },
  { featureKey: "opinion-writer-ideas", displayName: "كتّاب الرأي — أفكار", category: "editorial", primary: SONNET_5_6, fallbackChain: CHAIN_AFTER_CLAUDE },
  { featureKey: "opinion-writer-coach", displayName: "كتّاب الرأي — المدرب", category: "editorial", primary: SONNET_5_6, fallbackChain: CHAIN_AFTER_CLAUDE },
  { featureKey: "opinion-writer-first-reader", displayName: "كتّاب الرأي — القارئ الأول", category: "editorial", primary: SONNET_5_6, fallbackChain: CHAIN_AFTER_CLAUDE },
  { featureKey: "opinion-writer-style-profile", displayName: "كتّاب الرأي — بصمة الأسلوب", category: "editorial", primary: GPT_TERRA, fallbackChain: CHAIN_AFTER_TERRA },
  { featureKey: "mobile-article-enrichment", displayName: "إثراء مقالات الجوال", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  { featureKey: "seo-generator", displayName: "مولّد SEO", category: "seo", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },

  // ── Moderation / communications ──
  { featureKey: "comment-moderation", displayName: "إشراف التعليقات", category: "moderation", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_LUNA },
  { featureKey: "reply-polish", displayName: "تحرير ردود التواصل", category: "agents", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_LUNA, maxTokens: 800, temperature: 0.4 },
  { featureKey: "social-post-suggest", displayName: "اقتراح منشور X", category: "agents", primary: HAIKU_5_5, fallbackChain: CHAIN_AFTER_CLAUDE_LIGHT, maxTokens: 400, temperature: 0.6 },

  // ── Agents ──
  { featureKey: "whatsapp-agent", displayName: "وكيل واتساب", category: "agents", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "email-agent", displayName: "وكيل البريد", category: "agents", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "prompt-studio", displayName: "استوديو البرومبت", category: "agents", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },
  { featureKey: "ai-task-executor", displayName: "منفّذ مهام الذكاء", category: "agents", primary: GPT_5_1, fallbackChain: CHAIN_AFTER_GPT },

  // ── Search / embeddings — PINNED: vectors are incompatible across models ──
  { featureKey: "embeddings", displayName: "المتجهات (بحث وتشابه)", category: "search", primary: EMBED_LARGE, fallbackChain: [], allowFailover: false },
  { featureKey: "entity-extraction", displayName: "استخراج الكيانات", category: "search", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },
  // رادار الفجوات التحريرية — مثبت على نفس نموذج المتجهات حتى تبقى الأبعاد متوافقة
  { featureKey: "coverage-gap-matcher", displayName: "رادار الفجوات التحريرية", category: "analysis", primary: EMBED_LARGE, fallbackChain: [], allowFailover: false },
  { featureKey: "radar-clustering", displayName: "تجميع قصص الرادار", category: "analysis", primary: EMBED_LARGE, fallbackChain: [], allowFailover: false },
  { featureKey: "radar-relevance", displayName: "صلة رادار سبق", category: "analysis", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_MINI },

  // ── Media generation (same-provider output differs; chains start empty) ──
  // Dedicated editor route executes directly with OPENAI_IMAGES_API_KEY; never gateway failover.
  { featureKey: "editor-openai-images", displayName: "صور GPT — محرر الويب", category: "media", primary: { provider: "openai", modelId: "gpt-image-2.5-flare" }, fallbackChain: [], allowFailover: false },
  { featureKey: "image-generation", displayName: "توليد الصور", category: "media", primary: GPT_IMAGE, fallbackChain: [] },
  // وصف مشهد صور الأخبار التلقائية (نص قصير قبل توليد الصورة) — سريع ورخيص
  { featureKey: "image-scene-brief", displayName: "وصف مشهد صور الأخبار", category: "media", primary: GPT_LUNA, fallbackChain: CHAIN_AFTER_LUNA },
  { featureKey: "nano-banana-images", displayName: "صور نانو بنانا", category: "media", primary: NANO_BANANA, fallbackChain: [] },
  { featureKey: "smart-thumbnail", displayName: "الصور المصغرة الذكية", category: "media", primary: GPT_TERRA, fallbackChain: [] },
  { featureKey: "visual-ai", displayName: "الذكاء البصري", category: "media", primary: GPT_TERRA, fallbackChain: [] },
  { featureKey: "infographic-ai", displayName: "الإنفوجرافيك الذكي", category: "media", primary: GPT_TERRA, fallbackChain: CHAIN_AFTER_TERRA },

  // ── Audio (voice/provider selection stays in ttsProviderRegistry) ──
  { featureKey: "audio-newsletter", displayName: "النشرات الصوتية", category: "audio", primary: OPENAI_TTS, fallbackChain: [] },

  // Legacy OpenAI transports: fixed caller model/payload; Hub disable switch + usage only.
  { featureKey: "editor-summarize", displayName: "موجز المحرر", category: "editorial", primary: GPT_TERRA, fallbackChain: CHAIN_AFTER_TERRA },
  // العناوين تبقى على 5.5: تفكير 5.6 الإجباري رفع زمنها من 2.1 إلى 4.4ث وضاعف تكلفتها (عينة 20 خبرًا، 2026-12-21).
  { featureKey: "editor-headlines", displayName: "عناوين المحرر", category: "editorial", primary: SONNET_5_5, fallbackChain: CHAIN_AFTER_CLAUDE },
  { featureKey: "editor-credibility", displayName: "تقييم المصداقية", category: "editorial", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "editor-seo-analysis", displayName: "تحليل SEO للمحرر", category: "editorial", primary: GPT_TERRA, fallbackChain: CHAIN_AFTER_TERRA },
  { featureKey: "editor-smart-content", displayName: "توليد العناصر التحريرية", category: "editorial", primary: GPT_TERRA, fallbackChain: CHAIN_AFTER_TERRA },
  { featureKey: "editor-rewrite", displayName: "إعادة صياغة المحرر", category: "editorial", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "editor-media-keywords", displayName: "كلمات البحث عن الوسائط", category: "editorial", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "editor-auto-format", displayName: "التنسيق الذكي", category: "editorial", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "image-focal-point", displayName: "تحديد بؤرة الصورة", category: "editorial", primary: GPT_LUNA, fallbackChain: [], allowFailover: false },
  { featureKey: "editor-social-post", displayName: "منشور المحرر الاجتماعي", category: "editorial", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "editor-fact-check", displayName: "فحص الحقائق — OpenAI", category: "editorial", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "editorial-edit", displayName: "التحرير بأسلوب سبق (Claude)", category: "editorial", primary: SONNET, fallbackChain: [], allowFailover: false },
  { featureKey: "editorial-edit-fallback", displayName: "بديل OpenAI للتحرير", category: "editorial", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "editorial-email-analysis", displayName: "تحليل مادة البريد", category: "editorial", primary: GPT_LUNA, fallbackChain: [], allowFailover: false },
  { featureKey: "editorial-content-improvement", displayName: "تحسين المحتوى", category: "editorial", primary: GPT_LUNA, fallbackChain: [], allowFailover: false },
  { featureKey: "editorial-image-alt-text", displayName: "النص البديل للصورة", category: "editorial", primary: GPT_LUNA, fallbackChain: [], allowFailover: false },
  { featureKey: "ifox-title", displayName: "iFox — العناوين", category: "editorial", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "ifox-content-suggestions", displayName: "iFox — اقتراح المحتوى", category: "editorial", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "ifox-content-analysis", displayName: "iFox — تحليل المحتوى", category: "editorial", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "legacy-openai-completion", displayName: "استدعاء OpenAI قديم", category: "general", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "reader-recommendations", displayName: "توصيات القراءة القديمة", category: "general", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  { featureKey: "reader-assistant", displayName: "مساعد القارئ القديم", category: "general", primary: GPT_5_1, fallbackChain: [], allowFailover: false },
  // التقرير الشهري لمدراء المحتوى: فقرة قصيرة من الأرقام فقط، بزر من المسؤول (~3 سنتات للتقرير).
  { featureKey: "duty-monthly-report", displayName: "التقرير الشهري للمناوبين", category: "analysis", primary: GPT_TERRA, fallbackChain: CHAIN_AFTER_TERRA },
  { featureKey: "moment-insights", displayName: "رؤى نشاط اللحظة", category: "general", primary: GPT_5_1, fallbackChain: [], allowFailover: false },

  // ── Phase-3 wave 0: traffic still flowing through the ai-manager façade.
  //    Callers pick their model explicitly, so the chain here is unused —
  //    the row exists for usage attribution in the dashboard. ──
  { featureKey: "legacy-ai-manager", displayName: "استدعاءات ai-manager (قيد الهجرة)", category: "general", primary: GPT_5_1, fallbackChain: [] },
];

const modelIndex = new Map<string, DefaultModel>(
  DEFAULT_MODELS.map((m) => [`${m.provider}:${m.modelId}`, m]),
);

export function getDefaultModel(provider: string, modelId: string): ResolvedModel | undefined {
  const m = modelIndex.get(`${provider}:${modelId}`);
  return m ? { ...m, isActive: true } : undefined;
}

const featureIndex = new Map<string, DefaultFeature>(
  DEFAULT_FEATURES.map((f) => [f.featureKey, f]),
);

/**
 * Fallback feature config for when the DB has no row (or is unreachable).
 * Unknown feature keys get the standard text chain so a forgotten seed row
 * can never brick a feature — it just logs with source="defaults".
 */
export function getDefaultFeatureConfig(featureKey: string): ResolvedFeatureConfig {
  const f = featureIndex.get(featureKey);
  if (f) {
    return {
      featureKey: f.featureKey,
      displayName: f.displayName,
      category: f.category,
      primary: f.primary,
      fallbackChain: f.fallbackChain,
      maxTokens: f.maxTokens ?? null,
      temperature: f.temperature ?? null,
      isEnabled: true,
      allowFailover: f.allowFailover ?? true,
      source: "defaults",
    };
  }
  return {
    featureKey,
    displayName: featureKey,
    category: "general",
    primary: GPT_5_1,
    fallbackChain: CHAIN_AFTER_GPT,
    maxTokens: null,
    temperature: null,
    isEnabled: true,
    allowFailover: true,
    source: "defaults",
  };
}
