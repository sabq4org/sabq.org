# نظام الإعلانات (`ads`)

> آخر مراجعة: 2026-12-12 | المالك: monetization

## الغرض
إعلانات عادية ومدمجة، بوابة معلنين، مدفوعات، وتحليلات حملات.

## الحدود
- **داخل النطاق:** `ads-routes`, `nativeAds`, `advertiser*`, لوحات الإعلانات.
- **خارج النطاق:** ولاء القرّاء واشتراكات أخرى.

## نقاط الدخول
| الطبقة | المسار |
|--------|--------|
| Backend | `server/ads-routes.ts`, `server/routes/nativeAds.ts`, `advertiser*` |
| Web | `client/src/pages/dashboard/ads/`, `NativeAdsManagement`, `AdvertiserDashboard` |

## عقود مهمة / Gotchas
- **DMS العلوي وCLS:** `useDmsTopAdsEnabled` يعكس حالة الإطفاء على `html[data-sabq-top-ads-disabled]` قبل الرسم. `dms-top-ads.css` يخفي `#Leaderboard` وحاويته المعروفة حتى لو أعاد GTM إنشاءها خارج React وحقن `display:block!important`. الحذف الدوري وحده كان يترك 100px+ ظاهرة مؤقتاً ثم يسحبها (نزول/صعود المحتوى). القاعدة لا تشمل MPU، ولا تمنع الإعلان العلوي عند تفعيله؛ يبقى سلوك تفعيل الاحتياط عند فشل جلب الإعداد كما هو. حالة الجذر تبقى بين انتقالات الصفحات حتى يحسم المستهلك التالي الإعداد.
- **ارتفاع الليدربورد الثابت والجوال (2026-09-28):** بطلب DMS بعد خلل مقاسات Google، الفتحة تظهر على الجوال وسطح المكتب معاً بارتفاع ثابت: 100px للجوال و250px من 768px فأعلى، مع `overflow: hidden` حتى لا يدفع إعلان بمقاس خاطئ (مثل 300×600) الصفحة. DMS يوسّط الإعلانات المعتمدة عمودياً (320×50، 728×90، 970×90). القاعدة في `dms-top-ads.css` تستهدف `#Leaderboard` حتى بعد أن يغرسه سكربت السكين تحت هيدر الموقع، وتستهدف أيضاً الحاوية بلا id أثناء انتظار الإعداد لتُحجز المساحة من أول رسمة. المقابل المعروف: الارتفاع الثابت يمنع الإعلانات القابلة للتمدد (expandable/pushdown). على `/news` و`/category` (`.news-listing-page` و`.category-listing-page`) تُطوى النسخة المغروسة الفارغة (بلا iframe) حتى لا يبقى فراغ فوق رأس الصفحة. MPU العلوي للجوال لا يتأثر.
- صلاحيات المعلن منفصلة عن طاقم التحرير. مسارا `GET /api/advertiser-payments/verify/:transactionId` و`/transaction/:transactionId` يتطلبان جلسة المعلن المالك، وتسوية المعاملة في `/verify` و`/webhook` تتم ذريًا داخل معاملة قاعدة بيانات واحدة بشرط `status = 'pending'` ومطابقة المبلغ والعملة من Tap.
- حارسا لوحة الإعلانات `requireAdvertiser` و`requireAdmin` يعيدان `401` إذا لم يثبت Passport الدالة `req.isAuthenticated` على الطلب. هذا متوقع للقراءات المجهولة التي يتجاوز فيها `setupAuth` تحميل الجلسة؛ لا يجوز استدعاء الدالة بلا تحقق، ولا إضافة كلفة جلسة إلى مسارات الإعلانات العامة لمعالجة ذلك.
- إعادة ضبط يومية للـ native ads عبر job مخصّص.
- **`GET /api/ads/slots/active`:** يعتمد على placements النشطة + (اختياري) مشاهدات `impressions` لآخر 24 ساعة. جدول `impressions` يجب أن يطابق `schema.ts` (`slot_id varchar` → `inventory_slots.id`). إن أُعيد إنشاؤه بـ `INTEGER` يفشل الـ join (`integer = character varying`) ويملأ لوق Railway. المسار يتخطى `recentlyFilled` عند فشل المخطط ويخدم من placements فقط. إصلاح DB: [`scripts/sql/fix-impressions-schema-2026-07-25.sql`](../../../scripts/sql/fix-impressions-schema-2026-07-25.sql).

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
