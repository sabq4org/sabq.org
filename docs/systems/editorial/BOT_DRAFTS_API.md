# Bot Drafts API — مسودات ونشر وجدولة وإدارة بعد النشر لبوت «نشر سبق»

> آخر مراجعة: 2026-12-12 | المالك: editorial | الحالة: مسودة، جاهز للمناوب، نشر موثوق قابل للاستعادة، جدولة، تعديل المحتوى بعد النشر، تقارير تشغيلية وفحص تكرار آمن، ثم أرشفة وتعديل الموعد والظهور.

> **ابدأ من «محرر الأخبار الموسّع» أسفل هذا الدليل عند استخدام اعتماد `nashr-sabq`.** الأوصاف التاريخية التالية تخص بقية الاعتمادات عند الاختلاف؛ لا تمس صلاحيات التوكن الشخصي.

## الملخص (للتوكنات السابقة)

> عقد `nashr-sabq` الموسّع أدناه هو المرجع لهذه الهوية عند تعارض الوصف التاريخي؛ بقية الاعتمادات تتبع هذا القسم.

1. **إنشاء مسودة:** `POST https://api.sabq.org/api/internal/bot-drafts` مع ترويسة `Authorization: Bearer <SABQ_BOT_DRAFTS_TOKEN>` وجسم JSON فيه `title` و`content` (وتصنيف اختياري `categorySlug`). الرد يحمل `id` و`editUrl`.
2. **تحديث المحتوى:** `PATCH https://api.sabq.org/api/internal/bot-drafts/<id>` بنفس الترويسة والحقول التي تغيّرت فقط. يعمل على مسودة البوت `draft`، وعلى **أي** خبر `published` أياً كان مصدره (بوت أو محرر أو وكيل بريد/واتساب). ممنوع إرسال `status` أو أي حقل نشر/جدولة في الجسم — يُرفض 422. على المنشور: كل حقول التحرير (العنوان والعنوان الفرعي والمتن والموجز والغلاف وصور المتن `imageUrls` والتصنيف `categorySlug`/`categoryId` والكلمات وحقلا SEO والمصدر) ما عدا `clientReference` و`notes` (422). الحالة تبقى `published` والرابط و`publishedAt` و`source` لا تتغير.
3. **نشر فوري:** `POST https://api.sabq.org/api/internal/bot-drafts/<id>/publish` بجسم فارغ `{}`. يعمل على `draft` أو `ready_to_publish` فقط. يمكن إرسال `operationId` كـ UUID لإعادة المحاولة الآمنة. عند استخدامه تحفظ الخدمة إيصالاً دائماً مرتبطاً بالتوكن والمادة وبصمة الجسم؛ الرد يكون `{ operationId, articleId, action: "publish", status: "succeeded", response: <BotDraftResponse> }` بعد نجاح المعاملة، أو `status: "processing"` مع HTTP 202 إذا بقيت النتيجة غير محسومة. الفشل المؤكد قبل الكتابة يعاد في إيصال `status: "failed"` مع `error: { code, message }` و`executionOutcome: "not_applied"`، ولا يُستنتج الفشل من حالة المسودة. `GET .../<id>/operations/<operationId>` يعيد الإيصال نفسه. إعادة استخدام المعرّف مع جسم مختلف ترفض `409 operation_id_collision`، وملكية المادة تبقى شرطاً قبل قراءة الإيصال.
4. **جدولة:** `POST https://api.sabq.org/api/internal/bot-drafts/<id>/schedule` بجسم `{ "publishAt": "2026-09-24T18:30:00+03:00" }`. وقت الرياض يُرسل بإزاحة `+03:00` أو ما يعادله UTC (`Z`). الماضي يُرفض 400. الرد: `status: "scheduled"` و`scheduledAt` و`editUrl`.
5. **تغيير الموعد:** `PATCH .../<id>/schedule` بنفس جسم `publishAt`، والمادة حالتها `scheduled` فقط.
6. **إلغاء الجدولة:** `DELETE .../<id>/schedule` بجسم فارغ. تعود `draft` ولا تُحذف.
7. **الأرشفة:** `POST .../<id>/archive` بجسم اختياري لا يحوي إلا `{ "reason": "…" }`. التطبيق يرسل سبب المستخدم فقط، والخادم يحفظه في ملاحظات الأرشفة وسجل التدقيق. أرشفة ناعمة (`archived`) مثل اللوحة. `DELETE /<id>` يبقى 405 ولا يحذف الصف. **الاستعادة:** `POST .../<id>/restore` بجسم فارغ `{}` تعيد المادة المؤرشفة `draft` دون نشر.
8. **الظهور بعد النشر:** `PATCH .../<id>/visibility` بحقول `isFeatured` و/أو `newsType` (`breaking`|`regular`) و/أو `hideFromHomepage`. تعليم العاجل لا يرسل إشعار القرّاء.
9. **جاهز للمناوب (بدون نشر):** `PATCH .../<id>/ready` بجسم فارغ `{}`. الحالة `ready_to_publish`. محرر الوردية ينشر من اللوحة، أو البوت ينشر/يجدول لاحقاً.
10. **رفع صورة:** `POST .../images` بنفس التوكن. `deliveryUrl` غلاف (`imageUrl`) أو متن (`imageUrls`).
11. **إعادة توليد الملحقات:** `POST .../<id>/regenerate-extras` بجسم `{}` أو `{ "fields": ["summary", "keywords", "seo"] }`. يعمل على مسودة البوت `draft` وعلى أي خبر `published`، بمولّدات اللوحة نفسها، ويحفظ عبر مسار `PATCH`.

12. **إيجاد خبر من رابطه العام:** `GET .../by-public-id/<x>` حيث `<x>` هو الجزء الأخير من `https://sabq.org/article/<x>`. يرد `id` الخبر المنشور ثم يُعدَّل عبر `PATCH /<id>`.

بالنسبة للتوكنات الأخرى، تعمل المسارات أعلاه فقط على مادة `source=bot`، باستثناء أي خبر `published` (أياً كان مصدره): يُقرأ عبر `GET /:id` و`GET /by-public-id/:publicId`، ويُعدَّل محتواه عبر `PATCH /:id` و`POST /:id/regenerate-extras`. صفوف المحرر غير المنشورة (مسودة، جاهزة، مجدولة، مؤرشفة) تبقى `404 not_found` لهذه التوكنات. الاستثناء الحصري لتوكن `nashr-sabq` موثق في قسم محرر البوت أدناه. قفل التحرير النشط يُرجع `409 locked_by_editor`. التوكن الشخصي (`botpub_`) يبقى محصوراً في صفوفه هو (`sourceMetadata.publisherUserId`) في كل المسارات، فلا يصل إلى أخبار المحررين.

---

## 1) عقد الـ API

### Base URL

| البيئة | Base URL | ملاحظة |
|--------|----------|--------|
| الإنتاج | `https://api.sabq.org` | Railway مباشرة (مثل الموبايل). يتجاوز وسيط Pages فلا يتأثر بمشكلة IP الواحد. |
| الإنتاج عبر الواجهة | `https://sabq.org` | يعمل أيضاً عبر وسيط `/api/*` لكن الأفضل `api.sabq.org`. |
| محلياً | `http://localhost:5000` | `npm run dev` مع `BOT_DRAFTS_API_TOKENS` في `.env.local`. |

لا توجد بيئة staging مستقلة حالياً؛ الاختبار قبل الإنتاج يكون محلياً على Docker Postgres.

### المسارات

| الفعل | المسار | الغرض |
|-------|--------|-------|
| `POST` | `/api/internal/bot-drafts` | إنشاء مسودة عربية جديدة (الحالة `draft` دائماً) |
| `POST` | `/api/internal/bot-drafts/images` | رفع صورة غلاف واحدة إلى R2 (`sabq-news-images` / `media.sabq.org`) عبر `newsImageStorageService` |
| `GET` | `/api/internal/bot-drafts/:id` | قراءة حالة المسودة ومعرّفها ورابط التحرير. إن لم يكن الصف للبوت يُقرأ أي خبر `published` (قراءة فقط) |
| `GET` | `/api/internal/bot-drafts/by-public-id/:publicId` | إيجاد خبر `published` من رابطه العام `/article/<publicId>` (`englishSlug` أو `slug`) |
| `GET` | `/api/internal/bot-drafts/admin/report` | تقرير قراءة لمسؤول النظام عبر توكن شخصي: عدادات اليوم بالوكالة، سجل المواد، تقويم الجدولة، سجل الرصيد والتنبيهات |
| `POST` | `/api/internal/bot-drafts/duplicates` | فحص عناوين مشابهة؛ جسم JSON لتجنب تسريب العنوان في URL. التوكن الشخصي غير الإداري يرى المنشور العام والمجدول المملوك له فقط؛ مسؤول النظام يرى كل النتائج المسموح بها |
| `GET` | `/api/internal/bot-drafts/history?ids=<id,id,…>` | إسقاط تاريخ محدود لتواريخ النشر؛ للتوكن الشخصي المالك فقط |
| `PATCH` | `/api/internal/bot-drafts/:id` | تحديث محتوى مسودة بوت `draft` أو أي خبر `published` أياً كان مصدره. نفس شكل الجسم |
| `PATCH` | `/api/internal/bot-drafts/:id/ready` | انتقال واحد: `draft` → `ready_to_publish`. جسم فارغ. لا نشر |
| `POST` | `/api/internal/bot-drafts/:id/publish` | نشر فوري. جسم فارغ `{}`. من `draft` أو `ready_to_publish` |
| `GET` | `/api/internal/bot-drafts/:id/operations/:operationId` | قراءة إيصال نشر UUID للمالك فقط؛ processing/succeeded/failed |
| `POST` | `/api/internal/bot-drafts/:id/schedule` | جدولة أولى. الجسم `{ "publishAt": "<ISO-8601 مع منطقة>" }` من `draft` أو `ready_to_publish` |
| `PATCH` | `/api/internal/bot-drafts/:id/schedule` | تغيير موعد مادة `scheduled`. نفس جسم `publishAt` |
| `DELETE` | `/api/internal/bot-drafts/:id/schedule` | إلغاء الجدولة والعودة إلى `draft`. جسم فارغ. لا حذف للصف |
| `POST` | `/api/internal/bot-drafts/:id/archive` | أرشفة ناعمة لمادة `published`. الجسم `{}` أو `{ "reason": "…" }` |
| `POST` | `/api/internal/bot-drafts/:id/restore` | استعادة مادة `archived` إلى `draft`. جسم فارغ `{}`. لا نشر |
| `PATCH` | `/api/internal/bot-drafts/:id/visibility` | مميز / عاجل / إخفاء الرئيسية لمادة `published` |
| `POST` | `/api/internal/bot-drafts/:id/regenerate-extras` | إعادة توليد الموجز والكلمات المفتاحية وSEO لمسودة بوت `draft` أو أي خبر `published` |
| أي فعل آخر | `PATCH /:id/publish` و`DELETE /:id` و`PUT` و`/:id/submit-review` … | `403 forbidden_action` أو `405`. `DELETE /:id` لا يحذف ولا يؤرشف |

الكود: [`server/routes/botDrafts.ts`](../../../server/routes/botDrafts.ts) (HTTP) و[`server/services/botDraftsService.ts`](../../../server/services/botDraftsService.ts) (البيانات) و[`shared/botDrafts.ts`](../../../shared/botDrafts.ts) (العقد/Zod). ملف OpenAPI للاستيراد في أدوات البوتات: [`bot-drafts.openapi.yaml`](./bot-drafts.openapi.yaml).

### الترويسات

```
Authorization: Bearer <token>
Content-Type: application/json
User-Agent: Mozilla/5.0 (compatible; SabqBotDrafts/1.0)
```

كل الردود `Cache-Control: private, no-store`.

### تقارير «نشر سبق» وفحص التكرار

التقرير الإداري قراءة فقط ولا يغيّر قاعدة البيانات. يتطلب `Bearer botpub_*` مرتبطاً بحساب شخصي، وإعادة تحقق لحظية من دور `system_admin` أو `system.admin` أو `superadmin` ومن صلاحية `system.view_audit`. توكنات البوت المشتركة مرفوضة. معاملات التقرير الاختيارية: `from`, `to` (ISO-8601 مع المنطقة)، `agencyId`, `editorId`, `status`, `limit`, `offset`. يعيد `today` (منشور/مجدول اليوم بتوقيت الرياض وبحسب الوكالة)، `history` (المحرر الفعلي من آخر حدث مع fallback إلى submitter، التاريخ، الحالة والوكالة والرابط العام للمنشور فقط)، `calendar` (الجدولة القادمة حتى 30 يوماً عند غياب نطاق مستقبلي)، `credits` (السجل الفعلي مع الفاعل والمادة والتحويلات)، و`alerts` (باقات منخفضة/قريبة الانتهاء وحجم نشر غير معتاد). كل الأرقام مأخوذة من الصفوف القائمة وليست تقديراً من الرصيد.

فحص التكرار `POST /api/internal/bot-drafts/duplicates` يقبل `{ title, from?, to?, agencyId?, excludeId?, limit? }`. افتراضياً يفحص آخر 30 يوماً من الأخبار المنشورة و30 يوماً قادمة للجدولة. مسؤول النظام يرى كل المواد المنشورة/المجدولة في النطاق؛ التوكن الشخصي العادي يرى الأخبار المنشورة العامة (بدون كشف الوكالة) والمجدولة التي يملكها فقط. لا يعرض رابطاً عاماً للمادة المجدولة، ولا يعيد محتوى الخبر أو بيانات الحسابات.

طلبات الخوادم الصادرة إلى `api.sabq.org` يجب أن ترسل `User-Agent` متصفّح عادي؛ بدونها قد يرد Cloudflare الخطأ 1010. مثال: `User-Agent: Mozilla/5.0 (compatible; SabqBotDrafts/1.0)`. عميل `scripts/bot-drafts-client.ts` يضبط هذا الافتراضي تلقائياً.

### حقول الطلب (POST و PATCH)

