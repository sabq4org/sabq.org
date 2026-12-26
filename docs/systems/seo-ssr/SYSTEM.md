# SEO و SSR (`seo-ssr`)

> آخر مراجعة 2026-12-16 (صور البطاقات والتحميل المسبق) | المالك: platform

## روابط صور البطاقات — 2026-12-16

تضيف `getCacheBustedImageUrl` معامل النسخة إلى الصور المحلية ونطاقات سبق فقط. تستخدم البطاقة والتحميل المسبق رابط الصورة الخارجية كما ورد، لأن إضافة `?v=` إلى بعض صور X ترجع 404. تظل مقاسات Cloudflare Images وR2 متاحة. تُعيد `/api/homepage-lite` غلاف الفيديو في `imageUrl` إذا غابت الصورة الرئيسية لخبر الفيديو.

## صفحات الشخصيات والكيانات · 2026-12-14
- صفحة عامة `/entity/:slug` (`client/src/pages/entity/EntityPage.tsx`) وفهرس `/entities` لكل صف في `smart_entities` حالته `active` وفيه `metadata.page` صالح وفق `entityPageMetaSchema` (`shared/entityPages.ts`). بلا أعمدة جديدة. الكيان بلا `metadata.page` يبقى على الصفحة القديمة `EntityDetail.tsx`.
- الأخبار: عناوين منشورة تطابق `newsTerms` (ILIKE) وتستبعد `excludeWords` (`server/services/entityPagesService.ts`، ذاكرة لكل نسخة 10–60 دقيقة). API: `/api/entity-pages`، `/:slug`، `/:slug/articles`، `/link-rules`؛ خريطة `/sitemap-entities.xml` في فهرس الخرائط.
- الحافة: `edgeMeta` يعطي العنوان والوصف وJSON-LD (`Person`/`Organization`/`City`/`AdministrativeArea` مع `sameAs`)، و`noindex` لكيان بلا أخبار.
- الربط التلقائي: `linkLeaderMentions(html, entityRules)` يربط أول ذكر لكل كيان له أخبار، بحد 5 روابط للخبر، بعد صفحتي القيادة. لا ربط داخل عنوان أو رابط أو اقتباس، ولا عند «نائب» قبل «أمير…»، ولا قرب `linkSkipWords` (مثل الدوري لنادي نيوم أو «الأمريكية» للوزارات). بطاقة تعريف عند المرور على الرابط في الويب. التطبيقات لم تُشمل.
- «صورة الكيان» (2026-12-14): `POST /api/admin/entity-pages/:slug/image` (صلاحية `articles.smart_links`) بجسم `{url | dataBase64+mimeType, sourceName, sourceUrl?}`. الرابط يُجلب بـ`server/utils/publicImageFetch.ts`: https فقط، فحص كل IP عند الاتصال (يمنع العناوين الداخلية وإعادة ربط DNS)، 3 تحويلات بحد أقصى، JPEG/PNG/WebP حتى 8 ميغابايت. `server/services/entityImageService.ts` يحوّلها WebP بضلع أقصى 800 (أقل ضلع 200) ويرفعها بمسار صور الأخبار (purpose `article-entity-image`)، ثم يحدّث `image_url` و`metadata.page.imageCredit {name,url,at}` ويمسح ذاكرة النسخة (النسخة الأخرى تتأخر حتى 10 دقائق). تظهر «الصورة: المصدر» تحت الصورة. في كتالوج موصل البوتات عملية «كتابة» عادية تُمنح لبوت بعينه (مثل صحبة Muse) من صفحة «صلاحيات البوتات».
- «نص صفحة الكيان» (2026-12-14): `PATCH /api/admin/entity-pages/:slug` (صلاحية `articles.smart_links`) بجسم من `{lead, fullTitle, position, sourceName, sourceUrl}` فقط (`sourceUrl` يتطلب `sourceName` معه) (حقل واحد على الأقل). `position` يُحفظ في `metadata.page.role` لأن اسم `role` حقل حساس في موصل البوتات. `server/services/entityTextService.ts` يتحقق: النبذة عربية 40–350 حرفًا بلا وسوم ولا روابط، اللقب والمنصب عربيان، المصدر https. يدمج الحقول المرسلة وحدها في `metadata.page` (jsonb ذري)، ويسجل القيم السابقة في سجل النشاط (`entity_page.text_set`) للرجوع، ويرجع الحقول بعد الحفظ. لا يمس صفحتي `/leaders/*` (ثابتتان في الكود). في الكتالوج عملية «كتابة» باسم «تعديل نبذة الكيان ولقبه ومصدره».
- «روابط الوسوم» (2026-12-15) — **موقوفة منذ 2026-12-16** (`TAG_LINKS_ENABLED = false`: `getTagLinkRuleInputs()` يرجع `[]` دون استعلام، و`tagRules` فارغة دائمًا). السبب: استعلام المرشحين (مسح سنة من `seo.keywords`) تجاوز مهلة 8 ثوانٍ في كل مرة ولم يُحفظ الفشل، فأعيد مع كل طلب (~1,450 مرة/ساعة) وأبطأ `seo-bundle`. شرط الإعادة: استعلام أخف أو حسابه في مهمة خلفية على القائد، وحفظ الفشل مؤقتًا. الوصف الأصلي: بعد الكيانات يربط `linkLeaderMentions(html, entityRules, tagRules)` أول ذكر لكل وسم نشط في جدول `tags` له 5 أخبار منشورة على الأقل خلال سنة (`server/services/tagLinksService.ts`، ذاكرة 10 دقائق) إلى `/keyword/:slug`. يُحسب الخبر بـ`article_tags` أو بمطابقة `seo.keywords` لاسم الوسم أو رابطه. الكيان يغلب الوسم (تُستبعد أسماء الكيانات والقيادة)، والحد 5 روابط للخبر يشمل الكيانات والوسوم معًا. لا ربط بعد «وزارة/هيئة/مركز…» قبل الاسم. `/api/entity-pages/link-rules` يرجع `{rules, tagRules}`. الكلمات الحرة التي ليست وسومًا لا تُربط لأن صفحاتها noindex. `buildKeywordMeta` يعدّ أخبار الوسم العربي من `article_tags` و`seo.keywords` معًا، و`keywordService` يطابق اسم الوسم العربي في `seo.keywords` حين يُطلب برابطه.
- «صفحات الكيانات» في اللوحة (2026-12-15): `/dashboard/entity-pages` (`client/src/pages/dashboard/EntityPagesDashboard.tsx`، البوت «دليل»، صلاحية `articles.smart_links`) من `GET /api/admin/entity-pages/dashboard?days=7|30`. المنطق في `shared/entityDashboard.ts` والبيانات في `server/services/entityPageViewsService.ts`. المشاهدات في جدول `entity_page_views` (slug, day بتوقيت الرياض, views, from_articles) أُنشئ بـ`migrations/20261215_entity_page_views.sql`. صفحة الكيان وصفحتا `/leaders/*` ترسل `POST /api/entity-pages/:slug/view` (sendBeacon، معفى من CSRF) مرة لكل جلسة عبر `useEntityPageView`؛ الخادم يتجاهل الزواحف (`isLikelyBot`) والصفحات المجهولة (404) ويمنع تكرار الزائر نفسه لكل نسخة 6 ساعات. «من الأخبار/روابطه» = نقرة على رابط داخل `.article-prose` أو referrer لخبر في سبق. العدّ يبدأ من يوم التشغيل.
- البيانات تُدخل بملف SQL يشغّله المالك (upsert على slug)، والحالة `draft` تخفي الصفحة.

## أخبار سبق للمساعدات · 2026-12-13

واجهة قراءة عامة مستقلة أصلها `https://api.sabq.org/api/newsroom`. صفحة التعريف العامة لها `/ai/news`، ولا يغيّر ذلك صفحة iFox القائمة على `/ai` ومساراتها الفرعية. عقد `GET /openapi.json` يصف سبعة موارد JSON تحت `/v1` ونسختي `article.md` و`guide.md`. تعمل أدوات القراءة السبعة على `POST /mcp` عبر Streamable HTTP من دون جلسة أو حساب. الأدوات والموارد تستخدم الكتالوج نفسه. حد القراءة 300 طلب في الدقيقة لكل عنوان و3000 إجمالاً على كل نسخة خادم، والقوائم 10 افتراضياً وحتى 50، والعربية افتراضية. توجد طبقات ضبط عامة إضافية على الخادم. يسمح CORS العام بأي مصدر دون بيانات اعتماد، ويدعم MCP استجابة JSON أو SSE حسب Accept.

تعاد ملخصات الأخبار المنشورة المؤهلة ومراجع الدليل العربي مع الإسناد والرابط والتاريخ. متن الخبر (Markdown نظيف) مفعّل افتراضياً في `get_article` و`/v1/article.md` و`/md/articles`، ويوقفه `PUBLIC_MCP_FULL_BODY=false` فقط (ملخص بلا متن)، والقوائم والبحث تبقى ملخصات دائماً. سياسة النص الكامل في `shared/aiPolicyContent.ts` و`client/public/llms.txt`. الأقسام الإنجليزية تأتي من `en_categories` الفعّالة فقط (خمسة اليوم: saudi وworld وbusiness وsports وtourism، مطابقة لـ `/api/en/categories`)، والأردية من `ur_categories`؛ إضافة قسم تتم من لوحة التحرير لا من الموصل. كاش داخلي لنتائج الأدوات 30–300 ثانية ولا تُخزّن الأخطاء؛ ردود POST تحمل no-store. تعني 404 أن النسخة غير متاحة، ويجب التوقف عن استخدام أي نسخة قديمة. لا تفترض أن جهة خارجية حذفت ما لديها. لا تتصل الخدمة بموصل لوحة التحرير ولا تستدعي نموذجًا ولا تحدد أهلية الأفراد. راجع اختبارات `tests/unit/newsroom*.test.ts` وسياسة `/ai-policy` قبل أي تغيير.

- `list_sections` للعربية يقتصر على الأقسام ذات الحالة `visible` أو `active`، ويستبعد أقسام iFox، ويعيد الاسم العربي والـslug المقروء (مع تفضيل `englishSlug`). لا تعرض واجهة الموصل أقسامًا مخفية أو غير نشطة.
- صفحة `/ai/news` وروابط التذييل وملفات `llms.txt` و`.well-known/agent-index.json` هي طبقات الاكتشاف العامة؛ OpenAPI وMCP على `api.sabq.org`، ومسارات Markdown المؤرخة وبطاقة MCP تصل عبر وكيل Pages إلى API.

## خلاصات RSS وصفحة المطورين · 2026-12-13

