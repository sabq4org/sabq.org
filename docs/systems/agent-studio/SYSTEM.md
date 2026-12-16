# استوديو بوتات سبق (`agent-studio`)

> آخر مراجعة: 2026-12-16 | المالك: فريق التحرير التقني | **الحالة: المرحلة الثالثة — تنفيذ بتأكيد «نفّذ» (تعليقات، تصنيفات، أدوار)**

## الغرض
صفحة في لوحة التحكم (`/dashboard/agents`) يضيف فيها المسؤول بوتات بشخصيات، ويسند لكل بوت مهام من كتالوج ثابت، ويحادثه فيقرأ البيانات ويجيب على سؤاله، ويرى أيها يعمل وأيها متعثر. القدرات المجدولة تعرض بطاقة، والمحادثة تقرأ بأدوات. **الكتابة الوحيدة: طلبات التنفيذ** (المرحلة 3)، ولا تُنفَّذ إلا بـ«نفّذ» ممن طلبها.

## المبدأ المعماري
- **الكتالوج ثابت في الكود** (`shared/agentStudio.ts` → `AGENT_CAPABILITIES`) وكل قدرة لها معالج في `server/services/agentStudio/capabilities.ts` (`CAPABILITY_HANDLERS`). إضافة قدرة = سطر في الكتالوج + دالة جمع + دالة تنسيق نقية.
- **المحادثة حلقة أدوات** (المرحلة 2؛ كانت موجّه نوايا يعيد البطاقة نفسها فتتكرر الإجابات): البوابة لا تدعم استدعاء الأدوات الأصلي، فالبروتوكول JSON: `{"action":"tool","tool","args"}` أو `{"action":"answer","reply"}`، يتحقق منه `parseAgentStep`. الأدوات في `server/services/agentStudio/chatTools.ts` (`CHAT_TOOLS`): قراءة بمعطيات (`comments_list` بالحالة والترتيب والعدد، `articles_search`، `articles_top`، `articles_review_queue`، وملخصات القدرات)، معطياتها تُتحقق بـzod، ونتيجتها مقتطعة عند 6000 حرف. **كل أداة مربوطة بصلاحية** (`toolsForPermissions`): البوت لا يرى إلا ما يراه المسؤول الذي يحادثه. أقصى 4 أدوات للرسالة (`AGENT_MAX_TOOL_STEPS`) ثم يُطلب الجواب. أداة خارج المسموح أو JSON معطوب = لا تنفيذ. الاستدعاء عبر `aiGateway.complete` بمفتاح `agent-studio-<slug>` مع تحديد النموذج و`cacheSystemPrompt`. رسالة «اطّلع على: …» تُكتب في المحادثة بما قرأه البوت.
- **الجدولة**: نبضة كل دقيقة على القائد (`server/jobs/agentStudioJob.ts`) تستدعي `runDueAssignments`. **المطالبة ذرية** (`UPDATE … WHERE next_run_at = <old> RETURNING`) فلا يتكرر تشغيل مع نسختي Render. الجداول: `manual | m30 | h1 | h3 | h12 | daily` (h3 وh12 وdaily على توقيت الرياض، `computeNextRunAt`؛ h12 = 8:00 و20:00).
- **الأمان التشغيلي**: مهلة 30 ث لكل تشغيل؛ بعد 3 إخفاقات متتالية يوقف البوت نفسه (`AGENT_MAX_CONSECUTIVE_FAILURES`) ويكتب السبب في المحادثة؛ الاستئناف يصفّر العداد. أسباب الفشل التقنية (SQL وغيرها) تبقى في سجل الخادم، والمحادثة تعرض سببًا مفهومًا (`friendlyRunError`).
- **الحدود (المرحلة 2)**: لكل بوت `monthly_budget_usd` (افتراضي 5$، null = بلا سقف) و`daily_run_limit` (افتراضي 100 تشغيل ورسالة يوميًا بتوقيت الرياض). الإنفاق من `ai_usage_logs` لمفتاح البوت منذ بداية الشهر بتوقيت الرياض. بلوغ السقف يوقف البوت (`paused_reason = budget`) برسالة واحدة، ولا يُستأنف إلا برفع السقف (409). الحد اليومي يرفض دون إيقاف (429)، والمجدول يتخطى بصمت. `paused_reason`: `manual | failures | budget`.
- **التشغيل المنقطع**: كل نبضة تغلق أي تشغيل بقي «يعمل» أكثر من 5 دقائق فاشلًا بسبب واضح (`reapStaleRuns`) ويُحسب إخفاقًا.
- **طلبات التنفيذ (المرحلة 3)**: `server/services/agentStudio/actions.ts` (`CHAT_ACTIONS`): `comment_approve`، `comment_reject` (بسبب)، `category_create`، `staff_change_role`. يطلبها النموذج كأي أداة، فيجري `prepare` (قراءة وتحقق، لا تغيير) ويُحفظ صف في `agent_studio_actions` وتظهر بطاقة `kind = action`، أو يعود سبب الامتناع للنموذج فيسأل (اسمان متشابهان، دور غير موجود). «نفّذ» (`POST …/agents/:id/actions/:actionId/decide`) **ممن طلبه فقط**، بمطالبة ذرية (`pending → running`)، وبصلاحياته لحظة التنفيذ (`getEffectiveUserPermissions`)، عبر نفس منطق الشاشة: التعليقات كمسار الاعتماد/الرفض مع شرط الحالة، التصنيف عبر `storage.createCategory` + إبطال الكاش، الدور عبر `userAdminService.saveUser` بكل حراساته و`expectedVersion`. تغيّر الهدف منذ البطاقة = لا تنفيذ. المهلة 15 دقيقة (`AGENT_ACTION_TTL_MS`). ممنوع: أدوار الإدارة العليا، دور من يحادثه، الحذف. السجل في `activity_logs` باسم من نفّذ و`metadata.via = agent_studio`.
- **أرقام البطاقة (2026-12-01):** `AgentRunCard` يقبل اختياريًا `metrics` (اسم وقيمة ووحدة و`tone: warn`) و`callout` و`note`، تملؤها `formatSystemHealth` و`formatCommentQueue` و`formatDrafts`، ويعرضها «مكتب سبق» شبكة 2×2. `lines` باقية كما هي لسياق المحادثة وللبطاقات القديمة.
- **حالة العرض** تُشتق نقيًا (`deriveAgentState`): running > error (3 إخفاقات) > waiting (طلب ينتظر «نفّذ») > paused > error (آخر تشغيل فشل بعد آخر تعديل) > waiting (بطاقة `attention`) > idle.

