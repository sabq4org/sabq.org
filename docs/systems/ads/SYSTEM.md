# نظام الإعلانات (`ads`)

> آخر مراجعة: 2026-12-21 | المالك: monetization

## الغرض
إعلانات عادية ومدمجة، بوابة معلنين، مدفوعات، وتحليلات حملات.

## الحدود
- **داخل النطاق:** `ads-routes`, `nativeAds`, `advertiser*`, لوحات الإعلانات.
- **خارج النطاق:** ولاء القرّاء واشتراكات أخرى.

## نقاط الدخول
| الطبقة | المسار |
|--------|--------|
| Backend | `server/ads-routes.ts`, `server/routes/nativeAds.ts`, `advertiser*` |
| Backend («إعلانات سبق») | `server/routes/sabqAds.ts`, `server/services/sabqAdsService.ts`, `sabqAdsAutofill.ts`, `sabqAdsNotify.ts`, `server/jobs/sabqAdsWeeklyReportJob.ts`, منطق مشترك `shared/sabqAds.ts` |
| Web | `/dashboard/ads` = `client/src/pages/dashboard/SabqAdsPage.tsx` (الجديدة)، `/ads-report/:token` = `AdsReportPage.tsx`، أماكن العرض `components/SabqAdSlot.tsx` + `NativeAdsSection.tsx`، قياس `lib/sabqAdsTracking.ts`. القديمة: `client/src/pages/dashboard/ads/`, `NativeAdsManagement` |

## عقود مهمة / Gotchas
- **DMS العلوي وCLS:** `useDmsTopAdsEnabled` يعكس حالة الإطفاء على `html[data-sabq-top-ads-disabled]` قبل الرسم. `dms-top-ads.css` يخفي `#Leaderboard` وحاويته المعروفة حتى لو أعاد GTM إنشاءها خارج React وحقن `display:block!important`. الحذف الدوري وحده كان يترك 100px+ ظاهرة مؤقتاً ثم يسحبها (نزول/صعود المحتوى). القاعدة لا تشمل MPU، ولا تمنع الإعلان العلوي عند تفعيله؛ يبقى سلوك تفعيل الاحتياط عند فشل جلب الإعداد كما هو. حالة الجذر تبقى بين انتقالات الصفحات حتى يحسم المستهلك التالي الإعداد.
- **ارتفاع الليدربورد الثابت والجوال (2026-09-28):** بطلب DMS بعد خلل مقاسات Google، الفتحة تظهر على الجوال وسطح المكتب معاً بارتفاع ثابت: 100px للجوال و250px من 768px فأعلى، مع `overflow: hidden` حتى لا يدفع إعلان بمقاس خاطئ (مثل 300×600) الصفحة. DMS يوسّط الإعلانات المعتمدة عمودياً (320×50، 728×90، 970×90). القاعدة في `dms-top-ads.css` تستهدف `#Leaderboard` حتى بعد أن يغرسه سكربت السكين تحت هيدر الموقع، وتستهدف أيضاً الحاوية بلا id أثناء انتظار الإعداد لتُحجز المساحة من أول رسمة. المقابل المعروف: الارتفاع الثابت يمنع الإعلانات القابلة للتمدد (expandable/pushdown). على `/news` و`/category` (`.news-listing-page` و`.category-listing-page`) تُطوى النسخة المغروسة الفارغة (بلا iframe) حتى لا يبقى فراغ فوق رأس الصفحة. MPU العلوي للجوال لا يتأثر.
- صلاحيات المعلن منفصلة عن طاقم التحرير. مسارا `GET /api/advertiser-payments/verify/:transactionId` و`/transaction/:transactionId` يتطلبان جلسة المعلن المالك، وتسوية المعاملة في `/verify` و`/webhook` تتم ذريًا داخل معاملة قاعدة بيانات واحدة بشرط `status = 'pending'` ومطابقة المبلغ والعملة من Tap.
- حارسا لوحة الإعلانات `requireAdvertiser` و`requireAdmin` يعيدان `401` إذا لم يثبت Passport الدالة `req.isAuthenticated` على الطلب. هذا متوقع للقراءات المجهولة التي يتجاوز فيها `setupAuth` تحميل الجلسة؛ لا يجوز استدعاء الدالة بلا تحقق، ولا إضافة كلفة جلسة إلى مسارات الإعلانات العامة لمعالجة ذلك.
- إعادة ضبط يومية للـ native ads عبر job مخصّص.
- **`GET /api/ads/slots/active`:** يعتمد على placements النشطة + (اختياري) مشاهدات `impressions` لآخر 24 ساعة. جدول `impressions` يجب أن يطابق `schema.ts` (`slot_id varchar` → `inventory_slots.id`). إن أُعيد إنشاؤه بـ `INTEGER` يفشل الـ join (`integer = character varying`) ويملأ لوق Railway. المسار يتخطى `recentlyFilled` عند فشل المخطط ويخدم من placements فقط. إصلاح DB: [`scripts/sql/fix-impressions-schema-2026-07-25.sql`](../../../scripts/sql/fix-impressions-schema-2026-07-25.sql).

