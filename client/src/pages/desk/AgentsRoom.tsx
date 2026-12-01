// «غرفة الوكلاء»: كل وكيل آلي محطة حول «طاولتك»، وخط متحرك منه إليها حين يعمل.
// الحالة من GET /api/desk/agents (آثار العمل في الجداول، بلا سجل تشغيل).
// الضغط على وكيل يفتح «ماذا فعل اليوم» من GET /api/desk/agents/:id/today (2026-12-01).

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mascot } from "@/pages/dashboard/AgentStudio/Mascot";
import type { AgentDisplayState } from "@shared/agentStudio";
import type {
  DeskAgent,
  DeskAgentDetailItem,
  DeskAgentDetailResponse,
  DeskAgentId,
  DeskAgentState,
  DeskAgentTagTone,
} from "@shared/deskAgents";
import { deskGet } from "./deskApi";
import { clock, pad2, when } from "./deskFormat";

const ROOM_COMPACT_PREF = "sabq-desk-room-compact";

function readCompactPref(): boolean {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(ROOM_COMPACT_PREF) === "1";
  } catch {
    return false;
  }
}

/** مواضع المحطات على الأرضية (٪). اليمين أولًا لأن الصفحة RTL. */
const POSITIONS: Array<{ x: number; y: number }> = [
  { x: 50, y: 15 },
  { x: 80, y: 22 },
  { x: 86, y: 54 },
  { x: 76, y: 84 },
  { x: 50, y: 85 },
  { x: 24, y: 84 },
  { x: 14, y: 54 },
  { x: 20, y: 22 },
];

const HUB = { x: 50, y: 52 };

export const STATE_LABEL: Record<DeskAgentState, string> = {
  working: "يعمل الآن",
  waiting: "ينتظر موعدًا",
  idle: "هادئ",
  unknown: "تعذّرت القراءة",
};

export const STATE_DOT: Record<DeskAgentState, string> = {
  working: "var(--blue)",
  waiting: "#1F9D6B",
  idle: "#C1BDB5",
  unknown: "#BF3038",
};

const STATE_PILL: Record<DeskAgentState, string> = {
  working: "blue",
  waiting: "green",
  idle: "",
  unknown: "red",
};

const MASCOT_STATE: Record<DeskAgentState, AgentDisplayState> = {
  working: "running",
  waiting: "waiting",
  idle: "idle",
  unknown: "error",
};

