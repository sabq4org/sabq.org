// شخصيات البوتات — نفس أشكال النموذج المعتمد (SVG خفيف، بلا صور خارجية).
import { useId } from "react";
import type { AgentDisplayState, AgentMascot } from "@shared/agentStudio";
import { AGENT_MASCOT_LABELS } from "@shared/agentStudio";

const circ = (cx: number, cy: number, r: number) => `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0`;

interface Shape {
  c1: string;
  c2: string;
  fy: number;
  d: string;
  sw?: number;
  back?: string;
  backColor?: string;
  front?: string;
  frontColor?: string;
}

const SHAPES: Record<AgentMascot, Shape> = {
  star: { c1: "#FFF3B0", c2: "#F6CB45", fy: 58, sw: 10, d: "M50 14 L61.8 37.8 L88 41.6 L69 60.2 L73.5 86.4 L50 74 L26.5 86.4 L31 60.2 L12 41.6 L38.2 37.8Z" },
  blob: { c1: "#EDE3FF", c2: "#B79CF2", fy: 62, d: "M16 62 a34 30 0 1 0 68 0 a34 30 0 1 0 -68 0 M26 34 a10 12 0 1 0 20 0 a10 12 0 1 0 -20 0 M56 30 a9 11 0 1 0 18 0 a9 11 0 1 0 -18 0" },
  coral: { c1: "#FFD2C8", c2: "#F07F6E", fy: 64, d: "M54 10 C66 22 86 38 82 62 C79 82 64 92 48 92 C30 92 16 80 16 62 C16 42 36 32 54 10Z" },
  sprout: {
    c1: "#DDF5DF", c2: "#8FD39A", fy: 68,
    d: "M50 30 C68 30 82 50 82 70 C82 86 68 94 50 94 C32 94 18 86 18 70 C18 50 32 30 50 30Z",
    front: "M50 31 C44 18 34 15 28 19 C34 26 42 31 50 31Z M50 31 C56 18 66 15 72 19 C66 26 58 31 50 31Z", frontColor: "#6DBF7B",
  },
  cloud: { c1: "#E6F2FF", c2: "#9CC8F4", fy: 62, d: "M28 84 C14 84 8 72 12 62 C8 50 18 40 30 44 C32 30 46 22 58 28 C68 20 86 28 84 44 C94 48 96 64 88 72 C86 82 78 86 70 84Z" },
  flame: { c1: "#FFE3A6", c2: "#FF9A4A", fy: 68, d: "M50 8 C58 24 74 32 78 52 C82 74 68 92 50 92 C32 92 18 78 22 58 C24 46 32 40 36 32 C38 42 42 46 46 46 C44 34 44 20 50 8Z" },
  drop: { c1: "#D8F3FF", c2: "#5BC0F0", fy: 66, d: "M50 10 C60 30 80 46 80 64 C80 82 66 92 50 92 C34 92 20 82 20 64 C20 46 40 30 50 10Z" },
  sun: {
    c1: "#FFF1A8", c2: "#F7C531", fy: 56, d: circ(50, 54, 27),
    back: [[90, 54], [78.3, 82.3], [50, 94], [21.7, 82.3], [10, 54], [21.7, 25.7], [50, 14], [78.3, 25.7]].map(([x, y]) => circ(x, y, 6.5)).join(" "),
    backColor: "#FFB547",
  },
  ghost: { c1: "#F4F0FF", c2: "#C9BDF5", fy: 50, d: "M22 50 C22 28 34 14 50 14 C66 14 78 28 78 50 L78 86 C72 92 66 82 60 88 C55 94 50 84 45 88 C40 94 34 82 28 88 C24 92 22 88 22 84Z" },
  mushroom: {
    c1: "#FFB3AE", c2: "#E5534B", fy: 76,
    d: "M12 54 C12 30 30 16 50 16 C70 16 88 30 88 54 C88 60 84 62 78 62 L22 62 C16 62 12 60 12 54Z",
    back: "M32 58 L68 58 C70 76 66 94 50 94 C34 94 30 76 32 58Z", backColor: "#FBEBDD",
    front: `${circ(34, 38, 6)} ${circ(60, 30, 7)} ${circ(72, 48, 4.5)}`, frontColor: "#FFFFFF",
  },
  dallah: {
    c1: "#FFE7A8", c2: "#D9A23A", fy: 70,
    d: "M30 90 C25 74 29 58 40 50 L40 38 C40 33 60 33 60 38 L60 50 C71 58 75 74 70 90Z",
    back: "M66 62 C78 54 84 42 90 34 C92 33 95 35 94 38 C88 50 82 64 70 74Z", backColor: "#E0AE48",
    front: circ(50, 28, 5), frontColor: "#C98E26",
  },
  palm: {
    c1: "#F4D9B0", c2: "#C99560", fy: 70, d: "M28 68 a22 25 0 1 0 44 0 a22 25 0 1 0 -44 0",
    back: "M50 44 C40 26 22 22 10 30 C24 30 38 36 50 46Z M50 44 C60 26 78 22 90 30 C76 30 62 36 50 46Z M50 44 C44 28 46 14 56 6 C54 20 54 32 50 46Z",
    backColor: "#5DB872",
  },
};