- **روابط المنصة القديمة:** `cloudflare-worker/legacy-rss-redirect.js` (يستدعيه `functions/_middleware.js` قبل البروكسي) يحوّل `/rss/<قسم عربي قديم>` بـ301 إلى `/api/rss/articles/category/<slug>` (و«مقالات» إلى `/api/rss/opinion`، وغير المعروف إلى `/api/rss/articles`). `/rss` نفسه يبقى صفحة للمتصفح، ويُحوَّل فقط إذا لم يطلب `text/html` (كاش private + `Vary: Accept`).
- **الخلاصات العربية:** الاستعلامات في `server/services/rssFeedService.ts`. العامة (`/articles`، `/breaking`، `/most-read` آخر 24 ساعة، والأقسام) تطبّق `arabicEligibility` من newsroom: أخبار فقط، بلا رأي ولا وكالات ولا مدفوع. `/opinion` خلاصة رأي مستقلة. لكل خلاصة نسخة `.json` (JSON Feed 1.1). كل خبر يحمل `dc:creator` و`<source>` «المصدر: سبق»، والقناة تعلن WebSub hub.
- **الأقسام:** حالة القسم المنشور في الإنتاج `visible` (القديمة `active`)؛ الفلتر يقبل الاثنتين. كان الفلتر على `active` وحدها فخرجت `/api/rss/feeds` وOPML بلا أقسام.
- **WebSub:** `server/services/websubPing.ts` يُستدعى من `notifySearchEngines` للعربي فقط، بعد 5.5 دقيقة (بعد انتهاء كاش الحافة) ومجمّعًا، في الإنتاج فقط. `WEBSUB_DISABLED=1` يوقفه.
- **كاش:** وسيط Pages يكاش `/api/rss/*` المجهول من s-maxage الأصل (300ث)؛ لا حاجة لإضافة المسار لقائمة.
- **الصفحة:** `/developers` و`/rss` صفحة واحدة `DevelopersPage.tsx` (بوت «ساعي» = Pip)، بياناتها من `/api/rss/feeds` و`/api/rss/articles.json`. لا توثّق نقاط كتابة أو مفاتيح.
- **بطاقة MCP:** `/.well-known/mcp/server-card.json` لا تكشف مضيف onrender (`publicApiOrigin` في `agentReady.ts`).

## دليل سبق ومُعين

تقرأ واجهة الخدمة وميتا الحافة وحقن SEO وخريطة المواعيد أحدث نسخة منشورة من `loadGuideEntries`. يظل رابط كل دليل ثابتًا عند التحديث، وتستمر التواريخ بالاعتماد على مواعيدك. [عقد النشر](../mawaeed/MUSE.md).


## فهرسة دليل الخدمات

- الفهرس `/services/guide` وأدلة الإجراءات تحت `/services/:id` لها روابط أساسية مستقلة. يولّد `presentGuide` العنوان والوصف وبيانات `CollectionPage` أو `WebPage` ومسار التنقل. يقرأه Next وحقن ميتا الحافة ومسار Express الاحتياطي، وتضاف الروابط إلى `sitemap-mawaeed.xml` بختم آخر مراجعة تحريري.
- تتحقق اختبارات `serviceMiddlewareRobots` من قابلية الفهرسة في الإنتاج وبقاء منع الفهرسة في بيئة الاختبار. يتحقق `edgeSeoReadiness` من قشرة التطبيق المستقلة. تصل الروابط إلى القارئ من التذييل وقائمة الجوال والمواعيد والأخبار المطابقة.
- بعد الإطلاق تحقّق من الروابط الأساسية وعينة من الصفحات عبر فحص العنوان. قارن أداء بحث الويب في السعودية لكل صفحة خلال 14 ثم 28 يومًا كاملة مع الفترة المناظرة قبل النشر. استبعد يوم الإطلاق وراجع توقيت دورات الصرف. افصل الصفحات الجديدة عن صفحات المواعيد في تفسير النقرات والظهور ونسبة النقر ومتوسط الموضع.

## الغرض
ميتادات للدوالش، إعادة توجيه السلاق، وSSR للمحتوى العام عبر `web-next`.

## مفاتيح AI
لا يوجد — مولّد SEO بالذكاء الاصطناعي تحت `editorial` (`seo-generator`).

## عقود مهمة
- **أرشيف الإنجليزية والأردية (2026-12-12)** يشترك عرض Next للزواحف وبيانات الحافة وقسما الويب في `GET /api/edge/edition-bundle?lang=en|ur[&category=slug&page=N]`. تعرض الرئيسية 60 خبرًا وأقسامًا نشطة لها أخبار منشورة. يعرض القسم 40 خبرًا مع رابط سابق وتالٍ عند توفرهما. يُحفظ رقم الصفحة في الرابط الأساسي ومفاتيح الكاش، وتُحذف معاملات التتبع. الصفحة الأولى الفارغة تحمل `noindex, follow`، والقسم المفقود أو تجاوز آخر صفحة يعيد 404. ترجع Pages إلى بيانات الحافة عند تعذر Next. تبقى واجهة الزائر الاعتيادي SPA.
- **الربط الداخلي** يعرض مقال الأردية قسمه النشط وحتى ثمانية أخبار أخرى منشورة من القسم أو آخر الأخبار الأردية عند غيابها. يحوّل `/topic/:slug` إلى `/keyword/:slug` عند تطابق الرابط ووجود محتوى صالح للفهرسة فقط. لا تحويل عام للرئيسية.
- **بقاء وسوم القياس على التحويل (2026-10-03):** `slugRedirect` يلحق استعلام الطلب على مسار 301 (`redirectTargetWithSearch`) لخبر أو قسم. حافة Pages كانت تُبقي `url.search` عند `Response.redirect`. `utm_source` و`utm_medium` و`utm_campaign` و`utm_content` تصل إلى الصفحة. canonical يبقى بلا هذه الوسوم.
- **سبب التحديث (2026-09-27، أزيل 2026-10-31):** `seo-bundle` لم يعد يرسل `updateLines`، ولا يعرض web-next أسطر «تحديث: …» للقارئ.
- **رابط صفحة الخدمة في متن الخبر (2026-10-22):** `contentHtml` العربي في `seo-bundle` يلحق، بعد رابط المونديال، فقرة رابط إلى `/services/*` حين يطابق العنوان خدمة من مواعيدك (`withServiceLinkHtml` في `shared/servicePages/articleLink.ts`)، ولا يكررها إن كان الرابط في المتن. `semanticHtml` العربي في `seo-meta` (قشرة SPA حين يتعذّر SSR) يحمل الرابط نفسه قائمة مخفية بجوار رابط المونديال. القاعدة في `docs/systems/mawaeed/SYSTEM.md`.
- **روابط صفحتي القيادة في متن الخبر (2026-12-13):** `linkLeaderMentions` في `shared/leaderLinks.ts` تحوّل أول ذكر لخادم الحرمين الشريفين («الملك سلمان بن عبدالعزيز» أو «الملك سلمان» أو اللقب) ولولي العهد («الأمير محمد بن سلمان») إلى رابط `/leaders/king-salman` و`/leaders/crown-prince`، وقت العرض فقط (لا كتابة في القاعدة). تُطبَّق على `contentHtml` العربي في `seo-bundle` وعلى متن `ArticleDetail.tsx` و`OpinionDetailPage.tsx`. تتخطى العناوين والروابط والاقتباسات والتضمينات وأسماء الكيانات («مركز الملك سلمان…»)، ولا تكرر رابطًا موجودًا. الصفحتان SPA (`client/src/pages/leaders/`) ووصفهما للزواحف في `LOCALIZED_STATIC_PAGES`. التطبيقات لم تُشمل بعد.
- **تطابق روابط المقال والدليل (2026-12-13):** حين يطابق الخبر موضوعًا من دليل الخدمات، يجب أن تحمل `contentHtml` في `seo-bundle` و`semanticHtml` في قشرة `seo-meta` رابط الـhub نفسه مرة واحدة. الأخبار ذات موعد تعرض عنوان «مواعيدك» مع رابط الـhub، أما الخبر guide-only فيستخدم عنوان «دليل سبق» ولا يوحي بوجود موعد. تبقى المطابقة والاستثناءات في `shared/servicePages/articleLink.ts` مصدر الحقيقة.
- **التحميل المبكر لصورة الخبر (2026-09-07):** بيانات AR SEO تعلن `heroPreload` للخبر المنشور ذي التاريخ الماضي وصورة غير فيديو فقط. الدالة المشتركة `articleHeroPreload.ts` تطابق نسخة URL وsrcset وsizes والجودة 85 مع الصورة المعروضة، وPages يحقن رابط preload عبر آليته الحالية. لا استعلام صورة إضافي ولا أبعاد مفترضة، وتبقى إعدادات هيرو الرئيسية 72 كما هي.
- **أرشيف Quintype (2026-09-07):** `archiveSeo.ts` يوحّد نسخ AR المنشورة فقط عند تطابق `legacy_slug` والعنوان والمحتوى الكامل وتاريخ النشر؛ الأصل هو الأقل `(created_at,id)`. لا حذف أو تغيير لسجلات الأخبار، ولا توحيد للترجمات أو للمحتوى المختلف. التحويلات وcanonical وخرائط الأرشيف العربية تستخدم القرار نفسه. بادئات الاستيراد (ومنها `regions`) تقرأ `legacy_redirects` أولاً، مع أولوية المسار الكامل والتحويلات الدائمة الداخلية إلى مقال فقط؛ `/Home` يتحول إلى `/`.
- **ميزانية خرائط الأرشيف:** بحث النسخ المرشحة محصور بفهرس `legacy_slug` مع حاجز `OFFSET 0`، وتسبق مقارنة الحالة والترتيب والعنوان والتاريخ قراءة المحتوى الكامل عبر `CASE`. هذه الحواجز تحفظ قرار التطابق وتمنع عودة استعلامات الفهرسين وقراءة المحتوى المبكرة؛ لا تُزل دون قياس خطة التنفيذ.
- **فهرس الخرائط (2026-11-17):** لا يعلن `lastmod` للخرائط الفرعية لأن تاريخ أحدث نشر عربي لا يعبّر عن تعديل كل خريطة؛ تواريخ المقالات الفرعية محفوظة. مفتاح الفهرس `index_archive_v4` يعزل نسخة Redis القديمة، وقد تبقى نسخة HTTP القديمة حتى 30 دقيقة في التشغيل الطبيعي؛ وعند تعطل الأصل قد تُقدَّم نسخة last-good حتى 24 ساعة.
- **تقسيم AR (2026-09-07):** 500 خريطة عربية بدل 50 لتقليل كلفة القراءة الباردة؛ شرط `% 50` يحافظ على استخدام فهرس الإنتاج القائم، ثم `% 500` يختار الجزء الأصغر. كل خبر يخص جزءًا واحدًا. فهرس الخرائط يعلن الأجزاء كلها، مع مفاتيح كاش `index_archive_v4` و`__sitemapArticlesCanonicalV3`؛ الإنجليزية والأردية دون تغيير. لا تغيير Schema أو فهارس قاعدة البيانات.
- **قوائم JSON المفهرسة رغم robots (2026-09-07):** `apiListingRobots.ts` يضيف `X-Robots-Tag: noindex, nofollow` إلى GET/HEAD لقائمتي `/api/articles` و`/api/v2/articles` فقط. robots يسمح بمساريهما التامين ومعاملات الاستعلام لرؤية الترويسة؛ التفاصيل وبقية API تبقى محظورة. تبقى بيانات JSON العامة وكاشها وصلاحياتها كما هي؛ قاعدة no-store أدناه تخص قوالب HTML الخاصة، ولا تستلزم إلغاء كاش قوائم API العامة.
- **LCP صفحة القسم العربية (2026-09-26):** معالج `/category/:slug` (الصفحة الأولى فقط، لا `?page=`) يعلن `heroPreload` لصورة البطاقة ذات الأولوية: يعيد استعلام `/api/categories/:slug/articles` نفسه (الترتيب والشروط وحد 50، بما فيها الأقسام الذكية/الديناميكية) بأعمدة ضيقة، ثم `pickCategoryLandingLead` (آخر 30 يومًا، الأحدث، ترتيب مستقر) و`buildCardImagePreload` المشتركان مع `ArticleMedia`/`OptimizedImage` (عرض 640، جودة 85، `DEFAULT_IMAGE_SIZES_ATTR`). الإنفوجرافيك وقسم iFox غير AI بلا preload. `/api/categories/slug/:slug` صار في `getApiCacheTtl` بـ60ث للمجهول (صف فهرس عام بلا بيانات مستخدم). الحارس: `categoryCardPreload.test.ts`.
- مسارات noindex → `Cache-Control: private, no-store`.
- **صفحة خاصة لها بطاقة مشاركة (2026-12-19):** `SHARE_META_NOINDEX_PATHS` في `functions/_middleware.js` (اليوم `/publisher/register` فقط) يسمح للحافة بحقن عنوان الصفحة ووصفها وصورتها من `seo-meta` لصفحة تحت بادئة noindex، لتظهر بطاقتها في واتساب وغيره. تبقى `noindex, follow` (من `LOCALIZED_STATIC_PAGES.robots` في `edgeMeta.ts`) وبلا كاش HTML على الحافة. الاختبار `publisherRegisterShareMeta.test.ts`.
- **Railway staging:** يجب ضبط `STAGING_NO_INDEX=true` على `web-next`؛ يضيف
  `X-Robots-Tag: noindex, nofollow, noarchive` وrobots meta ويمنع كاش CDN.
