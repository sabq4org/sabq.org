import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useBehaviorTracking } from "@/hooks/useBehaviorTracking";
import {
  Share2,
  Copy,
  Check,
  Facebook,
  Linkedin,
  MessageCircle,
  Send,
} from "lucide-react";
import { SiX } from "react-icons/si";
import { trackShare as trackShareEvent } from "@/lib/analytics";

interface SocialShareBarProps {
  title: string;
  url: string;
  /**
   * Optional clean canonical URL used by the "Copy link" button only.
   * Platform-specific share buttons (WhatsApp/Twitter/etc) still use `url`
   * so they keep the short-link analytics + UTM tracking. When omitted,
   * the Copy button falls back to `url`.
   */
  copyUrl?: string;
  description?: string;
  articleId?: string;
  className?: string;
  layout?: "horizontal" | "vertical";
  showLabels?: boolean;
}

export function SocialShareBar({
  title,
  url,
  copyUrl,
  description = "",
  articleId,
  className = "",
  layout = "horizontal",
  showLabels = false,
}: SocialShareBarProps) {
  const [copied, setCopied] = useState(false);
  const { toast } = useToast();
  const { logBehavior } = useBehaviorTracking();

  const shareUrl = url.startsWith("http") ? url : `https://sabq.org${url}`;
  const clipboardUrl = copyUrl
    ? (copyUrl.startsWith("http") ? copyUrl : `https://sabq.org${copyUrl}`)
    : shareUrl;
  const shareText = `${title}${description ? `\n\n${description}` : ""}`;

  const trackShareBehavior = (platform: string) => {
    if (articleId) {
      logBehavior("social_share", {
        articleId,
        platform,
        url: shareUrl,
      });
    }
  };

  const recordShare = (platform: string) => {
    if (!articleId) return;
    trackShareEvent(platform, articleId);
    trackShareBehavior(platform);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(clipboardUrl);
      setCopied(true);
      recordShare("copy_link");
      toast({
        title: "تم النسخ",
        description: "تم نسخ الرابط إلى الحافظة",
      });
      setTimeout(() => setCopied(false), 2000);
    } catch (error) {
      toast({
        title: "خطأ",
        description: "فشل نسخ الرابط",
        variant: "destructive",
      });
    }
  };

  const shareLinks = {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${shareText}\n\n${shareUrl}`)}`,
    twitter: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(shareUrl)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(title)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`,
  };

  const handlePlatformShare = (platform: keyof typeof shareLinks) => {
    window.open(shareLinks[platform], "_blank", "noopener,noreferrer,width=600,height=600");
    // noopener intentionally returns null even when a window opens. This
    // measures choosing a share destination, not publication on that service.
    recordShare(platform);
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title,
          text: description,
          url: shareUrl,
        });
        recordShare("native_share");
      } catch {
        // A cancelled or failed native share is not a completed action.
      }
    }
  };

  const containerClass = layout === "vertical" 
    ? "flex flex-col gap-2" 
    : "flex flex-wrap items-center gap-2";

  const buttonSize = showLabels ? "default" : "icon";

  return (
    <div className={`${containerClass} ${className}`} dir="rtl">
      {/* WhatsApp - الأهم للسوق العربي */}
      <Button
        variant="outline"
        size={buttonSize}
        onClick={() => handlePlatformShare("whatsapp")}
        className="bg-[#25D366]/10 hover:bg-[#25D366]/20 border-[#25D366]/30 text-[#25D366] dark:text-[#25D366]"
        data-testid="button-share-whatsapp"
        title="مشاركة عبر واتساب"
        aria-label="مشاركة عبر واتساب"
      >
        <MessageCircle className="h-4 w-4" aria-hidden="true" />
        {showLabels && <span>واتساب</span>}
      </Button>

      {/* Twitter/X */}
      <Button
        variant="outline"
        size={buttonSize}
        onClick={() => handlePlatformShare("twitter")}
        className="bg-foreground/5 hover:bg-foreground/10 border-foreground/20"
        data-testid="button-share-twitter"
        title="مشاركة عبر إكس"
        aria-label="مشاركة عبر إكس"
      >
        <SiX className="h-3.5 w-3.5" aria-hidden="true" />
        {showLabels && <span>تويتر</span>}
      </Button>

      {/* Telegram */}
      <Button
        variant="outline"
        size={buttonSize}
        onClick={() => handlePlatformShare("telegram")}
        className="bg-[#0088cc]/10 hover:bg-[#0088cc]/20 border-[#0088cc]/30 text-[#0088cc] dark:text-[#0088cc]"
        data-testid="button-share-telegram"
        title="مشاركة عبر تيليجرام"
        aria-label="مشاركة عبر تيليجرام"
      >
        <Send className="h-4 w-4" aria-hidden="true" />
        {showLabels && <span>تيليجرام</span>}
      </Button>

      {/* Facebook */}
      <Button
        variant="outline"
        size={buttonSize}
        onClick={() => handlePlatformShare("facebook")}
        className="bg-[#1877F2]/10 hover:bg-[#1877F2]/20 border-[#1877F2]/30 text-[#1877F2] dark:text-[#1877F2]"
        data-testid="button-share-facebook"
        title="مشاركة عبر فيسبوك"
        aria-label="مشاركة عبر فيسبوك"
      >
        <Facebook className="h-4 w-4" aria-hidden="true" />
        {showLabels && <span>فيسبوك</span>}
      </Button>

      {/* LinkedIn */}
      <Button
        variant="outline"
        size={buttonSize}
        onClick={() => handlePlatformShare("linkedin")}
        className="bg-[#0A66C2]/10 hover:bg-[#0A66C2]/20 border-[#0A66C2]/30 text-[#0A66C2] dark:text-[#0A66C2]"
        data-testid="button-share-linkedin"
        title="مشاركة عبر لينكد إن"
        aria-label="مشاركة عبر لينكد إن"
      >
        <Linkedin className="h-4 w-4" aria-hidden="true" />
        {showLabels && <span>لينكد إن</span>}
      </Button>

      {/* Copy Link */}
      <Button
        variant="outline"
        size={buttonSize}
        onClick={handleCopyLink}
        className={copied ? "bg-success/10 border-success/30 text-success" : ""}
        data-testid="button-copy-link"
        title="نسخ الرابط"
        aria-label="نسخ الرابط"
      >
        {copied ? (
          <Check className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
        {showLabels && <span>{copied ? "تم النسخ" : "نسخ"}</span>}
      </Button>

      {/* Native Share (Mobile) */}
      {typeof navigator !== 'undefined' && 'share' in navigator && (
        <Button
          variant="outline"
          size={buttonSize}
          onClick={handleNativeShare}
          className="md:hidden"
          data-testid="button-native-share"
          title="مشاركة"
          aria-label="مشاركة"
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
          {showLabels && <span>مشاركة</span>}
        </Button>
      )}
    </div>
  );
}
