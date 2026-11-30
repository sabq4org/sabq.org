// «مكتب سبق» على الويب — sabq.org/desk (2026-11-30).
// نسخة الويب من تطبيق الديسك: غرفة الوكلاء في الصدر، ثم قائمة القرارات بمعاينتها،
// وأقسام الأخبار والرأي والرسائل والنظام. البيانات من ‎/api/desk/*‎ (جلسة الويب).
// النموذج المعتمد: https://claude.ai/artifact/8qpRpEixwHPkjbS8YG9mnS

import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { canSeeDeskAgents, type DeskAgentId } from "@shared/deskAgents";
import { STAFF_QUIET_HOURS, type StaffAlertPrefs, type StaffCapabilities } from "@shared/staffApp";
import type { StaffDeskEventCategory, StaffDeskNotification } from "@shared/staffNotifications";
import type { StaffNewsFilter } from "@shared/staffNews";
import { AgentsRoom } from "./AgentsRoom";
import {
  deskGet,
  deskSend,
  errorText,
  type DeskAgentsResponse,
  type DeskMe,
  type StaffDeskCountsResponse,
  type StaffDeskNotificationsResponse,
} from "./deskApi";
import { DESK_CSS, DESK_FONTS_HREF, DESK_PALETTES, isDeskPaletteId, type DeskPaletteId } from "./deskTheme";
import { clock, dayLabel, greeting, when } from "./deskFormat";
import { DecisionQueue, MessagesSection, NewsSection, OpinionSection, SystemSection, type QueueFilter } from "./Sections";

const THEME_PREF_NAME = "sabq-desk-theme-mode";
const PALETTE_PREF_NAME = "sabq-desk-palette-pref";

function readDarkPref(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(THEME_PREF_NAME) === "dark";
  } catch {
    return false;
  }
}

function readPalettePref(): DeskPaletteId {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem(PALETTE_PREF_NAME) : null;
    return isDeskPaletteId(raw) ? raw : "sabq";
  } catch {
    return "sabq";
  }
}

type SectionId = "home" | "news" | "opinion" | "messages" | "system";

const SECTION_TITLES: Record<SectionId, string> = {
  home: "المكتب",
  news: "الأخبار",
  opinion: "الرأي",
  messages: "الرسائل",
  system: "النظام",
};

const ICONS: Record<SectionId | "bell" | "gear" | "moon" | "sun" | "refresh" | "palette", string> = {
  home: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z",
  news: "M7 3h10l4 4v14H7zM7 3v18M11 9h6M11 13h6M11 17h4",
  opinion: "M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4",
  messages: "M4 5h16v11H8l-4 4z",
  system: "M3 12h4l3-8 4 16 3-8h4",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z",
  sun: "M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  refresh: "M21 12a9 9 0 1 1-2.6-6.4M21 4v5h-5",
  palette: "M12 3a9 9 0 0 0 0 18h1.5a2.5 2.5 0 0 0 0-5H13a1.5 1.5 0 0 1 0-3h3a5 5 0 0 0 5-5c0-2.8-4-5-9-5zM7.5 10.5h.01M10.5 7.5h.01M15 8h.01",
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
  const dark = readDarkPref();
  const palette = readPalettePref();
  return (
    <div
      className={`dsk${dark ? " dark" : ""}`}
      data-palette={palette}
      style={{ alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16, padding: 24, textAlign: "center" }}
    >
      <style>{DESK_CSS}</style>
      <img src="/desk-assets/desk-mascot.webp" alt="" width={96} height={96} />
      {children}
    </div>
  );
}

// ── الإشعارات وتفضيلاتها ────────────────────────────────────────────

const NOTIF_CAT_LABELS: Record<"all" | StaffDeskEventCategory, string> = {
  all: "الكل",
  tweet: "تغريدات",
  opinion: "رأي",
  news: "أخبار",
  message: "رسائل",
};

