/**
 * «إعلانات سبق»: قياس الظهور الحقيقي على الويب.
 * loaded = الإعلان في الصفحة. viewable = نصف الإعلان على الشاشة ثانية متصلة (المعيار المتعارف).
 * click = نقر. الخادم يحسب كل نوع مرة واحدة لكل قارئ في اليوم ويستبعد البوتات.
 */
import { useCallback, useEffect, useRef } from "react";
import { apiUrl } from "@/lib/queryClient";
import { VIEWABLE_MS, VIEWABLE_RATIO, type SabqAdEventType } from "@shared/sabqAds";

const sentThisPage = new Set<string>();

export function sendSabqAdEvent(adId: string, type: SabqAdEventType, category?: string | null): void {
  const key = `${adId}:${type}`;
  if (type !== "click" && sentThisPage.has(key)) return;
  sentThisPage.add(key);
  try {
    void fetch(apiUrl("/api/sabq-ads/event"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      keepalive: true,
      body: JSON.stringify({ adId, type, category: category || null }),
    }).catch(() => undefined);
  } catch {
    /* القياس لا يكسر الصفحة أبدًا */
  }
}

/** يرجع ref يوضع على عنصر الإعلان: يرسل loaded فورًا، وviewable بعد نصف ظهور لثانية متصلة. */
export function useSabqAdViewability(adId: string | null | undefined, category?: string | null) {
  const nodeRef = useRef<HTMLElement | null>(null);
  const timer = useRef<number | null>(null);
  const observer = useRef<IntersectionObserver | null>(null);

  const cleanup = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    observer.current?.disconnect();
    observer.current = null;
  }, []);

  const attach = useCallback(
    (node: HTMLElement | null) => {
      cleanup();
      nodeRef.current = node;
      if (!node || !adId) return;
      sendSabqAdEvent(adId, "loaded", category);
      if (typeof IntersectionObserver === "undefined") return;
      observer.current = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            const visible = e.isIntersecting && e.intersectionRatio >= VIEWABLE_RATIO && document.visibilityState === "visible";
            if (visible && !timer.current) {
              timer.current = window.setTimeout(() => {
                timer.current = null;
                // تبويب مخفي أثناء الثانية = لم يُرَ؛ لا نحسبه (أقل عدًّا أفضل من عدٍّ زائد).
                if (document.visibilityState !== "visible") return;
                sendSabqAdEvent(adId, "viewable", category);
                cleanup();
              }, VIEWABLE_MS);
            } else if (!visible && timer.current) {
              window.clearTimeout(timer.current);
              timer.current = null;
            }
          }
        },
        { threshold: [0, VIEWABLE_RATIO, 1] },
      );
      observer.current.observe(node);
    },
    [adId, category, cleanup],
  );

  useEffect(() => cleanup, [cleanup]);
  return attach;
}
