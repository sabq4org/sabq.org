/**
 * «وفيّ» بوت «سجل الوعود»: شخصية Pom من Flufs، تتحرك داخل الصفحة إلى السطر الذي تتكلم عنه.
 * الموضع مطلق داخل حاوية الصفحة (position: relative). الحركات CSS فقط، وتتوقف مع «تقليل الحركة».
 */
import { useEffect, useRef, type ReactNode } from "react";
import { PROMISE_BOT } from "@shared/promiseTracker";

export type WafiMood = "idle" | "hop" | "walk" | "worry" | "sleep" | "joy" | "drop" | "read";
export type WafiAccessory = "bell" | "sweat" | "zzz" | "spark" | "paper" | null;
export interface WafiPlace {
  x: number;
  y: number;
  size: number;
  /** الفقاعة تمتد يمينًا من البوت (r) أو يسارًا (l). */
  side: "r" | "l";
}

export const WAFI_CSS = `
.wafi{position:absolute;z-index:20;transition:left .9s cubic-bezier(.45,.05,.25,1),top .9s cubic-bezier(.45,.05,.25,1),width .6s,height .6s;pointer-events:none}
.wafi-body{position:absolute;inset:0;pointer-events:auto;cursor:pointer;background:none;border:0;padding:0;transform-origin:50% 100%;animation:wafi-bob 3.2s ease-in-out infinite}
.wafi-body:focus-visible{outline:3px solid #9ED3F6;outline-offset:4px;border-radius:50%}
.wafi-body img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 8px 10px rgba(30,90,150,.18));transition:filter .4s}
.wafi-shadow{position:absolute;bottom:-6px;left:18%;right:18%;height:10px;border-radius:50%;background:rgba(30,70,120,.13);animation:wafi-shad 3.2s ease-in-out infinite}
@keyframes wafi-bob{50%{transform:translateY(-5px) scale(1.01,.99)}}
@keyframes wafi-shad{50%{transform:scaleX(.85);opacity:.7}}
.wafi.m-walk .wafi-body{animation:wafi-walk .3s ease-in-out infinite}
@keyframes wafi-walk{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(7deg) translateY(-8px)}}
.wafi.m-hop .wafi-body{animation:wafi-hop .7s cubic-bezier(.3,1.6,.5,1)}
@keyframes wafi-hop{0%{transform:scale(1.1,.85)}35%{transform:translateY(-30px) scale(.94,1.08)}70%{transform:scale(1.08,.9)}100%{transform:none}}
.wafi.m-worry .wafi-body{animation:wafi-worry 1.6s ease-in-out infinite}
@keyframes wafi-worry{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(-2deg) translateX(-2px)}}
.wafi.m-sleep .wafi-body{animation:wafi-sleep 3.6s ease-in-out infinite}
.wafi.m-sleep img{filter:saturate(.6) drop-shadow(0 6px 8px rgba(30,90,150,.12))}
@keyframes wafi-sleep{0%,100%{transform:rotate(8deg) scale(1,.96)}50%{transform:rotate(8deg) scale(1.03,1)}}
.wafi.m-joy .wafi-body{animation:wafi-joy .55s ease-in-out 3}
@keyframes wafi-joy{40%{transform:translateY(-26px) rotate(-10deg)}70%{transform:translateY(-8px) rotate(8deg)}}
.wafi.m-drop .wafi-body{animation:wafi-drop .9s cubic-bezier(.3,1.5,.5,1)}
@keyframes wafi-drop{0%{transform:translateY(-140px);opacity:0}60%{transform:translateY(6px) scale(1.06,.92);opacity:1}100%{transform:none}}
.wafi.m-read .wafi-body{animation:wafi-read 1.2s ease-in-out infinite}
@keyframes wafi-read{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg) translateY(-3px)}}
.wafi-acc{position:absolute;pointer-events:none}
.wafi-bell{top:-14px;left:-8px;width:34px;animation:wafi-ring .5s ease-in-out infinite;transform-origin:50% 10%}
@keyframes wafi-ring{0%,100%{transform:rotate(-18deg)}50%{transform:rotate(18deg)}}
.wafi-sweat{top:14%;right:8%;width:16px;animation:wafi-sweat 1.6s ease-in infinite}
@keyframes wafi-sweat{0%{transform:translateY(0);opacity:0}20%{opacity:1}100%{transform:translateY(26px);opacity:0}}
.wafi-z{top:-18px;left:2px;font-weight:700;color:#1E9BE6;font-size:18px}
.wafi-z i{position:absolute;font-style:normal;opacity:0;animation:wafi-zz 2.4s linear infinite}
.wafi-z i:nth-child(2){animation-delay:.8s;font-size:14px}.wafi-z i:nth-child(3){animation-delay:1.6s;font-size:11px}
@keyframes wafi-zz{0%{transform:translate(0,0);opacity:0}20%{opacity:1}100%{transform:translate(-22px,-34px);opacity:0}}
.wafi-spark{inset:-30px}
.wafi-spark i{position:absolute;left:50%;top:50%;width:9px;height:9px;border-radius:2px;opacity:0;animation:wafi-burst 1s ease-out forwards}
@keyframes wafi-burst{0%{transform:translate(-50%,-50%) scale(.4);opacity:1}100%{transform:translate(calc(-50% + var(--x)),calc(-50% + var(--y))) rotate(200deg);opacity:0}}
.wafi-paper{top:-6px;left:-18px;width:34px;animation:wafi-paper .9s ease}
@keyframes wafi-paper{0%{transform:translate(-30px,20px) scale(.5) rotate(-30deg)}100%{transform:none}}
.wafi-bubble{position:absolute;bottom:calc(100% + 10px);width:max-content;max-width:280px;background:#fff;border-radius:16px;padding:10px 14px;font-size:14px;line-height:1.6;color:#1B2B3A;box-shadow:0 8px 26px rgba(25,70,120,.16);pointer-events:auto;animation:wafi-pop .3s ease}
.wafi-bubble::after{content:"";position:absolute;top:100%;border:8px solid transparent;border-top-color:#fff}
.wafi-bubble.r{left:20px}.wafi-bubble.r::after{left:22px}
.wafi-bubble.l{right:6px}.wafi-bubble.l::after{right:22px}
@keyframes wafi-pop{from{opacity:0;transform:translateY(8px) scale(.96)}to{opacity:1;transform:none}}
.promise-row-new{animation:promise-new 1.6s ease}
@keyframes promise-new{0%{opacity:0;transform:translateY(-8px)}30%{opacity:1;transform:none;background:#EEF7FE}100%{background:transparent}}
@media(prefers-reduced-motion:reduce){.wafi,.wafi *,.promise-row-new{animation:none!important;transition-duration:.01s!important}}
`;