function NotificationsDrawer({
  onClose,
  onOpenNotification,
}: {
  onClose: () => void;
  onOpenNotification: (n: StaffDeskNotification) => void;
}) {
  const qc = useQueryClient();
  const [category, setCategory] = useState<"all" | StaffDeskEventCategory>("all");
  const [confirmClear, setConfirmClear] = useState(false);
  const q = useQuery({
    queryKey: ["desk", "notifications", category],
    queryFn: () => deskGet<StaffDeskNotificationsResponse>(`/notifications?category=${category}&limit=50&v=2`),
  });
  const clearMut = useMutation({
    mutationFn: () => deskSend("POST", "/notifications/clear", { category, v: 2 }),
    onSuccess: () => {
      setConfirmClear(false);
      void qc.invalidateQueries({ queryKey: ["desk", "notifications"] });
      void qc.invalidateQueries({ queryKey: ["desk", "counts"] });
    },
  });
  useEffect(() => {
    deskSend("POST", "/notifications/seen", {})
      .then(() => qc.invalidateQueries({ queryKey: ["desk", "counts"] }))
      .catch(() => undefined);
  }, [qc]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const items = Array.isArray(q.data?.items) ? q.data!.items : [];
  const cats: Array<"all" | StaffDeskEventCategory> = [
    "all",
    ...(Array.isArray(q.data?.categories) ? q.data!.categories : []),
  ];
  const counts = q.data?.counts;
  return (
    <>
      <div className="dsk-drawer-bg" onClick={onClose} aria-hidden="true" />
      <aside className="dsk-drawer" role="dialog" aria-label="الإشعارات" aria-modal="true">
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "18px 20px", borderBottom: "1px solid var(--line)" }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>الإشعارات</h2>
          {items.length > 0 && !confirmClear && (
            <button type="button" className="dsk-btn sm ghost" style={{ marginInlineStart: "auto" }} onClick={() => setConfirmClear(true)}>
              مسح الكل
            </button>
          )}
          <button
            type="button"
            className="dsk-btn sm ghost"
            style={{ marginInlineStart: items.length > 0 && !confirmClear ? 0 : "auto" }}
            onClick={onClose}
          >
            إغلاق
          </button>
        </div>
        {confirmClear && (
          <div style={{ padding: "10px 20px", borderBottom: "1px solid var(--line)", display: "flex", alignItems: "center", gap: 8, background: "var(--amberbg)" }}>
            <span style={{ fontSize: 13, flex: 1 }}>مسح إشعارات «{NOTIF_CAT_LABELS[category]}»؟</span>
            <button type="button" className="dsk-btn sm danger" disabled={clearMut.isPending} onClick={() => clearMut.mutate()}>
              تأكيد المسح
            </button>
            <button type="button" className="dsk-btn sm ghost" onClick={() => setConfirmClear(false)}>إلغاء</button>
          </div>
        )}
        {cats.length > 1 && (
          <div style={{ display: "flex", gap: 6, padding: "10px 20px", borderBottom: "1px solid var(--line)", overflowX: "auto" }}>
            {cats.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`dsk-chip${category === cat ? " on" : ""}`}
                style={{ minHeight: 32, fontSize: 13 }}
                onClick={() => {
                  setCategory(cat);
                  setConfirmClear(false);
                }}
              >
                {NOTIF_CAT_LABELS[cat]}
                {counts && counts[cat] > 0 ? <span className="n mono">{counts[cat]}</span> : null}
              </button>
            ))}
          </div>
        )}
        <div style={{ overflowY: "auto", flex: 1 }}>
          {q.isLoading && <div className="dsk-empty">جارٍ التحميل…</div>}
          {q.error && <div className="dsk-err" style={{ margin: 12 }}>{errorText(q.error)}</div>}
          {clearMut.error && <div className="dsk-err" style={{ margin: 12 }}>{errorText(clearMut.error)}</div>}
          {!q.isLoading && items.length === 0 && <div className="dsk-empty">لا إشعارات في آخر 30 يومًا.</div>}
          {items.map((n) => (
            <button
              key={n.id}
              type="button"
              className={`dsk-notif-item${n.isUnread ? " unread" : ""}`}
              onClick={() => onOpenNotification(n)}
            >
              <span className="dsk-dot" style={{ marginTop: 8, background: n.needsDecision ? "var(--blue)" : n.isUnread ? "#C1BDB5" : "transparent" }} />
              <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0, flex: 1 }}>
                <span style={{ fontSize: 12, color: "var(--ink3)" }}>
                  {n.label} · <span className="mono">{when(n.createdAt)}</span>
                </span>
                <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.6, color: "var(--ink)" }}>{n.title}</span>
                <span style={{ fontSize: 13, color: "var(--ink2)" }}>{n.source || n.detail}</span>
                {n.trail && n.stageCount > 1 && <span style={{ fontSize: 12, color: "var(--ink3)" }}>{n.trail}</span>}
              </div>
            </button>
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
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

