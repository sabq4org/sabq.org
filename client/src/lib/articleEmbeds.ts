import DOMPurify from "isomorphic-dompurify";
import { useEffect } from "react";
import {
  clampInteractiveHeight,
  isAllowedArticleIframeSrc,
  normalizeInteractiveUrl,
} from "@shared/interactiveEmbed";

/** سمات كتلة «محتوى تفاعلي» التي تضاف إلى ADD_ATTR في صفحات العرض. */
export const INTERACTIVE_EMBED_ATTRS = ["data-interactive-embed", "data-height", "title"];

/**
 * خطاف DOMPurify: يحذف أي iframe مصدره ليس مشغل فيديو مسموحًا (يوتيوب/ديلي موشن/فيميو)
 * أو صفحة sabq.org/interactive. السماح بوسم iframe في صفحات العرض كان يقبل أي
 * مصدر؛ هذا الخطاف يجعل السماح محصورًا بالمصادر المعروفة.
 *
 * إطارات الصفحات التفاعلية تُعاد إلى مسار نسبي (`/interactive/...`) فتبقى من الأصل
 * نفسه في الإنتاج ومعاينات Pages، ويُضبط ارتفاعها الأولي من data-height.
 */
function guardIframe(node: Element): void {
  if (node.nodeName !== "IFRAME") return;
  const src = node.getAttribute("src");
  if (!isAllowedArticleIframeSrc(src)) {
    node.parentNode?.removeChild(node);
    return;
  }
  const interactivePath = normalizeInteractiveUrl(src);
  if (!interactivePath) return;
  node.setAttribute("src", interactivePath);
  node.setAttribute("loading", "lazy");
  node.removeAttribute("srcdoc");
  const holder = node.parentElement?.closest("[data-interactive-embed]");
  const height = clampInteractiveHeight(holder?.getAttribute("data-height") ?? node.getAttribute("height"));
  node.setAttribute("style", `width: 100%; height: ${height}px; border: 0; display: block;`);
}

/**
 * DOMPurify.sanitize مع حارس الإطارات. الخطاف يُضاف ويُزال حول النداء المتزامن نفسه
 * فلا يمس استدعاءات DOMPurify الأخرى في التطبيق.
 */
export function sanitizeArticleBodyHtml(html: string, config: Record<string, unknown>): string {
  if (!html) return "";
  const hook = (node: Element) => guardIframe(node);
  DOMPurify.addHook("afterSanitizeAttributes", hook as any);
  try {
    return String(DOMPurify.sanitize(html, config as any));
  } finally {
    DOMPurify.removeHook("afterSanitizeAttributes", hook as any);
  }
}

/** تحقق رسالة الارتفاع: من الأصل نفسه، ورقم موجب. */
export function readEmbedHeightMessage(
  event: Pick<MessageEvent, "origin" | "data">,
  expectedOrigin: string,
): number | null {
  if (!event || event.origin !== expectedOrigin) return null;
  const data = event.data as { sabqEmbedHeight?: unknown } | null;
  if (!data || typeof data !== "object") return null;
  const raw = data.sabqEmbedHeight;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return null;
  return clampInteractiveHeight(raw);
}

/**
 * يضبط ارتفاع إطارات المحتوى التفاعلي على ارتفاع الصفحة المضمّنة (رسالة
 * `parent.postMessage({ sabqEmbedHeight })`)، فلا يظهر تمرير داخلي.
 * يقبل الرسالة فقط إن كان أصلها أصل الموقع نفسه، ويطبقها على الإطار الذي أرسلها.
 */
export function useInteractiveEmbedHeights(): void {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onMessage = (event: MessageEvent) => {
      const height = readEmbedHeightMessage(event, window.location.origin);
      if (height == null || !event.source) return;
      const frames = document.querySelectorAll<HTMLIFrameElement>("[data-interactive-embed] iframe");
      for (const frame of Array.from(frames)) {
        if (frame.contentWindow === event.source) {
          frame.style.height = `${height}px`;
          break;
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
}
