// شخصيات البوتات: صورة لكل مفتاح (public/desk-assets/mascots)، خلفية شفافة ~20KB.
import type { AgentDisplayState, AgentMascot } from "@shared/agentStudio";
import { AGENT_MASCOT_IMAGES, AGENT_MASCOT_LABELS } from "@shared/agentStudio";

const BADGE: Partial<Record<AgentDisplayState, string>> = { waiting: "#F5A524", error: "#E5484D", running: "#1E9BE6" };

export function mascotImageUrl(kind: string): string {
  return `/desk-assets/mascots/${AGENT_MASCOT_IMAGES[kind as AgentMascot] ?? AGENT_MASCOT_IMAGES.star}.webp`;
}

export function Mascot({ kind, size = 50, state = "idle", animate = true }: { kind: string; size?: number; state?: AgentDisplayState; animate?: boolean }) {
  const badge = BADGE[state];
  const label = AGENT_MASCOT_LABELS[kind as AgentMascot] ?? "بوت";
  return (
    <div className={animate ? `as-m as-m-${state}` : state === "paused" ? "as-m-paused" : undefined} style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      {state === "running" && animate && <div className="as-ring" style={{ position: "absolute", inset: -4, borderRadius: "50%", border: "2px dashed #1E9BE6", opacity: 0.55 }} />}
      <img
        src={mascotImageUrl(kind)}
        alt={label}
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        draggable={false}
        style={{ width: "100%", height: "100%", display: "block", objectFit: "contain", filter: "drop-shadow(0 3px 4px rgba(27,43,58,0.14))" }}
      />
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
