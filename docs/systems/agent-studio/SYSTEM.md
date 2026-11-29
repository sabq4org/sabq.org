# استوديو بوتات سبق (`agent-studio`)

> آخر مراجعة: 2026-11-29 | المالك: فريق التحرير التقني | **الحالة: المرحلة الثانية — قراءة فقط، محادثة بأدوات، حدود وتكلفة**

## الغرض
صفحة في لوحة التحكم (`/dashboard/agents`) يضيف فيها المسؤول بوتات بشخصيات، ويسند لكل بوت مهام من كتالوج ثابت، ويحادثه فيقرأ البيانات ويجيب على سؤاله، ويرى أيها يعمل وأيها متعثر. **لا نشر ولا كتابة على أي نظام آخر حتى الآن**: القدرات المجدولة تعرض بطاقة، والمحادثة تقرأ بأدوات.

## المبدأ المعماري
- **الكتالوج ثابت في الكود** (`shared/agentStudio.ts` → `AGENT_CAPABILITIES`) وكل قدرة لها معالج في `server/services/agentStudio/capabilities.ts` (`CAPABILITY_HANDLERS`). إضافة قدرة = سطر في الكتالوج + دالة جمع + دالة تنسيق نقية.
- **المحادثة حلقة أدوات** (المرحلة 2؛ كانت موجّه نوايا يعيد البطاقة نفسها فتتكرر الإجابات): البوابة لا تدعم استدعاء الأدوات الأصلي، فالبروتوكول JSON: `{"action":"tool","tool","args"}` أو `{"action":"answer","reply"}`، يتحقق منه `parseAgentStep`. الأدوات في `server/services/agentStudio/chatTools.ts` (`CHAT_TOOLS`): قراءة بمعطيات (`comments_list` بالحالة والترتيب والعدد، `articles_search`، `articles_top`، `articles_review_queue`، وملخصات القدرات)، معطياتها تُتحقق بـzod، ونتيجتها مقتطعة عند 6000 حرف. **كل أداة مربوطة بصلاحية** (`toolsForPermissions`): البوت لا يرى إلا ما يراه المسؤول الذي يحادثه. أقصى 4 أدوات للرسالة (`AGENT_MAX_TOOL_STEPS`) ثم يُطلب الجواب. أداة خارج المسموح أو JSON معطوب = لا تنفيذ. الاستدعاء عبر `aiGateway.complete` بمفتاح `agent-studio-<slug>` مع تحديد النموذج و`cacheSystemPrompt`. رسالة «اطّلع على: …» تُكتب في المحادثة بما قرأه البوت.
- **الجدولة**: نبضة كل دقيقة على القائد (`server/jobs/agentStudioJob.ts`) تستدعي `runDueAssignments`. **المطالبة ذرية** (`UPDATE … WHERE next_run_at = <old> RETURNING`) فلا يتكرر تشغيل مع نسختي Render. الجداول: `manual | m30 | h1 | h3 | daily` (h3 وdaily على توقيت الرياض، `computeNextRunAt`).
- **الأمان التشغيلي**: مهلة 30 ث لكل تشغيل؛ بعد 3 إخفاقات متتالية يوقف البوت نفسه (`AGENT_MAX_CONSECUTIVE_FAILURES`) ويكتب السبب في المحادثة؛ الاستئناف يصفّر العداد. أسباب الفشل التقنية (SQL وغيرها) تبقى في سجل الخادم، والمحادثة تعرض سببًا مفهومًا (`friendlyRunError`).
- **الحدود (المرحلة 2)**: لكل بوت `monthly_budget_usd` (افتراضي 5$، null = بلا سقف) و`daily_run_limit` (افتراضي 100 تشغيل ورسالة يوميًا بتوقيت الرياض). الإنفاق من `ai_usage_logs` لمفتاح البوت منذ بداية الشهر بتوقيت الرياض. بلوغ السقف يوقف البوت (`paused_reason = budget`) برسالة واحدة، ولا يُستأنف إلا برفع السقف (409). الحد اليومي يرفض دون إيقاف (429)، والمجدول يتخطى بصمت. `paused_reason`: `manual | failures | budget`.
- **التشغيل المنقطع**: كل نبضة تغلق أي تشغيل بقي «يعمل» أكثر من 5 دقائق فاشلًا بسبب واضح (`reapStaleRuns`) ويُحسب إخفاقًا.
- **حالة العرض** تُشتق نقيًا (`deriveAgentState`): running > error (3 إخفاقات) > paused > error (آخر تشغيل فشل بعد آخر تعديل) > waiting (بطاقة `attention`) > idle.

