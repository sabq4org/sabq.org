/**
 * «صلاحيات البوتات» (/dashboard/mcp-bots): إنشاء بوتات موصل لوحة سبق وضبط ما يقدر عليه كل بوت
 * قسمًا قسمًا وعملية عملية، بلا SQL. بوت الصفحة «حارس» يهدأ أو ينبّه حسب خطورة صلاحيات البوت المختار.
 * النموذج المعتمد: https://claude.ai/artifact/6B4eQVyGdRxfnPPNfTMkyn (2026-12-06).
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { McpArchitecture } from "@/components/mcpBots/McpArchitecture";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { decideMcpOperation, type McpBotPolicy, type McpOperation, type McpTier } from "@shared/mcpDashboard";
import {
  MCP_BOT_MASCOTS,
  MCP_GUARD_MASCOT,
  mascotUrl,
  type McpBotLevel,
  type McpBotView,
  type McpBotsOverview,
  type McpCatalogAreaView,
  type McpCatalogView,
} from "@shared/mcpBotsAdmin";

const OVERVIEW_KEY = ["/api/admin/mcp-bots"];
const CATALOG_KEY = ["/api/admin/mcp-bots/catalog"];
const MCP_PUBLIC_URL = "https://api.sabq.org/api/mcp";

const C = {
  bg: "#F4F7FB", ink: "#1B2B3A", mute: "#55667A", soft: "#617183", faint: "#8695A6", line: "#EEF2F6",
  blue: "#1E9BE6", link: "#0B6FA8", blueSoft: "#E6F4FD", green: "#13734E", greenSoft: "#E8F6EF",
  red: "#BF3038", redSoft: "#FDECEC", amber: "#946000", amberSoft: "#FFF6E5", border: "#DCE4EC",
};
const card: CSSProperties = { background: "#FFFFFF", borderRadius: 22, boxShadow: "0 2px 10px rgba(27,43,58,.06)", overflow: "hidden" };
const label13: CSSProperties = { fontSize: 13, color: C.mute, padding: "0 6px" };
const pill = (bg: string, fg: string): CSSProperties => ({ border: 0, background: bg, color: fg, borderRadius: 999, padding: "12px 20px", fontSize: 14, fontWeight: 600, minHeight: 44, cursor: "pointer" });
const chip = (bg: string, fg: string): CSSProperties => ({ fontSize: 12, fontWeight: 600, borderRadius: 999, padding: "4px 10px", background: bg, color: fg, whiteSpace: "nowrap" });

const PAGE_CSS = `
@keyframes mcpb-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes mcpb-alert{0%,100%{transform:rotate(0)}20%{transform:rotate(-8deg)}40%{transform:rotate(8deg)}60%{transform:rotate(-5deg)}80%{transform:rotate(4deg)}}
@keyframes mcpb-hop{0%{transform:translateY(0) scale(1)}30%{transform:translateY(-14px) scale(1.05)}60%{transform:translateY(0) scale(.97)}100%{transform:translateY(0)}}
.mcpb-calm{animation:mcpb-bob 2.6s ease-in-out infinite}
.mcpb-alert{animation:mcpb-alert .9s ease-in-out 2,mcpb-bob 2.6s ease-in-out .9s infinite}
.mcpb-hop{animation:mcpb-hop .7s ease-out 2,mcpb-bob 2.6s ease-in-out 1.4s infinite}
@media (prefers-reduced-motion: reduce){.mcpb-calm,.mcpb-alert,.mcpb-hop{animation:none}}
`;

const LEVELS: Array<{ key: McpBotLevel; label: string; sub: string }> = [
  { key: "read", label: "قراءة فقط", sub: "يقرأ الأقسام المختارة" },
  { key: "custom", label: "مخصص", sub: "تختار قسمًا قسمًا وعملية عملية" },
  { key: "full", label: "كامل", sub: "كل ما يسمح به دوره" },
];
const LEVEL_CHIP: Record<McpBotLevel, [string, string, string]> = {
  full: ["كامل", C.blueSoft, C.link],
  custom: ["مخصص", C.amberSoft, C.amber],
  read: ["قراءة فقط", C.greenSoft, C.green],
};
const TIER_CHIP: Record<McpTier, [string, string, string]> = {
  read: ["قراءة", C.greenSoft, C.green],
  write: ["كتابة", C.blueSoft, C.link],
  sensitive: ["حساس", C.redSoft, C.red],
};
type Grant = "none" | "read" | "write";
const GRANTS: Array<[Grant, string]> = [["none", "لا"], ["read", "قراءة"], ["write", "كتابة"]];

type Draft = Pick<McpBotView, "name" | "mascot" | "level" | "disabled" | "domains" | "read" | "write" | "sensitive" | "deny" | "manageBots" | "anyPublisher"> & { xIdentity: string };
type Issued = { userId: string; name: string; token: string; tokenPrefix: string; expiresAt: string };

function draftOf(bot: McpBotView): Draft {
  return { name: bot.name, mascot: bot.mascot, level: bot.level, disabled: bot.disabled, domains: { ...bot.domains }, read: [...bot.read], write: [...bot.write], sensitive: [...bot.sensitive], deny: [...bot.deny], manageBots: bot.manageBots, anyPublisher: bot.anyPublisher === true, xIdentity: bot.botApis?.social ?? "" };
}

function policyOf(d: Draft): McpBotPolicy {
  return { ...d, full: d.level === "full", managed: false, mascot: d.mascot ?? null };
}

function asOperation(domain: string, op: { id: string; method: string; path: string; tier: McpTier }): McpOperation {
  return { id: op.id, method: op.method as McpOperation["method"], path: op.path, domain, tier: op.tier, pathParams: [] };
}

const without = (list: string[], id: string) => list.filter((x) => x !== id);

/** يقلب عملية واحدة: يضيفها للقائمة المناسبة أو يستثنيها صراحة إن كانت مفتوحة بمجالها. */
function toggleOperation(d: Draft, op: McpOperation): Draft {
  const allowed = decideMcpOperation({ ...policyOf(d), disabled: false }, op).allowed;
  const next: Draft = { ...d, level: d.level === "full" ? "custom" : d.level, read: without(d.read, op.id), write: without(d.write, op.id), sensitive: without(d.sensitive, op.id), deny: without(d.deny, op.id) };
  if (op.tier !== "read" && next.level === "read") next.level = "custom";
  const stillAllowed = decideMcpOperation({ ...policyOf(next), disabled: false }, op).allowed;
  if (allowed) {
    if (stillAllowed) next.deny = [...next.deny, op.id];
  } else if (!stillAllowed) {
    if (op.tier === "read") next.read = [...next.read, op.id];
    else if (op.tier === "write") next.write = [...next.write, op.id];
    else next.sensitive = [...next.sensitive, op.id];
  }
  return next;
}

