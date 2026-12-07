/**
 * «حِبر» بوت محرر الأخبار (Zip من Flufs). يقف على حافة الحقل الذي يتكلم عنه،
 * ويخفت أثناء الكتابة في نص الخبر، ولا يمنع النشر أبدًا.
 * يُسحب باليد إلى أي مكان فيبقى هناك، ورابط في فقاعته يعيده للتنقل بين الحقول.
 * الموضع مطلق داخل الحاوية (position: relative). الحركات CSS فقط وتتوقف مع «تقليل الحركة».
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { EDITOR_BOT } from "@shared/editorUiFlags";

export type HibrMood = "idle" | "hop" | "worry" | "joy" | "read";

export interface HibrAction {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

export interface HibrScene {
  /** يتغير مع كل حالة جديدة حتى تُعاد الحركة. */
  key: string;
  /** id العنصر الذي يقف عليه البوت. */
  targetId: string;
  text: string;
  actions?: HibrAction[];
  mood?: HibrMood;
  celebrate?: boolean;
}

// المفتاح الجديد يعيد إظهار «حِبر» مرة واحدة لمن أخفاه قبل إطلاق شكل النموذج.
const HIDE_NAME = "sabq-hibr-hidden-v2";

export const HIBR_CSS = `
.hibr{position:fixed;z-index:40;transition:left .35s cubic-bezier(.45,.05,.25,1),top .35s cubic-bezier(.45,.05,.25,1),bottom .35s cubic-bezier(.45,.05,.25,1),opacity .35s,transform .35s;pointer-events:none}
.hibr.dragging{transition:none}
.hibr-body{position:absolute;inset:0;pointer-events:auto;cursor:grab;touch-action:none;background:none;border:0;padding:0;transform-origin:50% 100%;animation:hibr-bob 3.2s ease-in-out infinite}
.hibr.dragging .hibr-body{cursor:grabbing;animation:none;transform:scale(1.08)}
.hibr-body:focus-visible{outline:3px solid #9ED3F6;outline-offset:4px;border-radius:50%}
.hibr-body img{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 8px 10px rgba(30,90,150,.18));user-select:none;-webkit-user-drag:none}
.hibr-shadow{position:absolute;bottom:-6px;left:18%;right:18%;height:9px;border-radius:50%;background:rgba(30,70,120,.13);animation:hibr-shad 3.2s ease-in-out infinite}
@keyframes hibr-bob{50%{transform:translateY(-5px) scale(1.01,.99)}}
@keyframes hibr-shad{50%{transform:scaleX(.85);opacity:.7}}
.hibr.m-hop .hibr-body{animation:hibr-hop .7s cubic-bezier(.3,1.6,.5,1)}
@keyframes hibr-hop{0%{transform:scale(1.1,.85)}35%{transform:translateY(-26px) scale(.94,1.08)}70%{transform:scale(1.08,.9)}100%{transform:none}}
.hibr.m-worry .hibr-body{animation:hibr-worry 1.6s ease-in-out infinite}
@keyframes hibr-worry{0%,100%{transform:rotate(-6deg)}50%{transform:rotate(-2deg) translateX(-2px)}}
.hibr.m-joy .hibr-body{animation:hibr-joy .55s ease-in-out 3}
@keyframes hibr-joy{40%{transform:translateY(-24px) rotate(-10deg)}70%{transform:translateY(-8px) rotate(8deg)}}
.hibr.m-read .hibr-body{animation:hibr-read 1.2s ease-in-out infinite}
@keyframes hibr-read{0%,100%{transform:rotate(-3deg)}50%{transform:rotate(3deg) translateY(-3px)}}
.hibr.quiet{opacity:.45;transform:scale(.72);transform-origin:50% 100%}
.hibr.quiet:hover{opacity:.9}
.hibr-badge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:#1E9BE6;color:#fff;font-size:11px;font-weight:700;line-height:20px;text-align:center;pointer-events:none;font-variant-numeric:tabular-nums}
.hibr-spark{position:absolute;inset:-30px;pointer-events:none}
.hibr-spark i{position:absolute;left:50%;top:50%;width:8px;height:8px;border-radius:2px;opacity:0;animation:hibr-burst 1s ease-out forwards}
@keyframes hibr-burst{0%{transform:translate(-50%,-50%) scale(.4);opacity:1}100%{transform:translate(calc(-50% + var(--x)),calc(-50% + var(--y))) rotate(200deg);opacity:0}}
.hibr-bubble{position:absolute;bottom:calc(100% + 12px);width:max-content;max-width:min(300px,78vw);background:#fff;border:1px solid #D7E6F4;border-radius:16px;padding:11px 14px;font-size:13.5px;line-height:1.65;color:#1B2B3A;box-shadow:0 10px 28px rgba(25,70,120,.16);pointer-events:auto;animation:hibr-pop .25s ease;text-align:right}
.hibr-bubble::after{content:"";position:absolute;top:100%;border:8px solid transparent;border-top-color:#fff}
.hibr-bubble.r{left:0}.hibr-bubble.r::after{left:18px}
.hibr-bubble.l{right:0}.hibr-bubble.l::after{right:18px}
.hibr-bubble.down{bottom:auto;top:calc(100% + 12px)}
.hibr-bubble.down::after{top:auto;bottom:100%;border-top-color:transparent;border-bottom-color:#fff}
.hibr-name{display:block;font-size:11px;font-weight:700;color:#1E9BE6;margin-bottom:2px}
.hibr-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.hibr-acts button{border-radius:999px;border:1px solid #CFE3F5;background:#fff;color:#1474B8;font-size:12px;font-weight:600;padding:4px 12px;cursor:pointer}
.hibr-acts button.p{background:#1E9BE6;border-color:#1E9BE6;color:#fff}
.hibr-links{display:flex;flex-wrap:wrap;gap:12px;margin-top:6px}
.hibr-links button{background:none;border:0;padding:0;font-size:11.5px;color:#5B7186;text-decoration:underline;cursor:pointer}
@keyframes hibr-pop{from{opacity:0;transform:translateY(8px) scale(.96)}to{opacity:1;transform:none}}
.hibr-publish-glow{box-shadow:0 0 0 0 rgba(30,155,230,.55);animation:hibr-glow 1.8s ease-out infinite}
@keyframes hibr-glow{0%{box-shadow:0 0 0 0 rgba(30,155,230,.5)}100%{box-shadow:0 0 0 12px rgba(30,155,230,0)}}
@media(prefers-reduced-motion:reduce){.hibr,.hibr *,.hibr-publish-glow{animation:none!important;transition-duration:.01s!important}}
`;

