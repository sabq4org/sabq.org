import { apiListingRobotsRules } from "./apiListingRobots";

// robots.txt لـ sabq.org (يُخدم عبر بروكسي Pages من Express).
// Content-Signal يطابق سياسة /ai-policy (Sabq-AI-Use-1.0): لا تغيّر ai-train
// دون تعديل صفحة السياسة في نفس الـ PR. راجع docs/systems/seo-ssr/SYSTEM.md.
export const CONTENT_SIGNAL = "search=yes, ai-input=yes, ai-train=no";

// زواحف تدريب النماذج فقط (تطبيق ai-train=no). لا تضف هنا زواحف البحث أو
// الاستشهاد (Googlebot، OAI-SearchBot، ChatGPT-User، Claude-SearchBot،
// Claude-User، PerplexityBot): تبقى على مجموعة "*". ولا تضف لها مجموعة
// Allow خاصة: البوت الذي له مجموعة باسمه يتجاهل "*" كلها فيفقد Disallow: /api/.
// Google-Extended مستثنى عمدًا: يتحكم أيضًا في الاستشهاد داخل تطبيق Gemini،
// وحجبه يخالف ai-input=yes.
export const AI_TRAINING_CRAWLERS = [
  "GPTBot",
  "ClaudeBot",
  "anthropic-ai",
  "CCBot",
  "Bytespider",
  "Applebot-Extended",
] as const;

export function buildRobotsTxt(): string {
  return `# صحيفة سبق الإلكترونية — robots.txt
# سياسة استخدام المحتوى في الذكاء الاصطناعي: https://sabq.org/ai-policy (Sabq-AI-Use-1.0)
# Content-Signal (contentsignals.org) يعلن السياسة نفسها للزواحف:
#   search=yes   الفهرسة والظهور في نتائج البحث
#   ai-input=yes الاستشهاد في إجابات المساعدات الذكية مع الإسناد والرابط (الاستدلال)
#   ai-train=no  لا تدريب أو ضبط دقيق للنماذج دون اتفاق مكتوب (partnerships@sabq.org)
# دليل للنماذج اللغوية: https://sabq.org/llms.txt
User-agent: *
Content-Signal: ${CONTENT_SIGNAL}
Allow: /
Disallow: /api/
${apiListingRobotsRules}
# خلاصات RSS المعلنة في llms.txt ورأس الصفحات: قابلة للزحف رغم حظر /api/.
Allow: /api/rss/

# ملاحظة: صفحات الحساب والمصادقة (login, register, logout, *-password,
# 2fa-verify, verify-email, profile, bookmarks, reading-history, my-*,
# notification-settings, recommendation-settings, select-interests,
# dashboard, admin, ifox, onboarding, payment) لم تَعُد محظورة هنا عمدًا.
# حظرها بـ robots.txt كان يُبقيها "مفهرسة رغم الحظر بواسطة robots.txt" في
# Search Console: لأن Google لا يستطيع زحفها، فلا يرى وسم noindex ولا يُسقطها.
# الآن يستطيع زحفها ويرى X-Robots-Tag: noindex (يضيفه وسيط Cloudflare Pages
# لكل مسارات noindex — راجع functions/_middleware.js) فيُسقطها من الفهرس.
# بقية /api/ تبقى محظورة. قائمتا الأخبار المحددتان أعلاه قابلتان للزحف
# لرؤية X-Robots-Tag: noindex, nofollow؛ الترويسة صالحة لموارد JSON أيضاً.

# زواحف تدريب النماذج: ai-train=no (راجع /ai-policy). زواحف البحث والاستشهاد
# باقية على المجموعة أعلاه.
${AI_TRAINING_CRAWLERS.map((ua) => `User-agent: ${ua}`).join("\n")}
Disallow: /

# Googlebot-News intentionally has NO separate group — a previous
# "Disallow: /" (with a few Allow exceptions) blocked it from the homepage
# and section/category pages, which is where Google News discovers new
# articles. With no group of its own it falls back to "User-agent: *" above
# and can crawl everything public (articles + sections), which is what we want.

Sitemap: https://sabq.org/sitemap.xml
Sitemap: https://sabq.org/sitemap-news.xml
Sitemap: https://sabq.org/sitemap-news-en.xml
Sitemap: https://sabq.org/sitemap-news-ur.xml
Sitemap: https://sabq.org/sitemap-mawaeed.xml
`;
}