| الحقل | النوع | POST | ملاحظات |
|-------|------|------|---------|
| `title` | string 3–300 | مطلوب | عنوان الخبر |
| `content` | string 20–300000 | مطلوب | HTML أو نص خام. النص الخام يتحول تلقائياً إلى فقرات `<p>` (فاصل الفقرة سطر فارغ). HTML يمر بتنقية المحرر ثم تُعاد كتابة كل `<img src="https://…">` مغلق إلى شكل صورة المحرر. |
| `contentFormat` | `"html"` \| `"text"` | اختياري | يفرض التفسير بدل الاكتشاف التلقائي (وجود وسوم = HTML). `text` يهرّب الوسوم؛ صور المتن عندها عبر `imageUrls` لا عبر لصق HTML. |
| `subtitle` | string ≤120 عند تفعيل `publish_first_validation`، وإلا ≤300 \| null | اختياري | عنوان فرعي. تجاوز السقف الفعّال: `422 subtitle_too_long` |
| `excerpt` | string ≤1000 \| null | اختياري | المقدمة/الموجز |
| `seoTitle` | string ≤70 \| null | اختياري | يُحفظ في `seo.metaTitle`؛ غيابه يحافظ على القيمة، و`null`/الفارغ يمسحها |
| `seoDescription` | string ≤160 \| null | اختياري | يُحفظ في `seo.metaDescription`؛ غيابه يحافظ على القيمة، و`null`/الفارغ يمسحها |
| `categoryId` أو `categorySlug` | string | اختياري | تصنيف منشور للقرّاء (`status=visible` في الإنتاج، ويُقبل `active` تاريخياً) من `GET https://api.sabq.org/api/categories` (عام بلا مصادقة). غير موجود أو `inactive` → `422 category_not_found`. |
| `imageUrl` | https URL \| null | اختياري | صورة **الغلاف** فقط (أعلى الخبر). ارفع عبر `POST /images` ثم ضع `deliveryUrl`. لا يُنسخ تلقائياً إلى المتن. |
| `imageUrls` | https URL[] ≤20 | اختياري | صور **المتن**. كل عنصر `deliveryUrl` من `POST /images`. الخادم يلحقها أسفل الجسم بترتيب المصفوفة كعقدة TipTap `img` (انظر «صور المتن»). الرابط الموجود أصلاً داخل المتن لا يُكرَّر. |
| `infographic` | boolean | اختياري | `true` = مادة إنفوجرافيك (مفتاح «إنفوجرافيك» في المحرر): `articleType='infographic'` و`infographicType='image'`. عندها `imageUrl` هو الإنفوجرافيك العمودي نفسه ولا يُكرَّر في `imageUrls`. `false` يعيدها خبراً. على المسودة فقط؛ الخبر المنشور يرفضه 422. `articleType` نفسه يبقى ممنوعاً. |
| `infographicBannerUrl` | https URL \| null | اختياري | البانر العرضي 16:9 لمادة الإنفوجرافيك (البطاقات والرئيسية). ارفعه عبر `POST /images`. مسموح على المنشور أيضاً. |
| `keywords` | string[] ≤20 | اختياري | تُحفظ في `seo.keywords` وتبقى عند تحديث حقول SEO الأخرى |
| `sourceUrl` | http(s) URL \| null | اختياري | المصدر الأصلي |
| `clientReference` | string ≤120 | اختياري | معرّف البوت الداخلي للمادة (يُعاد في الرد للمطابقة) |
| `notes` | string ≤2000 \| null | اختياري | ملاحظة للمحررين (مثل: «تحقق من الأرقام») |

في `PATCH` كل الحقول اختيارية ويلزم حقل واحد على الأقل. الحقول غير المعروفة تُرفض `400`.

الردود تعيد `seoTitle` و`seoDescription` مقروءين من `seo.metaTitle` و`seo.metaDescription`، إضافة إلى `keywords` من `seo.keywords`؛ لذلك يمكن للبوت التحقق من الحفظ عبر `GET`.

### الحقول الممنوعة (ترفض 422 قبل أي معالجة)

`status`, `publishType`, `scheduledAt`, `publishedAt`, `reviewStatus`, `reviewedBy`, `reviewedAt`, `reviewNotes`, `authorId`, `submitterId`, `reporterId`, `opinionAuthorId`, `publisherId`, `isPublisherNews`, `isPublisherContent`, `newsType`, `isFeatured`, `isReading`, `hideFromHomepage`, `displayOrder`, `slug`, `englishSlug`, `articleType`, `draftCreatedAt`, `correctedAt`, `verdictAt`, `source`, `sourceMetadata`, `aiGenerated`, `submitForReview`, `confirmStatusDowngrade`.

القائمة المرجعية: `BOT_DRAFT_FORBIDDEN_FIELDS` في `shared/botDrafts.ts`.

### الحالة: مسودة، جاهزية، نشر، جدولة

`articles.status` عمود نصّي (ليس enum في Postgres). القيمة الجديدة `ready_to_publish` لا تحتاج ترحيل مخطط. `reviewStatus` يبقى لمسار مراجعة الرأي (`pending_review` …) ولا يُستخدم هنا؛ رد البوت يعرض الجاهزية في الحقل `status`.

- الإدراج يكتب `status='draft'`, `reviewStatus=null`, `publishType='instant'`, `scheduledAt=null`, `publishedAt=null`, `articleType='news'`, `newsType='regular'`, `source='bot'` — قيم ثابتة في الخدمة لا تأتي من الطلب.
- الإسناد من الخادم فقط: `authorId` و`reporterId` = حساب «صحيفة سبق» (`BOT_DRAFTS_AUTHOR_USER_ID` أو الافتراضي). البوت لا يرسلهما (`422 forbidden_fields`). عند `PATCH` المحتوى يُملأ `reporterId` فقط إن كان فارغاً — اختيار المحرر لا يُستبدل. حساب الإسناد غير موجود/غير نشط → `503 author_not_configured`.
- تحديث المحتوى يضرب صف `source='bot'` في `draft`، أو أي صف `published` أياً كان `source`. صف البوت بعد `ready_to_publish` أو الجدولة أو الأرشفة أو الحذف يُرجع `409 not_a_draft`. صف ليس للبوت وغير منشور يبقى `404 not_found`.
- تعديل خبر منشور ليس للبوت يمر بالمسار نفسه حرفياً: نفس الحقول المسموحة و`422 forbidden_fields` لـ`clientReference`/`notes`، وقفل المحرر، وحارس `draft_changed`، وإبطال الكاش، وسجل النسخ `article_revisions` عند تغيير حقل ظاهر، وسجل اللوحة (`recordArticleSave`). `source` و`sourceMetadata` والإسناد لا تُلمس، فيبقى الخبر خبر المحرر. بيانات الحدث تحمل `originalSource` (مصدر الصف قبل التعديل) و`clientReference: null` حين لا مرجع للبوت.
- على `published`: الحقول المسموحة `title`, `subtitle`, `excerpt`, `content`, `contentFormat`, `categoryId`, `categorySlug`, `sourceUrl`, `imageUrl`, `imageUrls`, `keywords`, `seoTitle`, `seoDescription`, `riskLabel`, `updateReason`. `clientReference` و`notes` تُرفضان `422 forbidden_fields`: مرجع البوت وملاحظاته لا يتغيران بعد النشر. `imageUrls` تُلحق أسفل المتن الجديد إن أُرسل `content` في الطلب نفسه، وإلا أسفل المتن المخزّن، دون تكرار رابط موجود في المتن أو مكرر داخل المصفوفة. `categorySlug`/`categoryId` يمر بالتحقق نفسه للمسودة: غير موجود أو `inactive` → `422 category_not_found` بلا كتابة. `status` و`publishedAt` و`slug` لا تُكتب، وكذلك `draftCreatedAt` و`correctedAt` و`verdictAt`. `excerpt` يزامن `aiSummary` ويمسح `aiBullets` كما يفعل حفظ اللوحة، في الإنشاء والتحديث أيضاً. `seoTitle` و`seoDescription` يكتبان المفاتيح القانونية `seo.metaTitle` و`seo.metaDescription` مع دمج `keywords` وباقي مفاتيح SEO؛ `seoMetadata` يبقى للأثر الفني مثل `editorialModifiedAt`. `updatedAt` يتقدم، و`seo_metadata.editorialModifiedAt` يُدمج ذرياً عند تغيّر حقل ظاهر. مع علم `publish_first_revision_history` يُكتب صف في `article_revisions` إلى جانب `article_events`. `riskLabel` معلوماتي: `sensitive` لا يمنع النشر ولا الجدولة ولا تصحيح المحتوى (منذ 2026-10-11).
- `POST /:id/verdict` بجسم `{ verdict: "ok"|"minor"|"major", reviewerName, note? }` وبنفس Bearer. `verdictAt` من الخادم ويُرفض إن أُرسل. الصف ليس `source=bot` → `404`. الحكم معلوماتي ولا يشترطه النشر.
- تغيير التصنيف على المنشور يطابق `PATCH /api/admin/articles/:id`: الرابط العام `/article/<englishSlug>` لا يحمل التصنيف، فلا يتغير `slug` ولا `englishSlug` ولا يلزم تحويل 301. `categoryId` حقل ظاهر فيتقدم `editorialModifiedAt`، ويدخل سجل `article_revisions` مع علم السجل. أرشيف القسمين القديم والجديد في الذاكرة يُمسح عبر نمط `^category-articles:` داخل `invalidateArticleWrite`. اللوحة لا تطهّر صفحات الأقسام على Cloudflare عند نقل التصنيف، ومسار البوت يطابقها فلا يطهّرها أيضاً.
- إبطال الكاش بعد تعديل المنشور هو مسار `PATCH /api/admin/articles/:id`: `invalidateArticleWrite` (ذاكرة القوائم والمقال بما فيها نافذة العشر ثوانٍ، جيل seo-meta، Redis pub/sub، purge Cloudflare للرئيسية ولـ`slug`/`englishSlug`) ثم حذف `lite-feed`. لا مسح لخرائط الموقع في Redis ولا لذاكرة `sitemap-news` لأن حفظ المحتوى في اللوحة لا يمسحها. لا إشعار دفع ولا IndexNow ولا إعادة نشر.
- `PATCH /:id/ready` ينقل `draft` → `ready_to_publish` فقط، بلا `publishedAt` وبلا مرور على ناشر الإنتاج. قفل تحرير نشط → `409 locked_by_editor`. جسم فيه حقول → `400`، وحقل ممنوع مثل `status` → `422`.
- `POST /:id/publish` و`POST /:id/schedule` يعملان على `source=bot` في `draft` أو `ready_to_publish`. صف محرر → `404 not_found`. منشور أو مجدول أو مؤرشف → `409 not_a_draft`. قفل تحرير → `409 locked_by_editor`.
- النشر الفوري يكتب نفس أعمدة زر «نشر» في اللوحة: `status=published` و`publishType=instant` و`publishedAt` الآن و`displayOrder` بثواني يونكس، ثم يُبطل كاش القرّاء وCDN (`invalidateArticleWrite`) ويُرسل IndexNow على `englishSlug`. الإسناد لا يتغير.
- الجدولة تكتب `status=scheduled` و`publishType=scheduled` و`scheduledAt`. ناشر المواد المجدولة (`publishScheduledArticles`) يرقّيها عند حلول الموعد كما لو جدولها محرر. لا نشر فوري من هذا المسار.
- تفويض البوت هو توكن Bearer لا جلسة Passport ولا `denyPublish`. في التوكن الشخصي، أخبار `news` ذات byline حساب «صحيفة سبق» لا تطلب ترخيصاً مهنياً من مستخدم التوكن؛ تبقى صلاحيات RBAC والتوكن والملكية وحصة الناشر سارية. legacy bot أو byline مخصص يمر من بوابة الترخيص القائمة، والقنوات التحريرية الأخرى لا تتغير.
- من `ready_to_publish` المحرر ما زال يستطيع النشر من اللوحة أو الإرجاع إلى `draft` (يعيد `updatable: true`). حفظ المحرر يُبقي الجاهزية.
- القائمة: `GET /api/admin/articles?status=ready_to_publish` وشريحة «جاهز للنشر» في إدارة الأخبار. العداد `readyToPublish` في `/api/admin/articles/metrics` (مفتاح الكاش `articles:admin:metrics:v4`) ولا يُحسب ضمن المسودات. المادة لا تظهر للقرّاء لأن الواجهة العامة تشترط `published`.

### مثال إنشاء

```http
POST /api/internal/bot-drafts HTTP/1.1
Host: api.sabq.org
Authorization: Bearer ****
Content-Type: application/json
User-Agent: Mozilla/5.0 (compatible; SabqBotDrafts/1.0)

{
  "title": "أمانة الرياض تطلق مبادرة لتشجير 500 حديقة",
  "content": "أعلنت أمانة منطقة الرياض اليوم عن انطلاق مبادرة...\n\nوتستهدف المبادرة...",
  "excerpt": "مبادرة جديدة لتشجير الحدائق في العاصمة.",
  "categorySlug": "local",
  "imageUrl": "https://media.sabq.org/news/cover.webp",
  "imageUrls": ["https://media.sabq.org/news/body-1.webp"],
  "keywords": ["الرياض", "تشجير"],
  "sourceUrl": "https://spa.gov.sa/...",
  "clientReference": "grok-2026-09-20-0042",
  "notes": "تحقق من الرقم 500 قبل النشر"
}
```

```json
HTTP/1.1 201 Created
{
  "id": "0d8c8a1e-6f2b-4b1e-9d2a-2f6f4f9d1a11",
  "status": "draft",
  "updatable": true,
  "title": "أمانة الرياض تطلق مبادرة لتشجير 500 حديقة",
  "subtitle": null,
  "slug": "أمانة-الرياض-تطلق-مبادرة-لتشجير-500-حديقة",
  "excerpt": "مبادرة جديدة لتشجير الحدائق في العاصمة.",
  "categoryId": "…",
  "categorySlug": "local",
  "imageUrl": "https://media.sabq.org/news/cover.webp",
  "bodyImageUrls": ["https://media.sabq.org/news/body-1.webp"],
  "sourceUrl": "https://spa.gov.sa/...",
  "keywords": ["الرياض", "تشجير"],
  "source": "bot",
  "bot": "grok-bot",
  "clientReference": "grok-2026-09-20-0042",
  "notes": "تحقق من الرقم 500 قبل النشر",
  "editUrl": "https://sabq.org/dashboard/articles/0d8c8a1e-…/edit",
  "previewUrl": "https://sabq.org/dashboard/articles/0d8c8a1e-…/preview",
  "createdAt": "2026-09-20T10:00:00.000Z",
  "updatedAt": "2026-09-20T10:00:00.000Z"
}
```

### مثال تحديث

```http
PATCH /api/internal/bot-drafts/0d8c8a1e-6f2b-4b1e-9d2a-2f6f4f9d1a11 HTTP/1.1
Authorization: Bearer ****
Content-Type: application/json
User-Agent: Mozilla/5.0 (compatible; SabqBotDrafts/1.0)

{ "title": "أمانة الرياض تطلق مبادرة لتشجير 500 حديقة خلال عام", "excerpt": "…" }
```

