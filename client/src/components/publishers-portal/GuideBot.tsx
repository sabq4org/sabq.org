/**
 * البوت المرشد في بوابة الناشرين (تصور 2026-12-15).
 * يقف في بطاقة الصفحة، ثم يمشي إلى العنصر الذي يتكلم عنه ويضع زر الفعل بجانبه.
 * الأهداف عناصر تحمل data-pp-target داخل الصفحة. الحركة CSS فقط وتتوقف مع «تقليل الحركة».
 * يقول نصيحته الأولى وحده مرة في الجلسة لكل صفحة، وبعدها بالضغط عليه.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

export type PortalBotKey = "sanad" | "hibr" | "atlas" | "bea" | "rahhal" | "midad";

export const PORTAL_BOTS: Record<PortalBotKey, { name: string; img: string }> = {
  sanad: { name: "سَنَد", img: "/desk-assets/mascots/scout.webp" },
  hibr: { name: "حِبر", img: "/desk-assets/mascots/zip.webp" },
  atlas: { name: "أطلس", img: "/desk-assets/mascots/atlas.webp" },
  bea: { name: "محاسب سبق", img: "/desk-assets/mascots/bea.webp" },
  // مرشدا صفحتي المراسلين وكتّاب الرأي (نفس بوتَي صفحتي التسجيل)
  rahhal: { name: "رحّال", img: "/desk-assets/mascots/nugget.webp" },
  midad: { name: "مِداد", img: "/desk-assets/mascots/romy.webp" },
};

export interface PortalTip {
  say: ReactNode;
  /** قيمة data-pp-target للعنصر الذي يمشي إليه البوت. */
  target?: string;
  action?: { label: string; run: () => void };
  /** يبقى في البطاقة ويتكلم من مكانه. */
  home?: boolean;
}

interface Props {
  bot: PortalBotKey;
  tips: PortalTip[];
  pageRef: RefObject<HTMLDivElement>;
  /** مفتاح الصفحة لتذكّر أن البوت تكلم فيها هذه الجلسة. */
  pageKey: string;
}

type Rect = { x: number; y: number; w: number; h: number };
type BubbleState = { show: boolean; cls: string; style: React.CSSProperties; tip: PortalTip | null };

const SEEN_PREFIX = "sabq-pp-bot-said:";

