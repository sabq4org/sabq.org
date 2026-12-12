# Sabq Desk Staff Mobile API — واجهة تطبيق الديسك للمنسوبين (`/api/v1/staff/*`)

> آخر مراجعة: 2026-12-01 (تصميم V2 لنافذة الوكيل: `stats` و`meta`/`dot`/`section`، وأرقام بطاقات النتائج `metrics`، §16-1 و§17. وقبلها تفاصيل الوكيل اليوم `GET …/agents/:id/today`، §16-1). قبلها 2026-11-30 (نسخة الويب ‎/api/desk‎ وغرفة الوكلاء، §2-15 و§2-16). قبلها 2026-10-31 (2FA اختيارية) | المالك: editorial + social-publishing + auth-rbac + push-notifications | الحزمة: `com.sabq.desk` | الحالة: نشط؛ جدول واحد إضافي منذ 2026-10-29 (`staff_desk_events`، §2-12).

## الملخص

توفّر طبقة `/api/v1/staff/*` الواجهة البرمجية الخلفية لتطبيق iOS المستقل للمنسوبين **«Sabq Desk»** (`com.sabq.desk`) لإدارة:
1. **الهوية والقدرات الحية (`GET /me`):** بيانات حساب الموظف الأساسية، أدواره، ومصفوفة صلاحياته الحية للتذاكر والنشر الاجتماعي.
2. **الصندوق الموحد (`GET /inbox`) والعدادات (`GET /unread-counts`):** دمج استفسارات المساهمين (التذاكر) ومقترحات النشر الاجتماعي (كتّاب الرأي والوكالات) في تدفق زمني واحد مرتب من الأحدث إلى الأقدم مع ترقيم بمؤشر معتم (Opaque Cursor Pagination).
3. **استفسارات المساهمين (`Tickets`):** قراءة سلسلة رسائل التذكرة، الرد باسم المنسوب مع نقل الحالة من `open` إلى `answered`، وتحديث حالة التذكرة (`open | answered | closed`).
4. **مقترحات النشر الاجتماعي على X (`Social`):** معاينة التغريدة المقترحة والكاتب/الوكالة وسجل المحاولات، والنشر الفوري (`publish`) أو الجدولة (`schedule`) أو الرفض (`reject` مع سبب إلزامي إلا عند سحب صاحب المقترح لمقترحه).
5. **إشعارات الدفع الفوري الموجهة لتطبيق الديسك (`com.sabq.desk`):** إرسال إشعارات APNs/FCM عبر `sendPushToUserApp(userId, 'com.sabq.desk', ...)` مع روابط عميقة `sabqdesk://ticket/<id>` و`sabqdesk://social/<id>` عند وصول تذكرة/رسالة جديدة أو مقترح نشر اجتماعي من كاتب رأي أو وكالة، و`sabqdesk://opinion/<articleId>` عند وصول مقال رأي جديد للمراجعة (2026-10-28)، مع عزل تام لإشعارات تطبيق القارئ (`com.sabq.sabqorg`).
6. **أدوات المشرفين (`ai_hub.view`) — 2026-10-25:** صحة النظام (`GET /system/health`)، تنبيهات الإدارة (`GET /alerts`)، وتفضيلات التنبيهات (`GET|PUT /me/alert-prefs`)، مع إشعارات دفع لتغيّر حالة نماذج الذكاء الاصطناعي وحدود الميزانية وفشل نشر التغريدات.
7. **أرصدة النماذج (`ai_hub.view`، والكتابة `ai_hub.manage`) — 2026-10-25:** `GET /system/balances` و`GET /system/balances/:provider` و`POST /system/balances/:provider/topup` و`PUT /system/balances/:provider/threshold` (§2-10)، مع إشعار دفع واحد عند عبور الرصيد إلى «منخفض» أو «حرج» ورابط `sabqdesk://balances/<provider>`.
8. **مركز التنبيهات (الجرس) — 2026-10-29:** `GET /notifications` و`GET /notifications/unread` و`POST /notifications/seen` و`POST /notifications/:id/read` (§2-12): خط زمني لأحداث التغريدات ومقالات الرأي والأخبار المنشورة عبر «نشر سبق»، مع إشعار دفع لأخبار «نشر سبق» (`desk.publisher_news`).
   - **توسعة 2026-11-10:** أنواع جديدة في الجرس: `news_bot_draft` (مسودة خبر من بوت، مع إشعار `desk.bot_draft`)، `news_draft` و`news_edit_request` (خبر مراسل وطلب تعديل)، و`ticket_message` في فئة جديدة `message` تُرسل فقط لمن يطلب `?v=2`. مسح لكل عضو على حدة: `POST /notifications/clear` (الجسم `{category?: all|tweet|opinion|news|message, v?}`) و`DELETE /notifications/:id`؛ يُخزَّن في صف العضو بـ`system_settings` ولا يحذف من `staff_desk_events`. مفتاحان جديدان في `/me/alert-prefs`: `botNews` (افتراضي مفعّل: مسودة أو خبر أو تغريدة من بوت بتوكن البيئة) و`publishFollow` (افتراضي مطفأ: `desk.tweet_scheduled` / `desk.tweet_published` / `desk.opinion_scheduled`). إشعار `desk.publisher_news` يحمل `linkUrl` ليفتح التطبيق الخبر مباشرة.

---

## 1) المصادقة وبوابة 2FA ونموذج الصلاحيات (Auth, 2FA & RBAC)

