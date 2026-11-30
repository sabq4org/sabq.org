// «مكتب سبق» على الويب — sabq.org/desk (2026-11-30).
// نسخة الويب من تطبيق الديسك: غرفة الوكلاء في الصدر، ثم قائمة القرارات بمعاينتها،
// وأقسام الأخبار والرأي والرسائل والنظام. البيانات من ‎/api/desk/*‎ (جلسة الويب).
// النموذج المعتمد: https://claude.ai/artifact/8qpRpEixwHPkjbS8YG9mnS

import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { canSeeDeskAgents } from "@shared/deskAgents";
import { STAFF_QUIET_HOURS, type StaffAlertPrefs, type StaffCapabilities } from "@shared/staffApp";
import { AgentsRoom, STATE_DOT } from "./AgentsRoom";
import {
  deskGet,
  deskSend,
  errorText,
  type DeskAgentsResponse,
  type DeskMe,
  type StaffDeskCountsResponse,
  type StaffDeskNotificationsResponse,
} from "./deskApi";
import { DESK_CSS, DESK_FONTS_HREF } from "./deskTheme";
import { dayLabel, greeting, when } from "./deskFormat";
import { DecisionQueue, MessagesSection, NewsSection, OpinionSection, SystemSection } from "./Sections";

type SectionId = "home" | "news" | "opinion" | "messages" | "system";

const SECTION_TITLES: Record<SectionId, string> = {
  home: "المكتب",
  news: "الأخبار",
  opinion: "الرأي",
  messages: "الرسائل",
  system: "النظام",
};

const ICONS: Record<SectionId | "bell" | "gear", string> = {
  home: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z",
  news: "M7 3h10l4 4v14H7zM7 3v18M11 9h6M11 13h6M11 17h4",
  opinion: "M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4",
  messages: "M4 5h16v11H8l-4 4z",
  system: "M3 12h4l3-8 4 16 3-8h4",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
};

function Icon({ d }: { d: string }) {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

function sectionVisible(id: SectionId, c: StaffCapabilities): boolean {
  switch (id) {
    case "home":
      return true;
    case "news":
      return c.canNews;
    case "opinion":
      return c.canOpinion.view;
    case "messages":
      return c.canTickets;
    case "system":
      return c.canSystemHealth || c.canAdminAlerts;
  }
}

function readHash(): SectionId {
  const h = typeof window === "undefined" ? "" : window.location.hash.replace("#", "");
  const ids: SectionId[] = ["news", "opinion", "messages", "system"];
  return ids.includes(h as SectionId) ? (h as SectionId) : "home";
}

function useDeskChrome() {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = "مكتب سبق";
    if (!document.getElementById("desk-web-fonts")) {
      const link = document.createElement("link");
      link.id = "desk-web-fonts";
      link.rel = "stylesheet";
      link.href = DESK_FONTS_HREF;
      document.head.appendChild(link);
    }
    return () => {
      document.title = prevTitle;
    };
  }, []);
}

function Splash({ children }: { children: React.ReactNode }) {
  return (
    <div className="dsk" style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16, padding: 24, textAlign: "center" }}>
      <style>{DESK_CSS}</style>
      <img src="/desk-assets/desk-mascot.webp" alt="" width={96} height={96} />
      {children}
    </div>
  );
}

// ── الإشعارات وتفضيلاتها ────────────────────────────────────────────