function setDomainGrant(d: Draft, domains: string[], grant: Grant): Draft {
  const nextDomains = { ...d.domains };
  for (const k of domains) {
    if (grant === "none") delete nextDomains[k];
    else nextDomains[k] = grant;
  }
  let level = d.level;
  if (level === "full" || (level === "read" && grant === "write")) level = "custom";
  return { ...d, level, domains: nextDomains };
}

function riyadhTime(iso: string): string {
  const d = new Date(iso);
  const sameDay = new Date().toDateString() === d.toDateString();
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", ...(sameDay ? { hour: "2-digit", minute: "2-digit" } : { day: "2-digit", month: "2-digit" }) }).format(d);
}
function ymd(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh" }).format(new Date(iso));
}

function Segmented({ value, onPick, disabled, tone = C.bg }: { value: Grant | "mixed"; onPick: (g: Grant) => void; disabled?: boolean; tone?: string }) {
  return (
    <div style={{ display: "flex", background: tone, borderRadius: 999, padding: 3, gap: 2, opacity: disabled ? 0.55 : 1 }}>
      {GRANTS.map(([g, label]) => (
        <button key={g} type="button" disabled={disabled} onClick={() => onPick(g)} aria-pressed={value === g}
          style={{ border: 0, borderRadius: 999, padding: "7px 13px", minHeight: 34, fontSize: 13, fontWeight: 600, cursor: disabled ? "default" : "pointer", background: value === g ? C.blue : "transparent", color: value === g ? "#FFFFFF" : C.mute }}>
          {label}
        </button>
      ))}
    </div>
  );
}

function LevelButtons({ value, onPick }: { value: McpBotLevel; onPick: (l: McpBotLevel) => void }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {LEVELS.map((l) => {
        const on = value === l.key;
        return (
          <button key={l.key} type="button" onClick={() => onPick(l.key)} aria-pressed={on}
            style={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "flex-start", border: 0, borderRadius: 18, padding: "12px 18px", minWidth: 150, fontSize: 15, cursor: "pointer", background: on ? C.blue : "#FFFFFF", color: on ? "#FFFFFF" : C.ink, boxShadow: on ? "0 4px 12px rgba(30,155,230,.3)" : "0 2px 10px rgba(27,43,58,.06)" }}>
            <span style={{ fontWeight: 600 }}>{l.label}</span>
            <span style={{ fontSize: 12, color: on ? C.blueSoft : C.soft }}>{l.sub}</span>
          </button>
        );
      })}
    </div>
  );
}

function TokenReveal({ issued, onClose }: { issued: Issued; onClose: () => void }) {
  const { toast } = useToast();
  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: "نُسخ" });
    } catch {
      toast({ title: "انسخه يدويًا", variant: "destructive" });
    }
  };
  return (
    <div style={{ background: C.bg, borderRadius: 16, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ fontSize: 13, color: C.mute }}>رابط الموصل</div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <code dir="ltr" style={{ flex: 1, textAlign: "left", fontSize: 14, background: "#FFFFFF", borderRadius: 12, padding: "10px 12px" }}>{MCP_PUBLIC_URL}</code>
        <button type="button" style={pill(C.blueSoft, C.link)} onClick={() => copy(MCP_PUBLIC_URL)}>نسخ</button>
      </div>
      <div style={{ fontSize: 13, color: C.mute }}>التوكن (يظهر مرة واحدة فقط، انسخه الآن)</div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <code dir="ltr" data-testid="mcp-bot-token" style={{ flex: 1, textAlign: "left", fontSize: 13, background: "#FFFFFF", borderRadius: 12, padding: "10px 12px", wordBreak: "break-all" }}>{issued.token}</code>
        <button type="button" style={pill(C.blueSoft, C.link)} onClick={() => copy(issued.token)}>نسخ</button>
      </div>
      <div style={{ fontSize: 12, color: C.soft }}>ينتهي {ymd(issued.expiresAt)}. يُلصق في إعدادات البوت (Grok أو غيره) كترويسة Authorization: Bearer. كل توكن سابق لهذا البوت أُلغي.</div>
      <div><button type="button" style={pill("#FFFFFF", C.mute)} onClick={onClose}>نسخته، أغلق</button></div>
    </div>
  );
}