function DayClock({ now }: { now: Date }) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const frac = minutes / 1440;
  const r = 18;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <svg aria-hidden="true" width="36" height="36" viewBox="0 0 44 44">
        <circle cx="22" cy="22" r={r} fill="none" stroke="var(--line)" strokeWidth="4" />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="var(--blue)"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${(c * frac).toFixed(1)} ${c.toFixed(1)}`}
          transform="rotate(-90 22 22)"
        />
      </svg>
      <div style={{ display: "flex", flexDirection: "column", textAlign: "end" }}>
        <span className="mono ltr" style={{ fontSize: 18, fontWeight: 600 }}>{clock(now.toISOString())}</span>
        <span style={{ fontSize: 11, color: "var(--ink3)" }}>
          <span className="mono">{Math.round(frac * 100)}%</span> من اليوم
        </span>
      </div>
    </div>
  );
}

const TAG_PILL: Record<DeskAgentTagTone, string> = { ok: "green", wait: "amber", bad: "red", neutral: "" };

function isHttpsUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

function AgentTodayRow({ item }: { item: DeskAgentDetailItem }) {
  const linked = isHttpsUrl(item.url);
  // سطر علوي للوقت والحالة، ثم العنوان، ثم الشخص، ثم التفاصيل (تحسين 2026-12-01).
  const body = (
    <span style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0, flex: 1 }}>
      <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {item.at && <span className="mono ltr" style={{ fontSize: 15, fontWeight: 600, color: "var(--blue)" }}>{clock(item.at)}</span>}
        {item.tag && (
          <span className={`dsk-pill ${TAG_PILL[item.tag.tone] ?? ""}`} style={{ fontSize: 13 }}>
            {item.tag.label}
          </span>
        )}
        {linked && <span aria-hidden="true" style={{ marginInlineStart: "auto", color: "var(--blue)", fontSize: 15 }}>↗</span>}
      </span>
      <span dir="auto" style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.6, textAlign: "start", color: "var(--ink)" }}>{item.title}</span>
      {item.person && <span style={{ fontSize: 15, fontWeight: 500, color: "var(--ink)" }}>{item.person}</span>}
      {item.subtitle && <span dir="auto" style={{ fontSize: 15, color: "var(--ink2)", lineHeight: 1.7, textAlign: "start" }}>{item.subtitle}</span>}
    </span>
  );
  if (isHttpsUrl(item.url)) {
    return (
      <a className="dsk-notif-item" href={item.url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit", textDecoration: "none" }}>
        {body}
      </a>
    );
  }
  return (
    <div className="dsk-notif-item" style={{ cursor: "default" }}>
      {body}
    </div>
  );
}

/** «ماذا فعل اليوم»: الصفوف، ومن فعلها، ومرشح الشرائح (من نشر) أو مربعا EN/UR. */
export function AgentTodayDrawer({
  agent,
  onClose,
  actionLabel,
  onAction,
}: {
  agent: DeskAgent;
  onClose: () => void;
  actionLabel?: string | null;
  onAction?: () => void;
}) {
  const q = useQuery({
    queryKey: ["desk", "agents", agent.id, "today"],
    queryFn: () => deskGet<DeskAgentDetailResponse>(`/agents/${agent.id}/today`),
    refetchInterval: 60_000,
  });
  const [group, setGroup] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const data = q.data ?? null;
  const groups = Array.isArray(data?.groups) ? data!.groups : [];
  const allItems = Array.isArray(data?.items) ? data!.items : [];
  const tiles = data?.groupStyle === "tiles";
  // المربعان يختاران لغة دائمًا (الأولى التي فيها صفوف)، والشرائح تبدأ بـ«الكل».
  const activeGroup =
    tiles && (group === null || !groups.some((g) => g.key === group))
      ? (groups.find((g) => g.count > 0) ?? groups[0])?.key ?? null
      : group !== null && groups.some((g) => g.key === group)
        ? group
        : null;
  const items = activeGroup ? allItems.filter((i) => i.group === activeGroup) : allItems;
  const forbidden = q.error && /403|لقسمه/.test(String((q.error as Error).message ?? ""));

  return (
    <>
      <div className="dsk-drawer-bg" onClick={onClose} aria-hidden="true" />
      <aside className="dsk-drawer" role="dialog" aria-label={`${agent.name}: ماذا فعل اليوم`} aria-modal="true">
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "18px 20px", borderBottom: "1px solid var(--line)" }}>
          <Mascot kind={agent.mascot} size={44} state={MASCOT_STATE[agent.state]} animate={agent.state === "working"} />
          <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
            <h2 style={{ margin: 0, fontSize: 20 }}>{agent.name}</h2>
            <span style={{ fontSize: 14, color: "var(--ink2)" }}>{agent.now}</span>
          </div>
          <span style={{ marginInlineStart: "auto", display: "flex", gap: 8 }}>
            {actionLabel && onAction && (
              <button type="button" className="dsk-btn sm pri" onClick={onAction}>
                {actionLabel}
              </button>
            )}
            <button type="button" className="dsk-btn sm ghost" onClick={onClose}>
              إغلاق
            </button>
          </span>
        </div>
        <div style={{ overflowY: "auto", flex: 1, display: "flex", flexDirection: "column" }}>
          {q.isLoading && <div className="dsk-empty" style={{ padding: 24 }}>نقرأ ما فعله اليوم…</div>}
          {q.isError && (
            <div className="dsk-err" style={{ margin: 20 }}>
              {forbidden ? "تفاصيل هذا الوكيل لقسمه فقط." : "تعذّر تحميل ما فعله اليوم."}
            </div>
          )}
          {data && (
            <>
              <div style={{ padding: "16px 20px 8px", fontSize: 17, fontWeight: 600 }}>{data.summary}</div>
              {tiles && (
                <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(groups.length, 1)}, minmax(0,1fr))`, gap: 10, padding: "4px 20px 12px" }}>
                  {groups.map((g) => {
                    const on = g.key === activeGroup;
                    return (
                      <button
                        key={g.key}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setGroup(g.key)}
                        style={{
                          border: 0,
                          borderRadius: 16,
                          padding: "12px 8px",
                          cursor: "pointer",
                          background: on ? "var(--blue)" : "var(--tint)",
                          color: on ? "#fff" : "var(--ink)",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 2,
                        }}
                      >
                        <span className="mono" style={{ fontSize: 26, fontWeight: 600, lineHeight: 1.1 }}>{g.count}</span>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{g.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              {!tiles && groups.length > 1 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, padding: "4px 20px 12px" }}>
                  <button type="button" className={`dsk-chip${activeGroup === null ? " on" : ""}`} onClick={() => setGroup(null)}>
                    الكل <span className="n mono">{allItems.length}</span>
                  </button>
                  {groups.map((g) => (
                    <button
                      key={g.key}
                      type="button"
                      className={`dsk-chip${activeGroup === g.key ? " on" : ""}`}
                      onClick={() => setGroup(g.key)}
                    >
                      {g.label} <span className="n mono">{g.count}</span>
                    </button>
                  ))}
                </div>
              )}
              <div style={{ borderTop: "1px solid var(--line)" }}>
                {items.length === 0 ? (
                  <div className="dsk-empty" style={{ padding: 24 }}>لا شيء هنا اليوم.</div>
                ) : (
                  items.map((item) => <AgentTodayRow key={item.id} item={item} />)
                )}
              </div>
              {data.truncated && (
                <div style={{ padding: "12px 20px", fontSize: 12, color: "var(--ink3)" }}>تظهر أحدث {allItems.length} فقط.</div>
              )}
            </>
          )}
        </div>
      </aside>
    </>
  );
}