## «إعلانات سبق» الموحدة — 2026-12-13
النموذج المعتمد: https://claude.ai/artifact/8Rc7w4GAdfzCZBtphdkWxm. البوت «لافت» (Zest، `SABQ_ADS_BOT`).
- **مصدر واحد:** الإعلانات في `native_ads` (أعمدة جديدة: `ad_kind` native|banner، `placement`، `goal_impressions`، `viewable_impressions`، `report_token`، `reviewed_by/at`). طلبات `/advertise` (`POST /api/native-ads/submit`) تدخل طابور «طلبات المعلنين» نفسه وتنبّه الإدارة (الصندوق + دفع الديسك `adminAlerts`). الدفع المكتمل يضيف ظهور الباقة إلى `goal_impressions` وينبّه الإدارة.
- **الأماكن:** محتوى مدفوع = `article_bottom` | `home_feed`؛ بنر = `article_side` | `home_top`. الويب العربي فقط (لا تطبيقات ولا EN/UR في هذه المرحلة).
- **العدّ الحقيقي:** `sabq_ad_events` بفهرس فريد (إعلان، نوع، بصمة زائر يومية، يوم الرياض). البصمة = sha256(SESSION_SECRET|IP|UA|يوم)، ولا يُخزَّن IP. `viewable` = نصف الإعلان ثانية متصلة (IntersectionObserver). العداد في `native_ads` يزيد فقط عند أول تسجيل. البوتات تُسجَّل `bot` ولا تُعدّ. «قرّاء مختلفون» في التقرير = بصمات يومية مختلفة (تقدير متحفظ).
- **العرض:** `GET /api/sabq-ads/serve` يختار بالأولوية الموزونة من الإعلانات العاملة (بدأ، لم ينتهِ، لم يبلغ هدفه، غير موقوف)، `public, s-maxage=60`.
- **الأمان:** `POST /api/sabq-ads/event` معفى من CSRF (anchored regex) ومن حدود الكتابة العامة، وله حدّ 900/15 دقيقة لكل IP. «املأ من الرابط» يقرأ og فقط (بلا ذكاء اصطناعي)، http/https على 80/443، يرفض العناوين الداخلية عند الاتصال نفسه (lookup مخصص ضد إعادة ربط DNS)، 5 ثوانٍ، 1MB، 3 تحويلات. لوحة `/api/sabq-ads/*` لأدوار admin/editor/superadmin/chief_editor (نفس صلاحية المحتوى المدفوع القديم).
- **تقرير المعلن:** رابط سري `/ads-report/:token` (noindex على الخادم والحافة، `private, no-store`)، وبريد كل أحد 9:00 الرياض على القائد فقط. قرار القبول/الرفض يرسل بريدًا للمعلن مع السبب أو رابط التقرير.
- **SQL الإنتاج:** `migrations/20261213_sabq_ads_unified.sql` قبل الدمج (أعمدة + جدول + GRANT). الصفحات القديمة تبقى للرجوع تحت «الإعلانات القديمة».