function CreateWizard({ roles, onDone, onCancel }: { roles: McpBotsOverview["roles"]; onDone: (issued: Issued) => void; onCancel: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [mascot, setMascot] = useState<string>("nugget");
  const [role, setRole] = useState<string>(roles.find((r) => r.name === "editor" && r.allowed)?.name ?? roles.find((r) => r.allowed)?.name ?? "");
  const [level, setLevel] = useState<McpBotLevel>("read");
  const [issued, setIssued] = useState<Issued | null>(null);
  const create = useMutation({
    mutationFn: () => apiRequest<Issued>("/api/admin/mcp-bots", { method: "POST", body: JSON.stringify({ name: name.trim(), mascot, role, level }) }),
    onSuccess: (data) => {
      setIssued(data);
      setStep(4);
      void qc.invalidateQueries({ queryKey: OVERVIEW_KEY });
    },
    onError: (e: Error) => toast({ title: "تعذر إنشاء البوت", description: e.message, variant: "destructive" }),
  });
  const titles = ["", "الاسم والشخصية", "دور حسابه في اللوحة", "مستوى الوصول الأول", "التوكن والربط"];
  const canNext = step === 1 ? name.trim().length >= 2 : step === 2 ? Boolean(role) : true;
  const roleLabel = roles.find((r) => r.name === role)?.labelAr ?? role;
  return (
    <div style={{ ...card, padding: 22, display: "flex", flexDirection: "column", gap: 18, overflow: "visible" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ fontSize: 13, color: C.mute }}>بوت جديد · الخطوة {step} من 4</div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>{titles[step]}</div>
        </div>
        <div style={{ display: "flex", gap: 6 }} aria-hidden>
          {[1, 2, 3, 4].map((i) => <span key={i} style={{ width: i === step ? 22 : 8, height: 8, borderRadius: 999, background: i <= step ? C.blue : C.border }} />)}
        </div>
      </div>

      {step === 1 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, color: C.mute }}>
            اسم البوت
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="مثال: بوت الرياضة"
              style={{ border: `1px solid ${C.border}`, borderRadius: 14, padding: "12px 14px", fontSize: 15, color: C.ink, minHeight: 44 }} />
          </label>
          <div style={{ fontSize: 13, color: C.mute }}>شخصيته</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {MCP_BOT_MASCOTS.map((m) => (
              <button key={m.key} type="button" onClick={() => setMascot(m.key)} aria-pressed={mascot === m.key}
                style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, border: 0, borderRadius: 18, padding: "10px 14px", cursor: "pointer", background: mascot === m.key ? C.blueSoft : C.bg, boxShadow: mascot === m.key ? `inset 0 0 0 2px ${C.blue}` : "none" }}>
                <img className={mascot === m.key ? "mcpb-hop" : ""} src={mascotUrl(m.key)} alt="" style={{ width: 56, height: 56, objectFit: "contain" }} />
                <span style={{ fontSize: 13, fontWeight: 600 }}>{m.nameAr}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 14, color: C.mute }}>يُنشأ للبوت حساب موظف خاص به بهذا الدور، بلا بريد ولا كلمة مرور فلا يدخل اللوحة. الدور هو السقف: لا يتجاوزه أي منح بعده.</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {roles.map((r) => (
              <button key={r.name} type="button" disabled={!r.allowed} onClick={() => setRole(r.name)} aria-pressed={role === r.name}
                style={{ border: 0, borderRadius: 999, padding: "10px 16px", minHeight: 44, fontSize: 14, fontWeight: 600, cursor: r.allowed ? "pointer" : "not-allowed", background: !r.allowed ? C.bg : role === r.name ? C.blue : C.bg, color: !r.allowed ? "#A6B2BF" : role === r.name ? "#FFFFFF" : C.ink }}>
                {r.labelAr}{!r.allowed && <span style={{ fontSize: 11, marginInlineStart: 6, color: C.red }}>غير مسموح</span>}
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 3 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <LevelButtons value={level} onPick={setLevel} />
          <div style={{ fontSize: 13, color: C.mute }}>تقدر تعدّل كل قسم وكل عملية بعد الإنشاء. «قراءة فقط» و«مخصص» يبدآن بلا أقسام مفتوحة.</div>
        </div>
      )}

      {step === 4 && issued && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <img className="mcpb-hop" src={mascotUrl(mascot)} alt="" style={{ width: 72, height: 72, objectFit: "contain" }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{issued.name} جاهز</div>
              <div style={{ fontSize: 13, color: C.mute }}>دوره: {roleLabel} · مستواه: {LEVEL_CHIP[level][0]}</div>
            </div>
          </div>
          <TokenReveal issued={issued} onClose={() => onDone(issued)} />
        </div>
      )}

      {step < 4 && (
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <button type="button" style={pill(C.bg, C.mute)} onClick={() => (step === 1 ? onCancel() : setStep(step - 1))}>{step === 1 ? "إلغاء" : "رجوع"}</button>
          <button type="button" disabled={!canNext || create.isPending} style={{ ...pill(C.blue, "#FFFFFF"), opacity: canNext ? 1 : 0.5, padding: "12px 28px", fontSize: 15 }}
            onClick={() => (step === 3 ? create.mutate() : setStep(step + 1))}>
            {step === 3 ? (create.isPending ? "جارٍ الإنشاء…" : "إنشاء البوت") : "التالي"}
          </button>
        </div>
      )}
    </div>
  );
}

