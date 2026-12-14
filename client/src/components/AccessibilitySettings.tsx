import { useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Link } from "wouter";
import { CheckCircle2, CloudOff, Loader2, Smartphone, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAccessibility, type ReadingSyncState } from "@/contexts/AccessibilityContext";
import { useTheme, type ThemePreference } from "@/components/ThemeProvider";
import { useIsMobile } from "@/hooks/use-mobile";
import { FONT_SIZES, LINE_SPACINGS, SPEECH_RATES } from "@shared/readingSettings";
import { ReadingIcon } from "@/components/ReadingIcon";
import { cn } from "@/lib/utils";

type AccessibilitySettingsProps = {
  variant?: "mobile" | "desktop";
};

const FONT_NAMES: Record<(typeof FONT_SIZES)[number], string> = {
  small: "أصغر",
  normal: "عادي",
  large: "كبير",
  "x-large": "أكبر",
  "xx-large": "الأكبر",
};

const SPACING_NAMES: Record<(typeof LINE_SPACINGS)[number], string> = {
  normal: "عادي",
  comfy: "مريح",
  wide: "واسع",
};

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: "system", label: "حسب الجهاز" },
  { value: "light", label: "فاتح" },
  { value: "dark", label: "ليلي" },
];

function Pill({ selected, onClick, children, label, testId, className }: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  label?: string;
  testId?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={label}
      data-testid={testId}
      className={cn(
        "reading-pill flex-1 min-h-[44px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6FA8] focus-visible:ring-offset-2",
        selected
          ? "border-[#1E9BE6] bg-[#1E9BE6] text-white"
          : "border-border bg-background text-foreground hover:bg-[#E6F4FD] dark:hover:bg-white/5",
        className,
      )}
    >
      {children}
    </button>
  );
}

function SyncNote({ state }: { state: ReadingSyncState }) {
  if (state === "device") {
    return (
      <>
        <Smartphone className="h-5 w-5 shrink-0 text-[#0B6FA8]" aria-hidden="true" />
        <span className="flex-1">
          محفوظة على هذا الجهاز.{" "}
          <Link href="/login" className="font-semibold text-[#0B6FA8] underline-offset-2 hover:underline">سجّل دخولك</Link>{" "}
          لتنتقل معك.
        </span>
      </>
    );
  }
  if (state === "saving") {
    return (
      <>
        <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#0B6FA8]" aria-hidden="true" />
        <span className="flex-1">جارٍ الحفظ في حسابك…</span>
      </>
    );
  }
  if (state === "error") {
    return (
      <>
        <CloudOff className="h-5 w-5 shrink-0 text-[#0B6FA8]" aria-hidden="true" />
        <span className="flex-1">تعذر الحفظ في حسابك الآن، وهي محفوظة على هذا الجهاز.</span>
      </>
    );
  }
  return (
    <>
      <CheckCircle2 className="h-5 w-5 shrink-0 text-[#0B6FA8]" aria-hidden="true" />
      <span className="flex-1">محفوظة في حسابك، وتنتقل معك إلى أي متصفح تدخل منه.</span>
    </>
  );
}

