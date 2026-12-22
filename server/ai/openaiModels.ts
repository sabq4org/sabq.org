// OpenAI أوقفت gpt-4o وgpt-4o-mini في واجهة البرمجة يوم 2027-01-14
// (developers.openai.com/api/docs/deprecations). هذا الملف مرجع البديل وقواعد طلبه.
import type { ChatCompletionCreateParamsNonStreaming } from "openai/resources/chat/completions";

/** المهام القصيرة المتكررة: تصنيف، لقطات، تعريب، استخراج. بديل gpt-4o-mini. */
export const OPENAI_LIGHT_MODEL = "gpt-6-luna";
/** قراءة الصور والوثائق والصياغة الأثقل. بديل gpt-4o، وأرخص منه. */
export const OPENAI_STANDARD_MODEL = "gpt-6.1-terra";

const RETIRED_MODELS: Record<string, string> = {
  "gpt-4o-mini": OPENAI_LIGHT_MODEL,
  "gpt-4o": OPENAI_STANDARD_MODEL,
};

export function isRetiredOpenAIModel(modelId: string): boolean {
  return Object.hasOwn(RETIRED_MODELS, modelId);
}

/** صفوف الإعدادات القديمة في ai_feature_configs ما زالت تحمل الاسم المتقاعد. */
export function currentOpenAIModel(modelId: string): string {
  return isRetiredOpenAIModel(modelId) ? RETIRED_MODELS[modelId] : modelId;
}

/**
 * جيل gpt-6 يرفض temperature/top_p وmax_tokens، ويفكّر افتراضيًا على حساب حد
 * الخرج، فنطفئ التفكير كما في adapters/openai.ts. بقية النماذج تمر كما هي.
 */
export function openAIChatBody(body: ChatCompletionCreateParamsNonStreaming): ChatCompletionCreateParamsNonStreaming {
  const model = currentOpenAIModel(body.model);
  if (!/^gpt-6/.test(model)) return body;
  const { max_tokens, temperature: _temperature, top_p: _topP, ...rest } = body;
  const limit = rest.max_completion_tokens ?? max_tokens;
  return {
    ...rest,
    model,
    ...(limit != null ? { max_completion_tokens: limit } : {}),
    // نوع الـSDK المثبت أقدم من قيمة "none".
    reasoning_effort: (rest.reasoning_effort ?? "none") as ChatCompletionCreateParamsNonStreaming["reasoning_effort"],
  };
}
