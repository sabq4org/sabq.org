# التقويم التحريري (`calendar`)

> آخر مراجعة: 2026-11-28 | المالك: editorial

## الغرض
«تقويم سبق» (أحداث تحريرية وتذكيرات وربط اختياري بتوليد محتوى) و«إدارة الأيام العالمية» (مناسبات سنوية متكررة).

## الحدود
- **داخل النطاق:** `calendar` routes، `calendarAi`، الأيام العالمية (`/api/world-days`) ومهمة تذكيرها.
- **خارج النطاق:** جدولة نشر iFox التفصيلية (جزء من `ifox`).

## نقاط الدخول
| الطبقة | المسار |
|--------|--------|
| Backend | `server/routes/calendar.ts`, `server/services/calendarAi.ts`, `server/services/calendarOverviewService.ts` (+ `calendarOverviewParams.ts`) |
| الأيام العالمية | `server/routes/worldDays.ts`, `server/services/worldDayOccurrences.ts`, `server/jobs/worldDaysReminder.ts` |
| منطق التواريخ المشترك | `shared/occasionDates.ts` |
| خطة التغطية | `server/routes/coverage.ts`, `server/services/coveragePlanService.ts`, `server/services/coverageAnglesService.ts`, `server/services/calendarFeedService.ts`, `server/jobs/coverageReminders.ts`, منطق نقي `shared/coveragePlan.ts`, واجهة `client/src/components/calendar/coverage/` |
| Frontend | `client/src/pages/CalendarPage.tsx`, `client/src/pages/dashboard/WorldDaysManagement.tsx`, `client/src/components/dashboard/UpcomingWorldDaysWidget.tsx`, `client/src/components/calendar/worldDaysLayer.tsx`, `client/src/components/calendar/WorldDayRecurrenceFields.tsx` |
| Docs | `docs/architecture/CALENDAR_SYSTEM.md` |

