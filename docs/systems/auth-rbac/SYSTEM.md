# المصادقة والصلاحيات (`auth-rbac`)

> آخر مراجعة: 2026-12-22 (مخزن رموز الدخول المشترك) | المالك: platform

## الغرض
مصادقة الويب (Passport) وموبايل (Bearer member session) + طبقتا RBAC (DB + constants).

## الحدود
- **داخل النطاق:** `auth.ts`, `rbac.ts`, `csrf.ts`, `twoFactor`, `memberSessionService`, `sessionFailoverStore`, `shared/rbac-constants.ts`, `services/phoneAuth.ts`, `services/phoneRegistrationService.ts`, `routes/phoneRegistration.ts`, `shared/authEmail.ts`.
- **خارج النطاق:** منطق المنتج خلف الصلاحيات.

## نقاط الدخول
| الطبقة | المسار |
|--------|--------|
| Backend | `server/auth.ts`, `server/rbac.ts`, `server/sessionFailoverStore.ts`, `server/services/phoneAuth.ts` |
| Shared | `shared/rbac-constants.ts` |
| Web | `client/src/hooks/useAuth.ts`, `client/src/hooks/useRoleProtection.ts`, `client/src/components/ProtectedRoute.tsx` |
| Android VARA | `android-native/vara/src/main/kotlin/com/sabq/vara/core/VaraCore.kt`, `VaraViewModel.kt` |
| Docs | `docs/architecture/AUTHENTICATION_FLOW.md` |

## عقود مهمة / Gotchas
- إسقاط بيانات مستخدم Passport في `deserializeUser` يحتفظ بـ`emailVerified` كقيمة boolean مشتقة من حالة قاعدة البيانات فقط؛ تتطلبه بوابات ملكية اشتراك النشرة. تسجيل الدخول لا يثبت توثيق البريد، والقيم المفقودة أو null تبقى false. كاش المستخدم والإبطال يحتفظان بالعقد نفسه، دون تغيير جلسات Bearer.
- Mobile auth ≠ Web auth — لا تخلط `/api/v1` مع Passport. جلسات الموبايل `app_member_sessions` لمدة 30 يومًا (Bearer). في VARA: لا تُرفق Bearer على `/api/sports/*` العامة — بعض مساراتها (preview/story) محمية بـPassport وترجع 401 فكانت تُفسَّر خطأً كخروج من العضوية.
- عميل Android VARA يخزن Bearer مشفراً بـAndroid Keystore (AES/GCM) مع كاش ذاكرة للتوكن المفكوك، ويدعم البريد/الجوال وOTP (6 أرقام + عداد إعادة إرسال 60ث) وبوابة 2FA برمز احتياطي وزر رجوع، ولا يمسح الجلسة عند فشل شبكة عابر؛ يؤكد 401/403 بطلب ملف ثانٍ قبل الإزالة **أثناء التشغيل كله** (hook `onUnauthorized` في `VaraApi`) لا عند الإقلاع فقط، مستثنيًا مسارات `/auth/` و`/members/account` و`/members/change-password`. البريد الاصطناعي `@phone.sabq.org` لا يُعرض (`Member.displayEmail`) ولا يُعاد إرساله في `PUT /members/profile`.
- **دخول الجوال (OTP) — تدفق 2026-07-31:** لا يُولَّد بريد اصطناعي `p<digits>@phone.sabq.org` بعد الآن، و`users.email` صار nullable (الفرادة عبر `users_email_lower_unique`؛ قاعدة البريد الاصطناعي التاريخي في `shared/authEmail.ts` مشتركة خادمًا وواجهات).
  - **ويب:** `POST /api/auth/phone/verify` يستدعي `findExistingPhoneUser` (بحث فقط). حساب قائم → دخول كالسابق (مع بوابة 2FA). رقم جديد → لا يُنشأ حساب؛ يعيد `registrationRequired + registrationToken` (تذكرة sha256 في `phone_registration_tickets`، صلاحية 15 دقيقة، أحادية الاستخدام) ثم `POST /api/auth/phone/complete-registration` (اسم + بريد حقيقي + كلمة مرور وفق `passwordPolicy`) ينشئ الحساب ذريًا داخل معاملة بقفل استشاري على الرقم، ويرسل تحقق البريد (`emailVerified=false` حتى ينجح الرابط).
  - **موبايل `/api/v1/auth/phone/verify`:** النسخ المنتشرة تتوقع token+user في نفس الاستجابة، فيبقى `findOrCreatePhoneUser` ينشئ سجلًا مبكرًا لكن بحالة onboarding صريحة: `email=null`، `isProfileComplete=false` (قفل استشاري يمنع حسابين لرقم واحد). الإكمال عبر `PUT /api/v1/members/profile` (يستبدل الاصطناعي/الفارغ ببريد حقيقي غير موثق ويرسل رابط التحقق).
  - **الحسابات القديمة ذات البريد الاصطناعي:** لا تُحذف ولا تُعدل آليًا؛ الويب يجبر الاستكمال عبر حارس `needsAccountCompletion` → `/complete-name` (بريد حقيقي + كلمة مرور + الاسم الناقص). لوحة المستخدمين تعرض «لم يُضف بريد» بدل الاصطناعي ولا تُظهر علامة توثيق البريد إلا لبريد حقيقي، والبحث يشمل رقم الجوال (regexp على الأرقام).
  - **استعادة كلمة المرور:** forgot-password (ويب + v1) لا يرسل إلى بريد اصطناعي/مفقود ولا إلى بريد غير موثق إلا لحسابات `authProvider=local` (بريدها هويتها التاريخية)، والاستجابة عامة موحدة. مسارات كلمة المرور في v1 (register/reset/change) توحدت على `validatePassword`.
  - `findOrCreatePhoneUser`/`findExistingPhoneUser` يفضّلان حساب المنسوب على القارئ لنفس الرقم، ويُلغيان عضوية القارئ المكررة (`status=deleted` + تفريغ `phoneNumber`). عند قبول مراسل/كاتب رأي يُنسخ الجوال إلى `users.phoneNumber` بصيغة E.164؛ وإلا يفشل OTP في إيجاد المنسوب وينشئ قارئاً جديداً. التسجيل/التحديث يرفض الجوال الموجود مسبقاً عبر `assertPhoneAvailable` (كل الصيغ).