الرد `200` بنفس شكل الإنشاء، ويضيف `status` و`publishedAt` و`updatable`. على المسودة `updatable: true`. على أي خبر منشور (للبوت أو لغيره) `status` يبقى `"published"` و`updatable: true` و`publishedAt` والـ`slug` و`publicUrl` لا تتغير حتى لو تغيّر العنوان أو التصنيف (المحرر يغيّر الرابط من اللوحة إن لزم). `notes` أو `clientReference` على المنشور → `422 forbidden_fields`. مؤرشف أو محذوف → `409 not_a_draft`.

### رفع صورة غلاف — `POST /api/internal/bot-drafts/images`

نفس توكنات `BOT_DRAFTS_API_TOKENS` (ليس SendGrid ولا أي سر بريد). مسار وسائط فقط: يخزّن **على Cloudflare R2** (`sabq-news-images` عبر `newsImageStorageService`، الغرض `bot-article-image` + `forceR2: true`) ويعيد رابط العرض العام `https://media.sabq.org/…`؛ لا ينشئ مسودة ولا ينشر. لا يُستخدم Cloudflare Images كمخزن أساسي هنا حتى لو كانت نسبة الرول-آوت أقل من 100٪.

| العنصر | القيمة |
|--------|--------|
| Method / Path | `POST /api/internal/bot-drafts/images` |
| Authorization | `Bearer <SABQ_BOT_DRAFTS_TOKEN>` |
| Content-Type | `multipart/form-data` (يضبطه العميل تلقائياً مع الـ boundary) |
| الحقل | `file` — ملف واحد |
| الأنواع | `image/jpeg`, `image/png`, `image/webp`, `image/gif` — تُرفض غير الصور، ويُتحقق من البايتات السحرية |
| الحجم | حد أقصى **10MB** (نفس `/api/media/upload`) |
| المخزن | R2 إلزامي: `forceR2` يتجاوز `NEWS_IMAGES_R2_ROLLOUT_PERCENT` ولا يسقط على Cloudflare Images |
| `deliveryUrl` | رابط https على `https://media.sabq.org/news/…` (ليس `imagedelivery.net`) |
| CSRF | معفى عبر بادئة `/api/internal/` الحالية |
| المحدد | نفس محدد كتابة البوت (`BOT_DRAFTS_WRITE_RATE_LIMIT`، افتراضي 30/دقيقة) |

```http
POST /api/internal/bot-drafts/images HTTP/1.1
Host: api.sabq.org
Authorization: Bearer ****
Content-Type: multipart/form-data; boundary=----sabq
User-Agent: Mozilla/5.0 (compatible; SabqBotDrafts/1.0)

------sabq
Content-Disposition: form-data; name="file"; filename="cover.jpg"
Content-Type: image/jpeg

<bytes>
------sabq--
```

```json
HTTP/1.1 201 Created
{
  "deliveryUrl": "https://media.sabq.org/news/2026/09/…/w1600.webp",
  "imageId": "…",
  "filename": "cover.jpg",
  "provider": "r2",
  "thumbnailUrl": "https://media.sabq.org/news/2026/09/…/w480.webp",
  "width": 1600,
  "height": 900,
  "purpose": "bot-article-image"
}
```

مرّر `deliveryUrl` كما هو إلى `imageUrl` (غلاف) أو أدخله في `imageUrls` (متن). هذا الرابط هو عنوان R2 العام (`media.sabq.org`) وليس Cloudflare Images. إن لم يكن R2 مضبوطاً: `503 storage_unavailable`. فشل الرفع إلى R2: `502 upload_failed` (بلا بديل Images). ملف أكبر من 10MB: `400 file_too_large`. بايتات ليست صورة: `400 invalid_image`.

### صور المتن — أسفل الجسم أو داخله

الغلاف (`imageUrl`) يظهر أعلى الخبر في المعاينة والمحرر، ولا يدخل المتن. صورة داخل المقال هي عقدة TipTap `image` (`client/src/components/editor-extensions/ResizableImage.ts`): وسم `<img src>` مع `class="sabq-article-image sabq-image--center"` و`data-align="center"` و`data-width="100%"`. المعاينة (`ArticlePreview`) تعرض هذا الوسم عبر DOMPurify كصورة. رابط https خام داخل فقرة `<p>` يبقى نصاً.

المسار الرسمي للبوت — ارفع كل ملف عبر `POST /images` ثم:

```json
{
  "content": "فقرة أولى من الخبر.\n\nفقرة ثانية.",
  "imageUrl": "https://media.sabq.org/news/cover.webp",
  "imageUrls": [
    "https://media.sabq.org/news/body-1.webp",
    "https://media.sabq.org/news/body-2.webp"
  ]
}
```

الخادم يحوّل النص إلى فقرات ثم يلحق الصور **أسفل المتن** بهذا الشكل (مختصراً):

```html
<p>فقرة أولى من الخبر.</p>
<p>فقرة ثانية.</p>
<img src="https://media.sabq.org/news/body-1.webp" alt="صورة" data-align="center" data-width="100%" class="sabq-article-image sabq-image--center" style="width: 100%; float: none; margin: 1.5rem auto; max-width: 100%; height: auto;">
<img src="https://media.sabq.org/news/body-2.webp" alt="صورة" data-align="center" data-width="100%" class="sabq-article-image sabq-image--center" style="width: 100%; float: none; margin: 1.5rem auto; max-width: 100%; height: auto;">
```

ليس ألبوماً (`div[data-image-gallery]`). كل صورة عقدة `img` مستقلة مثل زر الصورة في المحرر.

لوضع صورة **داخل** المتن (بين الفقرات) أرسل `contentFormat: "html"` ووسم `<img src="https://…">` مغلقاً حيث تريدها. الخادم يبقي النص ويعيد كتابة الوسم إلى الشكل أعلاه، ويحذف `onerror` وأي `src` ليس `https://`. ثم يلحق `imageUrls` في النهاية دون تكرار رابط موجود.

`PATCH` بـ `imageUrls` وحدها (بلا `content`) يلحق الصور أسفل HTML المخزّن ولا يغيّر عرض أو محاذاة صور ضبطها المحرر. `PATCH` مع `content` يستبدل المتن ثم يلحق `imageUrls`.

`GET` لا يعيد المتن افتراضياً، ويعيد `bodyImageUrls`: روابط `img` في الجسم بالترتيب. لطلب المتن الكنسي المخزّن كما هو بصيغة HTML أرسل `GET /:id?includeContent=1`؛ عندها يضاف `content` و`contentFormat: "html"` إلى رد القراءة المفردة فقط. `includeContent` لا يقبل إلا القيمة النصية `1` مرة واحدة، وأي قيمة أخرى أو مصفوفة تعيد `400 validation_error`. الغلاف لا يظهر في `bodyImageUrls` إلا إذا وُضع أيضاً في المتن.

لا تضع رابط الصورة كنص. الاستثناء الوحيد: في وضع النص، فقرة كاملة لا تحتوي إلا `https://media.sabq.org/…` تتحول إلى صورة في مكانها. جملة فيها الرابط تبقى نصاً.

وسم `<img` غير المغلق (بلا `>`) كان يبتلع الفقرات التالية داخل محلّل المعاينة وTipTap فيبدو المتن فارغاً. الخادم يسقط هذه البداية المكسورة ويبقي النص. استخدم `imageUrls` أو `<img …>` مغلقاً.

### تعليم «جاهز للنشر» — `PATCH /api/internal/bot-drafts/:id/ready`

بعد أن يعتمد علي المسودة في المحادثة، البوت يستدعي هذا المسار بجسم فارغ. لا يرسل `status` ولا متنًا.

```http
PATCH /api/internal/bot-drafts/0d8c8a1e-6f2b-4b1e-9d2a-2f6f4f9d1a11/ready HTTP/1.1
Host: api.sabq.org
Authorization: Bearer ****
Content-Type: application/json
User-Agent: Mozilla/5.0 (compatible; SabqBotDrafts/1.0)

{}
```

```json
{
  "id": "0d8c8a1e-6f2b-4b1e-9d2a-2f6f4f9d1a11",
  "status": "ready_to_publish",
  "updatable": false,
  "editUrl": "https://sabq.org/dashboard/articles/0d8c8a1e-6f2b-4b1e-9d2a-2f6f4f9d1a11/edit",
  "previewUrl": "https://sabq.org/dashboard/articles/0d8c8a1e-6f2b-4b1e-9d2a-2f6f4f9d1a11/preview"
}
```

| الحالة الحالية | النتيجة |
|----------------|---------|
| `draft` وبلا قفل | `200` و`status: "ready_to_publish"` و`updatable: false` |
| `draft` وعليها قفل محرر | `409 locked_by_editor` |
| `ready_to_publish` أو `published` / `scheduled` / `archived` | `409 not_a_draft` مع `details.status` |
| ليست من إنشاء بوت | `404 not_found` |
| `PATCH /:id/publish` (الفعل الخطأ) | `403 forbidden_action` — النشر الصحيح `POST` |

### مثال قراءة

`GET /:id` يقرأ صف البوت بأي حالة. إن لم يكن الصف للبوت يُعاد أي خبر `published` بالشكل نفسه (`source` يحمل المصدر الأصلي، و`bot`/`clientReference` قد يكونان `null`، و`updatable: true`). صفوف المحرر غير المنشورة → `404 not_found`.

### إيجاد خبر من رابطه العام — `GET /api/internal/bot-drafts/by-public-id/:publicId`

`publicId` هو الجزء الأخير من `https://sabq.org/article/<publicId>`. يُطابق كما يحلّه الموقع (`storage.getArticleBySlug`): `english_slug = x` أو `slug = x`، وتطابق `english_slug` مقدَّم. أرسل المعرّف مرمّزاً URL مرة واحدة (Express يفكه مرة واحدة، لا فك ثانٍ) ويُقص الفراغ. نفس المصادقة وصلاحية `read` التي يطلبها `GET /:id`، والتوكن الشخصي محصور في صفوفه.

```bash
curl -sS "$B/api/internal/bot-drafts/by-public-id/abc12xy" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN"
```

```json
{
  "id": "7c1f…",
  "status": "published",
  "title": "عنوان الخبر",
  "slug": "عنوان-الخبر",
  "englishSlug": "abc12xy",
  "source": "manual",
  "categorySlug": "local",
  "publishedAt": "2026-10-30T08:00:00.000Z",
  "updatedAt": "2026-10-30T08:10:00.000Z",
  "publicUrl": "https://sabq.org/article/abc12xy",
  "updatable": true
}
```

| الحالة | الرد |
|--------|------|
| خبر `published` يطابق | `200` بالشكل أعلاه |
| لا خبر منشور يطابق (أو مسودة/مجدول/مؤرشف) | `404 not_found` |
| `publicId` فارغ بعد القص أو أطول من 300 حرف | `400 validation_error` |
| توكن مفقود أو خاطئ | `401 unauthorized` |
| توكن شخصي بلا صلاحية `read` | `403 forbidden_action` |
| ورد في المادة عنصر من «الكلمات المحظورة من النشر» عند النشر أو الجدولة | `403 forbidden_action` مع `details.reason="banned_word"` و`details.bannedWords` و`details.held=true` (حُفظت مسودة بانتظار رئيس التحرير)؛ اعرض `message` كما هي. إضافة كلمات للقائمة: `POST /api/internal/bot-banned-words` (انظر SYSTEM.md) |
| خبر وكالة (`publisherId` من التوكن) وباقة الوكالة بلا رصيد صالح، عند النشر أو الجدولة | `403 forbidden_action` مع `details.reason="no_credits"` والرسالة نفسها التي في لوحة الناشر؛ اعرض `message` كما هي. الخصم يتم داخل معاملة النشر نفسها (رصيد واحد لكل خبر، مرة واحدة)، فلا يُنشر خبر وكالة بلا خصم. الجدولة تفحص وجود رصيد دون حجزه؛ إن انتهى الرصيد قبل الموعد تُعاد المادة مسودة مع `scheduleFailure` ولا تُنشر |

### نشر فوري — `POST /api/internal/bot-drafts/:id/publish`

جسم فارغ. لا ترسل `status` ولا `authorId`. الخادم ينشر المادة الآن ويبقي إسناد «صحيفة سبق».

```http
POST /api/internal/bot-drafts/0d8c8a1e-6f2b-4b1e-9d2a-2f6f4f9d1a11/publish HTTP/1.1
Host: api.sabq.org
Authorization: Bearer ****
Content-Type: application/json
User-Agent: Mozilla/5.0 (compatible; SabqBotDrafts/1.0)

{}
```

```json
{
  "id": "0d8c8a1e-6f2b-4b1e-9d2a-2f6f4f9d1a11",
  "status": "published",
  "updatable": false,
  "editUrl": "https://sabq.org/dashboard/articles/0d8c8a1e-6f2b-4b1e-9d2a-2f6f4f9d1a11/edit",
  "publicUrl": "https://sabq.org/article/abc12xy",
  "publishedAt": "2026-09-24T12:00:00.000Z",
  "scheduledAt": null
}
```

`publicUrl` هو رابط القارئ: `{PUBLIC_SITE_URL أو https://sabq.org}/article/{englishSlug}`. يُفضَّل `englishSlug` لأن الرابط العربي (`slug`) يُحوَّل 301 إليه. الصفحة العامة تعرض المادة عندما `status` هي `published`.

| الحالة | النتيجة |
|--------|---------|
| `draft` أو `ready_to_publish` وبلا قفل | `200` و`status: "published"` و`updatable: true` و`publicUrl` |
| قفل محرر | `409 locked_by_editor` |
| `published` / `scheduled` / `archived` | `409 not_a_draft` مع `details.status` |
| ليست `source=bot` | `404 not_found` |
| جسم فيه حقول محتوى | `400 validation_error` |
| جسم فيه `status` أو `authorId` | `422 forbidden_fields` |
| `PATCH /:id/publish` | `403 forbidden_action` |

### جدولة — `POST /api/internal/bot-drafts/:id/schedule`

```json
{ "publishAt": "2026-09-24T18:30:00+03:00" }
```

`2026-09-24T18:30:00+03:00` هو 18:30 بتوقيت الرياض ويساوي `2026-09-24T15:30:00Z`. الوقت بلا `Z` أو `±hh:mm` مرفوض حتى لا يُفسَّر كتوقيت الخادم. موعد في الماضي أو مساوٍ للآن → `400` ورسالة تذكر `+03:00`.