export function AgentsRoom({
  agents,
  waitingForYou,
  loading,
  failed,
  generatedAt,
  onAgentAction,
  agentActionLabel,
}: {
  agents: DeskAgent[];
  waitingForYou: number;
  loading: boolean;
  failed: boolean;
  generatedAt: string | null;
  onAgentAction?: (agentId: DeskAgentId) => void;
  agentActionLabel?: (agentId: DeskAgentId) => string | null;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [compact, setCompact] = useState<boolean>(readCompactPref);
  const [detailId, setDetailId] = useState<DeskAgentId | null>(null);
  const detailAgent = detailId ? agents.find((a) => a.id === detailId) ?? null : null;
  const selected = useMemo(
    () => agents.find((a) => a.id === selectedId) ?? agents.find((a) => a.state === "working") ?? agents[0] ?? null,
    [agents, selectedId],
  );
  const now = generatedAt ? new Date(generatedAt) : new Date();
  const toggleCompact = () => {
    setCompact((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(ROOM_COMPACT_PREF, next ? "1" : "0");
      } catch {
        /* تجاهل تعذّر التخزين */
      }
      return next;
    });
  };
  const selectedAction = selected && agentActionLabel ? agentActionLabel(selected.id) : null;

  return (
    <section aria-label="غرفة الوكلاء" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>غرفة الوكلاء</h2>
          <span className="dsk-chip" style={{ cursor: "default", minHeight: 30 }}>
            <span className="dsk-dot" style={{ background: failed ? "#BF3038" : loading ? "#C1BDB5" : "#1F9D6B" }} />
            {failed ? "تعذّر التحديث" : "مباشر"}
          </span>
          {!compact && (
            <>
              {(["working", "waiting", "idle"] as const).map((s) => (
                <span key={s} className="dsk-tag">
                  <span className="dsk-dot" style={{ background: STATE_DOT[s] }} />
                  {STATE_LABEL[s]}
                </span>
              ))}
              <span className="dsk-tag">الخط المتحرك = عمل في طريقه إليك</span>
            </>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button
            type="button"
            className="dsk-btn sm ghost"
            onClick={toggleCompact}
            aria-expanded={!compact}
          >
            {compact ? "توسيع الغرفة" : "تصغير الغرفة"}
          </button>
          <DayClock now={now} />
        </div>
      </div>

      {compact ? (
        <div className="dsk-panel dsk-room-compact">
          <span className="dsk-pill blue">
            طاولتك: <span className="mono" style={{ marginInlineStart: 4 }}>{pad2(waitingForYou)}</span>
          </span>
          {agents.map((a) => {
            const label = agentActionLabel ? agentActionLabel(a.id) : null;
            return (
              <button
                key={a.id}
                type="button"
                className="dsk-chip"
                style={{ minHeight: 32, fontSize: 13 }}
                title={label ? `${a.now} — ${label}` : a.now}
                onClick={() => {
                  if (onAgentAction && label) onAgentAction(a.id);
                  else {
                    setSelectedId(a.id);
                    setDetailId(a.id);
                  }
                }}
              >
                <span className="dsk-dot" style={{ background: STATE_DOT[a.state] }} />
                <span>{a.name}</span>
                <span className="n mono">{a.today ?? "—"}</span>
                {typeof a.errors === "number" && a.errors > 0 && (
                  <span className="dsk-pill red mono" style={{ padding: "0 6px", fontSize: 11 }}>{a.errors}</span>
                )}
              </button>
            );
          })}
        </div>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "stretch" }}>
          <div className="dsk-agent-grid" role="list" aria-label="الوكلاء">
            <div className="dsk-panel" style={{ gridColumn: "1 / -1", padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>طاولتك</span>
              <span className="dsk-pill blue mono">{pad2(waitingForYou)} بانتظارك</span>
            </div>
            {agents.map((a) => {
              const label = agentActionLabel ? agentActionLabel(a.id) : null;
              return (
                <button
                  key={a.id}
                  type="button"
                  role="listitem"
                  className="dsk-panel"
                  style={{
                    padding: 12,
                    display: "flex",
                    gap: 10,
                    alignItems: "center",
                    border: 0,
                    textAlign: "start",
                    cursor: "pointer",
                  }}
                  onClick={() => {
                    setSelectedId(a.id);
                    setDetailId(a.id);
                  }}
                >
                  <span className={`dsk-st ${a.state}`} style={{ width: 48, height: 48, flex: "none" }}>
                    <span className="dsk-ring" />
                    <Mascot kind={a.mascot} size={38} state={MASCOT_STATE[a.state]} animate={false} />
                  </span>
                  <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontSize: 14, fontWeight: 700 }}>{a.name}</span>
                      {typeof a.errors === "number" && a.errors > 0 && (
                        <span className="dsk-pill red mono" style={{ padding: "0 6px", fontSize: 11 }}>{a.errors}</span>
                      )}
                    </span>
                    <span style={{ fontSize: 12, color: "var(--ink2)", lineHeight: 1.5 }}>{a.now}</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div className="dsk-floor-wrap" style={{ flex: "999 1 640px", minWidth: 0, overflowX: "auto", borderRadius: 26 }}>
            <div className="dsk-floor">
              <svg
                aria-hidden="true"
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
              >
                {agents.map((a, i) => {
                  const p = POSITIONS[i % POSITIONS.length];
                  const working = a.state === "working";
                  return (
                    <line
                      key={a.id}
                      x1={p.x}
                      y1={p.y}
                      x2={HUB.x}
                      y2={HUB.y}
                      stroke={working ? "var(--blue)" : a.state === "waiting" ? "rgba(31,157,107,.45)" : "rgba(111,107,99,.25)"}
                      strokeWidth={working ? 2 : 1.2}
                      vectorEffect="non-scaling-stroke"
                      className={working ? "dsk-flow" : undefined}
                    />
                  );
                })}
              </svg>

              <div
                style={{
                  position: "absolute",
                  left: `${HUB.x}%`,
                  top: `${HUB.y}%`,
                  transform: "translate(-50%,-50%)",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <div className="dsk-hub">
                  <span className="mono" style={{ fontSize: 40, fontWeight: 500, lineHeight: 1, color: "var(--blue)" }}>
                    {pad2(waitingForYou)}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--ink2)", marginTop: 4 }}>بانتظارك</span>
                </div>
                <span style={{ fontSize: 13, fontWeight: 600, background: "var(--lblbg)", padding: "4px 12px", borderRadius: 999 }}>
                  طاولتك
                </span>
              </div>

              {agents.map((a, i) => {
                const p = POSITIONS[i % POSITIONS.length];
                const isSel = selected?.id === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    className="dsk-agent"
                    aria-label={`${a.name}: ${STATE_LABEL[a.state]}. ${a.now}`}
                    aria-pressed={isSel}
                    onClick={() => {
                      setSelectedId(a.id);
                      setDetailId(a.id);
                    }}
                    style={{ left: `${p.x}%`, top: `${p.y}%` }}
                  >
                    <span className={`dsk-st ${a.state}${isSel ? " sel" : ""}`}>
                      <span className="dsk-ring" />
                      <Mascot kind={a.mascot} size={50} state={MASCOT_STATE[a.state]} animate={a.state === "working"} />
                    </span>
                    <span className="dsk-lbl">
                      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 700 }}>{a.name}</span>
                        {typeof a.errors === "number" && a.errors > 0 && (
                          <span className="dsk-pill red mono" style={{ padding: "0 6px", fontSize: 10 }}>{a.errors}</span>
                        )}
                      </span>
                      <span style={{ fontSize: 12, color: "var(--ink2)", lineHeight: 1.5 }}>{a.now}</span>
                    </span>
                  </button>
                );
              })}

              {agents.length === 0 && (
                <div className="dsk-empty" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  {loading ? "نجهّز الغرفة…" : "تعذّر تحميل غرفة الوكلاء"}
                </div>
              )}
            </div>
          </div>

          {selected && (
            <aside
              className="dsk-panel dsk-agent-aside"
              style={{ flex: "1 1 260px", maxWidth: 340, padding: "20px", display: "flex", flexDirection: "column", gap: 14 }}
              aria-live="polite"
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <Mascot kind={selected.mascot} size={48} state={MASCOT_STATE[selected.state]} animate={selected.state === "working"} />
                <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 17, fontWeight: 700 }}>{selected.name}</span>
                  <span className={`dsk-pill ${STATE_PILL[selected.state]}`} style={{ alignSelf: "flex-start" }}>
                    {STATE_LABEL[selected.state]}
                  </span>
                </div>
              </div>
              <span style={{ fontSize: 13, color: "var(--ink2)", lineHeight: 1.8 }}>{selected.role}</span>
              <span style={{ fontSize: 14, lineHeight: 1.8 }}>{selected.now}</span>
              <dl
                style={{
                  margin: 0,
                  display: "grid",
                  gridTemplateColumns: "minmax(0,0.8fr) minmax(0,1.6fr) minmax(0,0.8fr)",
                  gap: 12,
                  borderTop: "1px solid var(--line)",
                  paddingTop: 12,
                }}
              >
                <div>
                  <dt style={{ fontSize: 11, color: "var(--ink3)" }}>اليوم</dt>
                  <dd className="mono" style={{ margin: 0, fontSize: 18, fontWeight: 500 }}>{selected.today ?? "—"}</dd>
                </div>
                <div>
                  <dt style={{ fontSize: 11, color: "var(--ink3)" }}>{selected.nextAt ? "التالي" : "آخر عمل"}</dt>
                  <dd className="mono" style={{ margin: 0, fontSize: 14, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {selected.nextAt ? clock(selected.nextAt) : selected.lastAt ? when(selected.lastAt, now) : "—"}
                  </dd>
                </div>
                <div>
                  <dt style={{ fontSize: 11, color: "var(--ink3)" }}>أخطاء</dt>
                  <dd className="mono" style={{ margin: 0, fontSize: 18, fontWeight: 500, color: selected.errors ? "var(--red)" : undefined }}>
                    {typeof selected.errors === "number" ? selected.errors : "—"}
                  </dd>
                </div>
              </dl>
              {typeof selected.errors === "number" && selected.errors > 0 && (
                <div className="dsk-err" style={{ fontSize: 13 }}>
                  سُجّل {selected.errors} خطأ اليوم لهذا الوكيل.
                </div>
              )}
              <button
                type="button"
                className="dsk-btn sm"
                style={{ alignSelf: "flex-start" }}
                onClick={() => setDetailId(selected.id)}
              >
                ماذا فعل اليوم
              </button>
              {selectedAction && onAgentAction && (
                <button
                  type="button"
                  className="dsk-btn sm pri"
                  style={{ marginTop: "auto", alignSelf: "flex-start" }}
                  onClick={() => onAgentAction(selected.id)}
                >
                  {selectedAction}
                </button>
              )}
            </aside>
          )}
        </div>
      )}
      {detailAgent && (
        <AgentTodayDrawer
          agent={detailAgent}
          onClose={() => setDetailId(null)}
          actionLabel={agentActionLabel ? agentActionLabel(detailAgent.id) : null}
          onAction={
            onAgentAction
              ? () => {
                  setDetailId(null);
                  onAgentAction(detailAgent.id);
                }
              : undefined
          }
        />
      )}
    </section>
  );
}
