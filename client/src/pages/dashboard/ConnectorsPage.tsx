/**
 * «الموصلات» (/dashboard/connectors): بوتات سبق تستخدم خدمات خارجية عبر MCP، بإذنك وتحت عينك.
 * قائمة + معرض (أو حالة فارغة)، صفحة الموصل (أدوات: ممنوع/قراءة/تنفيذ بموافقتك، البوتات، الحدود، السجل)،
 * إضافة موصل مخصص (رابط ← دخول ← صلاحيات)، وحالة الخطأ مع الإيقاف الآلي. بوت الصفحة «وصّال» (Pip).
 * النموذج المعتمد: https://claude.ai/artifact/6NaHaMx9G4fVwy4eZuJ73Y (2026-12-16). docs/systems/connectors/SYSTEM.md
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { connectorLogo } from "./connectorLogos";
import { AGENT_MASCOT_IMAGES, type AgentMascot } from "@shared/agentStudio";
import {
  CONNECTORS_MASCOT,
  CONNECTOR_CATEGORY_AR,
  galleryItem,
  validateConnectorUrl,
  type ConnectorAuthType,
  type ConnectorCallView,
  type ConnectorGalleryItem,
  type ConnectorToolMode,
  type ConnectorView,
  type ConnectorsOverview,
} from "@shared/connectors";

const KEY = ["/api/admin/connectors"];
const PIP = `/desk-assets/mascots/${CONNECTORS_MASCOT}.webp`;

const C = {
  bg: "#F4F7FB", ink: "#1B2B3A", mute: "#55667A", soft: "#617183", line: "#EEF2F6", border: "#DCE4EC",
  blue: "#1E9BE6", link: "#0B6FA8", blueSoft: "#E6F4FD", green: "#13734E", greenSoft: "#E8F6EF", dot: "#22B07D",
  red: "#BF3038", redSoft: "#FDECEC", amber: "#946000", amberSoft: "#FFF6E5", grey: "#F1F4F7", off: "#DCE3EA",
};
const SHADOW = "0 1px 2px rgba(27,43,58,.04),0 8px 24px rgba(27,43,58,.06)";
const group: CSSProperties = { background: "#fff", borderRadius: 22, boxShadow: SHADOW, overflow: "hidden" };
const hero: CSSProperties = { background: "linear-gradient(135deg,#E2F2FD,#EEF1FE)", border: "1px solid #fff", borderRadius: 22 };
const eyebrow: CSSProperties = { fontSize: 13, color: C.soft };
const h1: CSSProperties = { margin: "2px 0 0", fontSize: 28, fontWeight: 700 };
const btn = (bg: string, fg: string, extra: CSSProperties = {}): CSSProperties => ({
  border: 0, height: 44, padding: "0 20px", borderRadius: 999, background: bg, color: fg, fontWeight: 600, fontSize: 14,
  cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none", fontFamily: "inherit", ...extra,
});
const primary = (extra: CSSProperties = {}) => btn(C.blue, "#fff", { boxShadow: "0 6px 16px rgba(30,155,230,.3)", ...extra });
const pill = (bg: string, fg: string): CSSProperties => ({ fontSize: 12, fontWeight: 600, borderRadius: 999, padding: "4px 12px", background: bg, color: fg, whiteSpace: "nowrap" });

const PAGE_CSS = `
.cx-page a{color:${C.link}} .cx-page a:hover{color:#085482}
.cx-bob{animation:cx-bob 3.2s ease-in-out infinite}@keyframes cx-bob{50%{transform:translateY(-8px) rotate(-3deg)}}
.cx-wave{animation:cx-wave 2.4s ease-in-out infinite}@keyframes cx-wave{30%{transform:translateY(-10px) rotate(-5deg)}60%{transform:translateY(0) rotate(4deg)}}
.cx-sway{animation:cx-sway 3s ease-in-out infinite;transform-origin:50% 90%}@keyframes cx-sway{25%{transform:rotate(-6deg)}75%{transform:rotate(6deg)}}
.cx-scan{animation:cx-scan 1.6s ease-in-out infinite}@keyframes cx-scan{50%{opacity:.35}}
.cx-blink{animation:cx-blink 2s infinite}@keyframes cx-blink{0%{box-shadow:0 0 0 0 rgba(34,176,125,.5)}70%{box-shadow:0 0 0 7px rgba(34,176,125,0)}}
@media (prefers-reduced-motion:reduce){.cx-bob,.cx-wave,.cx-sway,.cx-scan,.cx-blink{animation:none}}
.cx-page input:focus{outline:2px solid ${C.blue};outline-offset:1px}
.cx-hero{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:20px}
.cx-gallery{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.cx-split{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(0,1fr);gap:22px;align-items:start}
.cx-add{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(0,1fr);gap:22px;align-items:start}
.cx-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap}
.cx-wide{display:block}
@media (max-width:1100px){.cx-gallery{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:860px){.cx-hero,.cx-split,.cx-add{grid-template-columns:minmax(0,1fr)}.cx-gallery{grid-template-columns:minmax(0,1fr)}.cx-wide{display:none}.cx-search{display:none!important}}
`;

const STATUS: Record<string, [string, string, string]> = {
  active: ["يعمل", C.greenSoft, C.green],
  paused: ["موقوف", C.grey, C.soft],
  draft: ["لم يكتمل", C.amberSoft, C.amber],
  auth_expired: ["تسجيل الدخول انتهى", C.redSoft, C.red],
  error: ["تعذر الاتصال", C.redSoft, C.red],
};

function statusOf(c: ConnectorView): [string, string, string] {
  if (c.status === "active" && !c.enabled) return STATUS.paused;
  return STATUS[c.status] ?? STATUS.paused;
}

function tileColors(c: { galleryKey: string | null; name: string }): { mono: string; tint: string; ink: string; logo: string | null } {
  const g = galleryItem(c.galleryKey);
  if (g) return { mono: g.monogram, tint: g.tint, ink: g.ink, logo: connectorLogo(g.key) };
  const latin = c.name.replace(/[^A-Za-z0-9]/g, "");
  return { mono: (latin.slice(0, 2) || c.name.slice(0, 1)).replace(/^./, (x) => x.toUpperCase()), tint: C.blueSoft, ink: C.link, logo: null };
}

/** ينتقل لصفحة دخول الخدمة فقط إن كان الرابط https (لا javascript: ولا غيره). */
function openAuthorizeUrl(raw: string): void {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return;
  }
  if (u.protocol === "https:") window.location.assign(u.toString());
}

