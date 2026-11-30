// نافذة البوت: إنشاء أو تعديل على خطوتين (الشخصية والدور ← ربط المهام)، وحذف بتأكيد الاسم.
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  AGENT_CAPABILITIES,
  AGENT_DOMAIN_LABELS,
  AGENT_MASCOTS,
  AGENT_MASCOT_LABELS,
  AGENT_MODELS,
  AGENT_SCHEDULES,
  AGENT_SCHEDULE_LABELS,
  AGENT_MAX_DAILY_RUN_LIMIT,
  AGENT_MAX_MONTHLY_BUDGET_USD,
  DEFAULT_AGENT_DAILY_RUN_LIMIT,
  DEFAULT_AGENT_MONTHLY_BUDGET_USD,
  DEFAULT_AGENT_MODEL_ID,
  estimateMonthlyCostUsd,
  type AgentCostEstimateDTO,
  type AgentDTO,
  type AgentMascot,
  type AgentSchedule,
} from "@shared/agentStudio";
import { Mascot } from "./Mascot";

const OVERVIEW_KEY = ["/api/admin/agent-studio/overview"];

interface Draft {
  name: string;
  avatarKey: AgentMascot;
  roleDescription: string;
  modelId: string;
  tasks: Record<string, { on: boolean; schedule: AgentSchedule }>;
  /** نص الحقل كما يكتبه المسؤول؛ فارغ = بلا سقف. */
  budget: string;
  dailyLimit: string;
}

type TemplateDraft = Omit<Draft, "tasks" | "budget" | "dailyLimit">;
export const TEMPLATES: { label: string; draft: TemplateDraft; tasks: Record<string, AgentSchedule> }[] = [
  {
    label: "مراقب النماذج",
    draft: { name: "مراقب النماذج", avatarKey: "drop", roleDescription: "يتابع صحة نماذج الذكاء والميزانيات وينبهني عند التعثر.", modelId: DEFAULT_AGENT_MODEL_ID },
    tasks: { "ai_ops.models_health": "h1" },
  },
  {
    label: "مراقب الإنفاق",
    draft: { name: "مراقب الإنفاق", avatarKey: "sun", roleDescription: "يراقب إنفاق الذكاء الاصطناعي اليومي وأي قفزة مفاجئة.", modelId: DEFAULT_AGENT_MODEL_ID },
    tasks: { "ai_ops.spend_watch": "h3" },
  },
  {
    label: "مشرف التعليقات",
    draft: { name: "مشرف التعليقات", avatarKey: "cloud", roleDescription: "يلخص طابور التعليقات المعلقة والمعلّمة للمراجعة.", modelId: DEFAULT_AGENT_MODEL_ID },
    tasks: { "comments.queue_digest": "h1" },
  },
  {
    label: "مراقب المسودات",
    draft: { name: "مراقب المسودات", avatarKey: "sprout", roleDescription: "يتابع المواد التي تنتظر المراجعة والمجدول، وينبهني إن فات موعد نشر مادة.", modelId: DEFAULT_AGENT_MODEL_ID },
    tasks: { "editorial.drafts_digest": "h1" },
  },
  {
    label: "مراقب الخادم",
    draft: { name: "مراقب الخادم", avatarKey: "flame", roleDescription: "يراقب القاعدة والذاكرة والضغط على الخادم وينبهني قبل أن يتعطل شيء.", modelId: DEFAULT_AGENT_MODEL_ID },
    tasks: { "ops.system_health": "h1" },
  },
  {
    label: "تقرير القراء",
    draft: { name: "تقرير القراء", avatarKey: "palm", roleDescription: "يلخص لي كل صباح الأكثر قراءة وحجم النشر وتفاعل القراء.", modelId: DEFAULT_AGENT_MODEL_ID },
    tasks: { "readers.engagement_report": "daily" },
  },
];

function emptyTasks(): Draft["tasks"] {
  return Object.fromEntries(AGENT_CAPABILITIES.map((c) => [c.key, { on: false, schedule: c.defaultSchedule }]));
}

const limitsDefault = { budget: String(DEFAULT_AGENT_MONTHLY_BUDGET_USD), dailyLimit: String(DEFAULT_AGENT_DAILY_RUN_LIMIT) };