النتيجة: `status: "scheduled"` و`publishType=scheduled` و`scheduledAt` المحفوظ. عند حلول الموعد ينشرها عامل `publishScheduledArticles` (نفس مسار جدولة المحرر: كاش، تنبيهات، ترقية إلى `published`). الرد يؤكد `scheduledAt` و`editUrl` و`publicUrl` (الرابط نفسه يُفتح بعد النشر). `updatable: false`.

نفس قيود القفل والمصدر والحالة كالنشر الفوري. `scheduledAt` داخل الجسم يبقى `422 forbidden_fields`؛ الحقل المقبول اسمه `publishAt` فقط.

`GET /api/internal/bot-drafts/<id>` → `200` بنفس الشكل، ويضيف `isFeatured` و`newsType` و`hideFromHomepage`. بعد التعليم: `status: "ready_to_publish"`, `updatable: false`. بعد النشر: `status: "published"` و`updatable: true` و`publicUrl`. بعد الجدولة: `status: "scheduled"` و`scheduledAt` و`updatable: false`. بعد إلغاء الجدولة: `status: "draft"` و`updatable: true` و`scheduledAt: null`. بعد الأرشفة: `status: "archived"` و`updatable: false`.

### تغيير موعد الجدولة — `PATCH /api/internal/bot-drafts/:id/schedule`

نفس جسم الجدولة الأولى، وعلى مادة `source=bot` حالتها `scheduled` فقط:

```json
{ "publishAt": "2026-09-24T21:00:00+03:00" }
```

الوقت بلا إزاحة أو في الماضي → `400 validation_error`. `scheduledAt` داخل الجسم → `422 forbidden_fields`؛ الاسم المقبول `publishAt`. الرد `200`: `status` تبقى `"scheduled"` و`scheduledAt` الجديد و`updatable: false`. لا يُعاد تنبيه «تمت الجدولة» لأن الحالة لم تنتقل إلى `scheduled` من حالة أخرى (نفس سلوك حفظ المحرر لموعد قائم). الكرون `publishScheduledArticles` ينشر عند الموعد الجديد.

| الحالة | النتيجة |
|--------|---------|
| `scheduled` وبلا قفل ووقت مستقبلي بإزاحة | `200` و`scheduledAt` الجديد |
| قفل محرر | `409 locked_by_editor` |
| ليست `scheduled` (مسودة أو منشورة أو مؤرشفة) | `409 not_scheduled` مع `details.status` |
| ليست `source=bot` | `404 not_found` |

### إلغاء الجدولة — `DELETE /api/internal/bot-drafts/:id/schedule`

جسم فارغ `{}`. المادة تعود `draft` (`publishType=instant` و`scheduledAt=null`) فيقدر البوت أن يعدّل محتواها أو ينشرها أو يجدولها من جديد. الصف لا يُحذف ولا يُؤرشف. لا تنبيه بريد لأن الهبوط من `scheduled` إلى `draft` في اللوحة لا يُطلق تنبيه أصحاب المصلحة.

```http
DELETE /api/internal/bot-drafts/0d8c8a1e-6f2b-4b1e-9d2a-2f6f4f9d1a11/schedule HTTP/1.1
Host: api.sabq.org
Authorization: Bearer ****
Content-Type: application/json
User-Agent: Mozilla/5.0 (compatible; SabqBotDrafts/1.0)

{}
```

```json
{
  "status": "draft",
  "updatable": true,
  "scheduledAt": null,
  "publishedAt": null
}
```

| الحالة | النتيجة |
|--------|---------|
| `scheduled` وبلا قفل | `200` و`status: "draft"` و`updatable: true` |
| قفل محرر | `409 locked_by_editor` |
| ليست `scheduled` | `409 not_scheduled` |
| ليست `source=bot` | `404 not_found` |
| جسم فيه `status` | `422 forbidden_fields` |

### أرشفة مادة منشورة — `POST /api/internal/bot-drafts/:id/archive`

هذا هو حذف البوت. يطابق أرشفة لوحة الأخبار (`PATCH /api/admin/articles/:id` بحالة `archived`، و`POST /api/admin/articles/:id/archive`): `status=archived` و`reviewStatus=null`. لا `DELETE` من جدول `articles`. المحرر يستطيع لاحقاً استعادتها من اللوحة (`POST /api/admin/articles/:id/restore` يعيدها `draft`). `DELETE /api/internal/bot-drafts/:id` يبقى `405` حتى لا يُفهم كحذف نهائي.

جسم فارغ، أو سبب اختياري يُحفظ في `reviewNotes` (الحد 1000 حرف) مثل ملاحظة الأرشفة في اللوحة:

```json
{ "reason": "الخبر مكرر وتم نشر النسخة المعتمدة" }
```

بعد الأرشفة تختفي المادة من الموقع بالطريقة نفسها التي تختفي بها أرشفة المحرر، لأن الرئيسية وشريط العاجل وخلاصات RSS وخرائط الموقع كلها تشترط `status=published`. صفحة SSR (`seo-bundle`) ترد 404 لغير المنشور. إبطال الكاش هو `invalidateArticleWrite` بسبب يحوي `archive` (بلا تدفئة لصفحة غادرت الموقع) بالإضافة إلى مسح كاش `sitemap-news` في الذاكرة وكاش Redis لخرائط المقالات العربية وفهرسها، وتطهير Cloudflare لـ `/sitemap-news.xml` و`/sitemap.xml` ودلو المقال الذي يحوي المعرّف و`/api/rss/articles`. أرشفة اللوحة اليوم لا تُسقط كاش الخرائط ذا الست ساعات بنفسها؛ مسار البوت يسقطه حتى لا يبقى الرابط في الخريطة بعد الأرشفة.

تنبيه صاحب الاسم (حساب «صحيفة سبق») بالدفع والبريد يُرسل كما في أرشفة اللوحة العربية. لا إشعار عام للقرّاء بأن الخبر حُذف.

| الحالة | النتيجة |
|--------|---------|
| `published` وبلا قفل | `200` و`status: "archived"` و`updatable: false` |
| قفل محرر | `409 locked_by_editor` |
| ليست منشورة | `409 not_published` مع `details.status`. إن كانت `scheduled` فالرسالة تدل على `PATCH/DELETE /schedule` |
| ليست `source=bot` | `404 not_found` |
| `status` أو `reviewNotes` في الجسم | `422 forbidden_fields`. السبب اسمه `reason` |
| `DELETE /:id` | `405 forbidden_action` — لا حذف |

### استعادة مادة مؤرشفة — `POST /api/internal/bot-drafts/:id/restore`

تعيد مادة البوت `archived` إلى `draft` حتى يكمل صاحبها تحريرها أو ينشرها بخطوة منفصلة. تطابق استعادة اللوحة (`POST /api/admin/articles/:id/restore`). لا تنشر، ولا تعيد موعد جدولة قديماً (`publishType=instant` و`scheduledAt=null`)، ولا تغيّر `publishedAt` ولا الرابط. تحتاج صلاحية الأرشفة نفسها، والتوكن الشخصي يبقى محصوراً في صفوفه.

الجسم فارغ `{}`. أي حقل آخر → `400 validation_error`، وحقل ممنوع مثل `status` → `422 forbidden_fields`.

| الحالة | النتيجة |
|--------|---------|
| `archived` وبلا قفل | `200` و`status: "draft"` و`updatable: true` |
| قفل محرر | `409 locked_by_editor` |
| ليست مؤرشفة | `409 not_archived` مع `details.status` |
| ليست `source=bot` أو ليست لصاحب التوكن | `404 not_found` |

### الظهور — `PATCH /api/internal/bot-drafts/:id/visibility`

لمادة `published` و`source=bot` فقط. الحقول هي أعمدة المحرر العربي نفسها، وحقل واحد على الأقل:

| الحقل | العمود | معنى `true` / القيمة |
|-------|--------|----------------------|
| `isFeatured` | `articles.isFeatured` | مميز. مطابق `POST /api/admin/articles/:id/feature` بجسم `{ "featured": true/false }` |
| `newsType` | `articles.newsType` | `"breaking"` عاجل أو `"regular"`. المحرر لا يستخدم القيمة القديمة `"featured"` هنا؛ التمييز حقل `isFeatured`. مطابق قلب `POST /toggle-breaking` لكن بالقيمة الصريحة لا بالقلب الأعمى |
| `hideFromHomepage` | `articles.hideFromHomepage` | `true` يخفي الخبر من الرئيسية وشريط العاجل ويبقي رابطه المباشر. مطابق مربع المحرر |

```json
{ "isFeatured": true, "newsType": "breaking", "hideFromHomepage": false }
```

لإلغاء العاجل: `{ "newsType": "regular" }`. لإظهاره في الرئيسية من جديد: `{ "hideFromHomepage": false }`.

**الإشعارات:** تعليم العاجل أو إلغاؤه، والتمييز، وإخفاء الرئيسية **لا ترسل إشعار دفع للقرّاء**. زرّا اللوحة `POST /feature` و`POST /toggle-breaking` لا يرسلان دفعاً؛ دفع العاجل يخرج فقط عند **النشر** إذا كانت `newsType=breaking` في تلك اللحظة (`POST /publish` أو كرون الجدولة). مسار البوت يطابق ذلك عمداً: وسم خبر منشور بأنه عاجل لا يعيد بث الإشعار. إبطال الكاش يطابق اللوحة (`invalidateArticleWrite` + `lite-feed`). عند **إلغاء** العاجل يُطهَّر شريط العاجل على Cloudflare أيضاً، لأن إبطال اللوحة يمرّر الصف بعد التحديث فلم يعد `breaking` وقد يترك نسخة الحافة حتى انتهاء عمرها. تغيير `newsType` يُنسخ إلى الترجمة الإنجليزية المرتبطة (`en_articles.seoMetadata.sourceArticleId`) مثل زر العاجل العربي. `isFeatured` و`hideFromHomepage` لا يُنسخان إلى الإنجليزية، مثل اللوحة العربية.

إخفاء الرئيسية لا يُخرج الخبر من RSS ولا من رابطه؛ استعلام RSS يشترط `published` فقط. الرئيسية وشريط العاجل يشترطان `hideFromHomepage=false`.

هذه الحقول الثلاثة ممنوعة في جسم الإنشاء والتحديث والنشر (422). الاستثناء هذا المسار فقط.

| الحالة | النتيجة |
|--------|---------|
| `published` وبلا قفل وحقل ظهور واحد على الأقل | `200` والقيم الجديدة في `isFeatured` / `newsType` / `hideFromHomepage` |
| جسم فارغ أو `newsType: "featured"` | `400 validation_error` |
| `status` أو `authorId` مع حقل ظهور | `422 forbidden_fields` |
| قفل محرر | `409 locked_by_editor` |
| ليست منشورة | `409 not_published` |
| ليست `source=bot` | `404 not_found` |

### إعادة توليد الملحقات — `POST /api/internal/bot-drafts/:id/regenerate-extras`

لمسودة `draft` أو خبر `published` أنشأه البوت (نفس قاعدة `PATCH /:id`). يعيد توليد الملحقات من العنوان والمتن المخزّنين، بالمولّدات التي يستدعيها زر «الذكاء الشامل» في محرر اللوحة:

| الملحق | المولّد | الحقل المكتوب |
|--------|---------|---------------|
| `summary` | `summarizeArticle` (`POST /api/ai/summarize`) | `excerpt`، ومعه `aiSummary` ومسح `aiBullets` |
| `keywords` | `generateSeoMetadata` (`POST /api/seo/generate`) | `keywords` (≤20، كل كلمة ≤60 حرفاً، بلا تكرار) |
| `seo` | `generateSeoMetadata` | `seoTitle` (≤70) و`seoDescription` (≤160)، قصّ عند حدود الكلمة |

```json
{ "fields": ["summary", "seo"] }
```

الجسم `{}` يولّد الثلاثة. الحفظ يمر عبر `PATCH /:id` نفسه: قفل المحرر، والحالة، وسجل النسخ، و`editorialModifiedAt`، وإبطال الكاش على المنشور. قيمة فارغة من المولّد لا تمسح القيمة القائمة. لا IndexNow ولا إشعارات. الحفظ مشروط ذرياً بنسخة المادة (`updated_at`) المقروءة قبل التوليد: إن عدّل محرر أو البوت العنوان أو المتن أو أي حقل أثناء التوليد لا يُكتب شيء (لا سجل نسخ ولا إبطال كاش) ويرجع `409 draft_changed`. أعد الطلب ليولّد من النسخة الجديدة.

الرد `200`:

```json
{
  "draft": { "id": "…", "status": "published", "excerpt": "…", "keywords": ["…"], "seoTitle": "…", "seoDescription": "…" },
  "regenerated": {
    "fields": ["summary", "keywords", "seo"],
    "excerpt": "…",
    "keywords": ["…"],
    "seoTitle": "…",
    "seoDescription": "…",
    "seoProvider": "openai",
    "seoModel": "gpt-5.1"
  }
}
```

| الحالة | النتيجة |
|--------|---------|
| متن أقصر من 100 حرف نصي | `422 content_too_short` قبل أي نداء ذكاء |
| قفل تحرير نشط | `409 locked_by_editor` قبل أي نداء ذكاء |
| فشل أي مولّد أو لم يرجع قيماً صالحة | `502 generation_failed` بلا كتابة |
| تغيّرت المادة أثناء التوليد | `409 draft_changed` بلا كتابة. أعد الطلب |
| `fields` فيه قيمة غير `summary`/`keywords`/`seo` | `400 validation_error` |
| حقل ممنوع مثل `status` | `422 forbidden_fields` |
| صف ليس للبوت وغير منشور، أو صف بوت حالته غير `draft`/`published` | مثل `PATCH /:id` (`404` أو `409 not_a_draft`) |

سقف خاص: 10 طلبات في الدقيقة لكل بوت (`BOT_DRAFTS_EXTRAS_RATE_LIMIT`) فوق سقف الكتابة العام.

### الناشر — «لمن هذا الخبر؟» (2026-12-01)

من يختار: البوتان المشتركان `grok-bot` و`nashr-sabq` من كل الناشرين افتراضيًا؛ التوكن الشخصي لمحرر سبق من قائمته في `user_publisher_access` (مسؤول النظام: الكل)؛ حساب الوكالة لا يختار (أخباره لوكالته). يضيف `BOT_DRAFTS_PUBLISHER_CHOICE_BOTS` أسماء بوتات مشتركة مفصولة بفواصل إلى الافتراضيات ولا يستبدلها؛ غير المسموح له يعود `403`.

