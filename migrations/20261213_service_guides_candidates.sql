-- اختيار أولي من مراجع الأدلة الحالية، بلا تفعيل أو تعديل لاعتماد سابق.
-- أي رابط يتطلب تسجيل الدخول أو لا يثبت النص يجب استبداله بمرجع علني محدد قبل التفعيل.
BEGIN;
SET LOCAL lock_timeout = '3s';
INSERT INTO service_guide_sources (id, slug, group_key, title, label, url, kind, enabled)
VALUES
  ('etimad-salary-inquiry', 'etimad-salary-inquiry', 'salaries', 'الاستعلام عن الراتب والحقوق المالية عبر اعتماد', 'الأسئلة الشائعة لخدمة الحقوق المالية', 'https://payslip.etimad.sa/docs/PubularQuestions.pdf#page=2', 'guide', false),
  ('citizen-account-eligibility', 'citizen-account-eligibility', 'citizen', 'التحقق من أهلية حساب المواطن', 'الأسئلة الشائعة لحساب المواطن', 'https://portal.ca.gov.sa/faq/1441', 'guide', false),
  ('citizen-account-objection', 'citizen-account-objection', 'citizen', 'تقديم اعتراض على نتيجة أهلية حساب المواطن', 'دليل وزارة الموارد البشرية لاعتراضات الأهلية', 'https://www.hrsd.gov.sa/sites/default/files/2024-12/دليل%20المستخدم%20التسجيل%20في%20برنامج%20حساب%20المواطن.pdf#page=54', 'guide', false),
  ('citizen-account-calculator', 'citizen-account-calculator', 'citizen', 'استخدام الحاسبة التقديرية لحساب المواطن', 'الأسئلة الشائعة لحساب المواطن', 'https://portal.ca.gov.sa/faq/1441', 'guide', false),
  ('social-security-eligibility', 'social-security-eligibility', 'security', 'التقديم والتحقق من أهلية الضمان الاجتماعي المطور', 'خدمة نظام الضمان الاجتماعي المطور', 'https://www.hrsd.gov.sa/ministry-services/services/نظام-الضمان-الاجتماعي-المطور', 'guide', false),
  ('social-security-objection', 'social-security-objection', 'security', 'الاعتراض على أهلية الضمان الاجتماعي المطور', 'خطوات الاعتراض على نتيجة الأهلية لدى الوزارة', 'https://www.hrsd.gov.sa/media-center/news/معايير%C2%A0وخطوات-للأهلية', 'guide', false),
  ('social-security-estimator', 'social-security-estimator', 'security', 'الحاسبة التقديرية لدعم الضمان الاجتماعي', 'الأسئلة الشائعة لنظام الضمان الاجتماعي المطور', 'https://www.hrsd.gov.sa/sites/default/files/2023-03/دليل%20الأسئلة%20الشائعة%20لنظام%20الضمان%20الاجتماعي%20المطور_0.pdf#page=25', 'guide', false),
  ('pension-inquiry-calculator', 'pension-inquiry-calculator', 'pensions', 'الاستعلام عن المعاش التقاعدي وحساب قيمته التقريبية', 'خدمة حاسبة المعاش التقاعدي بالتأمينات الاجتماعية', 'https://beta.gosi.gov.sa/services/individual-services/Pension_Calculator', 'guide', false),
  ('school-enrollment', 'school-enrollment', 'education', 'تسجيل الطالب المستجد في المدارس عبر نور', 'خدمة تسجيل الطلاب المستجدين بوزارة التعليم', 'https://www.moe.gov.sa/ar/education/education-in-ksa/registration', 'guide', false),
  ('housing-support-eligibility', 'housing-support-eligibility', 'housing', 'التحقق من استحقاق الدعم السكني عبر سكني', 'تفاصيل خدمة فحص الاستحقاق', 'https://sakani.sa/service-info/check-eligibility', 'guide', false),
  ('visa-inquiry', 'visa-inquiry', 'government', 'الاستعلام عن طلب تأشيرة مقدم لوزارة الخارجية', 'خدمة الاستعلام عن طلب مقدم لوزارة الخارجية', 'https://www.mofa.gov.sa/ar/eservices/Pages/svc10.aspx', 'guide', false),
  ('electricity-tariff-calculator', 'electricity-tariff-calculator', 'bills', 'حساب تكلفة استهلاك الكهرباء والتعرفة السارية', 'حاسبة استهلاك الكهرباء', 'https://www.se.com.sa/ar-SA/Ourservices/ColumnC/Bills-and-Consumption/ConsumptionTariffs/CT2/tariffDetails/', 'guide', false),
  ('water-tariff-calculator', 'water-tariff-calculator', 'bills', 'حساب فاتورة المياه والصرف الصحي', 'صفحة تعرفة المياه والصرف الصحي لشركة المياه الوطنية', 'https://www.nwc.com.sa/AR/Pages/AdujstedWaterandWastewaterServicesRate.aspx', 'guide', false)
ON CONFLICT DO NOTHING;
COMMIT;

SELECT id, slug, label, url, enabled FROM service_guide_sources WHERE kind = 'guide' ORDER BY id;
