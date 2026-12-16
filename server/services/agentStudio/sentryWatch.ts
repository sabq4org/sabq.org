/**
 * مهمة «مراقبة أخطاء Sentry»: تقرأ عبر موصل Sentry (صفحة «الموصلات») أخطاء آخر 12 ساعة،
 * ونموذج البوت يحكم: هل فيها ما يستحق التنبيه؟ التنبيه فقط لخطأ جديد كثير التكرار
 * أو خطأ يصنّفه Sentry «يتصاعد». قراءة فقط، ولا تستدعي أي أداة تنفيذ.
 */
import { z } from "zod";
import { aiGateway } from "../../ai/gateway";
import { connectorToolKey } from "@shared/connectors";
import { AGENT_MAX_TOOL_STEPS, parseAgentStep, type AgentRunCard } from "@shared/agentStudio";
import type { AgentStudioAgentRow } from "@shared/schema";
import { connectorForScheduledTask } from "../connectors/agentBridge";
import { serializeToolResult } from "./chatTools";
import type { CapabilityResult } from "./capabilities";

/** عتبة «خطأ جديد كثير التكرار» خلال نافذة المراقبة. */
export const SENTRY_NEW_ISSUE_MIN_EVENTS = 20;
export const SENTRY_WATCH_WINDOW_HOURS = 12;
/** أدوات Sentry التي تحتاجها المهمة على «قراءة». */
export const SENTRY_WATCH_REQUIRED_TOOLS = ["find_organizations", "search_issues"] as const;

const itemSchema = z.object({
  title: z.string().trim().min(1).max(200),
  events: z.coerce.number().int().min(0).max(100_000_000).nullish(),
  why: z.string().trim().max(300).nullish(),
  cause: z.string().trim().max(300).nullish(),
});
const verdictSchema = z.object({
  alert: z.boolean(),
  summary: z.string().trim().min(1).max(300),
  items: z.array(itemSchema).max(5).default([]),
  totalIssues: z.coerce.number().int().min(0).max(1_000_000).nullish(),
});
export type SentryWatchVerdict = z.infer<typeof verdictSchema>;

/** يستخرج حكم النموذج من رده النهائي. null = رد غير صالح. */
export function parseSentryVerdict(raw: string): SentryWatchVerdict | null {
  const match = (raw || "").match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]) as Record<string, unknown>;
    const inner = typeof obj.verdict === "object" && obj.verdict ? obj.verdict : obj;
    const parsed = verdictSchema.safeParse(inner);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** بطاقة نقية من حكم النموذج. */
export function formatSentryWatch(v: SentryWatchVerdict, connectorName: string): AgentRunCard {
  const lines = v.items.map((it, i) => {
    const count = it.events != null ? ` — ${it.events.toLocaleString("en-US")} مرة` : "";
    const why = it.why ? ` (${it.why})` : "";
    const cause = it.cause ? `\n   السبب المرجّح: ${it.cause}` : "";
    return `${i + 1}. ${it.title}${count}${why}${cause}`;
  });
  return {
    title: `مراقبة أخطاء ${connectorName}`,
    summaryAr: v.summary,
    lines: lines.length ? lines : [v.alert ? v.summary : `لا قفزات ولا أخطاء جديدة لافتة في آخر ${SENTRY_WATCH_WINDOW_HOURS} ساعة.`],
    attention: v.alert,
    metrics: [
      ...(v.totalIssues != null ? [{ label: `أخطاء نشطة (${SENTRY_WATCH_WINDOW_HOURS} س)`, value: String(v.totalIssues) }] : []),
      { label: "تستحق الانتباه", value: String(v.alert ? Math.max(v.items.length, 1) : 0), tone: v.alert ? ("warn" as const) : undefined },
    ],
    callout: v.alert && v.items[0] ? { text: v.items[0].title, tone: "warn" } : null,
    note: `من موصل ${connectorName}`,
  };
}

/** بطاقة «ينقصني إذن» بدل الفشل: لا تُحسب إخفاقًا ولا توقف البوت. */
function needsSetupCard(text: string): CapabilityResult {
  return {
    card: { title: "مراقبة أخطاء Sentry", summaryAr: "المهمة تحتاج إعدادًا في «الموصلات»", lines: [text], attention: true },
    silent: true,
  };
}