function Tile({ mono, tint, ink, logo, size = 44 }: { mono: string; tint: string; ink: string; logo?: string | null; size?: number }) {
  const radius = size >= 56 ? 18 : 14;
  if (logo) {
    return (
      <div style={{ width: size, height: size, borderRadius: radius, display: "grid", placeItems: "center", background: "#fff", boxShadow: "0 0 0 1px rgba(27,43,58,.08), 0 2px 6px rgba(27,43,58,.05)", flex: "none" }}>
        <img src={logo} alt="" width={Math.round(size * 0.56)} height={Math.round(size * 0.56)} style={{ objectFit: "contain" }} />
      </div>
    );
  }
  return (
    <div dir="ltr" style={{ width: size, height: size, borderRadius: radius, display: "grid", placeItems: "center", fontWeight: 700, fontSize: size >= 56 ? 20 : 15, background: tint, color: ink, flex: "none" }}>
      {mono}
    </div>
  );
}

function Switch({ on, onChange, label, disabled, small }: { on: boolean; onChange: () => void; label: string; disabled?: boolean; small?: boolean }) {
  const w = small ? 48 : 52;
  const h = small ? 30 : 32;
  const k = small ? 24 : 26;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      style={{ position: "relative", width: w, height: h, border: 0, borderRadius: 999, background: on ? C.blue : C.off, padding: 0, flex: "none", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.6 : 1 }}
    >
      <span style={{ position: "absolute", top: 3, insetInlineStart: on ? w - k - 3 : 3, width: k, height: k, borderRadius: "50%", background: "#fff", boxShadow: "0 2px 6px rgba(27,43,58,.2)", transition: "inset-inline-start .25s" }} />
    </button>
  );
}

const mascotUrl = (key: string) => `/desk-assets/mascots/${AGENT_MASCOT_IMAGES[key as AgentMascot] ?? "bea"}.webp`;
const riyadhTime = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const riyadhStamp = (iso: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));

async function readError(err: unknown): Promise<string> {
  const msg = err instanceof Error ? err.message : String(err);
  const m = msg.match(/\{[\s\S]*\}$/);
  if (m) {
    try {
      const j = JSON.parse(m[0]);
      if (typeof j.message === "string") return j.message;
    } catch {
      /* ignore */
    }
  }
  return msg.replace(/^\d{3}:\s*/, "") || "تعذر تنفيذ العملية";
}

// ─────────────────────────── الصفحة ───────────────────────────

export default function ConnectorsPage() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const params = new URLSearchParams(search);
  const selectedId = params.get("c");
  const addKey = params.get("add");
  const oauth = params.get("oauth");
  const { toast } = useToast();

  const { data: raw, isLoading, error } = useQuery<ConnectorsOverview | null>({ queryKey: KEY });
  const data = raw && Array.isArray(raw.connectors) ? raw : null;

  useEffect(() => {
    if (oauth === "ok") toast({ title: "تم تسجيل الدخول", description: "اختر الآن ما يُسمح به من الأدوات، وأي بوت يستخدمه." });
    else if (oauth === "denied") toast({ title: "أُلغي تسجيل الدخول", variant: "destructive" });
    else if (oauth === "failed") toast({ title: "لم يكتمل تسجيل الدخول", description: "جرّب مرة أخرى، أو استخدم «مفتاح أو رمز».", variant: "destructive" });
  }, [oauth, toast]);

  const go = (q: string) => navigate(`/dashboard/connectors${q}`);
  const selected = data?.connectors.find((c) => c.id === selectedId) ?? null;

  let body: ReactNode;
  if (isLoading) body = <div style={{ ...group, padding: 28, color: C.mute }}>جارٍ التحميل…</div>;
  else if (!data) body = <div style={{ ...group, padding: 28, color: C.red }}>{error ? "تعذر تحميل الموصلات. إن كانت هذه أول مرة، فملف SQL لم يُنفّذ بعد." : "لا بيانات"}</div>;
  else if (addKey !== null) body = <AddView overview={data} galleryKey={addKey || null} go={go} />;
  else if (selected) body = <DetailView c={selected} overview={data} go={go} />;
  else if (data.connectors.length === 0) body = <EmptyView overview={data} go={go} />;
  else body = <MainView overview={data} go={go} />;

  return (
    <DashboardLayout>
      <style>{PAGE_CSS}</style>
      <div className="cx-page" dir="rtl" style={{ background: C.bg, color: C.ink, fontFamily: "'IBM Plex Sans Arabic',system-ui,sans-serif", minHeight: "100%", padding: "28px clamp(16px,3vw,40px)", display: "flex", flexDirection: "column", gap: 22, maxWidth: 1240, margin: "0 auto", boxSizing: "border-box", width: "100%" }}>
        {data && !data.encryptionReady && (
          <div style={{ ...group, padding: "12px 18px", background: C.amberSoft, color: C.amber, fontSize: 14 }}>
            مفتاح التشفير غير مضبوط على الخادم، فلا يُحفظ أي مفتاح أو تسجيل دخول حتى يُضبط.
          </div>
        )}
        {body}
      </div>
    </DashboardLayout>
  );
}

function useConnectorMutation<TVars>(fn: (v: TVars) => Promise<unknown>, success?: string) {
  const qc = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: KEY });
      if (success) toast({ title: success });
    },
    onError: async (err) => toast({ title: "لم تتم العملية", description: await readError(err), variant: "destructive" }),
  });
}

const patchConnector = (id: string, body: Record<string, unknown>) => apiRequest(`/api/admin/connectors/${id}`, { method: "PATCH", body: JSON.stringify(body) });

// ─────────────────────────── القائمة ───────────────────────────