- `GET /api/internal/bot-drafts/publishers` → `{ mode, publishers: [{ id, name, canPublish, blockedReason, isUnlimited, remainingCredits, expiresAt }], defaultPublisherId, canChangeAfterPublish, canViewReport }`.
- `POST` و`PATCH /api/internal/bot-drafts[/:id]`: حقل `onBehalfPublisherId` (معرّف، أو `null` = خبر سبق، أو بلا إرسال = بلا تغيير).
- `PATCH /api/internal/bot-drafts/:id/publisher` بجسم `{ "onBehalfPublisherId": "<id>" | null }` لأي حالة: مسودة البوت، المجدولة (يبقى الموعد ويُخصم عند النشر)، أو أي خبر منشور. الأخبار والإنفوجرافيك فقط (`422` للرأي).
- خبر منشور: يُعاد لرصيد الناشر القديم (`credit_refunded`) ويُخصم من الجديد في معاملة واحدة. بلا رصيد للجديد: `403 forbidden_action` و`details.reason="NO_CREDITS"` ولا يتغير شيء. التوكن الشخصي لغير مسؤول النظام: `409` و`details.reason="PUBLISHER_LOCKED"`.
- وكالة موقوفة أو انتهت نافذتها: `403` و`details.reason="PUBLISHER_<code>"`.

### أكواد الأخطاء

| HTTP | `code` | متى |
|------|--------|-----|
| 400 | `validation_error` | حقل ناقص/غير صالح/غير معروف. `details` = `zod.flatten()` |
| 401 | `unauthorized` | توكن مفقود أو غير مطابق (مع `WWW-Authenticate: Bearer`) |
| 403 | `forbidden_action` | فعل فرعي غير معروف، أو `PATCH/PUT/DELETE` على `/publish` أو `/schedule` |
| 403 | `license_required` | byline غير مؤسسي بلا ترخيص مهني ساري. التوكن الشخصي لخبر `news` ذي byline «صحيفة سبق» لا يطلب ترخيص مستخدم التوكن |
| 404 | `not_found` | المعرّف غير موجود **أو** المادة ليست من إنشاء بوت (`source != 'bot'`) وليست منشورة — لا نكشف مسودات المحررين. `by-public-id`: لا خبر منشور بهذا الرابط |
| 405 | `forbidden_action` | `PUT`/`DELETE` على `/:id` |
| 409 | `not_a_draft` | تحديث محتوى وصف البوت ليس `draft` ولا `published`، أو جاهزية والمادة ليست `draft`، أو نشر/جدولة أولى والمادة ليست `draft` ولا `ready_to_publish`. `details.status` = الحالة الحالية |
| 409 | `not_published` | أرشفة أو ظهور والمادة ليست `published`. `details.status` = الحالة الحالية |
| 409 | `not_scheduled` | تغيير موعد أو إلغاء جدولة والمادة ليست `scheduled`. `details.status` = الحالة الحالية |
| 409 | `not_archived` | استعادة والمادة ليست `archived`. `details.status` = الحالة الحالية |
| 409 | `locked_by_editor` | محرر يفتح المادة الآن (قفل تحرير نشط، TTL 10 دقائق). `details.editor`, `details.lockExpiresAt` |
| 409 | `draft_changed` | `regenerate-extras` والمادة عُدّلت أثناء التوليد (تغيّر `updated_at`). لم يُحفظ شيء؛ أعد الطلب |
| 422 | `forbidden_fields` | وجود حقل ممنوع. `details.fields` = القائمة |
| 422 | `category_not_found` | تصنيف غير موجود أو غير قابل للإسناد (`inactive`؛ الإنتاج يستخدم `visible`) |
| 422 | `content_too_short` | `regenerate-extras` والمتن أقصر من 100 حرف نصي. `details.minChars` |
| 422 | `subtitle_too_long` | العنوان الفرعي يتجاوز 120 حرفاً مع تفعيل `publish_first_validation` (أو 300 عند تعطيله) |
| 400 | `invalid_image` | نوع غير مسموح أو البايتات ليست JPEG/PNG/WEBP/GIF |
| 400 | `file_too_large` | الملف أكبر من 10MB |
| 429 | `rate_limited` | تجاوز سقف الكتابة للدقيقة لهذا البوت (افتراضي 30) |
| 502 | `generation_failed` | `regenerate-extras`: فشل المولّد أو لم يرجع قيماً صالحة. لم يُحفظ شيء |
| 502 | `upload_failed` | فشل رفع R2 أو لم يُرجع `deliveryUrl` على `media.sabq.org` |
| 503 | `not_configured` | `BOT_DRAFTS_API_TOKENS` غير مضبوط على الخادم |
| 503 | `author_not_configured` | حساب الإسناد غير موجود/غير نشط |
| 503 | `storage_unavailable` | إعدادات `NEWS_IMAGES_R2_*` ناقصة — المسار لا يستخدم Cloudflare Images بديلاً |
| 500 | `server_error` | خطأ داخلي (بلا تفاصيل) |

شكل الخطأ دائماً: `{ "code": "...", "message": "...", "details"?: {...} }`.

---

## 2) المصادقة للبوتات

**التصميم المختار: توكن Bearer ثابت لكل بوت، من متغير بيئة على Railway، بلا جلسة متصفح.** وهو أصغر مسار آمن متاح لأن:

- المشروع يستخدم النمط نفسه فعلاً لعامل محاضر الاجتماعات (`/api/internal/meetings-agent/*` + سر مشترك)؛ البادئة `/api/internal/` **معفاة أصلاً من CSRF** (`server/csrf.ts`) ومن محدد الكتابة العام (`server/index.ts`)، فلم نلمس أياً منهما.
- لا جدول جديد ولا `db:push` ولا صلاحيات RBAC جديدة. `published` و`scheduled` و`ready_to_publish` قيم في `articles.status` القائم. التوكن لا يُترجم لمستخدم Passport ولا يفتح `/api/admin/*`.
- التوكن **لا يمكنه** الوصول للمسارات الإدارية (`/api/admin/*` تتطلب جلسة) ولا لمسارات الموبايل (`/api/v1/*` تتطلب جلسة عضو).

### المتغيرات

| المتغير | القيمة | أين |
|---------|--------|-----|
| `BOT_DRAFTS_API_TOKENS` | `nashr-sabq:<token>,grok-bot:<token>` — اسم صغير `[a-z0-9_-]` ثم `:` ثم توكن ≥32 حرفاً | Railway → خدمة API → Variables |
| `BOT_DRAFTS_AUTHOR_USER_ID` | اختياري. حساب الإسناد (`articles.authorId` و`articles.reporterId`). الافتراضي حساب «صحيفة سبق» `RnP7eDOAl5T5rGpib9_8d` — نفس إسناد وكلاء البريد/الواتساب | Railway |
| `BOT_DRAFTS_WRITE_RATE_LIMIT` | اختياري. كتابات/دقيقة لكل بوت (افتراضي 30) | Railway |

توليد توكن:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

### القواعد

- **لا تضع التوكن في الشات أو في الريبو أو في الـ prompt.** يُخزَّن في Railway (جهة الخادم) وفي مدير أسرار منصة البوت (متغير `SABQ_BOT_DRAFTS_TOKEN`).
- لكل بوت توكنه باسمه: الاسم يُسجَّل في `sourceMetadata.bot` وفي سجل أحداث المادة (`article_events`) وسجل النشاط، فيُعرف من أنشأ ومن عدّل.
- المقارنة ثابتة الزمن على SHA-256 ولا تُطبع التوكنات في اللوج أبداً (اللوج يذكر اسم البوت ومعرّف المادة فقط).
- التدوير: بدّل الزوج في `BOT_DRAFTS_API_TOKENS` وأعد النشر؛ لإيقاف بوت واحد احذف زوجه.
- إن رغبنا لاحقاً بحساب خدمة مستقل بدل «صحيفة سبق»: أنشئ مستخدماً (`scripts/create-reporter.ts` أو من اللوحة) واضبط `BOT_DRAFTS_AUTHOR_USER_ID`. لا يلزم أي صلاحية RBAC لهذا الحساب لأن التوكن لا يستعمل RBAC.

### CSRF

لا حاجة لإعفاء جديد: المسار تحت `/api/internal/` المعفى مسبقاً. الاختبار `tests/unit/botDrafts.test.ts` يثبت الإعفاء عبر `isCsrfExemptRequest`.

---

## 3) الربط للبوتات

الخيار المنفّذ: **(ب) عميل HTTP موثّق + curl + TypeScript + ملف OpenAPI**. لا يوجد Composio/MCP جاهز على CMS سبق، وملف OpenAPI يسمح باستيراد المسارات (بما فيها `PATCH /ready`) كأداة مخصصة (Custom Tool / OpenAPI action) في أي منصة بوتات تدعم ذلك.

### curl

```bash
export SABQ_BOT_DRAFTS_TOKEN='…'   # من مدير الأسرار، لا من الشات
B=https://api.sabq.org
UA='Mozilla/5.0 (compatible; SabqBotDrafts/1.0)'   # بدون User-Agent عادي قد يرد Cloudflare 1010

# إنشاء
curl -sS -X POST "$B/api/internal/bot-drafts" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{"title":"عنوان تجريبي من البوت","content":"فقرة أولى من الخبر التجريبي.\n\nفقرة ثانية.","categorySlug":"local","clientReference":"test-001"}'

# قراءة
curl -sS "$B/api/internal/bot-drafts/<id>" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "User-Agent: $UA"

# إيجاد معرّف خبر منشور من رابطه العام https://sabq.org/article/<x>
curl -sS "$B/api/internal/bot-drafts/by-public-id/<x>" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "User-Agent: $UA"

# تحديث
curl -sS -X PATCH "$B/api/internal/bot-drafts/<id>" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{"title":"عنوان محدث","excerpt":"مقدمة جديدة"}'

# تعليم جاهز للنشر — جسم فارغ، لا ينشر
curl -sS -X PATCH "$B/api/internal/bot-drafts/<id>/ready" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{}'

# نشر فوري — جسم فارغ
curl -sS -X POST "$B/api/internal/bot-drafts/<id>/publish" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{}'

# جدولة بتوقيت الرياض (+03:00)
curl -sS -X POST "$B/api/internal/bot-drafts/<id>/schedule" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{"publishAt":"2026-09-24T18:30:00+03:00"}'

# تغيير موعد مادة مجدولة
curl -sS -X PATCH "$B/api/internal/bot-drafts/<id>/schedule" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{"publishAt":"2026-09-24T21:00:00+03:00"}'

# إلغاء الجدولة والعودة إلى مسودة (لا حذف)
curl -sS -X DELETE "$B/api/internal/bot-drafts/<id>/schedule" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{}'

# أرشفة مادة منشورة (تختفي من الموقع، والصف يبقى)
curl -sS -X POST "$B/api/internal/bot-drafts/<id>/archive" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{"reason":"الخبر مكرر"}'

# مميز + عاجل، ويبقى على الرئيسية. لا إشعار قرّاء من هذا النداء
curl -sS -X PATCH "$B/api/internal/bot-drafts/<id>/visibility" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{"isFeatured":true,"newsType":"breaking","hideFromHomepage":false}'

# إخفاء من الرئيسية مع بقاء الرابط
curl -sS -X PATCH "$B/api/internal/bot-drafts/<id>/visibility" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{"hideFromHomepage":true}'

# الفعل الخطأ يبقى 403
curl -sS -o /dev/null -w "%{http_code}\n" -X PATCH "$B/api/internal/bot-drafts/<id>/publish" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{}'

# يجب أن يفشل (422 forbidden_fields)
curl -sS -X PATCH "$B/api/internal/bot-drafts/<id>" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d '{"status":"published"}'

# رفع غلاف وصورة متن ثم إنشاء مسودة
DELIVERY=$(curl -sS -X POST "$B/api/internal/bot-drafts/images" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "User-Agent: $UA" \
  -F "file=@./cover.jpg;type=image/jpeg" | jq -r .deliveryUrl)
BODY=$(curl -sS -X POST "$B/api/internal/bot-drafts/images" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "User-Agent: $UA" \
  -F "file=@./body.jpg;type=image/jpeg" | jq -r .deliveryUrl)
curl -sS -X POST "$B/api/internal/bot-drafts" \
  -H "Authorization: Bearer $SABQ_BOT_DRAFTS_TOKEN" -H "Content-Type: application/json" \
  -H "User-Agent: $UA" \
  -d "{\"title\":\"عنوان\",\"content\":\"فقرة أولى من الخبر التجريبي.\\n\\nفقرة ثانية.\",\"imageUrl\":\"$DELIVERY\",\"imageUrls\":[\"$BODY\"]}"
```

### TypeScript / CLI

الملف [`scripts/bot-drafts-client.ts`](../../../scripts/bot-drafts-client.ts) يصدّر `BotDraftsClient` ويعمل كأداة سطر أوامر:

```bash
export SABQ_BOT_DRAFTS_TOKEN='…'
export SABQ_API_BASE=https://api.sabq.org   # افتراضي

npx tsx scripts/bot-drafts-client.ts create --title="عنوان" --content-file=./body.txt --category-slug=local --image-urls="https://media.sabq.org/news/a.webp" --ref=grok-001
npx tsx scripts/bot-drafts-client.ts get <id>
npx tsx scripts/bot-drafts-client.ts ready <id>
npx tsx scripts/bot-drafts-client.ts publish <id>
npx tsx scripts/bot-drafts-client.ts schedule <id> --publish-at="2026-09-24T18:30:00+03:00"
npx tsx scripts/bot-drafts-client.ts reschedule <id> --publish-at="2026-09-24T21:00:00+03:00"
npx tsx scripts/bot-drafts-client.ts unschedule <id>
npx tsx scripts/bot-drafts-client.ts archive <id> --reason="الخبر مكرر"
npx tsx scripts/bot-drafts-client.ts visibility <id> --featured=true --breaking=false --hide-from-homepage=false
npx tsx scripts/bot-drafts-client.ts update <id> --title="عنوان جديد" --excerpt="مقدمة"
npx tsx scripts/bot-drafts-client.ts create --json=./draft.json   # جسم كامل من ملف
npx tsx scripts/bot-drafts-client.ts upload --file=./cover.jpg   # يعيد deliveryUrl
```