function NotificationsDrawer({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["desk", "notifications"],
    queryFn: () => deskGet<StaffDeskNotificationsResponse>("/notifications?category=all&limit=50&v=2"),
  });
  useEffect(() => {
    deskSend("POST", "/notifications/seen", {})
      .then(() => qc.invalidateQueries({ queryKey: ["desk", "counts"] }))
      .catch(() => undefined);
  }, [qc]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const items = Array.isArray(q.data?.items) ? q.data!.items : [];
  return (
    <>
      <div className="dsk-drawer-bg" onClick={onClose} aria-hidden="true" />
      <aside className="dsk-drawer" role="dialog" aria-label="الإشعارات" aria-modal="true">
        <div style={{ display: "flex", alignItems: "center", padding: "18px 20px", borderBottom: "1px solid var(--line)" }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>الإشعارات</h2>
          <button type="button" className="dsk-btn sm ghost" style={{ marginInlineStart: "auto" }} onClick={onClose}>إغلاق</button>
        </div>
        <div style={{ overflowY: "auto", flex: 1 }}>
          {q.isLoading && <div className="dsk-empty">جارٍ التحميل…</div>}
          {q.error && <div className="dsk-err" style={{ margin: 12 }}>{errorText(q.error)}</div>}
          {!q.isLoading && items.length === 0 && <div className="dsk-empty">لا إشعارات في آخر 30 يومًا.</div>}
          {items.map((n) => (
            <div key={n.id} style={{ display: "flex", gap: 12, padding: "14px 20px", borderBottom: "1px solid var(--line)", background: n.isUnread ? "#FBFDFF" : undefined }}>
              <span className="dsk-dot" style={{ marginTop: 8, background: n.needsDecision ? "var(--blue)" : n.isUnread ? "#C1BDB5" : "transparent" }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                <span style={{ fontSize: 12, color: "var(--ink3)" }}>
                  {n.label} · <span className="mono">{when(n.createdAt)}</span>
                </span>
                <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.6 }}>
                  {n.linkUrl ? <a href={n.linkUrl} target="_blank" rel="noreferrer">{n.title}</a> : n.title}
                </span>
                <span style={{ fontSize: 13, color: "var(--ink2)" }}>{n.source || n.detail}</span>
                {n.trail && n.stageCount > 1 && <span style={{ fontSize: 12, color: "var(--ink3)" }}>{n.trail}</span>}
              </div>
            </div>
          ))}
        </div>
      </aside>
    </>
  );
}

const PREF_ROWS: Array<[keyof StaffAlertPrefs, string, (c: StaffCapabilities) => boolean]> = [
  ["socialProposals", "مقترحات التغريد", (c) => c.canSocial.view],
  ["opinionDrafts", "مقالات الرأي الجديدة", (c) => c.canOpinion.view],
  ["newsDrafts", "أخبار المراسلين وطلبات التعديل", (c) => c.canNews],
  ["writerMessages", "رسائل الكتّاب", (c) => c.canTickets],
  ["publisherNews", "أخبار «نشر سبق»", (c) => c.canPublisherNews],
  ["botNews", "نشاط البوتات", (c) => c.canPublisherNews || c.canSocial.view],
  ["publishFollow", "متابعة النشر (للعلم)", (c) => c.canSocial.view || c.canOpinion.view],
  ["morningDigest", "ملخص الصباح 08:00", () => true],
  ["aiAlerts", "تنبيهات نماذج الذكاء", (c) => c.canSystemHealth],
  ["adminAlerts", "تنبيهات الإدارة", (c) => c.canAdminAlerts],
];

const QUIET_LABELS: Record<(typeof STAFF_QUIET_HOURS)[number], string> = {
  off: "بلا ساعات هادئة",
  night: "ليلًا",
  offhours: "خارج الدوام",
};

function PrefsDrawer({ me, onClose }: { me: DeskMe; onClose: () => void }) {
  const qc = useQueryClient();
  const [prefs, setPrefs] = useState<StaffAlertPrefs>(me.alertPrefs);
  const [err, setErr] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: (patch: Partial<StaffAlertPrefs>) => deskSend<StaffAlertPrefs>("PUT", "/me/alert-prefs", patch),
    onSuccess: (next) => {
      setPrefs(next);
      setErr(null);
      void qc.invalidateQueries({ queryKey: ["desk", "me"] });
    },
    onError: (e) => {
      setPrefs(me.alertPrefs);
      setErr(errorText(e, "تعذر حفظ التفضيلات"));
    },
  });
  const update = (patch: Partial<StaffAlertPrefs>) => {
    setPrefs((p) => ({ ...p, ...patch }));
    m.mutate(patch);
  };
  return (
    <>
      <div className="dsk-drawer-bg" onClick={onClose} aria-hidden="true" />
      <aside className="dsk-drawer" role="dialog" aria-label="تفضيلات التنبيهات" aria-modal="true">
        <div style={{ display: "flex", alignItems: "center", padding: "18px 20px", borderBottom: "1px solid var(--line)" }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>تنبيهات تطبيق المكتب</h2>
          <button type="button" className="dsk-btn sm ghost" style={{ marginInlineStart: "auto" }} onClick={onClose}>إغلاق</button>
        </div>
        <div style={{ overflowY: "auto", padding: "8px 20px 20px", display: "flex", flexDirection: "column", gap: 4 }}>
          <p style={{ fontSize: 13, color: "var(--ink2)", lineHeight: 1.8 }}>هذه تفضيلات إشعارات تطبيق «مكتب سبق» على جوالك، تتغير هنا وهناك معًا.</p>
          {err && <div className="dsk-err">{err}</div>}
          {PREF_ROWS.filter(([, , ok]) => ok(me.capabilities)).map(([key, label]) => (
            <label key={key} style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 44, borderBottom: "1px solid var(--line)", fontSize: 15 }}>
              <span style={{ flex: 1 }}>{label}</span>
              <input type="checkbox" checked={Boolean(prefs[key])} onChange={(e) => update({ [key]: e.target.checked } as Partial<StaffAlertPrefs>)} />
            </label>
          ))}
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", paddingTop: 14 }}>
            {STAFF_QUIET_HOURS.map((qh) => (
              <button key={qh} type="button" className={`dsk-chip${prefs.quietHours === qh ? " on" : ""}`} onClick={() => update({ quietHours: qh })}>
                {QUIET_LABELS[qh]}
              </button>
            ))}
          </div>
        </div>
      </aside>
    </>
  );
}