function watchPrompt(agent: AgentStudioAgentRow, toolList: string): string {
  return [
    `أنت «${agent.name}»، بوت مراقبة في صحيفة سبق. مهمتك المجدولة الآن: فحص أخطاء Sentry لآخر ${SENTRY_WATCH_WINDOW_HOURS} ساعة، والتنبيه فقط عند ما يستحق.`,
    "",
    "أدواتك (قراءة من Sentry):",
    toolList,
    "",
    "الخطوات:",
    "(أسماء الأدوات أعلاه تنتهي باسم أداة Sentry، مثل …__find_organizations.)",
    "1. find_organizations لمعرفة slug المؤسسة (و regionUrl إن ظهر).",
    `2. search_issues بالمؤسسة وبسؤال طبيعي: «unresolved issues seen in the last ${SENTRY_WATCH_WINDOW_HOURS} hours sorted by events». وإن احتجت فاسأل عن «issues first seen in the last ${SENTRY_WATCH_WINDOW_HOURS} hours» أو «escalating issues».`,
    "3. احكم. «alert: true» فقط إذا وُجد واحد على الأقل من:",
    `   - خطأ جديد ظهر أول مرة خلال ${SENTRY_WATCH_WINDOW_HOURS} ساعة وتكرر ${SENTRY_NEW_ISSUE_MIN_EVENTS} مرة فأكثر.`,
    "   - خطأ حالته في Sentry «escalating» (يتصاعد).",
    "   غير ذلك alert: false، حتى لو كانت هناك أخطاء قديمة مستمرة.",
    "4. لكل خطأ يستحق (حتى 5): عنوانه القصير بالعربية مع المسار التقني كما هو، عدد مراته، لماذا يستحق (جديد/يتصاعد)، وسببًا مرجّحًا من نص الخطأ إن ظهر، وإلا اتركه فارغًا. لا تخترع أرقامًا.",
    "",
    "ردك دائمًا JSON واحد فقط بأحد شكلين:",
    '{"action":"tool","tool":"<اسم الأداة>","args":{...},"reply":"<ما تبحث عنه>"}',
    '{"action":"answer","reply":"<ملخص سطر>","verdict":{"alert":true|false,"summary":"<سطر عربي واحد>","totalIssues":<عدد الأخطاء النشطة أو null>,"items":[{"title":"...","events":<رقم>,"why":"جديد|يتصاعد","cause":"..."}]}}',
    "نص عادي بلا Markdown داخل القيم. أرقام لاتينية.",
  ].join("\n");
}

export async function runSentryWatch(agent?: AgentStudioAgentRow): Promise<CapabilityResult> {
  if (!agent) throw new Error("مهمة Sentry تحتاج بوتًا منفِّذًا");
  const cx = await connectorForScheduledTask(agent.id, "sentry");
  if (!cx) {
    return needsSetupCard("لا يوجد موصل Sentry يعمل ومسموح لهذا البوت. من «الموصلات» افتح Sentry، ثم اختر هذا البوت من تبويب «البوتات».");
  }
  const missing = SENTRY_WATCH_REQUIRED_TOOLS.filter((n) => !cx.tools.some((t) => t.name === connectorToolKey(cx.row.slug, n)));
  if (missing.length) {
    return needsSetupCard(`فعّل هذه الأدوات على «قراءة» في موصل ${cx.row.name}: ${missing.join("، ")}.`);
  }

  const tools = cx.tools;
  const toolList = tools.map((t) => `- ${t.name}: ${t.description} المعطيات: ${t.argsHint}`).join("\n");
  const system = { role: "system" as const, content: watchPrompt(agent, toolList) };
  const convo: Array<{ role: "user" | "assistant"; content: string }> = [
    { role: "user", content: `ابدأ الفحص المجدول الآن (${new Date().toISOString()}).` },
  ];
  const ctx = { userId: agent.createdBy ?? "system", canViewAllArticles: false };
  const maxSteps = AGENT_MAX_TOOL_STEPS + 1;
  let tokensIn = 0;
  let tokensOut = 0;
  let costUsd = 0;
  let modelId: string | null = null;

  for (let step = 0; step <= maxSteps; step++) {
    const last = step === maxSteps;
    const msgs = last ? [...convo, { role: "user" as const, content: "اكتفِ بما جمعته وأجب الآن بالشكل answer مع verdict." }] : convo;
    const res = await aiGateway.complete({
      feature: `agent-studio-${agent.slug}`,
      userId: agent.createdBy ?? undefined,
      model: { provider: agent.modelProvider as "anthropic", modelId: agent.modelId },
      timeoutMs: 30_000,
      messages: [system, ...msgs],
      options: { maxTokens: 1500, jsonMode: true, cacheSystemPrompt: true },
    });
    tokensIn += res.usage.inputTokens;
    tokensOut += res.usage.outputTokens;
    costUsd += res.estimatedCostUsd;
    modelId = res.modelId;
    const raw = res.truncated ? "" : res.content;
    const step1 = parseAgentStep(raw, last ? [] : tools.map((t) => t.name));
    if (step1.type === "answer") {
      const verdict = parseSentryVerdict(raw);
      if (!verdict) throw new Error("رد النموذج لم يتضمن حكمًا صالحًا");
      return { card: formatSentryWatch(verdict, cx.row.name), modelId, tokensIn, tokensOut, costUsd };
    }
    const tool = tools.find((t) => t.name === step1.tool)!;
    const parsed = tool.args.safeParse(step1.args);
    let resultText: string;
    if (!parsed.success) {
      resultText = `معطيات غير صالحة. الشكل الصحيح: ${tool.argsHint}`;
    } else {
      try {
        resultText = serializeToolResult(await tool.run(parsed.data, ctx));
      } catch (err) {
        resultText = `تعذرت القراءة: ${err instanceof Error ? err.message.slice(0, 200) : "خطأ"}`;
      }
    }
    convo.push({ role: "assistant", content: JSON.stringify({ action: "tool", tool: tool.name, args: step1.args }) });
    convo.push({ role: "user", content: `[نتيجة ${tool.name}]\n${resultText}` });
  }
  throw new Error("لم يصل البوت إلى حكم");
}