const BADGE: Partial<Record<AgentDisplayState, string>> = { waiting: "#F5A524", error: "#E5484D", running: "#1E9BE6" };

export function Mascot({ kind, size = 50, state = "idle", animate = true }: { kind: string; size?: number; state?: AgentDisplayState; animate?: boolean }) {
  const gid = `mg-${useId().replace(/:/g, "")}`;
  const k = SHAPES[kind as AgentMascot] ?? SHAPES.star;
  const fy = k.fy;
  const hy = Math.max(24, fy - 24);
  const badge = BADGE[state];
  const label = AGENT_MASCOT_LABELS[kind as AgentMascot] ?? "بوت";
  return (
    <div className={animate ? `as-m as-m-${state}` : state === "paused" ? "as-m-paused" : undefined} style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      {state === "running" && animate && <div className="as-ring" style={{ position: "absolute", inset: -4, borderRadius: "50%", border: "2px dashed #1E9BE6", opacity: 0.55 }} />}
      <svg viewBox="0 0 100 100" role="img" aria-label={label} style={{ width: "100%", height: "100%", display: "block", overflow: "visible", filter: "drop-shadow(0 4px 5px rgba(27,43,58,0.14))" }}>
        <defs>
          <radialGradient id={gid} cx="0.36" cy="0.3" r="0.85">
            <stop offset="0" stopColor={k.c1} />
            <stop offset="1" stopColor={k.c2} />
          </radialGradient>
        </defs>
        {k.back && <path d={k.back} fill={k.backColor} />}
        <path d={k.d} fill={`url(#${gid})`} stroke={`url(#${gid})`} strokeWidth={k.sw ?? 0} strokeLinejoin="round" />
        {k.front && <path d={k.front} fill={k.frontColor} />}
        <ellipse cx={36} cy={hy} rx={8} ry={4.5} fill="#ffffff" opacity={0.55} transform={`rotate(-25 36 ${hy})`} />
        <circle cx={41} cy={fy} r={3.3} fill="#1B2B3A" />
        <circle cx={59} cy={fy} r={3.3} fill="#1B2B3A" />
        <path d={`M44 ${fy + 6} Q50 ${fy + 11} 56 ${fy + 6}`} fill="none" stroke="#1B2B3A" strokeWidth={2.4} strokeLinecap="round" />
        <ellipse cx={33} cy={fy + 7} rx={4} ry={2.4} fill="#FF7A8A" opacity={0.35} />
        <ellipse cx={67} cy={fy + 7} rx={4} ry={2.4} fill="#FF7A8A" opacity={0.35} />
      </svg>
      {badge && size >= 40 && (
        <span style={{ position: "absolute", bottom: 0, left: 0, width: Math.round(size * 0.26), height: Math.round(size * 0.26), borderRadius: "50%", background: badge, border: "2px solid #fff", boxSizing: "border-box" }} />
      )}
    </div>
  );
}

/** حركات الشخصيات؛ تُحقن مرة واحدة في الصفحة. تحترم تقليل الحركة. */
export const MASCOT_CSS = `
@keyframes as-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes as-bounce{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-2px) scale(1.05)}}
@keyframes as-spin{to{transform:rotate(360deg)}}
@keyframes as-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-3px)}75%{transform:translateX(3px)}}
@keyframes as-pulse{0%,100%{opacity:1}50%{opacity:.35}}
.as-m-idle{animation:as-float 4s ease-in-out infinite}
.as-m-running{animation:as-bounce 1.3s ease-in-out infinite}
.as-ring{animation:as-spin 6s linear infinite}
.as-m-error{animation:as-shake .5s ease-in-out 1}
.as-m-paused{filter:grayscale(.85);opacity:.55}
.as-live{animation:as-pulse 1.4s ease-in-out infinite}
@media (prefers-reduced-motion: reduce){.as-m-idle,.as-m-running,.as-ring,.as-m-error,.as-live{animation:none}}
`;