// ── الصفحة ──────────────────────────────────────────────────────────

export default function DeskPage() {
  useDeskChrome();
  const { isAuthenticated, isLoading: authLoading, isUnavailable } = useAuth();
  const [section, setSection] = useState<SectionId>(readHash);
  const [drawer, setDrawer] = useState<"none" | "bell" | "prefs">("none");

  useEffect(() => {
    const onHash = () => setSection(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const go = useCallback((id: SectionId) => {
    setSection(id);
    const hash = id === "home" ? "" : `#${id}`;
    window.history.replaceState(null, "", `/desk${hash}`);
    window.scrollTo({ top: 0 });
  }, []);

  const me = useQuery({
    queryKey: ["desk", "me"],
    queryFn: () => deskGet<DeskMe>("/me"),
    enabled: isAuthenticated,
    retry: 1,
    staleTime: 5 * 60_000,
  });
  const caps = me.data?.capabilities;
  const counts = useQuery({
    queryKey: ["desk", "counts"],
    queryFn: () => deskGet<StaffDeskCountsResponse>("/counts"),
    enabled: Boolean(caps),
    refetchInterval: 30_000,
  });
  const agents = useQuery({
    queryKey: ["desk", "agents"],
    queryFn: () => deskGet<DeskAgentsResponse>("/agents"),
    enabled: Boolean(caps && canSeeDeskAgents(caps)),
    refetchInterval: 30_000,
  });

  if (authLoading) return <Splash><span style={{ color: "var(--ink3)" }}>جارٍ فتح المكتب…</span></Splash>;
  if (!isAuthenticated) {
    return (
      <Splash>
        <h1 style={{ margin: 0, fontSize: 24 }}>مكتب سبق</h1>
        <p style={{ margin: 0, color: "var(--ink2)" }}>{isUnavailable ? "تعذّرت قراءة الجلسة، أعد المحاولة بعد لحظة." : "سجّل الدخول بحسابك في سبق لتفتح المكتب."}</p>
        <a className="dsk-btn pri" href={`/login?redirect=${encodeURIComponent("/desk")}`} style={{ textDecoration: "none" }}>تسجيل الدخول</a>
      </Splash>
    );
  }
  if (me.isLoading) return <Splash><span style={{ color: "var(--ink3)" }}>جارٍ فتح المكتب…</span></Splash>;
  if (me.isError || !me.data || !caps) {
    return (
      <Splash>
        <h1 style={{ margin: 0, fontSize: 22 }}>تعذّر فتح المكتب</h1>
        <p style={{ margin: 0, color: "var(--ink2)" }}>{errorText(me.error, "تعذر تحميل حسابك")}</p>
        <a href="/dashboard">العودة إلى لوحة التحكم</a>
      </Splash>
    );
  }

  if (!canSeeDeskAgents(caps)) {
    return (
      <Splash>
        <h1 style={{ margin: 0, fontSize: 22 }}>المكتب لأعضاء التحرير</h1>
        <p style={{ margin: 0, color: "var(--ink2)" }}>حسابك لا يملك قسمًا في المكتب بعد. اطلب الصلاحية من مدير التحرير.</p>
        <a href="/dashboard">العودة إلى لوحة التحكم</a>
      </Splash>
    );
  }

  const c = counts.data;
  const sections = (Object.keys(SECTION_TITLES) as SectionId[]).filter((id) => sectionVisible(id, caps));
  const active: SectionId = sections.includes(section) ? section : "home";
  const sectionCount: Record<SectionId, number | null> = {
    home: c ? c.badge : null,
    news: c ? c.news.all : null,
    opinion: c ? c.opinionPending : null,
    messages: c ? c.inbox.tickets : null,
    system: c ? c.urgentAlerts : null,
  };
  const agentList = Array.isArray(agents.data?.agents) ? agents.data!.agents : [];
  const working = agentList.filter((a) => a.state === "working").length;
  const firstName = me.data.firstName || me.data.name?.split(" ")[0] || "";
  const now = new Date();

  const nav = sections.map((id) => (
    <button key={id} type="button" className={`dsk-nav${active === id ? " on" : ""}`} onClick={() => go(id)} aria-current={active === id ? "page" : undefined}>
      <Icon d={ICONS[id]} />
      {SECTION_TITLES[id]}
      {sectionCount[id] ? <span className="n mono">{sectionCount[id]}</span> : null}
    </button>
  ));

  return (
    <div className="dsk">
      <style>{DESK_CSS}</style>
      <nav className="dsk-rail" aria-label="أقسام المكتب">
        <div className="dsk-brand">
          <img src="/desk-assets/desk-mascot.webp" alt="" width={40} height={40} />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontWeight: 700, fontSize: 17 }}>مكتب سبق</span>
            <span className="mono ltr" style={{ fontSize: 11, color: "var(--ink3)", textAlign: "end" }}>sabq.org/desk</span>
          </div>
        </div>
        {nav}
        {agentList.length > 0 && (
          <>
            <span className="dsk-label">الوكلاء الآن</span>
            {agentList.map((a) => (
              <div key={a.id} className="dsk-nav sm" style={{ cursor: "default" }} title={a.now}>
                <span className="dsk-dot" style={{ background: STATE_DOT[a.state] }} />
                {a.name}
                <span className="n mono" style={{ color: "var(--ink3)" }}>{a.today ?? "—"}</span>
              </div>
            ))}
          </>
        )}
        <div style={{ flex: "1 1 auto", minHeight: 20 }} />
        <div style={{ borderTop: "1px solid var(--line)", paddingTop: 14, display: "flex", flexDirection: "column", gap: 4 }}>
          <button type="button" className="dsk-nav" onClick={() => setDrawer("bell")}>
            <Icon d={ICONS.bell} />
            الإشعارات
            {c?.notifications.unreadCount ? <span className="n mono">{c.notifications.unreadCount}</span> : null}
          </button>
          <button type="button" className="dsk-nav" onClick={() => setDrawer("prefs")}>
            <Icon d={ICONS.gear} />
            تفضيلات التنبيه
          </button>
          <a className="dsk-nav" href="/dashboard">لوحة التحكم</a>
        </div>
      </nav>

      <div className="dsk-mobile-nav" aria-label="أقسام المكتب">
        {sections.map((id) => (
          <button key={id} type="button" className={`dsk-chip${active === id ? " on" : ""}`} onClick={() => go(id)}>
            {SECTION_TITLES[id]}
            {sectionCount[id] ? <span className="n mono">{sectionCount[id]}</span> : null}
          </button>
        ))}
        <button type="button" className="dsk-chip" onClick={() => setDrawer("bell")}>
          الإشعارات{c?.notifications.unreadCount ? <span className="n mono">{c.notifications.unreadCount}</span> : null}
        </button>
      </div>

      <main className="dsk-main">
        <header className="dsk-head">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, color: "var(--ink3)" }}>{dayLabel(now)}</span>
            <h1>{active === "home" ? `${greeting(now)}${firstName ? `، ${firstName}` : ""}` : SECTION_TITLES[active]}</h1>
          </div>
          {agentList.length > 0 && (
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--ink2)" }}>
              <span className="dsk-dot" style={{ background: working ? "#1E9BE6" : "#1F9D6B" }} />
              {working > 0 ? `${working} من ${agentList.length} وكلاء يعملون الآن` : "الوكلاء هادئون الآن"}
            </span>
          )}
        </header>

        {active === "home" && (
          <>
            {canSeeDeskAgents(caps) && (
              <AgentsRoom
                agents={agentList}
                waitingForYou={c?.badge ?? 0}
                loading={agents.isLoading}
                failed={agents.isError}
                generatedAt={agents.data?.generatedAt ?? null}
              />
            )}
            <DecisionQueue caps={caps} />
          </>
        )}
        {active === "news" && <NewsSection caps={caps} />}
        {active === "opinion" && <OpinionSection caps={caps} />}
        {active === "messages" && <MessagesSection />}
        {active === "system" && <SystemSection caps={caps} />}
      </main>

      {drawer === "bell" && <NotificationsDrawer onClose={() => setDrawer("none")} />}
      {drawer === "prefs" && <PrefsDrawer me={me.data} onClose={() => setDrawer("none")} />}
    </div>
  );
}