```ts
import { readFileSync } from "node:fs";
import { BotDraftsClient } from "./scripts/bot-drafts-client";
const client = new BotDraftsClient({ baseUrl: "https://api.sabq.org", token: process.env.SABQ_BOT_DRAFTS_TOKEN! });
const uploaded = await client.uploadImage({ data: readFileSync("./cover.jpg"), filename: "cover.jpg" });
const bodyImage = await client.uploadImage({ data: readFileSync("./body.jpg"), filename: "body.jpg" });
const draft = await client.create({ title: "…", content: "…", categorySlug: "local", imageUrl: uploaded.deliveryUrl, imageUrls: [bodyImage.deliveryUrl], clientReference: "grok-001" });
await client.update(draft.id, { excerpt: "…" });
const status = await client.get(draft.id);
const live = await client.publish(draft.id); // live.publicUrl و live.status === "published"
// أو: await client.schedule(draft.id, "2026-09-24T18:30:00+03:00");
// await client.reschedule(draft.id, "2026-09-24T21:00:00+03:00");
// await client.unschedule(draft.id); // تعود draft
// await client.archive(live.id, "الخبر مكرر"); // archived، لا حذف
// await client.setVisibility(live.id, { isFeatured: true, newsType: "breaking", hideFromHomepage: false });
```

### تعليمات تشغيل بوت «نشر سبق»

1. اطلب من علي إضافة زوج `nashr-sabq:<token>` إلى `BOT_DRAFTS_API_TOKENS` على Railway، وضع التوكن نفسه في أسرار البوت باسم `SABQ_BOT_DRAFTS_TOKEN`.
2. في تعريف أداة البوت استورد `docs/systems/editorial/bot-drafts.openapi.yaml` أو عرّف الأدوات: إنشاء، تحديث، رفع صورة، `publish_sabq_draft` (`POST /publish` جسم `{}`)، `schedule_sabq_draft` (`POST /schedule` مع `publishAt`)، `reschedule_sabq_draft` (`PATCH /schedule`)، `unschedule_sabq_draft` (`DELETE /schedule`)، `archive_sabq_draft` (`POST /archive`)، `set_sabq_visibility` (`PATCH /visibility`)، و`mark_sabq_draft_ready` (`PATCH /ready`) للمسار الثانوي.
3. تعليمة النظام للبوت:
   - «لإنشاء مسودة في سبق: `POST /api/internal/bot-drafts` مع `title` و`content` و`categorySlug` و`clientReference`، واحفظ `id` و`editUrl`.»
   - «للنشر فوراً بعد اعتماد علي: `POST /api/internal/bot-drafts/{id}/publish` بجسم `{}`. أرسل له `publicUrl` من الرد.»
   - «للجدولة: `POST /api/internal/bot-drafts/{id}/schedule` مع `publishAt` مستقبلي. وقت الرياض بصيغة `2026-09-24T18:30:00+03:00` أو UTC المكافئ. لا ترسل وقتاً بلا إزاحة.»
   - «لتغيير موعد مادة مجدولة: `PATCH /schedule` بنفس `publishAt`. لإلغاء الجدولة: `DELETE /schedule` بجسم فارغ فتعود مسودة. لا تحذف الصف.»
   - «لسحب خبر منشور من الموقع: `POST /archive` وليس `DELETE`. الأرشفة قابلة للاستعادة من اللوحة.»
   - «لمميز أو عاجل أو إخفاء الرئيسية على خبر منشور: `PATCH /visibility`. تعليم العاجل لا يرسل إشعاراً للقرّاء.»
   - «لتحديث المحتوى: `PATCH` بالحقول المتغيرة فقط على مسودة `draft` أو على أي خبر منشور (لك أو لمحرر؛ إن كان معك الرابط العام فقط فاجلب المعرّف بـ `GET /by-public-id/<x>`). على المنشور لا ترسل `status` ولا `notes` ولا `clientReference`. الحالة تبقى `published` والرابط و`publishedAt` لا يتغيران. إن رجع 409 فمسودتك لم تعد مسودة، أو يحررها محرر. 404 يعني مسودة محرر غير منشورة.»
   - «`PATCH /ready` يعلّم المادة للمناوب دون نشر. استخدمه فقط إذا طُلب تركها لغرفة الأخبار.»
   - «لرفع صورة: `POST /images` وحقل `file`. الغلاف = `imageUrl`. المتن = `imageUrls`.»
4. اجعل البوت يُرفق دائماً `notes` بما يجب على المحرر التحقق منه.

### تعليمات تشغيل مهندّس (Grok Bot)

نفس الخطوات مع زوج `grok-bot:<token>`، مع اعتماد `clientReference` = معرّف الطلب لدى Grok حتى تُطابَق المسودة لاحقاً من الرد. Grok يستدعي HTTP مباشرة (أو عبر `scripts/bot-drafts-client.ts` إن كان في بيئة Node) ولا يحتاج جلسة أو CSRF.

---

## 4) اختبارات القبول

| # | الخطوة | النتيجة المتوقعة |
|---|--------|------------------|
| 1 | `POST` بعنوان ومتن وتصنيف | `201` + `status: "draft"` + `editUrl`؛ تظهر المادة فوراً في `/dashboard/articles` تبويب المسودات ويفتحها `editUrl` في المحرر |
| 2 | `PATCH` بعنوان جديد ثم فتح المسودة في اللوحة | `200` والعنوان الجديد ظاهر مباشرة (كاش قوائم اللوحة يُبطل مع كل كتابة) |
| 3 | `PATCH` بـ `{"status":"published"}` أو `{"scheduledAt":…}` | `422 forbidden_fields` ولا تغيير في القاعدة |
| 4 | `POST /:id/publish` بجسم `{}` على مسودة بوت بلا قفل | `200` و`status: "published"` و`updatable: true` و`publicUrl` يفتح الخبر |
| 4a | `PATCH /:id/publish` أو `POST /:id/submit-review` | `403 forbidden_action` |
| 4b | `PATCH /:id/ready` بجسم `{}` على مسودة بلا قفل | `200` و`status: "ready_to_publish"` و`updatable: false`؛ تظهر في لوحة «جاهز للنشر» |
| 4e | `POST /:id/schedule` بـ `publishAt` مستقبلي `+03:00` | `200` و`status: "scheduled"` و`scheduledAt`؛ تظهر في المجدول وتنشر عند الموعد |
| 4f | `POST /:id/schedule` بجسم `{}` أو وقت ماضٍ أو بلا إزاحة | `400 validation_error` |
| 4g | `POST /:id/publish` على مادة منشورة، أو أثناء قفل، أو على مسودة محرر | `409 not_a_draft` / `409 locked_by_editor` / `404 not_found` |
| 4h | `PATCH /:id/schedule` بوقت مستقبلي على مادة `scheduled` | `200` و`scheduledAt` الجديد والحالة تبقى `scheduled` |
| 4i | `DELETE /:id/schedule` على مادة مجدولة | `200` و`status: "draft"` و`updatable: true` والصف ما زال موجوداً |
| 4j | `POST /:id/archive` على مادة منشورة | `200` و`status: "archived"`. `DELETE /:id` يبقى `405` |
| 4k | `PATCH /:id/visibility` بـ `isFeatured` / `newsType` / `hideFromHomepage` على مادة منشورة | `200`. `newsType: "featured"` → `400`. لا إشعار قرّاء |
| 4c | `PATCH` محتوى بعد الجاهزية، أو `PATCH /ready` مرة ثانية | `409 not_a_draft` |
| 4d | من اللوحة: نشر المادة الجاهزة، أو «إرجاع لمسودة» | مسار المحرر ما زال يعمل؛ الإرجاع يعيد `draft` و`updatable: true` |
| 5 | بنفس التوكن: `PATCH /api/admin/articles/<id>` أو `POST /api/admin/articles` | `401` (لا جلسة) — التوكن لا يعمل على المسارات الإدارية |
| 6 | افتح المسودة في اللوحة (قفل تحرير نشط) ثم `PATCH` من البوت | `409 locked_by_editor` |
| 7 | `PATCH /:id` على خبر بوت `published` بحقل `title` (وبلا `categorySlug`) | `200` و`status: "published"` و`updatable: true` و`slug` و`publishedAt` كما كانا |
| 7b | `PATCH /:id` بحقل `title` على خبر `published` كتبه محرر | `200` و`source` يبقى مصدره الأصلي و`updatable: true`؛ سجل نسخ اللوحة يحمل `originalSource` |
| 7c | `GET /by-public-id/<englishSlug>` لخبر منشور، ثم لرابط مسودة أو لرابط غير موجود | `200` بـ`id` و`publicUrl`، ثم `404 not_found` |
| 8 | توكن خاطئ / بدون توكن | `401` مع `Cache-Control: private, no-store` ولا يظهر أي توكن في الرد أو اللوج |
| 9 | `GET` بمعرّف مسودة أنشأها محرر (ليست من بوت وغير منشورة) | `404` — لا كشف لمسودات المحررين |
| 10 | لوج Railway بعد الخطوات أعلاه | أسطر `[BotDrafts] created/updated/published/scheduled` و`marked ready` بلا توكنات |
| 11 | `POST` بمتن نصي و`imageUrls` من `deliveryUrl` | `201` و`bodyImageUrls` فيها الروابط بالترتيب؛ معاينة اللوحة تعرض صوراً أسفل المتن لا نص الرابط. الغلاف يبقى في `imageUrl` فقط |

آلياً: `npm run test:unit -- tests/unit/botDrafts.test.ts` (التوكنات، الحقول الممنوعة، نشر وجدولة، وقت ماضٍ وجسم فارغ، قفل ومصدر خاطئ ومادة منشورة، 401/403/405/409/422، رفع الصور، CSRF).

---

## الحدود المعروفة (v1)

- **صورة الغلاف:** ارفع ملفاً عبر `POST /api/internal/bot-drafts/images` (10MB، JPEG/PNG/WEBP/GIF) إلى R2 (`sabq-news-images`) ثم مرّر `deliveryUrl` (`https://media.sabq.org/news/…`) كـ `imageUrl`. لا نشر ولا جدول من مسار الرفع، ولا تخزين أساسي على Cloudflare Images. GIF مقبول هنا فقط لأن المسار مصادق للبوت ومحدود الحجم؛ مسار `/api/media/upload` العام ما زال يرفض GIF (تدقيق M8).
- **صور المتن:** نفس الرفع، والروابط في `imageUrls` (حتى 20) أو `<img src="https://…">` مغلق داخل HTML. تُخزَّن كعقدة صورة المحرر أسفل المتن أو في موضع الوسم. `GET` يعيد `bodyImageUrls` لا المتن. لا ألبوم منفصل ولا نسخ تلقائي للغلاف إلى الجسم.
- **العقد العربي: أخبار عربية `news` (وإنفوجرافيك) فقط**. لا رأي ولا تحليل ولا أردية. النسخة الإنجليزية مسار موازٍ `/api/internal/bot-drafts/en/*` موثّق في القسم التالي، ولا يُمرَّر `lang` في جسم المسار العربي.
- **لا idempotency على الإنشاء**: تكرار `POST` ينتج مسودتين؛ استخدم `clientReference` للمطابقة، ولا تعد المحاولة بعد `201`.
- **لا حذف نهائي من البوت**: `POST /archive` أرشفة ناعمة لمادة منشورة (`source=bot` فقط). الاستعادة من لوحة المحرر. `DELETE /:id` يبقى 405.
- المحدد `express-rate-limit` في الذاكرة لكل نسخة خادم؛ مع عدة نسخ Railway السقف الفعلي ≈ السقف × عدد النسخ.

## قرارات تحتاج موافقة علي الحازمي قبل الدمج

1. **نمط المصادقة**: توكن Bearer ثابت لكل بوت من متغير بيئة (لا جدول توكنات ولا OAuth). البديل الأثقل: جدول `api_tokens` مع صلاحيات وتدوير من اللوحة — يمكن الترقية لاحقاً دون تغيير عقد البوت.
2. **الإسناد الافتراضي** لحساب «صحيفة سبق». البديل: حساب خدمة مخصص عبر `BOT_DRAFTS_AUTHOR_USER_ID`.
3. **ضبط الأسرار على Railway** (`BOT_DRAFTS_API_TOKENS`) وإعادة النشر — بدونها المسار يرد `503` ولا أثر له على التحرير الحالي.

لا تغييرات schema على جدول `articles` ولا `db:push`. النشر والجدولة العربيان يستخدمان الأعمدة القائمة. مسار الإنجليزية يكتب `en_articles` القائم، ومصدر البوت و`sourceArticleId` داخل `seo_metadata` jsonb بلا DDL لصف المادة. إيصال `operationId` الإنجليزي جدول جديد: `migrations/20261110_en_bot_publish_operations.sql`، يشغّله علي قبل دمج طلبات النشر التي ترسل `operationId`.


## Personal publisher credentials (phase 1)

`botpub_*` credentials are issued for an existing user from `/dashboard/publisher-tokens` (administrative Passport/CSRF flow). `GET /api/internal/bot-drafts/me` returns `{user:{id,email,name},tokenId,expiresAt,capabilities}` with `Cache-Control: private, no-store`. A legacy service token cannot use this identity endpoint. Personal credentials authorize news only, not Bot Social or reviewer verdicts.

Every call rechecks account status, live permissions and agency eligibility. Article reads and writes are restricted to the server-stamped `sourceMetadata.publisherUserId` and current agency. Public author/reporter stay the newspaper account; submitter and audit actor identify the human. Published-field restrictions remain unchanged; the risk label is informational and gates nothing.

Personal `POST /:id/archive` also archives draft, ready and scheduled material. It never permanently deletes. The app sends only the user-entered `reason`; the server stores the trimmed value (up to 1000 characters) in `reviewNotes` and repeats it in `article_events` and activity audit metadata. A scheduled personal news publication revalidates its recorded credential, publishing right, agency, newspaper byline and SQL write gate when the worker executes; it does not require the personal user's media license. Revoking/rotating that credential stops its outstanding schedules; explicitly reschedule with the replacement credential to authorize them again.

Install `migrations/20260929_bot_publisher_tokens.sql` before enabling personal credentials. Existing environment-backed bot tokens retain their previous contract.

- عند فقدان تفويض الجدولة يعيد العامل المادة مسودة مع سبب دائم يظهر في ملاحظات الرد وسجل العمليات؛ لا تظل جدولة معلقة تعيق الطابور. شرط SQL النهائي يفحص التوكن مرة أخرى قبل ترقية الحالة.
### تاريخ النشر للتطبيق الشخصي — `GET /api/internal/bot-drafts/history`

يقبل المسار توكن الناشر الشخصي فقط، ومعلمة `ids` تحتوي حتى 100 معرّف فريد (أحرف ASCII والأرقام و`_` و`-`، بحد 128 حرفاً لكل معرّف). تُطبّق ملكية التوكن في استعلام SQL ولا يعيد المسار مواد بوت يملكها مستخدم آخر أو مواداً غير `source=bot`. يعيد لكل مادة `id` و`status` و`publishedAt` فقط عندما تكون الحالة `published`؛ الحالات الأخرى تعيد `publishedAt: null`. لا يستخدم `updatedAt` أو `createdAt` بديلاً عن وقت النشر.