export function AccessibilitySettings({ variant }: AccessibilitySettingsProps = {}) {
  const [open, setOpen] = useState(false);
  const isMobile = useIsMobile();
  const { themePreference, setTheme } = useTheme();
  const {
    settings,
    setFontSize,
    setLineSpacing,
    setSpeechRate,
    setReadingRuler,
    setHighContrast,
    setReduceMotion,
    setReadingMode,
    resetSettings,
    syncState,
    trackUsage,
  } = useAccessibility();

  const testId = variant ? `button-accessibility-settings-${variant}` : "button-accessibility-settings";

  const toggles = [
    { id: "reading-ruler", label: "مسطرة القراءة", hint: "تُبرز السطر الذي تقرؤه", checked: settings.readingRuler, set: setReadingRuler },
    { id: "reading-mode", label: "وضع القراءة", hint: "تباعد مريح وخط واضح للقراءة الطويلة", checked: settings.readingMode, set: setReadingMode },
    { id: "high-contrast", label: "تباين عالٍ", hint: "ألوان أوضح للنص والحدود", checked: settings.highContrast, set: setHighContrast },
    { id: "reduce-motion", label: "تقليل الحركة", hint: "يوقف الحركة والتمرير التلقائي", checked: settings.reduceMotion, set: setReduceMotion },
  ];

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) trackUsage("panel", "opened", variant ?? "default");
      }}
    >
      <DialogPrimitive.Trigger asChild>
        {variant === "mobile" ? (
          <Button variant="outline" className="w-full justify-start gap-2" data-testid={testId}>
            <ReadingIcon className="h-5 w-5" />
            إعدادات القراءة
          </Button>
        ) : (
          <Button variant="ghost" size="icon" className="hover-elevate active-elevate-2" data-testid={testId} aria-label="إعدادات القراءة">
            <ReadingIcon className="h-5 w-5" />
          </Button>
        )}
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={cn("fixed inset-0 z-50", isMobile ? "bg-[#1B2B3A]/20" : "bg-transparent")} />
        <DialogPrimitive.Content
          dir="rtl"
          data-testid="dialog-accessibility-settings"
          className={cn(
            "reading-panel fixed z-50 flex flex-col gap-[18px] overflow-y-auto bg-background text-foreground shadow-[0_12px_40px_rgba(27,43,58,0.16)] focus:outline-none",
            isMobile
              ? "inset-x-0 bottom-0 max-h-[88vh] rounded-t-[24px] px-[18px] pb-5 pt-2.5"
              : "left-4 top-4 bottom-4 w-[400px] rounded-[22px] px-[26px] pb-5 pt-[26px]",
          )}
        >
          {isMobile && <div aria-hidden="true" className="mx-auto h-[5px] w-10 shrink-0 rounded-full bg-[#DCE4EC]" />}
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[13px] text-muted-foreground">اجعل سبق مريحًا لك</p>
              <DialogPrimitive.Title className="mt-0.5 text-2xl font-bold">إعدادات القراءة</DialogPrimitive.Title>
              <DialogPrimitive.Description className="sr-only">
                حجم الخط وتباعد الأسطر وسرعة الاستماع وخيارات الوصول، وتُطبَّق على الصفحة فورًا
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="إغلاق"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6FA8]"
              >
                <X className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
          </div>

          <section aria-labelledby="reading-speed-label" className="flex flex-col gap-2.5">
            <h3 id="reading-speed-label" className="text-[15px] font-semibold">سرعة الاستماع</h3>
            <div className="flex gap-2" dir="ltr">
              {SPEECH_RATES.map((rate) => (
                <Pill key={rate} selected={settings.speechRate === rate} onClick={() => setSpeechRate(rate)} testId={`speech-rate-${rate}`} className="rounded-full border text-[15px]">
                  {rate}×
                </Pill>
              ))}
            </div>
          </section>

          <section aria-labelledby="reading-font-label" className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between">
              <h3 id="reading-font-label" className="text-[15px] font-semibold">حجم الخط</h3>
              <span className="text-[13px] text-muted-foreground">{FONT_NAMES[settings.fontSize]}</span>
            </div>
            <div className="flex items-center gap-2">
              {FONT_SIZES.map((size, i) => (
                <Pill
                  key={size}
                  selected={settings.fontSize === size}
                  onClick={() => setFontSize(size)}
                  label={`حجم الخط ${FONT_NAMES[size]}`}
                  testId={`font-size-${size}`}
                  className="min-h-[48px] rounded-[14px] border"
                >
                  <span style={{ fontSize: 14 + i * 3 }} aria-hidden="true">أ</span>
                </Pill>
              ))}
            </div>
          </section>

          <section aria-labelledby="reading-spacing-label" className="flex flex-col gap-2.5">
            <h3 id="reading-spacing-label" className="text-[15px] font-semibold">تباعد الأسطر</h3>
            <div className="flex gap-2">
              {LINE_SPACINGS.map((sp) => (
                <Pill key={sp} selected={settings.lineSpacing === sp} onClick={() => setLineSpacing(sp)} testId={`line-spacing-${sp}`} className="rounded-full border text-[15px]">
                  {SPACING_NAMES[sp]}
                </Pill>
              ))}
            </div>
          </section>

          <section aria-labelledby="reading-theme-label" className="flex flex-col gap-2.5">
            <h3 id="reading-theme-label" className="text-[15px] font-semibold">المظهر</h3>
            <div className="flex gap-2">
              {THEMES.map((t) => (
                <Pill
                  key={t.value}
                  selected={themePreference === t.value}
                  onClick={() => {
                    setTheme(t.value);
                    trackUsage("theme", "changed", t.value);
                  }}
                  testId={`theme-option-${t.value}`}
                  className="rounded-full border text-[15px]"
                >
                  {t.label}
                </Pill>
              ))}
            </div>
          </section>

          <div className="flex flex-col border-t border-border">
            {toggles.map((t) => (
              <label key={t.id} htmlFor={t.id} className="flex min-h-[52px] cursor-pointer items-center justify-between gap-3 border-b border-border py-1.5">
                <span className="flex flex-col gap-px">
                  <span className="text-[15px] font-semibold">{t.label}</span>
                  <span className="text-[13px] text-muted-foreground">{t.hint}</span>
                </span>
                <span dir="ltr" className="flex shrink-0">
                  <Switch id={t.id} checked={t.checked} onCheckedChange={t.set} data-testid={`switch-${t.id}`} />
                </span>
              </label>
            ))}
          </div>

          <div className="flex items-center gap-3 rounded-2xl bg-[#E6F4FD] px-3.5 py-3 text-[13px] leading-relaxed text-[#1B2B3A] dark:bg-white/5 dark:text-foreground" role="status" data-testid="reading-sync-note">
            <SyncNote state={syncState} />
            <button
              type="button"
              onClick={resetSettings}
              data-testid="button-reset-accessibility"
              className="min-h-[44px] shrink-0 rounded-full bg-white px-3.5 text-[13px] font-semibold text-[#0B6FA8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6FA8] dark:bg-white/10"
            >
              إعادة الضبط
            </button>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