function AreaRow({ area, draft, setDraft, locked, q }: { area: McpCatalogAreaView; draft: Draft; setDraft: (d: Draft) => void; locked: boolean; q: string }) {
  const [open, setOpen] = useState(false);
  const [openDomain, setOpenDomain] = useState<string | null>(null);
  const policy = useMemo(() => ({ ...policyOf(draft), disabled: false }), [draft]);
  const isAllowed = (domain: string, op: McpCatalogAreaView["domains"][number]["operations"][number]) => decideMcpOperation(policy, asOperation(domain, op)).allowed;
  const grantOf = (domain: string): Grant => (draft.level === "full" ? "write" : (draft.domains[domain] ?? "none"));
  const domainKeys = area.domains.map((d) => d.key);
  const grants = Array.from(new Set(domainKeys.map(grantOf)));
  let total = 0;
  let allowed = 0;
  const allowedByDomain = new Map<string, number>();
  for (const d of area.domains) for (const op of d.operations) {
    total += 1;
    if (isAllowed(d.key, op)) { allowed += 1; allowedByDomain.set(d.key, (allowedByDomain.get(d.key) ?? 0) + 1); }
  }
  // «لا» لا تظهر محددة إن كانت عمليات مفتوحة بمنح صريح داخل القسم: الحالة مختلطة.
  const areaGrant: Grant | "mixed" = grants.length === 1 && !(grants[0] === "none" && allowed > 0) ? grants[0] : "mixed";
  const domainValue = (key: string): Grant | "mixed" => (grantOf(key) === "none" && (allowedByDomain.get(key) ?? 0) > 0 ? "mixed" : grantOf(key));
  const filtered = q
    ? area.domains
        .map((d) => ({ ...d, operations: d.operations.filter((op) => op.labelAr.includes(q) || op.id.toLowerCase().includes(q.toLowerCase())) }))
        .filter((d) => d.operations.length > 0 || d.labelAr.includes(q))
    : area.domains;
  if (q && filtered.length === 0 && !area.labelAr.includes(q)) return null;
  const expanded = open || Boolean(q);
  const chev = (isOpen: boolean, size = 20): CSSProperties => ({ display: "inline-block", width: 18, fontSize: size, color: C.soft, transition: "transform .2s", transform: `rotate(${isOpen ? -90 : 0}deg)` });
  return (
    <div style={{ borderTop: `1px solid ${C.line}` }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, padding: "12px 18px" }}>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={expanded}
          style={{ border: 0, background: "transparent", display: "flex", alignItems: "center", gap: 10, flex: "1 1 220px", textAlign: "right", padding: 0, minHeight: 44, cursor: "pointer" }}>
          <span style={chev(expanded)}>‹</span>
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: C.ink }}>{area.labelAr}</span>
            <span style={{ fontSize: 12, color: C.soft }}>{area.hintAr}</span>
          </span>
        </button>
        <span style={chip(allowed ? C.blueSoft : C.bg, allowed ? C.link : C.faint)}>{allowed} من {total}</span>
        <Segmented value={areaGrant} disabled={locked} onPick={(g) => setDraft(setDomainGrant(draft, domainKeys, g))} />
      </div>
      {expanded && (
        <div style={{ background: "#FAFCFE", borderTop: `1px solid ${C.line}`, padding: "4px 0" }}>
          {filtered.map((d) => {
            const dOpen = openDomain === d.key || Boolean(q);
            return (
              <div key={d.key}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, padding: "10px 46px 10px 18px" }}>
                  <button type="button" onClick={() => setOpenDomain(openDomain === d.key ? null : d.key)} aria-expanded={dOpen}
                    style={{ border: 0, background: "transparent", display: "flex", alignItems: "center", gap: 8, flex: "1 1 200px", textAlign: "right", padding: 0, minHeight: 40, cursor: "pointer" }}>
                    <span style={chev(dOpen, 18)}>‹</span>
                    <span style={{ fontSize: 14, fontWeight: 600, color: C.ink }}>{d.labelAr}</span>
                    <span style={{ fontSize: 12, color: C.soft }}>{d.operations.length} عملية · {d.counts.sensitive} حساسة{d.private ? " · بيانات شخصية" : ""}</span>
                  </button>
                  <Segmented value={domainValue(d.key)} disabled={locked} tone={C.line} onPick={(g) => setDraft(setDomainGrant(draft, [d.key], g))} />
                </div>
                {dOpen && (
                  <div style={{ padding: "0 72px 10px 18px", display: "flex", flexDirection: "column" }}>
                    {d.operations.map((op) => {
                      const on = isAllowed(d.key, op);
                      const [tl, tb, tf] = TIER_CHIP[op.tier];
                      return (
                        <label key={op.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${C.line}`, minHeight: 40, cursor: locked ? "default" : "pointer" }}>
                          <input type="checkbox" checked={on} disabled={locked} onChange={() => setDraft(toggleOperation(draft, asOperation(d.key, op)))} style={{ width: 20, height: 20, accentColor: C.blue, flex: "none" }} />
                          <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
                            <span style={{ fontSize: 14 }}>{op.labelAr}</span>
                            <span dir="ltr" style={{ fontSize: 11, color: C.faint, textAlign: "right", fontFamily: "ui-monospace,Menlo,monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{op.id}</span>
                          </span>
                          <span style={{ ...chip(tb, tf), fontSize: 11, padding: "2px 8px" }}>{tl}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function draftToSave(draft: Draft) {
  const { xIdentity, ...rest } = draft;
  // هوية إكس المشتركة تُضبط من هنا فقط؛ القيمة الفارغة تفكّ الربط.
  return { ...rest, name: draft.name.trim(), mascot: draft.mascot ?? null, botApis: xIdentity ? { social: xIdentity } : {} };
}

function BotDetail({ bot, overview, catalog, onIssued }: { bot: McpBotView; overview: McpBotsOverview; catalog: McpCatalogView | undefined; onIssued: (i: Issued) => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftOf(bot));
  const [q, setQ] = useState("");
  const [confirmStop, setConfirmStop] = useState(false);
  const serverState = JSON.stringify(draftOf(bot));
  useEffect(() => setDraft(draftOf(bot)), [serverState]);
  const dirty = JSON.stringify(draft) !== serverState;
  const refresh = () => qc.invalidateQueries({ queryKey: OVERVIEW_KEY });
  const fail = (title: string) => (e: Error) => toast({ title, description: e.message, variant: "destructive" });

  const save = useMutation({
    mutationFn: () => apiRequest(`/api/admin/mcp-bots/${encodeURIComponent(bot.userId)}`, { method: "PUT", body: JSON.stringify(draftToSave(draft)) }),
    onSuccess: () => { toast({ title: "حُفظ", description: "يسري خلال 5 ثوانٍ" }); void refresh(); },
    onError: fail("تعذر الحفظ"),
  });
  const setRole = useMutation({
    mutationFn: (role: string) => apiRequest(`/api/admin/mcp-bots/${encodeURIComponent(bot.userId)}/role`, { method: "PUT", body: JSON.stringify({ role }) }),
    onSuccess: () => { toast({ title: "تغيّر الدور" }); void refresh(); },
    onError: fail("تعذر تغيير الدور"),
  });
  const stop = useMutation({
    mutationFn: () => apiRequest<{ revoked: number }>(`/api/admin/mcp-bots/${encodeURIComponent(bot.userId)}/stop`, { method: "POST" }),
    onSuccess: (r) => { setConfirmStop(false); toast({ title: "أُوقف البوت", description: `أُلغي ${r.revoked} توكن` }); void refresh(); },
    onError: fail("تعذر الإيقاف"),
  });
  const rotate = useMutation({
    mutationFn: () => apiRequest<Issued>(`/api/admin/mcp-bots/${encodeURIComponent(bot.userId)}/token`, { method: "POST" }),
    onSuccess: (i) => { onIssued(i); void refresh(); },
    onError: fail("تعذر إصدار التوكن"),
  });

  const policy = useMemo(() => ({ ...policyOf(draft), disabled: false }), [draft]);
  const opLabel = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of catalog?.areas ?? []) for (const d of a.domains) for (const op of d.operations) m.set(op.id, op.labelAr);
    return m;
  }, [catalog]);
  let allowedCount = 0;
  const can: string[] = [];
  const cant: string[] = [];
  for (const a of catalog?.areas ?? []) {
    const t = { read: 0, write: 0, sensitive: 0 };
    for (const d of a.domains) for (const op of d.operations) if (decideMcpOperation(policy, asOperation(d.key, op)).allowed) { t[op.tier] += 1; allowedCount += 1; }
    if (t.write || t.sensitive) can.push(`يكتب في ${a.labelAr}${t.sensitive ? ` (ومنها ${t.sensitive} حساسة)` : ""}`);
    else if (t.read) can.push(`يقرأ ${a.labelAr}`);
    else cant.push(a.labelAr);
  }
  const roleLabel = bot.account.roleLabelAr ?? "—";
  let canText = can.join("، ") || "لا شيء بعد";
  let cantText = cant.join("، ") || "لا شيء";
  if (draft.disabled) { canText = "لا شيء، البوت موقوف"; cantText = "أي عملية حتى تعيد تفعيله"; }
  else if (draft.level === "full") { canText = `كل ما يسمح به دور «${roleLabel}»، ومنه النشر والحذف`; cantText = `الدخول وكلمات المرور${draft.manageBots ? "" : "، وإدارة البوتات"}، وما يمنعه دوره`; }
  else if (draft.level === "read") cantText = `${cantText ? `${cantText}، ` : ""}أي كتابة`;
  const locked = draft.level === "full";
  const token = bot.tokens[0];
  const outcomeChip = (o: string): [string, string, string] => (o === "ok" ? ["تم", C.greenSoft, C.green] : o === "denied" ? ["رُفض", C.redSoft, C.red] : o === "duplicate" ? ["مكرر", C.bg, C.mute] : o === "pending" ? ["جارٍ", C.amberSoft, C.amber] : ["خطأ", C.redSoft, C.red]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ background: "linear-gradient(135deg,#E2F2FD,#EEF1FE)", border: "1px solid #FFFFFF", borderRadius: 22, padding: 20, display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
        <img src={mascotUrl(draft.mascot)} alt="" style={{ width: 64, height: 64, objectFit: "contain" }} />
        <div style={{ flex: "1 1 240px", display: "flex", flexDirection: "column", gap: 6 }}>
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={60} aria-label="اسم البوت"
            style={{ fontSize: 22, fontWeight: 700, border: 0, background: "transparent", color: C.ink, padding: 0 }} />
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 13, color: C.mute }}>
            <span>دور الحساب</span>
            <select value={bot.account.role ?? ""} disabled={setRole.isPending || bot.account.superuser} onChange={(e) => setRole.mutate(e.target.value)}
              style={{ border: `1px solid ${C.border}`, background: "#FFFFFF", borderRadius: 999, padding: "6px 12px", fontSize: 13, color: C.ink, minHeight: 36 }}>
              {!overview.roles.some((r) => r.name === bot.account.role) && <option value={bot.account.role ?? ""}>{roleLabel}</option>}
              {overview.roles.map((r) => <option key={r.name} value={r.name} disabled={!r.allowed}>{r.labelAr}{r.allowed ? "" : " (غير مسموح للبوتات)"}</option>)}
            </select>
            <span>· {token ? `التوكن ينتهي ${ymd(token.expiresAt)}` : "لا توكن فعّال"}</span>
          </div>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 10, background: "rgba(255,255,255,.7)", borderRadius: 999, padding: "8px 16px 8px 8px", fontSize: 14, fontWeight: 600, cursor: "pointer" }}>
          <input type="checkbox" checked={!draft.disabled} onChange={() => setDraft({ ...draft, disabled: !draft.disabled })} style={{ width: 20, height: 20, accentColor: C.blue }} />
          <span>{draft.disabled ? "موقوف" : "الموصل مفعّل له"}</span>
        </label>
      </div>

      {bot.account.superuser && <div style={{ ...card, padding: "14px 18px", background: C.redSoft, color: C.red, fontSize: 14 }}>هذا حساب إدارة عليا، والموصل يرفضه دائمًا. أنشئ بوتًا جديدًا بحساب مخصص.</div>}
      {!bot.account.exists && <div style={{ ...card, padding: "14px 18px", background: C.amberSoft, color: C.amber, fontSize: 14 }}>حساب هذا البوت غير موجود في اللوحة.</div>}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={label13}>مستوى الوصول</div>
        <LevelButtons value={draft.level} onPick={(l) => setDraft({ ...draft, level: l })} />
      </div>

      <label style={{ ...card, padding: "14px 18px", display: "flex", alignItems: "flex-start", gap: 12, cursor: "pointer", background: draft.manageBots ? C.amberSoft : "#FFFFFF" }}>
        <input type="checkbox" checked={draft.manageBots} onChange={() => setDraft({ ...draft, manageBots: !draft.manageBots })} style={{ width: 20, height: 20, accentColor: C.blue, flex: "none", marginTop: 2 }} />
        <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: C.ink }}>يدير البوتات</span>
          <span style={{ fontSize: 13, color: C.mute, lineHeight: 1.7 }}>
            يقدر عبر الموصل يسوي كل ما في هذه الصفحة: ينشئ بوتات، ويعدّل صلاحياتها ونفسه، ويوقفها، ويصدر توكنات جديدة تصله في الرد. فعّله لبوت تثق فيه فقط.
          </span>
        </span>
      </label>

      <label style={{ ...card, padding: "14px 18px", display: "flex", alignItems: "flex-start", gap: 12, cursor: "pointer", background: draft.anyPublisher ? C.amberSoft : "#FFFFFF" }}>
        <input type="checkbox" checked={draft.anyPublisher || draft.level === "full"} disabled={draft.level === "full"} onChange={() => setDraft({ ...draft, anyPublisher: !draft.anyPublisher })} style={{ width: 20, height: 20, accentColor: C.blue, flex: "none", marginTop: 2 }} />
        <span style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: C.ink }}>يختار أي وكالة</span>
          <span style={{ fontSize: 13, color: C.mute, lineHeight: 1.7 }}>
            {draft.level === "full"
              ? "مشمول في مستوى «كامل»."
              : "ينشر الخبر باسم أي وكالة نشطة ويُخصم من رصيدها، كما يفعل حقل «الناشر» في المحرر. يضبطه إنسان من هذه الصفحة فقط."}
          </span>
        </span>
      </label>

      <div style={{ ...card, padding: "14px 18px", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ fontSize: 15, fontWeight: 700, color: C.ink }}>حساب إكس</div>
        <div style={{ fontSize: 13, color: C.mute, lineHeight: 1.7 }}>
          يربط البوت بحساب سبق على إكس ليقترح التغريدات أو ينشرها حسب صلاحياته. يضبطه إنسان من هذه الصفحة فقط، ولا يقدر أي بوت يغيّره. أخبار البوت ومسوداته تبقى دائمًا بحسابه هو.
        </div>
        <select value={draft.xIdentity} onChange={(e) => setDraft({ ...draft, xIdentity: e.target.value })} style={{ height: 44, borderRadius: 999, border: "1px solid #DCE3EA", padding: "0 16px", fontSize: 15, background: "#FFFFFF", color: C.ink, maxWidth: 360 }}>
          <option value="">غير مربوط</option>
          {draft.xIdentity && !(overview.socialIdentities ?? []).includes(draft.xIdentity) && <option value={draft.xIdentity}>{draft.xIdentity} (غير موجود على الخادم)</option>}
          {(overview.socialIdentities ?? []).map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </div>

      <div style={{ ...card, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
          <div style={{ fontSize: 13, color: C.mute }}>بلغة واضحة: ما يقدر عليه {draft.name} {dirty ? "بعد الحفظ" : "الآن"}</div>
          <div style={{ fontSize: 13, color: C.link, fontWeight: 600 }}>مسموح {(draft.disabled ? 0 : allowedCount).toLocaleString("en-US")} من {(catalog?.total ?? 0).toLocaleString("en-US")} عملية</div>
        </div>
        <div style={{ fontSize: 15, lineHeight: 1.8 }}><span style={{ color: C.green, fontWeight: 600 }}>يقدر: </span>{canText}</div>
        <div style={{ fontSize: 15, lineHeight: 1.8 }}><span style={{ color: C.red, fontWeight: 600 }}>لا يقدر: </span>{cantText}</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "0 6px" }}>
          <div style={{ fontSize: 13, color: C.mute }}>{locked ? "المستوى «كامل»: كل العمليات مفتوحة. اختر «مخصص» لتضبطها واحدة واحدة." : "كل أقسام اللوحة. افتح أي قسم لتختار عملياته واحدة واحدة. الحساسة لا تُفتح إلا بعلامة صريحة."}</div>
          <input value={q} onChange={(e) => setQ(e.target.value.trim())} placeholder="ابحث: نشر، تعليق، رصيد…" aria-label="بحث في العمليات"
            style={{ border: `1px solid ${C.border}`, background: "#FFFFFF", borderRadius: 999, padding: "8px 14px", fontSize: 14, minHeight: 40, width: 220 }} />
        </div>
        <div style={card}>
          {!catalog ? <div style={{ padding: 18, color: C.mute, fontSize: 14 }}>جارٍ تحميل أقسام اللوحة…</div>
            : catalog.areas.map((a) => <AreaRow key={a.key} area={a} draft={draft} setDraft={setDraft} locked={locked} q={q} />)}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={label13}>آخر ما فعله (30 يومًا)</div>
        <div style={card}>
          {bot.recent.length === 0 ? <div style={{ padding: "14px 18px", fontSize: 14, color: C.mute }}>لا نشاط بعد.</div> : bot.recent.map((r, i) => {
            const [l, b, f] = outcomeChip(r.outcome);
            return (
              <div key={`${r.at}-${i}`} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 18px", borderTop: i ? `1px solid ${C.line}` : 0 }}>
                <span dir="ltr" style={{ fontSize: 13, color: C.soft, width: 48, textAlign: "left" }}>{riyadhTime(r.at)}</span>
                <span style={{ flex: 1, fontSize: 14, minWidth: 0 }}>{r.op ? (opLabel.get(r.op) ?? r.op) : r.tool === "sabq_whoami" ? "تعرّف على نفسه" : r.tool === "sabq_catalog" ? "تصفّح الكتالوج" : (r.tool ?? "—")}</span>
                <span style={chip(b, f)}>{l}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {confirmStop ? (
            <>
              <span style={{ fontSize: 14, color: C.red }}>يتوقف فورًا وتُلغى توكناته. متأكد؟</span>
              <button type="button" style={pill(C.red, "#FFFFFF")} disabled={stop.isPending} onClick={() => stop.mutate()}>نعم، أوقفه</button>
              <button type="button" style={pill(C.bg, C.mute)} onClick={() => setConfirmStop(false)}>تراجع</button>
            </>
          ) : (
            <>
              <button type="button" style={pill(C.redSoft, C.red)} onClick={() => setConfirmStop(true)}>إيقاف فوري وإلغاء التوكن</button>
              <button type="button" style={pill(C.blueSoft, C.link)} disabled={rotate.isPending || bot.account.superuser} onClick={() => rotate.mutate()}>توكن جديد</button>
            </>
          )}
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <span style={{ fontSize: 13, color: C.mute }}>{dirty ? "تغييرات غير محفوظة · " : ""}يسري خلال 5 ثوانٍ، بلا نشر</span>
          <button type="button" disabled={!dirty || save.isPending} onClick={() => save.mutate()}
            style={{ ...pill(C.blue, "#FFFFFF"), padding: "12px 28px", fontSize: 15, opacity: dirty ? 1 : 0.5, boxShadow: "0 4px 12px rgba(30,155,230,.3)" }}>
            {save.isPending ? "جارٍ الحفظ…" : "حفظ"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Shell({ guardClass, guardLine, children }: { guardClass: string; guardLine: ReactNode; children: ReactNode }) {
  return (
    <DashboardLayout>
      <style>{PAGE_CSS}</style>
      <div dir="rtl" style={{ fontFamily: "'IBM Plex Sans Arabic',system-ui,sans-serif", color: C.ink, background: C.bg, minHeight: "100%", padding: "28px 20px 48px" }}>
        <div style={{ maxWidth: 1240, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 13, color: C.mute }}>لوحة التحكم · النظام</div>
              <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700 }}>صلاحيات البوتات</h1>
              <div style={{ fontSize: 14, color: C.mute }}>كل وظائف اللوحة متاحة هنا. تنشئ البوت، وتختار دوره، وتفتح له ما تريد قسمًا قسمًا أو عملية عملية.</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, background: "#FFFFFF", borderRadius: 22, padding: "10px 12px 10px 18px", boxShadow: "0 2px 10px rgba(27,43,58,.06)" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 270 }} aria-live="polite">
                <div style={{ fontSize: 13, fontWeight: 600 }}>حارس</div>
                <div style={{ fontSize: 13, color: C.mute }}>{guardLine}</div>
              </div>
              <img key={guardClass} className={guardClass} src={mascotUrl(MCP_GUARD_MASCOT)} alt="حارس، بوت الصلاحيات" style={{ width: 64, height: 64, objectFit: "contain" }} />
            </div>
          </div>
          {children}
        </div>
      </div>
    </DashboardLayout>
  );
}

export default function McpBotsPermissions() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: overview, isLoading, isError, error, refetch } = useQuery<McpBotsOverview>({ queryKey: OVERVIEW_KEY });
  const { data: catalog } = useQuery<McpCatalogView>({ queryKey: CATALOG_KEY, staleTime: 5 * 60_000 });
  const [sel, setSel] = useState<string | null>(null);
  const [wizard, setWizard] = useState(false);
  const [issued, setIssued] = useState<Issued | null>(null);
  const [view, setView] = useState<"bots" | "arch">(() => (typeof window !== "undefined" && window.location.hash === "#arch" ? "arch" : "bots"));
  const bots = overview?.bots ?? [];
  const current = bots.find((b) => b.userId === sel) ?? bots[0];
  const connector = useMutation({
    mutationFn: (enabled: boolean) => apiRequest("/api/admin/mcp-bots/connector", { method: "PUT", body: JSON.stringify({ enabled }) }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: OVERVIEW_KEY }),
    onError: (e: Error) => toast({ title: "تعذر التغيير", description: e.message, variant: "destructive" }),
  });

  const risky = Boolean(current && !current.disabled && (current.full || current.sensitive.length > 0));
  const guardClass = wizard ? "mcpb-hop" : risky ? "mcpb-alert" : "mcpb-calm";
  const guardLine = wizard ? "أجهّز حسابًا جديدًا. الدور الذي تختاره هو السقف."
    : !overview ? "أراجع البوتات…"
    : !overview.enabled ? "الموصل مطفأ كله الآن. لا بوت يقدر يعمل."
    : !current ? "لا بوتات بعد. أنشئ أولها."
    : risky ? `انتبه: ${current.name} يقدر ينفّذ أفعالًا حساسة مباشرة. كلها تُسجَّل.`
    : `كل شيء هادئ. ${current.name} لا يلمس الأفعال الحساسة.`;

  if (isLoading) return <Shell guardClass="mcpb-calm" guardLine="أراجع البوتات…"><div style={{ ...card, padding: 24, color: C.mute }}>جارٍ التحميل…</div></Shell>;
  if (isError || !overview) {
    return (
      <Shell guardClass="mcpb-calm" guardLine="تعذر الوصول للبوتات.">
        <div style={{ ...card, padding: 24, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 15 }}>{/403|صلاحي/.test((error as Error | null)?.message ?? "") ? "لا تملك صلاحية «إدارة البوتات وصلاحياتها». يمنحها لك مسؤول من ملفك في «المستخدمون»." : "تعذر تحميل البوتات."}</div>
          <div><button type="button" style={pill(C.blueSoft, C.link)} onClick={() => void refetch()}>أعد المحاولة</button></div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell guardClass={view === "arch" ? "mcpb-calm" : guardClass} guardLine={view === "arch" ? "هذا طريق كل بوت إلى اللوحة، وأنا عند باب السياسة." : guardLine}>
      <div role="tablist" aria-label="عرض الصفحة" style={{ display: "flex", gap: 4, background: "#FFFFFF", borderRadius: 999, padding: 4, alignSelf: "flex-start", boxShadow: "0 1px 4px rgba(27,43,58,.06)" }}>
        {([["bots", "البوتات وصلاحياتها"], ["arch", "الهيكل"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={view === k}
            onClick={() => { setView(k); try { history.replaceState(null, "", k === "arch" ? "#arch" : window.location.pathname); } catch { /* تجاهل */ } }}
            style={{ border: 0, borderRadius: 999, padding: "9px 20px", minHeight: 40, fontSize: 14, fontWeight: 600, cursor: "pointer", background: view === k ? C.blue : "transparent", color: view === k ? "#FFFFFF" : C.mute }}>{l}</button>
        ))}
      </div>
      {view === "arch" && <McpArchitecture operations={catalog?.total ?? null} bots={bots.length} connectorEnabled={overview.enabled} />}
      {/* يبقى تبويب البوتات مركّبًا عند فتح «الهيكل» حتى لا يضيع توكن جديد أو تعديل غير محفوظ. */}
      <div hidden={view !== "bots"} style={{ display: view === "bots" ? "flex" : "none", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
        <div style={{ flex: "1 1 280px", maxWidth: 340, minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={{ ...card, display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", fontSize: 14, fontWeight: 600, cursor: "pointer", overflow: "visible" }}>
            <input type="checkbox" checked={overview.enabled} disabled={connector.isPending} onChange={() => connector.mutate(!overview.enabled)} style={{ width: 20, height: 20, accentColor: C.blue }} />
            <span style={{ flex: 1 }}>الموصل كله {overview.enabled ? "مفعّل" : "مطفأ"}</span>
            <span style={chip(overview.enabled ? C.greenSoft : C.redSoft, overview.enabled ? C.green : C.red)}>{overview.enabled ? "يعمل" : "متوقف"}</span>
          </label>
          <div style={label13}>البوتات ({bots.length})</div>
          <div style={card}>
            {bots.length === 0 && <div style={{ padding: "16px 18px", fontSize: 14, color: C.mute }}>لا بوتات مسجّلة بعد.</div>}
            {bots.map((b, i) => {
              const on = !wizard && current?.userId === b.userId;
              const [ll, lb, lf] = LEVEL_CHIP[b.level];
              const last = b.recent[0];
              return (
                <button key={b.userId} type="button" onClick={() => { setSel(b.userId); setWizard(false); setIssued(null); }} aria-current={on}
                  style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", border: 0, borderTop: i ? `1px solid ${C.line}` : 0, padding: "12px 16px", minHeight: 64, background: on ? C.blueSoft : "#FFFFFF", cursor: "pointer" }}>
                  <img src={mascotUrl(b.mascot)} alt="" style={{ width: 44, height: 44, flex: "none", objectFit: "contain", opacity: b.disabled ? 0.5 : 1 }} />
                  <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2, textAlign: "right" }}>
                    <div style={{ fontSize: 15, fontWeight: 600, color: C.ink }}>{b.name}</div>
                    <div style={{ fontSize: 12, color: C.soft }}>{b.disabled ? "موقوف" : last ? `آخر نشاط ${riyadhTime(last.at)}` : "لا نشاط بعد"}</div>
                  </div>
                  <span style={chip(lb, lf)}>{ll}</span>
                </button>
              );
            })}
          </div>
          <button type="button" onClick={() => { setWizard(true); setIssued(null); }}
            style={{ ...pill(C.blue, "#FFFFFF"), fontSize: 15, boxShadow: "0 4px 12px rgba(30,155,230,.3)" }}>+ إنشاء بوت جديد</button>
        </div>

        <div style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          {issued && !wizard && (
            <div style={{ ...card, padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 16, fontWeight: 700 }}>توكن جديد لـ {issued.name}</div>
              <TokenReveal issued={issued} onClose={() => setIssued(null)} />
            </div>
          )}
          {wizard ? (
            <CreateWizard roles={overview.roles} onCancel={() => setWizard(false)} onDone={(i) => { setWizard(false); setSel(i.userId); }} />
          ) : current ? (
            <BotDetail key={current.userId} bot={current} overview={overview} catalog={catalog} onIssued={setIssued} />
          ) : (
            <div style={{ ...card, padding: 24, fontSize: 15, color: C.mute }}>اضغط «إنشاء بوت جديد» لتبدأ.</div>
          )}
        </div>
      </div>
    </Shell>
  );
}