const SPARK_COLORS = ["#1E9BE6", "#4CBCFD", "#FFC44D", "#5FD39A"];

export function WafiBot(props: {
  place: WafiPlace | null;
  mood: WafiMood;
  accessory: WafiAccessory;
  bubble: ReactNode | null;
  /** يتغير مع كل حدث جديد حتى تُعاد الحركة نفسها. */
  pulse: number;
  onClick: () => void;
}) {
  const { place, mood, accessory, bubble, pulse, onClick } = props;
  const ref = useRef<HTMLDivElement>(null);

  // إعادة تشغيل حركة لمرة واحدة (hop/joy/drop) عند تكرار الحدث نفسه.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove(`m-${mood}`);
    void el.offsetWidth;
    el.classList.add(`m-${mood}`);
  }, [pulse, mood]);

  if (!place) return null;
  return (
    <div
      ref={ref}
      className={`wafi m-${mood}`}
      style={{ left: place.x, top: place.y, width: place.size, height: place.size }}
      aria-live="polite"
    >
      <div className="wafi-shadow" />
      <button type="button" className="wafi-body" onClick={onClick} aria-label={`${PROMISE_BOT.name}، بوت سجل الوعود`}>
        <img src={PROMISE_BOT.image} alt="" draggable={false} />
      </button>
      {accessory === "bell" && (
        <svg className="wafi-acc wafi-bell" viewBox="0 0 24 24" fill="#FFC44D" stroke="#B7791F" strokeWidth="1.4" aria-hidden="true">
          <path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z" />
          <path d="M10 20a2 2 0 0 0 4 0" fill="none" />
        </svg>
      )}
      {accessory === "sweat" && (
        <svg className="wafi-acc wafi-sweat" viewBox="0 0 10 14" aria-hidden="true">
          <path d="M5 0C5 0 0 7 0 9.5a5 5 0 0 0 10 0C10 7 5 0 5 0z" fill="#8ED0FA" />
        </svg>
      )}
      {accessory === "zzz" && (
        <div className="wafi-acc wafi-z" aria-hidden="true">
          <i>z</i>
          <i>z</i>
          <i>z</i>
        </div>
      )}
      {accessory === "paper" && (
        <svg className="wafi-acc wafi-paper" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="2" width="16" height="20" rx="3" fill="#fff" stroke="#1E9BE6" strokeWidth="1.5" />
          <path d="M8 8h8M8 12h8M8 16h5" stroke="#1E9BE6" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      )}
      {accessory === "spark" && (
        <div className="wafi-acc wafi-spark" key={pulse} aria-hidden="true">
          {Array.from({ length: 16 }, (_, i) => {
            const a = (i / 16) * Math.PI * 2;
            const r = 60 + ((i * 37) % 30);
            return (
              <i
                key={i}
                style={{ ["--x" as string]: `${Math.cos(a) * r}px`, ["--y" as string]: `${Math.sin(a) * r}px`, background: SPARK_COLORS[i % 4] }}
              />
            );
          })}
        </div>
      )}
      {bubble && (
        <div className={`wafi-bubble ${place.side}`} key={pulse} role="status">
          {bubble}
        </div>
      )}
    </div>
  );
}