## «أعلن معنا» الجديدة — 2026-12-13
النموذج المعتمد: https://claude.ai/artifact/Mwj2XxgXL9tGu5xyEPW8SR. صفحة واحدة بثلاث خطوات بلا حساب ولا كلمة مرور.
- **الواجهة:** `client/src/pages/AdvertiserLanding.tsx` (`/advertise`، و`/advertise/create` تفتح على خطوة «جهّز إعلانك»)، و`AdvertiseDonePage.tsx` (`/advertise/done?order=<report_token>`، noindex)، والأنماط في `components/sabq-ads/AdvertiseUi.tsx`. حُذفت `AdvertiserCreate.tsx`. الدخول واللوحة أُعيد بناؤهما (القسم التالي).
- **الخادم:** `server/routes/sabqAdsPublic.ts` + `server/services/sabqAdsOrders.ts`: `GET /api/sabq-ads/public/packages` (مع الضريبة)، `POST …/public/autofill` (20/15د لكل IP)، `POST …/public/order` (8/15د لكل IP، معفى من CSRF، حقل `website` مخفي للروبوتات)، `GET …/public/order/:token`.
- **التدفق:** الطلب ينشئ (أو يربط بالبريد) `advertiser_profiles` بكلمة مرور عشوائية، وإعلانًا بحالة `pending_payment`، ومعاملة `pending` بسعر الباقة + 15%، ثم رابط Tap (`src_all`). `settleAdvertiserTransaction` (مُصدّرة) تنقل `pending_payment` → `pending_approval` وتضيف ظهور الباقة إلى الهدف وترسل للمعلن رابط التقرير. صفحة ما بعد الدفع تسأل Tap إن تأخر الإشعار.
- **الرفض بعد الدفع:** الإعادة **يدوية** من لوحة Tap؛ `notifyRefundNeeded` ينبه الإدارة بالمبلغ، ورسالة الرفض للمعلن تذكر الإعادة. `pending_payment` لا يظهر للمحرر (`displayStatus` = draft) ولا للقراء.

## حساب المعلن الجديد (الدخول والتسجيل واللوحة) — 2026-12-13
- النموذج المعتمد: https://claude.ai/artifact/5UC7wY18GGGWfXK5qzSxAU. لا تغيير في قاعدة البيانات.
- الدخول (`/advertise/login`): البريد ثم رمز من 6 أرقام بالبريد (`server/services/advertiserLoginCode.ts`، Redis/ذاكرة، 10 دقائق، 5 محاولات، رسالة كل 60 ثانية و5 كل 15 دقيقة، رد واحد للبريد المسجل وغير المسجل). كلمة المرور القديمة رابط ثانوي فقط. المسارات `POST /api/advertiser/login-code/send|verify` في `server/routes/advertiserPortal.ts`؛ الرمز الخاطئ 400 لا 401 (401 يفتح «انتهت الجلسة» العامة في الواجهة).
- `/advertise/register` لم يعد نموذج تسجيل: يأخذ الرابط ويفتح `/advertise/create?url=` فيقرؤه «لافت» (الحساب يُنشأ مع أول طلب في `createOrder`).
- اللوحة (`/advertise/dashboard`، `GET /api/advertiser/portal`، `advertiserPortalService.ts`): ظهور فعلي ونقرات، آخر 7 أيام من `sabq_ad_events`، مقارنة نقرات الأسبوع بما قبله، بطاقة لكل إعلان (حالة `orderStatusOf`)، «جدّده بنقرة» و«عدّله وأرسله» يملآن مسودة «أعلن معنا» (`client/src/lib/advertiseDraft.ts`) ويفتحان التجهيز (طلب ودفع جديدان). الطلب غير المدفوع لا يظهر.
- إيقاف المعلن: `status=paused` + `rejection_reason='advertiser_paused'` (`ADVERTISER_PAUSE_MARK`)؛ يستأنف ما أوقفه هو فقط، واستئناف فريق سبق يمسح العلامة. لوحة سبق تعرض «أوقفه المعلن».
- الإيصالات (`/advertise/dashboard/receipts(/:id)`): من `advertiser_transactions` (deposit مكتمل)، المبلغ قبل الضريبة والضريبة من metadata وقت الدفع. إيصال دفع قابل للطباعة، ليس فاتورة ضريبية إلكترونية (تحتاج رقم سبق الضريبي والربط مع «فاتورة»). الإعلان المرفوض = «تُعاد» (الإعادة يدوية عبر Tap).
- أُزيلت من اللوحة: المحفظة وشراء الباقة والميزانية اليومية (مسارات `advertiser-payments` القديمة باقية بلا واجهة).