function MainView({ overview, go }: { overview: ConnectorsOverview; go: (q: string) => void }) {
  const [q, setQ] = useState("");
  const [chip, setChip] = useState<string>("الكل");
  const toggle = useConnectorMutation(({ id, on }: { id: string; on: boolean }) =>
    on ? patchConnector(id, { enabled: true }) : apiRequest(`/api/admin/connectors/${id}/stop`, { method: "POST" }),
  );
  const running = overview.connectors.filter((c) => c.enabled && c.status === "active");
  const needLogin = overview.connectors.filter((c) => c.status === "auth_expired");
  const needle = q.trim().toLowerCase();
  const rows = overview.connectors.filter((c) => !needle || c.name.toLowerCase().includes(needle));
  const connectedKeys = new Set(overview.connectors.map((c) => c.galleryKey).filter(Boolean));
  const cats = ["الكل", ...Array.from(new Set(overview.gallery.map((g) => CONNECTOR_CATEGORY_AR[g.category])))];
  const gallery = overview.gallery.filter(
    (g) => !connectedKeys.has(g.key) && (chip === "الكل" || CONNECTOR_CATEGORY_AR[g.category] === chip) && (!needle || g.name.toLowerCase().includes(needle)),
  );
  const agentById = new Map(overview.agents.map((a) => [a.id, a]));

  const say = [
    running.length === 0 ? "لا موصل يعمل الآن." : `${running.length === 1 ? "موصل واحد يعمل" : `${running.length} موصلات تعمل`}، واستُخدمت ${overview.callsToday} مرة اليوم.`,
    needLogin.length ? `${needLogin.length === 1 ? "موصل واحد يحتاج" : `${needLogin.length} موصلات تحتاج`} تسجيل دخول من جديد.` : "",
    overview.pendingApprovals ? `${overview.pendingApprovals === 1 ? "طلب واحد ينتظر" : `${overview.pendingApprovals} طلبات تنتظر`} موافقتك.` : "",
  ].filter(Boolean).join(" ");

  return (
    <>
      <div className="cx-head">
        <div>
          <div style={eyebrow}>الذكاء والبوتات</div>
          <h1 style={h1}>الموصلات</h1>
          <div style={{ fontSize: 14, color: C.mute, marginTop: 4 }}>خدمات خارجية تستخدمها بوتات سبق، بإذنك وتحت عينك.</div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <label className="cx-search" style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", borderRadius: 999, padding: "0 16px", height: 44, boxShadow: SHADOW, width: 240 }}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={C.soft} strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input aria-label="ابحث عن خدمة" placeholder="ابحث عن خدمة" value={q} onChange={(e) => setQ(e.target.value)} style={{ border: 0, outline: 0, background: "none", font: "inherit", fontSize: 14, width: "100%" }} />
          </label>
          <button type="button" onClick={() => go("?add=")} style={primary()}>+ إضافة موصل</button>
        </div>
      </div>

      <section className="cx-hero" style={{ ...hero, borderRadius: 24, padding: 24, boxShadow: "0 8px 24px rgba(27,43,58,.06)" }}>
        <div style={{ display: "flex", gap: 18, alignItems: "center" }}>
          <img className="cx-bob" src={PIP} alt="وصّال، بوت الموصلات" style={{ width: 112, height: 112, flex: "none" }} />
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 13, color: C.mute }}>«وصّال» يقول:</div>
            <div style={{ background: "#fff", borderRadius: "18px 18px 18px 4px", padding: "12px 16px", fontSize: 15, lineHeight: 1.6, boxShadow: "0 1px 3px rgba(27,43,58,.06)" }}>{say}</div>
          </div>
        </div>
        <div style={{ background: "rgba(255,255,255,.7)", borderRadius: 20, padding: "6px 4px", display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px" }}>
            <span style={{ fontSize: 34, fontWeight: 700 }}>{running.length}</span>
            <span style={{ flex: 1, fontSize: 14, color: C.mute }}>موصلات تعمل الآن</span>
            {running.length > 0 && <span className="cx-blink" style={{ width: 9, height: 9, borderRadius: "50%", background: C.dot }} />}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderTop: "1px solid rgba(27,43,58,.06)" }}>
            <span style={{ fontSize: 14, flex: 1 }}>طلبات تنتظر موافقتك</span>
            <a href="/dashboard/agents" style={{ ...pill(overview.pendingApprovals ? C.amberSoft : C.grey, overview.pendingApprovals ? C.amber : C.soft), textDecoration: "none" }}>
              {overview.pendingApprovals ? `${overview.pendingApprovals} بانتظارك` : "لا شيء"}
            </a>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderTop: "1px solid rgba(27,43,58,.06)" }}>
            <span style={{ fontSize: 14, flex: 1 }}>استخدامات اليوم</span>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{overview.callsToday}</span>
          </div>
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", margin: "0 6px", gap: 12, flexWrap: "wrap" }}>
          <div><div style={eyebrow}>المربوطة</div><div style={{ fontSize: 18, fontWeight: 700 }}>موصلاتك</div></div>
          <span className="cx-wide" style={{ fontSize: 13, color: C.soft }}>المفتاح يوقف الموصل فورًا عن كل البوتات</span>
        </div>
        <div style={group}>
          {rows.length === 0 && <div style={{ padding: 20, color: C.mute, fontSize: 14 }}>لا موصل بهذا الاسم.</div>}
          {rows.map((c, i) => {
            const t = tileColors(c);
            const [label, bg, fg] = statusOf(c);
            const allowed = c.tools.filter((x) => x.mode !== "off");
            const approve = allowed.filter((x) => x.mode === "approve").length;
            const g = galleryItem(c.galleryKey);
            const desc = [g?.descAr, allowed.length ? `${allowed.length} أدوات مسموحة${approve ? ` (${approve} بموافقتك)` : " (قراءة)"}` : "لا أداة مسموحة بعد"].filter(Boolean).join(" · ");
            const on = c.enabled && c.status === "active";
            const broken = c.status === "auth_expired";
            return (
              <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 20px", borderTop: i ? `1px solid ${C.line}` : 0 }}>
                <Tile {...t} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <a href={`/dashboard/connectors?c=${c.id}`} onClick={(e) => { e.preventDefault(); go(`?c=${c.id}`); }} style={{ display: "block", fontSize: 15, fontWeight: 600, color: C.ink, textDecoration: "none" }}>{c.name}</a>
                  <div style={{ fontSize: 13, color: broken ? C.red : C.mute }}>{broken && c.lastErrorAt ? `متوقف منذ ${riyadhStamp(c.lastErrorAt)}` : desc}</div>
                </div>
                <span style={pill(bg, fg)}>{label}</span>
                <div className="cx-wide" style={{ width: 130, fontSize: 13, color: C.mute }}>{c.usesToday ? `${c.usesToday} استخدامًا اليوم` : "لم يُستخدم اليوم"}</div>
                <div className="cx-wide" style={{ display: "flex", width: 70 }}>
                  {c.allowedAgentIds.slice(0, 3).map((id) => {
                    const a = agentById.get(id);
                    return a ? <img key={id} src={mascotUrl(a.avatarKey)} alt={a.name} title={a.name} style={{ width: 30, height: 30, borderRadius: "50%", background: C.blueSoft, border: "2px solid #fff", marginInlineStart: -8 }} /> : null;
                  })}
                </div>
                <Switch on={on} label={`تشغيل ${c.name}`} disabled={broken || toggle.isPending} onChange={() => toggle.mutate({ id: c.id, on: !on })} />
              </div>
            );
          })}
        </div>
      </section>

      <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", margin: "0 6px", gap: 12, flexWrap: "wrap" }}>
          <div><div style={eyebrow}>معرض الخدمات التي تعمل معها سبق</div><div style={{ fontSize: 18, fontWeight: 700 }}>أضف خدمة بضغطة</div></div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {cats.map((l) => (
              <button key={l} type="button" onClick={() => setChip(l)} style={{ border: 0, borderRadius: 999, padding: "8px 16px", fontSize: 13, fontWeight: 600, minHeight: 40, background: chip === l ? C.blue : "#fff", color: chip === l ? "#fff" : C.mute, boxShadow: "0 1px 3px rgba(27,43,58,.06)", cursor: "pointer", fontFamily: "inherit" }}>{l}</button>
            ))}
          </div>
        </div>
        <div className="cx-gallery">
          {gallery.map((g) => <GalleryTile key={g.key} g={g} onAdd={() => go(`?add=${g.key}`)} />)}
        </div>
        <div style={{ fontSize: 13, color: C.mute, margin: "4px 6px" }}>
          لم تجد خدمتك؟ <a href="/dashboard/connectors?add=" onClick={(e) => { e.preventDefault(); go("?add="); }}>أضف موصلًا مخصصًا برابطه</a>، أو اطلب من المهندس بناء موصل لخدمة ليس لها رابط جاهز.
        </div>
      </section>
    </>
  );
}

