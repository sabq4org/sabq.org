import { useState, useEffect, useRef, useMemo } from "react";
import type { CSSProperties } from "react";
import { ImageOff } from "lucide-react";
import {
  normalizeImageSrc as sharedNormalizeImageSrc,
  DEFAULT_IMAGE_SIZES_ATTR,
} from "@/lib/cdnImage";
import { getOptimizedImageSrc, getOptimizedImageSrcSet, type ImageSize } from "@/lib/optimizedImageSources";

export type { ImageSize };

interface OptimizedImageProps {
  src: string;
  alt: string;
  /** Classes applied to the image element (sizing, object-fit, transitions, etc.) */
  className?: string;
  /** Classes applied only to the wrapper div (for placeholder positioning) */
  wrapperClassName?: string;
  objectPosition?: string;
  priority?: boolean;
  aspectRatio?: string;
  fallbackGradient?: string;
  webpSrc?: string;
  blurDataUrl?: string;
  threshold?: number;
  /**
   * يبدأ تنزيل الصورة فورًا عند أول رسم (loading="eager") بدل انتظار
   * IntersectionObserver — مخصّص للبطاقات فوق الطية التي ليست عنصر LCP،
   * فلا يرفع fetchpriority إلى high حتى لا يزاحم صورة الهيرو.
   */
  eager?: boolean;
  sizes?: string;
  srcSet?: string;
  style?: CSSProperties;
  fetchPriority?: "high" | "low" | "auto";
  onLoad?: () => void;
  onError?: () => void;
  width?: number;
  height?: number;
  quality?: number;
  preferSize?: ImageSize;
}

const IMAGE_WIDTHS: Record<ImageSize, number> = {
  thumbnail: 150,
  small: 400,
  medium: 800,
  large: 1200,
  original: 0
};

// Generate CSS gradient placeholder based on dominant color or fallback
// This is lightweight and doesn't require fetching any additional resources
function generateGradientPlaceholder(src: string): string {
  // Create a subtle gradient placeholder based on src hash for consistency
  if (!src) return 'linear-gradient(135deg, hsl(var(--muted)) 0%, hsl(var(--muted-foreground)/0.1) 100%)';
  
  // Simple hash for consistent color per image
  let hash = 0;
  for (let i = 0; i < src.length; i++) {
    hash = ((hash << 5) - hash) + src.charCodeAt(i);
    hash |= 0;
  }
  
  // Generate subtle gradient based on hash
  const hue = Math.abs(hash) % 360;
  const saturation = 5 + (Math.abs(hash >> 8) % 10); // Very low saturation
  const lightness = 85 + (Math.abs(hash >> 16) % 10); // High lightness
  
  return `linear-gradient(135deg, hsl(${hue} ${saturation}% ${lightness}%) 0%, hsl(${hue} ${saturation}% ${lightness - 5}%) 100%)`;
}

// CDN helpers are shared via @/lib/cdnImage so both <OptimizedImage> and the
// legacy HTML transformer use the exact same allow-list and srcset widths.
const normalizeImageSrc = sharedNormalizeImageSrc;

// Legacy: Build optimized image URL with query parameters for server-side optimization
function buildOptimizedUrl(src: string, options?: { 
  width?: number; 
  height?: number; 
  quality?: number;
  format?: 'webp' | 'avif' | 'jpeg' | 'png';
}): string {
  if (!src) return src;
  
  // Only optimize images from public-objects (our storage)
  if (!src.includes('/public-objects/')) return src;
  
  // Already has optimization params
  if (src.includes('?w=') || src.includes('&w=')) return src;
  
  const params: string[] = [];
  if (options?.width) params.push(`w=${options.width}`);
  if (options?.height) params.push(`h=${options.height}`);
  if (options?.quality) params.push(`q=${options.quality}`);
  if (options?.format) params.push(`f=${options.format}`);
  
  if (params.length === 0) return src;
  
  const separator = src.includes('?') ? '&' : '?';
  return `${src}${separator}${params.join('&')}`;
}