- **تقييد staging:** وجود `STAGING_ACCESS_TOKEN` يفرض Basic Auth (المستخدم
  `sabq`) على صفحات `web-next`، مع استثناء `/health` فقط لفحص Railway.
- `SSR_ROUTES=on/off` مفتاح تراجع فوري.
- **`/api/edge/seo-meta` (2026-07-25):** كاش ذاكرة `edgeSeoMetaCache` (MATCH 5د / MISS 30ث) + single-flight لنفس المسار + تطبيع المسار (بدون `?utm_*`) + CDN `s-maxage=300, stale-while-revalidate=600` (كان 60ث فيعيد ضرب الأصل كل دقيقة — ظهر كـ APM بطيء بعد كل إقلاع).
- **hreflang AR↔EN (2026-07-30):** الربط عبر `en_articles.seoMetadata.sourceArticleId`؛ وإلا لا يُرسل رابط لغة شقيقة مكسور. منذ 2026-11-16 الترجمات **الجديدة** تأخذ رابطًا مقروءًا من العنوان الإنجليزي (`readableEnglishSlug`، حتى 80 حرفًا)، ورمز الخبر العربي بديل فقط؛ الروابط القديمة لا تتغير، والربط بين اللغتين لا يعتمد تطابق الرابطين. IndexNow بعد الترجمة يستهدف `/en/article/...` ويُبطل كاش Redis لـ `__sitemapEnArticles*` + كاش `sitemap-news` في الذاكرة.
- **مراكز اكتشاف EN (2026-07-30):** `/en` صار معالجاً ديناميكياً في `ROUTE_HANDLERS` (لا تُعِده إلى `LOCALIZED_STATIC_PAGES` — الثابت يسبق المعالجات فيمسح الروابط) يحقن `semanticHtml` بروابط أقسام EN + آخر 60 خبراً، و`/en/category/:slug` يحقن آخر 40 خبر قسم — نفس علاج «الرئيسية بلا روابط» العربي. بدونها كل أخبار EN يتيمة (sitemap فقط، ومبدّل اللغة زر JS) فتعلق في "Discovered – currently not indexed" بينما العربية تُفهرس بدقائق.
- **lang/dir للحواف المترجمة (2026-07-30):** وسيط Pages يفرض `lang="en" dir="ltr"` على `/en*` و`lang="ur"` على `/ur*` (`localeAttrsForPath`) في مساري SSR والحقن معاً — قشرة SPA وweb-next كلاهما يعلنان `ar/rtl` لكل المسارات (تجاوز web-next لكل لغة ما زال "Phase 2"). حارس عدم التراجع: `e2e/seo-signals.spec.ts` (إنتاج فقط) + `tests/unit/edgeLocaleAttrs.test.ts`.
- **Static 404 noise:** مسارات ماسحات الأسرار (`secrets.json`, `credentials.json`, `.vscode/…`) ومسارات أرشيف CMS القديم (`/uploads/material-file/*`, `/uploads/media-cache/*`) تُرجع 404 بلا تحذير في اللوق — ليست ثغرة ولا صوراً حالية على القرص/GCS.
- **`GET /api/search`:** ميزانية إجمالية ~1.8ث + single-flight + كاش مفتاح موحّد بدون تشكيل + CDN قصير؛ لا تكديس مهلات FTS ثم العنوان حتى 2.5ث+.
- **بروكسي كاش الـ API في Pages (`functions/_middleware.js`, 2026-07-26):** لمسارات مثل `/api/homepage-lite` يُخزَّن الرد للحركة المجهولة فقط. يجب **قراءة الجسم كاملاً (`arrayBuffer`) والتحقق من `JSON.parse` قبل** `cache.put` وقبل إرجاعه للمتصفح. استنساخ stream حي مرتين (كاش + last-good) مع إعادته للعميل كان يقطع UTF-8 وسط النص (~4–5KB) فيظهر للزائر «Unterminated string in JSON» بينما المسجّل (تجاوز الكاش بـ `connect.sid`) يرى الصفحة سليمة. last-good المعطوب يُستبعد عند التقديم.

- **ملفات Pages الثابتة:** تستثني `_routes.json` المسارات الدقيقة `/build-info.json` و`/favicon.ico` و`/manifest.webmanifest`، ومجلد الخطوط المستضافة ذاتيًا `/fonts/*` (منذ 2026-12-11؛ `web-next/app/layout.tsx` يربط `/fonts/v1/fonts.css` بمسار نسبي يعمل عبر sabq.org، ولا تظهر الخطوط إن فُتح أصل Render مباشرة)، من الدالة على جميع النطاقات والطرق؛ مسار `/assets/*` يبقى داخلها لحماية الحزم المفقودة. يتحقق بناء الواجهة من وجود الملفات وتطابق build ID وترويسة no-store، ومن وجود كل ملف خط يشير إليه `index.html` تحت `/fonts/`، قبل النشر.

## عند التعديل
- [ ] قرأت هذا الملف + `docs/DEPLOYMENT_STATUS.md` عند لمس الطوبولوجيا

## حافة الصفحات — مراجعة 2026-09-05
- مسارات noindex في الخادم مغطاة باختبار مقابل Pages، بما فيها survey/meet/verify والإعدادات المترجمة.
- مفاتيح كاش الأقسام تشمل `withStats` و`includeIfox`.
- SSR له مهلة 5 ثوان؛ 5xx أو فشل الاتصال يرجع لمسار SPA/SEO القائم، بينما 404 الحقيقي يُحفظ.
- `googlebotNews` يمر إلى `googlebot-news` في Next. توقيع عنوان الزائر موثق في platform-runtime؛ يلزم إعداده قبل نشر دفعة الثقة بالحافة.

## ثقة بروكسي Pages وWorker
- `functions/_middleware.js` يوقّع عنوان الزائر عند تمرير `/api/*` إلى `API_ORIGIN`، ويحذف أي ترويسات `X-Sabq-*` واردة من العميل قبل إعادة البناء.
- `cloudflare-worker/wrangler.api.toml` يثبت route الإنتاج `api.sabq.org/*` مع `zone_name = "sabq.org"` بعد تحقق Railway والأصل. يبقى `EDGE_PROXY_SHARED_SECRET` binding مُداراً خارج الملف؛ غياب السر في Worker يفشل مغلقاً بـ503 ولا يمرر الطلبات. لا توجّه `API_ORIGIN` إلى `api.sabq.org` نفسه لتجنب الحلقة. بوابة قبول عنوان الوكيل الحساس (`EDGE_PROXY_GATE_REQUIRED`) تُدار في خدمة Railway API عبر `server/utils/trustedProxyIp.ts`، وليست متغيراً في Worker.
- ترتيب التراجع: اضبط `EDGE_PROXY_GATE_REQUIRED=off` في خدمة Railway API وأعد نشرها، وتحقق من مرور الطلبات عبر المسار البديل، ثم أزل route إن لزم. لا تُزل route قبل تعطيل البوابة وإعادة نشر API، ولا تعِد تفعيل route دون secret وsmoke لـ`/health` وطلبات API للقراءة.
- `web-next` يمرر طلبات SSR العامة إلى `NEXT_ORIGIN` ولا يُستخدم كمصدر عنوان زائر؛ مسارات GET لا تعتمد على Bearer-keying.

### تصحيح ارتباط خرائط الأرشيف — 2026-09-07
- جدول البحث الداخلي يستخدم `archive_candidate` صراحة حتى يشير `articles.legacy_slug` إلى الصف الخارجي. تحقق الإنتاج يشمل SQL الفعلي المولّد من Drizzle؛ اختلاف alias في استعلام قياس مستقل لا يكفي لاختبار السلوك.

## ميزانية انتظار ميتادات الحافة — 2026-09-07
- `cachedJson` يحد جلب origin وقراءة الجسم بـ 2500ms عبر AbortSignal. الفشل يعيد مسار SPA القائم بـ no-store، ولا يخزن قالبًا عامًا مكان بيانات المقال.
- يُتحقق من JSON قبل تخزينه، وكتابة كاش الميتادات تعمل عبر `context.waitUntil` دون حجب استجابة HTML. كاش HTML الخاص يبقى no-store. مهلة SSR المستقل ليست ضمن هذا التغيير.

## توقيع الطلبات إلى الأصل — 2026-09-07
- Pages يوقّع method/path/query/IP/timestamp بسر تشغيل مستقل، ويحذف ترويسات X-Sabq القادمة من العميل قبل التوقيع. طلبات الميتادات تستخدم GET دون Cookie أو Authorization.
- web-next يوقّع طلباته الداخلية بهوية خدمة ثابتة. هذه المرحلة تنشر المرسلين فقط؛ تفعيل verifier وحارس API يأتي بعد تحقق المرور عبر جميع البوابات وفق runbook. لا يتغير عقد JSON للمستهلكين.

## ترويسات HTML الأمنية — 2026-09-07