function GalleryTile({ g, onAdd }: { g: ConnectorGalleryItem; onAdd: () => void }) {
  const ready = !!g.url;
  const how = g.auth === "oauth" ? "تسجيل دخول" : g.auth === "key" ? "مفتاح API" : "تسجيل دخول أو مفتاح";
  return (
    <div style={{ background: "#fff", borderRadius: 18, padding: 16, display: "flex", gap: 14, alignItems: "flex-start", boxShadow: "0 1px 2px rgba(27,43,58,.04),0 6px 18px rgba(27,43,58,.05)", border: ready ? "1.5px solid #BFE3F8" : "1px solid transparent" }}>
      <Tile mono={g.monogram} tint={g.tint} ink={g.ink} logo={connectorLogo(g.key)} size={40} />
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <b style={{ fontSize: 15, fontWeight: 600 }}>{g.name}</b>
          <span style={{ fontSize: 11, fontWeight: 600, borderRadius: 999, padding: "1px 8px", background: ready ? C.blueSoft : C.grey, color: ready ? C.link : C.soft }}>{ready ? "جاهز" : "يحتاج رابطًا"}</span>
        </div>
        <div style={{ fontSize: 13, color: C.mute, lineHeight: 1.5 }}>{g.descAr}</div>
        <div style={{ fontSize: 12, color: C.soft }}>{ready ? how : g.noteAr ?? "انسخ رابط الموصل من موقع الخدمة"}</div>
      </div>
      <button type="button" onClick={onAdd} style={{ border: 0, borderRadius: 999, background: ready ? C.blue : C.blueSoft, color: ready ? "#fff" : C.link, fontSize: 13, fontWeight: 600, height: 36, padding: "0 14px", flex: "none", cursor: "pointer", fontFamily: "inherit" }}>ربط</button>
    </div>
  );
}

// ─────────────────────────── الحالة الفارغة ───────────────────────────

