# استوديو بوتات سبق (`agent-studio`)

> آخر مراجعة: 2026-11-29 | المالك: فريق التحرير التقني | **الحالة: المرحلة الأولى — مهام قراءة فقط**

## الغرض
صفحة في لوحة التحكم (`/dashboard/agents`) يضيف فيها المسؤول بوتات بشخصيات، ويسند لكل بوت مهام من كتالوج ثابت، ويحادثه ليشغّلها، ويرى أيها يعمل وأيها متعثر. **المرحلة الأولى لا تنشر ولا تكتب على أي نظام آخر**: كل القدرات قراءة، وتعرض نتيجتها بطاقة في المحادثة.

## المبدأ المعماري
- **الكتالوج ثابت في الكود** (`shared/agentStudio.ts` → `AGENT_CAPABILITIES`) وكل قدرة لها معالج في `server/services/agentStudio/capabilities.ts` (`CAPABILITY_HANDLERS`). إضافة قدرة = سطر في الكتالوج + دالة جمع + دالة تنسيق نقية.
- **المحادثة موجّه نوايا** لا أدوات: النموذج (من `AGENT_MODELS`، الافتراضي Haiku 5.5) يرد JSON `{action, capability, reply}`، و`parseRouterDecision` يتحقق منه. أي رد غير صالح أو قدرة خارج مهام البوت = رد نصي فقط؛ **لا يُطلق تشغيل من رد غير صالح أبدًا**. الاستدعاء عبر `aiGateway.complete` بمفتاح `agent-studio-<slug>` مع تحديد النموذج صراحة (التكلفة في `ai_usage_logs`).
- **الجدولة**: نبضة كل دقيقة على القائد (`server/jobs/agentStudioJob.ts`) تستدعي `runDueAssignments`. **المطالبة ذرية** (`UPDATE … WHERE next_run_at = <old> RETURNING`) فلا يتكرر تشغيل مع نسختي Render. الجداول: `manual | m30 | h1 | h3 | daily` (h3 وdaily على توقيت الرياض، `computeNextRunAt`).
- **الأمان التشغيلي**: مهلة 30 ث لكل تشغيل؛ بعد 3 إخفاقات متتالية يوقف البوت نفسه (`AGENT_MAX_CONSECUTIVE_FAILURES`) ويكتب السبب في المحادثة؛ الاستئناف يصفّر العداد. أسباب الفشل التقنية (SQL وغيرها) تبقى في سجل الخادم، والمحادثة تعرض سببًا مفهومًا (`friendlyRunError`).
- **حالة العرض** تُشتق نقيًا (`deriveAgentState`): running > error (3 إخفاقات) > paused > error (آخر تشغيل فشل بعد آخر تعديل) > waiting (بطاقة `attention`) > idle.

## نقاط الدخول
| الطبقة | المسار |
|---|---|
| الواجهة | `/dashboard/agents` — `client/src/pages/dashboard/AgentStudio/` (القائمة، المحادثة، نافذة البوت، الشخصيات SVG في `Mascot.tsx`) |
| API | `GET /api/admin/agent-studio/overview`، `GET …/catalog`، `POST …/agents`، `PATCH …/agents/:id`، `DELETE …/agents/:id` (يتطلب `confirmName`)، `GET/POST …/agents/:id/messages`، `POST …/agents/:id/run`، `PATCH …/settings` — `server/routes/agentStudio.ts` |
| الخدمة | `server/services/agentStudio/index.ts` |
| الجداول (إضافية) | `agent_studio_agents` (حذف ناعم `deleted_at`)، `agent_studio_assignments`، `agent_studio_runs`، `agent_studio_messages` — `migrations/20261129_agent_studio_foundation.sql` |
| الإعدادات | `system_settings`: `agent_studio_paused` (إيقاف كل المجدول دون لمس البوتات) |
| الصلاحيات | `agent_studio.view` / `agent_studio.chat` / `agent_studio.manage` (المشرفون بالـwildcard) |

## قدرات المرحلة الأولى (كلها مجانية، لا تستدعي نموذجًا)
| المفتاح | المصدر (قراءة فقط) |
|---|---|
| `ai_ops.models_health` | `staffSystemHealthService` (`listStaffHealthModels`، `listStaffHealthBudgets`) |
| `ai_ops.spend_watch` | `ai_usage_logs` (اليوم مقابل معدل آخر 7 أيام؛ قفزة = ≥ 1$ و≥ ضعف المعدل) |
| `comments.queue_digest` | `comments` (المعلقة والمعلّمة وأقدمها وحصيلة 24 ساعة) |

## قبل النشر على الإنتاج
ملف SQL ينفذه المالك في Neon **قبل الدمج**. قبل تنفيذه: المسارات تعيد «غير مهيأ» والصفحة تعرض تنبيهًا، ولا يتأثر شيء آخر، والنبضة صامتة.

## مؤجل
- مراقب المهام الخلفية: لا يوجد سجل تشغيل للمهام الخلفية بعد (يحتاج جدول نبضات).
- القدرات التي تكتب (نشر، حجب تعليق، رد على قارئ، إنشاء تصنيف، تغيير صلاحية) ومستويات التفويض: المرحلة الثانية، بعد قرارات المالك في `agent-studio-prompt-v2.md`.
- مخزن الاشتراكات والمفاتيح ومراقب انتهائها: مرحلة 3.5.