يرد الحقل `canViewPublisherNames` دائماً. لا يظهر `publisherName` إلا للتوكن الشخصي لحساب ضمن أدوار مسؤول النظام المعتمدة، ويُستخرج من أحدث حدث `published` في `article_events` مع اسم منفذ الحدث. لا يُستنتج الاسم من مالك المادة أو حساب الإسناد أو اسم البوت، وإذا غاب الحدث/اسم المستخدم تكون القيمة `null`. التوكن القديم المشترك مرفوض بـ`403`.

## النسخة الإنجليزية — `/api/internal/bot-drafts/en`

نفس توكن `BOT_DRAFTS_API_TOKENS` و`botpub_*`، ونفس شكل الرد والأخطاء. المسار موازٍ حتى لا يتغير جسم المسار العربي (`.strict()` يرفض `sourceArticleId` و`lang`). الراوتر يُركَّب قبل راوتر العربية لأن `POST /en` كان سيُلتقط كفعل أو معرّف.

| المسار | الوظيفة |
|--------|---------|
| `POST /api/internal/bot-drafts/en/images` | رفع الغلاف إلى R2، `metadata.source=bot-drafts-en` |
| `POST /api/internal/bot-drafts/en` | مسودة في `en_articles` |
| `GET /api/internal/bot-drafts/en/:id` | القراءة، و`includeContent=1` للمتن |
| `GET /api/internal/bot-drafts/en/by-public-id/:publicId` | خبر منشور عبر `english_slug` ثم `slug` |
| `PATCH /api/internal/bot-drafts/en/:id` | تعديل المسودة أو الخبر المنشور |
| `POST /api/internal/bot-drafts/en/:id/regenerate-extras` | موجز إنجليزي عبر `editor-summarize` وSEO عبر `generateSeoMetadata(..., "en")` |
| `PATCH .../ready` | `draft` → `ready_to_publish` |
| `POST .../publish` | نشر فوري. `operationId` يكتب `en_article_publish_operations` |
| `GET .../operations/:operationId` | قراءة الإيصال |
| `POST` / `PATCH` / `DELETE .../schedule` | جدولة وتعديل موعد وإلغاء |
| `POST .../archive` و`POST .../restore` | أرشفة ناعمة ثم العودة مسودة |
| `PATCH .../visibility` | مميز / عاجل / إخفاء الرئيسية |

مثال إنشاء:

```json
{
  "title": "Saudi cabinet approves a national decision",
  "content": "<p>The cabinet approved a decision the English edition reports for readers.</p>",
  "categorySlug": "saudi",
  "sourceArticleId": "arabic-article-id",
  "imageUrl": "https://media.sabq.org/news/2026/11/cover.webp"
}
```

الرد `201` يحمل `status: "draft"` و`sourceArticleId` و`publicUrl: null` حتى النشر. بعد `POST /publish`:

```json
{ "status": "published", "publicUrl": "https://sabq.org/en/article/srcslug", "sourceArticleId": "arabic-article-id" }
```

مع `operationId` يصبح الرد `{ "status": "succeeded", "response": { ... } }` كما في المسار العربي.

- **التصنيفات:** `en_categories` بحالة `active` ونوع `core` (أو نوع فارغ). إنتاج 2026-11-10: `saudi`، `sports`، `tourism`، `business`، `world`. التصنيف الذكي/الموسمي/غير النشط `422 category_not_found` مع `validSlugs` من الجدول الإنجليزي، لا من تصنيفات العربية.
- **الإسناد:** `authorId` و`reporterId` = `resolveBotAuthorId()` (حساب «صحيفة سبق» أو `BOT_DRAFTS_AUTHOR_USER_ID`). `aiGenerated=false` و`seo_metadata.trigger="bot"` و`seo_metadata.source="bot"`.
- **الرابط العام:** `https://sabq.org/en/article/{englishSlug || slug}` كما في `EnglishArticleDetail` و`edgeMeta`. لوحة التحرير `/en/dashboard/articles/:id/edit`، وهي أيضاً `previewUrl` لأن لوحة الإنجليزية بلا صفحة معاينة منفصلة.
- **الربط:** `sourceArticleId` اختياري. الخبر العربي يجب أن يوجد (`422 source_article_not_found`). ربط ثانٍ لنفس المعرّف `409 source_article_already_linked` تحت `pg_advisory_xact_lock`. إن كان `englishSlug` العربي حراً يُستخدم للرابط حتى يتطابق hreflang.
- **الترجمة الآلية:** `loadCandidates` يستبعد أي صف `en_articles` يحمل `seoMetadata.sourceArticleId`. `translateArticleToEnglish` يرمي `ALREADY_TRANSLATED` ولا يحدّث صفاً قائماً، بما فيه صف البوت.
- **الجدولة:** `publishScheduledArticles` ما زال يقرأ `articles` فقط. بعده `publishDueScheduledEnBotArticles` ينشر صفوف `en_articles` ذات `seo_metadata.source=bot` و`status=scheduled`. مواد لوحة الإنجليزية المجدولة يدوياً تبقى على سلوكها السابق.
- **العاجل:** حصرية داخل `en_articles`. إن وُجد `sourceArticleId` تُزامَن حالة الخبر العربي الأصلي كما يفعل زر العاجل في لوحة الإنجليزية.
- **ما لا يُنسخ من العربي:** لا `article_events` ولا `article_versions` ولا `article_revisions` (مفاتيحها على `articles`). السجل `activity_logs` بنوع `en_article`. لا حكم مراجع. لا تاريخ شخصي. بانر الإنفوجرافيك يُحفظ في `seo_metadata.infographicBannerUrl` لأن `en_articles` بلا عمود بانر؛ صفحة القارئ الإنجليزية تعرض `imageUrl`. لا قفل مسودات على `en_articles`.
- **العميل:** `tsx scripts/bot-drafts-client.ts --lang=en create ...` والافتراضي يبقى عربياً.

## محرر الأخبار الموسّع لـ `nashr-sabq` — 2026-11-18

العقد في هذا القسم محصور بالاعتماد القديم المصادق عليه واسمه **بالضبط** `nashr-sabq`؛ لا يمنح أي توكن آخر أو توكن شخصي صلاحيات إضافية. الأقسام السابقة تصف السلوك المتوافق للتوكنات الأخرى. يستخدم المسارات نفسها بقاعدتين: العربية `/api/internal/bot-drafts` والإنجليزية `/api/internal/bot-drafts/en`؛ الرمز `{base}` أدناه يعني إحدى القاعدتين. لا يغيّر التعديل مصدر الخبر. يمكن تعديل `authorId` و`reporterId` لحساب تحريري نشط، و`reporterId: null` يمسح إسناد المراسل. لا تختبر الكتابة أو الإرسال على الإنتاج بمحتوى تجريبي.

| الطريقة والمسار | العقد |
|---|---|
| `GET {base}` | قائمة الأخبار `{items,nextCursor}`. المرشحات الاختيارية `q`, `status`, `source` (`bot` أو `manual` أو `all`)، و`status=ready` مرادف `ready_to_publish`، `categoryId`, `authorId`, `from`, `to`, `limit`, `cursor`. التواريخ ISO مع منطقة زمنية؛ `limit` من 1 إلى 100 والافتراضي 25. احتفظ بالمؤشر كما ورد واستعمله مع المرشحات نفسها. |
| `GET {base}/:id?includeContent=1` | تفاصيل خبر، بما فيها المتن عند إرسال `includeContent=1`. غيابه يحذف المتن؛ القيم الأخرى غير صالحة. |
| `GET {base}/categories`, `/authors`, `/tags` | قوائم مرجعية، تدعم `q`, `limit`, `cursor` وتعيد `{items,nextCursor}`؛ لا تعرض بيانات اتصال المؤلف. |
| `GET {base}/:id/revisions` | سجل مراجعات الخبر `{items,nextOffset}`؛ `limit` من 1 إلى 100 (الافتراضي 25)، و`offset` من 0 إلى 1000 (الافتراضي صفر). أرسل `includeDetails=1` لإدراج اللقطات والقيم السابقة؛ بدونها لا تُعاد هذه البيانات. |
| `PATCH {base}/:id` | تحديث حقول التحرير للمسودة أو الجاهز أو المجدول أو المنشور، بما فيها الغلاف ونقطة التركيز والفيديو والألبوم والظهور قبل النشر. يحافظ على المصدر ويقبل تعديل الإسناد لحساب تحريري نشط؛ المادة المؤرشفة تُستعاد أولاً. |
| `POST {base}/:id/publish` | نشر فوري لأي مصدر من `draft` أو `ready_to_publish` أو `scheduled`. الجسم `{updateReason, expectedUpdatedAt}` و`operationId` اختياري يُقبل ولا يُستخدم كإيصال. لا يغيّر `source`. |
| `POST {base}/:id/schedule` | جدولة أي مصدر من `draft` أو `ready_to_publish`. الجسم يضيف `publishAt` المستقبلي. المادة المجدولة أصلًا تُرفض وتُحال إلى `PATCH`. الإنجليزية لا تُختم `seoMetadata.source=bot` حتى يبقى نشرها على جدولة اللوحة. |
| `PATCH {base}/:id/schedule` | تغيير موعد مادة `scheduled` من أي مصدر. |
| `DELETE {base}/:id/schedule` | إلغاء الجدولة وإرجاعها `draft`. |
| `PATCH {base}/:id/ready` و`POST {base}/:id/ready` | نقل `draft` إلى `ready_to_publish`. `POST` اسم إضافي لهذه الهوية فقط. |
| `POST {base}/:id/revert-to-draft` | إرجاع `ready_to_publish` إلى `draft`. |
| `POST {base}/:id/archive` و`DELETE {base}/:id` | أرشفة ناعمة من `draft` أو `ready_to_publish` أو `scheduled` أو `published`. المنشور يقبل `{}` أو `reason`. غير المنشور يتطلب `updateReason` و`expectedUpdatedAt`. ليست حذفاً نهائياً. |
| `POST {base}/:id/resurface` | إنعاش خبر منشور. العربية تختم `resurfacedAt`، والإنجليزية تحدّث ترتيب العرض أيضاً. |
| `POST {base}/:id/request-revision` | إرجاع الخبر مسودة مع `reviewStatus=needs_changes` ونص السبب في `reviewNotes`، ثم تنبيه أصحاب الخبر. الإنجليزية تُبطل كاش القرّاء والحافة بآثار السحب نفسها (`archive`). |
| `POST {base}/:id/translate-to-english` | ترجمة خبر عربي منشور عبر `translateArticleToEnglish`. المسار الإنجليزي `422`. |
| `POST {base}/:id/restore` | `{}` يعيد المؤرشف مسودة؛ لا ينشر. |
| `POST {base}/:id/unpublish` | `{}` يسحب المنشور ويعيده مسودة. |
| `PATCH {base}/:id/visibility` | ظهور الخبر المنشور؛ لا يرسل إشعارًا تلقائيًا. |
| `POST {base}/images/generate` | توليد صورة محفوظة: `prompt` من 3 إلى 2000 حرف، `style` اختياري حتى 200، و`aspectRatio` اختياري (`1:1`, `16:9`, `4:3`, `9:16`, `21:9`, `3:4`). الرد يتضمن `deliveryUrl`, `media`, `isAiGenerated`, `model`. |
| `POST {base}/:id/cover/generate` | توليد الغلاف من عنوان الخبر؛ `style` و`aspectRatio` اختياريان. يحفظ بشرط عدم تغير نسخة الخبر أثناء التوليد؛ التعارض `409 draft_changed`. |
| `GET {base}/media/search?q=...&limit=20` | صور المكتبة مع معلومات الحقوق؛ `limit` من 1 إلى 50، و`total` عدد النتائج المعادة. افحص الحقوق قبل الاستخدام. |
| `POST {base}/:id/regenerate-extras` | `{}` أو `fields` من `summary`, `keywords`, `seo`, `subtitle`, `excerpt`, `alternativeTitle`, `seoTitle`, `seoDescription`. الافتراضي `summary`, `keywords`, `seo`. التوليد يتطلب متنًا لا يقل عن 100 حرف ويحفظ بشرط عدم تغير نسخة الخبر. |
| `POST {base}/:id/related` | `{}` أو `{"limit":5}`، الحد 1–20؛ يعيد `{items}` من أخبار منشورة في تصنيف الخبر نفسه. |
| `GET {base}/:id/push/:pushId` | إيصال الدفع بحالات `sending`, `sent`, `partial`, `failed`, `delivery_unknown` وعدادات المزود. عند قراءة إيصال `sending` مضى عليه 30 دقيقة يُعرض مؤقتًا كـ `delivery_unknown` إلى أن تصل نتيجة مؤكدة؛ لا إعادة تلقائية. عند `409 duplicate_push` استخدم `details.pushId` لقراءة الإيصال. |
| `POST {base}/:id/push` | `{}` لإرسال إشعار عاجل لخبر منشور وموسوم عاجلًا. يقبل محاولة واحدة لكل خبر ولغة. `sending` قبول للمعالجة لا إثبات وصول؛ لا إعادة تلقائية لحالة تسليم غير مؤكدة. الإنجليزية بلا رابط أو معرّف خبر لأن التطبيق لا يدعم فتح الخبر الإنجليزي من الإشعار. |

مثال قراءة ثم تعديل عربي، واستخدم `/en` قبل المعرّف للإنجليزية:

```http
GET /api/internal/bot-drafts?status=draft&limit=25
Authorization: Bearer <token>

GET /api/internal/bot-drafts/ARTICLE_ID?includeContent=1
Authorization: Bearer <token>

PATCH /api/internal/bot-drafts/ARTICLE_ID
Authorization: Bearer <token>
Content-Type: application/json

{"title":"عنوان مصحح","updateReason":"تصحيح العنوان"}
```

القفل والتعارض يعيدان `409`، والمعرّف غير الموجود `404`، والطلب المخالف `400` أو `422` بحسب فحصه. جسم النشر القديم (فارغ أو `operationId` فقط) وجسم الجدولة الذي يقتصر على `publishAt` يبقيان على مسار `source=bot` وإيصال العملية كما هما. إن وُجّه هذا الجسم القديم إلى خبر لم ينشئه البوت فالجواب `422` وليس `404`. الجسم الذي يحمل `updateReason` و`expectedUpdatedAt` يعمل على أي مصدر. إن تغيّر `updatedAt` فالرد `409 draft_changed`. قفل تحرير بشري قائم لا يُتجاوز ولا يُحذف، والرد `409 locked_by_editor`. السجل يكتب اسم الفاعل `nashr-sabq` و`updateReason` في `article_revisions` أو `en_article_revisions`، ومع العربية لقطة في `article_versions`. لا تُرسل `status` أو حقل المصدر ضمن تعديل المحتوى؛ استخدم إجراءات الحالة المنفصلة. يلزم تنفيذ هجرات سجل الإنجليزية وأقفالها وإيصالات الدفع يدويًا وفق سياسة الإنتاج قبل تشغيل المسارات المعتمدة عليهما.