function EmptyView({ overview, go }: { overview: ConnectorsOverview; go: (q: string) => void }) {
  const sug = ["sentry", "cloudflare-observability", "mailerlite"].map((k) => overview.gallery.find((g) => g.key === k)).filter((g): g is ConnectorGalleryItem => !!g);
  return (
    <>
      <div><div style={eyebrow}>الذكاء والبوتات</div><h1 style={h1}>الموصلات</h1></div>
      <div style={{ ...hero, borderRadius: 26, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 12, padding: "36px 24px" }}>
        <img className="cx-wave" src={PIP} alt="وصّال" style={{ width: 140, height: 140 }} />
        <div style={{ fontSize: 24, fontWeight: 700 }}>أنا «وصّال»، أصل بوتات سبق بخدماتك.</div>
        <div style={{ fontSize: 15, color: C.mute, maxWidth: 560, lineHeight: 1.7 }}>لا موصلات بعد. اربط أول خدمة، ثم اختر ما تسمح به وأي بوت يستخدمها. لا شيء يعمل قبل إذنك.</div>
        <button type="button" onClick={() => go("?add=")} style={primary({ height: 46, padding: "0 24px", fontSize: 15, marginTop: 6 })}>+ إضافة موصل</button>
      </div>
      <div>
        <div style={{ ...eyebrow, margin: "0 6px 10px" }}>اقتراحي لأول ثلاث خدمات، لأن سبق تستخدمها اليوم</div>
        <div className="cx-gallery">
          {sug.map((s) => (
            <div key={s.key} style={{ background: "#fff", borderRadius: 18, padding: 18, display: "flex", flexDirection: "column", gap: 10, boxShadow: "0 6px 18px rgba(27,43,58,.05)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}><Tile mono={s.monogram} tint={s.tint} ink={s.ink} logo={connectorLogo(s.key)} /><b style={{ fontSize: 16 }}>{s.name}</b></div>
              <div style={{ fontSize: 14, color: C.mute, lineHeight: 1.6 }}>{s.descAr}. تستخدمها سبق في: {s.usedForAr}.</div>
              <button type="button" onClick={() => go(`?add=${s.key}`)} style={btn(C.blueSoft, C.link, { height: 40, justifyContent: "center" })}>ربط</button>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

// ─────────────────────────── إضافة موصل ───────────────────────────

function AddView({ overview, galleryKey, go }: { overview: ConnectorsOverview; galleryKey: string | null; go: (q: string) => void }) {
  const g = galleryItem(galleryKey);
  const qc = useQueryClient();
  const { toast } = useToast();
  const [name, setName] = useState(g?.name ?? "");
  const [url, setUrl] = useState(g?.url ?? "");
  const [auth, setAuth] = useState<ConnectorAuthType>(g?.auth === "key" ? "key" : "oauth");
  const [secret, setSecret] = useState("");
  const checked = url.trim() ? validateConnectorUrl(url) : null;

  const create = useMutation({
    mutationFn: async () => {
      const view = await apiRequest<ConnectorView>("/api/admin/connectors", { method: "POST", body: JSON.stringify({ name: name.trim(), url: url.trim(), galleryKey: g?.key ?? null, authType: auth, ...(auth === "key" ? { secret } : {}) }) });
      if (auth === "oauth") {
        const { authorizeUrl } = await apiRequest<{ authorizeUrl: string }>(`/api/admin/connectors/${view.id}/oauth/start`, { method: "POST" });
        return { view, authorizeUrl };
      }
      return { view, authorizeUrl: null as string | null };
    },
    onSuccess: ({ view, authorizeUrl }) => {
      qc.invalidateQueries({ queryKey: KEY });
      if (authorizeUrl) {
        openAuthorizeUrl(authorizeUrl);
        return;
      }
      toast({ title: view.tools.length ? `اتصلت: ${view.tools.length} أداة` : "حُفظ الموصل", description: view.tools.length ? "كل الأدوات تبدأ «ممنوع». اختر ما تسمح به." : view.lastError ?? undefined });
      go(`?c=${view.id}`);
    },
    onError: async (err) => {
      qc.invalidateQueries({ queryKey: KEY });
      toast({ title: "لم يكتمل الربط", description: await readError(err), variant: "destructive" });
    },
  });

  const canSubmit = name.trim().length >= 2 && checked?.ok && (auth !== "key" || secret.trim().length > 0) && overview.encryptionReady && !create.isPending;
  const steps = [
    { n: checked?.ok ? "✓" : "1", label: "الرابط", done: !!checked?.ok, active: !checked?.ok },
    { n: "2", label: "الدخول", done: false, active: !!checked?.ok },
    { n: "3", label: "الصلاحيات والبوتات", done: false, active: false },
  ];

  return (
    <>
      <div>
        <div style={eyebrow}><a href="/dashboard/connectors" onClick={(e) => { e.preventDefault(); go(""); }}>الموصلات</a> › جديد</div>
        <h1 style={h1}>{g ? `ربط ${g.name}` : "إضافة موصل مخصص"}</h1>
        <div style={{ fontSize: 14, color: C.mute, marginTop: 4 }}>{g ? `${g.descAr}. ${g.noteAr ?? ""}` : "لأي خدمة تقدّم رابط MCP، مثل ما تفعله في Cursor أو ChatGPT."}</div>
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {steps.map((s, i) => (
          <div key={s.label} style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: s.active ? C.blue : s.done ? C.greenSoft : "#fff", color: s.active ? "#fff" : s.done ? C.green : C.mute, borderRadius: 999, padding: "8px 16px 8px 8px", fontSize: 14, fontWeight: 600, boxShadow: "0 1px 3px rgba(27,43,58,.06)" }}>
              <span style={{ width: 26, height: 26, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: 13, background: s.active ? "#fff" : s.done ? C.green : C.grey, color: s.active ? C.link : s.done ? "#fff" : C.mute }}>{s.n}</span>
              {s.label}
            </div>
            {i < steps.length - 1 && <span aria-hidden="true" style={{ color: "#8A97A6" }}>‹</span>}
          </div>
        ))}
      </div>

      <div className="cx-add">
        <form onSubmit={(e) => { e.preventDefault(); if (canSubmit) create.mutate(); }} style={{ ...group, padding: 24, display: "flex", flexDirection: "column", gap: 18 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>
            اسم الموصل
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} style={{ height: 46, border: `1px solid ${C.border}`, borderRadius: 14, padding: "0 14px", fontSize: 16, fontWeight: 400, fontFamily: "inherit" }} />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>
            رابط الخدمة (MCP)
            <input dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/mcp" style={{ height: 46, border: `1px solid ${C.border}`, borderRadius: 14, padding: "0 14px", fontSize: 16, fontWeight: 400, textAlign: "left", fontFamily: "inherit" }} />
            {checked && <span style={{ fontSize: 12, fontWeight: 400, color: checked.ok ? C.green : C.red }}>{checked.ok ? "✓ الرابط آمن (https)" : checked.messageAr}</span>}
          </label>
          <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8 }}>
            <legend style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>طريقة الدخول</legend>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10 }}>
              {([
                ["oauth", "تسجيل دخول", "بحساب الخدمة نفسها، بلا نسخ مفاتيح"],
                ["key", "مفتاح أو رمز", "تلصقه مرة واحدة ويُحفظ مشفّرًا"],
              ] as const).map(([k, t, d]) => (
                <button key={k} type="button" onClick={() => setAuth(k)} aria-pressed={auth === k} style={{ textAlign: "start", border: auth === k ? `1.5px solid ${C.blue}` : `1px solid ${C.border}`, background: auth === k ? C.blueSoft : "#fff", borderRadius: 16, padding: 14, display: "flex", flexDirection: "column", gap: 2, cursor: "pointer", fontFamily: "inherit" }}>
                  <b style={{ fontSize: 15, color: C.ink }}>{t}</b>
                  <span style={{ fontSize: 12, color: C.mute }}>{d}</span>
                </button>
              ))}
            </div>
          </fieldset>
          {auth === "key" ? (
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>
              المفتاح
              <input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} style={{ height: 46, border: `1px solid ${C.border}`, borderRadius: 14, padding: "0 14px", fontSize: 16, fontFamily: "inherit" }} />
              <span style={{ fontSize: 12, fontWeight: 400, color: C.mute }}>يُحفظ مشفّرًا في الخادم، ولا يظهر لك ولا للبوتات بعد الحفظ.</span>
            </label>
          ) : (
            <div style={{ background: C.bg, borderRadius: 16, padding: 14, fontSize: 13, color: C.mute, lineHeight: 1.6 }}>
              ستفتح صفحة الخدمة لتسجّل الدخول بحسابها وتوافق. سبق لا ترى كلمة المرور، وتحفظ تصريح الدخول مشفّرًا وتجدده تلقائيًا.
            </div>
          )}
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button type="button" onClick={() => go("")} style={btn(C.grey, C.mute)}>إلغاء</button>
            <button type="submit" disabled={!canSubmit} style={primary({ opacity: canSubmit ? 1 : 0.5, cursor: canSubmit ? "pointer" : "not-allowed" })}>
              {create.isPending ? "جارٍ الاتصال…" : auth === "oauth" ? "تسجيل الدخول والمتابعة" : "اتصل واكتشف الأدوات"}
            </button>
          </div>
        </form>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ ...hero, display: "flex", gap: 14, alignItems: "center", padding: 18 }}>
            <img className="cx-bob" src={PIP} alt="وصّال" style={{ width: 80, height: 80, flex: "none" }} />
            <div style={{ fontSize: 15, lineHeight: 1.6 }}>
              {create.isPending ? "أتصل بالخدمة وأقرأ أدواتها…" : "بعد الاتصال أقرأ أدوات الخدمة، وتختار لكل أداة: ممنوع أو قراءة أو تنفيذ بموافقتك."}
            </div>
          </div>
          <div style={group}>
            <div style={{ padding: "14px 18px", fontSize: 13, color: C.soft, display: "flex", justifyContent: "space-between" }}>
              <span>ما سيحدث</span>
              {create.isPending && <span className="cx-scan">يقرأ…</span>}
            </div>
            {["سبق تتصل بالرابط وتتأكد أنه آمن", "تقرأ قائمة الأدوات وتعلّم ما يغيّر شيئًا", "كل أداة تبدأ «ممنوع»", "لا يراه أي بوت حتى تختاره بنفسك"].map((t) => (
              <div key={t} style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 18px", borderTop: `1px solid ${C.line}`, fontSize: 14 }}>{t}</div>
            ))}
          </div>
          <div style={{ fontSize: 12, color: C.soft, margin: "0 6px", lineHeight: 1.6 }}>«تنفيذ» في أداة تغيّر شيئًا لا يمر إلا بعد موافقتك من بطاقة البوت في الاستوديو أو من «مكتب سبق».</div>
        </div>
      </div>
    </>
  );
}

