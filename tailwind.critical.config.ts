import baseConfig from "./tailwind.config";
import type { Config } from "tailwindcss";

/**
 * The public shell only needs a small Tailwind surface before React paints.
 * The full config remains the source of truth for the deferred application
 * stylesheet (client/src/index.css).
 */
export default {
  ...baseConfig,
  content: [
    "./client/index.html",
    "./client/src/App.tsx",
    "./client/src/components/Header.tsx",
    "./client/src/components/Footer.tsx",
    "./client/src/components/DmsAdSlot.tsx",
    "./client/src/components/NewsArticleCard.tsx",
    "./client/src/components/public/**/*.tsx",
    "./client/src/components/ui/{badge,button,card,select,skeleton}.tsx",
    "./client/src/pages/{Home,AdvertiserLanding,CategoryPage,OpinionPage,ServiceDatePage,MawaeedPage,ArticleDetail}.tsx",
    "./client/src/components/{HeroCarousel,OptimizedImage}.tsx",
    "./client/src/components/{en,ur}/*HeroCarousel.tsx",
    "./client/src/pages/{en/EnglishHome,ur/Home}.tsx",
  ],
} satisfies Config;
