import { useLanguage } from "@/contexts/LanguageContext";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLocation } from "wouter";
import { Languages } from "lucide-react";

type Edition = "ar" | "en" | "ur";

const EDITIONS: Array<{ key: Edition; label: string; code: string; path: string; dir: "rtl" | "ltr" }> = [
  { key: "ar", label: "العربية", code: "AR", path: "/", dir: "rtl" },
  { key: "en", label: "English", code: "EN", path: "/en", dir: "ltr" },
  { key: "ur", label: "اردو", code: "اردو", path: "/ur", dir: "rtl" },
];

/** مبدّل النسخ الثلاث: العربية والإنجليزية والأوردو. */
export default function LanguageSwitcher() {
  const { setLanguage } = useLanguage();
  const [location, navigate] = useLocation();

  const current: Edition = location.startsWith("/en") ? "en" : location.startsWith("/ur") ? "ur" : "ar";
  const others = EDITIONS.filter((e) => e.key !== current);

  const go = (edition: (typeof EDITIONS)[number]) => {
    // LanguageContext يعرف العربية والإنجليزية فقط؛ النسخة الأوردية تُحدد من المسار /ur.
    if (edition.key !== "ur") setLanguage(edition.key);
    navigate(edition.path);
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="gap-2"
          aria-label={{ ar: "اختر النسخة", en: "Choose edition", ur: "ایڈیشن منتخب کریں" }[current]}
          data-testid="button-language-switcher"
        >
          <Languages className="h-4 w-4" aria-hidden="true" />
          <span>{EDITIONS.find((e) => e.key === current)?.code}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[8rem]">
        {others.map((edition) => (
          <DropdownMenuItem
            key={edition.key}
            asChild
            dir={edition.dir}
          >
            <a
              href={edition.path}
              onClick={(event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
                event.preventDefault();
                go(edition);
              }}
              className="cursor-pointer justify-center text-sm"
              data-testid={`language-option-${edition.key}`}
            >
              {edition.label}
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