- **دور العرض والبوابات (`shared/effectiveRoles.ts`):** `getUserRoleNames` و`/api/auth/user` و`buildUserRolePayload` يدمجون `user_roles` مع `users.role` ويسقطون `reader` إن وُجد دور منسوب. `primaryRoleKey` يختار الدور الأعلى أولوية وفق `ROLE_PRIORITY_ORDER` (لا `roles[0]` بحسب ترتيب صفوف القاعدة)؛ وبذلك تبقي `syncLegacyRoleFromRoleIds` و`GET /api/admin/users` (`pickPrimaryRoleRecord`) الدور الأساسي `editor`/`admin` لمن أُضيف له دور ثانوي مثل `reporter` في `user_roles`. كما تمنع `isRoleExcluded` (في `useNav` و`ProtectedRoute`) و`isContributorRoleOnly` (في `ArticleEditor` و`RichTextEditor` و`ReporterSelect`) استبعاد المحرر/المسؤول بسبب دور مساهم ثانوي. سابقاً صف RBAC `reader` كان يحجب عمود `users.role=reporter` فيظهر المراسل «قارئ» ويُرفض `/api/staff-profiles/me`. `updateUserRole` يضيف صف RBAC، و`updateUserRoles`/`createUserWithRoles` يزامنان العمود. ترقية صريحة: `POST /api/admin/users/:id/promote-reporter` (صلاحية `users.change_role` أو `users.update`) + زر في `/dashboard/users` + `scripts/promote-correspondent.ts`. إن بقيت الطبقتان قارئاً يُستنتج المراسل من `staff.staffType` أو وجود خبر بـ`articles.reporter_id`.
- `ROLE_PERMISSIONS_MAP` للأدمن يحمل `"*"` حرفياً — لا تستبدله بتوسيع `PERMISSION_CODES`.
- فلاتر التنقل يجب أن short-circuit على `permissions.includes("*")`.
- `hasRole(..., "admin")` يقبل أيضاً `system_admin` / `system.admin` / `superadmin` / `super_admin`. أي بوابة أدوار في الواجهة (`ProtectedRoute`, `useRoleProtection`) يجب أن تمر عبر `hasRole` — مطابقة نصية لـ `role === "admin"` تطرد مسؤول النظام من صفحات مثل `/dashboard/admin/publishers` وiFox.
- دمج الصلاحيات عبر `resolveEffectivePermissions(roles, dbPerms, deniedPermissionCodes)` = اتحاد DB ∪ خريطة الكود ثم طرح استبعادات الدور والمنع الفردي. المنع الفردي يُطبّق بعد كل المنح، بما فيها منحة الناشر الديناميكية في `/api/auth/user`؛ عقد الأدمن `"*"` مستثنى كالسابق.
- `getUserPermissionData` قراءة صارمة: فشل قراءة الاستثناءات يرمي خطأ، ولا يتحول إلى قائمة منع فارغة يعقبها منح ثابتة. بوابة RBAC ترفض عند الفشل؛ مسار الحساب يعيد خطأ بدل تخزين صلاحيات غير مؤكدة. `storage.getUserPermissions` يفوّض إلى قارئ RBAC نفسه ليحترم المنع الفردي في المسارات القديمة. تغيير الاستثناءات يُبطل كاش `rbac` و`auth-user` المحليين عبر `invalidateUserPermissionCache`. دفعة الصلاحيات لا تغيّر عقود Bearer.
- مدير المحتوى قد يملك `users.view` (لاختيار المراسلين في المحرر) فيظهر قسم «الفريق والصلاحيات» إن لم يُستبعد بـ `excludeRoles` على حاوية `users` في `nav.config.ts` — الإخفاء هناك UX فقط ولا يسحب الصلاحية.
- جلسات الويب: Redis أساسي + Postgres failover عبر `SessionFailoverStore`؛ الوضع PG-only يمر عبر المخزن نفسه. `destroy` يحفظ إبطالًا دائمًا أولًا ثم ينظف النسختين بأفضل جهد. فشل Redis لا يفشل التجديد إذا حُفظ الإبطال؛ فشل حفظ الإبطال يُعاد للمتصل ولا يُعلن نجاح الخروج.
- `sessionRevocations.ts` يستخدم صفوفًا مستقلة في جدول `sessions` الحالي: `revocation:sid:<hash>` لمدة 8 أيام (عمر الجلسة الأقصى 7 أيام)، و`revocation:user:<hash>` برقم إصدار دائم لكل مستخدم أُبطلت جلساته. هذه الصفوف لا تحمل `passport.user` ولا تُستخدم كجلسات، ولا تحتاج migration. تصحيح `connect-pg-simple.ttl`: الوحدة ثوانٍ وليست مللي ثانية.
- Passport يختم `webAuthGeneration` عند تسجيل الدخول فقط؛ `set` و`touch` لا يرفعان إصدار جلسة قديمة. `invalidateAllUserSessions` يحفظ إصدار المستخدم مع `exceptWebSid` قبل التنظيف؛ يحاول تنظيف الموبايل حتى إذا تعذر سجل الويب، ثم يعيد خطأ الإبطال. حذف Bearer يحتفظ بسلوكه القائم، ولا يشمله ضمان سجل الويب.
- قبول جلسة غير فارغة يتطلب استعلام PG مفهرسًا عن SID والمستخدم؛ `set` و`touch` يفحصان الإبطال أيضًا. **كاش قراءة قصير (2026-10-13):** مسار القراءة فقط (`get` و`touch`) يمرّر `allowCached` فتُحفظ النتيجة 10 ثوانٍ في ذاكرة العملية مع single-flight، فيصير get+touch للطلب الواحد استعلامًا واحدًا وتتشارك طلبات المستخدم المتتالية النتيجة. `set` يبقى صارمًا دائمًا. `revokeSid`/`revokeUser` يمسحان الكاش المحلي فورًا ويُسقطان أي استعلام جارٍ وقت الإبطال، فلا نافذة داخل العملية نفسها؛ النافذة الوحيدة نسخة API أخرى حتى 10 ثوانٍ (أقل من كاش `deserializeUser` البالغ 60ث). السبب: يوم عاجل بحركة عالية اصطفّت فيه الطلبات على مسبح الجلسات (4 اتصالات) حتى مهلة الاتصال 2ث. فشل مرجع الإبطال يرفض المصادقة، وأخطاء البنية التحتية تضيف `X-Session-Degraded` كي تعيد الواجهة المحاولة.
- **النشر/التراجع:** الضمان يتطلب أن تعمل كل نسخ API بكود الإبطال الجديد. النسخ القديمة لا تقرأ السجل؛ الرجوع إليها مع وجود نسخ جلسات قديمة يعيد خطر الاستعادة. أثر الاستعلامات على Neon لم يُقَس إنتاجيًا؛ راقب انتظار pool وp95 ومعدل التدهور قبل تعميم النشر. لا تُحذف سجلات إصدار المستخدم الدائمة ضمن تنظيف الجلسات العادي.
- Postgres الخاص بالجلسات يستخدم pool مستقلاً صغيراً (`SESSION_FALLBACK_POOL_MAX`، الافتراضي 4، والسقف 10) بمهلات قصيرة؛ لا تعيده إلى pool المحتوى لأن انقطاع Redis قد يستنزف كل اتصالات الأخبار.
- عدّاد محاولات الدخول `authAttemptGuard` ينسخ المحاولات محليًا حتى مع Redis السليم. مهلة Redis أو حد Upstash لا يجوز أن يهربا كـ`unhandledRejection` قبل Passport؛ يستمر الطلب بالعداد المحلي لكل pod مع تحذير محدود، ويعود Redis مرجعًا ويزامن النسخة المحلية تلقائيًا بعد تعافيه.