function ThemeDrawer({
  palette,
  dark,
  onSelectPalette,
  onSetDark,
  onClose,
}: {
  palette: DeskPaletteId;
  dark: boolean;
  onSelectPalette: (id: DeskPaletteId) => void;
  onSetDark: (next: boolean) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="dsk-drawer-bg" onClick={onClose} aria-hidden="true" />
      <aside className="dsk-drawer" role="dialog" aria-label="المظهر والسمات" aria-modal="true">
        <div style={{ display: "flex", alignItems: "center", padding: "18px 20px", borderBottom: "1px solid var(--line)" }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>المظهر والسمات</h2>
          <button type="button" className="dsk-btn sm ghost" style={{ marginInlineStart: "auto" }} onClick={onClose}>إغلاق</button>
        </div>
        <div style={{ overflowY: "auto", padding: "16px 20px 24px", display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink2)" }}>السطوع</span>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button
                type="button"
                className={`dsk-chip${!dark ? " on" : ""}`}
                style={{ justifyContent: "center" }}
                onClick={() => onSetDark(false)}
                aria-pressed={!dark}
              >
                <Icon d={ICONS.sun} />
                فاتح
              </button>
              <button
                type="button"
                className={`dsk-chip${dark ? " on" : ""}`}
                style={{ justifyContent: "center" }}
                onClick={() => onSetDark(true)}
                aria-pressed={dark}
              >
                <Icon d={ICONS.moon} />
                داكن
              </button>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--ink2)" }}>لوحة الألوان</span>
            <div className="dsk-theme-grid" role="radiogroup" aria-label="لوحة الألوان">
              {DESK_PALETTES.map((p) => {
                const active = palette === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`dsk-theme-card${active ? " on" : ""}`}
                    onClick={() => onSelectPalette(p.id)}
                  >
                    <div className="dsk-swatches" aria-hidden="true">
                      {p.swatches.map((hex) => (
                        <span key={hex} style={{ background: hex }} />
                      ))}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontSize: 14, fontWeight: 700, color: "var(--ink)" }}>{p.name}</span>
                      <span style={{ fontSize: 11, color: "var(--ink3)", lineHeight: 1.5 }}>{p.subtitle}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

// ── الصفحة ──────────────────────────────────────────────────────────

export default function DeskPage() {
  useDeskChrome();
  const qc = useQueryClient();
  const { isAuthenticated, isLoading: authLoading, isUnavailable } = useAuth();
  const [section, setSection] = useState<SectionId>(readHash);
  const [drawer, setDrawer] = useState<"none" | "bell" | "prefs" | "theme">("none");
  const [dark, setDark] = useState<boolean>(readDarkPref);
  const [palette, setPalette] = useState<DeskPaletteId>(readPalettePref);
  const [refreshing, setRefreshing] = useState(false);
  const nonceRef = useRef(0);
  const nextNonce = () => {
    nonceRef.current += 1;
    return nonceRef.current;
  };
  const [queueFilterReq, setQueueFilterReq] = useState<{ filter: QueueFilter; nonce: number } | null>(null);
  const [queueFocusKey, setQueueFocusKey] = useState<{ key: string; nonce: number } | null>(null);
  const [newsFilterReq, setNewsFilterReq] = useState<{ filter: StaffNewsFilter; nonce: number } | null>(null);
  const [newsFocusKey, setNewsFocusKey] = useState<{ key: string; nonce: number } | null>(null);
  const [opinionFocusId, setOpinionFocusId] = useState<{ id: string; nonce: number } | null>(null);
  const [messageFocusId, setMessageFocusId] = useState<{ id: string; nonce: number } | null>(null);

  const setDarkMode = (next: boolean) => {
    setDark(next);
    try {
      window.localStorage.setItem(THEME_PREF_NAME, next ? "dark" : "light");
    } catch {
      /* تجاهل تعذّر التخزين */
    }
  };

  const selectPalette = (next: DeskPaletteId) => {
    setPalette(next);
    try {
      window.localStorage.setItem(PALETTE_PREF_NAME, next);
    } catch {
      /* تجاهل تعذّر التخزين */
    }
  };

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

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await qc.invalidateQueries({ queryKey: ["desk"] });
    } finally {
      setRefreshing(false);
    }
  };

  if (authLoading) return <Splash><span style={{ color: "var(--ink3)" }}>جارٍ فتح المكتب…</span></Splash>;
  if (!isAuthenticated) {
    return (
      <Splash>
        <h1 style={{ margin: 0, fontSize: 24 }}>مكتب سبق</h1>
        <p style={{ margin: 0, color: "var(--ink2)" }}>{isUnavailable ? "تعذّرت قراءة الجلسة، أعد المحاولة بعد لحظة." : "سجّل الدخول بحسابك في سبق لتفتح المكتب."}</p>
        <a className="dsk-btn pri" href={`/login?returnTo=${encodeURIComponent("/desk")}`} style={{ textDecoration: "none" }}>تسجيل الدخول</a>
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
  const lastUpdatedMs = Math.max(counts.dataUpdatedAt || 0, agents.dataUpdatedAt || 0);
  const lastUpdatedIso = lastUpdatedMs > 0 ? new Date(lastUpdatedMs).toISOString() : null;

  const agentActionLabel = (agentId: DeskAgentId): string | null => {
    switch (agentId) {
      case "tweets":
        return caps.canSocial.view ? "عرض مقترحات التغريد" : null;
      case "schedule":
        return caps.canSocial.view ? "عرض التغريدات المجدولة" : null;
      case "opinionPrep":
        return caps.canOpinion.view ? "فتح لوحة الرأي" : null;
      case "email":
        return caps.canNews ? "فتح أخبار البريد" : null;
      case "publisher":
        return caps.canNews ? "فتح قسم الأخبار" : null;
      case "push":
      case "duty":
        return caps.canSystemHealth || caps.canAdminAlerts ? "فتح النظام والتنبيهات" : null;
      default:
        return null;
    }
  };

  const handleAgentAction = (agentId: DeskAgentId) => {
    const n = nextNonce();
    const scrollQueue = () => {
      window.requestAnimationFrame(() => {
        document.getElementById("desk-queue")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    };
    switch (agentId) {
      case "tweets":
        if (caps.canSocial.view) {
          setQueueFilterReq({ filter: "social", nonce: n });
          scrollQueue();
        }
        break;
      case "schedule":
        if (caps.canSocial.view) {
          setQueueFilterReq({ filter: "social_scheduled", nonce: n });
          scrollQueue();
        }
        break;
      case "opinionPrep":
        if (caps.canOpinion.view) go("opinion");
        break;
      case "email":
        if (caps.canNews) {
          setNewsFilterReq({ filter: "email", nonce: n });
          go("news");
        }
        break;
      case "publisher":
        if (caps.canNews) {
          setNewsFilterReq({ filter: "all", nonce: n });
          go("news");
        }
        break;
      case "push":
      case "duty":
        if (caps.canSystemHealth || caps.canAdminAlerts) go("system");
        break;
      default:
        break;
    }
  };

  const handleOpenNotification = (notif: StaffDeskNotification) => {
    const n = nextNonce();
    setDrawer("none");
    if (notif.kind === "news_published" && notif.linkUrl) {
      window.open(notif.linkUrl, "_blank", "noopener,noreferrer");
      return;
    }
    const dl = notif.deeplink || "";
    const socialMatch = dl.match(/^sabqdesk:\/\/social\/([A-Za-z0-9_-]+)$/);
    if (socialMatch && caps.canSocial.view) {
      const targetFilter: QueueFilter =
        notif.kind === "tweet_scheduled"
          ? "social_scheduled"
          : notif.kind === "tweet_published"
            ? "social_published"
            : "social";
      go("home");
      setQueueFilterReq({ filter: targetFilter, nonce: n });
      setQueueFocusKey({ key: `social:${socialMatch[1]}`, nonce: n });
      return;
    }
    const opinionMatch = dl.match(/^sabqdesk:\/\/opinion\/([A-Za-z0-9_-]+)$/);
    if (opinionMatch && caps.canOpinion.view) {
      setOpinionFocusId({ id: opinionMatch[1], nonce: n });
      go("opinion");
      return;
    }
    const editMatch = dl.match(/^sabqdesk:\/\/news\/edit-request\/([A-Za-z0-9_-]+)$/);
    if (editMatch && caps.canNews) {
      setNewsFilterReq({ filter: "edit_requests", nonce: n });
      setNewsFocusKey({ key: `edit:${editMatch[1]}`, nonce: n });
      go("news");
      return;
    }
    const newsMatch = dl.match(/^sabqdesk:\/\/news\/([A-Za-z0-9_-]+)$/);
    if (newsMatch && caps.canNews) {
      setNewsFilterReq({ filter: "all", nonce: n });
      setNewsFocusKey({ key: `news:${newsMatch[1]}`, nonce: n });
      go("news");
      return;
    }
    const ticketMatch = dl.match(/^sabqdesk:\/\/ticket\/([A-Za-z0-9_-]+)$/);
    if (ticketMatch && caps.canTickets) {
      setMessageFocusId({ id: ticketMatch[1], nonce: n });
      go("messages");
      return;
    }
    if (notif.linkUrl) {
      window.open(notif.linkUrl, "_blank", "noopener,noreferrer");
    }
  };

  const nav = sections.map((id) => (
    <button key={id} type="button" className={`dsk-nav${active === id ? " on" : ""}`} onClick={() => go(id)} aria-current={active === id ? "page" : undefined}>
      <Icon d={ICONS[id]} />
      {SECTION_TITLES[id]}
      {sectionCount[id] ? <span className="n mono">{sectionCount[id]}</span> : null}
    </button>
  ));

  const activePalette = DESK_PALETTES.find((p) => p.id === palette) ?? DESK_PALETTES[0];

  return (
    <div className={`dsk${dark ? " dark" : ""}`} data-palette={palette}>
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
          <button type="button" className="dsk-nav" onClick={() => setDrawer("theme")}>
            <Icon d={ICONS.palette} />
            المظهر والسمات
            <span className="dsk-dot" style={{ marginInlineStart: "auto", background: "var(--blue)" }} title={activePalette.name} />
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
        <button type="button" className="dsk-chip" onClick={() => setDrawer("prefs")}>
          التنبيهات
        </button>
        <button type="button" className="dsk-chip" onClick={() => setDrawer("theme")}>
          <span className="dsk-dot" style={{ background: "var(--blue)" }} />
          السمات
        </button>
        <a className="dsk-chip" href="/dashboard" style={{ textDecoration: "none" }}>
          لوحة التحكم
        </a>
      </div>

      <main className="dsk-main">
        <header className="dsk-head">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span style={{ fontSize: 13, color: "var(--ink3)" }}>{dayLabel(now)}</span>
            <h1>{active === "home" ? `${greeting(now)}${firstName ? `، ${firstName}` : ""}` : SECTION_TITLES[active]}</h1>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
            {agentList.length > 0 && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--ink2)" }}>
                <span className="dsk-dot" style={{ background: working ? "var(--blue)" : "#1F9D6B" }} />
                {working > 0 ? `${working} من ${agentList.length} وكلاء يعملون الآن` : "الوكلاء هادئون الآن"}
              </span>
            )}
            <button
              type="button"
              className="dsk-btn sm ghost"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
              title={lastUpdatedIso ? `آخر تحديث ${clock(lastUpdatedIso)}` : "تحديث البيانات"}
            >
              <Icon d={ICONS.refresh} />
              {refreshing ? "يحدّث…" : lastUpdatedIso ? `تحديث · ${clock(lastUpdatedIso)}` : "حدّث"}
            </button>
          </div>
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
                onAgentAction={handleAgentAction}
                agentActionLabel={agentActionLabel}
              />
            )}
            <DecisionQueue caps={caps} filterReq={queueFilterReq} focusKey={queueFocusKey} />
          </>
        )}
        {active === "news" && <NewsSection caps={caps} filterReq={newsFilterReq} focusKey={newsFocusKey} />}
        {active === "opinion" && <OpinionSection caps={caps} focusId={opinionFocusId} />}
        {active === "messages" && <MessagesSection focusId={messageFocusId} />}
        {active === "system" && <SystemSection caps={caps} />}
      </main>

      {drawer === "bell" && (
        <NotificationsDrawer onClose={() => setDrawer("none")} onOpenNotification={handleOpenNotification} />
      )}
      {drawer === "prefs" && <PrefsDrawer me={me.data} onClose={() => setDrawer("none")} />}
      {drawer === "theme" && (
        <ThemeDrawer
          palette={palette}
          dark={dark}
          onSelectPalette={selectPalette}
          onSetDark={setDarkMode}
          onClose={() => setDrawer("none")}
        />
      )}
    </div>
  );
}