- كل استجابة `text/html` في Pages، بما فيها cache hit وSSR وSPA و404/410، تمر عبر حارس مشترك يضيف `X-Content-Type-Options: nosniff` و`Referrer-Policy: strict-origin-when-cross-origin`.
- لا تضيف Pages ترويسة CSP حالياً؛ أزيل تعميم Report-Only بعد رصد تدفق كثيف للتقارير واستجابات 429. يتطلب تفعيل التقارير لاحقاً جمعاً مستقلاً وميزانية وعينة محدودة. يستمر مسار التقارير الحالي بحد 16KB و60 طلباً في الدقيقة لكل عنوان موثّق عبر `getRealIp` مع تطبيع IPv6، دون الاعتماد على ترويسات الزائر غير المتحققة.
- `Strict-Transport-Security: max-age=86400` يضاف فقط للمضيفين `sabq.org` و`www.sabq.org`. لا توجد `includeSubDomains` أو `preload`، ولا يضاف HSTS لمضيفات preview/duplicate.
- لا يضاف `X-Frame-Options` أو `frame-ancestors` حتى تُعاد تهيئة CSP بميزانية وتقارير مضبوطة.
- فحص smoke لـ`GET /health` يثبت 2xx وJSON خلال 15 ثانية دون login أو كتابة. يستخدم `PW_API_BASE_URL` مستقلاً عن `PW_BASE_URL` لأن Pages قد يعيد HTML عند طلب `/health`; في التشغيل المحلي يكون fallback هو `http://localhost:5000`، والإنتاج يضبطه على `https://api.sabq.org`.

## DMARC

يبقى إعداد DMARC خارج هذا التغيير: يتطلب عنوان mailbox معتمداً لتقارير `rua/ruf` وجرداً مؤكداً لكل المرسلين الشرعيين قبل رفع السياسة من `p=none`.

## اكتشاف المحتوى والتحديث — 2026-09-08

- زواحف البحث OAI-SearchBot وClaude-SearchBot وPerplexityBot تستخدم SSR القائم؛ لا تغيير robots أو تصريح تدريب. فشل SSR والميتادات يعيد 503 وRetry-After وno-store؛ 404/410 الحقيقي محفوظ. يُفحص HTML كاملًا قبل التخزين.
- HTML على الحافة 60 ثانية دون SWR، والمتصفح private/no-cache. مفاتيح الكاش تفصل النشر والجمهور، وتحتفظ بـpage للأرشيف. purge الرابط المعتاد لا يثبت إزالة كل مفاتيح الحافة المخصصة.
- bundles المقال والقسم والرئيسية لها MemoryCache محدود (300 إدخال/60 ثانية) وsingle-flight. جيل SEO يتغير مع الكتابة محليًا وعبر Redis؛ النتيجة الجارية قبل التغيير لا تُقدّم بعده. Next Data Cache معطل لهذه bundles لمنع إعادة ISR قديم. seo-meta نفسه 60 ثانية بدل السياسة التاريخية أعلاه.
- **seo-meta وتغيّر الجيل أثناء الحساب (2026-12-11):** إن تغيّر جيل SEO (نشر/تعديل خبر) بينما الحساب جارٍ، يعيد `resolveEdgeSeoMeta` الحساب تحت الجيل الجديد (حتى 3 محاولات) بدل رد 503 فوري؛ كان عامل Pages لا يعيد المحاولة فتخرج تلك المشاهدة بقشرة عامة بلا وسوم المقال (وللزاحف 503). 503 `content_changed_retry` يبقى فقط إن تغيّر الجيل في كل المحاولات، ومعه `Retry-After: 1` فيصل Sentry تحذيرًا. الاختبار في `edgeSeoReadiness.test.ts`.
- `seoMetadata.editorialModifiedAt` للمواد العربية مصدر dateModified؛ غيابه يعود إلى publishedAt، لا updatedAt ولا تخمين بعمر المادة. SQL تحديثه ذري؛ لا Schema جديد.
- صورة media.sabq.org تبقى على مصدرها الصحيح. الكاتب المؤسسي Organization؛ رابط Person إلى staff عام نشط أو صفحة الاسم الموجودة. صفحة الكاتب لا تفهرس عضوًا بلا مواد منشورة.
- الأقسام العربية: ?page=N، 30 مادة مرتبة بـpublishedAt/id، وcanonical مستقل وروابط السابق/التالي. الكاتب 18 مادة. الحد التشغيلي 10000 صفحة. لا تغيير عقود الموبايل.
- نوع المادة ووصف الصورة ومصدرها وإفصاح AI تمر في bundle وHTML؛ الرأي OpinionNewsArticle والتحليل AnalysisNewsArticle. التواريخ ميلادية بتوقيت الرياض.
- Google Indexing API غير مخصص للأخبار العامة؛ مسار النشر يكتفي بإشعار IndexNow للمحركات الداعمة.
- التحقق والقياس والقرارات المؤسسية: [دليل التسليم](../../editorial/seo-readiness-delivery-ar.md).

## عنوان الصفحة وقياس SPA — 2026-09-13
- Issue #1646: CategoryPage وCategoryArchivePage يعلنان عنوان الصفحة وquery page الآمن بعد اكتمال البيانات، دون الاعتماد على مقارنة نص العنوان السابق. الفشل عنوان مستقل، والتحميل لا يرسل عنوانًا سابقًا.
- الواجهة العامة البشرية هي مسار SPA الحالي وفق middleware؛ لا إضافة gtag إلى web-next المخصص لمسار الزواحف ضمن هذا الإصلاح. لا تغيير canonical أو cache أو proxy.

## حماية طلبات العاجل المساندة — 2026-09-19
- قائمة مشتركة ضيقة في Pages ووسيط API: تعليقات المقال15ث، إعداد إعلانDMS15ث، الثيم الفعال30ث، نظرة كأس الملك5ث دون `resilient=1`. لا توسيع لكاش متن المقال أو المصادقة أو التصويت أو التوصيات الشخصية.
- التخزين والدمج مشروطان بإعلان الأصل `X-Sabq-Public-Cache: 1` وJSON كامل صالح و200 وCache-Control عام موجب، بلا Set-Cookie أو private/no-store/no-cache. TTL لا يتجاوز سماح الأصل. كوكي الجلسة `connect.sid` وAuthorization وx-session-id تستثني الطلب، وهي القاعدة نفسها التي يتبعها الأصل في `carriesIdentity`. أما كوكيز التحليلات أو الموافقة وحدها فلا تستثنيه (2026-10-24)، لأنها كانت ترسل قراءات المتصفح إلى Render متجاوزةً الكاش. HEAD لا يملأ الكاش.
- الطلبات المتزامنة لنفس المفتاح تشترك في جلب واحد داخل isolate فقط، بخريطة محدودة بـ32 مفتاحًا، وفحص جسم بحد1MiB و10ث؛ الرد الأكبر يمر دون تخزين. مفاتيح هذه القائمة تحفظ معاملات الطلب وتميز لغة الرياضة الفعلية؛ لا خلط بين scope أو lang أو resilient أو Origin؛ ترويسة CORS المنعكسة لا تعبر بين الأصول. الرد غير المؤهل لا يوزّع بين الزوار.
- سياسة المسارات القديمة خارج هذه القائمة محفوظة. هذه الحماية تتطلب نشر Pages ووسيط api.sabq.org بالإضافة إلى API الذي يعلن صلاحية الرد؛ لا تكفي حزمة الخادم وحدها. الوسيط يحمي القراءات العامة المؤهلة على عنوان التطبيق الحالي دون تغيير عنوانه أو انتظار إصدار iOS، مع إبقاء الطلبات الشخصية خارج الكاش. التحقق عبر `tests/unit/edgeApiSurge.test.ts` باستجابات معزولة.

## إشارات المحتوى للذكاء الاصطناعي وllms.txt — 2026-09-24

- robots.txt (`server/utils/robotsTxt.ts`، يستدعيه `server/routes.ts`) يعلن داخل مجموعة `User-agent: *` السطر `Content-Signal: search=yes, ai-input=yes, ai-train=no` وفق contentsignals.org. القيم تطابق سياسة `/ai-policy` (Sabq-AI-Use-1.0): الاستدلال والاستشهاد مع الإسناد مسموحان، والتدريب والضبط الدقيق دون اتفاق مكتوب ممنوعان. لا تغيّر `ai-train` دون تعديل صفحة السياسة في نفس الـ PR.
- **حجب زواحف التدريب (2026-10-13):** `AI_TRAINING_CRAWLERS` في `robotsTxt.ts` (GPTBot، ClaudeBot، anthropic-ai، CCBot، Bytespider، Applebot-Extended) لها مجموعة واحدة `Disallow: /`. زواحف البحث والاستشهاد (Googlebot، Bingbot، OAI-SearchBot، ChatGPT-User، Claude-SearchBot، Claude-User، PerplexityBot) تبقى على `*` بلا مجموعة خاصة، لأن البوت ذا المجموعة باسمه يتجاهل `*` فيفقد `Disallow: /api/`. Google-Extended مستثنى عمدًا: يتحكم في الاستشهاد داخل تطبيق Gemini، وحجبه يخالف `ai-input=yes`. robots إعلان لا إلزام؛ Bytespider معروف بتجاهله، وحجبه الفعلي في WAF على Cloudflare.
- `client/public/llms.txt` ملف ثابت (امتداد `.txt` ضمن `STATIC_EXTENSIONS` فيُخدم من طبقة Pages الثابتة). يلخّص السياسة ويربط الأقسام العربية النشطة وخرائط الموقع وRSS. عند إضافة قسم رئيسي أو إيقافه حدّث الملف.
- لا تغيير على قواعد Allow/Disallow أو على مسارات noindex؛ إعدادات Cloudflare للبوتات تسمح للزواحف الموثقة (Verified Bots) ولا تحظر فئات الذكاء الاصطناعي.

## النشرة البريدية — 2026-09-24

- `/newsletter` في SPA وweb-next يقدم «سبق في ٣ دقائق» بخياري يومي/أسبوعي؛ النماذج في الرئيسية وبعد المتن وروابط التنقل والتذييل لا تغيّر canonical أو عقود bundles.
- الاشتراك يستدعي API القائم بعقد الموافقة وانتظار التأكيد؛ لا تفعيل عند عرض GET. رموز التأكيد في fragment، وتزال من شريط العنوان عند التقاطها للضغط الصريح.
- لا تضف gtag إلى web-next. صفحة التأكيد/التفضيلات في SPA مستثناة من analytics/ad bootstrap، مع بقاء قياس دعوات الاشتراك في الرئيسية والمقال دون بريد أو token.

## مراجعة تقرير السيو الخارجي — 2026-09-25

