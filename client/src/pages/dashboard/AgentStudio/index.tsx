// استوديو بوتات سبق (/dashboard/agents) — حسب النموذج المعتمد:
// شريط الحالة ← قائمة البوتات ← محادثة البوت مع بطاقات التشغيل. على الجوال: القائمة ثم المحادثة.
// المحادثة تقرأ البيانات بأدوات وتجيب على السؤال نفسه. الأفعال تظهر بطاقة «نفّذ / إلغاء» ولا تُنفَّذ إلا بنقرة ممن طلبها.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/DashboardLayout";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import {
  AGENT_MODELS,
  AGENT_STATE_LABELS,
  AGENT_STUDIO_PERMISSIONS as P,
  getCapability,
  type AgentActionDTO,
  type AgentDTO,
  type AgentDisplayState,
  type AgentMessageDTO,
  type AgentStudioOverview,
} from "@shared/agentStudio";
import { Mascot, MASCOT_CSS } from "./Mascot";
import { BotDialog, DeleteBotDialog, TEMPLATES } from "./BotDialog";

/** ردود قديمة فيها Markdown: «**عريض**» يُعرض عريضًا، وتُحذف علامات ` (البوت يكتب الآن نصًا عاديًا). */
function BotText({ text }: { text: string }) {
  const parts = text.replace(/`/g, "").split(/\*\*(.+?)\*\*/g);
  return <>{parts.map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p))}</>;
}

const OVERVIEW_KEY = ["/api/admin/agent-studio/overview"];
const msgsKey = (id: string) => [`/api/admin/agent-studio/agents/${id}/messages`];

const has = (perms: string[], code: string) => perms.includes("*") || perms.includes(code);

const timeFmt = new Intl.DateTimeFormat("ar-u-nu-latn-ca-gregory", { hour: "numeric", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("ar-u-nu-latn-ca-gregory", { weekday: "long", day: "numeric", month: "long" });
const dateFmt = new Intl.DateTimeFormat("ar-u-nu-latn-ca-gregory", { day: "numeric", month: "long" });

function shortTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return timeFmt.format(d);
  const y = new Date(now.getTime() - 86_400_000);
  if (d.toDateString() === y.toDateString()) return "أمس";
  return dateFmt.format(d);
}

const usd = (n: number) => `${(Math.round(n * 100) / 100).toFixed(2)}$`;

const STATE_STYLE: Record<AgentDisplayState, { dot: string; chipBg: string; chipFg: string }> = {
  idle: { dot: "#2BB673", chipBg: "#E8F7EF", chipFg: "#13734E" },
  running: { dot: "#1E9BE6", chipBg: "#E6F4FD", chipFg: "#0B6FA8" },
  waiting: { dot: "#F5A524", chipBg: "#FFF4E0", chipFg: "#8A5A00" },
  error: { dot: "#E5484D", chipBg: "#FDECEC", chipFg: "#BF3038" },
  paused: { dot: "#9AA8B6", chipBg: "#F0F3F6", chipFg: "#55667A" },
};

const FILTERS: Exclude<AgentDisplayState, "idle">[] = ["waiting", "running", "error", "paused"];
const FILTER_LABELS: Record<(typeof FILTERS)[number], string> = { waiting: "يحتاج انتباهك", running: "يعمل الآن", error: "متعثر", paused: "موقوف" };

function StateChip({ state }: { state: AgentDisplayState }) {
  const s = STATE_STYLE[state];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold" style={{ background: s.chipBg, color: s.chipFg }}>
      <span className={`h-2 w-2 rounded-full ${state === "running" ? "as-live" : ""}`} style={{ background: s.dot }} />
      {AGENT_STATE_LABELS[state]}
    </span>
  );
}

function RunCard({ m, onRetry }: { m: AgentMessageDTO; onRetry?: () => void }) {
  const run = m.run;
  if (!run) return null;
  const failed = run.status === "failed";
  const chip = run.status === "running"
    ? { label: "يعمل", bg: "#E6F4FD", fg: "#0B6FA8" }
    : failed
      ? { label: "تعثر", bg: "#FDECEC", fg: "#BF3038" }
      : run.attention
        ? { label: "يحتاج انتباهك", bg: "#FFF4E0", fg: "#8A5A00" }
        : { label: "تم", bg: "#E8F7EF", fg: "#13734E" };
  return (
    <div className={`w-full max-w-[560px] self-start rounded-[18px] bg-white p-4 sm:mr-[38px] ${failed ? "border border-[#F6D3D5]" : "shadow-[0_1px_3px_rgba(27,43,58,0.06)]"}`}>
      <div className="flex items-center gap-2.5">
        <span className={`flex h-8 w-8 items-center justify-center rounded-[11px] ${failed ? "bg-[#FDECEC] text-[#BF3038]" : "bg-[#E6F4FD] text-[#1E9BE6]"}`}>
          {failed ? <b>!</b> : <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>}
        </span>
        <span className="flex-1 text-[15px] font-semibold">{run.title}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${run.status === "running" ? "as-live" : ""}`} style={{ background: chip.bg, color: chip.fg }}>{chip.label}</span>
      </div>
      {run.summaryAr && <p className="mt-2 text-[14px] font-semibold leading-7">{run.summaryAr}</p>}
      {run.lines.length > 0 && (
        <ul className="mt-1 flex list-disc flex-col gap-1 pr-5 text-[14px] leading-7">
          {run.lines.map((l, i) => <li key={i}>{l}</li>)}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#EEF2F6] pt-2">
        <span className="flex-1 text-[12px] text-[#617183]">{run.meta}</span>
        {failed && onRetry && (
          <button onClick={onRetry} className="h-9 rounded-full bg-[#1E9BE6] px-4 text-[13px] font-semibold text-white">أعد التشغيل</button>
        )}
      </div>
    </div>
  );
}

function minutesLeft(iso: string): number {
  return Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 60_000));
}

