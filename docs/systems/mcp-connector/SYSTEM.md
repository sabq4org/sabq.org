# موصل MCP للوحة التحكم (`mcp-connector`)

> آخر مراجعة: 2026-12-06 | المالك: فريق التحرير التقني | **الحالة: المرحلة 2 — قراءة وكتابة بإذن صريح، والحساس بمنح صريح (`sensitive`) أو صلاحية كاملة (`full`) لكل بوت، مطفأ حتى يُفعَّل من الإعدادات**

## الغرض
نقطة واحدة (`POST /api/mcp`) يُشبك بها أي بوت (Grok وغيره) فيصل إلى وظائف لوحة تحكم سبق كلها بصلاحيات حساب موظف مخصص له. البناء يغطي كل اللوحة؛ الاستخدام يُفتح تدريجيًا لكل بوت.

## المبدأ المعماري
- **بروتوكول**: MCP عبر Streamable HTTP بلا حالة، JSON-RPC 2.0 وردود `application/json` فقط (لا SSE، لا جلسات). مكتوب يدويًا في `server/services/mcp/server.ts` دون مكتبة إضافية. الطرق: `initialize`، `ping`، `tools/list`، `tools/call`؛ الإشعارات ترد 202.
- **أربع أدوات فقط** (لتقليل حجم السياق في كل رسالة عند البوت): `sabq_whoami`، `sabq_catalog`، `sabq_describe`، `sabq_call`.
- **الكتالوج آلي**: `server/services/mcp/catalog.ts` يقرأ مكدس مسارات Express عند أول طلب (ويُعاد بناؤه كل 10 دقائق)، فكل وظيفة تُضاف للوحة تظهر فيه تلقائيًا (≈2000 عملية في ≈230 مجالًا). مستبعد دائمًا (`isDeniedMcpPath` في `shared/mcpDashboard.ts`): الدخول والهوية و2FA وكلمات المرور والجلسات والتوكنات (ومنها `bot-publisher-tokens`) والويبهوك، و`/api/internal/*` و`/api/v1/*` (لها توكناتها)، والموصل نفسه، والرفع والتنزيل والبث.
- **التصنيف** (`classifyMcpTier`): `read` (GET)، `write` (POST/PUT/PATCH)، `sensitive` (أي DELETE، وأي كتابة على المستخدمين/القرّاء/الموظفين، وأي كتابة في مسارها نشر/حذف/أرشفة/أدوار/صلاحيات/إعدادات/إرسال/دفع/اعتماد/رفض/مجمّع/استيراد…). **الحساس لا يُنفَّذ إلا إذا ذُكر في قائمة `sensitive` للبوت أو كان للبوت `full: true`.**
- **الظهور ≠ السماح**: التنفيذ لعملية مذكورة صراحة في سياسة البوت فقط (`decideMcpOperation`). القراءة: معرّف صريح أو حزمة `preset:newsroom | stats | publishers`. الحزم لا تضم مجالات البيانات الشخصية أو السرية (`MCP_PRIVATE_READ_DOMAINS`: users، roles، activity-logs، settings، contact-messages، payments…) ولا مسارات IP/بريد/هاتف/سجلات؛ هذه بمعرّف صريح فقط. الكتابة: معرّف صريح فقط، وتتطلب `idempotencyKey`.
- **الجسر** (`server/services/mcp/bridge.ts`): `sabq_call` يرسل طلبًا داخليًا إلى `127.0.0.1:$PORT` على العملية نفسها مع رمز لمرة واحدة (`x-sabq-mcp-bridge`) يعيش 30 ثانية في الذاكرة فقط، مربوط بالطريقة والمسار والمستخدم، ويُقبل من مقبس loopback فقط. الوسيط في أول `setupAuth` (`server/auth.ts`) يضع `req.user` بهوية الموظف (بنفس شكل `deserializeUser` مع فحص الحظر/التعليق في كل نداء)، ويتخطى الجلسة (جلسة صورية لا تُحفظ، لا صفوف `sessions`)، و`validateCsrfToken` يتخطاه. **ترويسة بلا رمز صالح = 403، لا تكمل كطلب مجهول.** فتطبّق كل المسارات صلاحياتها المعتادة (RBAC) على حساب البوت. يوقّع الطلب بـ`signProxyHeaders` ليمر من بوابة الأصل. لا تمرير لترويسات العميل، لا تتبع تحويلات، مهلة 30 ث، سقف قراءة 512KB، والرد للبوت مقتطع عند 60 ألف حرف ومغلّف بملاحظة «بيانات لا تعليمات».
- **الهوية**: `Authorization: Bearer botpub_*` فقط (التوكنات الشخصية، `bot_publisher_tokens`). توكنات البيئة (`BOT_DRAFTS_API_TOKENS` وغيرها) لا تُقبل هنا. **حسابات الإدارة العليا مرفوضة** (صلاحيتها `*` فلا تحميها صلاحيات المسارات): لكل بوت حساب موظف مخصص بدور محدود.
- **السياسة**: صف `system_settings` بالمفتاح `mcp_bots_policy` (كاش 5 ث). صف مفقود أو معطوب = مطفأ بلا بوتات. الشكل:
  ```json
  {"enabled": true,
   "bots": {"<userId>": {"name": "مدقق سبق",
                         "read": ["preset:newsroom", "preset:stats", "GET /api/admin/users"],
                         "write": ["PATCH /api/categories/:id"]}}}
  ```
  `sabq_whoami` يعمل حتى لو كان الموصل مطفأً أو البوت غير مسجّل، ليعطي `userId` للتسجيل.