- **404 الناعم:** `server/utils/spaTopLevelRoutes.ts` يحمل المقطع الأول لكل مسار في `client/src/App.tsx`. مسار بمقطع أول غير معروف (بعد فحص slug-redirect والمعالجات) يأخذ من `/api/edge/seo-meta` ميتا `status: 404` مع `noindex, follow` وبلا canonical، ووسيط Pages يعيد القشرة المحقونة بالحالة 404 و`X-Robots-Tag` دون كاش؛ المتصفح يرى صفحة NotFound نفسها. الملف الثابت غير HTML (مثل `manifest.webmanifest`) لا يتأثر. الاختبار `spaTopLevelRoutes.test.ts` يفشل إذا أضيف مسار في App.tsx دون مقطعه هنا. المسار المعروف بلا معالج يبقى `index,follow` كما كان (لا noindex جماعي).
- **الصفحات المؤسسية العربية:** مداخل ثابتة بعنوان ووصف خاصين (مطابقة `STATIC_INDEXABLE_PAGES` في seoInjector، فقط لمسارات يعرضها App.tsx)، ومعالجات بنص للزواحف لـ `/about` و`/ai-policy` (نص السياسة من `shared/aiPolicyContent.ts` الذي تقرؤه صفحة SPA أيضًا) و`/opinion` (أحدث 40 رأيًا) و`/moment-by-moment` و`/daily-brief` (أحدث 40 خبرًا). صفحة الكاتب `/reporter/:slug` تضيف النبذة وأحدث 20 خبرًا بقاعدة المالك نفسها في `getReporterProfile`.
- **صورة المشاركة الافتراضية:** الميتا العامة تستخدم `/branding/sabq-og-image.png` (1200×630) بدل `icon.png` المربعة. أبعاد og تُعلن لصورة العلامة فقط؛ صورة الخبر الفعلية لا تُعلن لها أبعاد مفترضة. شعار الناشر في NewsArticle يحمل 1200×630.
- **الرئيسية في web-next:** og/twitter كاملة ومخطط NewsMediaOrganization (مطابق client/index.html) و`max-image-preview:large` ورابط اكتشاف RSS. ميتا الحافة للرئيسية تستخدم العنوان والوصف نفسيهما.
- **RSS:** robots.txt يسمح بـ `/api/rss/` (خلاصات عامة فقط في `rssFeedRoutes.ts`)، و`client/index.html` يعلن `<link rel="alternate" type="application/rss+xml">`.
- **روابط قديمة بلا تحويل (من Search Console):** `LEGACY_ROOT_REDIRECTS` في `edgeMeta.ts` يحوّل `/saudia` إلى رابط قسم «السعودية» الأساسي (englishSlug من الجدول) و`/collection/latest-news` إلى الرئيسية. روابط AMP القديمة (`/amp/<path>` و`/amp/story/<path>`) تُحل كالمسار الداخلي نفسه (قديم أو عربي أو news) أو تذهب إلى `/article/<slug>` مباشرة؛ ما لا يُحل يسقط إلى 404 الحقيقي أعلاه. الروابط القصيرة (`/sF6gde`) لا مقابل لها في `legacy_redirects` ولا `legacy_slug`، فتبقى 404.
- **روابط إنجليزية قديمة لأخبار عربية (2026-09-26):** قبل 2026-07-30 كان كل خبر عربي يعلن hreflang="en" إلى `/en/article/<englishSlug>` حتى بلا ترجمة، فتراكم نحو 300 ألف 404 في Search Console. `computeSlugRedirect` يحوّل الآن `/en|ur/article/<slug>` الذي لا يطابق صفًا في `en_articles`/`ur_articles` لكنه خبر عربي منشور: إلى الترجمة الإنجليزية المنشورة إن وُجدت (`resolveEnSiblingSlug`) وإلا إلى `/article/<slug>`. ما لا يطابق شيئًا يبقى 404.
- خارج هذا التغيير عمدًا: رابط الأقسام الأساسي المقروء (ترحيل canonical)، lastmod لكل خريطة وعدد خرائط الأوردو، HSTS سنة، توحيد اسم العلامة، حظر زواحف التدريب، والأداء. قرارات أو قياس مطلوب أولًا.

## مواعيدك — HTML مبكر — 2026-09-27

- `GET/HEAD /mawaeed` يقدّم للزاحف HTML كاملاً من `functions/mawaeedPage.js` قبل قشرة SPA؛ الزائر يرى `MawaeedPage.tsx` داخل التطبيق. المسار مسجل في `spaTopLevelRoutes`. المسارات القديمة `/mawaeed/:slug` تحول 301 إلى صفحات الخدمة.
- `GET/HEAD /services/:id` يتبع المقال في العرض: القارئ يأخذ قشرة SPA (`client/src/pages/ServiceDatePage.tsx`). الزاحف، مع `SSR_ROUTES=on`، يأخذ `web-next/app/services/[id]` ويُقبل الرد فقط إذا احتوى `h1` وJSON-LD. عند سقوط SSR تُحقن الميتا من `buildServicePageEdgeMeta`. صفحات الكتالوج الخمس عامة ومفهرسة منذ 2026-10-16 (`index, follow, max-image-preview:large`) وتظهر في `sitemap-mawaeed.xml` وروابط `/mawaeed`، مع كاش HTML يشمل المنطقة. المعرّف غير المعروف يعيد 404 مع noindex,nofollow. التفاصيل في [`docs/systems/mawaeed/SYSTEM.md`](../mawaeed/SYSTEM.md).
- المصدر `GET /api/mawaeed` على Railway. الفشل 503 مع `noindex` و`no-store` ولا سقوط إلى القشرة. `dateModified` يأتي من JSON (`content_updated_at`) لا من ساعة الطلب.
- كاش المتصفح `private, no-cache`. `CDN-Cache-Control: public, max-age=60`. مفتاح Workers يضم المنطقة ووسم النشر حتى لا تختلط نسخة الرياض بمكة. المسح العادي لا يفرغ مفاتيح Workers المخصصة.


- **اكتشاف مواعيدك (2026-10-16):** الفوتر في SPA وSSR ونسخة الحافة يربط `/mawaeed` بنص «مواعيدك: الرواتب والإجازات». يعلن `robots.txt` خريطة `sitemap-mawaeed.xml` مباشرة، إضافة إلى ارتباطها بفهرس الخرائط. لا تغيير على قواعد زواحف التدريب أو حظر API.

- **ترويسات صفحات الخدمات (2026-10-16):** أُزيل حظر `/services/:id` القديم من Middleware وإعدادات headers في Next؛ ميتا `index, follow` وحدها لا تتغلب على `X-Robots-Tag: noindex`. تظل بيئة staging محمية وغير قابلة للفهرسة. اختبار `tests/web-next/serviceMiddlewareRobots.test.ts` يتحقق من مساري إعدادات headers وMiddleware.

- **تطابق مناطق التقويم (2026-10-16):** صفحة المدرسة في Next تقرأ `searchParams.region` وتطلب النموذج نفسه الذي يقرأه SPA؛ canonical ثابت بلا المنطقة. جميع الإدارات في نموذج API، ولا ينسخ SSR قائمة مستقلة.

## توافق القراءة مع وكلاء AI — 2026-10-21

- ترويسة `Content-Signal: search=yes, ai-input=yes, ai-train=no` تضاف إلى HTML العام الناجح في Pages، بما فيه cache hit والمسار البديل، مع `Vary: Accept`. تستثنى الطلبات ذات بيانات الدخول ومسارات/استجابات noindex والمضيف غير الأساسي والأخطاء. السياسة تطابق robots وai-policy؛ لا تصريح تدريب جديد.
- `ChatGPT-User` و`Claude-User` و`Perplexity-User` تختار SSR مثل زواحف البحث القائمة. طلب Markdown الصريح المؤهل يختار HTML كاملًا ليحوّله Cloudflare خارجيًا؛ الوسيط لا ينتج Markdown بنفسه. تفاوض Accept يحترم q=0 وأفضلية HTML، ويفصل الكاش بعلامة `m` عن `b` و`h`.
- اختيار العرض ليس مصادقة ولا إثبات هوية؛ لا تجاوز WAF أو صلاحيات الحساب. Cookie وAuthorization يستثنيان من اختيار SSR وإضافة Content-Signal؛ كاش SPA القائم دون تغيير. صفحة meta noindex تعلنها كذلك في X-Robots-Tag حتى لا يناقضها Content-Signal.
- `/api/rss/articles` و`/api/rss/articles/category/:slug` و`/api/rss/articles.json` تستخدم `englishSlug || slug` في رابط المقال. RSS guid وJSON Feed id يحتفظان بقيمهما السابقة لمنع تكرار العناصر. RSS المقالات يعالج CDATA وسمات XML بأمان. JSON Feed يعلن content_text من المقتطف العام أو العنوان عند غيابه وفق الإصدار 1.1، دون جلب المتن الكامل. لا تغيير على التصفية أو نطاق البيانات ولا على عقود API للموبايل؛ خلاصات podcast وOPML خارج الإصلاح.
- الاختبارات: `edgeAiReadiness.test.ts` و`rssFeedReadiness.test.ts` مع حراس SSR القائمة. معيار القبول الإنتاجي وحدود هدف 98% في [معيار جاهزية AI](../../ai-readiness-acceptance-ar.md). الاختبارات المحلية لا تثبت تحويل Cloudflare أو وصول الزواحف الحقيقي قبل نشر النسخة وفحصها.

## اكتشاف دليل المحتوى للوكلاء — 2026-10-21

- استجابة الصفحة الرئيسية `https://sabq.org/` الناجحة (`200` و`text/html`، بطلب `GET/HEAD`) تعلن `Link: <https://sabq.org/llms.txt>; rel="describedby"; type="text/plain"`. الدليل ثابت ومتاح للعامة؛ يشرح سياسة الاستخدام ويربط الأقسام وخرائط الموقع وRSS.
- تضيف طبقة `onRequest` الخارجية في Pages العلاقة بعد اختيار الاستجابة، فتشمل SPA وSSR وضربات كاش HTML. تُحفظ ترويسات `Link` القائمة (مثل preconnect/preload) دون استبدال، ولا تتكرر العلاقة التي تضيفها الطبقة.
- لا تُضاف العلاقة إلى المضيفات غير الأساسية أو الصفحات الخاصة أو API أو الأصول أو الردود غير HTML أو الأخطاء والتحويلات. لا تغيير على الجسم أو حالة الرد أو سياسة الكاش أو ترويسات الأمن.
- لا تغيير على robots.txt أو سياسة منع التدريب أو DNS أو صلاحيات API. لا يُعلن كتالوج API أو بروتوكول وكلاء غير متحقق منه لرفع نتيجة الفحص.
- التحقق: `tests/unit/pagesAgentDiscovery.test.ts` يغطي وصول الترويسة عبر المعالج والحفاظ على العقود القائمة. نتيجة الأداة الخارجية لا تُعد مرتفعة حتى نشر Pages وإعادة فحص `Content Site`؛ الدرجة المتوقعة مشروطة بنجاح بقية الفحوص وبطريقة احتساب الأداة.

## فهرس الخدمات الثابت للوكلاء — 2026-10-22

- `client/public/.well-known/agent-index.json` هو فهرس مؤسسي محلي بالمخطط
  `sabq.agent-index.v1`، وليس معيارًا عامًا. يصف قراءات HTTPS العامة والخلاصات
  (RSS وJSON Feed) ودليل `llms.txt` وسياسة الاستخدام فقط. دلالة `public-get`
  هي طلب HTTPS عام بـ`GET` دون أن يضيف الفهرس مصادقة أو صلاحية جديدة.