## نقاط الدخول
| الطبقة | المسار |
|---|---|
| الواجهة | `/dashboard/agents` — `client/src/pages/dashboard/AgentStudio/` (القائمة، المحادثة، نافذة البوت، الشخصيات صور في `Mascot.tsx`) |
| API | `GET /api/admin/agent-studio/overview`، `GET …/catalog`، `POST …/agents`، `PATCH …/agents/:id`، `DELETE …/agents/:id` (يتطلب `confirmName`)، `GET/POST …/agents/:id/messages`، `POST …/agents/:id/run`، `POST …/agents/:id/actions/:actionId/decide` (`confirm | cancel`)، `PATCH …/settings`، `GET …/cost-estimate` (متوسط تكلفة الرسالة لكل نموذج من آخر 30 يومًا، احتياطي ثابت تحت 5 رسائل) — `server/routes/agentStudio.ts` |
| تطبيق مكتب سبق (iOS) | `GET/POST /api/v1/staff/agent-studio/*` — `server/routes/staffAgentStudio.ts` (عقده في `docs/systems/editorial/STAFF_APP_API.md` §17). الشاشة «البوتات» أول تبويب لمن يملك `agent_studio.view`: شبكة متحركة (`sabq desk ios/SabqDesk/Screens/BotsNetworkView.swift`) ومحادثة البوت مع «نفّذ» بعد Face ID (`BotChatView.swift`)، والشخصيات نفسها صور في `SabqDesk/Components/BotMascot.swift`. الإنشاء والتعديل والميزانيات تبقى على الويب |
| الخدمة | `server/services/agentStudio/index.ts` |
| الجداول (إضافية) | `agent_studio_agents` (حذف ناعم `deleted_at`)، `agent_studio_assignments`، `agent_studio_runs`، `agent_studio_messages` — `migrations/20261129_agent_studio_foundation.sql` + أعمدة الحدود `migrations/20261129_agent_studio_phase2_limits.sql` + `agent_studio_actions` وعمود `action_id` `migrations/20261129_agent_studio_phase3_actions.sql` |
| أدوات المحادثة | `server/services/agentStudio/chatTools.ts` |
| الإعدادات | `system_settings`: `agent_studio_paused` (إيقاف كل المجدول دون لمس البوتات) |
| الصلاحيات | `agent_studio.view` / `agent_studio.chat` / `agent_studio.manage` (المشرفون بالـwildcard) |