## الطلب بالتحويل البنكي (بدون دفع إلكتروني) — 2026-12-13
- طريقة الدفع من `system_settings` المفتاح `sabq_ads_payment` ({tapEnabled, bank, alertEmail}). الطريقة الفعلية `tap` فقط إذا فُعّلت وكان `TAP_SECRET_KEY` مضبوطًا؛ غير ذلك `bank`. غياب الصف = تحويل بنكي.
- طلب التحويل: الإعلان يبقى `pending_payment` وحركة الإيداع `pending` مع `metadata.method = "bank"`. المرحلة من الـmetadata: جديد / أُرسلت البيانات (`transferSentAt`) / وصل إيصال (`receiptAt`).
- اللوحة: تبويب «بانتظار السداد» (`GET /api/sabq-ads/awaiting`) يجمع المحاولات المكررة لنفس المعلن والرابط والموضع، إرسال بيانات الحساب بالبريد أو نسخها لواتساب، تأكيد الدفع يدويًا (مبلغ/تاريخ/مرجع) ثم المراجعة أو الاعتماد مباشرة، إلغاء الطلب (`cancelled`). تبويب «إعدادات الدفع» للمدير فقط مع فحص IBAN السعودي.
- تأكيد الدفع يغلق الطلبات المكررة (`cancelled`, reason `duplicate_attempt`) ويضيف الرصيد ويرفع الميزانية والهدف.
- الإيصال: `POST /api/sabq-ads/public/order/:token/receipt` (معفى من CSRF، 10 كل 15 دقيقة، PDF أو صورة يعاد ترميزها) في التخزين الخاص `sabq-ads-receipts/`؛ الموظف يفتحه برابط موقّع 5 دقائق.
- الكود: `shared/sabqAdsTransfer.ts`، `server/services/sabqAdsTransfer.ts`، `client/src/components/sabq-ads/TransferTabs.tsx`. لا يحتاج SQL.

## بيانات الفاتورة الضريبية في الطلب — 2026-12-13
- خطوة «لمن الفاتورة؟» في `/advertise`: منشأة مسجلة في الضريبة (الاسم النظامي، رقم ضريبي 15 رقمًا يبدأ وينتهي بـ 3، العنوان الوطني 6 حقول، ومرفقان إلزاميان: الشهادة الضريبية ووثيقة العنوان الوطني) أو فرد/غير مسجلة (فاتورة مبسطة، لا شيء مطلوب). النسخ القديمة من الصفحة بلا الحقل = مبسطة.
- الرفع: `POST /api/sabq-ads/public/invoice-doc` (معفى من CSRF، 20 كل 15 دقيقة، PDF أو صورة يعاد ترميزها) في التخزين الخاص `sabq-ads-invoice-docs/`. كل معرّف مرفوع يُسجل في Redis يومين، والطلب يرفض معرّفًا لم يُرفع فعلًا.
- الحفظ: نسخة في `metadata.invoice` لحركة الإيداع (`InvoiceSnapshot`)، وآخر بيانات في أعمدة `advertiser_profiles` (`invoice_type`, `invoice_legal_name`, `vat_number`, `national_address`, `vat_certificate_key`, `national_address_doc_key`, `invoice_info_updated_at`) عبر `migrations/20261213_advertiser_invoice_info.sql`.
- المعلن المسجل دخوله: `GET /api/sabq-ads/public/invoice-saved` يملأ الخطوة، ويُعاد استخدام ملفاته المحفوظة فقط إن جاء الطلب من صفحة سبق (Origin) وبالجلسة نفسها. في حسابه بطاقة «بيانات الفاتورة» (`GET/PUT /api/advertiser/portal/invoice`).
- الفريق: شارة نوع الفاتورة في «بانتظار السداد»، ونافذة «بيانات الفاتورة» (أيضًا في «طلبات المعلنين») من `GET /api/sabq-ads/ads/:id/invoice`، والملفات برابط موقّع 5 دقائق من `GET /api/sabq-ads/ads/:id/invoice-doc/vat|address`.
- إصدار الفاتورة الضريبية نفسها (ZATCA) خارج النظام بعد؛ الإيصال في حساب المعلن ما زال إيصال دفع.