const SPARK_COLORS = ["#1E9BE6", "#4CBCFD", "#FFC44D", "#5FD39A"];

interface Place {
  x: number;
  y: number;
  side: "r" | "l";
}

function readHidden(): boolean {
  try {
    return window.localStorage.getItem(HIDE_NAME) === "1";
  } catch {
    return false;
  }
}

export function useHibrHidden() {
  const [hidden, setHiddenState] = useState<boolean>(() => readHidden());
  const setHidden = useCallback((next: boolean) => {
    setHiddenState(next);
    try {
      window.localStorage.setItem(HIDE_NAME, next ? "1" : "0");
    } catch {
      /* تجاهل */
    }
  }, []);
  return { hidden, setHidden };
}

export function HibrBot(props: {
  containerRef?: RefObject<HTMLElement>;
  scene: HibrScene | null;
  /** عدد الملاحظات المنتظرة (يظهر رقمًا على البوت وهو صامت). */
  pending: number;
  onHide: () => void;
}) {
  const { scene, pending, onHide } = props;
  const rootRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [parked, setParked] = useState<{ x: number; y: number } | null>(null);
  const [typing, setTyping] = useState(false);
  const [peek, setPeek] = useState(false);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; ox: number; oy: number; moved: boolean } | null>(null);
  const justDraggedRef = useRef(false);
  const [narrow, setNarrow] = useState(false);
  const size = narrow ? 48 : 58;

  // الصمت أثناء الكتابة في نص الخبر.
  useEffect(() => {
    const isBody = (el: EventTarget | null) =>
      el instanceof HTMLElement && Boolean(el.closest(".ProseMirror"));
    const onIn = (e: FocusEvent) => {
      if (isBody(e.target)) {
        setTyping(true);
        setPeek(false);
      }
    };
    const onOut = (e: FocusEvent) => {
      if (isBody(e.target) && !isBody(e.relatedTarget)) setTyping(false);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
    };
  }, []);

  const measure = useCallback(() => {
    const vw = window.innerWidth;
    // على Safari الجوال الارتفاع المرئي الفعلي أصدق من innerHeight (الشريط السفلي ولوحة المفاتيح).
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const isNarrow = vw < 640;
    setNarrow(isNarrow);
    const s = isNarrow ? 48 : 58;
    // نثبت «حِبر» في الركن السفلي الأيسر الهادئ للشاشة حتى لا يغطي الشريط العلوي أو حقول الكتابة.
    const x = isNarrow ? 14 : 22;
    let bottomEdge = vh;
    // على الجوال والآيباد يوجد شريط حفظ ونشر ثابت في الأسفل: يقف «حِبر» فوقه لا تحته.
    const bar = document.querySelector<HTMLElement>('[data-testid="editor-mobile-action-bar"]');
    // العنصر الثابت ليس له offsetParent، فنتحقق من ظهوره بأبعاده.
    if (bar && bar.getClientRects().length > 0) {
      const top = bar.getBoundingClientRect().top;
      if (top > 0 && top < bottomEdge) bottomEdge = top;
    }
    const y = Math.max(80, bottomEdge - s - (isNarrow ? 14 : 20));
    const side: "r" | "l" = x + 310 > vw ? "l" : "r";
    setPlace((prev) => (prev && prev.x === x && prev.y === y && prev.side === side ? prev : { x, y, side }));
  }, []);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    window.addEventListener("resize", measure);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", measure);
    // الشريط السفلي قد يُرسم بعد «حِبر» بلحظة، فنعيد القياس مرة بعد التحميل.
    const t = window.setTimeout(measure, 600);
    return () => {
      window.removeEventListener("resize", measure);
      vv?.removeEventListener("resize", measure);
      window.clearTimeout(t);
    };
  }, [measure]);

  // حالة جديدة تطوي الفقاعة على الجوال من جديد.
  useEffect(() => {
    setPeek(false);
  }, [scene?.key]);

  // حركة لمرة واحدة عند كل حالة جديدة.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || !scene) return;
    const mood = scene.mood ?? "hop";
    el.classList.remove(`m-${mood}`);
    void el.offsetWidth;
    el.classList.add(`m-${mood}`);
  }, [scene?.key, scene?.mood]);

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    const cur = parked ?? place;
    if (!cur) return;
    dragRef.current = { startX: e.clientX, startY: e.clientY, ox: cur.x, oy: cur.y, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    setDragging(true);
    const x = Math.max(8, Math.min(d.ox + dx, window.innerWidth - size - 8));
    const y = Math.max(72, Math.min(d.oy + dy, window.innerHeight - size - 8));
    setParked({ x, y });
  };
  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d?.moved) {
      justDraggedRef.current = true;
      window.setTimeout(() => {
        justDraggedRef.current = false;
      }, 50);
    }
    setDragging(false);
  };

  if (!scene) return null;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const base = parked
    ? { x: parked.x, y: parked.y, side: (parked.x + 310 > vw ? "l" : "r") as "r" | "l" }
    : place;
  if (!base) return null;

  const quiet = typing && !peek;
  // تبدأ الفقاعة مطوية بهدوء حتى لا تغطي أي حقل في العمود الجانبي، والنقر على «حِبر» يفتحها فورًا.
  const folded = !peek;
  const showBubble = !quiet && !folded && dismissed !== scene.key && !dragging;

  return (
    <div
      ref={rootRef}
      className={`hibr m-${scene.mood ?? "hop"}${quiet ? " quiet" : ""}${dragging ? " dragging" : ""}`}
      style={{ left: base.x, top: base.y, width: size, height: size }}
      data-testid="hibr-bot"
    >
      <div className="hibr-shadow" />
      <button
        type="button"
        className="hibr-body"
        aria-label={`${EDITOR_BOT.name}، مساعد المحرر. اسحبه لتغيير مكانه`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onClick={() => {
          if (justDraggedRef.current) return;
          setPeek((v) => !v);
          setDismissed(null);
        }}
      >
        <img src={EDITOR_BOT.image} alt="" draggable={false} />
      </button>
      {(quiet || folded) && pending > 0 && <span className="hibr-badge">{pending}</span>}
      {scene.celebrate && !quiet && (
        <div className="hibr-spark" key={scene.key} aria-hidden="true">
          {Array.from({ length: 14 }, (_, i) => {
            const a = (i / 14) * Math.PI * 2;
            const r = 54 + ((i * 37) % 28);
            return (
              <i
                key={i}
                style={{
                  ["--x" as string]: `${Math.cos(a) * r}px`,
                  ["--y" as string]: `${Math.sin(a) * r}px`,
                  background: SPARK_COLORS[i % 4],
                }}
              />
            );
          })}
        </div>
      )}
      {showBubble && (
        <div
          className={`hibr-bubble ${base.side}${base.y < 180 ? " down" : ""}`}
          key={scene.key}
          role="status"
          aria-live="polite"
        >
          <span className="hibr-name">{EDITOR_BOT.name}</span>
          <span>{scene.text}</span>
          {scene.actions && scene.actions.length > 0 && (
            <div className="hibr-acts">
              {scene.actions.map((a) => (
                <button key={a.label} type="button" className={a.primary ? "p" : undefined} onClick={a.onClick}>
                  {a.label}
                </button>
              ))}
            </div>
          )}
          <div className="hibr-links">
            <button type="button" onClick={() => setDismissed(scene.key)}>
              لاحقًا
            </button>
            {parked && (
              <button type="button" onClick={() => setParked(null)} data-testid="hibr-unpark">
                رجّعه للزاوية
              </button>
            )}
            <button type="button" onClick={onHide}>
              إخفاء {EDITOR_BOT.name}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
