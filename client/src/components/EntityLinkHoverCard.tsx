import { useEffect, useMemo, useState, type RefObject } from "react";
import { entityPath } from "@shared/entityPages";
import { useEntityLinkRules } from "@/hooks/useEntityLinkRules";

type Card = { href: string; name: string; role: string | null; top: number; left: number };

/**
 * بطاقة صغيرة تظهر عند المرور على اسم مربوط في متن الخبر (a.entity-link):
 * الاسم والمنصب ودعوة لفتح الصفحة. على الجوال لا تظهر، والضغط يفتح الصفحة مباشرة.
 */
export function EntityLinkHoverCard({ containerRef }: { containerRef: RefObject<HTMLElement> }) {
  const { inputs } = useEntityLinkRules();
  const byHref = useMemo(() => new Map(inputs.map((i) => [entityPath(i.slug), i])), [inputs]);
  const [card, setCard] = useState<Card | null>(null);

  useEffect(() => {
    const root = containerRef.current;
    if (!root || !byHref.size || !window.matchMedia("(hover: hover)").matches) return;
    let hideTimer: number | undefined;
    const show = (ev: Event) => {
      const a = (ev.target as HTMLElement | null)?.closest?.("a.entity-link") as HTMLAnchorElement | null;
      if (!a) return;
      const info = byHref.get(a.getAttribute("href") || "");
      if (!info?.name) return;
      window.clearTimeout(hideTimer);
      const r = a.getBoundingClientRect();
      setCard({ href: a.getAttribute("href") || "", name: info.name, role: info.role || null, top: r.bottom + window.scrollY + 8, left: Math.max(12, Math.min(r.right + window.scrollX - 260, window.innerWidth - 272)) });
    };
    const hide = (ev: Event) => {
      if (!(ev.target as HTMLElement | null)?.closest?.("a.entity-link")) return;
      hideTimer = window.setTimeout(() => setCard(null), 250);
    };
    root.addEventListener("mouseover", show);
    root.addEventListener("focusin", show);
    root.addEventListener("mouseout", hide);
    root.addEventListener("focusout", hide);
    return () => {
      window.clearTimeout(hideTimer);
      root.removeEventListener("mouseover", show);
      root.removeEventListener("focusin", show);
      root.removeEventListener("mouseout", hide);
      root.removeEventListener("focusout", hide);
    };
  }, [containerRef, byHref]);

  if (!card) return null;
  return (
    <a
      href={card.href}
      className="entity-hover-card"
      style={{ top: card.top, left: card.left }}
      onMouseEnter={() => setCard(card)}
      onMouseLeave={() => setCard(null)}
      dir="rtl"
    >
      <b>{card.name}</b>
      {card.role ? <span>{card.role}</span> : null}
      <em>افتح الصفحة ←</em>
    </a>
  );
}