- يعلن `policy.content_signal` القيم `search=yes, ai-input=yes, ai-train=no`،
  ويلزم الإسناد باسم «سبق» ورابط المقال المباشر، مع حد تقريبي للملخص القصير
  (نحو 150 كلمة) كما في سياسة الاستخدام. لا يعلن الفهرس MCP أو A2A أو OAuth ولا يضيف
  مسارات خاصة؛ جميع روابطه أصلها `https://sabq.org`.
- `docs/agent-discovery-dns-ops-ar.md` يوثق سجل SVCB تجريبيًا اختياريًا؛
  `key65400` تعيين private-use محلي وليس معامل DNS قياسيًا. لا تغيير DNS ضمن
  الكود، ولا يُضاف السجل قبل نشر Pages والتحقق من JSON والروابط وCloudflare.
- هذا الفهرس لا يغيّر `server/agentReady.ts` أو بطاقة MCP الحالية؛ أي إعلان
  MCP يحتاج تنفيذًا مستقلًا قبل توثيقه.

## نسخة Node في web-next — 2026-10-21
- `web-next/Dockerfile` مثبّت على وسم صريح (بدأ بـ`node:22.23.4-alpine`) بدل الوسم المتحرك `node:22-alpine`، بعد إصدار Node الأمني في 2026-10-21 (Brotli RCE وتجاوز تحقق اسم المضيف في TLS). التثبيت يجعل كل بناء على Render قابلًا للتحقق. أي ترقية لاحقة تغيّر الوسم صراحةً وتُراجع مع `platform-runtime` (صورة الـAPI وCI على 24.22.1). رُفع إلى `node:22.23.5-alpine` في 2026-11-12 مع إصدار نوفمبر الأمني (الـAPI وCI إلى 24.22.3).

