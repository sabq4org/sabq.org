// «غرفة الوكلاء»: كل وكيل آلي محطة حول «طاولتك»، وخط متحرك منه إليها حين يعمل.
// الحالة من GET /api/desk/agents (آثار العمل في الجداول، بلا سجل تشغيل).

import { useMemo, useState } from "react";
import { Mascot } from "@/pages/dashboard/AgentStudio/Mascot";
import type { AgentDisplayState } from "@shared/agentStudio";
import type { DeskAgent, DeskAgentId, DeskAgentState } from "@shared/deskAgents";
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
                    setCompact(false);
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
                    cursor: label && onAgentAction ? "pointer" : "default",
                  }}
                  onClick={() => label && onAgentAction && onAgentAction(a.id)}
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
                    onClick={() => setSelectedId(a.id)}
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
    </section>
  );
}