export function OptimizedImage({
  src,
  alt,
  className = "",
  wrapperClassName = "",
  objectPosition = "center",
  priority = false,
  aspectRatio,
  fallbackGradient = "from-primary/10 to-accent/10",
  webpSrc,
  blurDataUrl,
  threshold = 0.1,
  eager = false,
  sizes = DEFAULT_IMAGE_SIZES_ATTR,
  srcSet,
  style,
  fetchPriority = "auto",
  onLoad,
  onError,
  width,
  height,
  quality,
  preferSize,
}: OptimizedImageProps) {
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  const [isInView, setIsInView] = useState(priority || eager);
  const containerRef = useRef<HTMLDivElement>(null);

  const normalizedSrc = useMemo(() => normalizeImageSrc(src), [src]);
  
  const optimizedSrc = useMemo(() => {
    if (webpSrc) return webpSrc;
    return getOptimizedImageSrc(normalizedSrc, { width, height, quality, preferSize, aspectRatio });
  }, [normalizedSrc, webpSrc, width, height, quality, preferSize, aspectRatio]);
  
  const isTransformed = optimizedSrc !== normalizedSrc;
  
  const autoSrcSet = useMemo(() => {
    if (srcSet) return srcSet;
    if (useFallback) return '';
    // Thread the quality prop through so the responsive <source> candidates
    // match the quality used by the hero preload (<link rel=preload>). A
    // mismatch makes the browser pick a different candidate for the preload vs
    // the rendered <img>, causing a double download of the LCP image.
    return getOptimizedImageSrcSet(normalizedSrc, quality);
  }, [normalizedSrc, srcSet, useFallback, quality]);
  
  // Use provided blurDataUrl (base64) or generate lightweight CSS gradient
  const gradientPlaceholder = useMemo(() => generateGradientPlaceholder(src), [src]);
  const hasBlurDataUrl = !!blurDataUrl;
  // An img styled to fill its box ("h-full ... object-cover") sits inside this
  // wrapper div. Without a height on the wrapper, h-full resolves to auto: the
  // img keeps its natural aspect, object-cover/objectPosition do nothing, and
  // the card's overflow-hidden shows only the TOP of a portrait photo (a tall
  // skyline shot showed only sky on the home hero). Let the wrapper fill too.
  const fillsBox = /(^|\s)h-full(\s|$)/.test(className) && /(^|\s)object-cover(\s|$)/.test(className);
  const resolvedWrapperClassName = wrapperClassName || (fillsBox ? "h-full w-full" : "");

  useEffect(() => {
    if (priority || eager) {
      setIsInView(true);
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    // Check if IntersectionObserver is available
    if (!('IntersectionObserver' in window)) {
      setIsInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= threshold) {
            setIsInView(true);
            observer.disconnect();
          }
        });
      },
      {
        rootMargin: "300px", // Increased for earlier loading
        threshold: [0, threshold, 0.5, 1],
      }
    );

    observer.observe(container);

    return () => {
      observer.disconnect();
    };
  }, [priority, eager, threshold]);

  // Note: Preload removed - browser handles srcset selection automatically
  // Adding preload with fixed size causes duplicate downloads on different viewports

  const handleLoad = () => {
    setIsLoaded(true);
    onLoad?.();
  };

  const handleError = () => {
    if (!useFallback && isTransformed) {
      setUseFallback(true);
      return;
    }
    setHasError(true);
    setIsLoaded(true);
    onError?.();
  };

  if (hasError) {
    return (
      <div
        className={`relative flex items-center justify-center bg-gradient-to-br ${fallbackGradient} ${className} ${wrapperClassName}`}
        style={aspectRatio ? { aspectRatio } : undefined}
      >
        <ImageOff className="h-8 w-8 text-muted-foreground/30" aria-hidden="true" />
      </div>
    );
  }

  const imageStyles: CSSProperties = {
    ...style,
    objectPosition: style?.objectPosition ?? objectPosition,
  };

  // Build the final className for the img element. Priority (LCP / above-the-
  // fold) images paint at full opacity immediately — the opacity-0 → opacity-100
  // fade was delaying the LCP paint by (network load + a React re-render + the
  // 300ms transition), which is exactly what Cloudflare RUM was capturing on
  // the hero. Only non-priority (lazy, below-the-fold) images fade in.
  const imgClassName = priority
    ? className
    : `${className} transition-opacity duration-300 ${
        isLoaded ? "opacity-100" : "opacity-0"
      }`;

  return (
    <div 
      ref={containerRef} 
      className={`relative ${resolvedWrapperClassName}`}
      style={aspectRatio ? { aspectRatio } : undefined}
    >
      {/* Simple gradient placeholder - Safari-safe, no transforms or animations */}
      {!isLoaded && (
        <div 
          className="absolute inset-0 w-full h-full"
          style={{
            background: hasBlurDataUrl 
              ? `url(${blurDataUrl})` 
              : gradientPlaceholder,
            backgroundSize: 'cover',
            backgroundPosition: objectPosition,
            filter: hasBlurDataUrl ? 'blur(10px)' : 'none',
          }}
          aria-hidden="true"
        />
      )}
      
      {/* Main image with progressive loading */}
      {isInView && (
          // Only render the <source srcset> when the image is priority or eager.
          // When priority={false} (e.g. the hidden desktop hero on mobile or vice versa),
          // omitting <source> ensures a display:none <picture> does not eagerly evaluate
          // and download its srcset in Chromium before IntersectionObserver triggers.
          autoSrcSet && !useFallback && (priority || eager) ? (
            <picture className="contents">
              <source
                sizes={sizes}
                srcSet={autoSrcSet}
              />
              <img
                data-sabq-optimized=""
                // React creates the img before attaching it to picture. Give
                // WebKit the same candidates before it can fetch the fallback.
                sizes={sizes}
                srcSet={autoSrcSet}
                src={optimizedSrc || normalizedSrc}
                alt={alt}
                width={width}
                height={height}
                className={imgClassName}
                style={imageStyles}
                loading={priority || eager ? "eager" : "lazy"}
                {...{ fetchpriority: priority ? "high" : fetchPriority }}
                onLoad={handleLoad}
                onError={handleError}
                decoding={priority ? "sync" : "async"}
              />
            </picture>
          ) : (
            <img
              data-sabq-optimized=""
              // WebKit may start fetching as each attribute is set. Resolve
              // the slot and candidates before assigning the fallback URL.
              sizes={sizes}
              srcSet={!useFallback && autoSrcSet ? autoSrcSet : undefined}
              src={useFallback ? normalizedSrc : (optimizedSrc || normalizedSrc)}
              alt={alt}
              width={width}
              height={height}
              className={imgClassName}
              style={imageStyles}
              loading={priority || eager ? "eager" : "lazy"}
              {...{ fetchpriority: priority ? "high" : fetchPriority }}
              onLoad={handleLoad}
              onError={handleError}
              decoding={priority ? "sync" : "async"}
            />
          )
      )}
    </div>
  );
}

// Export a simpler version for quick use
export function QuickImage({ 
  src, 
  alt, 
  className = "" 
}: { 
  src: string; 
  alt: string; 
  className?: string;
}) {
  return (
    <OptimizedImage
      src={src}
      alt={alt}
      className={className}
      aspectRatio="16/9"
    />
  );
}