## نقاط الدخول
| الطبقة | المسار |
|---|---|
| الواجهة | `/dashboard/agents` — `client/src/pages/dashboard/AgentStudio/` (القائمة، المحادثة، نافذة البوت، الشخصيات SVG في `Mascot.tsx`) |
| API | `GET /api/admin/agent-studio/overview`، `GET …/catalog`، `POST …/agents`، `PATCH …/agents/:id`، `DELETE …/agents/:id` (يتطلب `confirmName`)، `GET/POST …/agents/:id/messages`، `POST …/agents/:id/run`، `PATCH …/settings`، `GET …/cost-estimate` (متوسط تكلفة الرسالة لكل نموذج من آخر 30 يومًا، احتياطي ثابت تحت 5 رسائل) — `server/routes/agentStudio.ts` |
| الخدمة | `server/services/agentStudio/index.ts` |
| الجداول (إضافية) | `agent_studio_agents` (حذف ناعم `deleted_at`)، `agent_studio_assignments`، `agent_studio_runs`، `agent_studio_messages` — `migrations/20261129_agent_studio_foundation.sql` + أعمدة الحدود `migrations/20261129_agent_studio_phase2_limits.sql` |
| أدوات المحادثة | `server/services/agentStudio/chatTools.ts` |
| الإعدادات | `system_settings`: `agent_studio_paused` (إيقاف كل المجدول دون لمس البوتات) |
| الصلاحيات | `agent_studio.view` / `agent_studio.chat` / `agent_studio.manage` (المشرفون بالـwildcard) |

## القدرات المجدولة (كلها مجانية، لا تستدعي نموذجًا)
| المفتاح | المصدر (قراءة فقط) |
|---|---|
| `ai_ops.models_health` | `staffSystemHealthService` (`listStaffHealthModels`، `listStaffHealthBudgets`) |
| `ai_ops.spend_watch` | `ai_usage_logs` (اليوم مقابل معدل آخر 7 أيام؛ قفزة = ≥ 1$ و≥ ضعف المعدل) |
| `comments.queue_digest` | `comments` (المعلقة والمعلّمة وأقدمها وحصيلة 24 ساعة) |
| `editorial.drafts_digest` | `articles`: تنتظر المراجعة/أُعيدت للتعديل، المجدول خلال 24 ساعة، والمجدول الذي فات موعده بأكثر من 10 دقائق (انتباه) |
| `readers.engagement_report` | `articles` + `comments`: الأكثر قراءة مما نُشر في 24 ساعة، وحجم النشر والتعليقات مقابل معدل 7 أيام (انتباه عند النصف أو أقل) |
| `ops.system_health` | `runtimeSnapshot` + `getDatabaseStatus` + `select 1`: القاعدة والمسبح والذاكرة وتأخر الحلقة (عتبات أقل من حارس العملية)، وتعثرات البوتات اليوم. يقرأ النسخة التي ينفذ عليها فقط |

## قبل النشر على الإنتاج
ملف SQL ينفذه المالك في Neon **قبل الدمج**. قبل تنفيذه: المسارات تعيد «غير مهيأ» والصفحة تعرض تنبيهًا، ولا يتأثر شيء آخر، والنبضة صامتة.

## مؤجل
- مراقب المهام الخلفية: لا يوجد سجل تشغيل للمهام الخلفية بعد (يحتاج جدول نبضات).
- القدرات التي تكتب (نشر، اعتماد/رفض تعليق، رد على قارئ، إنشاء تصنيف، تغيير صلاحية) مع تأكيد قبل كل فعل: المرحلة الثالثة، بعد قرارات المالك في `agent-studio-prompt-v2.md`.
- مخزن الاشتراكات والمفاتيح ومراقب انتهائها: مرحلة 3.5.