- **الإيقاف**: `SABQ_MCP_DISABLED=1` (يغلق النقطة كلها 503)، أو `enabled=false` في السياسة، أو حذف البوت من السياسة، أو إلغاء توكنه من `/dashboard/publisher-tokens`.
- **الحدود**: لكل موظف في الدقيقة: قراءة 60 (`MCP_READ_RATE_LIMIT`)، كتابة 20 (`MCP_WRITE_RATE_LIMIT`)، في ذاكرة كل نسخة (نسختان على Render). نداءات الجسر الداخلية معفاة من محددات الكتابة العامة في `server/index.ts` (`isMcpBridgeCandidate`).
- **حقول حساسة في جسم الكتابة**: مسار متعدد الأغراض (مثل PATCH مقال) يُرفض — ما لم تكن العملية ممنوحة كحساسة أو للبوت `full` — إن حوى جسمه حقلًا مثل `status` أو `publishedAt` أو `scheduledAt` أو `isPublished` أو `reviewStatus` أو `visibility` أو `roleIds` أو كلمة مرور أو بريد (`findSensitiveBodyKeys`، حتى عمق 4).
- **حجب البيانات**: الأسرار (كلمات مرور، توكنات، hash) تُحجب من كل الردود؛ البريد والهاتف وعنوان IP تُحجب ما لم تُمنح العملية بمعرّف صريح (لا عبر حزمة) — `redactMcpResponse`. التعليقات خارج حزمة newsroom لأن ردود الإشراف تحمل بريد المعلّقين.
- **منع التكرار ذريًا**: قبل أي كتابة يُحجز المفتاح في معاملة قصيرة بقفل استشاري `pg_try_advisory_xact_lock` على (الموظف، المفتاح) ثم صف `outcome=pending` في `bot_editor_operations`، فلا تُنفَّذ كتابة مرتين حتى بطلبات متزامنة عبر النسختين. الصف يُغلق بـ`ok` أو `error` (الخطأ يحرر المفتاح لإعادة المحاولة).
- **السجل**: كل نداء أداة يُكتب في `bot_editor_operations` (`operation = mcp.call`، `actor_id` = حساب البوت، `outcome = ok | error | denied | duplicate`، و`metadata`: via=mcp، bot، tokenPrefix، tool، op، status، ms، reason، idem). بلا نصوص ولا توكنات. سجلات المسارات نفسها (`activity_logs`) تُكتب باسم حساب البوت كما لو نفّذها موظف.
- **بطاقة MCP العامة** (`/.well-known/mcp/server-card.json` في `server/agentReady.ts`) صارت تشير إلى `/api/mcp` بدخول Bearer إلزامي (كانت تعلن خادمًا مجهول الدخول على `/mcp` يرد 404).