## كاش Pages لتقليل bandwidth على Render — 2026-10-22 (محدّث 2026-10-23)
- Render يحاسب على الخروج (0.15$/GB بعد 25 GB)، وكانت أغلب طلبات `/api` من Pages تصل الأصل. `cachedJson` يقبل TTL رقمًا أو دالة على الحمولة: `seo-meta` و`slug-redirect` يُحفظان 60ث للإجابة المحسومة، و10ث لما يحجب الصفحة (noindex، not found، gone، redirect) حتى يظهر الخبر المنشور حديثًا سريعًا.
- `FULL_QUERY_API_CACHE_ROUTES` في `functions/_middleware.js` يضيف قراءات عامة للمجهول: `v1/homepage` و`v1/news/paginated` و`v1/live` و`v1/articles` (15ث)، `v1/sections` و`sports/competitions` (300ث)، `v1/trending` وstories، opinion (القائمة وrelated/category)، reporters/:slug، economy/snapshot، audio-bulletin/current (30ث)، muqtarab/topics/featured، mawaeed، shortlinks/article (300ث)، لطلبات GET فقط. مفتاحها يحفظ الاستعلام كاملًا مرتبًا ومعه `Origin` الطلب دائمًا (`absent` أو `present:`) لأن CORS يعكسه. بقية المسارات صارت تحفظ الاستعلام كاملًا أيضًا (القسم التالي). نتائج المباريات الحية (`sports/today` و`rsl/hero`) ليست في هذه القائمة، بل في الكاش المشترك `cloudflare-worker/public-api-burst-cache.js` منذ 2026-10-24: يتبع مدة الأصل (5ث أثناء المباراة) ولا يحفظ شيئًا مع no-store، ومفتاح `sports/today` يحمل لغة الرد مثل كأس الملك. الكوكي والتفويض و`_nc`/`_t` وno-cache تتجاوز الكاش كما في بقية المسارات. الحارس: `edgeAuditGuards.test.ts` و`edgeMetadataBudget.test.ts`.
- **خرائط الموقع على الحافة (2026-10-24):** `sitemap.xml` و`sitemap-*.xml` كانت تمر إلى Render بلا كاش (نحو خُمس ما ليس فيديو). `getApiCacheTtl` يحفظها الآن ساعة لطلبات GET المجهولة، وتحدّها `s-maxage` الأصل (180ث لـ`sitemap-news.xml`). مفتاحها الرابط المجرد، فيصله مسح النشر. بلا مهلة 10ث، لأن الجزء البارد يُبنى عند الطلب. ورد slug-redirect العادي («لا تحويل») يُحفظ 5 دقائق بدل دقيقة، والتحويل وgone يبقيان 10ث. و`.webmanifest` صار ملفًا ثابتًا فلا يطلب ميتا SEO. الحارس: `edgeAuditGuards.test.ts`.
- **نسخة مركزية لخرائط الموقع (2026-10-24):** كاش Pages منفصل في كل موقع من مواقع Cloudflare، والزواحف تطلب الخريطة نفسها من مواقع كثيرة في الدقيقة نفسها. لذلك بقيت خرائط المقالات (نحو 47 KB للملف) قرابة 31% من بايتات Render. صار Pages يطلب الخرائط من وسيط `api.sabq.org` عبر الربط المباشر `API_EDGE` (Service binding إلى `sabq-api-origin`، في إعدادات مشروع Pages وليس في المستودع) من خلال `sitemapEdgeService` و`fetchSitemapViaEdge`. الوسيط يعمل من موقع واحد (aws:us-east-1) ويحفظ نسخة واحدة في `cloudflare-worker/sitemap-edge-cache.js`. لا يصلح `fetch` عادي إلى `https://api.sabq.org` من Pages: Cloudflare لا يشغّل Worker المسار لطلب من داخل النطاق نفسه، فيذهب الطلب إلى Render مباشرة (تبيّن ذلك بعد #1977). مدة الحفظ min(s-maxage الأصل، يوم)، فتبقى `sitemap-news.xml` على 180ث. الإصابة تمرر الوقت المتبقي فقط في `s-maxage`، فلا تتجاوز نسخة Pages فوقها صلاحية الأصل. لا تُحفظ إلا استجابة 200 من نوع XML عامة، بلا Set-Cookie، وحتى 10 MiB. تُحذف الكوكيز وترويسات If-None-Match/If-Modified-Since من طلب الجلب، والطلبات المتزامنة تشترك في جلب واحد. دون الربط، أو مع `SITEMAP_EDGE=off`، أو عند خطأ أو 5xx من الوسيط، تذهب الخرائط إلى `API_ORIGIN` كما كانت. ملاحظة: مسح النشر لا يصل نسخة الوسيط، فقد تتأخر `sitemap-news.xml` حتى 180ث بعد النشر، وهي مدة الأصل نفسها. الحارس: `sitemapEdgeCache.test.ts`.
- **خرائط الأرشيف العربية ليوم (2026-12-22):** `sitemap-articles-1..500.xml` فقط ترسل `s-maxage=86400`؛ كانت تُبنى نحو 20 ألف مرة يوميًا (29% من وقت القاعدة) لأن كاش الست ساعات في Redis غير مفعّل في الإنتاج. بقية الخرائط على مددها، والخبر الجديد يُكتشف من `sitemap-news.xml` (48 ساعة) لا من الأرشيف. الخبر المحذوف قد يبقى في خريطته حتى يوم، ورابطه يعيد 404/410 فورًا. نسخة Pages لكل موقع تبقى ساعة، و`max-age` للزائر لا يتجاوز ساعة. الحد اليومي في الوسيط `sabq-api-origin`، ويُنشر يدويًا منفصلًا عن الدمج؛ بدونه يبقى السقف ساعة.
- **بروكسي `proxyToApi` و`caches.default` لطلبات GET المجهولة (2026-10-23):** لأي طلب `GET /api/*` مجهول غير شخصي (`isAnonymousCacheableApiGet`: بلا كوكي جلسة `connect.sid`، بلا `Authorization` أو `x-session-id`، وليس `/api/admin` ولا `/api/auth` ولا مسارات الحساب/الإشعارات/المفضلة/الولاء)، يمرّر `proxyToApi` الخيار `cf: { cacheEverything: true }`، ويحفظ `handleRequest` الاستجابة في `caches.default` بمفتاح الـ URL الكامل المرتب (`apiCacheKey`) مع احترام `s-maxage` الموجب القادم من الأصل (`originPublicSmaxAge`) وعدم تخزين أي استجابة تحمل `Set-Cookie` أو `private` أو `no-store` أو `no-cache`.
- 2026-10-22 (الجولة الثانية): صوت «استمع» `/api/articles/:slug/summary-audio` يُحفظ على حافة Pages 600ث للمجهول (0.6 إلى 1.3 MB للطلب، وكان 5 إلى 8% من خروج Render). تغيير الصوت أو المزوّد يصل الحافة خلال 10 دقائق. المدخل يحمل `timeoutMs: 0` فيبقى آخر محاولة للأصل بلا مهلة (`apiProxyTimeoutMs`) لأن التوليد الأول قد يتجاوز 10ث، وبقية القراءات المحفوظة تبقى بمهلة 10ث. ويحمل `lastGood: false` فلا نسخة 24 ساعة له (`apiLastGoodAllowed`). ما جاء من كاش وسيط `api.sabq.org` ومعه `Age` يُحفظ لما بقي من مدة المسار (`remainingApiCacheTtl`) حتى لا تتراكم الطبقتان، وتُحذف `CDN-Cache-Control` من النسخة المحفوظة لأنها تتقدم على Cache-Control (كانت `no-store` الأصل تمنع حفظ الصوت، و600ث الوسيط تتجاوز المدة الباقية). ويحمل `requireHeader` فلا يُحفظ إلا رد عليه `X-Sabq-Article-Published: 1` (`apiAnswerShareable`). مشغل الويب لم يعد يطلب `no-store`، وتطبيق iOS يأخذ الكاش نفسه من وسيط `api.sabq.org` (`auth-rbac`).

## تدقيق أمني لحافة Cloudflare — 2026-10-22
- **seo-meta لغير المنشور:** معالجات `/article` و`/opinion` و`/en/article` و`/ur/article` و`/gulf/:id` وموضوع مُقترب تعامل الصف غير المنشور كالمفقود (`publishedRow` في `edgeMeta.ts`)، فيعود الميتا الافتراضي مع `noindex, follow`. كان المسار العام يكشف عنوان المسودة والمجدول والمؤرشف وملخصه وصورته وكاتبه وموعد نشره، بينما `seo-bundle` يرد 404. `/omq/:id` يعامل التحليل غير المنشور (ومنه `completed`) كالمعرّف المفقود، كما يفعل `/api/omq/:id`. أثر جانبي مقبول: رابط مسودة يُشارك قبل النشر يظهر ببطاقة الموقع العامة.
- **مفتاح كاش Pages للـ API:** `apiCacheKey` يحفظ الاستعلام كاملًا مرتبًا لكل المسارات، ويُسقط فقط `_nc` و`_t` و`utm_*` و`fbclid` و`gclid` وأسماء `__sabq_*` المحجوزة للحافة. القائمة الثابتة القديمة (8 معاملات) أسقطت `status` و`locale` و`excludeId` والمعاملات المكررة، فكان زائر يختار ما يراه القراء المجهولون (مثل `/api/categories/smart?status=`). بُعد `Origin` يُضاف حين يوجد؛ وبدونه يبقى المفتاح الرابط المجرد الذي يطهّره `purgeArticle` و`purgeHomepage` و`purgeCategory`.
- **نسخة الطوارئ (last-good):** تبقى لمسارات المقال، بقرار المالك في 2026-10-22: صفحة المقال تبقى متاحة عند تعطل الأصل أو اختناقه وقت العاجل. رد JSON بـ404 أو 410 من الأصل يحذف نسختي ذلك الطلب في الموقع (الطازجة ونسخة 24 ساعة)، ومع المقال قراءاته الست (`ARTICLE_API_SUBREADS`). صفحة 404 من المنصة (HTML) لا تحذف شيئًا. الخطر المتبقي: موقع Cloudflare لم يصله طلب للمقال بين سحبه ووقوع عطل خلال 24 ساعة. تطهير شامل لها يحتاج وسوم Cache-Tag؛ توثيق Cloudflare لا يضمن أن تطهير الرابط المفرد يصل إلى نسخ Cache API.
- الحارس: `edgeAuditGuards.test.ts` (المفتاح، والحذف عند 404، وبقاء النسخة عند 404 المنصة) و`edgeSeoReadiness.test.ts` (seo-meta لغير المنشور).

## أرشفة النسخة الإنجليزية (2026-11-16)
- النشر اليدوي من لوحة الإنجليزي (`POST`/`PATCH /api/en/dashboard/articles`) يستدعي `queueEnBotDraftSurfaceEffects(..., "publish")` عند الانتقال إلى `published`: مسح كاش `sitemap-news` في الذاكرة وعلى الحافة، إبطال `__sitemapEnArticles*`، وإشعار IndexNow. قبلها كان هذا لمسار الترجمة والبوت فقط.
- `/` و`/en` تعلنان hreflang متبادلًا (`ar`، `en`، `x-default` = العربية): في `web-next/app/page.tsx` وفي معالج `/en` داخل `edgeMeta.ts`. تذييل web-next يحمل رابطًا قابلًا للزحف إلى `/en`.
- كاتب الخبر الإنجليزي في JSON-LD: إن كان اسم الحساب بلا حروف لاتينية (حساب «صحيفة سبق») يُعلن `Organization` باسم "Sabq News".
- مؤجل: رسم `/en` و`/en/category/*` من الخادم للزواحف (ما زالت قالب SPA مع قائمة روابط دلالية).
- **مطابقة صفحة الخبر الإنجليزي للعربي (2026-11-16، جولة ثانية):** `seo-bundle?lang=en` يعيد الآن `category` و`categoryHref` (`/en/category/<slug>`) و`categoryLatest` (8 أخبار من القسم نفسه، أو أحدث الإنجليزي إن كان الخبر بلا قسم) و`articleSection` في JSON-LD. قبلها كانت صفحة الزاحف للخبر الإنجليزي بلا أي رابط داخلي. مسار التنقل (BreadcrumbList) يبدأ من `/en`.
- **خلاصة RSS إنجليزية:** `/api/rss/en/articles` (نظير `/api/rss/articles`)، معلنة في `<link rel="alternate">` لصفحات الخبر الإنجليزي، وتُمسح من الحافة عند النشر.


## تقرير البحث الأسبوعي من Search Console (2026-11-24)
- الصفحة `/dashboard/seo-weekly` (`client/src/pages/dashboard/SeoWeeklyReport.tsx`) والـAPI `/api/admin/seo-weekly/*` (`server/routes/seoWeekly.ts`) للمسؤول ومدير النظام (`"*"`) فقط.
- الخدمة `server/services/seoWeeklyService.ts` تقرأ Search Console API (مجاني) بحساب الخدمة نفسه لـ Indexing API (`GOOGLE_INDEXING_CLIENT_EMAIL` / `GOOGLE_INDEXING_PRIVATE_KEY`، أو `GSC_CLIENT_EMAIL` / `GSC_PRIVATE_KEY` إن وُضعا) بنطاق `webmasters.readonly`. الموقع `GSC_SITE_URL` (الافتراضي `sc-domain:sabq.org`). شرط العمل: تفعيل Google Search Console API في مشروع حساب الخدمة، وإضافة حساب الخدمة مستخدمًا «مقيّدًا» في Search Console.
- المنطق النقي في `shared/seoWeekly.ts`: الفترة مثبتة على أحد التقرير (آخر أحد بتوقيت الرياض): 7 أيام تنتهي قبله بثلاثة أيام (تأخر بيانات Google) مقارنة بالسبعة قبلها، فالتحديث اليدوي خلال الأسبوع يعيد الفترة نفسها، والمقارنة مع تقرير الأسبوع السابق بالضبط (period_end = بداية المقارنة − 1)؛ ثلاث فرص بقواعد ثابتة من ثلاثة مسارات (صفحات ثابتة بظهور عالٍ ونسبة نقر أقل من نصف المتوقع لموضعها، قسم نزلت نقراته 10% فأكثر، صفحات /en في المواضع 8–20)، والرئيسية والأخبار لا تُقترح أبدًا (المحتوى تحريري). الأخبار تظهر في «عناوين نجحت» فقط.
- جدول `seo_weekly_reports` (صف لكل أسبوع، `period_end` فريد، القرارات داخل `payload`)، SQL: `migrations/20261124_seo_weekly_reports.sql`.
- المهمة `server/jobs/seoWeeklyJob.ts`: كل أحد 9:00 بتوقيت الرياض على القائد، لا تكرر التقرير ولا البريد. البريد يذهب إلى `SEO_WEEKLY_REPORT_EMAILS` (قائمة مفصولة بفواصل)؛ بدونه لا بريد.
- لا تنفيذ آلي ولا طلبات فهرسة: «اعتمد التجربة» يسجل القرار فقط، والتنفيذ بيد الفريق، والقياس في تقرير الأسبوع التالي مع اقتراح (نكمل/نمدّد/نوقف) والحكم للمسؤول.

## سرعة الأرشفة في Google — 2026-12-11
- **الهدف:** مؤشر «نسبة الأخبار المؤرشفة خلال 10 دقائق من نشرها». المهمة `server/jobs/seoIndexCheckJob.ts` كل دقيقة على القائد، والخدمة `server/services/seoIndexCheckService.ts`، والمنطق النقي في `shared/seoIndexChecks.ts`.
- **الفحص:** URL Inspection API (`urlInspection.index.inspect`) بحساب الخدمة والخاصية نفسيهما في تقرير البحث الأسبوعي (`accessToken` و`GSC_SITE` من `seoWeeklyService.ts`، نطاق `webmasters.readonly`). لا يطلب فهرسة ولا يغيّر شيئًا في Search Console. الأخبار المرشحة هي شروط `sitemap-news.xml` نفسها (منشور، بعنوان، تاريخ نشره مضى) للعربي والإنجليزي والأردي، والرابط `englishSlug || slug` بمسار الخريطة.
- **المواعيد:** `10m` مستحق من 10 إلى 25 دقيقة بعد النشر، و`60m` من 60 إلى 90 دقيقة. ما يفوت نافذته (إعادة تشغيل، نفاد الحصة، توقف) يُسجل `missed` دون استدعاء، فلا تدخل نتيجة متأخرة في نسبة الـ10 دقائق. التأخر يُعاد حسابه بالوقت الفعلي قبل كل طلب. «مؤرشف» = `verdict = PASS` فقط.
- **الاستدراك:** الدورة العادية تنظر في آخر 95 دقيقة. بعد الإقلاع أو انتهاء توقف، وكل نصف ساعة، تنظر في آخر 26 ساعة (لا قبل أول نشاط للمهمة) فتُسجَّل المواعيد الفائتة `missed` بدل أن تختفي من التغطية.
- **الحصة:** حد Google للخاصية 2000/يوم و600/دقيقة. السقف عندنا 1200 في 24 ساعة متحركة (`SEO_INDEX_CHECKS_DAILY_CAP`) و20 في الدورة. 429 يوقف الدورات 15 دقيقة. 403 أو واجهة معطلة يُسجَّل صفًا (`status=error`، `error_code=no_access|api_disabled`) ويوقف الدورات 6 ساعات على القائد ويرسل تحذيرًا واحدًا إلى Sentry (`subsystem: seo-index-checks`)؛ `accessProblem` في الملخص يُقرأ من الجدول فتراه النسختان. `SEO_INDEX_CHECKS=off` يوقف المهمة كليًا. الاستهلاك المتوقع نحو 350 فحصًا يوميًا (قرابة 175 خبرًا).
- **الصلاحية:** صفحة مساعدة Search Console تعطي المستخدم المقيّد في URL Inspection «Fetch only» (عرض النتيجة دون طلب فهرسة). إن رد Google بـ403 يظهر السبب في `accessProblem` بالملخص، والحل ترقية حساب الخدمة إلى «Full user»؛ القرار للمسؤول.
- **الجدول:** `seo_index_checks` (صف لكل خبر وموعد، فريد على `language, article_id, slot`، إضافة فقط)، SQL: `migrations/20261211_seo_index_checks.sql`. الكود يتحقق من وجود الجدول قبل أي كتابة (`to_regclass`) ويعيد الفحص كل ساعة، فلا أخطاء إن سبق الدمج تنفيذ الملف.
- **القراءة:** `GET /api/admin/seo-weekly/indexing-speed?days=7` (المسؤول ومدير النظام) يعيد لكل يوم نشر بتوقيت الرياض: عدد الأخبار، ونسبة المؤرشف عند 10 دقائق وعند ساعة (المقام الفحوص المكتملة، مع عدد `missed` والأخطاء)، ووسيط الدقائق من النشر إلى أول زحف (`lastCrawlTime`). `GET /api/admin/seo-weekly/indexing-speed/access` يفحص الصلاحية برابط الرئيسية (يستهلك فحصًا واحدًا). لا واجهة في اللوحة بعد (تحتاج نموذجًا معتمدًا).
- **استعلام قراءة مباشر** (للمتابعة اليومية عبر Neon):
  ```sql
  SELECT (published_at + interval '3 hours')::date AS day,
         count(DISTINCT language || article_id) AS articles,
         round(100.0 * count(*) FILTER (WHERE slot = '10m' AND status = 'ok' AND verdict = 'PASS')
               / nullif(count(*) FILTER (WHERE slot = '10m' AND status = 'ok'), 0), 1) AS pct_10m,
         round(100.0 * count(*) FILTER (WHERE slot = '60m' AND status = 'ok' AND verdict = 'PASS')
               / nullif(count(*) FILTER (WHERE slot = '60m' AND status = 'ok'), 0), 1) AS pct_60m,
         count(*) FILTER (WHERE status = 'missed') AS missed,
         count(*) FILTER (WHERE status = 'error') AS errors
  FROM seo_index_checks
  WHERE published_at >= now() - interval '7 days'
  GROUP BY 1 ORDER BY 1 DESC;
  ```
- **حدود القياس:** يقيس فهرس Google البحثي كما تعلنه الأداة، لا ظهور الخبر في Google News تحديدًا، وقد تتأخر بيانات الأداة دقائق عن الفهرس الفعلي. الحارس: `tests/unit/seoIndexChecks.test.ts`.

## صمود SSR للزواحف وتوسيع التغطية العربية — 2026-11-30
- **تقليص أخطاء 500/503 في `web-next/lib/seoBundle.ts`:** إعادة محاولة سريعة واحدة (150ms، بمهلة 2.2s لكل محاولة ضمن مهلة 5s في Pages) على ردود 502/503/504 العابرة الناتجة عن تغيّر `seoCacheGeneration` أثناء النشر، مع كاش `last-good` محدود في الذاكرة (300 إدخال، 10 دقائق) يُستخدم فقط عند فشل الأصل بـ 5xx/مهلة، ويُحذف فوراً عند أي 404 حقيقي حتى لا يعود مقال مؤرشف/مسحوب.
- **نقل `/opinion/:slug` و`/reporter/:slug` و`/muqtarab/:angleSlug` و`/muqtarab/:angleSlug/topic/:topicSlug` إلى `web-next` SSR:** أُضيفت نقاط `seo-bundle` لها في `server/routes/edgeMeta.ts` (مغطاة بـ `seoProjectionCacheMiddleware`)، وأُنشئت صفحاتها في `web-next/app/`، وربُطت في `isSsrPath` و`hasUsableSsrHtml` داخل `functions/_middleware.js`.
- الحارس: `tests/unit/seoBundleResilience.test.ts`.

## توحيد الأرشفة الثلاثية (AR / EN / UR) — 2026-11-30
- **مراكز اكتشاف الأردية وروابط اللغات:** نُقل `/ur` إلى معالج ديناميكي يحقن `semanticHtml` بأقسام الأردية وآخر 60 خبراً وروابط النسخ الشقيقة، وحُدّث `/ur/category/:slug` لحقن آخر 40 خبراً في القسم. أُضيف رابط `/ur` في `web-next/components/SiteFooter.tsx` و`ur` في `hreflang` الرئيسيات الثلاث، وصُحِّح `BreadcrumbList` للأردية في `ArticleView.tsx`.
- **حافة Pages (`functions/_middleware.js`):** أُضيف `isIndexNowKeyPath` لتمرير `/{INDEXNOW_KEY}.txt` إلى الـ API، وحذف JSON-LD وRSS العربي على `/en*` و`/ur*` مع حقن RSS الموافق للغة، ودعم `?page=N` لـ `/en|ur/category/:slug`، وتوطين صفحة `410 Gone`.

## توحيد روابط الأقسام الداخلية وتوافق slugRedirect — 2026-12-02
- **الروابط الداخلية للأقسام (`englishSlug || slug`):** استكمالًا لتحويلات 301 في #2321، وُحّدت روابط الأقسام العربية في مكوّنات SPA العامة (`Footer`, `CategoryPills`, `CategoriesDirectory`, `QuadCategoriesBlock`, `ArticleDetail`, `InfographicDetail`, `InfographicMetaPanel`, `LiteSidebar`, `ArchivePage`) مع إرجاع `englishSlug` إضافيًا في `/api/blocks/quad-categories` لإزالة الروابط الداخلية المؤدية إلى `/category/saudi` وأشباهه وتفادي قفزات 301 وتضارب canonical.
- **توافق التشغيل المفرد (`server/middleware/slugRedirect.ts`):** أُزيل قيد `containsArabic` عن مسار `/category/:slug` ليطابق سلوك `edgeMeta.ts` في تحويل أي `slug` غير مطابق لـ `englishSlug` بـ 301. الحارس: `tests/unit/slugRedirectQuery.test.ts`.
- **عناوين وروابط محوري الرياضة ودوري روشن (`/sports` و`/roshn`):** حُدّث `<title>` و`description` لمطابقة نية البحث السعودية («مباريات اليوم»، «الدوري السعودي»، «دوري روشن»، «جدول المباريات والترتيب») مع حقن روابط محاور رياضية قابلة للزحف في `semanticHtml` وربطهما من `semanticHtml` للرئيسية دون استعلامات إضافية. بقي `/moment-by-moment` و`/news` دون تعديل لوقوعهما داخل نافذة قياس تجارب نوفمبر 2026 (قاعدة التبريد 60 يومًا). الحارس: `tests/unit/edgeSeoReadiness.test.ts`.
- **خرائط الأقسام وRSS و301:** أُضيفت أقسام `en_categories` و`ur_categories` النشطة إلى `sitemap-categories.xml` (`categories_v2`)، وخلاصات `/api/rss/ur/articles(.json)` و`/api/rss/en/articles.json`، وتحويل 301 للمسارات المكررة `/ar/privacy|terms|accessibility-statement`. الحارس: `tests/unit/trilingualEdgeSeo.test.ts`.

## إغلاق فجوات التحويل 301 وSoft 404 والروابط الداخلية — 2026-12-02
- **تحويل 301 للـ `slug` غير العربي المكرر (`server/routes/edgeMeta.ts`):** `computeSlugRedirect` يحوّل الآن 301 إلى `englishSlug` حتى للـ slugs اللاتينية المختلفة عن `englishSlug` في `/article/:slug` (للمنشور)، `/en|ur/article/:slug` (للمنشور)، و`/category/:slug`. المسارات غير المنشورة لا تُحوَّل فتصل مباشرةً إلى `410 Gone` دون قفزة إضافية.
- **404 حقيقي بدل `200 + noindex` في `/api/edge/seo-meta`:** عند عدم مطابقة سجل في `ROUTE_HANDLERS` يُعاد `notFoundMeta(path)` (`status: 404`, `canonical: ""`, `robots: "noindex, follow"`) بدل قشرة 200 بـ `defaultMeta`، مع إبقاء `/omq/stats` على `defaultMeta("/omq/stats")` كصفحة SPA صالحة (200).
- **توحيد الروابط الداخلية على `englishSlug || slug`:** في `server/agentReady.ts` و`server/socialCrawler.ts` وبطاقات الأقسام في `server/routes.ts` ومكونات الرأي والرياضة والمونديال في `client/src/`، لتفادي توليد روابط 301 أثناء الزحف. الحارس: `tests/unit/edgeSeoReadiness.test.ts`.

## خرائط أخبار Google لكل لغة — 2026-12-12
- **المسارات:** `/sitemap-news.xml` للعربي فقط (الرابط المسجّل في Search Console لا يتغير)، و`/sitemap-news-en.xml` و`/sitemap-news-ur.xml`. معلنة في `robots.txt` وفي فهرس `sitemap.xml`. الكود: `server/routes/newsSitemap.ts` (المسارات)، `server/services/newsSitemapService.ts` (القراءة)، `server/utils/newsSitemap.ts` (بناء XML النقي). خرج المعالج من `routes.ts` فانخفض سقف `max-lines`.
- **اسم المطبوعة:** `<news:name>` واحد للغات الثلاث: «صحيفة سبق الإلكترونية» (`NEWS_PUBLICATION_NAME`). Google يشترط مطابقته لاسم المطبوعة كما يظهر على أخبارها في news.google.com. في 2026-12-12 كانت أخبار `sabq.org/en` تظهر هناك بهذا الاسم لا «Sabq News»، والأردية لا تظهر. قبلها كانت الخريطة الواحدة تعلن «Sabq News» للإنجليزي و«سبق نیوز» للأردو. `og:site_name` وناشر JSON-LD للإنجليزي والأردو لم يتغيرا.
- **ما لم يتغير:** نافذة 48 ساعة، شروط الخبر (منشور، تاريخ نشره مضى، عنوان غير فارغ)، الرابط `englishSlug || slug`، صيغة XML، `Cache-Control: public, max-age=180, s-maxage=180`، وكاش الذاكرة 3 دقائق (نسخة لكل لغة، و`clearNewsSitemapMemoryCache()` يسقطها كلها). الحد 1000 خبر لكل خريطة بدل 800/100/100 داخل ملف واحد.
- **المسح عند النشر:** النشر العربي يمسح `/sitemap-news.xml` من الحافة كما كان. نشر الإنجليزي من البوت أو اللوحة (`enBotDraftPublishEffects.ts`) والترجمة الإنجليزية المنشورة (`enArticleTranslationService.ts`) يمسحان `/sitemap-news-en.xml` و`/en` و`/api/rss/en/articles` (على أصلَي الموقع والـ API) من الحافة، إضافةً إلى مسار المقال وميتا الحافة الخاصة به عبر `enDiscoveryPurgeUrls`. الترجمة الأردية تسقط كاش الذاكرة فقط، كما كانت.
- **القياس:** أثر التغيير يُقرأ من `seo_index_checks` (نسبة الإنجليزي والأردو عند 10 دقائق وعند ساعة) قبل الدمج وبعده. الحارس: `tests/unit/newsSitemap.test.ts`.

## صفحات الخدمات والاكتشاف المبكر

- يضمّن مسار Express الاحتياطي للصفحات التعريفية للخدمات متن الدليل عبر `renderGuideSemanticHtml` مثل مسار الحافة. يظلّ عرض الأسئلة والخطوات متاحًا عند تعذّر تحميل الأخبار. تُطابق التغطية داخل الدليل الخبر بالقاعدة نفسها التي تُظهر رابط الدليل في الخبر.

- `/publishers` صفحة عامة عربية في SPA وweb-next مع بيانات Service، واختيار رصيد أخبار أو نشر لمدة محددة. رابط العرض يملأ طلبًا قابلًا للتعديل في `/contact?service=publishers` من دون إرسال. تسجيل الناشر يبقى ضمن `/publisher/` المستبعد من الفهرسة والكاش المشترك.
- يتضمن `/sitemap-static.xml` صفحتي `/publishers` و`/advertise`، وتصل إليهما روابط التذييل والتعريف والتواصل. تعتمد نسخة الإعلان المبكرة على القراءة العامة لنظام الإعلانات. لا تتضمن صفحة النشر أسعار الاتفاقيات الخاصة.
- عند تمرير `homepage=1` تقرأ قائمتا الأخبار الإنجليزية والأردية شروط الظهور نفسها المستخدمة في بيانات الصفحة المبكرة.
- تتبادل الرئيسيات بدائل اللغات الثلاث وx-default. تختار النسختان المترجمتان المقدمة من أول عشرين مادة بقواعد `shared/editionHero.ts`. تختار العربية غلاف الإنفوجرافيك عبر دالة البطاقة نفسها. يتبع الرأي دوران قائمة اليوم ثم أحدث يوم سابق.
- تتبع الصفحة العامة اختيار الباقة والنقر على طلب العرض والتسجيل باستخدام سياسة التحليلات الحالية. [القياس التجميعي](COMMERCIAL_METRICS.md) لا ينسب الدفعات إلى نقرات فردية. بعد النشر افحص الروابط النهائية والفهرسة وقارن الأداء حسب الجهاز والاستعلام بعد دورة قياس كاملة.