function draftFrom(agent: AgentDTO | null): Draft {
  if (!agent) return { name: "", avatarKey: "star", roleDescription: "", modelId: DEFAULT_AGENT_MODEL_ID, tasks: emptyTasks(), ...limitsDefault };
  const tasks = emptyTasks();
  for (const a of agent.assignments) tasks[a.capabilityKey] = { on: a.isEnabled, schedule: a.schedule };
  return {
    name: agent.name,
    avatarKey: agent.avatarKey,
    roleDescription: agent.roleDescription,
    modelId: agent.modelId,
    tasks,
    budget: agent.monthlyBudgetUsd == null ? "" : String(agent.monthlyBudgetUsd),
    dailyLimit: agent.dailyRunLimit == null ? "" : String(agent.dailyRunLimit),
  };
}

/** فارغ = بلا سقف (null)؛ غير ذلك رقم ضمن الحد، وإلا undefined (غير صالح). */
function parseLimit(v: string, max: number, int: boolean): number | null | undefined {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > max || (int && !Number.isInteger(n))) return undefined;
  return n;
}

const pill = "h-11 px-5 rounded-full text-[15px] font-semibold transition-colors disabled:opacity-50";
const primary = `${pill} bg-[#1E9BE6] text-white hover:bg-[#178AD0] shadow-[0_6px_14px_rgba(30,155,230,0.28)]`;
const soft = `${pill} bg-[#E6F4FD] text-[#0B6FA8] hover:bg-[#D6ECFA]`;
const ghost = `${pill} bg-transparent text-[#55667A] hover:bg-[#F4F7FB]`;
const fieldCls = "w-full rounded-2xl border border-[#E3E9F0] bg-white px-4 py-3 text-[15px] text-[#1B2B3A] outline-none focus:border-[#1E9BE6]";