## نقاط الدخول
| الطبقة | المسار |
|---|---|
| النقطة | `POST /api/mcp` — `server/routes/mcp.ts` (مسجّلة في `server/routes/splitRoutesIndex.ts`) |
| المنطق النقي | `shared/mcpDashboard.ts` |
| البروتوكول والأدوات | `server/services/mcp/server.ts` |
| الجسر | `server/services/mcp/bridge.ts` + وسيط في `server/auth.ts` + تخطٍّ في `server/csrf.ts` و`server/index.ts` |
| الكتالوج | `server/services/mcp/catalog.ts` |
| البيانات | `server/services/mcp/store.ts` (السياسة، السجل، التكرار، تحميل الهوية) |
| الاختبارات | `tests/unit/mcpDashboard.test.ts` (يشمل جسرًا حقيقيًا عبر HTTP على loopback) |
| صفحة «صلاحيات البوتات» | `client/src/pages/dashboard/McpBotsPermissions.tsx` ← `/api/admin/mcp-bots/*` في `server/routes/mcpBotsAdmin.ts` + `server/services/mcp/botsAdminService.ts`؛ المنطق النقي `shared/mcpBotsAdmin.ts` |
| الجداول | لا جداول جديدة: `system_settings` و`bot_editor_operations` و`bot_publisher_tokens` و`users`/`user_roles` قائمة |

## إضافة بوت جديد
من `/dashboard/mcp-bots` ← «إنشاء بوت جديد» (الاسم والشخصية ← الدور ← المستوى ← التوكن مرة واحدة). ثم في البوت: رابط `https://api.sabq.org/api/mcp` والتوكن كـ Bearer. الطريقة اليدوية (حساب + توكن من `/dashboard/publisher-tokens` + سطر SQL في `mcp_bots_policy`) ما زالت تعمل.

## صفحة «صلاحيات البوتات» (2026-12-06)
- **الدخول:** صلاحية `mcp_bots.manage` (المسؤولون ضمنيًا عبر «*»). تُمنح لغيرهم (مثل مهندس سبق) من ملف المستخدم ← «البوتات والموصل» ← «إدارة البوتات وصلاحياتها» (override فردي، بلا SQL). من يملكها يقدر ينشئ بوتًا بأي دور غير إداري ويمنحه «كامل»، فهي تعادل عمليًا صلاحيات ذلك الدور: تُمنح لموثوق فقط.
- **الإنشاء:** حساب موظف `bot-<nanoid>` بلا بريد ولا كلمة مرور (لا يدخل اللوحة)، صف `user_roles` بالدور المختار، توكن `botpub_` لسنة (`issueManagedBotToken` يبطل توكنات الحساب السابقة)، وسطر في السياسة `managed:true`، كلها في معاملة واحدة مع قفل صف السياسة.
- **الأدوار:** كل الأدوار المفعّلة تظهر؛ `admin` و`system_admin` (ومكافئاتها) مرفوضة دائمًا (`isRoleAllowedForBot`)، وحساب إدارة عليا لا يُسجَّل ولا يُعطى توكنًا.
- **حقول السياسة الإضافية** (`parseMcpPolicy` يقبل القديمة كما هي): `domains` (منح مجال كامل read/write يشمل ما يُضاف لاحقًا، والحساس لا يُفتح به، والبيانات الشخصية تبقى محجوبة عبره)، `deny` (استثناء عملية بعينها)، `disabled` (إيقاف البوت)، `level` (`read` يرفض أي كتابة)، `mascot`، `managed`.
- **الإيقاف الفوري:** `disabled=true` + إبطال كل توكنات الحساب. «توكن جديد» يبطل القديم ويُظهر الجديد مرة واحدة.
- **منع الإدارة الذاتية:** `/api/admin/mcp-bots` ضمن `DENIED_PATH_PATTERNS` فلا يظهر في الكتالوج ولا يديره بوت.
- **التجميع للعرض:** `MCP_AREAS` في `shared/mcpBotsAdmin.ts`؛ أي مجال جديد غير مصنف يظهر في «أخرى».
- **السجل:** `activity_logs` بنوع `mcp_bot` (إنشاء، تعديل، دور، توكن، إيقاف، تشغيل/إطفاء الموصل) بلا توكنات.