### حقول تعديل `nashr-sabq`

يقبل `PATCH {base}/:id` الحقول `title`، `subtitle`، `content`، `contentFormat`، `excerpt`، `authorId`، `reporterId`، `categoryId`، `categorySlug`، `imageUrl`، `imageFocalPoint`، `thumbnailUrl`، `albumImages`، `isVideoTemplate`، `videoUrl`، `videoThumbnailUrl`، `hideFromHomepage`، `newsType`، `isFeatured`، `isReading`، `imageUrls`، `bodyImages`، `imageCaption`، `imageAltText`، `isAiGeneratedImage`، `infographic`، `infographicBannerUrl`، `sourceUrl`، `sourceArticleId`، `riskLabel`، `clientReference`، `notes`، `tagIds`، `keywords`، `alternativeTitle`، `seoTitle`، `seoDescription` و`updateReason`. الحدود الدقيقة في مخطط `BotNewsEditorUpdate` في OpenAPI. `sourceArticleId` للإنجليزية فقط؛ `clientReference` و`notes` و`infographic` لا تتغير بعد النشر. تحويل الإنفوجرافيك متاح لأي خبر، لا لمواد البوت وحدها. حقول الفيديو والألبوم والصورة المصغرة عربية فقط وترد `422 forbidden_fields` على الإنجليزية. `tagIds` معرّفات وسوم فريدة موجودة؛ تختلف عن `keywords`. ربط العربي بالإنجليزي عبر `sourceArticleId` في تعديل الخبر الإنجليزي. الظهور والترتيب والعاجل على المنشور يبقيان في `PATCH /visibility`.

`bodyImages` حتى 40 عنصرًا من `{url, alt?, caption?}`، ويجب وجود `alt` أو `caption`؛ URL آمن HTTPS. `imageUrls` يضيف حتى 20 صورة متن. `imageCaption` و`imageAltText` للغلاف. `updateReason` حتى 500 حرف ويظهر في سجل التعديلات.

في `PATCH {base}/:id/visibility` تقبل `specialSections` مصفوفة استبدال كامل من `featured` و`reading`، ولا تُجمع مع `isFeatured` أو `isReading`. `displayOrder` وزن غير سالب؛ الحد الأعلى 2147483647 للإنجليزية و9007199254740991 للعربية. يقبل أيضًا `newsType` و`hideFromHomepage` و`updateReason`. لا يرسل تغيير الظهور إشعارًا.

البحث `q` (3 أحرف على الأقل) يشمل العنوان والمقدمة في العربية، والعنوان والمتن في الإنجليزية. القوائم والأخبار المرتبطة للأخبار فقط؛ قراءة الخبر تشمل أيضًا إنفوجرافيك البوت القديم.

فهارس البحث موثقة في `migrations/20261118_bot_editor_search_indexes.sql`، ويجب بناء الفهارس خارج transaction بعد التحقق من `pg_trgm`. لم تُنفَّذ بمجرد إضافة الملف.

## قدرات محرر نشر سبق الموسّعة — 2026-11-18

كلها حصرية للاعتماد `nashr-sabq` (غير الشخصي) على القاعدتين العربية والإنجليزية؛ بقية التوكنات تبقى كما هي (`403 forbidden_action` على المسارات الحصرية).

| المسار | الوصف |
| --- | --- |
| `DELETE {base}/:id` | «حذف» = أرشفة ناعمة فقط (لا حذف نهائي). `updateReason` (3–500) و`expectedUpdatedAt` (ISO مع منطقة) إلزاميان لكل الحالات بما فيها المنشور، ويُكتب الحدث والمراجعة وسجل `delete_article`. يقبل الجسم أو query. |
| `POST {base}/images/generate` | أضيف `intent` (`realistic` \| `illustration` \| `explanatory`) و`model` (قائمة بيضاء: `gemini-nano-banana-3` (الافتراضي منذ 2026-12-10، يرجع تلقائيًا إلى 2.1 عند الفشل)، `gemini-nano-banana-2.1`، `gemini-3-pro-image-preview`، `recraft-v3`، `flux-1.1-pro`، `ideogram-2`) و`styleSlug` (نمط من لوحة الأنماط). |
| `POST {base}/images/generate-gpt` + `GET .../:jobId` | صورة GPT مدفوعة. `202` ثم استعلام. سقف يومي `BOT_EDITOR_GPT_DAILY_CAP` (الافتراضي 20؛ `0` يوقفها) ويرد `429 daily_cap_reached`. بلا `OPENAI_IMAGES_API_KEY` يرد `503 not_configured`. التكلفة (tokens والثواني) في `bot_editor_operations` بلا نص البرومبت. |
| `POST {base}/images/edit` | تعديل صورة موجودة على media.sabq.org أو Cloudflare Images فقط (حماية SSRF) وحفظ النتيجة في المكتبة. |
| `DELETE {base}/media/:mediaId` | حذف من المكتبة لما رفعه/ولّده البوت وغير المستخدم في أي مادة. الصف يُحذف والملف الفعلي في التخزين يبقى، ولقطة الصف في سجل التدقيق. |
| `POST {base}/ai/titles` · `/ai/proofread` · `/ai/compare-headlines` | عناوين مقترحة، تدقيق لغوي، ومقارنة نموذجين (GPT وClaude). بلا حفظ. المدخل `articleId` أو `content`. |

**بوابة رصيد الناشر:** نشر خبر له `publisherId` عبر نشر سبق يخصم رصيداً عبر `chargePublishInTx` (مرة واحدة لكل مادة) ويرد `403 forbidden_action` مع `details.reason = no_credits` عند انعدامه مع تراجع كامل. الجدولة تفحص الرصيد فقط والخصم عند النشر.

**المواد المحمية:** `d05bc8d5…`، `690f5287…`، `8dab8d72…`، `4cfda185…`، `7696f378…` (بالمعرّف الكامل في `shared/botEditorCapabilities.ts`) أي كتابة عليها من أي توكن ترد `423 protected_article` وتُسجَّل في `bot_editor_operations`؛ القراءة مسموحة. إضافة معرّفات: `BOT_EDITOR_PROTECTED_ARTICLE_IDS` (قائمة مفصولة بفواصل).

**مفتاح الإيقاف:** `BOT_EDITOR_DISABLED_CAPS` قائمة قدرات مفصولة بفواصل (أو `*`) ترد عليها المسارات `403 capability_disabled` فوراً بلا إعادة نشر. أسماء القدرات في `shared/botEditorCapabilities.ts`.

## مقالات الرأي والتحليل والزاوية لـ `nashr-sabq` — 2026-11-18

حصرية للاعتماد `nashr-sabq` على القاعدة العربية فقط (`/api/internal/bot-drafts`)، وبقدرات `opinion.read` و`opinion.edit` و`opinion.lifecycle` و`opinion.image` القابلة للإيقاف عبر `BOT_EDITOR_DISABLED_CAPS`. الفاعل هو حساب إسناد البوت، والدوال هي نفسها التي يستدعيها مكتب الرأي في تطبيق الديسك و`bot-desk` (`staffOpinionDeskService` وخدمات التجهيز والصورة والمحتوى) بلا منطق موازٍ.

| المسار | الوصف |
| --- | --- |
| `GET /opinion/drafts` · `GET /opinion/drafts/:id` | لوحة الرأي المسطّحة (بانتظار المكتب ← مجدول ← منشور) وتفاصيل مقال مع المسودة وتحذيرات تعارض الموعد وحالة التجهيز. فلاتر اختيارية للقائمة: `status` (`new_draft` = أُرسل للمراجعة، `in_prep`، `scheduled`، `published`) و`since` (ISO-8601، ما أُرسل أو عُدّل بعده؛ التعديل يعيد ظهور المقال فامنع التكرار بمعرّفه). يصل أيضاً بريد فوري لكل مستلمي «بريد البوتات» في صفحة تنبيهات رئيس التحرير. |
| `PATCH /opinion/drafts/:id` | تعديل `title` و/أو `content` لمسودة بانتظار المكتب أو مجدول (الحالة والموعد كما هما). |
| `POST /opinion/drafts/:id/prepare` (202) · `GET` | «جهّز وجدول»: تدقيق + ملحقات + صورة + جدولة. تُحتسب صورته ضمن السقف اليومي لصور GPT. |
| `POST /opinion/drafts/:id/image` · `GET` | توليد الصورة وحدها (`force` اختياري). |
| `GET /opinion/drafts/:id/slot-check?scheduledAt=` · `POST .../schedule` · `POST .../publish` · `POST .../return` | فحص التعارض، الجدولة (جسم فارغ = موعد الكاتب الثابت أو `scheduledAt`)، النشر الفوري، والإرجاع للكاتب بملاحظة (3–2000 حرف). |

- **أرشفة/استعادة/سحب النشر/حذف ناعم** لمقالات `opinion` و`analysis` و`column` عبر المسارات المشتركة نفسها (`POST /:id/archive|restore|unpublish`، `DELETE /:id` بسبب و`expectedUpdatedAt` إلزاميين).
- **`analysis` و`column`** تتبعان دورة الخبر كاملة (تعديل، جاهزية، جدولة، نشر، سحب…) بالمسارات المشتركة نفسها.
- **نوع `opinion`** لا يُحرَّر ولا يُنشر ولا يُجدوَل عبر المسارات العامة (`403 forbidden_action`)؛ يمر بمكتب الرأي أعلاه.
- **القراءة:** `GET /:id` تقرأ الأنواع الثلاثة، و`GET /?articleType=opinion|analysis|column` قائمتها (الافتراضي أخبار فقط).
- **المحميتان رأياً** `8dab8d72…` و`4cfda185…` (ضمن الخمس المحمية): كل كتابة عليهما `423 protected_article` عبر مسارات نشر سبق ومسارات `bot-desk/opinion/drafts/:id` أيضاً؛ القراءة مسموحة.

## تحرير مقال رأي منشور — `PATCH /opinion/published/:id` (2026-11-20)

حصري للاعتماد `nashr-sabq` على القاعدة العربية، بقدرة مستقلة `opinion.edit_published` قابلة للإيقاف عبر `BOT_EDITOR_DISABLED_CAPS` (أو `*`). لنوع `opinion` **المنشور** فقط؛ المسودات والمجدولة تبقى على `/opinion/drafts/:id`، و`analysis`/`column` على `PATCH /:id`.

| | |
| --- | --- |
| الجسم | حقول `PATCH /:id` نفسها (`title`, `content`+`contentFormat`, `excerpt`, `subtitle`, `imageUrl`, `imageCaption`, `imageAltText`, `imageUrls`, `bodyImages`, `tagIds`, `categoryId`/`categorySlug`, `keywords`, `seoTitle`, `seoDescription`, `alternativeTitle`, `isFeatured`, `hideFromHomepage`، …) **مع `expectedUpdatedAt` (ISO-8601 بمنطقة زمنية) و`updateReason` (٣ أحرف+) إلزاميين**. |
| ممنوع | `authorId` / `reporterId` / `sourceArticleId` (422 `forbidden_fields`: كاتب الرأي ونسبته لا يتغيران)، و`newsType: "breaking"`. |
| الأخطاء | `422` ناقص/خاطئ `expectedUpdatedAt` أو `updateReason`؛ `409 draft_changed` الإصدار قديم؛ `409 not_published` المقال ليس منشوراً؛ `403 forbidden_action` ليس `opinion` أو توكن آخر؛ `403 capability_disabled`؛ `423 protected_article` للمواد الخمس المحمية. |
| الأثر | مراجعة (`article_revisions`) وحدث (`article_events`) وسجل عمليات (`edit_published_opinion`)، وإبطال الكاش/ISR (`invalidateArticleWrite`: قوائم الرأي والمقال وCloudflare والصفحة الرئيسية) وفحص الكلمات المحظورة والقفل التحريري. تعديل **تنسيقي فقط** (المتنان متطابقان بعد التنظيف المعروف، مع تطابق src/href/alt للوسائط والروابط) لا يُظهر «تم التحديث» للقارئ؛ استبدال صورة أو إضافتها يُظهره. |
| تنظيف | يُحذف من متن كل حفظ للبوت (العربي): الفقرات الفارغة (`<p>&nbsp;</p>`, `<p><br></p>`) و`text-align: right|start` الزائد (تبقى center/left/justify). |

الاستجابة: كائن المسودة نفسه (`id`, `status`, `updatedAt`, …) مع `updatable`. مثال: `PATCH /api/internal/bot-drafts/opinion/published/<id>` بجسم `{"content": "<p>…</p>", "contentFormat": "html", "updateReason": "إصلاح تنسيق", "expectedUpdatedAt": "2026-11-20T06:00:00.126Z"}`.


## صور JSON (للموصل وطلبات JSON المباشرة)

بالإضافة إلى multipart، يقبل `POST /api/internal/bot-drafts/images/inline` جسم `{ "dataBase64": "…", "mimeType": "image/jpeg", "filename": "cover.jpg" }`، ويقبل `POST /api/internal/bot-drafts/images/from-url` جسم `{ "url": "https://…" }`. يتوفر المساران نفسيهما تحت `/api/internal/bot-drafts/en/images/`. الاسم اختياري؛ الصيغ JPEG وPNG وWEBP وGIF، وبحد 10MB بعد فك base64. يُفحص محتوى الصورة الفعلي وتُشترط قدرة الصور للهوية الشخصية. لجلب الرابط تُقبل مضيفات الصور الموثوقة المحددة في `safeImageUrl` فقط، مع رفض التحويلات ومهلة وحجم محدودين. الرد 201 له شكل multipart نفسه، ومنه `deliveryUrl`، ويُخزّن في R2 عبر `newsImageStorageService`.

> **عبر موصل MCP (2026-12-06):** المسارات الموصوفة أعلاه بأنها «حصرية لنشر سبق» تقبل أيضًا حساب بوت يصل عبر جسر الموصل، إن منحه المالك العملية في صفحة «صلاحيات البوتات» وسمح دور حسابه بالقدرة (التفاصيل في `docs/systems/mcp-connector/SYSTEM.md`). التنبيه (`push`) يبقى لنشر سبق وحده، والتوكن الشخصي المباشر لا يدخلها.