// ─────────────────────────── صفحة الموصل ───────────────────────────

const MODE_OPTS: Array<[ConnectorToolMode, string]> = [["off", "ممنوع"], ["read", "قراءة"], ["approve", "تنفيذ بموافقتك"]];

function DetailView({ c, overview, go }: { c: ConnectorView; overview: ConnectorsOverview; go: (q: string) => void }) {
  const [tab, setTab] = useState<"tools" | "bots" | "log" | "settings">("tools");
  const t = tileColors(c);
  const [label, bg, fg] = statusOf(c);
  const qc = useQueryClient();
  const { toast } = useToast();
  const save = useConnectorMutation((body: Record<string, unknown>) => patchConnector(c.id, body));
  const stop = useConnectorMutation(() => apiRequest(`/api/admin/connectors/${c.id}/stop`, { method: "POST" }), "أوقفته عن كل البوتات");
  const sync = useConnectorMutation(() => apiRequest(`/api/admin/connectors/${c.id}/sync`, { method: "POST" }), "اتصلت بالخدمة وحدّثت الأدوات");
  const relogin = useMutation({
    mutationFn: async () => {
      const r = await apiRequest<{ authorizeUrl: string }>(`/api/admin/connectors/${c.id}/oauth/start`, { method: "POST" });
      return r.authorizeUrl;
    },
    onSuccess: (u) => openAuthorizeUrl(u),
    onError: async (err) => toast({ title: "تعذر بدء تسجيل الدخول", description: await readError(err), variant: "destructive" }),
  });
  const remove = useMutation({
    mutationFn: () => apiRequest(`/api/admin/connectors/${c.id}`, { method: "DELETE" }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: KEY }); go(""); },
    onError: async (err) => toast({ title: "لم يُحذف", description: await readError(err), variant: "destructive" }),
  });
  const { data: callsRaw } = useQuery<ConnectorCallView[] | null>({ queryKey: [`/api/admin/connectors/${c.id}/calls`] });
  const calls = Array.isArray(callsRaw) ? callsRaw : [];

  const counts = { off: 0, read: 0, approve: 0 } as Record<ConnectorToolMode, number>;
  for (const x of c.tools) counts[x.mode]++;
  const top = [...c.tools].sort((a, b) => b.usesToday - a.usesToday)[0];
  const tip = c.status === "auth_expired"
    ? "أوقفتُ هذا الموصل لأن الخدمة رفضت الدخول. أعد تسجيل الدخول ليعود."
    : top && top.usesToday
      ? `أكثر أداة استُخدمت اليوم «${top.title}»، ${top.usesToday} مرة.`
      : c.allowedAgentIds.length ? "لم يُستخدم اليوم بعد." : "لا بوت مسموح له بعد. اختر البوتات من «البوتات».";
  const isOn = c.enabled && c.status === "active";
  const reloginBtn = c.authType === "oauth"
    ? <button type="button" onClick={() => relogin.mutate()} disabled={relogin.isPending} style={btn(C.blueSoft, C.link)}>{relogin.isPending ? "جارٍ الفتح…" : c.hasSecret ? "أعد تسجيل الدخول" : "سجّل الدخول"}</button>
    : null;

  return (
    <>
      <div className="cx-head" style={{ alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <Tile {...t} size={60} />
          <div>
            <div style={eyebrow}><a href="/dashboard/connectors" onClick={(e) => { e.preventDefault(); go(""); }}>الموصلات</a> › {c.name}</div>
            <h1 style={h1}>{c.name}</h1>
            <div style={{ fontSize: 13, color: C.mute }}>
              {c.authType === "oauth" ? "بتسجيل دخول" : c.authType === "key" ? `بمفتاح ${c.secretHint ?? ""}` : "بلا دخول"}
              {c.lastSyncAt ? ` · آخر اتصال ${riyadhStamp(c.lastSyncAt)}` : ""}
            </div>
          </div>
          <span style={pill(bg, fg)}>{label}</span>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {c.status !== "auth_expired" && reloginBtn}
          {isOn ? (
            <button type="button" onClick={() => stop.mutate(undefined)} style={btn("#fff", C.red, { border: "1.5px solid #F3C9CC" })}>إيقاف فوري</button>
          ) : c.status !== "auth_expired" ? (
            <button type="button" onClick={() => save.mutate({ enabled: true })} disabled={save.isPending} style={primary()}>تشغيل</button>
          ) : null}
        </div>
      </div>

      {(c.status === "auth_expired" || c.status === "error") && (
        <ErrorBlock c={c} onRelogin={reloginBtn ? () => relogin.mutate() : null} onRetry={() => sync.mutate(undefined)} retrying={sync.isPending} onKeepOff={() => go("")} />
      )}

      <div role="tablist" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {([["tools", "الأدوات"], ["bots", "البوتات"], ["log", "السجل"], ["settings", "الإعدادات"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} style={{ border: 0, borderRadius: 999, padding: "9px 18px", fontSize: 14, fontWeight: 600, minHeight: 42, background: tab === k ? C.blue : "#fff", color: tab === k ? "#fff" : C.mute, boxShadow: "0 1px 3px rgba(27,43,58,.06)", cursor: "pointer", fontFamily: "inherit" }}>{l}</button>
        ))}
      </div>

      <div className="cx-split">
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {tab === "tools" && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", margin: "0 6px", gap: 12, flexWrap: "wrap" }}>
                <div><div style={eyebrow}>ما يستطيعه الموصل</div><div style={{ fontSize: 18, fontWeight: 700 }}>{c.tools.length ? `${c.tools.length} أداة، اختر لكل واحدة` : "لا أدوات بعد"}</div></div>
                <div style={{ display: "flex", gap: 6, fontSize: 12, fontWeight: 600 }}>
                  <span style={{ background: C.grey, color: C.soft, borderRadius: 999, padding: "3px 10px" }}>ممنوع {counts.off}</span>
                  <span style={{ background: C.blueSoft, color: C.link, borderRadius: 999, padding: "3px 10px" }}>قراءة {counts.read}</span>
                  <span style={{ background: C.amberSoft, color: C.amber, borderRadius: 999, padding: "3px 10px" }}>تنفيذ بموافقتك {counts.approve}</span>
                </div>
              </div>
              <div style={group}>
                {c.tools.length === 0 && (
                  <div style={{ padding: 20, fontSize: 14, color: C.mute, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                    {c.hasSecret || c.authType === "none" ? "لم أقرأ أدوات الخدمة بعد." : "سجّل الدخول أولًا لأقرأ أدوات الخدمة."}
                    {(c.hasSecret || c.authType === "none") && <button type="button" onClick={() => sync.mutate(undefined)} disabled={sync.isPending} style={btn(C.blueSoft, C.link, { height: 38 })}>{sync.isPending ? "يقرأ…" : "جرّب الاتصال الآن"}</button>}
                  </div>
                )}
                {c.tools.map((x, i) => (
                  <div key={x.name} style={{ display: "flex", alignItems: "center", gap: 14, padding: "13px 18px", borderTop: i ? `1px solid ${C.line}` : 0, flexWrap: "wrap" }}>
                    <div style={{ flex: 1, minWidth: 180 }}>
                      <div style={{ fontSize: 15, fontWeight: 600 }}>{x.title}</div>
                      <div style={{ fontSize: 12, color: C.soft }} dir="ltr" title={x.description}>{x.name}{x.description ? ` — ${x.description.slice(0, 90)}` : ""}</div>
                    </div>
                    {!x.readOnly && <span style={{ fontSize: 11, fontWeight: 600, background: C.amberSoft, color: C.amber, borderRadius: 999, padding: "2px 8px" }}>يغيّر شيئًا</span>}
                    <div role="radiogroup" aria-label={`إذن ${x.title}`} style={{ display: "inline-flex", background: C.bg, borderRadius: 999, padding: 3, gap: 2 }}>
                      {MODE_OPTS.filter(([m]) => !(m === "read" && !x.readOnly) && !(m === "approve" && x.readOnly)).map(([m, l]) => {
                        const on = x.mode === m;
                        const colors = on ? (m === "off" ? ["#fff", C.ink] : m === "read" ? [C.blue, "#fff"] : [C.amberSoft, C.amber]) : ["transparent", C.soft];
                        return (
                          <button key={m} type="button" role="radio" aria-checked={on} disabled={save.isPending} onClick={() => save.mutate({ toolModes: { [x.name]: m } })} style={{ border: 0, borderRadius: 999, padding: "6px 12px", fontSize: 12, fontWeight: 600, minHeight: 32, background: colors[0], color: colors[1], boxShadow: on && m === "off" ? "0 1px 3px rgba(27,43,58,.1)" : "none", cursor: "pointer", fontFamily: "inherit" }}>{l}</button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 13, color: C.mute, margin: "2px 6px" }}>«تنفيذ» في أداة تغيّر شيئًا لا يمر إلا بعد موافقتك من بطاقة البوت في الاستوديو أو من «مكتب سبق».</div>
            </>
          )}
          {tab === "bots" && <BotsList c={c} overview={overview} onSave={(ids) => save.mutate({ allowedAgentIds: ids })} />}
          {tab === "log" && <CallLog calls={calls} />}
          {tab === "settings" && <Settings c={c} onSave={(b) => save.mutate(b)} onDelete={() => remove.mutate()} deleting={remove.isPending} />}
        </section>

        <aside style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ ...hero, display: "flex", gap: 12, alignItems: "center", padding: 16 }}>
            <img className={c.status === "auth_expired" ? "cx-sway" : "cx-bob"} src={PIP} alt="وصّال" style={{ width: 64, height: 64, flex: "none", filter: c.status === "auth_expired" ? "saturate(.6)" : undefined }} />
            <div style={{ fontSize: 14, lineHeight: 1.6 }}>{tip}</div>
          </div>
          {tab !== "bots" && <BotsList c={c} overview={overview} compact onSave={(ids) => save.mutate({ allowedAgentIds: ids })} />}
          <div>
            <div style={{ ...eyebrow, margin: "0 6px 8px" }}>الحدود</div>
            <div style={{ ...group, fontSize: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "13px 16px" }}><span>حد الاستخدام اليومي</span><b dir="ltr">{c.dailyLimit}</b></div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "13px 16px", borderTop: `1px solid ${C.line}` }}><span>استُخدم اليوم</span><b dir="ltr">{c.usesToday}</b></div>
              <div style={{ display: "flex", justifyContent: "space-between", padding: "13px 16px", borderTop: `1px solid ${C.line}` }}><span>ما يغيّر شيئًا</span><b style={{ color: C.green }}>بموافقتك فقط</b></div>
            </div>
          </div>
          {tab !== "log" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", margin: "0 6px 8px" }}>
                <span style={eyebrow}>السجل</span>
                <a href="#" onClick={(e) => { e.preventDefault(); setTab("log"); }} style={{ fontSize: 13 }}>كل السجل</a>
              </div>
              <CallLog calls={calls.slice(0, 4)} compact />
            </div>
          )}
        </aside>
      </div>
    </>
  );
}

function ErrorBlock({ c, onRelogin, onRetry, retrying, onKeepOff }: { c: ConnectorView; onRelogin: (() => void) | null; onRetry: () => void; retrying: boolean; onKeepOff: () => void }) {
  const expired = c.status === "auth_expired";
  return (
    <div style={group}>
      <div style={{ padding: 20, display: "grid", gridTemplateColumns: "auto minmax(0,1fr)", gap: 22, alignItems: "start", background: "#FFFBFB" }}>
        <img className="cx-sway" src={PIP} alt="وصّال" style={{ width: 96, height: 96, filter: "saturate(.6)" }} />
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ fontSize: 16, lineHeight: 1.7 }}>
            <b>تعذّر الوصول إلى الخدمة{c.lastErrorAt ? ` منذ ${riyadhTime(c.lastErrorAt)}` : ""}.</b>{" "}
            {expired ? `${c.name} رفضت تصريح الدخول؛ الأرجح أن كلمة مرور الحساب تغيّرت أو أُلغي الإذن من إعدادات الخدمة.` : "الخدمة لم ترد كما يجب."}
          </div>
          <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #F3DADC", overflow: "hidden", fontSize: 14 }}>
            {expired && <div style={{ display: "flex", gap: 10, padding: "11px 14px" }}><span style={{ color: C.green, fontWeight: 700 }}>✓</span><span>أوقفتُ الموصل عن كل البوتات تلقائيًا، فلا محاولات متكررة.</span></div>}
            <div style={{ display: "flex", gap: 10, padding: "11px 14px", borderTop: expired ? "1px solid #F7E8E9" : 0 }}><span style={{ color: C.amber, fontWeight: 700 }}>!</span><span>البوتات المسموح لها ({c.allowedAgentIds.length}) لا تستطيع استخدامه حتى يعود.</span></div>
            {c.lastError && (
              <div style={{ display: "flex", gap: 10, padding: "11px 14px", borderTop: "1px solid #F7E8E9" }}>
                <span style={{ color: C.soft, fontWeight: 700 }}>i</span>
                <span>آخر رد من الخدمة: <bdi style={{ fontSize: 13 }}>{c.lastError}</bdi></span>
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {onRelogin && <button type="button" onClick={onRelogin} style={primary()}>أعد تسجيل الدخول</button>}
            <button type="button" onClick={onRetry} disabled={retrying} style={btn(C.blueSoft, C.link)}>{retrying ? "يحاول…" : "جرّب الاتصال الآن"}</button>
            <button type="button" onClick={onKeepOff} style={btn(C.grey, C.mute)}>أبقه موقوفًا</button>
          </div>
          {expired && <div style={{ fontSize: 13, color: C.mute }}>يصلك تنبيه واحد في صندوق الإشعارات عند التوقف، ولا يتكرر حتى يعود الموصل للعمل.</div>}
        </div>
      </div>
    </div>
  );
}

function BotsList({ c, overview, compact, onSave }: { c: ConnectorView; overview: ConnectorsOverview; compact?: boolean; onSave: (ids: string[]) => void }) {
  const allowed = new Set(c.allowedAgentIds);
  const allowedTools = c.tools.filter((t) => t.mode !== "off").length;
  return (
    <div>
      <div style={{ ...eyebrow, margin: "0 6px 8px" }}>البوتات المسموح لها</div>
      <div style={group}>
        {overview.agents.length === 0 && <div style={{ padding: 16, fontSize: 14, color: C.mute }}>لا بوتات في الاستوديو بعد. <a href="/dashboard/agents">أنشئ بوتًا</a>.</div>}
        {(compact ? overview.agents.slice(0, 6) : overview.agents).map((a, i) => {
          const on = allowed.has(a.id);
          return (
            <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 16px", borderTop: i ? `1px solid ${C.line}` : 0 }}>
              <img src={mascotUrl(a.avatarKey)} alt="" style={{ width: 38, height: 38, borderRadius: "50%", background: C.blueSoft }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{a.name}</div>
                <div style={{ fontSize: 12, color: C.soft }}>{on ? `يستخدم ${allowedTools} أداة مسموحة` : "لا يرى هذا الموصل"}</div>
              </div>
              <Switch small on={on} label={`السماح لـ${a.name}`} onChange={() => onSave(on ? c.allowedAgentIds.filter((x) => x !== a.id) : [...c.allowedAgentIds, a.id])} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CallLog({ calls, compact }: { calls: ConnectorCallView[]; compact?: boolean }) {
  return (
    <div style={group}>
      {calls.length === 0 && <div style={{ padding: 16, fontSize: 13, color: C.mute }}>لا استخدام بعد.</div>}
      {calls.map((l, i) => {
        const [st, bg, fg] = l.ok ? (l.kind === "action" ? ["نُفّذ", C.amberSoft, C.amber] : l.kind === "test" ? ["اتصال", C.grey, C.soft] : ["قراءة", C.blueSoft, C.link]) : ["خطأ", C.redSoft, C.red];
        return (
          <div key={l.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "11px 16px", borderTop: i ? `1px solid ${C.line}` : 0, fontSize: 13 }}>
            <span dir="ltr" style={{ fontWeight: 600, color: C.soft, width: compact ? 42 : 90 }}>{compact ? riyadhTime(l.createdAt) : riyadhStamp(l.createdAt)}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              {l.agentName ? `${l.agentName}: ` : ""}<span dir="ltr">{l.tool}</span>
              {!compact && l.errorAr ? <span style={{ display: "block", color: C.red, fontSize: 12 }}>{l.errorAr}</span> : null}
            </span>
            <span style={{ fontSize: 11, fontWeight: 600, borderRadius: 999, padding: "2px 8px", background: bg, color: fg }}>{st}</span>
          </div>
        );
      })}
    </div>
  );
}

function Settings({ c, onSave, onDelete, deleting }: { c: ConnectorView; onSave: (b: Record<string, unknown>) => void; onDelete: () => void; deleting: boolean }) {
  const [name, setName] = useState(c.name);
  const [limit, setLimit] = useState(String(c.dailyLimit));
  const [secret, setSecret] = useState("");
  const [confirm, setConfirm] = useState(false);
  const dirty = useMemo(() => name.trim() !== c.name || Number(limit) !== c.dailyLimit, [name, limit, c]);
  const field: CSSProperties = { height: 46, border: `1px solid ${C.border}`, borderRadius: 14, padding: "0 14px", fontSize: 16, fontFamily: "inherit" };
  return (
    <div style={{ ...group, padding: 24, display: "flex", flexDirection: "column", gap: 18 }}>
      <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>الاسم<input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} style={field} /></label>
      <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600 }}>حد الاستخدام اليومي<input dir="ltr" inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value.replace(/\D/g, ""))} style={{ ...field, textAlign: "left" }} /></label>
      <div style={{ fontSize: 13, color: C.mute }}>الرابط: <span dir="ltr">{c.url}</span></div>
      <div><button type="button" disabled={!dirty} onClick={() => onSave({ name: name.trim(), dailyLimit: Math.max(1, Math.min(5000, Number(limit) || 1)) })} style={primary({ opacity: dirty ? 1 : 0.5 })}>احفظ</button></div>
      {c.authType === "key" && (
        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 14, fontWeight: 600, borderTop: `1px solid ${C.line}`, paddingTop: 18 }}>
          استبدال المفتاح {c.secretHint ? <span style={{ fontWeight: 400, color: C.soft, fontSize: 12 }}>المحفوظ ينتهي بـ {c.secretHint}</span> : null}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} style={{ ...field, flex: 1, minWidth: 200 }} />
            <button type="button" disabled={!secret.trim()} onClick={() => { onSave({ secret }); setSecret(""); }} style={btn(C.blueSoft, C.link)}>استبدل</button>
          </div>
        </label>
      )}
      <div style={{ borderTop: `1px solid ${C.line}`, paddingTop: 18, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {confirm ? (
          <>
            <span style={{ fontSize: 14 }}>يُحذف الموصل ويُمحى دخوله، ويبقى سجله.</span>
            <button type="button" onClick={onDelete} disabled={deleting} style={btn(C.red, "#fff")}>{deleting ? "يحذف…" : "نعم، احذفه"}</button>
            <button type="button" onClick={() => setConfirm(false)} style={btn(C.grey, C.mute)}>تراجع</button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirm(true)} style={btn("#fff", C.red, { border: "1.5px solid #F3C9CC" })}>حذف الموصل</button>
        )}
      </div>
    </div>
  );
}