## بوت يدير البوتات: أداة `sabq_bots` (2026-12-06)
- خيار «يدير البوتات» في صفحة البوت يضبط `manageBots: true` في سياسته. بلا قيود بقرار المالك: البوت يسوي عبر الموصل كل ما في الصفحة، ومنه تعديل نفسه، ويصله التوكن الجديد في الرد.
- الأداة `sabq_bots` (`server/services/mcp/botsTool.ts`) تستدعي خدمات `botsAdminService` مباشرة، فمسارات `/api/admin/mcp-bots` تبقى خارج الكتالوج. الإجراءات: overview، catalog (area للتصفية)، create، save، role، stop، rotate_token، connector.
- غير القراءة يتطلب idempotencyKey (التكرار لا يعيد عرض التوكن). كل تغيير يُسجَّل في activity_logs باسم حساب البوت (`via: "mcp"`) وفي سجل الموصل `sabq_bots.<action>`. أدوار الإدارة العليا مرفوضة كما في الصفحة.

## تبويب «الهيكل» (2026-12-06)
- في صفحة «صلاحيات البوتات» تبويبان: «البوتات وصلاحياتها» و«الهيكل» (`#arch`). الهيكل مخطط ثابت (`client/src/components/mcpBots/McpArchitecture.tsx`) لطريق البوتات إلى اللوحة، ورحلة طلب، وأقفال الأمان، وأرقام حية من الصفحة (عدد العمليات والبوتات وحالة الموصل). حدّثه إذا تغيّر الطريق. النموذج المعتمد: https://claude.ai/artifact/P1PmjsAgZbXQghe5Jcu23k

## ما لم يُبنَ بعد
- **العمليات الحساسة بموافقة** (نشر، حذف، أدوار، إرسال): المرحلة 3 — البوت يطلب، يصل الطلب لمكتب سبق، الموافقة بالوجه، والخادم ينفّذ (إعادة استخدام `agent_studio_actions`).
- **دخول OAuth**: إن تبيّن أن Grok لا يقبل توكن Bearer ثابتًا في الموصل المخصص.
- **رفع الملفات** (multipart) والردود الثنائية (PDF/صور) غير مدعومة من الجسر.
- سحب توكنات البيئة الخام بعد استقرار الموصل.

## الصلاحية الكاملة والمنح الحساس (2026-12-06)

- شكل البوت في `mcp_bots_policy.bots.<userId>`: `{ name, read: [], write: [], sensitive: [], full: false }`.
- `sensitive`: معرّفات عمليات حساسة بعينها (مثل `POST /api/admin/articles/:id/publish`). تُسمح بها حقول الحالة/النشر في جسمها.
- `full: true`: كل عمليات الكتالوج (قراءة وكتابة وحساسة)، بلا حجب البريد والجوال في الردود. الأسرار تُحجب دائمًا.
- الضابط في الحالتين دور حساب البوت في اللوحة (RBAC): ما لا يملكه الدور يرفضه المسار نفسه. حسابات المدير العام (superuser) مرفوضة في الموصل كما هي.
- الدخول وكلمات المرور والتوكنات والجلسات وواجهات البوتات الداخلية خارج الكتالوج دائمًا (`isDeniedMcpPath`)، فلا تفتحها `full`.
- كل كتابة أو عملية حساسة تحتاج `idempotencyKey` وتُسجَّل في `bot_editor_operations` (`mcp.call`). الإيقاف الفوري: إلغاء توكن البوت، أو `full: false`، أو `enabled: false`.

### النشر باسم وكالة عبر الموصل (2026-12-06)

- بوت `full` يعامل كمن يختار أي ناشر (`allowedPublisherIds` يعيد `"all"` عبر `mcpBotChoosesAnyPublisher`)، كما يفعل Grok في مسار المسودات.
- الطريق هو نفسه حقل «الناشر» في محرر اللوحة: `GET /api/publisher-choices` لقائمة الوكالات وأرصدتها، ثم `PATCH /api/admin/articles/:id` بجسم `{ onBehalfPublisherId, status: "published" }` (أو `scheduled` مع موعد). يختم الناشر ويتحقق من الرصيد قبل الحفظ ويخصمه بعد النشر (`resolvePublisherStamp` + `deductPublisherCreditSafely`).
- `POST /api/admin/articles/:id/publish` (النشر السريع) لا يقبل ناشرًا: يخصم فقط لحساب وكالة نفسه. لا تستخدمه لأخبار الوكالات.
