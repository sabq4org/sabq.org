import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "./ThemeProvider";
import { useResolvedLanguage } from "@/hooks/useResolvedLanguage";

const LABELS = {
  ar: { toDark: "تفعيل الوضع الليلي المريح", toLight: "تفعيل الوضع الفاتح", dark: "الوضع الليلي المريح", light: "الوضع الفاتح" },
  en: { toDark: "Switch to dark mode", toLight: "Switch to light mode", dark: "Dark mode", light: "Light mode" },
  ur: { toDark: "ڈارک موڈ آن کریں", toLight: "لائٹ موڈ آن کریں", dark: "ڈارک موڈ", light: "لائٹ موڈ" },
};

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const l = LABELS[useResolvedLanguage()] ?? LABELS.ar;

  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(theme === "light" ? "dark" : "light")}
      aria-label={theme === "light" ? l.toDark : l.toLight}
      title={theme === "light" ? l.dark : l.light}
      data-testid="button-theme-toggle"
      className="hover-elevate active-elevate-2"
    >
      <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
      <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
      <span className="sr-only">
        {theme === "light" ? l.toDark : l.toLight}
      </span>
    </Button>
  );
}