## صحة وتشغيل
- نوع رسالة Bevatel يترك افتراضيًا بحذف `msgClass` من الطلب وفق توجيه الدعم بعد رفض `transactional` بالخطأ 6208 (Issue #1665). تبقى حماية النص والمرسل والصلاحية كما هي.
- **مخزن الرموز المشترك (2026-12-22):** رموز OTP (الويب والتطبيقات) وتحدي 2FA للموبايل ورمز دخول المعلنين تمر كلها عبر `server/services/authCodeStore.ts`: جدول `auth_codes` في Postgres دائمًا، بلا Redis عمدًا (التبديل بينهما عند انقطاعه يضيّع رمزًا صالحًا). الإنتاج نسختان بلا `REDIS_URL`، والحفظ في ذاكرة العملية كان يرفض الرمز الصحيح (401) كلما وصل التحقق إلى النسخة الأخرى. لا تُضف مخزن `Map` محليًا لأي خطوة دخول. مفتاح الصف HMAC (لا جوال ولا بريد ولا توكن مقروء)، والرمز نفسه مهشّر، والمنتهي يُحذف كل 5 دقائق. غياب الجدول أو صلاحيته (`42P01`/`42501`) وحده يعيد إلى ذاكرة العملية مع سطر `[AuthCodes]` في السجل؛ أخطاء القاعدة العابرة تُرمى. الجدول من `migrations/20261222_auth_codes.sql` (يُنفذ قبل النشر). عدّاد `authAttemptGuard` ما زال لكل نسخة دون Redis.
- OTP: توليد وتحقق في `server/services/otpService.ts`، وإرسال عبر `server/services/sms/`؛ اسم Bevatel الافتراضي المعتمد `SABQ News`. قوالب الدخول/توثيق الجوال/2FA لا تتجاوز 70 وحدة UTF-16 حتى تلائم `maxParts: 1`، وصلاحية طابور الإرسال 5 دقائق. تفاصيل الإعداد والاختبار في [دليل Bevatel](../../SMS_OTP_BEVATEL.md)؛ قبول الطلب لا يثبت التسليم. Issue #1663؛ لا تغيير لعقود الويب أو الموبايل.
- راجع CLAUDE.md § RBAC قبل أي تغيير
- عند 500 على `/api/login` مع `Command timed out` من ioredis: تحقق من Upstash ثم من سجل `[Session Pool]` ومن أن الفايل أوفر يكتب على جدول `sessions`.

## التحقق المحلي
- `tests/unit/sessionRevocations.integration.test.ts`: اختبارات opt-in على قاعدة PostgreSQL محلية فارغة فقط، بواسطة `SESSION_REVOCATION_TEST_URL`. ينشئ الاختبار جدول الجلسات ثم يحذفه بعد النهاية؛ لا يستعمل `DATABASE_URL` أو Neon.
- تغطية: انقطاع/عودة Redis، مخزن جديد، PG-only، كتابة متأخرة، touch بعد الإبطال، إبطال المستخدم واستثناء جلسته، login بإصدار جديد، وفشل سجل الإبطال. `authSessionRevocation.test.ts` يتحقق من توصيل Passport والتنظيف المستقل للموبايل.

## عند التعديل
- [ ] قرأت هذا الملف + قسم RBAC في `CLAUDE.md`

## تطبيقات الموبايل والثقة بالحافة — مراجعة 2026-09-05
- استجابة requires2FA لا تنشئ جلسة، بما فيها SMS وApple وGoogle في التطبيقات؛ تنتقل إلى واجهة التحدي القائمة.
- VARA يحاول إبطال الجلسة على الخادم قبل إسقاط الاعتماد المحلي؛ فشل الشبكة يظهر للمستخدم ويبقي إمكانية إعادة المحاولة. 401 يؤكد عدم صلاحية الجلسة ويُقبل للخروج.
- أندرويد سبق يخزن ciphertext عبر AES-GCM بمفتاح Android Keystore؛ ترحيل DataStore يزيل النص القديم بعد نجاح التشفير فقط. ملف datastore/auth_prefs.preferences_pb مستبعد من cloud/device backup.
- عنوان IP الممرر من Pages مقبول فقط بتوقيع HMAC حديث مربوط بالطريقة والمسار. انظر بوابة إعداد الإنتاج في platform-runtime.

- تقارير CSP المجهولة مستثناة من CSRF فقط للطريقة `POST` والمسار الدقيق
  `/api/security/csp-report`، مع حد body ‏16KB ومحدد معدل مستقل؛ المسارات
  الشقيقة تظل محمية.

## تمهيد توقيع البوابات — 2026-09-07
- طلبات Pages/Worker لا تُرسل `X-Sabq-Client-IP` كقيمة موثوقة إلا مع `EDGE_PROXY_SHARED_SECRET` وتوقيع HMAC حديث مربوط بالطريقة والمسار والاستعلام والعنوان، وبعد تفعيل `EDGE_PROXY_IP_ACCEPT=on` في التشغيل. غياب السر يتجاهل الترويسة المخصصة لكنه قد يسبب انهيار buckets خلف Pages؛ ليس عزلًا للأصل.
- في API، `EDGE_PROXY_GATE_REQUIRED=on` يرفض طلبات API غير الموقعة قبل محددات المعدل (403)، ويعيد503 عند غياب إعدادات التوقيع. في Pages يحرس تهيئة السر. تبقى health والموارد غير API خارج هذا القيد؛ هذا تقييد على مستوى التطبيق وليس جدار شبكة لدى منصة الاستضافة (Render منذ 2026-10-21).
- الترويسات المخصصة غير الموقعة، و`cf-connecting-ip`، و`X-Forwarded-For` القادمة من العميل لا تُستخدم كمفتاح rate-limit. لا يُستخدم Bearer غير متحقق لتوليد bucket جديد قبل تنفيذ المصادقة داخل المسار.
- مسار `api.sabq.org` المباشر ومسار اسم خدمة Render المولّد (`sabq-api-virginia.onrender.com`، وكان Railway قبل 2026-10-21) يعتمدان على سلسلة البروكسي المهيأة في Express عند غياب التوقيع. تفاصيل التهيئة والتراجع في `docs/ratelimit-edge-ip-rollout-2026-09-07.md`.
- utility التحقق مفعلة الآن في backend عند `EDGE_PROXY_IP_ACCEPT=on`، بينما رفض الأصل يتطلب `EDGE_PROXY_GATE_REQUIRED=on` كعلم مستقل.
- لا يُفعّل رفض الأصل حتى اكتمال نشر المرسلين واختبارهم، وفق `docs/ratelimit-edge-ip-rollout-2026-09-07.md`.

## تحميل بيانات تعديل المنسوب — 2026-09-08
- `EditUserDialog` ينتظر بيانات المستخدم والموظف قبل تعبئة النموذج، ويستخدم `staff.bioAr` ثم `users.bio` للسيرة العربية. خطأ قراءة الموظف لا يُعامل كسيرة فارغة ويمنع الحفظ مع إتاحة إعادة المحاولة.
- تُعبّأ الحقول مرة واحدة عند فتح التعديل؛ إعادة الجلب الخلفية لا تمحو تعديلات المستخدم غير المحفوظة. إعادة فتح النافذة تجلب البيانات الحالية.
- عند حفظ السيرة أو بيانات أخرى، لا يُرسل `phoneNumber` إذا طابق قيمة بداية جلسة التعديل. تغيير الرقم أو مسحه يُرسل صراحةً ويخضع لتحقق الخادم؛ تكرار رقم تاريخي لا يمنع حفظ تعديل لا يمس الجوال.

## أحداث نجاح المصادقة للويب — 2026-09-13
- Issue #1646: نتيجة Google/Apple strategy تميّز الحساب المنشأ الآن عن القائم بـisNewUser دون تغيير serialization أو APIs الموبايل. callback الناجح بعد Passport يرفق sabq_auth_event/method/nonce بلا بيانات هوية؛ failureRedirect لا يرفق نجاحًا، ووجهة onboarding تبقى حسب اكتمال الملف.
- AuthAnalyticsMarker ينظف الرابط ويتحقق من جلسة الويب قبل إرسال conversion؛ الأحداث مؤجلة عند صفحات الحساب الحساسة، ومحدودة بعمر وبصمة لمنع العد المكرر. login نجاح حساب قائم، sign_up إنشاء جديد. لا تتغير RBAC أو Schema.

## توثيق جوال الحساب المسجّل — 2026-09-18
> الدليل الكامل (التدفّق، الكتابة الخام، التعارض، الاختبارات): [`docs/architecture/PHONE_VERIFICATION_AND_MEMBERSHIP.md`](../../architecture/PHONE_VERIFICATION_AND_MEMBERSHIP.md).
- مسار جديد للعضو/المنسوب المسجّل: `POST /api/account/phone/send` ثم `POST /api/account/phone/verify` (Passport + CSRF، محدِّد `registrationLimiter`، وغرض OTP مستقل `phone_verify` — أول استخدام فعلي له). لا يُحفظ الرقم إلا بعد التحقق، ويُطبّع إلى E.164 عبر `normalizePhone`.
- `classifyPhoneConflict` و`claimVerifiedAccountPhone` في `services/phoneAuth.ts`: قفل استشاري على الرقم + إعادة فحص داخل معاملة. تعارض مع **منسوب آخر** → رفض؛ تعارض مع **عضوية قارئ سابقة** → رفض برسالة توجيه للدعم. **لا حذف ولا دمج تلقائي** (يختلف عن `retireDuplicateReaderPhoneAccounts` المستخدم في اعتماد المنسوبين/الدخول).
- `PATCH /api/auth/user` لم يعد يكتب `phoneNumber` خامًا (يُسقطه صراحةً)؛ الواجهة (إعدادات → الحساب) توثّق الرقم بالـOTP. وفي ملف المنسوب: `upsertStaffProfile` في **الوضع الذاتي** يرفض أي تغيير لرقم الجوال (409) ويوجّه لتوثيق OTP، وفي الوضع الإداري يمنع ربط رقم يملكه حساب آخر (`classifyPhoneConflict` → 409). تغيير الرقم يُسقط `phoneVerified`. واجهة ملف المنسوب (self) تعرض الرقم للقراءة فقط مع زر توثيق SMS عبر `/api/account/phone/*`.
- الدخول بالجوال كما هو (`findExistingPhoneUser` يفضّل المنسوب). الموبايل v1 (`findOrCreatePhoneUser`) لم يتغير في هذا التحديث.

## حماية القراءات العامة عند وسيط API — 2026-09-19
- وسيط `api.sabq.org` يستخدم سياسة الكاش المحدودة المشتركة مع Pages للمسارات العامة المصرح بها فقط. تفعيلها لا يغير مسارات تطبيق iOS الحالي ولا يحتاج إصدار تطبيق.
- يبقى توقيع HMAC وتمرير IP الموثوق والتحقق من وجود السر ومنع حلقة البروكسي كما هو. Cookie وAuthorization وx-session-id تتجاوز المشاركة، وكذلك الكتابات وSSE. الرد المشترك يحتاج علامة صريحة من الأصل وعقدًا عامًا؛ مفاتيح الكاش تفصل Origin واللغة ومعاملات الطلب.
- هذه الحماية لا تشمل مصادقة الحساب ولا الردود الشخصية ولا تغيّر عقد حداثة متن الخبر. نشر API Worker مستقل عن نشر Pages وعن نشر خادم API على Render؛ نجاح بناء الخادم وحده لا يفعّلها.

## مواعيدك — 2026-09-27
- صلاحية `mawaeed.edit` (`PERMISSION_CODES.MAWAEED_EDIT`) تحمي `/api/mawaeed/admin` ولوحة `/dashboard/mawaeed`. لا تُمنح لدور المحرر في الخريطة. حسابات `admin` / `system_admin` / `superadmin` / `system.admin` تمر من اختصار `userHasPermission` قبل قائمة الصلاحيات. صف الصلاحية يُزرع في `migrations/20260927_mawaeed.sql` ليُسنَد من شاشة الأدوار.


## توكنات تطبيق نشر سبق — 2026-09-29
- Issue #1780: `/dashboard/publisher-tokens` و`/api/admin/bot-publisher-tokens` لإصدار اعتماد لحساب موجود بالبريد، وعرض القائمة والإبطال والتدوير. Passport وCSRF وصلاحية `system.manage_settings`، دون إنشاء مستخدم أو منح دور. يمنع إصدار اعتماد لحساب أعلى من سلطة المصدر.
- جدول `bot_publisher_tokens` مستقل عن جلسات العضوية: SHA-256 فقط، قيمة `botpub_` العشوائية تظهر مرة واحدة، صلاحية افتراضية 90 يومًا وسقف 365. التدوير يبطل القديم وينشئ الجديد في معاملة واحدة.
- خدمة `botPublisherTokenService` تعيد فحص حالة الحساب وRBAC والمنع الفردي وبوابة الوكالة عند كل طلب. التوكن يُستخدم في Bot Drafts وفي Bot Desk (`/api/internal/bot-desk/*` حيث يخضع لصلاحيات RBAC الحية لمالك التوكن في التذاكر والنشر الاجتماعي)، ولا يصلح لـBot Social الخدمي أو عضوية `/api/v1`.
- `GET /api/internal/bot-drafts/me` يعيد هوية المستخدم وقدراته الحالية. الخدمة الخلفية المستقلة للتطبيق تتحقق من تطابق البريد وتحفظ تجزئة الجلسة فقط؛ توكن المستخدم في Keychain، ولا يصل إلى النموذج.
- ترحيل إضافي `migrations/20260929_bot_publisher_tokens.sql` يجب تطبيقه قبل تفعيل الربط. لا يتطلب نقل جلسات أو حذف بيانات.
- 2026-11-30: الصفحة تجمع التوكنات حسب الحساب وتفتح على «النشطة» (المبطلة والمنتهية في «السجل»)، بأرقام لاتينية وتواريخ ميلادية بتوقيت الرياض. القائمة تعيد `issuedByName` و`publishedLast30Days` (عدّ المواد العربية والإنجليزية المنشورة خلال 30 يومًا بحسب `articles.source_metadata` و`en_articles.seo_metadata` → `publisherTokenId`، و`null` عند الفشل). `POST /api/admin/bot-publisher-tokens/revoke-batch` `{ids}` (حتى 50، والواجهة تقسم الاختيار الأكبر إلى دفعات) يبطل النشط منها ويسجل كل إبطال في سجل النشاط. `last_used_at` يُكتب مرة كل 5 دقائق على الأكثر لكل توكن (`shouldTouchLastUsed`).
- تنبيه الانتهاء: `server/jobs/publisherTokenExpiryJob.ts` يوميًا 09:00 الرياض على القائد → `publisherTokenExpiryAlertsService`: تنبيه في `notifications_inbox` (نوع `publisher_token_expiry`) لمن أصدر التوكن (برابط الصفحة) ولصاحب الحساب (بلا رابط) عند 14 يومًا ثم 3 أيام. منع التكرار عبر `activity_logs` (`publisher_token_expiry_alert` + `new_value.stage`). توكن عمره ≤14 يومًا يأخذ تنبيه 3 أيام فقط. بلا SQL.


## إصلاحات صيد الأخطاء — 2026-10-09
- **مطابقة الجوال:** `phoneMatchSql` يطابق أرقام E.164 كاملة عبر `phoneMatchDigits`؛ الصيغ المحلية (`5XXXXXXXX`/`05XXXXXXXX`) مقبولة لأرقام `+966` فقط. مطابقة آخر 9 أرقام لأي رقم كانت تُدخل رقمًا أجنبيًا بنفس النهاية إلى حساب سعودي.
- **سجل النشاط:** `logActivity` يحذف `passwordHash` و`twoFactorSecret` و`twoFactorBackupCodes` (وصيغها snake_case) من oldValue/newValue/metadata قبل الحفظ، ومسارات `/api/admin/activity-logs*` و`/api/profile/activity` تحذفها عند القراءة أيضًا لأن الصفوف القديمة ما زالت تحملها. مسح الصفوف القديمة تصحيح بيانات منفصل يحتاج اعتمادًا.
- **OAuth على الويب و2FA:** استراتيجيتا Google/Apple تمرران `twoFactorEnabled` الحقيقي، والـcallback يعمل بـ`session: false` ثم `createOAuthWebCompletion` (`server/oauthWebCompletion.ts`): حساب 2FA يأخذ `pending2FAUserId` ويُحوّل إلى `/2fa-verify` بلا جلسة، وإلا `req.logIn` ثم الوجهة المعتادة.
- خطأ `TokenError` ذي `code=invalid_grant` من تبادل رمز OAuth المنتهي أو المعاد استخدامه في callback الويب يُعالج بوسيط Express ضيق بعد `passport.authenticate` لمساري Google وApple: يسجّل provider و`code/status` منظّفين فقط ثم يعيد التحويل إلى failure المقرر؛ `invalid_request` و`invalid_client` وبقية الأخطاء تمرّر إلى `next` حتى تبقى أعطال التكامل قابلة للرصد.
- إلغاء المستخدم لتسجيل الدخول عبر Apple يصل من Passport باسم `AuthorizationError` ورمز `user_cancelled_authorize`؛ يعامله الوسيط كفشل متوقع ويعيد التحويل إلى صفحة الدخول دون تسجيل وصف المزوّد. أي رمز Authorization آخر يبقى خطأً قابلاً للرصد ويمر إلى `next`.
- **CSRF:** أُزيلت البادئات `/api/native-ads/` و`/api/muqtarab/topics/` و`/api/whatsapp/`. المستثنى الآن: نبضات الإعلانات (impression/click) ومسار المعلن العام (submit/upload/my-ads budget) وعدّاد مشاهدة موضوع مقترب كـregex مثبت، وwebhook وstatus-callback لـTwilio كمسارين محددين. إنشاء الإعلانات وتعديلها وتعليقات المواضيع ومسارات واتساب الإدارية محمية.
- **تغيير الدور:** `storage.updateUserRole` يمر عبر `setUserSingleRole` (`services/userRoleSync.ts`): تحديث `users.role` واستبدال صفوف `user_roles` في معاملة واحدة. الإضافة وحدها كانت تُبقي صف `admin` القديم بعد التخفيض.

## قراءات التطبيقات في وسيط API — 2026-10-22 (محدّث 2026-10-23)
- `server/routes/publicEdgeCacheHooks.ts` يُركَّب قبل كل المسارات ويضع `X-Sabq-Public-Cache: 1` و`public, max-age=0, s-maxage` لقراءات عامة يكثر طلبها من التطبيقات والويب: `/api/v1/homepage` و`/api/v1/news/paginated` و`/api/v1/live` و`/api/v1/articles` (15ث)، و`/api/v1/sections` و`/api/sports/competitions` (300ث)، و`/api/v1/trending` و`/api/homepage` و`/api/categories` و`/api/opinion` و`opinion/related/category` و`/api/stories` و`muqtarab/topics/featured` و`economy/snapshot` (60ث)، و`/api/sports/today` و`/api/rsl/hero` (60ث، ومعالجاهما يضعان مدتهما: 5ث أثناء المباراة، وno-store مع `resilient=1`؛ مفتاح `sports/today` يحمل لغة الرد). القائمة نفسها في `NEW_PUBLIC_API_CACHE_ROUTES`، مع رفع سقف حجم الرد المسموح بتخزينه (`NEW_PUBLIC_API_MAX_BODY_BYTES`) إلى 4 MiB كشبكة أمان.
- تقبل طبقتا Pages ووسيط API ترويسة `Vary: Accept-Language` لقائمة المسابقات. يحمل المفتاح الاستعلام الكامل وOrigin وفئة لغة الترويسة (الإنجليزية أو الافتراضية العربية). يُقيّم الأصل الطلب الشرطي وتُمرّر استجابة 304 بلا تخزين. صلاحية المتصفح من max-age الأصل، وصلاحية المشاركة بحد 300ث؛ تطرح كل طبقة العمر المنقضي قبل تمرير المدتين.
- لا علامة لطلب يحمل Authorization أو x-session-id أو كوكي الجلسة، ولا لطلب طازج (no-cache، `_nc`، `_t`، `refresh`)، فيبقى عقد `freshWindowCache` بعد العاجل. المعالج يستطيع استبدال Cache-Control (no-store عند الخطأ) فيمتنع الحفظ. الحارس: `publicEdgeCacheHooks.test.ts`.
- صوت «استمع» `/api/articles/:slug/summary-audio` يمر بوحدة مستقلة `cloudflare-worker/public-audio-edge-cache.js` لأن تطبيق iOS ينزّله من `api.sabq.org` في كل تشغيل. السياسة على الحافة (الأصل يبقى `private, no-store`): GET مجهول فقط بلا Authorization ولا x-session-id ولا كوكي `connect.sid` (نفس فحص `needsSession`)، ولا no-cache ولا `_nc`/`_t`. يُحفظ 600ث فقط رد 200 من نوع `audio/*` بطول `Content-Length` مطابق للمتن، بلا Set-Cookie ولا ضغط، وحتى 6 MiB، ويحمل `X-Sabq-Article-Published: 1` من `unpublishedArticleGuard`؛ غير ذلك يمر كما هو، والنقل المقطوع يرد 502. المفتاح الاستعلام كاملًا مرتبًا مع Origin. الإصابة تعيد المقطع كاملًا 200 كما يفعل الأصل (بلا Range). جلب الأصل يبقى بلا مهلة كلية لأن التوليد الأول قد يطول. الحارس: `apiOriginWorkerAudio.test.ts`.
- فيديو X `/api/video/stream/:tweetId` (2026-10-24) يمر بوحدة `cloudflare-worker/video-edge-cache.js` في الوسيط وفي Pages معًا، لأن تغريدة واحدة منتشرة كانت 35–50% من استهلاك Render في الساعة. كل نقطة حافة تجلب الملف كاملًا من الأصل مرة واحدة في الخلفية، بلا Range ولا كوكي، وتحفظه يومًا. ثم تخدم كل طلب Range من النسخة (`cache.match` يرد 206). لا ينتظر أي مشاهد: أثناء الجلب يُمرَّر الطلب إلى الأصل كما كان. يُحفظ فقط رد 200 من نوع `video/*` بطول `Content-Length` صريح، بلا Set-Cookie ولا ضغط، وحتى 64 MiB. وبعد الحفظ يُتحقق من وجود النسخة؛ أي فشل يوقف إعادة المحاولة لهذا الفيديو 10 دقائق في المعزول نفسه، حتى لا يُسحب الملف كاملًا مع كل طلب. HEAD والمعرّف غير الرقمي يمران كما هما. المفتاح يحمل Origin. الحارس: `videoEdgeCache.test.ts`.
- مفاتيح كاش الوسيط (القراءات والصوت) على `api.sabq.org` نفسه. قواعد كاش منطقة `sabq.org` تنطبق على مفاتيح Cache API أيضًا. أي قاعدة `cache:false` تطابق المفتاح تجعل الحفظ والقراءة بلا أثر، ودون أي خطأ. هذا ما عطّل كاش الوسيط كليًا حتى 2026-10-22:
  - `bypass-cache-for-html` تطابق كل مسار بلا امتداد ثابت.
  - `Bypass API Cache` و`/api/articles/` تطابقان مسارات `/api/`.

  ثُبت ذلك بالفحص أدناه في 09:24Z: بعد استثناء `api.sabq.org` من القاعدة الأولى وجد كل طلب ما حفظه سابقه، وعاد الفشل فور إعادتها.
- لذلك تستثني القواعد الثلاث `http.host "api.sabq.org"`. هذا تغيير في لوحة Cloudflare لا في المستودع، والشرط مذكور في رأس `cloudflare-worker/wrangler.api.toml`. ولا أثر للاستثناء على غير ذلك، لأن كل طلبات `api.sabq.org` تمر بالـWorker، وهو يجلب من `onrender.com` مباشرة.
- نقلُ المفاتيح إلى `sabq.org` في #1957 أبقاها تحت القاعدة، فأُلغي مع `edge-cache-zone-key.js`. وقد استُبعد قبل ذلك placement ومهلة الحفظ.
- **المدة عبر الطبقتين:** Pages يشغّل وحدة القراءات نفسها، وعند فواته يطلب `api.sabq.org`، وقد يجيبه الـWorker من كاشه. لذلك تحمل الإصابة المدة المتبقية فقط في `Cache-Control` و`CDN-Cache-Control`، محسوبة من `Age` أو من `X-Sabq-Edge-Stored-At` الذي يُختم عند الحفظ، ولا تُمرَّر `Age`. فلا تبقى الرئيسية عند Pages أكثر من 15ث من لحظة جلبها من الأصل. الحارس: `publicApiBurstLayers.test.ts`.
- **الفحص:** `GET https://api.sabq.org/__sabq/edge-cache-probe` (`cloudflare-worker/edge-cache-probe.js`) يحفظ مدخلًا تجريبيًا ثابتًا في `caches.default` وفي كاش مسمّى، ثم يقرؤه فورًا. ويعرض:
  - ما تركه طلب الفحص السابق.
  - وجود مدخل `/api/themes/active` الحقيقي.
  - مكان التشغيل (`colo` و`placement`).

  إن جاءت `previous` و`afterPut` فارغتين، فقاعدة كاش في المنطقة تطابق `api.sabq.org` من جديد. الفحص لا يصل للأصل ولا يُحفظ ردّه. الحارس: `edgeCacheProbe.test.ts`.

## شاشات إدارة المستخدمين والأدوار — 2026-11-10
- **الواجهة:** `/dashboard/users` (المنسوبون والقرّاء في شاشة واحدة)، `/dashboard/users/:id` (ملف المستخدم)، `/dashboard/roles`. الشاشات القديمة باقية مؤقتًا على `/dashboard/users-legacy` و`/dashboard/staff-legacy` و`/dashboard/roles-legacy`.
- **الخادم:** `server/routes/userAdmin.ts` → `server/services/userAdminService.ts`، أساس `/api/admin/user-admin`. المنطق الصافي في `shared/userAdmin.ts`: `resolveUserPermissions` يعيد تركيب حساب `rbac.ts` من اللبنات نفسها، و`PERMISSION_TRACKS` يرتب الصلاحيات خطواتٍ في مسار الخبر. أي تعديل في `loadEffectivePermData`/`getUserPermissionData` يجب أن ينعكس في `resolveUserPermissions`؛ `tests/unit/userAdmin.test.ts` يثبّت التكافؤ.
- **الحفظ ذري:** `PATCH /users/:id` يكتب البيانات والأدوار والاستثناءات والحالة في معاملة واحدة تحت `pg_advisory_xact_lock`، مع `expectedVersion` (بصمة الملف) → 409 `STALE_VERSION`. الأدوار تُزامن `users.role` عبر `primaryRoleKey(mergeRoleSignals(...))`. الاستثناءات المرسلة تستبدل استثناءات خطوات المسار فقط؛ غيرها يبقى.
- **الحراسات (في الخدمة، لا في الواجهة):** لا تعديل على النفس؛ حساب مدير النظام لا يعدّله إلا مدير نظام؛ الحساب الإداري لا يعدّله من لا سلطة إسناد له؛ لا إسناد جديد لدور مغلق/معطّل/مؤرشف؛ «منح» على خطوة يحجبها `ROLE_PERMISSION_DENY_MAP` يُرفض (400 `LOCKED_STEP`)؛ آخر حساب إداري نشط لا يُخفَّض ولا يُعلَّق (409 `LAST_ADMIN`، دفاع إضافي لأن قاعدة النفس والرتبة تمنعه عادةً). التعليق والحظر يُنهيان الجلسات (`invalidateAllUserSessions`).
- **حالة الدور** (`roles.status`، هجرة `migrations/20261110_roles_status.sql`): `active` | `closed` (لا يُسند لجديد، يعمل لحامليه) | `disabled` (يتوقف عند حامليه ويبقى الإسناد) | `archived` (مثل المعطّل ويُخفى). أدوار الإدارة العليا لا تتغير حالتها. `server/services/roleStatusCache.ts` يقرأ الأدوار المعطّلة (كاش 30 ثانية) ويعامل غياب العمود (42703) كأن كل الأدوار مفعّلة. **الهجرة شرط قبل نشر الكود:** Drizzle يذكر العمود في كل `select().from(roles)`/`insert(roles)` (seedRBAC، `userRoleSync`، اعتماد الكتّاب)، فتفشل بدونه. الحذف النهائي فقط لدور لم يُسند قط ولا أثر له في `activity_logs`.
- **حدود معروفة:** التعطيل يسري على كل بوابة تمر عبر `rbac.ts` (`requirePermission`/`requireRole`/`userHasPermission`) وعلى `/api/auth/user`. نحو 60 فحصًا يقارن `req.user.role` أو `user.role` نصًا (مثل `opinionTickets.ts`، `abTests.ts`، `wallet.ts`، `publishFirst.ts`) ونحو 15 ملفًا يقرأ `user_roles` مباشرة لا تعرف التعطيل، فيبقى الدور المعطّل نافذًا فيها. الإيقاف التام لمستخدم = تعليق الحساب أو سحب الدور منه.
- **تعديل البيانات الأساسية** يمر بحارس الرتبة نفسه، والجوال يمر بـ `assertPhoneAvailable` ويُسقط `phoneVerified` عند تغييره (تغيير جوال حساب أعلى رتبة كان يفتح الدخول إليه برمز الجوال).
- **كاش الصلاحيات** `rbac:<id>` صار 30 ثانية بدل 5 دقائق، فتغيير على نسخة خادم أخرى يسري خلال نصف دقيقة.
- **المسارات القديمة** (`/api/dashboard/users/*`، `PATCH/DELETE /api/admin/users/:id`، `/roles`) تمر عبر `server/middleware/legacyUserActionGuard.ts`: الحراسات نفسها قبل المعالج، وبعد النجاح إبطال الكاش وإنهاء الجلسات والتسجيل في سجل التدقيق لما لم يكن يُسجَّل.

### مشرف مكتب مُعين

الدور البشري `service_desk_supervisor` بصلاحية واحدة `service_desk.review` يتيح قرارات المكتب العادية فقط. لا يظهر ضمن أدوار البوتات ولا يُسند تلقائيًا. يُحصر حسم التصعيد في الإدارة. لا تشمل المراجعة اعتماد المصادر أو النشر. انظر [عقد المكتب](../mawaeed/SYSTEM.md).