## أسفل الخبر فقط — 2026-12-14
- قرار المالك: «إعلانات سبق» تظهر في بطاقات أسفل الخبر فقط؛ بقية أماكن الموقع حصرية لشركة DMS. النموذج المعتمد: https://claude.ai/artifact/TW55UyXWvZrFt5Wmd5Cty4
- `SELF_SERVE_PLACEMENT = "article_bottom"`، و`serveAds` يعيد قائمة فارغة لأي مكان آخر. أُزيلت `SabqAdSlot` من الرئيسية (home_top, home_feed) وجانب الخبر (article_side). نموذج «إعلان جديد» في اللوحة مثبت على أسفل الخبر.
- `/advertise`: لا اختيار للمكان؛ يختار المعلن الميزانية (الباقات من `advertiser_packages`: 200 = 30 ألف ظهور، 500 = 100 ألف، 1000 = 300 ألف) وموعد البدء (`startDay` YYYY-MM-DD بالرياض، حتى 60 يومًا؛ `parseStartDay`). تأكيد السداد يضع `startDate = GREATEST(now(), startDate)`.
- الفاتورة الضريبية ومرفقاتها إلزامية لكل طلب: الخادم يرفض `type: "simplified"` في `/api/sabq-ads/public/order`، والواجهة تخفي خيار «فرد» (`InvoiceFields requireTax`).
- لوحة المعلن تعرض يوم البدء ونسبة النقر وما صُرف وتكلفة النقرة الفعلية (`spentHalalas`, `costPerClickHalalas`: المدفوع قبل الضريبة × نسبة ما ظهر من الهدف).
- البيانات القائمة: `/mnt/project-files/ads-study/05-native-only-packages.sql` (ينفذه المالك): ينقل الإعلانات الحية أو المعلقة إلى أسفل الخبر، يطفئ الباقات القديمة ويضيف الجديدة، ويعطي الطلبات غير المسددة ظهور الباقة الجديدة بنفس سعرها.

## الأسعار بعد التسجيل — 2026-12-15
- قرار المالك: لا أسعار ولا باقات للعامة. النموذج المعتمد: https://claude.ai/artifact/Vg7MxG5tLgWsY44Va1oUYH
- `/advertise` يعرض الخدمة وصندوقًا مقفلًا «سجّل لترى الباقات». التسجيل في `/advertise/register` (الاسم، المنشأة، الجوال، البريد) ثم رمز 6 أرقام بالبريد: `POST /api/advertiser/signup-code/send` ثم `POST /api/advertiser/login-code/verify` الذي ينشئ حساب المعلن موثقًا عند صحة الرمز فقط (`sendAdvertiserSignupCode`, `createVerifiedAdvertiser`). البريد الموجود يتلقى رمز دخول عاديًا، والحساب الموقوف لا يتلقى شيئًا، والرد واحد في كل الحالات.
- بعد التأكيد ينتقل المعلن إلى `/advertise/packages` (خطوة «pick» في `AdvertiserLanding.tsx`) ثم يكمل البناء والطلب.
- قفل الخادم: `GET /api/sabq-ads/public/packages` و`POST /api/sabq-ads/public/order` يردان 403 `{locked:true}` بلا جلسة معلن، والطلب يأخذ بريد الحساب لا البريد المرسل. الباقات `private, no-store`. والمساران القديمان `/api/advertiser-payments/public-packages` و`/packages` مقفلان بالطريقة نفسها.
- وصف الزواحف لـ `/advertise` في `edgeMeta.ts` بلا أسعار ولا أسماء باقات؛ `/advertise/packages` ضمن مسارات noindex.