function ActionCard({ a, busy, onDecide }: { a: AgentActionDTO; busy: boolean; onDecide: (d: "confirm" | "cancel") => void }) {
  const head =
    a.status === "pending"
      ? { text: a.canDecide ? "ينتظر قرارك" : "ينتظر قرار من طلبه", fg: "#0B6FA8", dot: "#1E9BE6" }
      : a.status === "running"
        ? { text: "جارٍ التنفيذ…", fg: "#0B6FA8", dot: "#1E9BE6" }
        : a.status === "executed"
          ? { text: `تمت بنجاح${a.decidedAt ? ` · ${shortTime(a.decidedAt)}` : ""}`, fg: "#13734E", dot: "#2BB673" }
          : a.status === "failed"
            ? { text: "لم تتم", fg: "#BF3038", dot: "#E5484D" }
            : a.status === "cancelled"
              ? { text: "ألغيته · لم يتغير شيء", fg: "#55667A", dot: "#9AA8B6" }
              : { text: "انتهت مهلته", fg: "#55667A", dot: "#9AA8B6" };
  const muted = a.status === "cancelled" || a.status === "expired";
  return (
    <section aria-label="طلب تنفيذ" className="w-full max-w-[560px] self-start overflow-hidden rounded-[20px] border border-[#DCE6F0] bg-white shadow-[0_2px_10px_rgba(27,43,58,0.06)] sm:mr-[38px]">
      <div className="flex items-center gap-2 px-[18px] pt-3.5 text-[13px] font-semibold" style={{ color: head.fg }}>
        <span className={`h-2 w-2 rounded-full ${a.status === "running" ? "as-live" : ""}`} style={{ background: head.dot }} />
        {head.text}
      </div>
      <p className={`m-0 px-[18px] pb-3 pt-1.5 text-[17px] font-bold leading-[1.6] ${muted ? "text-[#55667A]" : ""}`}>{a.summaryAr}</p>
      {a.details.length > 0 && (
        <dl className="m-0 border-t border-[#EEF2F6]">
          {a.details.map((d, i) => (
            <div key={i} className="flex gap-3 border-b border-[#EEF2F6] px-[18px] py-2.5 text-[14px] last:border-b-0">
              <dt className="w-[84px] shrink-0 text-[#55667A]">{d.label}</dt>
              <dd className="m-0 min-w-0 break-words leading-7">{d.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {a.status === "pending" && a.canDecide && (
        <div className="flex flex-wrap items-center gap-2.5 border-t border-[#EEF2F6] bg-[#F8FBFE] px-[18px] py-3.5">
          <button type="button" disabled={busy} onClick={() => onDecide("confirm")}
            className="h-11 rounded-full bg-[#1E9BE6] px-[26px] text-[15px] font-semibold text-white disabled:opacity-50">نفّذ</button>
          <button type="button" disabled={busy} onClick={() => onDecide("cancel")}
            className="h-11 rounded-full border border-[#DCE6F0] bg-white px-[22px] text-[15px] disabled:opacity-50">إلغاء</button>
          <span className="flex-1 text-left text-[12px] text-[#617183]">بصلاحياتك أنت · تنتهي خلال {minutesLeft(a.expiresAt)} دقيقة</span>
        </div>
      )}
      {a.status === "running" && (
        <div className="border-t border-[#EEF2F6] bg-[#F8FBFE] px-[18px] py-3.5 text-[14px] text-[#55667A]">ثوانٍ…</div>
      )}
      {a.status === "executed" && (
        <div className="flex flex-wrap items-center gap-3 border-t border-[#E1F1E7] bg-[#F2FAF5] px-[18px] py-3.5 text-[14px]">
          <span className="flex-1 leading-7">{a.resultAr} سُجّل في سجل التدقيق باسمك.</span>
          {a.link && <a href={a.link} className="font-semibold text-[#0B6FA8]">افتح</a>}
        </div>
      )}
      {a.status === "failed" && (
        <div className="mx-[18px] mb-4 mt-1 rounded-[14px] bg-[#FEF3F2] p-3 text-[14px] leading-7 text-[#7A271A]">
          السبب: {a.errorAr ?? "خطأ غير معروف"}. لم يتغير شيء.
        </div>
      )}
      {a.status === "expired" && (
        <div className="border-t border-[#EEF2F6] px-[18px] py-3.5 text-[13px] leading-7 text-[#55667A]">
          مرّت 15 دقيقة دون قرار، فلم يُنفَّذ شيء. اطلبه من جديد ليقرأ البوت الحالة الحالية.
        </div>
      )}
    </section>
  );
}

function Chat({ agent, canChat, canManage, onEdit }: { agent: AgentDTO; canChat: boolean; canManage: boolean; onEdit: () => void }) {
  const { toast } = useToast();
  const [draft, setDraft] = useState("");
  const listRef = useRef<HTMLDivElement>(null);
  const { data: raw, isLoading } = useQuery<AgentMessageDTO[]>({
    queryKey: msgsKey(agent.id),
    refetchInterval: agent.state === "running" ? 2000 : 8000,
  });
  const msgs = Array.isArray(raw) ? raw : [];
  useEffect(() => {
    // تمرير صندوق المحادثة وحده إلى آخره (لا الصفحة)، بعد أن يُرسم المحتوى
    const el = listRef.current;
    if (el) requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
  }, [msgs.length, agent.id]);
  // على الجوال تظهر المحادثة بعد أن كانت مخفية (ارتفاعها صفر): نعيد التمرير لآخرها عند ظهورها
  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let lastH = el.clientHeight;
    const ro = new ResizeObserver(() => {
      if (lastH === 0 && el.clientHeight > 0) el.scrollTop = el.scrollHeight;
      lastH = el.clientHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: msgsKey(agent.id) });
    queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
  };
  const send = useMutation({
    mutationFn: (text: string) => apiRequest<AgentMessageDTO[]>(`/api/admin/agent-studio/agents/${agent.id}/messages`, { method: "POST", body: JSON.stringify({ text }) }),
    onSuccess: (list) => {
      if (Array.isArray(list)) queryClient.setQueryData(msgsKey(agent.id), list);
      refresh();
    },
    onError: (err: Error) => toast({ title: "تعذر الإرسال", description: err.message, variant: "destructive" }),
  });
  const run = useMutation({
    mutationFn: (capabilityKey: string) => apiRequest(`/api/admin/agent-studio/agents/${agent.id}/run`, { method: "POST", body: JSON.stringify({ capabilityKey }) }),
    onSettled: refresh,
    onError: (err: Error) => toast({ title: "تعذر التشغيل", description: err.message, variant: "destructive" }),
  });
  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "confirm" | "cancel" }) =>
      apiRequest<{ messages: AgentMessageDTO[] }>(`/api/admin/agent-studio/agents/${agent.id}/actions/${id}/decide`, { method: "POST", body: JSON.stringify({ decision }) }),
    onSuccess: (res) => {
      if (Array.isArray(res?.messages)) queryClient.setQueryData(msgsKey(agent.id), res.messages);
    },
    onSettled: refresh,
    onError: (err: Error) => toast({ title: "تعذر تنفيذ الطلب", description: err.message, variant: "destructive" }),
  });
  const setStatus = useMutation({
    mutationFn: (status: "active" | "paused") => apiRequest(`/api/admin/agent-studio/agents/${agent.id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
    onSettled: refresh,
    onError: (err: Error) => toast({ title: "تعذر تغيير الحالة", description: err.message, variant: "destructive" }),
  });

  const tasks = agent.assignments.filter((a) => a.isEnabled);
  const caps = tasks.map((a) => getCapability(a.capabilityKey)).filter(Boolean);
  const model = AGENT_MODELS.find((m) => m.modelId === agent.modelId)?.label ?? agent.modelId;
  const busy = send.isPending || run.isPending;
  const submit = (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    setDraft("");
    send.mutate(t);
  };

  return (
    <main className="flex min-h-0 min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3.5 border-b border-[#EEF2F6] bg-white px-5 py-4 sm:px-7">
        <Mascot kind={agent.avatarKey} size={52} state={agent.state} />
        <div className="flex min-w-[200px] flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="m-0 text-[20px] font-bold">{agent.name}</h2>
            <StateChip state={agent.state} />
          </div>
          <span className="text-[13px] text-[#55667A]">
            {(agent.state === "idle" && agent.status === "active" ? agent.roleDescription : agent.stateDetail) || "بلا وصف"} · {model} · اليوم {usd(agent.costTodayUsd)} · الشهر {usd(agent.costMonthUsd)}{agent.monthlyBudgetUsd != null ? ` من ${usd(agent.monthlyBudgetUsd)}` : ""}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {canChat && caps[0] && (
            <button disabled={busy || agent.status === "paused"} onClick={() => run.mutate(caps[0]!.key)}
              className="flex h-10 items-center gap-1.5 rounded-full bg-[#1E9BE6] px-[18px] text-[14px] font-semibold text-white disabled:opacity-50">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>شغّل الآن
            </button>
          )}
          {canManage && (
            <button disabled={setStatus.isPending} onClick={() => setStatus.mutate(agent.status === "paused" || agent.state === "error" ? "active" : "paused")}
              className="h-10 rounded-full bg-[#E6F4FD] px-[18px] text-[14px] font-semibold text-[#0B6FA8] disabled:opacity-50">
              {agent.status === "paused" || agent.state === "error" ? "استأنف" : "أوقف مؤقتًا"}
            </button>
          )}
          {canManage && (
            <button onClick={onEdit} className="h-10 rounded-full border border-[#E3E9F0] bg-white px-4 text-[14px] font-semibold">ملف البوت</button>
          )}
        </div>
        {caps.length > 0 && (
          <div className="flex basis-full flex-wrap gap-2">
            {caps.map((c) => (
              <button key={c!.key} disabled={!canChat || busy || agent.status === "paused"} onClick={() => run.mutate(c!.key)}
                className="rounded-[14px] bg-[#F4F7FB] px-3 py-1.5 text-[12px] text-[#55667A] hover:bg-[#EAF2F9] disabled:hover:bg-[#F4F7FB]">
                {c!.labelAr}
              </button>
            ))}
          </div>
        )}
      </header>

      <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-6 sm:px-7" aria-live="polite">
        {isLoading && <Skeleton className="h-24 w-2/3 rounded-2xl" />}
        {msgs.map((m, i) => {
          const prev = msgs[i - 1];
          const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
          return (
            <div key={m.id} className="flex flex-col gap-3.5">
              {newDay && <div className="self-center rounded-[14px] bg-white px-3.5 py-1.5 text-[12px] text-[#55667A] shadow-[0_1px_3px_rgba(27,43,58,0.06)]">{dayFmt.format(new Date(m.createdAt))}</div>}
              {m.kind === "action" && m.action ? (
                <ActionCard a={m.action} busy={decide.isPending} onDecide={(decision) => decide.mutate({ id: m.action!.id, decision })} />
              ) : m.kind === "run" ? (
                <RunCard m={m} onRetry={canChat && m.run?.status === "failed" ? () => {
                  const key = caps.find((c) => c!.labelAr === m.run!.title)?.key;
                  if (key) run.mutate(key);
                } : undefined} />
              ) : m.authorType === "user" ? (
                <div className="flex max-w-[520px] flex-col items-end gap-1 self-end">
                  <div className="whitespace-pre-wrap rounded-[20px_20px_20px_6px] bg-[#EAF7FF] px-4 py-3 text-[15px] leading-7">{m.content}</div>
                  <span className="text-[11px] text-[#617183]">{shortTime(m.createdAt)}</span>
                </div>
              ) : m.kind === "error" ? (
                <div className="w-full max-w-[560px] self-start rounded-[18px] border border-[#F6D3D5] bg-white p-4 text-[14px] leading-7 sm:mr-[38px]">
                  <b className="text-[#BF3038]">تعذر الإكمال</b>
                  <p className="m-0">{m.content}</p>
                </div>
              ) : m.authorType === "system" ? (
                <div className="self-center rounded-[14px] bg-[#F0F3F6] px-3.5 py-1.5 text-center text-[12px] text-[#55667A]">{m.content}</div>
              ) : (
                <div className="flex max-w-[560px] items-end gap-2.5 self-start">
                  <Mascot kind={agent.avatarKey} size={28} animate={false} />
                  <div className="flex flex-col gap-1">
                    <div className="whitespace-pre-wrap rounded-[20px_20px_6px_20px] bg-white px-4 py-3 text-[15px] leading-7 shadow-[0_1px_3px_rgba(27,43,58,0.06)]"><BotText text={m.content} /></div>
                    <span className="text-[11px] text-[#617183]">{shortTime(m.createdAt)}</span>
                  </div>
                </div>
              )}
            </div>
          );
        })}
        {send.isPending && (
          <div className="flex items-center gap-2.5 self-start">
            <Mascot kind={agent.avatarKey} size={28} state="running" />
            <span className="as-live text-[13px] text-[#617183]">يبحث في البيانات ثم يكتب…</span>
          </div>
        )}
      </div>

      {canChat && (
        <form className="flex shrink-0 flex-col gap-2.5 bg-[#F4F7FB] px-4 pb-[max(20px,env(safe-area-inset-bottom))] pt-3 sm:px-7" onSubmit={(e) => { e.preventDefault(); submit(draft); }}>
          {caps.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {caps.map((c) => (
                <button key={c!.key} type="button" disabled={busy} onClick={() => submit(c!.sampleQuestionAr)}
                  className="h-8 rounded-2xl bg-white px-3.5 text-[13px] text-[#55667A] shadow-[0_1px_3px_rgba(27,43,58,0.06)]">
                  {c!.sampleQuestionAr}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2.5 rounded-[28px] bg-white px-2 py-1.5 shadow-[0_2px_8px_rgba(27,43,58,0.06)]">
            <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} aria-label="رسالة إلى البوت"
              placeholder={`اطلب من ${agent.name} شيئًا…`} className="h-11 min-w-0 flex-1 border-none bg-transparent px-3 text-[15px] outline-none" />
            <button type="submit" aria-label="إرسال" disabled={!draft.trim() || busy}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#1E9BE6] text-white disabled:opacity-40">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ transform: "scaleX(-1)" }}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </button>
          </div>
        </form>
      )}
    </main>
  );
}

export default function AgentStudioPage() {
  const { user, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const perms = useMemo(() => (Array.isArray(user?.permissions) ? (user!.permissions as string[]) : []), [user]);
  const canView = has(perms, P.view);
  const canChat = has(perms, P.chat);
  const canManage = has(perms, P.manage);

  // ?bot=<id> من رابط التنبيه يفتح البوت مباشرة
  const [selectedId, setSelectedId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("bot"));
  const [mobileChat, setMobileChat] = useState(() => !!selectedId); // رابط التنبيه يفتح المحادثة على الجوال أيضًا
  const [filter, setFilter] = useState<AgentDisplayState | null>(null);
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<{ open: boolean; agent: AgentDTO | null }>({ open: false, agent: null });
  const [deleting, setDeleting] = useState<AgentDTO | null>(null);

  // 5 ثوانٍ أثناء وجود تشغيل نشط، و30 ثانية غير ذلك
  const { data: raw, isLoading } = useQuery<AgentStudioOverview>({
    queryKey: OVERVIEW_KEY,
    enabled: canView,
    refetchInterval: (q) => ((q.state.data as AgentStudioOverview | undefined)?.counts?.running ? 5_000 : 30_000),
  });
  const overview = raw ?? null;
  const agents = Array.isArray(overview?.agents) ? overview!.agents : [];
  const current = agents.find((a) => a.id === selectedId) ?? agents[0] ?? null;

  const studioPause = useMutation({
    mutationFn: (paused: boolean) => apiRequest("/api/admin/agent-studio/settings", { method: "PATCH", body: JSON.stringify({ paused }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY }),
    onError: (err: Error) => toast({ title: "تعذر تغيير حالة الاستوديو", description: err.message, variant: "destructive" }),
  });
  const pauseAgent = useMutation({
    mutationFn: (id: string) => apiRequest(`/api/admin/agent-studio/agents/${id}`, { method: "PATCH", body: JSON.stringify({ status: "paused" }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY }),
  });

  // البوتات الجاهزة التي لم تُنشأ بعد: نقرة واحدة تنشئها بمهامها وجدولها
  const missingTemplates = TEMPLATES.filter((t) => !agents.some((a) => a.name === t.draft.name));
  const addTemplate = useMutation({
    mutationFn: (t: (typeof TEMPLATES)[number]) =>
      apiRequest<{ id: string }>("/api/admin/agent-studio/agents", {
        method: "POST",
        body: JSON.stringify({
          ...t.draft,
          assignments: Object.entries(t.tasks).map(([capabilityKey, schedule]) => ({ capabilityKey, schedule, isEnabled: true })),
        }),
      }),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: OVERVIEW_KEY });
      if (r?.id) setSelectedId(r.id);
    },
    onError: (err: Error) => toast({ title: "تعذر إنشاء البوت", description: err.message, variant: "destructive" }),
  });

  const visible = agents.filter((a) => (!filter || a.state === filter) && (!q.trim() || a.name.includes(q.trim())));

  if (authLoading) return <DashboardLayout><Skeleton className="m-6 h-64 rounded-xl" /></DashboardLayout>;
  if (!canView) {
    return (
      <DashboardLayout>
        <div dir="rtl" className="mx-auto mt-16 max-w-lg rounded-[22px] bg-white p-10 text-center">
          <h2 className="text-lg font-bold">استوديو البوتات</h2>
          <p className="text-sm text-[#617183]">لا تملك صلاحية مشاهدة الاستوديو (agent_studio.view)</p>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout fullBleed>
      <style>{MASCOT_CSS}</style>
      {/* ارتفاع ثابت: القائمة والمحادثة تتمرران داخليًا، فيبقى رأس البوت وحقل الكتابة ظاهرين دائمًا */}
      <div dir="rtl" className="flex h-full min-h-[480px] overflow-hidden bg-[#F4F7FB] font-[IBM_Plex_Sans_Arabic] text-[#1B2B3A]">
        <section aria-label="قائمة البوتات"
          className={`${mobileChat ? "hidden" : "flex"} w-full flex-col gap-4 overflow-y-auto border-l border-[#EEF2F6] bg-white px-[18px] py-[22px] md:flex md:w-[360px] md:shrink-0`}>
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[13px] text-[#617183]">{dayFmt.format(new Date())}</span>
              <h1 className="m-0 text-[26px] font-bold">البوتات</h1>
            </div>
            {canManage && overview?.ready && (
              <button aria-label="بوت جديد" onClick={() => setDialog({ open: true, agent: null })}
                className="flex h-12 w-12 items-center justify-center rounded-full border border-[#E3E9F0] bg-white hover:bg-[#F4F7FB]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              </button>
            )}
          </div>

          {overview && overview.ready && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-[#F4F7FB] px-3.5 py-2.5 text-[13px]">
              <span className="flex items-center gap-2 font-semibold" style={{ color: overview.paused ? "#55667A" : "#13734E" }}>
                <span className={`h-2.5 w-2.5 rounded-full ${overview.paused ? "" : "as-live"}`} style={{ background: overview.paused ? "#9AA8B6" : "#2BB673" }} />
                {overview.paused ? "المهام المجدولة موقوفة" : "الاستوديو يعمل"}
              </span>
              <span className="text-[12px] text-[#617183] tabular-nums">اليوم {usd(overview.costTodayUsd ?? 0)} · الشهر {usd(overview.costMonthUsd ?? 0)}</span>
              {canManage && (
                <button className="font-semibold text-[#0B6FA8]" disabled={studioPause.isPending} onClick={() => studioPause.mutate(!overview.paused)}>
                  {overview.paused ? "شغّل الكل" : "أوقف الكل"}
                </button>
              )}
            </div>
          )}

          <div role="group" aria-label="حالة البوتات الآن" className="grid grid-cols-2 gap-2">
            {FILTERS.map((f) => {
              const active = filter === f;
              const s = STATE_STYLE[f];
              return (
                <button key={f} onClick={() => setFilter(active ? null : f)}
                  className={`flex items-center justify-between rounded-2xl px-3.5 py-2.5 text-right ${active ? "bg-[#1E9BE6] text-white" : "bg-[#F4F7FB]"}`}>
                  <span className="flex items-center gap-2 text-[13px] font-semibold">
                    <span className={`h-2 w-2 rounded-full ${f === "running" ? "as-live" : ""}`} style={{ background: active ? "#fff" : s.dot }} />
                    {FILTER_LABELS[f]}
                  </span>
                  <span className="text-[20px] font-bold tabular-nums">{overview?.counts?.[f] ?? 0}</span>
                </button>
              );
            })}
          </div>

          <label className="flex h-11 items-center gap-2 rounded-full bg-[#F4F7FB] px-4 text-[#617183]">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن بوت" aria-label="ابحث عن بوت"
              className="min-w-0 flex-1 border-none bg-transparent text-[14px] text-[#1B2B3A] outline-none" />
          </label>

          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-[#617183]">{filter ? FILTER_LABELS[filter as (typeof FILTERS)[number]] : "كل البوتات"}</span>
            {filter && <button onClick={() => setFilter(null)} className="p-1 text-[13px] text-[#0B6FA8]">عرض الكل</button>}
          </div>

          <div className="-mt-2 flex flex-col gap-1">
            {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-2xl" />)}
            {overview && !overview.ready && (
              <div className="rounded-2xl bg-[#FFF4E0] p-4 text-[14px] leading-7 text-[#8A5A00]">الاستوديو غير مهيأ بعد: ملف SQL الخاص به لم يُنفذ على القاعدة.</div>
            )}
            {overview?.ready && agents.length === 0 && (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <Mascot kind="star" size={72} />
                <p className="m-0 text-[15px] font-semibold">لا بوتات بعد</p>
                <p className="m-0 text-[13px] text-[#617183]">ابدأ بمراقب النماذج: يبلغك كل ساعة بالمتعثر منها، ومجاني.</p>
                {canManage && <button onClick={() => setDialog({ open: true, agent: null })} className="h-11 rounded-full bg-[#1E9BE6] px-5 text-[15px] font-semibold text-white">بوت جديد</button>}
              </div>
            )}
            {canManage && overview?.ready && !filter && missingTemplates.length > 0 && (
              <div className="order-last mt-3 flex flex-col gap-2 rounded-2xl bg-[#F4F7FB] p-3.5">
                <span className="text-[13px] font-semibold text-[#55667A]">بوتات جاهزة، أضفها بنقرة</span>
                {missingTemplates.map((t) => (
                  <button key={t.label} disabled={addTemplate.isPending} onClick={() => addTemplate.mutate(t)}
                    className="flex items-center gap-3 rounded-2xl bg-white px-3 py-2.5 text-right hover:bg-[#EAF2F9] disabled:opacity-50">
                    <Mascot kind={t.draft.avatarKey} size={36} animate={false} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="text-[14px] font-semibold">{t.label}</span>
                      <span className="truncate text-[12px] text-[#617183]">{t.draft.roleDescription}</span>
                    </span>
                    <span className="shrink-0 text-[13px] font-semibold text-[#0B6FA8]">أضف</span>
                  </button>
                ))}
              </div>
            )}
            {visible.map((b) => {
              const sel = current?.id === b.id;
              const lastColor = b.state === "error" ? "#BF3038" : b.state === "waiting" ? "#8A5A00" : "#617183";
              return (
                <button key={b.id} onClick={() => { setSelectedId(b.id); setMobileChat(true); }}
                  className={`flex items-center gap-3 rounded-[18px] px-2.5 py-2.5 text-right transition-colors ${sel ? "bg-[#E6F4FD]" : "hover:bg-[#F4F7FB]"}`}>
                  <Mascot kind={b.avatarKey} size={50} state={b.state} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[15px] font-semibold">{b.name}</span>
                      <span className="shrink-0 text-[12px] text-[#617183]">{shortTime(b.lastActivityAt)}</span>
                    </span>
                    <span className="truncate text-[13px]" style={{ color: lastColor }}>{b.lastMessage ?? b.stateDetail ?? AGENT_STATE_LABELS[b.state]}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <div className={`${mobileChat ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col md:flex`}>
          {mobileChat && (
            <button onClick={() => setMobileChat(false)} className="flex items-center gap-1 bg-white px-4 py-2 text-[14px] font-semibold text-[#0B6FA8] md:hidden">
              → البوتات
            </button>
          )}
          {current ? (
            <Chat key={current.id} agent={current} canChat={canChat} canManage={canManage} onEdit={() => setDialog({ open: true, agent: current })} />
          ) : (
            <div className="flex flex-1 items-center justify-center p-10 text-[14px] text-[#617183]">اختر بوتًا لتبدأ المحادثة</div>
          )}
        </div>
      </div>

      <BotDialog open={dialog.open} agent={dialog.agent}
        onClose={() => setDialog({ open: false, agent: null })}
        onSaved={(id) => { setDialog({ open: false, agent: null }); setSelectedId(id); setMobileChat(true); }}
        onDelete={(a) => { setDialog({ open: false, agent: null }); setDeleting(a); }} />
      <DeleteBotDialog agent={deleting} onClose={() => setDeleting(null)}
        onDeleted={() => { setDeleting(null); setSelectedId(null); setMobileChat(false); }}
        onPauseInstead={(a) => { pauseAgent.mutate(a.id); setDeleting(null); }} />
    </DashboardLayout>
  );
}
