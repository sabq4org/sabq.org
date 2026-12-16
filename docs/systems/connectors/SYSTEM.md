# الموصلات (`connectors`)

> آخر مراجعة: 2026-12-16 | المالك: فريق التحرير التقني | **الحالة: المرحلة 1 — إضافة موصل MCP لأي خدمة من اللوحة، وأدواته تظهر لبوتات الاستوديو بإذن لكل أداة**

## الغرض
صفحة `/dashboard/connectors` يضيف منها المسؤول موصلًا لأي خدمة خارجية تقدم خادم MCP (Sentry، Cloudflare، Render، Neon، GitHub، MailerLite…)، فيستعملها بوت من بوتات «استوديو سبق» بإذن مضبوط لكل أداة. هذا عكس `mcp-connector`: هناك بوتات خارجية تدخل سبق، وهنا بوتات سبق تخرج إلى خدمات أخرى.

## المبدأ المعماري
- **عميل MCP يدوي** (`server/services/connectors/mcpClient.ts`) بلا مكتبة: Streamable HTTP، `initialize` ثم `notifications/initialized` ثم `tools/list` (مع الصفحات) أو `tools/call`. يقبل ردود JSON وSSE، ويحمل `Mcp-Session-Id`، وإصدار البروتوكول `2025-06-18`.
- **حماية الطلبات (SSRF)**: https فقط، بلا بيانات دخول في الرابط، يرفض العناوين الداخلية (IPv4/IPv6 الخاصة، localhost، ‎.internal/.local، اسم بلا نقطة) بعد حل DNS لكل العناوين، لا يتبع التحويلات (أي 3xx خطأ)، سقف الرد 2MB، ومهلة لكل طلب.
- **الدخول**: `none` أو مفتاح (`key`، يُرسل Bearer) أو OAuth 2.1 (`oauth.ts`): اكتشاف بيانات المورد ثم خادم التفويض، تسجيل عميل ديناميكي (عام، بلا سر)، PKCE S256، `state` يُخزن كبصمة sha256 مع البيانات المؤقتة مشفّرة وصلاحيتها 10 دقائق ولا يكملها إلا من بدأها، ثم تجديد آلي للتوكن. رابط العودة `${CONNECTORS_PUBLIC_ORIGIN || FRONTEND_URL || https://sabq.org}/api/admin/connectors/oauth/callback`.
- **الأسرار**: AES-256-GCM (`secrets.ts`) بمفتاح مشتق من `CONNECTORS_SECRET` أو `SESSION_SECRET` (لا متغير جديد إلزامي). لا يعود السر للصفحة أبدًا، تظهر آخر 4 أحرف فقط. تغيير `SESSION_SECRET` يُبطل الأسرار المخزنة (يُعاد إدخال المفاتيح).
- **أوضاع الأداة**: `off` (الافتراضي لكل أداة جديدة)، `read`، `approve`. الأداة التي لا تعلن `annotations.readOnlyHint` لا تكون «قراءة» أبدًا، فتُجبر على «تنفيذ بموافقتك» (`effectiveToolMode`).
- **الربط بالاستوديو** (`agentBridge.ts` + `server/services/agentStudio/index.ts`): أدوات القراءة تُضاف لقائمة أدوات البوت في المحادثة، وأدوات «بموافقتك» تُضاف كإجراءات تنتج بطاقة «نفّذ» في `agent_studio_actions` (مفتاح `cx_<slug>__<tool>`، ≤48 حرفًا). الشرط: صلاحية `connectors.use` أو `connectors.manage` للموظف، والموصل مفعّل وحالته `active`، والبوت ضمن `allowed_agent_ids`. نص الخدمة يصل للنموذج مغلّفًا كبيانات لا تعليمات. أسماء الأدوات «الممنوعة» في موصلات البوت (حتى 60 لكل موصل) تُذكر في تعليماته، فإذا احتاج إحداها يسمّيها للمسؤول مع الوضع المتاح لها («قراءة» لأداة قراءة، «تنفيذ بموافقتك» لغيرها) بدل «لا أملك أداة».
- **الإيقاف الذاتي**: فشل دخول بعد محاولة تجديد واحدة → الحالة `auth_expired` و`enabled=false` وإشعار واحد في صندوق من يملك `connectors.manage` (عند التحول فقط).
- **الحد اليومي**: لكل موصل (الافتراضي 200)، يُعد من `connector_calls` منذ منتصف ليل الرياض، ولا يحسب اختبارات المزامنة.
- **السجل**: كل نداء في `connector_calls` (الأداة، البوت، النجاح، المدة، رسالة خطأ عربية) بلا مدخلات ولا مخرجات. تعديلات الإعداد في `activity_logs` (`entityType=connector`، السر يُسجَّل `[replaced]`).
- **الموصل محجوب عن `/api/mcp`**: `/api/admin/connectors` في `DENIED_PATH_PATTERNS`، فلا يدير بوت خارجي الموصلات.

## نقاط الدخول
| الطبقة | المسار |
|---|---|
| المنطق المشترك والمعرض | `shared/connectors.ts` |
| الجداول | `connectors`، `connector_calls` في `shared/schema.ts`؛ SQL الإنتاج `migrations/20261216_connectors.sql` |
| الخدمة | `server/services/connectors/{connectorsService,mcpClient,oauth,secrets,toolText,agentBridge}.ts` |
| المسارات | `server/routes/connectorsAdmin.ts` → `/api/admin/connectors` (صلاحية `connectors.manage`) |
| الواجهة | `client/src/pages/dashboard/ConnectorsPage.tsx` (البوت «وصّال» = Pip) |
| الاختبارات | `tests/unit/connectors.test.ts` |

## المعرض
16 خدمة تعمل معها سبق: 7 لها خادم MCP مستضاف برابط جاهز (Sentry، Cloudflare Observability، Cloudflare Bindings، Render، Neon، GitHub، MailerLite) و9 تحتاج رابطًا يضعه المسؤول (Upstash، ElevenLabs، Twilio، Search Console، Publer، X، Telegram، MailerSend، Sportmonks). مزودو النماذج (OpenAI، Anthropic، Gemini، HUMAIN) خارج المعرض لأنهم يعملون عبر `aiGateway`.

## قبل النشر على الإنتاج
تشغيل `migrations/20261216_connectors.sql` في Neon (جدولان + صلاحيتان + GRANT لـ`sabq_runtime`). بدون الجداول ترد المسارات 503 `NOT_READY` ولا يتأثر الاستوديو.

## مؤجل
- تكلفة النداءات بالدولار وسقف شهري (لا تتبع تكلفة لنداءات MCP بعد).
- بريد التنبيه عند التوقف (الآن إشعار داخلي فقط).
- «مخزن الاشتراكات والمفاتيح» (المرحلة 3.5 في الاستوديو).
