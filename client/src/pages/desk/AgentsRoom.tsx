// «غرفة الوكلاء»: كل وكيل آلي محطة حول «طاولتك»، وخط متحرك منه إليها حين يعمل.
// الحالة من GET /api/desk/agents (آثار العمل في الجداول، بلا سجل تشغيل).

import { useMemo, useState } from "react";
import { Mascot } from "@/pages/dashboard/AgentStudio/Mascot";
import type { AgentDisplayState } from "@shared/agentStudio";
import type { DeskAgent, DeskAgentState } from "@shared/deskAgents";
import { clock, pad2, when } from "./deskFormat";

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
  working: "#1E9BE6",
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
    <div
      style={{ display: "flex", alignItems: "center", gap: 10 }}
    >
      <svg aria-hidden="true" width="36" height="36" viewBox="0 0 44 44">
        <circle cx="22" cy="22" r={r} fill="none" stroke="#ECE7DD" strokeWidth="4" />
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="#1E9BE6"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={`${(c * frac).toFixed(1)} ${c.toFixed(1)}`}
          transform="rotate(-90 22 22)"
        />
      </svg>
      <div className="ltr" style={{ display: "flex", flexDirection: "column", textAlign: "left" }}>
        <span className="mono" style={{ fontSize: 18, fontWeight: 600 }}>{clock(now.toISOString())}</span>
        <span className="mono" style={{ fontSize: 11, color: "var(--ink3)" }}>{Math.round(frac * 100)}% OF DAY</span>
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
}: {
  agents: DeskAgent[];
  waitingForYou: number;
  loading: boolean;
  failed: boolean;
  generatedAt: string | null;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = useMemo(
    () => agents.find((a) => a.id === selectedId) ?? agents.find((a) => a.state === "working") ?? agents[0] ?? null,
    [agents, selectedId],
  );
  const now = generatedAt ? new Date(generatedAt) : new Date();

  return (
    <section aria-label="غرفة الوكلاء" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14, justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>غرفة الوكلاء</h2>
          <span className="dsk-chip" style={{ cursor: "default", minHeight: 30 }}>
            <span className="dsk-dot" style={{ background: failed ? "#BF3038" : loading ? "#C1BDB5" : "#1F9D6B" }} />
            {failed ? "تعذّر التحديث" : "مباشر"}
          </span>
          {(["working", "waiting", "idle"] as const).map((s) => (
            <span key={s} className="dsk-tag">
              <span className="dsk-dot" style={{ background: STATE_DOT[s] }} />
              {STATE_LABEL[s]}
            </span>
          ))}
          <span className="dsk-tag">الخط المتحرك = عمل في طريقه إليك</span>
        </div>
        <DayClock now={now} />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "stretch" }}>
        <div className="dsk-agent-grid" role="list" aria-label="الوكلاء">
          {agents.map((a) => (
            <div key={a.id} role="listitem" className="dsk-panel" style={{ padding: 12, display: "flex", gap: 10, alignItems: "center" }}>
              <span className={`dsk-st ${a.state}`} style={{ width: 48, height: 48, flex: "none" }}>
                <span className="dsk-ring" />
                <Mascot kind={a.mascot} size={38} state={MASCOT_STATE[a.state]} animate={false} />
              </span>
              <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{a.name}</span>
                <span style={{ fontSize: 12, color: "var(--ink2)", lineHeight: 1.5 }}>{a.now}</span>
              </span>
            </div>
          ))}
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
                    stroke={working ? "#1E9BE6" : a.state === "waiting" ? "rgba(31,157,107,.45)" : "rgba(111,107,99,.25)"}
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
              <span style={{ fontSize: 13, fontWeight: 600, background: "rgba(255,255,255,.92)", padding: "4px 12px", borderRadius: 999 }}>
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
                    <span style={{ fontSize: 13, fontWeight: 700 }}>{a.name}</span>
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
            style={{ flex: "1 1 260px", maxWidth: 360, padding: "18px 20px", display: "flex", flexDirection: "column", gap: 12 }}
            aria-live="polite"
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Mascot kind={selected.mascot} size={44} state={MASCOT_STATE[selected.state]} animate={false} />
              <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
                <span style={{ fontSize: 16, fontWeight: 700 }}>{selected.name}</span>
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
            <div style={{ display: "flex", flexDirection: "column", gap: 2, borderTop: "1px solid var(--line)", paddingTop: 10 }}>
              {agents.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`dsk-nav sm${a.id === selected.id ? " on" : ""}`}
                  onClick={() => setSelectedId(a.id)}
                  aria-pressed={a.id === selected.id}
                >
                  <span className="dsk-dot" style={{ background: a.id === selected.id ? "#fff" : STATE_DOT[a.state] }} />
                  {a.name}
                  <span className="n mono">{a.today ?? "—"}</span>
                </button>
              ))}
            </div>
          </aside>
        )}
      </div>
    </section>
  );
}