## القدرات المجدولة (كلها مجانية، لا تستدعي نموذجًا، عدا مهام الموصلات)
| المفتاح | المصدر (قراءة فقط) |
|---|---|
| `ai_ops.models_health` | `staffSystemHealthService` (`listStaffHealthModels`، `listStaffHealthBudgets`) |
| `ai_ops.spend_watch` | `ai_usage_logs` (اليوم مقابل معدل آخر 7 أيام؛ قفزة = ≥ 1$ و≥ ضعف المعدل). البطاقة بشبكة أرقام V2، وأسماء الميزات العربية من `DEFAULT_FEATURES` |
| `comments.queue_digest` | `comments` (المعلقة والمعلّمة وأقدمها وحصيلة 24 ساعة) |
| `editorial.drafts_digest` | `articles`: تنتظر المراجعة/أُعيدت للتعديل، المجدول خلال 24 ساعة، والمجدول الذي فات موعده بأكثر من 10 دقائق (انتباه) |
| `readers.engagement_report` | `articles` + `comments`: الأكثر قراءة مما نُشر في 24 ساعة، وحجم النشر والتعليقات مقابل معدل 7 أيام (انتباه عند النصف أو أقل) |
| `ops.system_health` | `runtimeSnapshot` + `getDatabaseStatus` + `select 1`: القاعدة والمسبح والذاكرة وتأخر الحلقة (عتبات أقل من حارس العملية)، وتعثرات البوتات اليوم. يقرأ النسخة التي ينفذ عليها فقط |

### مهام الموصلات (2026-12-16)
| المفتاح | المصدر |
|---|---|
| `ops.sentry_watch` | موصل Sentry المسموح للبوت (`connectorForScheduledTask` في `connectors/agentBridge.ts`) عبر `server/services/agentStudio/sentryWatch.ts`: حلقة أدوات قصيرة بنموذج البوت (find_organizations ثم search_issues) تنتهي بحكم JSON. الانتباه فقط لخطأ جديد خلال 12 ساعة تكرر 20 مرة فأكثر، أو خطأ «escalating» في Sentry. جدولها الافتراضي h12، ومهلتها 150 ث (`timeoutMs` في الكتالوج). نقص الموصل أو أدواته = بطاقة «ينقصني إعداد» صامتة، لا فشل |

**التنبيه:** قدرة عليها `alertOnAttention` وتشغيلها مجدول ونتيجتها `attention` (وليست `silent`) ترسل إشعارًا في صندوق الوارد لمن يملك `agent_studio.manage` (الرابط `/dashboard/agents?bot=<id>`)، وإشعار «مكتب سبق» للمشرفين (`sendStaffAdminPush("adminAlerts")`). المعالج يستقبل البوت المنفِّذ اختياريًا (`CapabilityHandler(agent?)`).

## المحادثة وبطاقات التشغيل القديمة
بطاقات التشغيل في سياق المحادثة توسم بوقتها («لقطة قديمة من أمس 18:00»)، وتعليمات النموذج تلزمه باستدعاء الأداة من جديد لأي سؤال عن أرقام الآن (2026-12-01: كان يعيد أرقام بطاقة الظهر).

## أدوات الموصلات (2026-12-16)
أدوات الخدمات الخارجية من صفحة «الموصلات» تُضاف للمحادثة لكل بوت مسموح له: أدوات القراءة كأدوات عادية، وأدوات «بموافقتك» كإجراءات ببطاقة «نفّذ» (مفتاح `cx_<slug>__<tool>`). التفاصيل في [connectors](../connectors/SYSTEM.md).

## قبل النشر على الإنتاج
ملف SQL ينفذه المالك في Neon **قبل الدمج**. قبل تنفيذه: المسارات تعيد «غير مهيأ» والصفحة تعرض تنبيهًا، ولا يتأثر شيء آخر، والنبضة صامتة.

## مؤجل
- مراقب المهام الخلفية: لا يوجد سجل تشغيل للمهام الخلفية بعد (يحتاج جدول نبضات).
- أفعال لاحقة: النشر عبر publish-first، الرد على قارئ، شريط العاجل، إيقاف/تفعيل حساب. التنفيذ الآلي بلا تأكيد (قرار 1) غير مسموح.
- مخزن الاشتراكات والمفاتيح ومراقب انتهائها: مرحلة 3.5.

## الشخصيات (2026-12-02)
مفتاح الشخصية المخزن (`avatarKey`، `AGENT_MASCOTS` في `shared/agentStudio.ts`) لم يتغير، فلا SQL. الرسم صار صورة شخصية لكل مفتاح عبر `AGENT_MASCOT_IMAGES` (بوم، بيا، آش، زِب، سكاوت، سبريغ، أطلس، بِب، رومي، زِست، ناغِت، جوجو): الويب من `client/public/desk-assets/mascots/<name>.webp` (192px)، وiOS من `Assets.xcassets/BotMascot-<name>.imageset`. أي مفتاح جديد يحتاج صورة في المكانين وسطرًا في الخريطتين (`shared/agentStudio.ts` و`BotMascot.characters`).