export function BotDialog({ open, agent, onClose, onSaved, onDelete }: {
  open: boolean;
  agent: AgentDTO | null;
  onClose: () => void;
  onSaved: (id: string) => void;
  onDelete: (agent: AgentDTO) => void;
}) {
  const { toast } = useToast();
  const [step, setStep] = useState<1 | 2>(1);
  const [d, setD] = useState<Draft>(() => draftFrom(agent));
  useEffect(() => {
    if (open) {
      setD(draftFrom(agent));
      setStep(1);
    }
  }, [open, agent]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));
  const model = AGENT_MODELS.find((m) => m.modelId === d.modelId) ?? AGENT_MODELS[0];
  const grouped = useMemo(() => {
    const g = new Map<string, typeof AGENT_CAPABILITIES>();
    for (const c of AGENT_CAPABILITIES) g.set(c.domain, [...(g.get(c.domain) ?? []), c]);
    return [...g.entries()];
  }, []);
  const enabled = AGENT_CAPABILITIES.filter((c) => d.tasks[c.key]?.on);
  const budget = parseLimit(d.budget, AGENT_MAX_MONTHLY_BUDGET_USD, false);
  const dailyLimit = parseLimit(d.dailyLimit, AGENT_MAX_DAILY_RUN_LIMIT, true);
  const limitsValid = budget !== undefined && dailyLimit !== undefined;
  const { data: estRaw } = useQuery<AgentCostEstimateDTO>({ queryKey: ["/api/admin/agent-studio/cost-estimate"], enabled: open, staleTime: 300_000 });
  const perMsg = estRaw?.models?.find((m) => m.modelId === d.modelId);
  const est = estimateMonthlyCostUsd({
    tasks: enabled.map((c) => ({ capabilityKey: c.key, schedule: d.tasks[c.key].schedule })),
    chatCostPerMessageUsd: perMsg?.perMessageUsd ?? 0,
    chatMessagesPerDay: 10,
  });

  const save = useMutation({
    mutationFn: async (startPaused: boolean) => {
      const body = {
        name: d.name.trim(),
        avatarKey: d.avatarKey,
        roleDescription: d.roleDescription.trim(),
        modelId: d.modelId,
        monthlyBudgetUsd: budget ?? null,
        dailyRunLimit: dailyLimit ?? null,
        assignments: AGENT_CAPABILITIES.filter((c) => d.tasks[c.key]?.on || agent?.assignments.some((a) => a.capabilityKey === c.key)).map((c) => ({
          capabilityKey: c.key,
          schedule: d.tasks[c.key].schedule,
          isEnabled: d.tasks[c.key].on,
        })),
      };
      if (agent) {
        await apiRequest(`/api/admin/agent-studio/agents/${agent.id}`, { method: "PATCH", body: JSON.stringify(body) });
        return agent.id;
      }
      const r = await apiRequest<{ id: string }>("/api/admin/agent-studio/agents", { method: "POST", body: JSON.stringify(body) });
      if (startPaused) await apiRequest(`/api/admin/agent-studio/agents/${r.id}`, { method: "PATCH", body: JSON.stringify({ status: "paused" }) });
      return r.id;
    },
    onSuccess: (id) => {
      queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
      queryClient.invalidateQueries({ queryKey: [`/api/admin/agent-studio/agents/${id}/messages`] });
      toast({ title: agent ? "حُفظ التعديل" : "أُنشئ البوت" });
      onSaved(id);
    },
    onError: (err: Error) => toast({ title: "تعذر الحفظ", description: err.message, variant: "destructive" }),
  });

  const canNext = d.name.trim().length >= 2;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="flex max-h-[calc(100dvh-32px)] w-[calc(100%-24px)] max-w-[640px] flex-col gap-0 overflow-hidden rounded-[22px] border-0 bg-white p-0 font-[IBM_Plex_Sans_Arabic] text-[#1B2B3A]">
        {step === 1 ? (
          <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6 sm:p-7">
            <DialogHeader className="text-right space-y-1 pr-8">
              <span className="text-[13px] text-[#617183]">{agent ? "ملف البوت · الخطوة 1 من 2" : "الخطوة 1 من 2"}</span>
              <DialogTitle className="text-[24px] font-bold">{agent ? "تعديل البوت" : "بوت جديد"}</DialogTitle>
              <DialogDescription className="sr-only">اختر الشخصية والاسم والدور والنموذج</DialogDescription>
            </DialogHeader>

            <div className="flex items-center gap-5">
              <div className="rounded-[22px] bg-[#F4F7FB] p-4"><Mascot kind={d.avatarKey} size={96} /></div>
              <div className="flex flex-col gap-1">
                <span className="text-[13px] text-[#617183]">الشخصية</span>
                <span className="text-[17px] font-bold">{AGENT_MASCOT_LABELS[d.avatarKey]}</span>
              </div>
            </div>
            <div role="radiogroup" aria-label="الشخصية" className="grid grid-cols-6 gap-2">
              {AGENT_MASCOTS.map((m) => (
                <button key={m} type="button" role="radio" aria-checked={d.avatarKey === m} aria-label={AGENT_MASCOT_LABELS[m]} onClick={() => set("avatarKey", m)}
                  className={`flex items-center justify-center rounded-2xl p-2 transition-colors ${d.avatarKey === m ? "bg-[#E6F4FD] ring-2 ring-[#1E9BE6]" : "bg-[#F4F7FB] hover:bg-[#EAF2F9]"}`}>
                  <Mascot kind={m} size={40} animate={false} />
                </button>
              ))}
            </div>

            {!agent && (
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold text-[#55667A]">ابدأ من قالب جاهز</span>
                <div className="flex flex-wrap gap-2">
                  {TEMPLATES.map((t) => (
                    <button key={t.label} type="button" className="h-9 rounded-full border border-[#BFE1F7] bg-white px-4 text-[14px] font-semibold text-[#0B6FA8] hover:bg-[#E6F4FD]"
                      onClick={() => {
                        const tasks = emptyTasks();
                        for (const [k, s] of Object.entries(t.tasks)) tasks[k] = { on: true, schedule: s };
                        setD((p) => ({ ...t.draft, tasks, budget: p.budget, dailyLimit: p.dailyLimit }));
                      }}>
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-[#55667A]">الاسم</span>
              <input className={fieldCls} value={d.name} maxLength={80} onChange={(e) => set("name", e.target.value)} placeholder="مثلًا: مراقب النماذج" />
            </label>
            <label className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-[#55667A]">بماذا يساعد هذا البوت؟</span>
              <textarea className={`${fieldCls} min-h-[84px] leading-7`} value={d.roleDescription} maxLength={2000} onChange={(e) => set("roleDescription", e.target.value)} />
            </label>

            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-[#55667A]">النموذج (للمحادثة فقط)</span>
              <div className="overflow-hidden rounded-2xl border border-[#EEF2F6]">
                {AGENT_MODELS.map((m, i) => (
                  <button key={m.modelId} type="button" onClick={() => set("modelId", m.modelId)}
                    className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-right ${i > 0 ? "border-t border-[#EEF2F6]" : ""} ${d.modelId === m.modelId ? "bg-[#F2F9FE]" : "bg-white"}`}>
                    <span className="flex flex-col">
                      <span className="text-[15px] font-semibold">{m.label}</span>
                      <span className="text-[13px] text-[#617183]">{m.hint}</span>
                    </span>
                    <span className={`h-5 w-5 rounded-full border-2 ${d.modelId === m.modelId ? "border-[#1E9BE6] bg-[#1E9BE6] shadow-[inset_0_0_0_3px_#fff]" : "border-[#C9D4DF]"}`} />
                  </button>
                ))}
              </div>
              <span className="text-[12px] text-[#617183]">المهام المجدولة لا تستدعي أي نموذج؛ النموذج يعمل في المحادثة فقط: يقرأ البيانات بأدواته ويجيب على سؤالك.</span>
            </div>

          </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[#EEF2F6] bg-white px-6 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-7">
              <button className={primary} disabled={!canNext} onClick={() => setStep(2)}>التالي: اربط المهام</button>
              <button className={ghost} onClick={onClose}>إلغاء</button>
              {agent && <button className={`${pill} mr-auto bg-transparent text-[#BF3038] hover:bg-[#FDECEC]`} onClick={() => onDelete(agent)}>حذف البوت</button>}
            </div>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-6 sm:p-7">
            <DialogHeader className="text-right space-y-1 pr-8">
              <span className="text-[13px] text-[#617183]">{d.name} · الخطوة 2 من 2</span>
              <DialogTitle className="text-[24px] font-bold">اربط المهام</DialogTitle>
              <DialogDescription className="text-[14px] text-[#55667A]">فعّل ما يتولاه البوت ومتى يعمل. المهام قراءة فقط: البوت يبلغك ولا يغيّر شيئًا.</DialogDescription>
            </DialogHeader>

            {grouped.map(([domain, caps]) => (
              <div key={domain} className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold text-[#55667A]">{AGENT_DOMAIN_LABELS[domain as keyof typeof AGENT_DOMAIN_LABELS]}</span>
                <div className="overflow-hidden rounded-2xl border border-[#EEF2F6] bg-white">
                  {caps.map((c, i) => {
                    const t = d.tasks[c.key];
                    return (
                      <div key={c.key} className={`flex flex-col gap-3 px-4 py-3 ${i > 0 ? "border-t border-[#EEF2F6]" : ""}`}>
                        <div className="flex items-start justify-between gap-3">
                          <span className="flex flex-col gap-0.5">
                            <span className="flex items-center gap-2 text-[15px] font-semibold">
                              {c.labelAr}
                              <span className="rounded-full bg-[#E8F7EF] px-2 py-0.5 text-[11px] font-semibold text-[#13734E]">قراءة · مجانية</span>
                            </span>
                            <span className="text-[13px] leading-6 text-[#617183]">{c.descriptionAr}</span>
                          </span>
                          <Switch dir="ltr" checked={t.on} onCheckedChange={(on) => setD((p) => ({ ...p, tasks: { ...p.tasks, [c.key]: { ...t, on } } }))} aria-label={c.labelAr} />
                        </div>
                        {t.on && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="ml-1 text-[12px] text-[#617183]">متى</span>
                            {AGENT_SCHEDULES.map((s) => (
                              <button key={s} type="button" onClick={() => setD((p) => ({ ...p, tasks: { ...p.tasks, [c.key]: { ...t, schedule: s } } }))}
                                className={`h-8 rounded-full px-3 text-[13px] font-semibold ${t.schedule === s ? "bg-[#1E9BE6] text-white" : "bg-[#F4F7FB] text-[#55667A] hover:bg-[#EAF2F9]"}`}>
                                {AGENT_SCHEDULE_LABELS[s]}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-[#55667A]">حدود البوت</span>
              <div className="overflow-hidden rounded-2xl border border-[#EEF2F6] bg-white">
                <label className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="flex flex-col">
                    <span className="text-[15px] font-semibold">السقف الشهري بالدولار</span>
                    <span className="text-[12px] text-[#617183]">يوقف البوت نفسه عند بلوغه. فارغ = بلا سقف.</span>
                  </span>
                  <input inputMode="decimal" dir="ltr" value={d.budget} onChange={(e) => set("budget", e.target.value)} aria-label="السقف الشهري بالدولار"
                    className={`w-24 rounded-xl border px-3 py-2 text-center text-[15px] outline-none focus:border-[#1E9BE6] ${budget === undefined ? "border-[#E5484D]" : "border-[#E3E9F0]"}`} />
                </label>
                <label className="flex items-center justify-between gap-3 border-t border-[#EEF2F6] px-4 py-3">
                  <span className="flex flex-col">
                    <span className="text-[15px] font-semibold">الحد اليومي</span>
                    <span className="text-[12px] text-[#617183]">عدد التشغيلات والرسائل في اليوم. فارغ = بلا حد.</span>
                  </span>
                  <input inputMode="numeric" dir="ltr" value={d.dailyLimit} onChange={(e) => set("dailyLimit", e.target.value)} aria-label="الحد اليومي"
                    className={`w-24 rounded-xl border px-3 py-2 text-center text-[15px] outline-none focus:border-[#1E9BE6] ${dailyLimit === undefined ? "border-[#E5484D]" : "border-[#E3E9F0]"}`} />
                </label>
              </div>
            </div>

            <div className="flex flex-col gap-1 rounded-2xl bg-[#F4F7FB] px-4 py-3 text-[14px]">
              <span className="font-semibold">التكلفة المتوقعة: نحو {est.totalUsd.toFixed(2)}$ شهريًا</span>
              <span className="text-[#55667A]">
                {enabled.length === 0 ? "لا مهام مجدولة مفعّلة." : `${enabled.length} مهمة مجدولة مجانية (0$).`}
                {" "}المحادثة على {model.label}: نحو {(perMsg?.perMessageUsd ?? 0).toFixed(3)}$ للرسالة
                {perMsg?.source === "actual" ? ` (متوسط فعلي من ${perMsg.sampleSize} رسالة في آخر 30 يومًا)` : " (تقدير أولي)"}، محسوبة على 10 رسائل يوميًا.
              </span>
            </div>

          </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[#EEF2F6] bg-white px-6 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-7">
              <button className={primary} disabled={save.isPending || !limitsValid} onClick={() => save.mutate(false)}>{agent ? "احفظ التعديل" : "احفظ وشغّل البوت"}</button>
              {!agent && <button className={soft} disabled={save.isPending || !limitsValid} onClick={() => save.mutate(true)}>احفظ موقوفًا</button>}
              <button className={ghost} onClick={() => setStep(1)}>رجوع</button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function DeleteBotDialog({ agent, onClose, onDeleted, onPauseInstead }: {
  agent: AgentDTO | null;
  onClose: () => void;
  onDeleted: () => void;
  onPauseInstead: (agent: AgentDTO) => void;
}) {
  const { toast } = useToast();
  const [typed, setTyped] = useState("");
  useEffect(() => {
    setTyped("");
  }, [agent]);
  const del = useMutation({
    mutationFn: () => apiRequest(`/api/admin/agent-studio/agents/${agent!.id}`, { method: "DELETE", body: JSON.stringify({ confirmName: typed }) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
      toast({ title: "حُذف البوت" });
      onDeleted();
    },
    onError: (err: Error) => toast({ title: "تعذر الحذف", description: err.message, variant: "destructive" }),
  });
  return (
    <Dialog open={!!agent} onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="w-[calc(100%-24px)] max-w-[460px] rounded-[22px] border-0 bg-white p-6 font-[IBM_Plex_Sans_Arabic] text-[#1B2B3A]">
        {agent && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <Mascot kind={agent.avatarKey} size={52} animate={false} state="paused" />
              <DialogHeader className="text-right space-y-0.5">
                <span className="text-[13px] text-[#617183]">حذف بوت</span>
                <DialogTitle className="text-[20px] font-bold">حذف «{agent.name}»؟</DialogTitle>
              </DialogHeader>
            </div>
            <DialogDescription asChild>
              <ul className="list-disc space-y-1 pr-5 text-[14px] leading-7 text-[#55667A]">
                <li>يختفي من القائمة ويتوقف كل ما جدولته له فورًا.</li>
                <li>سجل ما فعله يبقى محفوظًا للتدقيق.</li>
              </ul>
            </DialogDescription>
            <label className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-[#55667A]">اكتب اسم البوت للتأكيد</span>
              <input className={fieldCls} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={agent.name} />
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button className={`${pill} bg-[#E5484D] text-white hover:bg-[#CF3A3F]`} disabled={typed.trim() !== agent.name.trim() || del.isPending} onClick={() => del.mutate()}>احذف البوت</button>
              <button className={ghost} onClick={onClose}>إلغاء</button>
              {agent.status === "active" && <button className={`${pill} mr-auto bg-transparent text-[#0B6FA8] hover:bg-[#E6F4FD]`} onClick={() => onPauseInstead(agent)}>أو أوقفه مؤقتًا</button>}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
