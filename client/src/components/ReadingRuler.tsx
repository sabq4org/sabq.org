import { useEffect, useState } from "react";
import { useAccessibility } from "@/contexts/AccessibilityContext";

const BAND = 64;

/**
 * «مسطرة القراءة»: dims the page above and below a band that follows the
 * pointer or finger, so the reader keeps their place in a long line of text.
 * Purely visual and never catches clicks (pointer-events: none).
 */
export function ReadingRuler() {
  const { settings } = useAccessibility();
  const [y, setY] = useState<number | null>(null);

  useEffect(() => {
    if (!settings.readingRuler) return;
    const onMove = (e: PointerEvent) => setY(e.clientY);
    const onTouch = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) setY(t.clientY);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("touchmove", onTouch, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("touchmove", onTouch);
    };
  }, [settings.readingRuler]);

  if (!settings.readingRuler) return null;
  const center = y ?? (typeof window !== "undefined" ? window.innerHeight / 3 : 240);
  const top = Math.max(0, center - BAND / 2);

  return (
    <div className="reading-ruler" aria-hidden="true" data-testid="reading-ruler">
      <div className="reading-ruler-shade" style={{ top: 0, height: top }} />
      <div className="reading-ruler-edge" style={{ top }} />
      <div className="reading-ruler-shade" style={{ top: top + BAND, bottom: 0 }} />
    </div>
  );
}
