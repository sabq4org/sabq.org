# سلاسل سبق (`thread-series`)

> آخر مراجعة: 2026-12-24 | المالك: التحرير (الإضافة والنشر) / المنصة (الصفحات والجمع)

## الغرض
أرشيف دائم لسلاسل التغريدات المميزة: يلصق المحرر رابطًا واحدًا، فيجمع «راوي» تغريدات الكاتب ويحفظ نسخة من الفيديوهات والصور في تخزين سبق، ثم تُنشر كقصة من أجزاء على `/threads`. النموذج المعتمد: https://claude.ai/artifact/SjZ69u24dhUeZTLNWLRqW2

## الحدود
- داخل النطاق: `/threads`، `/threads/:slug`، قسم الرئيسية، بطاقة آخر الخبر المرتبط، لوحة `/dashboard/threads`.
- مؤجل: شاشات أصلية في iOS وأندرويد (الروابط تفتح الويب)، النسختان الإنجليزية والأردية.
- الحقوق مسؤولية المحرر: لا يُضاف إلا ما تملكه سبق أو لديها إذن بنشره.

## نقاط الدخول
| الطبقة | المسار |
|--------|--------|
| Shared | `shared/threadSeries.ts` — الأنواع، تحقق zod، `buildSelfThread`، `tweetsToParts`، عبارات العدد |
| Backend | `server/routes/threadSeries.ts` (مسجّل في `splitRoutesIndex.ts`)، `server/services/threadSeriesService.ts`، `threadSeriesSource.ts` (الجمع من إكس)، `threadSeriesMedia.ts` (النسخ إلى R2) |
| Web | `client/src/pages/ThreadsPage.tsx`، `ThreadSeriesPage.tsx`، `client/src/components/threads/**`، `client/src/lib/threadProgress.ts`، `client/src/styles/threads.css` |
| اللوحة | `client/src/pages/dashboard/ThreadSeriesManagement.tsx`، `client/src/styles/threads-desk.css` |
| Edge / SEO | كاش `functions/_middleware.js`؛ معالجا `/threads` و`/threads/:slug` في `server/routes/edgeMeta.ts` |
| Schema | `thread_series`، `thread_series_parts`، و`migrations/20261224_thread_series.sql` |

## الواجهات
| الطريقة | المسار | الصلاحية |
|---------|--------|----------|
| GET | `/api/threads`، `/api/threads/:slug` | عام، `s-maxage=60` |
| GET | `/api/threads-linked` (معرّف الخبر ← بطاقة السلسلة) | عام، `s-maxage=300` |
| GET / POST | `/api/threads/admin/series` (`{url}`) | `articles.publish` |
| GET / PATCH | `/api/threads/admin/series/:id` | `articles.publish` |
| POST | `/:id/tweets` (`{url}`)، `/:id/parts/:partId/save` (202)، `/:id/publish`، `/:id/hide` | `articles.publish` |

## عقود مهمة / Gotchas
- **لا حذف:** السلسلة تُخفى (`hidden`) والجزء يُخفى (`is_hidden`). حساب `sabq_runtime` بلا DELETE.
- **القارئ يرى المحفوظ فقط:** جزء بحالة غير `saved` أو مخفي لا يظهر، والنشر مرفوض (409) ما دام جزء ظاهر لم يُحفظ.
- **الحفظ جزءًا جزءًا من اللوحة:** المتصفح يطلب `save` للجزء التالي ويتابع كل 1.5 ثانية. إغلاق الصفحة يوقف الأجزاء المنتظرة، وفتحها يكملها. «جارٍ الحفظ» أكثر من 5 دقائق يُعد متعثرًا ويُعاد.
- **الجمع:** إكس الرسمي (`X_API_BEARER_TOKEN`) بالبحث في المحادثة: الحديث لأقل من 6.5 أيام، والأرشيف الكامل لما قبلها. عند تعذره يصعد من التغريدة الملصقة إلى الأولى، ثم FxTwitter بالطريقة نفسها. لذلك إن وصلت التغريدة الأولى وحدها، **رابط آخر تغريدة** يجمع ما بينهما.
- **الملفات:** من `video.twimg.com` و`pbs.twimg.com` فقط وبلا تحويل، 100MB للفيديو و20MB للصورة، إلى حاوية صور الأخبار تحت `threads/`.
- **المتصدرة:** أحدث سلسلة منشورة مفعّلة للرئيسية، وإلا أحدث سلسلة. قسم الرئيسية لا يظهر بلا سلسلة مفعّلة.
- **مكان القارئ والمحفوظة** في جهازه فقط (`localStorage`)، بلا حساب ولا إرسال للخادم.
- **عنصر فيديو واحد** يبدّل مصدره بين الأجزاء حتى يستمر التشغيل على سفاري بعد أول ضغطة.

## الاختبارات
`tests/unit/threadSeries.test.ts`، `tests/unit/threadSeriesApi.test.ts`