## عقود مهمة / Gotchas
- **«الموعد القادم» له دالة واحدة:** `resolveAnnualOccurrence` في `shared/occasionDates.ts`، بتوقيت الرياض دائمًا (لا توقيت المتصفح ولا UTC الخادم). عمود `date` (`YYYY-MM-DD`) يُقرأ حرفيًا بـ`toYmd`، لا بـ`new Date()`. 29 فبراير يقع في 28 فبراير في السنوات غير الكبيسة. لا تكتب حساب عدّاد جديدًا في صفحة أو خدمة.
- `world_days.event_date` هو تاريخ الإدخال الأصلي فقط؛ المعروض والعدّاد والتذكيرات تُبنى على الموعد القادم المحسوب من `month/day` (للمتكررة).
- `GET /api/calendar` بلا `limit` يعيد أقدم 50 مناسبة فقط (ترتيب تصاعدي). صفحة التقويم تستخدم `GET /api/calendar/overview?from&to&statsFrom&statsTo&type&q` (تداخل النطاق بحدود يوم الرياض + القادمة + أعداد البطاقات للشهر المعروض). المسار مسجّل قبل `/api/calendar/:id`.
- `storage.getUpcomingWorldDays` قديم ولم يعد مستخدمًا (storage.ts مجمّد)؛ `/api/world-days/upcoming` يستخدم `selectUpcomingWorldDays` ويعيد `nextOccurrence` بصيغة `YYYY-MM-DD`.
- مهمة التذكير تعمل على القائد فقط (`leaderCron`)، تجدول 00:01 بتوقيت الرياض، وتمنع التكرار بالنوع + يوم الرياض (تتكرر كل سنة). التذكير حاليًا يُسجَّل في السجل فقط ولا يرسل إشعارًا لأحد.
- الهجري بتقويم أم القرى عبر `Intl` (`islamic-umalqura`) دون مكتبة؛ `ar-SA-u-ca-islamic` وحده ليس أم القرى.
- `calendar_events` لا تدعم التكرار (خطط الغرفة لمرة واحدة). المناسبات السنوية (ومنها رمضان والعيدان) مكانها `world_days`.
- **طبقة الأيام العالمية في التقويم:** `GET /api/world-days/occurrences?from&to` (requireAuth) يحسب مواعيد النطاق من `world_days` مباشرة عبر `occurrencesInRange`، ولا يُنسخ شيء إلى `calendar_events`. مفتاح الطبقة يُحفظ في متصفح المحرر. الروابط تفتح `/dashboard/world-days?id=`.
- **التكرار الهجري (2026-11-28):** أعمدة `recurrence_calendar` (`gregorian`|`hijri`)، `hijri_month`، `hijri_day`، `hijri_date_overrides` (jsonb `{ "1448": "2027-03-10" }` لتاريخ معلن بالرؤية لسنة واحدة). أُضيفت بملف `migrations/20261128_world_days_hijri_recurrence.sql` (نفّذه المالك على الإنتاج). اليوم 30 في شهر من 29 يومًا يقع في آخره. في الهجري تبقى `event_date/month/day` نسخة من الموعد القادم الميلادي: يكتبها `normalizeWorldDayRecurrence` عند الحفظ، وتحدّثها مهمة التذكير يوميًا (`refreshHijriAnchors`) حتى تعمل الشاشات العامة القديمة التي تقرأ هذه الأعمدة.
- **خطة التغطية (2026-11-28):** جداول `coverage_plans` (خطة لكل موعد مناسبة: `occasion_kind` = `world_day`|`calendar_event` + `occasion_id` + `occurrence_date`، فريدة)، `coverage_tasks`، `calendar_feed_tokens` بملف `migrations/20261128_calendar_coverage_plans.sql` (نفّذه المالك). الخطة تُنشأ عند أول مهمة أو «لا تغطية هذا العام» (`skipped`). الجاهزية = المنجز ÷ غير الملغى (`planReadiness`). المسند إليه يغيّر الحالة والمادة فقط؛ الباقي لمن يملك `calendar:assign_tasks`.
- **تذكيرات التغطية:** `coverageReminders` يوميًا 08:00 الرياض على القائد (+ تعويض بعد الإقلاع بين 8 و21): تذكير للمسؤول قبل 7 و3 و1 أيام من المناسبة (مرة لكل مفتاح في `reminders_sent`)، وملخص «بلا خطة» لمدير المحتوى (أو المدير) لكل مناسبة غير داخلية خلال 7 أيام، مرة واحدة (`no_plan_alerted_at`). صندوق الإشعارات + دفع Desk، النوع `calendar_coverage`.
- **زوايا التغطية:** الأرشيف = مواد منشورة بعنوان يطابق اسم اليوم في نافذة الموعد نفسه قبل سنة وسنتين (`archiveSearchTerms`)؛ التوليد عبر `aiGateway` بالميزة `calendar-coverage-angles` ويحفظ في `world_day_suggestions` بنوع `angle:<نوع المهمة>`. للأيام العالمية فقط.
- **اشتراك التقويم:** `GET /api/calendar-feed/:token.ics` عام بلا جلسة؛ الرمز 32 بايت يظهر مرة واحدة ويُخزَّن منه sha256 فقط، واحد فعّال لكل مستخدم (إنشاء جديد يلغي القديم). الملف لا يحوي ملاحظات ولا أسماء المكلّفين، والمستخدم المعطّل يحصل على 404.

## صحة وتشغيل
- اقرأ `docs/architecture/CALENDAR_SYSTEM.md`
- اختبارات: `tests/unit/occasionDates.test.ts`, `tests/unit/coveragePlan.test.ts`

## عند التعديل
- [ ] قرأت هذا الملف + وثيقة التقويم المعمارية
- [ ] أي حساب تاريخ جديد يمر عبر `shared/occasionDates.ts`