export function GuideBot({ bot, tips, pageRef, pageKey }: Props) {
  const meta = PORTAL_BOTS[bot];
  const [pos, setPos] = useState<{ left: number; top: number; size: number } | null>(null);
  const [mood, setMood] = useState("drop");
  const [bubble, setBubble] = useState<BubbleState>({ show: false, cls: "", style: {}, tip: null });
  const state = useRef({ index: 0, at: null as HTMLElement | null, home: false, below: false });
  const tipsRef = useRef(tips);
  tipsRef.current = tips;
  const timers = useRef<number[]>([]);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  const page = () => pageRef.current;
  const dock = () => page()?.querySelector<HTMLElement>("[data-pp-dock]") ?? null;
  const isPhone = () => (page()?.clientWidth ?? 1000) < 700;
  const rel = (el: Element): Rect => {
    const p = page()!.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: r.left - p.left, y: r.top - p.top, w: r.width, h: r.height };
  };
  const homeSize = () => {
    const d = dock();
    if (isPhone()) return 66;
    return d?.closest(".pp-hero")?.classList.contains("compact") ? 84 : 116;
  };

  const clearLit = () => page()?.querySelectorAll(".lit").forEach((el) => el.classList.remove("lit"));

  const placeHome = useCallback(() => {
    const d = dock();
    if (!page() || !d) return;
    const r = rel(d);
    const s = homeSize();
    setPos({ left: r.x + r.w - s, top: r.y + r.h - s, size: s });
    state.current.at = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bubbleFor = (p: { left: number; top: number; size: number }): Pick<BubbleState, "cls" | "style"> => {
    const pg = page()!;
    const hero = dock()?.closest(".pp-hero");
    const h = hero ? rel(hero) : { x: 0, y: 0, w: pg.clientWidth, h: 0 };
    const pw = pg.clientWidth;
    if (isPhone()) {
      return { cls: "d", style: { top: h.y + h.h - 6, left: 0, right: 0 } };
    }
    if (state.current.home) {
      return { cls: "r", style: { top: h.y + 14, left: h.x + 18, maxWidth: 360 } };
    }
    if (state.current.at && state.current.below) {
      return { cls: "d dl", style: { left: Math.max(8, p.left - 10), top: p.top + p.size + 8, maxWidth: 340 } };
    }
    if (state.current.at) {
      return { cls: "u", style: { left: Math.max(8, p.left - 10), bottom: pg.clientHeight - p.top + 6, maxWidth: 340 } };
    }
    const bw = Math.min(330, p.left - 20);
    if (bw > 200) return { cls: "r", style: { right: pw - p.left + 12, top: p.top + 4, maxWidth: bw } };
    return { cls: "l", style: { left: p.left + p.size + 12, top: p.top + 4, maxWidth: Math.min(330, pw - p.left - p.size - 30) } };
  };

  const say = useCallback((i: number, move = true) => {
    const list = tipsRef.current;
    const pg = page();
    if (!list.length || !pg) return;
    const tip = list[((i % list.length) + list.length) % list.length];
    clearLit();
    setBubble((b) => ({ ...b, show: false }));
    const target = tip.target ? pg.querySelector<HTMLElement>(`[data-pp-target="${tip.target}"]`) : null;
    state.current.home = Boolean(tip.home) || !target;

    const show = (p: { left: number; top: number; size: number }) => {
      setMood("");
      setBubble({ show: true, tip, ...bubbleFor(p) });
      if (target) target.classList.add("lit");
    };

    const d = dock();
    if (move && target && !isPhone() && !state.current.home && d) {
      const hero = d.closest(".pp-hero");
      const hr = hero ? rel(hero) : { x: 0, y: 0, w: 0, h: 0 };
      const tr = rel(target);
      if (hero?.classList.contains("compact") && tr.y - 72 - 130 < hr.y + hr.h) state.current.home = true;
    }

    if (move && target && !isPhone() && !state.current.home) {
      const r = rel(target);
      const s = Math.min(homeSize(), 72);
      const hero = dock()?.closest(".pp-hero");
      const hb = hero ? rel(hero) : { y: 0, h: 0 };
      state.current.below = r.y - s - 130 < hb.y + hb.h;
      const p = { left: Math.max(2, r.x - s * 0.5), top: state.current.below ? r.y + r.h - 10 : Math.max(4, r.y - s + 8), size: s };
      state.current.at = target;
      setPos(p);
      setMood("walk");
      later(() => show(p), 950);
      return;
    }
    if (state.current.home && state.current.at) placeHome();
    const r = dock() ? rel(dock()!) : { x: 0, y: 0, w: 0, h: 0 };
    const s = homeSize();
    const p = { left: r.x + r.w - s, top: r.y + r.h - s, size: s };
    if (move && target && isPhone()) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
      setMood("look");
    }
    show(p);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeHome]);

  const goHome = (m: string) => {
    setBubble((b) => ({ ...b, show: false }));
    clearLit();
    setMood(m);
    placeHome();
    later(() => setMood(""), 900);
  };

  useEffect(() => {
    placeHome();
    later(placeHome, 560);
    const onResize = () => {
      if (state.current.at) goHome("");
      else placeHome();
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      timers.current.forEach((t) => window.clearTimeout(t));
      timers.current = [];
      clearLit();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bot, pageKey]);

  // النصيحة الأولى وحدها، مرة في الجلسة لكل صفحة، بعد وصول البيانات.
  const hasTips = tips.length > 0;
  useEffect(() => {
    if (!hasTips) return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(SEEN_PREFIX + pageKey) === "1";
    } catch {
      /* التخزين غير متاح */
    }
    if (seen) return;
    const t = window.setTimeout(() => {
      try {
        sessionStorage.setItem(SEEN_PREFIX + pageKey, "1");
      } catch {
        /* التخزين غير متاح */
      }
      state.current.index = 0;
      say(0, true);
    }, 1500);
    return () => window.clearTimeout(t);
  }, [hasTips, pageKey, say]);

  if (!pos) return null;
  const tip = bubble.tip;
  const many = tips.length > 1;

  return (
    <>
      <div
        className={`pp-bot ${mood}`}
        style={{ left: pos.left, top: pos.top, width: pos.size, height: pos.size }}
        data-testid={`portal-bot-${bot}`}
      >
        <div className="pp-bot-sh" />
        <button
          type="button"
          className="pp-bot-b"
          aria-label={`${meta.name}، اضغط لاقتراح الخطوة التالية`}
          onClick={() => {
            if (!tipsRef.current.length) return;
            state.current.index = bubble.show ? state.current.index + 1 : state.current.index;
            say(state.current.index, true);
          }}
        >
          <img src={meta.img} alt="" draggable={false} />
        </button>
      </div>
      <div className={`pp-bub ${bubble.cls}${bubble.show ? " show" : ""}`} style={bubble.style} role="status" aria-live="polite">
        {tip ? (
          <>
            <span className="nm">{meta.name}</span>
            {tip.say}
            <div className="acts">
              {tip.action ? (
                <button
                  type="button"
                  onClick={() => {
                    tip.action!.run();
                    setMood("joy");
                    setBubble((b) => ({ ...b, show: false }));
                    later(() => {
                      clearLit();
                      placeHome();
                    }, 900);
                  }}
                >
                  {tip.action.label}
                </button>
              ) : null}
              {many ? (
                <button
                  type="button"
                  className="g"
                  onClick={() => {
                    state.current.index += 1;
                    say(state.current.index, true);
                  }}
                >
                  التالي
                </button>
              ) : null}
              <button type="button" className="g" onClick={() => goHome("walk")}>
                شكرًا
              </button>
            </div>
          </>
        ) : null}
      </div>
    </>
  );
}