## «محاسب سبق»: عرض السعر والفاتورة من نظام المحاسبة — 2026-12-14
- بوت خارجي (Grok، مربوط بنظام المالك ووافق/الزكاة) يدخل من موصل MCP بتوكن `botpub_`. النموذج المعتمد: https://claude.ai/artifact/62DQJLF7SwQHqAcQscsgwp
- جدول جديد `sabq_ad_accounting_docs` (`migrations/20261214_sabq_ad_accounting_docs.sql`، ينفذه المالك قبل الدمج). المستند: quote | invoice، status ready | sent | void، PDF في التخزين الخاص `sabq-ads-accounting/<adId>/`.
- الإعداد `system_settings.sabq_ads_accounting` (`shared/sabqAdsAccounting.ts`): البوت المختار، بريد التنبيه، الويب هوك (https فقط) ومفتاحه `whsec_` (لا يخرج من الخادم إلا مرة عند إنشائه)، ومفتاحا الإرسال التلقائي (مغلقان افتراضيًا).
- اختيار البوت يمنحه في سياسة الموصل 3 عمليات فقط (`ACCOUNTANT_READ_OPS`/`WRITE_OPS` عبر `grantBotOperations`)، والمسارات نفسها تتحقق أن `req.user` هو البوت المختار (`requireAccountant`)، لا الأدوار. لا تعطِ البوت دور محرر: مسارات `/api/sabq-ads` القديمة للفريق تقرأ بيانات الفاتورة بالأدوار.
- منذ 2026-12-21 يمنحه أيضًا 3 عمليات لـ«متجر الناشرين» (`/api/publisher-store/accounting/*`، انظر `docs/systems/editorial/SYSTEM.md` صف «متجر الناشرين»). `notifyAccountantBot` في `server/services/sabqAdsAccounting.ts` يرسل تنبيه المتجر بالبريد والويب هوك نفسيهما، والإرسال التلقائي للإعلانات لا ينطبق على المتجر (مستند المتجر يظهر للناشر فور رفعه).
- البوت: `GET /api/sabq-ads/accounting/queue`، `GET .../orders/:id` (بيانات الفاتورة + روابط الملفين 10 دقائق)، `POST .../orders/:id/documents` (عرض سعر قبل السداد، فاتورة بعده بمبلغ المسدد ±1 ريال).
- الفريق: `GET .../board`، `GET .../docs/:id/file`، `POST .../docs/:id/send` (حساس في MCP: كلمة send)، `POST .../orders/:id/renotify`. الإدارة: `GET/PUT .../settings`، `POST .../webhook-key`، `POST .../webhook-test`.
- المعلن: `GET /api/advertiser/portal/documents(/:id/file)` و`GET /api/sabq-ads/public/order/:token/documents/:id` (المرسل فقط).
- التنبيه (`notifyAccounting`): order.created (طلب «أعلن معنا»)، payment.confirmed (تأكيد السداد اليدوي أو Tap)، order.cancelled، document.sent. بريد للبوت + POST موقّع: `x-sabq-signature: t=<s>,v1=hex(hmac_sha256(key, "<t>.<body>"))`. بلا بيانات شخصية في الحمولة.
- الواجهة: `client/src/components/sabq-ads/AccountingUi.tsx` داخل «بانتظار السداد» (قسم «تم السداد» + كتلة عرض السعر في كل طلب) و«إعدادات الدفع».

## صحة وتشغيل
- لوحات تحت `/dashboard/ads*`

## عند التعديل
- [ ] قرأت هذا الملف

## فصل GA4 عن حاوية الإعلانات — 2026-09-13
- Issue #1646: GTM-T5PW84LM مملوك لشركة الإعلانات بتأكيد المستخدم. لا نشر أو تعديل للحاوية ضمن كود المشروع. gtag مستقل بمصدر page_view واحد.
- index.html يحافظ على تأجيل الإعلانات للمحتوى/التفاعل/7 ثوانٍ، ويمنع التحميل الأولي في المضيف/المسار غير المسموح. analytics-ready وحده ليس محفز تحميل. السكربت المحمل سابقًا في SPA يحتاج قواعد الشركة للموافقة والصفحات الحساسة؛ لا ضمان إيقافه من wrapper GA.
- متطلبات الشركة: docs/setup/GOOGLE_TAG_MANAGER_ADS_HANDOFF.md.

## الباقات العامة والقياس

تعرض `/advertise` باقات الظهور النشطة حسب الترتيب. يقرأ `GET /api/advertiser-payments/public-packages` وHTML الأولي من `getPublicAdPackages`، بحد 50 باقة وكاش 60 ثانية. الاستجابة `{ data: [{ nameAr, priceHalalas, impressions, bonusImpressions }] }` بلا حقول داخلية. السعر قبل الضريبة ومجموع الظهور يشمل الهدية مرة واحدة. القراءة لا تُنشئ باقات عند الفراغ. يبقى التحقق من السعر وحالة الباقة عند الشراء في مساره الحالي.

يسجل `advertiser_start` النقر على إنشاء الإعلان من الصفحة العامة. تُقاس المدفوعات من المعاملات المكتملة فقط. انظر [استعلامات القياس](../seo-ssr/COMMERCIAL_METRICS.md).