### أ) المصادقة بجلسة العضو (`Bearer`)
تعتمد جميع مسارات `/api/v1/staff/*` حصرياً على جلسة العضو الشخصية (`verifyMemberBearer` في `server/services/memberSessionService.ts`) الصادرة من:
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/verify-2fa`

```http
Authorization: Bearer <member_session_token>
X-Installation-Id: <ios_idfv_uuid>
Content-Type: application/json
```

- **رفض توكنات البوت (`botpub_*`):** لا يُسمح إطلاقاً باستخدام توكنات `botpub_*` على مسارات `/api/v1/staff/*`؛ أي طلب يحمل توكن `botpub_*` يُرفض فوراً بـ `401 Unauthorized` (`code: "unauthorized"`).
- **عدم التخزين المؤقت:** ترسل جميع مسارات `/api/v1/staff/*` الترويسة `Cache-Control: private, no-store`.

### ب) المصادقة الثنائية اختيارية (منذ 2026-10-31)
كانت إلزامية حتى 2026-10-31، ثم صارت اختيارية بقرار المالك، مثل لوحة الويب وتطبيق «سبق» (`/api/v1/editorial`). السيرفر لم يعد يرد بـ `403 two_factor_required`، و`/me` يعيد قيمة `twoFactorEnabled` الفعلية. ما زال التطبيق يعرض `TwoFactorRequiredView` إن وصله هذا الرد، فلا يلزمه بناء جديد.

### ج) الصلاحيات الحية لكل طلب (Live RBAC per Request)
يُبطل الخادم كاش الصلاحيات المحلي ويعيد تقييم صلاحيات المستخدم الفعلية في كل طلب:

| المجال | المسارات | قاعدة الصلاحية (مطابقة للويب وBot Desk) |
|--------|----------|-----------------------------------------|
| **الهوية** | `GET /api/v1/staff/me` | جلسة عضو صالحة (يعيد مصفوفة `capabilities`) |
| **الصندوق والعدادات** | `GET /api/v1/staff/inbox`، `GET /api/v1/staff/unread-counts` | `canTickets` (عند `type=ticket`) أو `social_publish.view_log` (عند `type=social`) أو أحدهما على الأقل (عند `type=all`) |
| **التذاكر** | `GET /tickets/:id`، `POST /tickets/:id/reply`، `PATCH /tickets/:id/status` | `canUserViewOpinionDesk` / `isOpinionDeskViewer` (المحررون `editor` والمسؤولون `SUPERUSER_ROLE_NAMES`) |
| **عرض المقترح الاجتماعي** | `GET /social/:id` | `social_publish.view_log` |
| **نشر المقترح فوراً** | `POST /social/:id/publish` | `social_publish.publish_now` |
| **جدولة المقترح** | `POST /social/:id/schedule` | `social_publish.schedule` |
| **رفض المقترح** | `POST /social/:id/reject` | `social_publish.manage_scheduled` **أو** `social_publish.create` |
| **صحة النظام وتنبيهات الإدارة وتفضيلاتها وأرصدة النماذج** | `GET /system/health`، `GET /alerts`، `GET`/`PUT /me/alert-prefs`، `GET /system/balances[/:provider]` | `ai_hub.view` (`capabilities.canSystemHealth` / `canAdminAlerts`)؛ بدونها `403 forbidden` |
| **شبكة البوتات (استوديو البوتات)** | `GET /agent-studio`، `GET`/`POST /agent-studio/agents/:id/messages`، `POST …/run`، `POST …/actions/:actionId/decide`، `PATCH …/status` | `agent_studio.view` للقراءة، و`agent_studio.chat` للمحادثة و«شغّل الآن» و«نفّذ / إلغاء»، و`agent_studio.manage` للإيقاف والاستئناف (`capabilities.canAgentStudio`)؛ بدونها `403 forbidden` |
| **حفظ شحنة/ميزانية أو حد تنبيه رصيد** | `POST /system/balances/:provider/topup`، `PUT /system/balances/:provider/threshold` | `ai_hub.view` + `ai_hub.manage` (`capabilities.canManageBalances`)؛ من يملك العرض فقط يرد `403 forbidden` برسالة «تحديث الأرصدة وحدود التنبيه يتطلب صلاحية إدارة مركز الذكاء الاصطناعي» |

### د) سجل التدقيق (`activity_logs`) ومحددات المعدل
- **التدقيق:** تُسجَّل كل عملية كتابة (`ticket_reply`, `ticket_status_update`, `social_post_publish`, `social_post_schedule`, `social_post_reject`, `staff_alert_prefs_update`) في جدول `activity_logs` مع:
  - `metadata.channel = "staff-app"`
  - `metadata.userId` = معرّف المستخدم
  - `metadata.installationId` = قيمة الترويسة `X-Installation-Id` (إن أُرسلت من التطبيق)
- **محدد المعدل (Rate Limit):** عمليات النشر الاجتماعي (`publish` / `schedule` / `reject`) محددة بـ **20 عملية لكل 5 دقائق لكل مستخدم** (`429 { code: "rate_limited", message: "..." }`).

---

## 2) المسارات (Endpoints)

### 1. `GET /api/v1/staff/me`
يعيد البيانات الأساسية للموظف، قائمة أدواره، ومصفوفة القدرات:

```json
{
  "id": "user-uuid",
  "email": "editor@sabq.org",
  "name": "ماجد العتيبي",
  "firstName": "ماجد",
  "lastName": "العتيبي",
  "profileImageUrl": "https://media.sabq.org/avatars/editor.webp",
  "role": "editor",
  "twoFactorEnabled": true,
  "user": {
    "id": "user-uuid",
    "email": "editor@sabq.org",
    "name": "ماجد العتيبي",
    "firstName": "ماجد",
    "lastName": "العتيبي",
    "profileImageUrl": "https://media.sabq.org/avatars/editor.webp",
    "role": "editor",
    "twoFactorEnabled": true
  },
  "roles": ["editor"],
  "capabilities": {
    "canTickets": true,
    "canSocial": {
      "view": true,
      "publish": true,
      "schedule": true,
      "reject": true
    },
    "canSystemHealth": true,
    "canAdminAlerts": true,
    "canManageBalances": true,
    "canOpinion": { "view": true, "schedule": true, "publish": true, "returnToWriter": true }
  },
  "alertPrefs": { "aiAlerts": true, "adminAlerts": false }
}
```
- `canSystemHealth` و`canAdminAlerts` كلاهما = `ai_hub.view`.
- `canManageBalances` = `ai_hub.view` و`ai_hub.manage` معاً (حفظ الشحنات والميزانية وحدود التنبيه في §2-10). الخوادم الأقدم لا ترسله، فيعدّه التطبيق `false`.
- `canOpinion` (منذ 2026-10-28، `computeStaffOpinionCapabilities` في `shared/staffApp.ts`): `view` = `opinion.review` أو `articles.schedule`؛ `schedule` = `articles.schedule` أو `articles.publish`؛ `publish` = `articles.publish`؛ `returnToWriter` = `opinion.review` أو `articles.edit_any`. كل فعل يشترط `view` أيضاً. الخوادم الأقدم لا ترسله، فيعدّه التطبيق كله `false`.
- `canAgentStudio` (منذ 2026-12-01) = `{ view, chat, manage }` من `agent_studio.view` و`agent_studio.chat` و`agent_studio.manage`، وكل فعل يشترط `view`. `view` يجعل «البوتات» أول تبويب في التطبيق مكان «النظام». الخوادم الأقدم لا ترسله فيعدّه التطبيق كله `false`.
- `canPublisherNews` (منذ 2026-10-29) = `articles.publish`: يفتح تبويب «أخبار» في مركز التنبيهات وإشعار أخبار «نشر سبق». الخوادم الأقدم لا ترسله فيعدّه التطبيق `false`.
- `canNews` (منذ 2026-10-31) = `articles.publish`: يمهّد لتبويب «الأخبار» (مسودات المراسلين وطلبات التعديل) في المرحلة 1. `canReport` = دور مراسل (`reporter | correspondent | journalist`) و`canWrite` = دور كاتب رأي (`opinion_author | columnist | article_author | article_writer | writer | author`)، بالقواعد نفسها في `POST /api/v1/articles/submit` (`classifyMobileSubmitter` في `shared/mobileSubmission.ts`). الخوادم الأقدم لا ترسلها فيعدّها التطبيق `false`.
- `alertPrefs` يُعاد لكل عضو (منذ 2026-10-26): `{ aiAlerts, adminAlerts, writerMessages, socialProposals, opinionDrafts, publisherNews, quietHours }`. إن تعذّرت قراءته تُعاد القيم الافتراضية (كلها مفعّلة، `quietHours: "off"`) بدل إفشال `/me`.

### 2. `GET /api/v1/staff/inbox`
يعيد قائمة موحدة من التذاكر ومقترحات النشر الاجتماعي مرتبة من الأحدث إلى الأقدم (`updatedAt DESC`).

مقترحات النشر المعروضة: `draft | scheduled | processing` دائماً، و`published | failed` لآخر 24 ساعة؛ المرفوض (`canceled`) لا يظهر. استثناء السجل (2026-10-25): إذا طُلب `status=published` أو `status=canceled` (أو قائمة منهما فقط) يُعاد السجل كاملاً (أحدث 200 مقترح) لتبويبَي «منشور» و«مرفوض» في التطبيق. عناصر `canceled`/`failed` تحمل `lastError` (سبب الرفض أو آخر خطأ نشر)، وهو `null` لغيرها. عناصر النشر تحمل `scheduledAt` و`publishedAt` (ISO أو `null`). `hasUnread` وعدّاد `social` في `/unread-counts` للمسودات (`draft`) فقط.

**معاملات الاستعلام (Query Parameters):**
- `type`: `all | ticket | social` (افتراضي `all`)
- `status`: فلتر اختياري بالحالة (`open | answered | closed | draft | scheduled | processing | published | failed | canceled`)، أو قائمة مفصولة بفواصل مثل `draft,processing,failed` (تبويب «بانتظارك»)
- `unread`: فلتر اختياري بغير المقروء (`true | false | 1 | 0`)
- `q`: بحث نصي اختياري في العنوان/المعاينة/اسم المرسل
- `cursor`: مؤشر معتم (`opaque base64url cursor`) للصفحة التالية
- `limit`: عدد العناصر في الصفحة (`1..50`، افتراضي `20`؛ أي قيمة `> 50` تُرفض بـ `400 validation_error`)

**نموذج الاستجابة:**
```json
{
  "items": [
    {
      "id": "social-post-uuid",
      "kind": "social",
      "title": "انطلاق المؤتمر التقني بالرياض",
      "previewText": "تغريدة وكالة الأنباء حول المؤتمر التقني",
      "preview": "تغريدة وكالة الأنباء حول المؤتمر التقني",
      "sender": {
        "id": "pub-uuid",
        "name": "وكالة الأفق",
        "kind": "agency",
        "roleKind": "agency"
      },
      "createdAt": "2026-10-24T13:00:00.000Z",
      "updatedAt": "2026-10-24T15:00:00.000Z",
      "status": "draft",
      "hasUnread": true,
      "deeplink": "sabqdesk://social/social-post-uuid",
      "scheduledAt": null,
      "publishedAt": null,
      "article": {
        "id": "art-uuid",
        "title": "انطلاق المؤتمر التقني بالرياض",
        "url": "https://sabq.org/article/tech-conf",
        "imageUrl": null
      }
    },
    {
      "id": "ticket-uuid",
      "kind": "ticket",
      "title": "استفسار عن موعد المقال",
      "previewText": "هل ينشر مقالي غداً؟",
      "preview": "هل ينشر مقالي غداً؟",
      "sender": {
        "id": "writer-uuid",
        "name": "د. خالد العتيبي",
        "kind": "writer",
        "roleKind": "opinion_author",
        "avatarUrl": "https://media.sabq.org/avatars/writer.jpg"
      },
      "createdAt": "2026-10-24T10:00:00.000Z",
      "updatedAt": "2026-10-24T14:00:00.000Z",
      "status": "open",
      "hasUnread": true,
      "deeplink": "sabqdesk://ticket/ticket-uuid"
    }
  ],
  "nextCursor": "eyJ0IjoiMjAyNi0xMC0yNFQxNDowMDowMC4wMDBaIiwia2luZCI6InRpY2tldCIsImlkIjoidGlja2V0LXV1aWQifQ",
  "hasMore": false
}
```
> ملاحظة: حقل `sender.kind` يأخذ إحدى القيم الموحدة: `"writer" | "reporter" | "agency" | "organization"` (`organization` = حساب منسوب غير كاتب ولا مراسل). `sender.avatarUrl` رابط `https` مطلق (صورة الشخص أو شعار الوكالة) أو `null` (`safeStaffAvatarUrl` في `shared/staffApp.ts`)؛ قد يغيب في الخوادم الأقدم.

### 3. `GET /api/v1/staff/unread-counts`
يعيد أعداد العناصر غير المقروءة/المعلقة حسب صلاحيات الموظف:
```json
{
  "tickets": 3,
  "social": 2,
  "total": 5
}
```

### 4. مسارات التذاكر (`Tickets`)
- **`GET /api/v1/staff/tickets/:id`**
  يعيد `{ ticket, messages }`: تفاصيل التذكرة وكامل رسائل المحادثة مرتبة زمنياً، ويحدّث `lastReadByAdminAt`. يحمل `ticket.sender` الشكل نفسه في الصندوق `{ id, name, kind, roleKind, avatarUrl }` (`buildStaffTicketDetailSender` في `server/services/staffAppService.ts`) مع `ticket.deeplink`.
  ويحمل أيضاً `writerContext` (أو `null`) حين يكون المرسل كاتب رأي أو زاوية: `{ lastPublishedAt, nextScheduledAt, hasPendingDraft }` من `getWriterOpinionContext` في `server/services/staffOpinionDeskService.ts`، ويعرضه التطبيق سطراً فوق المحادثة («آخر مقال نُشر له…»). فشل حسابه لا يفشل الطلب.
- **`POST /api/v1/staff/tickets/:id/reply`**
  الجسم: `{ "message": "نص الرد", "parentMessageId"?: "msg-id" }`.
  ينشر الرد باسم الموظف (`senderRole = "admin"`) وينقل التذكرة من `open` إلى `answered`، ويرفض التذكرة المغلقة بـ `400 { code: "ticket_closed" }`.
- **`PATCH /api/v1/staff/tickets/:id/status`**
  الجسم: `{ "status": "open" | "answered" | "closed" }`.

### 5. مسارات النشر الاجتماعي (`Social`)
- **`GET /api/v1/staff/social/:id`**
  يعيد `{ post, preview, author, agency, article, sender, attempts, deeplink }`.
- **`POST /api/v1/staff/social/:id/publish`**
  الجسم: `{}` (فارغ). يطالب بالمنشور ذرياً (`claimPostForImmediatePublish`) وينشره عبر `publishClaimedPost`. يعيد `409 conflict` إذا كان المنشور قيد النشر أو منشوراً مسبقاً.
- **`POST /api/v1/staff/social/:id/schedule`**
  الجسم: `{ "scheduledAt": "2026-10-25T19:30:00+03:00" }` (صيغة ISO-8601 مع المنطقة الزمنية؛ يرفض الأوقات في الماضي بـ `400 validation_error`).
- **`POST /api/v1/staff/social/:id/reject`**
  الجسم: `{ "reason": "سبب الرفض" }` (حتى 1000 حرف، يُقلَّم). السبب **إلزامي** بالقاعدة نفسها في إلغاء الويب (`resolveCancelReason`، انظر §9): جسم فارغ أو `reason` فارغ/مسافات من غير صاحب المقترح يرد `400 { code: "validation_error", message: "اكتب سبب الرفض" }` دون لمس الصف؛ صاحب المقترح (`createdByUserId` = المستخدم) يسحبه بلا سبب (`reason = null`). المسار البديل `/social/posts/:id/reject` مثله. يلغي المقترح (`status = "canceled"`) عبر `cancelPost` ويشعر الكاتب أو الوكالة.
- **`POST /api/v1/staff/social/:id/return-to-draft`**
  الجسم: `{}` (فارغ). يعيد المقترح إلى «بانتظار القرار» (`draft`) عبر `returnPostToDraft`: من `scheduled` (إلغاء الجدولة، يحتاج `canSocial.schedule`) أو من `canceled` (التراجع عن الرفض، يحتاج `canSocial.reject`). يمسح `scheduledAt` و`lastError` و`canceledByUserId` ويصفّر `attempts`. أي حالة أخرى ترد `409 conflict` دون لمس الصف. يُسجَّل في التدقيق بـ `social_post_return_to_draft`. لا يرسل إشعاراً لصاحب المقترح.

### 6. `GET /api/v1/staff/system/health` (`ai_hub.view`)
لقطة صحة نماذج الذكاء الاصطناعي والميزانيات (`server/services/staffSystemHealthService.ts`):
```json
{
  "generatedAt": "2026-10-25T09:00:00.000Z",
  "lastCheckAt": "2026-10-25T08:55:00.000Z",
  "summary": { "status": "partial", "title": "تعطّل جزئي", "detail": "..." },
  "aiAlertsEnabled": true,
  "models": [
    {
      "provider": "openai", "providerLabel": "OpenAI", "modelId": "gpt-5.1",
      "status": "down", "rawStatus": "quota_exceeded",
      "lastCheckAt": "2026-10-25T08:55:00.000Z", "since": "2026-10-25T08:40:00.000Z",
      "cooldownUntil": null,
      "lastError": { "code": "insufficient_quota", "message": "..." },
      "requests24h": 120, "failures24h": 14
    }
  ],
  "budgets": [
    { "id": "budget-uuid", "label": "...", "limitUsd": 500, "spentUsd": 410.5, "percent": 82, "period": "monthly" }
  ]
}
```
- `models[].status`: `up | degraded | down` (`quota_exceeded` ← `down`). `summary.status`: `ok | partial | down`.
- `lastError.message` مختصرة إلى 140 حرفاً مع حجب ما يشبه المفاتيح والتوكنات (`shortenAiError`).
- `aiAlertsEnabled` = تفضيل `aiAlerts` للمستخدم الحالي.

### 7. `GET /api/v1/staff/alerts` (`ai_hub.view`)
تنبيهات الإدارة المجمّعة (`server/services/staffAdminAlertsService.ts`). كل مصدر مستقل ولا يُسقط فشلُه البقية، بحد أقصى 50 عنصراً:
```json
{
  "generatedAt": "2026-10-25T09:00:00.000Z",
  "counts": { "urgent": 2, "info": 1 },
  "items": [
    {
      "id": "social_failed:post-uuid",
      "kind": "social_failed",
      "severity": "urgent",
      "title": "فشل نشر تغريدة",
      "body": "...",
      "occurredAt": "2026-10-25T08:30:00.000Z",
      "deeplink": "sabqdesk://social/post-uuid",
      "action": { "type": "retry_social", "postId": "post-uuid" }
    }
  ]
}
```
- `kind`: `social_failed` (آخر 72 ساعة) | `agency_balance_low` | `breaking_expiring` (خلال ساعتين) | `breaking_expired` (من صف `system_settings` `staff_app.breaking_expired_recent`) | `ai_incident` | `ai_budget` (≥ 80%).
- `severity`: `urgent | info`. `action`: `{ type: "retry_social", postId }` (فقط لمن يملك `canSocial.publish`) | `{ type: "open_system" }` | `null`.

### 8. `GET` / `PUT /api/v1/staff/me/alert-prefs` (كل عضو)
- **`GET`** يعيد `{ "aiAlerts": true, "adminAlerts": true }`. غياب الصف = الاثنان مفعّلان.
- **`PUT`** الجسم: `{ "aiAlerts"?: boolean, "adminAlerts"?: boolean, "writerMessages"?: boolean, "socialProposals"?: boolean, "opinionDrafts"?: boolean, "publisherNews"?: boolean, "quietHours"?: "off" | "night" | "offhours" }` (`staffAlertPrefsUpdateSchema` صارم؛ قيمة غير صالحة ← `400 validation_error`). منذ 2026-10-26 متاح لكل عضو؛ مفتاحا `aiAlerts`/`adminAlerts` لا أثر لهما إلا لمن يملك `ai_hub.view`.
- **الساعات الهادئة** (بتوقيت الرياض): `night` = 23:00–07:00، `offhours` = 17:00–08:00. كل إشعار ديسك خلالها يُرسل بـ `interruption-level: passive` وبلا صوت، فيبقى في مركز الإشعارات دون إزعاج. لا يُؤجَّل ولا يُجمع.
- **موجز الصباح** (`morningDigest`، منذ 2026-11-09، الافتراضي مفعّل؛ مقبول في `PUT` ويعود في `GET`): إشعار واحد يومياً الساعة 08:00 بتوقيت الرياض بما ينتظر قرار العضو. انظر § 4 ب-4.
- **رسائل الكتّاب** (`writerMessages`) و**مقترحات X** (`socialProposals`) و**مقالات الرأي** (`opinionDrafts`، منذ 2026-10-28، الافتراضي مفعّل) تخص إشعار الجوال فقط؛ الصندوق الداخلي والبريد لا يتغيران. يعيد التفضيلات بعد الحفظ ويُسجَّل `staff_alert_prefs_update`.
- التخزين: صف `system_settings` بالمفتاح `staff_app.alert_prefs:<userId>` (الفئة `staff_app`) بلا تغيير مخطط. الحفظ upsert ذري يدمج الحقول المرسلة فقط في قيمة jsonb المخزنة (`stored || patch`)، فلا يعيد طلبان متزامنان يغيّر كل منهما مفتاحاً مختلفاً تفعيلَ الآخر. جسم بلا حقول منطقية لا يكتب شيئاً ويعيد القيمة الحالية.

### 9. سبب الرفض في إلغاء الويب ورفض المكتب
`POST /api/social-publishing/posts/:id/cancel` (لوحة التحكم) و`POST /api/v1/staff/social/:id/reject` (تطبيق المكتب) يشترطان `reason` غير فارغ إلا إذا كان الملغي هو صاحب المقترح (`resolveCancelReason` ← `400 "اكتب سبب الرفض"`). يُخزَّن السبب في `lastError` ويظهر في تبويب «مرفوض» مع `canceledBySelf`.

---

### 10. أرصدة النماذج `/api/v1/staff/system/balances*` (القراءة `ai_hub.view`، الكتابة `ai_hub.manage`)
الخدمة: `server/services/aiBalanceService.ts` (الجلب والتخزين) و`server/services/aiBalanceMath.ts` (حساب نقي مختبَر). القراءة محروسة مثل `/system/health` (`capabilities.canSystemHealth`)؛ وحفظ الشحنة/الميزانية وحد التنبيه يتطلب أيضاً `ai_hub.manage` (`capabilities.canManageBalances`) وإلا `403 forbidden`. كل استجابة (القائمة، التفاصيل، الكتابة) تحمل `canManage` للمستخدم الحالي، فيخفي التطبيق «تحديث الرصيد» و«تعديل الميزانية» و«اضبطه» و«حدود التنبيه» و«تعديل» الحد حين تكون `false`. والمزوّد خارج القائمة البيضاء (`deepseek | openai | anthropic | gemini | elevenlabs`) يرد `404 not_found`.

| المزوّد | `kind` | المصدر | المفتاح |
|---|---|---|---|
| DeepSeek | `actual` | `GET https://api.deepseek.com/user/balance` (رصيد فعلي بالدولار، وCNY إن لم يوجد دولار) | `DEEPSEEK_API_KEY` |
| ElevenLabs | `actual` (`unit: "characters"`) | `GET https://api.elevenlabs.io/v1/user/subscription` (الأحرف المتبقية وموعد التجدد) | `ELEVENLABS_API_KEY` |
| OpenAI | `estimated` | آخر شحنة/رصيد أدخله المدير − الصرف منذه. الصرف من `GET https://api.openai.com/v1/organization/costs` (`Bearer OPENAI_ADMIN_KEY`، `spendSource: "provider_admin_api"`)، وعند غياب المفتاح أو فشل الطلب من تكاليف سبق المسجّلة (`ai_usage_logs` / `ai_usage_daily`، `spendSource: "tracked"`) | `OPENAI_ADMIN_KEY` (الإنتاج على Render) |
| Anthropic | `estimated` | الشحنة − الصرف المسجّل في سبق فقط (حساب Individual Org بلا مفتاح إداري). يبقى دعم اختياري لـ `ANTHROPIC_ADMIN_KEY` عبر `cost_report` إن ضُبط مستقبلاً | — (اختياري `ANTHROPIC_ADMIN_KEY`) |
| Gemini | `budget` | الصرف المسجّل في سبق هذا الشهر مقابل ميزانية شهرية يضعها المدير (ليس فوترة Google Cloud) | — |

وجود مفتاح المزوّد العادي (`*_API_KEY`) يحدد فقط إن كان المزوّد مفعّلاً؛ لا تُسجَّل قيم المفاتيح ولا تُعاد، وأخطاء المزوّد تُختصر بحجب ما يشبه المفاتيح (`error`، 120 حرفاً).

**التخزين (بلا جداول ولا ترحيلات)** في `system_settings` بفئة `staff_app`: `staff_app.ai_balance:<provider>` (الحد، خط الأساس، الميزانية، سجل الشحنات)، `staff_app.ai_balance_snapshots:deepseek` (آخر رصيد لكل يوم لاستنتاج الصرف اليومي)، `staff_app.ai_balance_alert:<provider>` (آخر مستوى أُشعر به). ذاكرة مؤقتة 10 دقائق لكل مزوّد، وتُحدَّث فوراً بعد أي كتابة.

- **`GET /api/v1/staff/system/balances`**
```json
{
  "generatedAt": "2026-10-25T09:00:00.000Z",
  "canManage": true,
  "summary": { "critical": 1, "low": 1, "notConfigured": 1, "attention": 3, "text": "رصيد DeepSeek شبه نافد، وOpenAI تحت حدّك. Anthropic لم يُضبط رصيده بعد." },
  "providers": [
    {
      "provider": "openai", "label": "OpenAI", "kind": "estimated", "unit": "usd",
      "state": "low", "reason": null,
      "amount": 86.3, "total": 500, "fraction": 0.17, "remaining": null,
      "threshold": { "low": 100, "critical": 25, "presets": [50, 100, 200], "isDefault": false },
      "todaySpend": 14.2, "monthSpend": 380.4, "spendUnit": "usd", "spentSinceBaseline": 413.7,
      "daysLeft": 6.1, "resetsAt": null,
      "baseline": { "amount": 500, "at": "2026-10-02T09:00:00.000Z" },
      "lastTopup": { "mode": "add", "amount": 500, "topupAt": "2026-10-02T09:00:00.000Z", "byName": "..." },
      "spendSource": "provider_admin_api", "canUpdateBalance": true,
      "fetchedAt": "2026-10-25T09:00:00.000Z", "error": null
    }
  ]
}
```
  - `state`: `healthy | low | critical | not_configured | unavailable`، و`reason`: `missing_key | no_topup | no_budget | fetch_failed | null`. الترتيب: حرج ثم منخفض ثم غير مضبوط ثم غير متاح ثم جيد.
  - `amount`: المتبقي (فعلي/تقديري)، وللميزانية المصروف هذا الشهر؛ `remaining` للميزانية فقط (الميزانية − المصروف) وعليه تُقاس الحالة.
  - `threshold.low` بوحدة المزوّد (دولار، أو أحرف لـ ElevenLabs)، و`critical` = ربع الحد.
  - `daysLeft` بمعدل الصرف اليومي الأخير؛ `resetsAt` لتجدد باقة ElevenLabs.
- **`GET /api/v1/staff/system/balances/:provider`** — الشكل نفسه مع `series` (آخر 30 يوماً `[{ "date": "2026-10-25", "value": 14.2 }]` بتوقيت UTC اليومي وبوحدة `spendUnit`) و`topups` (سجل الشحنات `{ mode, amountUsd, topupAt, savedAt, byUserId, byName, balanceAfterUsd }`).
- **`POST /api/v1/staff/system/balances/:provider/topup`**
  الجسم (`strict`): `{ "mode": "add" | "set" | "budget", "amountUsd": 500, "topupAt": "2026-10-25T12:00:00+03:00"?, "threshold": 100? }`. `add` يضيف شحنة إلى الرصيد التقديري الحالي، و`set` يضبط الرصيد الحالي كما في لوحة المزوّد (OpenAI/Anthropic فقط)، و`budget` يضبط ميزانية Gemini الشهرية. وضع غير مناسب للمزوّد يرد `400 validation_error` مع `details.reason`. يعيد عرض المزوّد المحدّث، ويُسجَّل في التدقيق بـ `ai_balance_topup`.
- **`PUT /api/v1/staff/system/balances/:provider/threshold`**
  الجسم (`strict`): `{ "threshold": 100 }` بوحدة المزوّد. يعيد عرض المزوّد المحدّث، ويُسجَّل بـ `ai_balance_threshold`.

**التنبيهات:** وظيفة `aiProviderHealthCheck` (القائد فقط، كل 5 دقائق) تستدعي `evaluateAiBalanceAlerts` في `staffAiAlertPush.ts`: إشعار واحد لكل عبور إلى `low` أو `critical` (المستوى يُحجز ذرياً حتى لا ترسله نسختان)، والعودة إلى «جيد» تعيد التسليح. التفضيل `aiAlerts`، `type: "ai_status"`، الرابط `sabqdesk://balances/<provider>`، `collapseId: desk-ai-balance-<provider>`، و`time-sensitive` للحرج. أول تقييم لمزوّد لا صف تنبيه له (أول تشغيل بعد النشر، أو أول ضبط لمزوّد كان غير مضبوط) يخزّن مستواه الحالي بصمت دون إشعار، فلا يصل سيل إشعارات لمزوّدين منخفضين أصلاً؛ الإشعار يبدأ من العبور التالي. ما يزال الرصيد المنخفض ظاهراً في القائمة وشريط التنبيه داخل التطبيق.

### 11. تبويب «الرأي» `/api/v1/staff/opinion/*` (منذ 2026-10-28)

المنطق في `server/services/staffOpinionDeskService.ts` (الاستعلامات والأفعال)، و`staffOpinionBoard.ts` (توزيع خالص على المواعيد)، و`opinionSlotClash.ts` (تعارض خالص). كل كتابة بمحدد `STAFF_APP_OPINION_RATE_LIMIT` (افتراضي 30 / 5 دقائق لكل عضو) وتُسجَّل في التدقيق.

| المسار | الصلاحية | الوصف |
|---|---|---|
| `GET /opinion/board?weekStart=YYYY-MM-DD` | `canOpinion.view` | سبعة أيام بتوقيت الرياض من اليوم (أو `weekStart` ضمن ±60 يوماً): `{ weekStart, days:[{date, weekday, counts:{draft,prep,scheduled,missing}}], slots, unslotted, pendingCount }` |
| `GET /opinion/:id` | `view` | `{ item, nextSlot }` بالشكل نفسه؛ `404` إن لم يعد المقال بانتظار المكتب |
| `GET /opinion/:id/content` | `view` | «استعراض المقال» (منذ 2026-10-28): نص المقال كما سيقرؤه القراء `{ id, title, subtitle, slug, status, content (HTML), excerpt, imageUrl, isAiGeneratedImage, category, … , publicUrl }`؛ `publicUrl` (`<PUBLIC_SITE_URL>/opinion/<slug>`) يُرسل للمنشور فقط و`null` للمسودة والمجدول؛ `Cache-Control: private, no-store`؛ `404` إن لم يوجد أو ليس مقال رأي (`getStaffOpinionPreview`) |
| `GET /opinion/:id/slot-check?scheduledAt=ISO` | `schedule` | `{ scheduledAt, warnings }` بلا كتابة |
| `POST /opinion/:id/schedule` | `schedule` | `{ "mode": "fixed_slot" }` (الموعد الثابت القادم) أو `{ "scheduledAt": ISO+offset }`؛ يعيد `{ article, scheduledAt, warnings }`؛ تدقيق `staff_opinion_schedule` |
| `POST /opinion/:id/publish` | `publish` | نشر فوري (جسم فارغ)؛ يقبل `pending_review` و`approved` ويثبت الاعتماد؛ `409` إن كان منشوراً؛ تدقيق `staff_opinion_publish` |
| `POST /opinion/:id/return-to-writer` | `returnToWriter` | `{ "note": "…" }` من 3 إلى 2000 حرف إلزامي ← `needs_changes` + `draft` + إشعار وبريد للكاتب؛ تدقيق `staff_opinion_return_to_writer` |
| `POST /opinion/:id/renotify` | `view` (`opinion.review` أو `articles.schedule`) | «أعد التنبيه» (منذ 2026-10-28): يعيد إرسال push تطبيق الديسك (`desk.opinion_draft`) وبريد بوت «مكتب سبق» (`[sabq-desk] type=opinion_draft id=<articleId>`) لمسودة رأي **بانتظار المراجعة** فقط، عبر `notifyOpinionDraftDeskChannels` وحدها: بلا إشعار للكاتب، بلا إشعارات المحررين داخل الموقع، بلا تغيير حالة أو كتابة على المقال. جسم فارغ. يعيد `{ ok: true, pushSent, emailSent, emailRecipients }` (`pushSent` عدد الأجهزة التي قبلت الدفع، `emailSent` قبل مزوّد البريد رسالة واحدة على الأقل). `404` إن لم يوجد أو ليس مقال رأي، `409 conflict` إن لم يكن `reviewStatus = pending_review`، `429 rate_limited` عند تكراره للمقال نفسه من العضو نفسه خلال 5 دقائق (`STAFF_APP_OPINION_RENOTIFY_RATE_LIMIT`، افتراضي 1؛ الطلبات الفاشلة لا تُحتسب)؛ تدقيق `staff_opinion_renotify` مع `pushSent/emailSent/emailRecipients` |
| `POST /opinion/:id/prepare` | `schedule` | «جهّز وجدول»: جسم فارغ (موعد الكاتب الثابت) أو `{ "scheduledAt": ISO+offset }` ← `202 { job }` ويعمل في الخلفية؛ ضغطة ثانية أثناء عملية جارية تعيد العملية نفسها؛ `409` إن لم يعد بانتظار المكتب أو فتحه زميل للتحرير أو لا موعد ثابت؛ تدقيق `staff_opinion_prepare_start` ثم `staff_opinion_prepare` بالنتيجة |
| `GET /opinion/:id/prepare` | `view` | `{ job }` حالة آخر تجهيز؛ `404` إن لم يُجهّز من قبل |

- **العنصر:** `{ writer: { id, name, avatarUrl, jobTitle, fixedSlot: { weekday, publishTime } | null }, slotAt, state, article: { id, title, status, submittedAt, scheduledAt, publishedAt } | null, deeplink }`. `status`: `new_draft` (بانتظار التحرير: `pending_review` أو مسودة موبايل قديمة)، `in_prep` (`approved` ولم يُجدول)، `scheduled`، و`published` للعرض فقط. `state`: `arrived | missing | scheduled | published | late`.
- **التوزيع:** لكل كاتب بموعد ثابت وصلت مادته خانة في يومه (نُشر ← مجدول ← مسودة). الخانة التي لم تصل مسودتها **لا تُرسل** منذ 2026-10-28، و`counts.missing` يبقى 0 للتوافق. ترتيب `slots`: بانتظار المكتب (`new_draft`/`in_prep`) أولاً، ثم المجدول، ثم المنشور، وداخل كل مجموعة بـ`slotAt`. ومجدولات أخرى في موعدها الفعلي، ومسودة زائدة لكاتب بموعد ثابت تأخذ موعده التالي، ومسودات من لا موعد ثابت له في `unslotted`. `pendingCount` = `new_draft` + `in_prep` (شارة التبويب).
- **الجدولة** تعيد استخدام `scheduleApprovedOpinionArticle` (ومنها قاعدة الفاصل الأسبوعي للكاتب نفسه ← `409`)، ثم إشعارات الويب نفسها. **التعارض** مع كاتب آخر في الدقيقة نفسها لا يمنع: يرد `200` مع `warnings: [{ code: "slot_clash", message, otherWriterName, otherArticleId }]`. يقبل جسم الجدولة `overrideWeeklyGap: true` لتخطي قاعدة الفاصل الأسبوعي بقرار المحرر (يرد `overrodeWeeklyGap`)، و`slot-check` يعيد أيضاً تحذير `writer_gap` (`blocking: true`) والحقل `weeklyGapConflict` ليتفق مع رفض `409`.
- **إعادة التنبيه (اختبار):** `curl -X POST https://api.sabq.org/api/v1/staff/opinion/<articleId>/renotify -H "Authorization: Bearer <member_session>" -H "X-Installation-Id: <id>"`. التنبيه الأصلي يطلقه `notifyOpinionArticleSubmittedForReview` عند كل إرسال (الويب، `POST /api/v1/articles/submit`، ومنذ 2026-10-28 `PUT /api/v1/articles/:id/resubmit` من الجوال عند عودة مقال رأي إلى `pending_review`).
- **تعديل العنوان قبل الجدولة (منذ 2026-11-09):** `PATCH /api/v1/staff/opinion/:id/title` بالجسم `{ "title": string, "expectedTitle"?: string }` (`expectedTitle` هو العنوان الذي بدأ العضو التعديل منه؛ إن غيّره زميل منذئذٍ ← `409`) (5–200 حرفاً بعد توحيد المسافات؛ `staffOpinionTitleSchema` في `shared/staffOpinionTitle.ts`)، بصلاحية `canOpinion.schedule` ومحدد إجراءات الرأي. يكتب العنوان فقط على مسودة رأي (`status=draft`)؛ المجدول والمنشور ← `409 conflict`، وكذلك قفل التحرير/قفل المسودات أو تغيّر المقال بين القراءة والكتابة. لا يغيّر `slug` ولا الحالة، ويحدّث `seo.metaTitle` فقط إن كان مطابقاً للعنوان القديم، ويسجّل نسخة في تاريخ المقال و`staff_opinion_edit_title` في سجل التدقيق. الرد `{ "article": { id, title, titleEdited } }`. علامة «عُدّل العنوان» تُحفظ في `system_settings` بالمفتاح `staff_app.opinion_title_edit:<articleId>` (مع عنوان الكاتب الأصلي) بلا تغيير مخطط، وتظهر في اللوحة والعنصر المفرد كحقل اختياري `article.titleEdited: true`. الملفات: `server/routes/staffOpinionTitle.ts`، `server/services/staffOpinionTitleService.ts`، `staffOpinionTitleFlags.ts`.
- **«جهّز وجدول»** (`server/services/staffOpinionPrepareService.ts`، والمنطق الخالص في `opinionPrepareText.ts`): (1) تدقيق العنوان والنص بـ`proofreadTitle`/`proofreadContent` وتطبيق التصحيحات على النص المرئي فقط؛ (2) نداء واحد عبر البوابة (الميزة `opinion-desk-prepare`) يولّد الموجز والنقاط الثلاث والكلمات المفتاحية وSEO والنشرة، ويختار التصنيف الأنسب من التصنيفات الظاهرة للقرّاء (بلا iFox ولا `ai-*`) ويضبط `categoryId` (منذ 2026-10-28؛ يبقى تصنيف الكاتب إن لم يطابق slug)، ويحترم `seoMetadata.manualOverride`، ولا يمس `excerpt` إن كتبه الكاتب؛ (3) صورة `gpt-image-2.5-sunburst` بمقاس 1536x864 وجودة medium عبر مسار صور محرر الويب، ووصفها بصيغة نافذة «صور GPT» نفسها (العنوان والموجز + نمط «تعبيري رمزي»، بلا مشهد يكتبه النموذج لأنه كان يغيّر أسلوب سبق كلياً — 2026-10-28)، **فقط إن لم تكن للمقال صورة**، مع `isAiGeneratedImage=true`؛ (4) حفظ واحد مشروط بنسخة المقال (`updatedAt`) وقفل التحرير، ونسخة في سجل المادة، ثم الجدولة بمنطق `POST /schedule` نفسه وإشعاراته. إن تعذرت الصورة يُجدول المقال بلا صورة (`image: failed`) ويذكر `message` السبب. الحالة `job = { articleId, status: running|done|failed, step: proofread|enrich|image|schedule, stepLabel, startedAt, finishedAt, scheduledAt, titleChanged, contentFixes, image: generated|kept|failed|null, categoryName, message }` محفوظة في `system_settings` (`staff_app.opinion_prep:<articleId>`) لتخدم أي نسخة من الخادم؛ عملية جارية لم تتقدم 8 دقائق تُعد منقطعة. عند الانتهاء يصل من ضغط الزر إشعار `desk.opinion_prepared` إلى `sabqdesk://opinion/<id>`.
- **النشر والإعادة** يكرران منطق `/api/dashboard/opinion/:id/publish` و`request-revision` في `routes.ts` (الذي بقي دون تعديل) بالدوال نفسها: إبطال الكاش، `createNotification`، `sendOpinionAuthorPublishEmail`/`sendOpinionAuthorRevisionEmail`، `notifyArticleStakeholders`.

### 12. مركز التنبيهات (الجرس) `/api/v1/staff/notifications*` (منذ 2026-10-29)

المنطق الخالص في `shared/staffNotifications.ts`، والتخزين والقراءة في `server/services/staffDeskEventsService.ts`، والجدول `staff_desk_events` (`migrations/20261029_staff_desk_events.sql`، `SELECT, INSERT` لـ`sabq_runtime`). الحدث يُسجَّل مرة واحدة للجميع (`dedupe_key` فريد)، وحالة القراءة لكل عضو في `system_settings` (`staff_app.notif_seen:<userId>` = `{ seenAt, readIds[≤200] }`)، فلا صف لكل عضو. التسجيل لا يرمي ولا يُفشل المسار الأصلي؛ إن لم يوجد الجدول بعد يُسجَّل تحذير مرة واحدة.

| النوع (`kind`) | الفئة | متى يُسجَّل | الزر |
|---|---|---|---|
| `tweet_draft` | `tweet` | إنشاء مسودة/مقترح تغريدة (`createDraftPost`، مقترح كاتب الرأي) | «مراجعة المسودة» ← `sabqdesk://social/<id>` |
| `tweet_scheduled` | `tweet` | `schedulePost` (الويب، المكتب، بوت الديسك، الناشر، بوت X)؛ موعد جديد = حدث جديد | «فتح التغريدة» |
| `tweet_published` | `tweet` | نجاح نشر التغريدة على X (`publishClaimedPost`) | «فتح التغريدة» |
| `opinion_draft` | `opinion` | إرسال مقال رأي للمراجعة (`notifyOpinionArticleSubmittedForReview`) | «مراجعة المقال» ← `sabqdesk://opinion/<id>` |
| `opinion_scheduled` | `opinion` | جدولة مقال رأي (`notifyOpinionAuthorArticleScheduled`) | «معاينة المقال» |
| `news_published` | `news` | نشر مسودة بوت (`publishBotDraft`، أو من المحرر، أو بالجدولة)، باسم الناشر | «فتح الخبر» ← رابط sabq.org |

| المسار | الوصف |
|---|---|
| `GET /notifications?category=all\|tweet\|opinion\|news&cursor=&limit=1..50` | `{ items, nextCursor, categories, counts:{all,tweet,opinion,news}, unreadCount, seenAt }`، آخر 30 يوماً، الأحدث أولاً. العنصر `{ id, kind, category, label, actionLabel, title, detail, actorName, targetId, linkUrl, deeplink, scheduledAt, createdAt, isUnread }`. فئة لا يملك العضو صلاحيتها ← `403 forbidden`؛ مؤشر غير صالح ← `400 validation_error` |
| `GET /notifications/unread` | `{ unreadCount (≤99), latest }` للجرس وسطر «آخر تنبيه» |
| `POST /notifications/seen` | «تعليم الكل كمقروء»: `seenAt = now` |
| `POST /notifications/:id/read` | فتح تنبيه واحد يعلّمه مقروءاً |

- **الظهور:** `tweet` لمن يملك `canSocial.view`، `opinion` لـ`canOpinion.view`، `news` لـ`canPublisherNews`. عضو بلا أي منها ← `403`.
- **غير المقروء:** بعد `seenAt` (أو آخر 24 ساعة لمن لم يفتح المركز قط) وليس في `readIds`.
- **الدفع:** أخبار «نشر سبق» فقط (`notifyStaffDeskOfPublisherNews`): `type: "desk.publisher_news"`، `deeplink: sabqdesk://notifications`، العنوان «خبر جديد من <الناشر>» والنص عنوان الخبر، لكل من يملك `articles.publish` عدا الناشر نفسه، التفضيل `publisherNews` + الساعات الهادئة. بقية الأحداث في القائمة فقط (مسودات الرأي ومقترحات X لها دفعها السابق).
- **مسودات البوت المنشورة من مكان آخر (منذ 2026-10-29):** مسودة أنشأها بوت (`source = bot`: «نشر سبق» أو قروك…) ثم نُشرت من محرر لوحة التحكم أو بالجدولة تُسجَّل أيضاً `news_published` عبر `recordBotDraftPublishedElsewhere`، المستدعاة من `notifyArticleStakeholders` عند كل `published`. الناشر: الوكالة ثم صاحب التوكن ثم اسم البوت. منع التكرار يمنع تسجيلها مرتين إن نُشرت عبر API البوت.

### 13. تبويب «الأخبار» `/api/v1/staff/news/*` (منذ 2026-10-31)

لمن يملك `articles.publish` (`capabilities.canNews`، وإلا `403 forbidden`). المنطق الخالص في `shared/staffNews.ts`، والقراءة والكتابة في `server/services/staffNewsDeskService.ts`، والمسارات في `server/routes/staffNewsDesk.ts` (مسجلة داخل `staffAppMobile.ts`). لا جداول جديدة ولا SQL. محدد المعدل للكتابة `STAFF_APP_NEWS_RATE_LIMIT` (الافتراضي 60 كل 5 دقائق لكل عضو). كل كتابة في `activity_logs` (`staff_app.news.publish|schedule|return` و`staff_app.edit_request.approve|reject`).

| المسار | الوصف |
|---|---|
| `GET /news?filter=all\|reporters\|edit_requests\|email` | `{ counts:{all,reporters,editRequests,email}, oldestAt, editRequestsReady, items }`. المسودات: أخبار غير رأي بحالة `draft` حُدّثت خلال 30 يوماً، و`reviewStatus = pending_review` أو (`null` ومصدرها `email`/`url`). العاجل أولاً ثم الأقدم، بحد 100. العنصر `kind: "draft"` (`channel: app\|web\|email`، `albumCount`، `isBreaking`، `lockedBy`) أو `kind: "edit_request"` (`fields`، `label`، `urgent`، `articleStatus`) |
| `GET /news/categories` | التصنيفات النشطة لقائمة «التصنيف» |
| `GET /news/:id` | المعاينة: النص والصورة والألبوم و`lockedBy` و`pendingEditRequestId` و`webEditUrl` و`updatedAt` |
| `POST /news/:id/publish` | `{ expectedUpdatedAt?, categoryId? }` ← نشر فوري (`runWithExclusiveBreaking`، `reviewStatus = approved`) ثم آثار النشر نفسها التي يستخدمها البوت (`queueBotDraftPublishEffects` بلا خصم رصيد الناشر) |
| `POST /news/:id/schedule` | `{ scheduledAt, expectedUpdatedAt?, categoryId? }`؛ الموعد بعد دقيقة على الأقل وخلال 60 يوماً |
| `POST /news/:id/return` | `{ note (3..2000) }` ← `needs_changes` مع الملاحظة، وإشعار المراسل وبريده |
| `GET /news/edit-requests/:id` | تفاصيل الطلب كما في الويب (`request`، `article`، `fields`، `contentEdits` مع `found`) |
| `POST /news/edit-requests/:id/approve` | `{ fields?, updateLine?, regenerate? }`؛ الخدمة نفسها التي يستخدمها الويب (`approveEditRequestWithEffects`) |
| `POST /news/edit-requests/:id/reject` | `{ reason (3..1000) }` يصل للمراسل |

- **التعارض:** كل كتابة مشروطة بقفل التحرير ونسخة المادة. خبر نُشر أو أُرشف، أو مقفل لمحرر آخر، أو حُفظ بعد فتح المعاينة ← `409` (`already_published` / `ARTICLE_LOCKED` / `ARTICLE_CHANGED`).
- **قبل SQL طلبات التعديل:** `editRequestsReady: false` وتختفي الطلبات من القائمة، ومساراتها ترد `503 EDIT_REQUESTS_NOT_READY`.

#### 13-1. الأخبار المحجوزة «بانتظار قرارك» `/api/v1/staff/holds*` (منذ 2026-12-07)

خبر طُلب نشره وفيه كلمة محظورة يُحفظ مسودة ويُحجز لرئيس التحرير (`publish_banned_word_holds`، الخدمة `server/services/publishHoldService.ts`، المسارات `server/routes/staffPublishHolds.ts`). القائمة لمن يملك `canNews`، والقرار لمن يملك `articles.approve_held` أو «*» (وإلا `403 forbidden`).

| المسار | الوصف |
|---|---|
| `GET /holds` | `{ canApprove, pending[] }`: الحجوزات المفتوحة للأخبار العربية (مقالات الرأي لا تظهر، قرارها من المحرر). |
| `POST /holds/:id/decide` | `{ action: "publish" \| "schedule" \| "delete" }`. النشر والجدولة بمسار المكتب نفسه، والجدولة للموعد الذي طلبه المحرر فقط، والحذف أرشفة قابلة للاسترجاع. `404` إن حُسم قبلك، `409` لمقال رأي أو خبر حُذف. |
| `POST /holds/:id/return` | `{ note? }`: يبقى مسودة ويصل المحرر تنبيه بالسبب. |

منذ 2026-12-10 («إحالة لرئيس التحرير»): كل عنصر في `pending[]` (وفي `publishHold` لشاشة الخبر) يحمل `kind: "banned_word" | "referral"` و`requestNote` (ملاحظة المحيل أو `null`). الإحالة `words: []`، وقرارها بالمسارات نفسها. على التطبيق عرض «إحالة» والملاحظة بدل «ورد فيه» حين `kind = "referral"`.

`GET /news/:id` يعيد أيضًا `publishHold` (`{ id, words, requestedScheduledAt, actorName, createdAt, canApprove }` أو `null`)، فيعرض التطبيق شريط الحجز وأزرار القرار بدل أزرار النشر. الإشعار `desk.publish_hold` (`sabqdesk://news/<articleId>`، مفتاح `newsDrafts`) يتبع اختيار «تصلني على» (`editorial.push_target`) كإشعار الخبر الجديد: مكتب سبق أو تطبيق «سبق» (`sabq://editorial/news/<id>`، نسخ iOS ≥ 10.5.0 وأندرويد ≥ 168) أو الاثنان.

### 14. العدّادات في طلب واحد `GET /api/v1/staff/counts` (منذ 2026-11-09)
طلب واحد عند فتح التطبيق بدل `/unread-counts` و`/alerts` و`/opinion/board` و`/news` و`/notifications/unread` لمجرد العدّ. استعلامات `COUNT` فقط بلا تحميل اللوحات، تعمل بالتوازي. المصادقة نفسها (`requireStaffAuth`) بلا شرط صلاحية على المسار: **كل عدّاد محجوب بصلاحية مساره الأصلي، وبلا صلاحية يعود `0`** (و`latest: null`). مصدر يفشل يعود `0` ويُسجَّل، ولا يُسقط الرد. لا تخزين مؤقت (`Cache-Control: private, no-store`). المسار في `server/routes/staffDeskCounts.ts`، الاستعلامات في `server/services/staffDeskCountsService.ts`، والمنطق الخالص في `shared/staffDeskCounts.ts`.

```json
{
  "inbox": { "tickets": 2, "social": 3, "total": 5 },
  "opinionPending": 4,
  "news": { "all": 8, "reporters": 5, "editRequests": 2, "email": 1 },
  "notifications": { "unreadCount": 7, "latest": null },
  "urgentAlerts": 1,
  "badge": 20,
  "generatedAt": "2026-11-09T07:00:00.000Z"
}
```

| الحقل | يطابق | الصلاحية |
|---|---|---|
| `inbox.tickets` | `tickets` في `/unread-counts` | `canTickets` |
| `inbox.social` | `social` في `/unread-counts` (مقترحات `draft`، حد 200) | `canSocial.view` |
| `opinionPending` | `pendingCount` في `/opinion/board` (جديدة + قيد التجهيز، آخر 45 يوماً) | `canOpinion.view` |
| `news.*` | `counts` في `/news` (المسودات حد 100، طلبات التعديل حد 200) | `canNews` |
| `notifications` | `/notifications/unread` (`unreadCount` حد 99، و`latest` بشكل عنصر الجرس) | أي تبويب من مركز التنبيهات |
| `urgentAlerts` | `urgentCount` في `/alerts` | `canAdminAlerts` |

- **`badge` (رقم أيقونة التطبيق):** كل ما ينتظر قرار العضو = `inbox.tickets + inbox.social + opinionPending + news.all +` غير المقروء في الجرس **دون** نوعَي `tweet_draft` و`opinion_draft` (العنصر نفسه محسوب من مصدره، فلا يُعدّ مرتين). `urgentAlerts` خارج الرقم (له شارته على «النظام»).
- **مع الإشعار:** كل دفع إلى حزمة الديسك وحدها على iOS (`desk.*` وتنبيهات المشرفين والتذاكر) يحمل `aps.badge` بالمجموع نفسه للمستلم (`getStaffDeskBadgeForUser`، يُحسب داخل `sendPushToUserApp`). فشل الحساب أو تجاوزه 3 ثوانٍ = إرسال بلا رقم. تطبيق القارئ وأندرويد لا يتأثران.
- **قبل SQL طلبات التعديل:** `news.editRequests = 0`.

### 15. نسخة الويب: `/api/desk/*` بجلسة لوحة التحكم (منذ 2026-11-30)

صفحة `sabq.org/desk` (`client/src/pages/desk/`) هي «مكتب سبق» في المتصفح. تستخدم **الموجّه نفسه** (`subRouter` في `server/routes/staffAppMobile.ts`) مركّبًا مرة ثانية على `/api/desk` (`deskWebRouter` في `splitRoutesIndex.ts`)، فكل مسار في هذا الملف متاح بالشكل نفسه تحت `/api/desk` بالصلاحيات والردود ذاتها.

- **المصادقة لا تختلط:** `deskWebRouter` يضع علامة `staffWebSession` على الطلب، فيتحقق `requireStaffAuth` من **جلسة Passport** (`req.isAuthenticated()` + `getStaffUserAccount`) ويتجاهل ترويسة `Authorization`. وعلى `/api/v1/staff` يبقى `Bearer` وحده ولا تُقبل جلسة الويب.
- **CSRF:** `/api/desk` غير معفى في `server/csrf.ts` (الإعفاء لـ `/api/v1/*` فقط)، فكل طلب كتابة من المتصفح يحمل `x-csrf-token` (يتكفل به `apiRequest`).
- **السجل:** كتابات الويب تُسجَّل في `activity_logs` بقناة `desk-web` بدل `staff-app`.
- **الفهرسة:** `/desk` ضمن `NOINDEX_PREFIXES` في `server/utils/noindexPaths.ts` و`functions/_middleware.js` (‏`private, no-store` و`noindex`).
- **لا SQL:** لا جداول ولا أعمدة جديدة.

### 16. غرفة الوكلاء `GET /api/desk/agents` (و`/api/v1/staff/agents`) — منذ 2026-11-30

قراءة فقط، لمن يملك قسم عمل واحدًا على الأقل (`canSeeDeskAgents`: `canSocial.view || canNews || canOpinion.view || canSystemHealth || canTickets`، وإلا 403). المنطق الخالص في `shared/deskAgents.ts` (يختبره `tests/unit/deskAgents.test.ts`)، والاستعلامات في `server/services/deskAgentsService.ts`، والمسار في `server/routes/deskAgents.ts`.

لا يوجد سجل تشغيل موحد للوظائف، فحالة كل وكيل مشتقة من **أثر عمله في جداوله** (COUNT وMAX فقط، بلا عناوين مواد ولا بيانات أشخاص)، عن يوم الرياض الحالي (`riyadhDayRange`):

| الوكيل | الشخصية | المصدر |
| --- | --- | --- |
| `tweets` بوت التغريدات | cloud | `social_posts` (المنشأ اليوم، و`draft` بانتظار القرار) |
| `schedule` مراقب الجدولة | sun | `articles` و`social_posts` بحالة `scheduled` قادمة |
| `push` مرسل الإشعارات | flame | `push_notification_logs` (الدفعات والمواضيع، دون `send_to_device`). قد لا يشمل إرسال APNs المباشر |
| `publisher` بوت النشر | drop | `articles` بمصدر `bot` نُشرت اليوم |
| `opinionPrep` مجهّز الرأي | star | مفاتيح `system_settings` ‏`staff_app.opinion_prep:*` المحدثة اليوم |
| `translator` المترجم | sprout | `en_articles` و`ur_articles` المربوطة بخبر عربي (`seo_metadata.sourceArticleId`) |
| `email` وكيل البريد | blob | `email_agent_processed` (المعالج اليوم، ومنه ما صار مسودة) |
| `duty` عين المناوبة | ghost | `content_duty_alerts` |

- **الحالة:** `working` إن كان آخر أثر خلال 10 دقائق، `waiting` إن كان له موعد قادم خلال 6 ساعات، وإلا `idle`. فشل استعلام وكيل يعيد `today=null` فتظهر حالته `unknown` («تعذّرت القراءة») ولا يسقط الرد.
- **الرد:** `{ generatedAt, agents: [{ id, name, mascot, role, state, now, today, lastAt, nextAt?, extra?, errors? }] }` مع `Cache-Control: private, no-store`. نسخة لكل نسخة خادم لمدة 20 ثانية (single-flight)، وهي قراءة غير مشتركة فلا تحتاج Redis.

#### 16-1. ماذا فعل الوكيل اليوم `GET …/agents/:id/today` — منذ 2026-12-01

الضغط على وكيل في التطبيق أو الويب يفتح نافذة بما فعله اليوم صفًّا صفًّا. الاستعلامات في `server/services/deskAgentDetailsService.ts` (قراءة فقط، حد 100 صف)، والصلاحية والملخص والتجميع في `shared/deskAgents.ts` (`canSeeDeskAgentDetail`، `summarizeDeskAgentDetail`).

| الوكيل | الصفوف | من يراها |
| --- | --- | --- |
| `publisher` | أخبار `source=bot` نُشرت اليوم، والناشر من `article_publish_operations.actor_key` (`personal:<userId>`) وإلا `submitter_id`؛ شرائح لكل ناشر | `canNews` أو `canPublisherNews` |
| `translator` | صفوف `en_articles`/`ur_articles` اليوم مع عنوان الخبر العربي، «آلي» أو «يدوي» (`seo_metadata.trigger` و`generatedBy`)؛ مربعا English/اردو | `canNews` أو `canPublisherNews` |
| `tweets` | `social_posts` المنشأة اليوم وحالتها (نُشرت، تنتظرك، رُفضت…) ومن نشرها أو رفضها | `canSocial.view` |
| `schedule` | المجدول القادم: الأخبار والرأي حسب صلاحية القارئ، والتغريدات لمن يرى التواصل | `canNews` أو `canOpinion.view` أو `canSocial.view` |
| `push` | دفعات الإشعارات اليوم ونتيجتها، والمرسل من `push_campaigns.created_by` | `canNews` أو `canSystemHealth` |
| `email` | رسائل `email_agent_processed` اليوم، وما صار منها مسودة | `canNews` أو `canPublisherNews` |
| `opinionPrep` | عمليات «جهّز وجدول» اليوم، والكاتب ومن طلبها والموعد | `canOpinion.view` |
| `duty` | تنبيهات `content_duty_alerts` اليوم ونصها | المسؤول يرى الكل، ومدير المحتوى تنبيهاته فقط، وغيرهما 403 |

- **الرد:** `{ id, name, mascot, role, generatedAt, summary, groupStyle: "chips" | "tiles" | null, groups: [{ key, label, count }], items: [{ id, title, subtitle, person, at, tag: { label, tone: ok | wait | bad | neutral } | null, group, url }], truncated }`.
- **تصميم V2 (2026-12-01، إضافات متوافقة):** `stats: [{ value, label, tone: "bad" | null }]` ثلاث خانات أعلى النافذة (`deskAgentStats`)، ولكل صف `meta` (السطر الرمادي جاهزًا، مثل «العالم · حساب البوت العام» أو «رأي · بقلم …»، ويضم الحالة إن احتاجت انتباهًا) و`metaTone: bad | wait | null` و`dot: blue | green | purple | red` (أحمر للفشل، أخضر لبداية العمل، بنفسجي للرأي) و`section` (عنوان القسم: «صباحًا»/«مساءً»، أو «اليوم»/«غدًا» للجدولة، أو null للمترجم). الحقول القديمة `summary` و`tag` باقية للنسخ السابقة من التطبيق.
- `person` اسم الموظف فقط (الأول والأخير)، بلا بريد. `url` رابط الصفحة على سبق للمادة المنشورة فقط، والتطبيق يفتح `https` وحده.
- معرّف مجهول → 404، ووكيل خارج قسم المستخدم → 403. بلا ذاكرة مؤقتة (`private, no-store`).

### 17. شبكة البوتات `/api/v1/staff/agent-studio/*` (و`/api/desk/agent-studio/*`) — منذ 2026-12-01

غلاف رفيع فوق خدمة الاستوديو نفسها (`server/services/agentStudio`)، في `server/routes/staffAgentStudio.ts`، ويختبره `tests/unit/staffAgentStudio.test.ts`. لا منطق جديد ولا جداول جديدة.

- `GET /agent-studio` (`view`): `{ capabilities, studio, room, catalog, models }` في طلب واحد. `studio` = نظرة الاستوديو (البوتات وحالاتها وعداداتها وتكلفتها)، و`room` = غرفة الوكلاء (§16) لمن يملكها أو `null` إن تعذرت قراءتها، و`catalog` = `{ key, labelAr, sampleQuestionAr }` لكل قدرة، و`models` = `{ modelId, label }`.
- `GET …/agents/:id/messages` (`view`) → `{ messages }`. بطاقة التشغيل `run` فيها منذ 2026-12-01 (اختياريًا) `metrics: [{ label, value, unit?, tone?: "warn" }]` تُعرض شبكة 2×2، و`callout: { text, tone: warn | bad } | null`، و`note` قبل التكلفة في الذيل. تملؤها بطاقات صحة الخادم وطابور التعليقات والمسودات؛ التشغيلات القديمة بلا أرقام تبقى على `lines`.
- `POST …/agents/:id/messages { text }` و`POST …/agents/:id/run { capabilityKey }` (`chat`) → `{ messages }` بعد الرد أو التشغيل، بهوية الموظف نفسه.
- `POST …/agents/:id/actions/:actionId/decide { decision: confirm | cancel }` (`chat`) → `{ action, messages }`. الخدمة لا تقبله إلا ممن طلبه (403 لغيره). التطبيق يطلب Face ID قبل «نفّذ».
- `PATCH …/agents/:id/status { status: active | paused }` (`manage`) → `{ messages }`. إنشاء البوتات وتعديلها وحذفها والميزانيات وإيقاف الاستوديو كله تبقى في لوحة التحكم.
- معرّف غير UUID = `404` قبل الخدمة، وحقل غير معروف = `400` (zod `.strict()`)، وأخطاء الخدمة تصل برسالتها وحالتها (`not_found | forbidden | conflict | validation_error`). الكتابة محدودة بـ20 طلبًا في الدقيقة لكل موظف (`STAFF_AGENT_STUDIO_WRITE_RATE_LIMIT`).

### 18. الناشرون (الوكالات) `/api/v1/staff/publishers/*` — منذ 2026-12-05

لتطبيق iOS المستقل «ناشرو سبق» (`sabq publishers ios/`، حزمة `com.sabq.publishers`)، ويشارك `SabqDeskKit` مع «مكتب سبق». أغلفة Bearer فوق خدمات لوحة الناشرين القائمة، بلا جداول جديدة (`server/routes/staffPublishers.ts` + `server/services/staffPublishersService.ts` + `shared/staffPublishers.ts`).

- **القدرة:** `capabilities.canPublishers = { view, decide }`. القراءة لمن يملك `publishers.manage` أو `articles.review` (كحراسة `requirePublisherManagement` في الويب) أو دور مدير. القرار لدور `admin` أو أحد `SUPERUSER_ROLE_NAMES` (كحراسة `requireRole('admin')` في الويب). غير ذلك `403`.
- **القراءة:** `GET /publishers/home` (طابور موحّد الأقدم أولًا: أخبار بانتظار التعميد، تغريدات بانتظار الموافقة، طلبات الوكالات وقبول العروض من `staffPublisherQueue.ts`، وطلبات الانضمام؛ مع `impact` لأثر التعميد على الباقة و`agencyLogoUrl` لشعار الوكالة. منذ 2026-12-06 أيضًا `decided` «حُسم اليوم»: أخبار الوكالات وتغريداتها المنشورة أو المجدولة أو المعادة أو المرفوضة منذ منتصف ليل الرياض، الأحدث أولًا، بحالة `outcome` ونص `statusLabel` و`tone` و`agencyLogoUrl`؛ و`summary.publishedToday`. خبر الوكالة = المختوم `publisher_id` أو غير المختوم الذي خُصم من رصيدها أو كتبه مالكها أو عضو مرتبط بها، وهي نفس قاعدة الإشعارات؛ ومنذ 2026-12-09 يُستثنى غير المختوم الذي آخر حركة خصم له ليست استرجاعًا لتلك الوكالة (`credit_refunded`، أي نقله المحرر إلى «خبر سبق»))، `GET /publishers/agencies`، `GET /publishers/agencies/:id` (الملف: الباقة، منشور الشهر، متوسط القراءات 30 يومًا، الحملات، محررو سبق، آخر 15 خبرًا؛ كلها بقاعدة خبر الوكالة نفسها منذ 2026-12-06)، `GET /publishers/articles/:id`، `GET /publishers/requests` (الطلبات المفتوحة وبيانات طلبات الانضمام للمراجعة)، `GET /publishers/requests/history` (تبويب «السجل»، منذ build 2026120503: طلبات الوكالات المحسومة `closed|rejected` أو المعروضة بانتظار الوكالة، وطلبات الانضمام المقبولة أو المعتذر عنها، مع الحالة والسبب `adminNote|reviewNotes` ومن حسمها ومتى؛ الأحدث أولًا، 150 على الأكثر).
- **القرار (`decide`، حد 60 طلبًا/5 دقائق لكل عضو، `STAFF_APP_PUBLISHERS_RATE_LIMIT`، وكل كتابة في سجل التدقيق):** `POST /publishers/articles/:id/approve` (`409` إن لم يكن مسودة `publisherStatus=pending` أو لا رصيد؛ يخصم عبر `approvePublisherArticle` بالـ`publisherId` المختوم على الخبر)، `POST …/articles/:id/return` (`notes` 5 أحرف فأكثر)، `POST /publishers/requests/:id/close|reject|offer|activate`، `POST /publishers/applications/:id/approve|reject` (`reason` 3 أحرف فأكثر). القبول ينشئ الحساب بالنشر التلقائي مطفأً ويرسل بريد الدخول كالويب.
- **التغريدات:** يستعمل التطبيق `/social/:id` و`/publish` و`/reject` الحالية بقدرات `canSocial`.
- **الإشعارات (منذ 1.0.0 build 2026120502):** الحزمة `com.sabq.publishers` في `ALLOWED_MEMBER_PUSH_BUNDLE_IDS`، فيسجّل التطبيق جهازه عبر `POST /api/v1/members/push-token`. مهمة القائد `server/jobs/publishersAppPushJob.ts` كل دقيقة (`server/services/publishersAppPushService.ts`): كل خبر وكالة نُشر خلال آخر 30 دقيقة (بتعميد سبق أو مباشرة؛ «خبر وكالة» = `publisher_id` مختوم، أو خصم `credit_used` في سجل الرصيد، أو كاتبه مالك وكالة أو عضو مرتبط بها، لأن النشر من اللوحة أو البوت قد يترك `publisher_id` فارغًا ويخصم عبر الكاتب، «نُشر خبر من {الوكالة}» والعنوان)، وكل عنصر جديد في طابور سبق (خبر ينتظر التعميد، تغريدة، طلب، قبول تجديد، طلب انضمام). المستلمون: أعضاء نشطون لديهم جهاز مفعّل لهذه الحزمة و`canPublishers.view` الآن، وصاحب القرار نفسه منهم. منع التكرار في صف `system_settings` واحد `publishers_app.push_state` (مفتاح كل حدث، والطابور يضم وقت الانتظار فيُبلَّغ عن خبر أُعيد ثم أُرسل من جديد)؛ أول تشغيل يسجّل الموجود بلا إرسال، وعناصر الانتظار الأقدم من 24 ساعة لا تُرسل، وأكثر من 4 أحداث للعضو في دورة واحدة = إشعار ملخّص واحد. لمس إشعار خبر يفتح «مراجعة خبر» (`articleId`)، والبقية تفتح «اليوم» أو «الطلبات» (`kind`). الإيقاف: `PUBLISHERS_APP_PUSH=off`.
- **تفضيلات الإشعار.** يعيد `GET /publishers/prefs` و`PUT /publishers/prefs` مع صلاحية `view` كائنًا بصيغة `{ prefs }`. يقبل التحديث الجزئي الحقول المنطقية `published, pending, tweets, requests` المفعّلة افتراضيًا، و`dailyDigest` المعطّل افتراضيًا، و`mutedAgencyIds` حتى 500 معرّف وكالة. يحفظ الخادم التفضيلات في `system_settings` تحت `publishers_app.prefs:<userId>`. يستمر ظهور الوكالة المكتومة في القوائم. يحل الملخص العددي محل التنبيه الفوري للمشترك، ويُحسب من منشورات اليوم وعناصره التي لا تزال تنتظر بعد تطبيق تفضيلات العضو. يبدأ عند السادسة مساءً بتوقيت الرياض، ويُرسل عند توفر أحداث. يُعاد فشل الإرسال الكامل للعضو وحده في الدورات التالية حتى ثلاث محاولات إجمالًا ما دام الحدث ضمن النافذة. قبول مزود الإشعار لا يثبت وصوله للجهاز.
- **الطابور بتاريخ 2026-12-12.** تُحسب `summary` قبل حد الصفوف، ويعيد `GET /publishers/home` أقدم 100 عنصر مع `nextCursor` اختياري. يعيد `GET /publishers/queue?limit=50&cursor=…` الحقول `items, total, nextCursor, oldestWaitingSince, summary` بحد أقصى 50 عنصرًا وبترتيب ثابت حسب وقت الانتظار والمعرّف. يقتصر `kind=tweet` على التغريدات. لا تُحسب المواد المعادة أو العروض المنتظرة لرد الوكالة ضمن قرارات سبق.
- **المراجعة.** يتطلب `GET /publishers/articles/:id/review` و`POST /publishers/articles/:id/presence` صلاحية `view`. تعيد القراءة `{ previous, reviewers }`. تكون `previous` فارغة إن تعذّر إثبات نسخة سابقة من اللقطات المحفوظة. يقبل الحضور `{ active: boolean }` فقط ويعيد `{ reviewers }`. يحدّث التطبيق الحضور كل 45 ثانية أثناء المراجعة، وينتهي بعد 110 ثوانٍ في Redis أو في ذاكرة العملية عند تعذره. لا يحجز الحضور الخبر. يعاين التطبيق النص والروابط والصور والجداول ولا ينفّذ HTML. الانتقال التالي بعد نجاح القرار اختياري.
- **الطلبات.** يُقبل `targetId` اختياريًا في `GET /publishers/requests` لإدراج الطلب المعلّق المطلوب خارج حدود القائمة، وفي `GET /publishers/requests/history` لقراءة القرار المحدد. يحمل السجل `mailSent` إن توفرت نتيجة موثقة. يتطلب `POST /publishers/applications/:id/retry-invite` جسمًا فارغًا `{}` وصلاحيتي `view` و`decide` وطلبًا مقبولًا تعثر إرساله وحسابًا نشطًا وبريد دخول مطابقًا. يعيد `{ mailSent, message }` ويدوّن النتيجة في سجل التدقيق. يتضمن البريد رابط صفحة الاستعادة العامة فقط، دون إنشاء حساب أو تعيين كلمة مرور. حد المحاولة مرة في الدقيقة للطلب.
- **مؤشرات الوكالة.** يعيد `GET /publishers/agencies/:id/insights` مع `view` كائنًا يحوي `agency, period, publishing, credit, activity, recommendations, generatedAt`. يقارن عدد المواد المنشورة وقراءاتها بالفترة المناظرة من الشهر السابق بتوقيت الرياض. نسبة الإعادة تعتمد على الحالة المسجلة للمواد المرسلة خلال الفترة. يُفصل إجمالي حركة الباقات النشطة عن التوقع الذي يستند إلى خصومات آخر 30 يومًا بعد الاسترجاعات، مع بيان نقص العينة. يظل الملف الأساسي متاحًا عند تعذر المؤشرات. لا يتصل الموجز والتوصيات بأي نموذج خارجي. قفل التطبيق اختياري على الجهاز ويستخدم مصادقة النظام ولا يغيّر جلسة الخادم.
- **طلب الانضمام كاملًا (منذ build 2026120701):** `GET /publishers/requests` يعيد لكل طلب انضمام أيضًا `ref` والاسم الإنجليزي ومسؤول التواصل الإنجليزي والبريد والجوال والرقم الضريبي وبيانات حساب الدخول (`loginFirstName|loginLastName|loginEmail`)، ويفتح التطبيق شاشة الطلب قبل القبول. `POST /publishers/applications/:id/approve` يقبل إعدادات القبول كالويب: `publishingEndsAt` (يوم أو `null` للنشر المفتوح) و`autoPublish` و`isActive` و`notes`.
- **نبض الوكالات وملف الأداء (منذ 2026-12-12، build 2026121202، للقراءة فقط بلا تغيير في القاعدة):** كل وكالة في `GET /publishers/agencies` تحمل `pulse` اختياريًا: `publishedThisMonth` (منذ أول الشهر بتوقيت الرياض)، `publishedPreviousPeriod` (الفترة نفسها من الشهر السابق)، `last14Days` (14 رقمًا، الأقدم أولًا). فشل النبض لوكالة يحذفه لها فقط. الملف `GET /publishers/agencies/:id` يعيد أيضًا `stats.dailyThisMonth` (منشور كل يوم من أول الشهر حتى اليوم) و`enteredBy` لكل خبر في `recentArticles`. قاعدة خبر الوكالة صارت تُحسب من مرشحين عبر الفهارس (المختوم، سجل `credit_used`، كتّاب الوكالة) ثم شرط الختم أو عدم النقل، بالنتيجة نفسها وأسرع، والتطبيق يحمّل الملف والمؤشرات والإدارة معًا.
- **أرشيف الأخبار (`view`):** `GET /publishers/news?status=all|published|scheduled|pending|returned|deleted&period=all|today|week|month&publisherId&q&cursor&limit` (حد 50، الافتراضي 30). كل أخبار الوكالات بقاعدة خبر الوكالة نفسها، الأحدث أولًا (النشر للمنشور والمجدول، والإرسال أو آخر تعديل لغيرهما)، بلا المسودات غير المرسلة. المؤشر `تاريخ|معرّف`، و`total` في الصفحة الأولى فقط، و`enteredBy` اسم كاتب الخبر (موظف الوكالة غالبًا؛ يعيده أيضًا كل عنصر في `decided` للخبر وكاتب التغريدة). ملف الوكالة يعيد أيضًا `stats.totalArticles` لسطر «كل أخبار الوكالة».
- **إدارة الوكالة (`decide`، كل كتابة في سجل التدقيق):** `GET /publishers/agencies/:id/manage` (البيانات القابلة للتعديل، كل الباقات بحالتها `active|upcoming|exhausted|expired|disabled`، الموظفون، محررو سبق). `PATCH /publishers/agencies/:id` بجسم صارم جزئي (البيانات، `publishingEndsAt`، `autoPublish`، `isActive` للتعليق والتفعيل، `socialPublishMode`) ويعيد `{ message, manage }`. الباقات: `POST /agencies/:id/credits` (قواعد الويب نفسها: المفتوحة تحتاج تاريخ انتهاء) و`PATCH /agencies/:id/credits/:creditId` (`expiryDate` أو `isActive:false`). الموظفون: `POST /agencies/:id/members` (`mode: link` ببريد حساب قائم أو `create` بحساب جديد) و`DELETE …/members/:userId`. محررو سبق: `GET …/editor-candidates?q` و`POST …/editors` و`DELETE …/editors/:userId`. الشعار يبقى من الويب فقط.
- **لم يُبنَ بعد:** قفل Face ID.

## 3) صيغة الأخطاء الموحدة (Error Format)

تعيد جميع مسارات `/api/v1/staff/*` الأخطاء بصيغة JSON موحدة `{ code, message }`:

| الكود (`code`) | HTTP Status | المعنى |
|----------------|-------------|--------|
| `unauthorized` | `401` | جلسة مفقودة أو منتهية أو محاولة استخدام توكن `botpub_*` |
| `two_factor_required` | `403` | لم يعد يُرسل منذ 2026-10-31 (2FA اختيارية)، ويبقى للنسخ القديمة |
| `forbidden` | `403` | الحساب لا يملك صلاحية RBAC المطلوبة للمسار |
| `not_found` | `404` | التذكرة أو المنشور الاجتماعي غير موجود |
| `validation_error` | `400` | خطأ في معاملات الاستعلام أو الجسم أو وقت جدولة في الماضي |
| `ticket_closed` | `400` | محاولة الرد على تذكرة مغلقة (`closed`) |
| `conflict` | `409` | المنشور قيد المعالجة أو منشور مسبقاً أو بحالة لا تسمح بالإجراء |
| `rate_limited` | `429` | تجاوز حد العمليات المسموح (20 عملية نشر/جدولة/رفض لكل 5 دقائق لكل مستخدم) |
| `publish_failed` | `502` | فشل المزود الخارجي عند محاولة النشر الفوري |
| `server_error` | `500` | خطأ داخلي في الخادم |

---

## 4) الإشعارات الفورية والروابط العميقة (Push Notifications & Deep Links)

### أ) تسجيل جهاز تطبيق الديسك
يسجل تطبيق **Sabq Desk** رمز الدفع عبر المسار القائم `POST /api/v1/members/push-token` مع تمرير:
```json
{
  "token": "<64-char-apns-hex-token>",
  "provider": "apns",
  "platform": "ios",
  "bundleId": "com.sabq.desk",
  "installationId": "<ios-idfv-uuid>"
}
```
تمت إضافة `com.sabq.desk` إلى قائمة الحزم المسموحة (`ALLOWED_MEMBER_PUSH_BUNDLE_IDS`) في `server/services/deviceRegistrationPolicy.ts`.

### ب) خطافات الكتّاب وحمولات الدفع (`sendPushToUserApp`)
جميع إشعارات الديسك تُرسل عبر `sendPushToUserApp(userId, 'com.sabq.desk', ...)` (مغلفة بـ `try/catch` بحيث لا يُفشل عطل الدفع حفظ التذكرة أو المقترح أبداً، وبالتوازي مع تنبيهات البريد والصندوق الداخلي القائمة):

1. **استفسار جديد أو رد من مساهم (`notifyDeskOfWriterInquiry` في `server/services/opinionTicketNotifications.ts`):**
   - **المستلمون:** `listOpinionDeskRecipients(senderId)`
   - **الرابط العميق (`deeplink`):** `sabqdesk://ticket/<ticketId>`
   - **الحمولة الإضافية (`data`):** `{ "ticketId": "<ticketId>", "kind": "new_ticket" | "writer_message" }`
   - **معرّف الدمج (`collapseId`):** `desk-ticket-<ticketId>`

2. **مقترح تغريدة من كاتب رأي (`notifyDeskOfAuthorSocialProposal` في `server/services/socialPublishing/socialPublishingService.ts`):**
   - **المستلمون:** المستخدمون النشطون الذين يملكون صلاحية `social_publish.view_log`
   - **الرابط العميق (`deeplink`):** `sabqdesk://social/<postId>`
   - **الحمولة الإضافية (`data`):** `{ "postId": "<postId>", "proposalKind": "author" }`
   - **معرّف الدمج (`collapseId`):** `desk-social-<postId>`

3. **مقترح تغريدة من وكالة (`saveAgencySocialPost` في `server/services/publisherSocialService.ts`):**
   - **المستلمون:** المستخدمون النشطون الذين يملكون صلاحية `social_publish.view_log`
   - **الرابط العميق (`deeplink`):** `sabqdesk://social/<postId>`
   - **الحمولة الإضافية (`data`):** `{ "postId": "<postId>", "proposalKind": "agency" }`
   - **معرّف الدمج (`collapseId`):** `desk-social-<postId>`

4. **مقال رأي جديد بانتظار المراجعة (`notifyStaffDeskOfOpinionDraft` في `server/services/staffAppPushService.ts`، يُستدعى من `notifyOpinionArticleSubmittedForReview` لكل مسارات الإرسال) — 2026-10-28:**
   - **المستلمون:** `listOpinionDeskRecipientUserIds(authorId)`: كل عضو نشط يملك `opinion.review` **أو** `articles.schedule` (فحص RBAC حي، وتُستثنى الكاتبة/الكاتب نفسه)، وهما الصلاحيتان اللتان يشترطهما `GET /api/opinion-writers/:writerId/next-slot`.
   - **التفضيل:** `opinionDrafts` («مقالات الرأي») + الساعات الهادئة.
   - **العنوان:** «مقال رأي جديد: <اسم الكاتب>»؛ **النص:** ««<عنوان المقال>» — موعده الثابت: <اليوم التاريخ HH:mm> (الرياض)» من `getNextSlotForWriter(authorId, articleId)`، أو «بلا موعد ثابت».
   - **النوع (`type`):** `desk.opinion_draft`
   - **الرابط العميق (`deeplink`):** `sabqdesk://opinion/<articleId>` — نسخة iOS الحالية لا تعرف هذا المسار فتتجاهله وتفتح التطبيق فقط؛ الشاشة تأتي في المرحلة 2.
   - **الحمولة الإضافية (`data`):** `{ "articleId": "<articleId>", "nextSlot"?: "<ISO>" }` (بلا `ticketId`/`postId` عمداً حتى لا يفسّرها التطبيق الحالي كتذكرة أو تغريدة).
   - **معرّف الدمج (`collapseId`):** `desk-opinion-<articleId>`
   - يُرسل في الخلفية مع بريد البوت (`[sabq-desk] type=opinion_draft id=<articleId>`)؛ فشلهما لا يُفشل الإرسال ولا يؤخّره.

### ب-2) إشعارات المشرفين (`sendStaffAdminPush` في `server/services/staffAppPushService.ts`)
المستلمون: المستخدمون النشطون الذين يملكون `ai_hub.view` ولم يطفئوا التفضيل المعني في `/me/alert-prefs` (إن تعذّرت قراءة التفضيلات يُرسل للجميع). كل إشعارات الديسك (هنا وفي خطافات الكتّاب أعلاه) تمر على `applyStaffDeskPrefs` في `staffAppPushService.ts`: نوع مطفأ لا يُرسل، وفي الساعات الهادئة يصل صامتاً. لا ترمي هذه الدوال، ولا يمس فشلها مسار الذكاء الاصطناعي أو النشر.

| الحدث | التفضيل | المصدر | `type` | `deeplink` | `collapseId` |
|-------|---------|--------|--------|------------|--------------|
| تغيّر حالة نموذج (`down` / `degraded` / `quota_exceeded` / تعافٍ) | `aiAlerts` | `notifyStaffOfAiStatusChange` من `aiCriticalAlerts` (تهدئة 15 دقيقة لكل مزود:نموذج:حالة) | `ai_status` | `sabqdesk://system` | `desk-ai-<provider>-<modelId>` |
| استنفاد سلسلة البدائل (`chain_exhausted`) | `aiAlerts` | `handleAiGatewayIncident` عبر `setIncidentHandler` في بوابة الذكاء (تهدئة ≥ 10 دقائق لكل `featureKey`؛ مخزن دائري بالذاكرة لكل نسخة تقرؤه `/alerts`) | `ai_status` | `sabqdesk://system` | `desk-ai-chain-<featureKey>` |
| بلوغ ميزانية 80% / 100% | `aiAlerts` | وظيفة `aiProviderHealthCheck` (مرة لكل ميزانية/شهر/حد بعلامة في `system_settings`) | `ai_status` | `sabqdesk://system` | `desk-ai-budget-<budgetId>` |
| رصيد نموذج «منخفض» / «حرج» (عبور المستوى) | `aiAlerts` | `evaluateAiBalanceAlerts` من وظيفة `aiProviderHealthCheck` (المستوى المخزَّن في `staff_app.ai_balance_alert:<provider>`) | `ai_status` | `sabqdesk://balances/<provider>` | `desk-ai-balance-<provider>` |
| فشل نشر تغريدة فشلاً نهائياً | `adminAlerts` | `notifyStaffAdminsOfSocialFailure` من `socialPublishingService` | `admin_alert` (`data.postId`) | `sabqdesk://alerts` | `desk-social-failed-<postId>` |

الكود: `server/services/staffAiAlertPush.ts`، `staffAlertPrefsService.ts`، `staffSystemHealthService.ts`، `staffAdminAlertsService.ts`، `staffBreakingExpiryLog.ts`.

### ب-3) أخبار المراسلين وطلبات التعديل (`notifyStaffDeskOfNewsItem`)
تُستدعى من `sendDraftSubmittedNotification`: عند `DraftSubmitted` لخبر غير رأي، وعند `ArticleEditRequest`. المستلمون كل من يملك `articles.publish` عدا المرسل، التفضيل `newsDrafts` + الساعات الهادئة. مسودات البريد تظهر في القائمة بلا دفع.

| الحدث | `type` | `deeplink` | `data` | `collapseId` |
|---|---|---|---|---|
| مراسل أرسل خبراً للمراجعة | `desk.news_draft` | `sabqdesk://news/<articleId>` | `{ articleId }` | `desk-news-draft-<articleId>` |
| طلب تعديل جديد | `desk.edit_request` | `sabqdesk://news/edit-request/<id>` | `{ articleId, editRequestId }` | `desk-edit-request-<id>` |

### ب-4) موجز الصباح (`runMorningDigest` في `server/services/staffMorningDigestService.ts`، منذ 2026-11-09)
مهمة `server/jobs/staffMorningDigestJob.ts` (cron `0 8 * * *` بتوقيت الرياض، على القائد فقط؛ الإيقاف `STAFF_MORNING_DIGEST=off`) ترسل لكل عضو نشط لديه جهاز ديسك مفعّل إشعاراً واحداً: العنوان «صباح الخير، بانتظار قرارك» والنص يعدّ غير الصفري فقط (تغريدات، مقالات رأي، رسائل، أخبار، طلبات تعديل) بصياغة العدد العربية (`shared/staffMorningDigest.ts`). الأعداد من `getStaffDeskCounts` بصلاحيات العضو الحية؛ لا شيء ينتظره ← لا إشعار. `type=desk.morning_digest`، `deeplink=sabqdesk://morning-digest` (يفتح التطبيق على الرئيسية)، `aps.badge` = شارة العدّادات، `collapseId=desk-morning-digest-<YYYY-MM-DD>`. يمر على `applyStaffDeskPrefs` (مفتاح `morningDigest` والساعات الهادئة). مرة على الأكثر يومياً: يوم الإرسال يُحجز ذرياً في `system_settings` (`staff_app.morning_digest_last:<userId>`) قبل الإرسال، فلا تكرار عند إعادة التشغيل، وفشل الإرسال لا يُعاد في اليوم نفسه؛ وإن كان الخادم متوقفاً عند 08:00 فلا موجز ذلك اليوم.

### ج) عزل إشعارات القارئ عن أجهزة الديسك
تم تحديث `notifyEditorialEvent` في `server/services/editorialNotifications.ts` لفلترة أجهزة iOS حسب حزمة تطبيق القارئ (`bundleId = 'com.sabq.sabqorg'`) وتمرير `topic: 'com.sabq.sabqorg'` إلى APNs، مما يضمن عدم إرسال إشعارات القارئ/الكاتب إلى أجهزة `com.sabq.desk`.

---

## 5) تطبيق iOS «مكتب سبق» (`sabq desk ios/`)

| الجزء | المسار |
|-------|--------|
| مشروع Xcode (هدف واحد، مجلد متزامن) | `sabq desk ios/SabqDesk.xcodeproj` — الحزمة `com.sabq.desk`، الفريق `CBU7MJEC5R`، iOS 17، RTL عربي، ثيم فاتح فقط، الإصدار 1.2.0 ورقم البناء `2026102804` |
| شاشات التطبيق | `sabq desk ios/SabqDesk/` — تصميم «تطبيقات البوت» المعتمد 2026-10-25: الروبوت (`DeskMascot`) كبير في الدخول وقفل Face ID، ثلاثة تبويبات «المكتب» (`DeskView`: بانتظارك/مجدول/منشور/مرفوض، والمجدول خط زمني بالأيام) و«الرسائل» (`MessagesView`: تنتظر ردك/تم الرد/مغلقة مع بحث) و«حسابي» (`SettingsView` مع الآفاتار والصلاحيات والردود السريعة)؛ محادثة الرسالة (`TicketDetailView`: فقاعات، فواصل أيام، «ردًا على» عبر `parentMessageId`)، تفاصيل المقترح، ورقة الجدولة (أوقات سريعة + تنبيه تعارض ±30 دقيقة) وورقة الرفض. المكوّنات المشتركة في `Components/DeskChrome.swift` والمنطق القابل للاختبار في `SabqDeskKit/DeskBoard.swift` |
| حزمة `SabqDeskKit` المحلية | `sabq desk ios/SabqDeskKit/` — `SabqDeskKit` (عميل الـ API، النماذج، تسميات الأدوار العربية `StaffRoleLabel`، تحويل الأخطاء، Keychain، الروابط العميقة، توقيت الرياض) و`SabqDeskDesign` (الألوان، وخط النظام SF Arabic عبر `DeskFonts.app` بتحجيم Dynamic Type منذ 2026-10-28 بدل IBM Plex المضمّن) |
| الاختبارات | `sabq desk ios/SabqDeskKit/Tests/SabqDeskKitTests/` — `swift test` على macOS، ومخطط `SabqDeskKit-Package` على محاكي iOS |
| CI | `.github/workflows/sabq-desk-ios-build.yml` — بناء بلا توقيع + الاختبارات |

**سلوك العميل:**
- الجلسة في Keychain (`kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`)، وتُمسح قبل بدء أي تسجيل دخول جديد وعند أي `401`. `403 two_factor_required` لا يحذف الجلسة؛ يعرض التطبيق شاشة تشرح التفعيل من `https://sabq.org/settings/security` ثم «تحقّق الآن».
- تسمية الدور في شاشة الإعدادات تمر عبر `StaffRoleLabel` (`me.roleDisplayLabel`) لترجمة مفاتيح الأدوار (`system_admin` ← «مدير النظام»، `editor` ← «محرر»، إلخ) بالتطابق مع لوحة التحكم، مع الرجوع للمفتاح الخام عند عدم معرفته.
- «ألغِ الجدولة» (مجدول) و«أعده إلى بانتظارك» (مرفوض) يستدعيان `POST /api/v1/staff/social/:id/return-to-draft`. الردود السريعة محلية على الجهاز (`QuickReplyStore`، حتى 8).
- تخفي شاشتا تفاصيل الاستفسار وتفاصيل المقترح شريط التبويبات وتثبّتان شريط الإجراء في الأسفل عبر `safeAreaInset`.
- `X-Installation-Id` معرّف عشوائي لكل تثبيت (UserDefaults)، ويُرسل أيضاً مع `POST /api/v1/members/push-token` (`bundleId: "com.sabq.desk"`). عند الخروج يُلغى تسجيل الرمز بـ `DELETE /api/v1/members/push-token`.
- تسجيل رمز الدفع مربوط بمعرّف المستخدم (`PushRegistrationState`): يُعاد التسجيل كلما اختلف المستخدم أو تغيّر الرمز، ويُصفَّر الربط عند الخروج وعند أي `401`، لأن الخادم يربط الرمز بآخر حساب سجّله (upsert على `deviceToken`).
- الأرقام العربية-الهندية والفارسية (`١٢٣`، `۱۲۳`) تُحوَّل إلى ASCII قبل الإرسال (`DeskInput`): رمز 2FA (أرقام فقط)، والرمز الاحتياطي (مع تكبير الأحرف)، ورقم الجوال في الدخول.
- الأزرار تتبع `capabilities` من `/me` وحالة المنشور كحراسة الخادم: النشر/الجدولة لـ `draft | scheduled | failed`، والرفض لـ `draft | scheduled`.
- «انشر الآن» يمر بتأكيد، والجدولة تعرض ملخص الموعد بتوقيت الرياض قبل الإرسال (`scheduledAt` بإزاحة `+03:00`).
- أسباب الرفض الجاهزة: لا يناسب سياسة الحساب، معلومة غير دقيقة، مكرر، يحتاج إعادة صياغة؛ مع ملاحظة تُضم في `reason` (`<السبب> — <الملاحظة>`)؛ يكفي السبب الجاهز أو الملاحظة، وزر التأكيد معطّل حتى يتوفر أحدهما.
- «أرصدة النماذج» (للمشرفين، `canSystemHealth`): صف «أرصدة النماذج» مع عدّاد ما يحتاج انتباهاً في «حالة النظام»، وشريط تنبيه داخل التطبيق لأخطر رصيد مع «افتح الأرصدة» و«ذكّرني بعد ساعة» (إخفاء محلي يعود عند تغيّر المستوى). الشاشات: `ModelBalancesView` (القائمة)، `ProviderBalanceDetailView` (مخطط صرف 30 يوماً بـ Swift Charts وسجل الشحنات)، `UpdateBalanceSheet` (تحديث الرصيد/الميزانية وحدود التنبيه). أدوات التعديل تظهر فقط حين `canManage` في الاستجابة (أو `capabilities.canManageBalances` إن غاب)، ومن يملك العرض فقط يرى الأرصدة للقراءة. الروابط العميقة `sabqdesk://balances` و`sabqdesk://balances/<provider>` (قائمة بيضاء للمزوّدين) تفتح تبويب النظام.
- «الرأي» (`canOpinion.view`، التبويب الثاني بأيقونة `square.and.pencil` وشارة `pendingCount`): `OpinionView` — شريط أيام الأسبوع بنقاط الحالة، ثم خط زمني بالساعة كـ«مجدول» في المكتب، وقسم «بلا موعد ثابت» في الآخر، وحالة «لا مسودات بانتظارك هذا الأسبوع». «جهّز وجدول»/«أكمل التجهيز» معطّل حتى `OpinionFeatureFlags.autoPrepEnabled`؛ «جدول في موعده» يجدول في الموعد الثابت؛ «انشر الآن» بتأكيد ثم Face ID (`AppLockController.confirmSensitiveAction`)؛ الجدولة تفحص `slot-check` أولاً وتنبّه «جدول رغم ذلك». الرابط `sabqdesk://opinion/<articleId>` وإشعار `type: "desk.opinion_draft"` (`articleId`) يفتحان التبويب ويبرزان المقال. مفتاح «مقالات الرأي» في التنبيهات لمن يملك `canOpinion.view`.
- «التنبيهات» (منذ 2026-10-29، build 2026102807): جرس بشارة العدد بجانب الصورة في رأس «المكتب» (وفي رأس «الرأي» لمن لا يرى «المكتب»)، وسطر «آخر تنبيه» تحت التحية. يفتح `NotificationsView` (ورقة): تبويبات الكل/تغريدات/مقالات رأي/أخبار حسب الصلاحية، مجموعات أيام بتوقيت الرياض على خط زمني، زر لكل تنبيه (التغريدة والمقال داخل التطبيق، الخبر في Safari على sabq.org)، «تعليم الكل كمقروء». الرابط `sabqdesk://notifications` وإشعار `desk.publisher_news` يفتحانها. مفتاح «أخبار «نشر سبق»» في إعدادات التنبيهات لمن يملك `canPublisherNews`.
- **التصميم الفاتح (1.2.0، معتمد 2026-10-28):** خلفية `#F4F7FB`، الصفوف بطاقات بيضاء مستديرة بظل خفيف بلا خط سكة، المحدد يُملأ بأزرق سبق `#1E9BE6` (لا تعبئات كحلية أو داكنة)، الأزرار حبوب. «المكتب» يبدأ بتحية («صباح الخير/مساء الخير» بتوقيت الرياض) وبطاقة «بانتظارك الآن» (التغريدات + رسائل المساهمين لمن يملكها، وأقرب منشور مجدول)، ثم شريط أسبوع (`DeskWeekStrip`) بنقاط المجدول لكل يوم: الضغط على يوم يفتح «مجدول» مصفّى بذلك اليوم، والضغط مجدداً يلغي التصفية. المكوّنات في `Components/DeskHome.swift`.
- **«استعراض المقال» في «الرأي»** (`Components/ArticlePreview.swift`): زر «استعراض المقال» (أو «استعراض المنشور») والضغط على العنوان يفتحان ورقة تقرأ `GET /opinion/:id/content` وتعرض التصنيف والعنوان والعنوان الفرعي والصورة (مع وسم الصورة المولّدة) والنص كتلاً أصلية (`StaffArticleBlock.parse`: فقرات وعناوين واقتباسات وقوائم، تُحذف السكربتات، بلا WebView). بعد النشر يظهر «افتح الصفحة المنشورة على سبق» فيفتح `publicUrl` داخل التطبيق (`SFSafariViewController`). الخبر المرتبط في تفاصيل مقترح X يفتح كذلك داخل التطبيق.
- المعرّفات القادمة من رابط أو إشعار تُقبل فقط إن كانت `[A-Za-z0-9_-]{1,128}`؛ يقرأ التطبيق `deeplink` أولاً ثم `ticketId`/`postId`.
