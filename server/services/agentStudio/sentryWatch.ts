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

/** نص يُقصّ بدل أن يُرفض: النموذج قد يطيل، والحكم يبقى صالحًا. */
const clipped = (max: number) => z.string().trim().transform((s) => s.slice(0, max));
const optionalText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v : v == null ? null : String(v)), clipped(max).nullish());
const optionalCount = (max: number) =>
  z.preprocess(
    (v) => (v == null || v === "" || v === "null" ? null : typeof v === "string" ? Number(v.replace(/[,\s]/g, "")) : v),
    z.number().int().min(0).max(max).nullish().catch(null),
  );
const itemSchema = z.object({
  title: clipped(200).pipe(z.string().min(1)),
  events: optionalCount(100_000_000),
  why: optionalText(300),
  cause: optionalText(300),
});
const verdictSchema = z.object({
  alert: z.preprocess((v) => (v === "true" ? true : v === "false" ? false : v), z.boolean()),
  summary: clipped(300).pipe(z.string().min(1)),
  // عنصر تالف لا يُسقط الحكم كله: يُحذف وحده، ونكتفي بأول 5.
  items: z.preprocess(
    (v) => (Array.isArray(v) ? v : []),
    z.array(z.unknown()).transform((arr) =>
      arr
        .map((it) => itemSchema.safeParse(it))
        .flatMap((r) => (r.success ? [r.data] : []))
        .slice(0, 5),
    ),
  ),
  totalIssues: optionalCount(1_000_000),
});
export type SentryWatchVerdict = z.infer<typeof verdictSchema>;

/** يستخرج حكم النموذج من رده النهائي. null = رد غير صالح. */
export function parseSentryVerdict(raw: string): SentryWatchVerdict | null {
  const match = (raw || "").match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]) as Record<string, unknown>;
    const base = typeof obj.verdict === "object" && obj.verdict ? (obj.verdict as Record<string, unknown>) : obj;
    // ملخص ناقص؟ نأخذ «reply» إن وُجد بدل رفض حكم سليم.
    const inner =
      (typeof base.summary !== "string" || !base.summary.trim()) && typeof obj.reply === "string"
        ? { ...base, summary: obj.reply }
        : base;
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
  // النموذج يكتب أحيانًا اسم أداة Sentry وحده (search_issues) بدل الاسم الكامل.
  const resolveTool = (name: string) =>
    tools.find((t) => t.name === name) ?? tools.find((t) => t.name.endsWith(`__${name}`));
  const allowed = [...tools.map((t) => t.name), ...tools.map((t) => t.name.split("__").pop() ?? t.name)];
  const maxSteps = AGENT_MAX_TOOL_STEPS + 1;
  /** فرص تصحيح الصيغة: رد بلا حكم صالح لا يُسقط المهمة من أول مرة. */
  const maxRepairs = 2;
  let repairs = 0;
  let tokensIn = 0;
  let tokensOut = 0;
  let costUsd = 0;
  let modelId: string | null = null;
  let toolSteps = 0;

  for (;;) {
    const last = toolSteps >= maxSteps;
    const msgs = last ? [...convo, { role: "user" as const, content: "اكتفِ بما جمعته وأجب الآن بالشكل answer مع verdict." }] : convo;
    const res = await aiGateway.complete({
      feature: `agent-studio-${agent.slug}`,
      userId: agent.createdBy ?? undefined,
      model: { provider: agent.modelProvider as "anthropic", modelId: agent.modelId },
      timeoutMs: 30_000,
      messages: [system, ...msgs],
      options: { maxTokens: 2000, jsonMode: true, cacheSystemPrompt: true },
    });
    tokensIn += res.usage.inputTokens;
    tokensOut += res.usage.outputTokens;
    costUsd += res.estimatedCostUsd;
    modelId = res.modelId;
    const raw = res.truncated ? "" : res.content;
    const step1 = parseAgentStep(raw, last ? [] : allowed);
    const tool = step1.type === "tool" ? resolveTool(step1.tool) : undefined;
    if (!tool) {
      const verdict = parseSentryVerdict(raw);
      if (verdict) return { card: formatSentryWatch(verdict, cx.row.name), modelId, tokensIn, tokensOut, costUsd };
      if (repairs >= maxRepairs) {
        console.warn("[sentry-watch] invalid verdict:", res.truncated ? "(truncated)" : raw.slice(0, 300));
        throw new Error("رد النموذج لم يتضمن حكمًا صالحًا");
      }
      repairs += 1;
      if (raw) convo.push({ role: "assistant", content: raw.slice(0, 2000) });
      convo.push({
        role: "user",
        content: res.truncated
          ? "ردك انقطع لطوله. أعد الحكم مختصرًا: JSON واحد بالشكل answer مع verdict، وحتى 5 عناصر بجمل قصيرة."
          : "ردك لم يكن بالشكل المطلوب. أجب الآن بـ JSON واحد فقط بالشكل answer مع verdict (alert و summary إلزاميان).",
      });
      continue;
    }
    toolSteps += 1;
    const parsed = tool.args.safeParse(step1.type === "tool" ? step1.args : {});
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
    convo.push({ role: "assistant", content: JSON.stringify({ action: "tool", tool: tool.name, args: step1.type === "tool" ? step1.args : {} }) });
    convo.push({ role: "user", content: `[نتيجة ${tool.name}]\n${resultText}` });
  }
}
