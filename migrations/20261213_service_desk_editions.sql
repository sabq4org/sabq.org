-- Editorial submission only. Sources start disabled. No approvals, bot grants or publications.
BEGIN;
SET LOCAL lock_timeout = '3s';
WITH editions AS (
  SELECT value AS plan FROM jsonb_array_elements(
    $editions$
[
  {
    "slug": "citizen-add-all-dependents",
    "title": "هل يلزم رب الأسرة إضافة جميع التابعين في حساب المواطن؟",
    "summary": "يلزم المتقدم الرئيسي إضافة جميع التابعين لديه في حساب المواطن. وقد يؤثر إغفال أحدهم في الأهلية واستحقاق الدعم.",
    "steps": [
      "راجع قائمة التابعين المسجّلين في طلب الأسرة.",
      "أضف أي تابع لم يرد في القائمة حتى تكتمل بيانات الأسرة."
    ],
    "posts": [
      {
        "id": "2131977580152557941",
        "digest": "e4779226c5f045e24f62c103902d842e681eee11d8eface74d350c98f0a1f608"
      },
      {
        "id": "2131773927185658342",
        "digest": "ac57b64c4fad6f879826a0f6002cfda054445eb7dd06f875c6337bb868a3214c"
      }
    ]
  },
  {
    "slug": "citizen-assets-affect-eligibility",
    "title": "ما الأصول التي تدخل في تقييم القدرة المالية في حساب المواطن؟",
    "summary": "تشمل عناصر التقييم قيمة العقارات والمركبات، والأصول النقدية، والمحافظ الاستثمارية، وعدد العمالة المنزلية. ويشمل التقييم المتقدم والتابعين.",
    "steps": [
      "عند مراجعة الأهلية، ضع في الحسبان الأصول القابلة للتقييم لدى أفراد الأسرة المشمولين بالطلب.",
      "تتحقق الجهات المختصة من قيم الأصول بالاستعلام لدى الجهات الرسمية والمعتمدة."
    ],
    "posts": [
      {
        "id": "2132015307476648101",
        "digest": "a7768241766794c9a89d70354f59fd8c226d7de50c90b4beef20abe304bbd080"
      },
      {
        "id": "2131815550309322898",
        "digest": "6aa35b92eafb5ba24a9ac74f390a40825ddbc97a5418736ad8ef771bcd7262c8"
      }
    ]
  },
  {
    "slug": "citizen-contact-channels",
    "title": "ما رقم حساب المواطن ومتى يستقبل الاتصالات؟",
    "summary": "يستقبل مركز اتصال حساب المواطن المكالمات على الرقم 19912 من الأحد إلى الخميس، من الثامنة صباحًا حتى الثامنة مساءً.",
    "steps": [
      "اتصل من رقم الجوال المسجّل في حسابك بالبرنامج.",
      "حرصًا على خصوصية المعلومات، يطلب البرنامج أن يتواصل المستفيد الرئيسي بنفسه."
    ],
    "posts": [
      {
        "id": "2132009407143715249",
        "digest": "09427d013cd3807cc1a0bc670633a4ec318c398ca1f4a76c04193c56e1e8db8c"
      },
      {
        "id": "2132032317463880026",
        "digest": "c670e294edef12e6c1c01dfa9d7779e0c6dde7ff6ea599f549bf59620d852058"
      }
    ]
  },
  {
    "slug": "citizen-electricity-meter-requirement",
    "title": "ما شرط عداد الكهرباء للوحدة الإيجارية في حساب المواطن؟",
    "summary": "بحسب خدمة المستفيدين، يجب أن يكون رقم عداد الكهرباء مرتبطًا بالوحدة الإيجارية وأن يكون باسم المستفيد الرئيسي.",
    "steps": [
      "تحقق من ارتباط رقم العداد بالوحدة التي تستأجرها.",
      "تأكد من أن العداد باسم المستفيد الرئيسي في طلب حساب المواطن."
    ],
    "posts": [
      {
        "id": "2131700899340833032",
        "digest": "b235e79750f9cf5e301d2a2d0a21e71b37aaa4dc67f0c13590cd832c58e211b1"
      }
    ]
  },
  {
    "slug": "citizen-eligible-vs-entitled",
    "title": "ما الفرق بين الأهلية والاستحقاق في حساب المواطن؟",
    "summary": "تعني نتيجة «مؤهل» أن شروط الأهلية تحققت. ولصرف الدعم يجب أيضًا أن تنطبق على المستفيد محددات الاستحقاق.",
    "steps": [
      "ميّز بين نتيجة الأهلية وقيمة الدعم عند مراجعة حسابك.",
      "استخدم الحاسبة التقديرية للبرنامج لمعرفة مبلغ الدعم المتوقع."
    ],
    "posts": [
      {
        "id": "2131738897151414415",
        "digest": "fe1c7fa18eae03b702e2c2e38034b5632e13c7a1e7b567c08a4063e759240e4a"
      },
      {
        "id": "2131696655514628410",
        "digest": "cf97867bacb39f737839560b01743633e9d8eee66db34be617c28ea07e2021a6"
      }
    ]
  },
  {
    "slug": "citizen-income-exceeds-limit",
    "title": "ماذا يعني تجاوز الحد المانع في حساب المواطن؟",
    "summary": "يعني أن مجموع دخل المستفيد ودخل التابعين، إن وجدوا، تجاوز الحد المانع للدعم. وتختلف قيمة الدعم باختلاف تركيبة الأسرة ومجموع دخلها.",
    "steps": [
      "راجع مجموع دخل المستفيد والتابعين المشمولين بالطلب.",
      "استخدم الحاسبة التقديرية للبرنامج لمعرفة قيمة الاستحقاق المتوقعة."
    ],
    "posts": [
      {
        "id": "2131977957023400351",
        "digest": "756486e57091163294f63a1e5491da0281fbb38dd8f0a2129ac952b13c9038ee"
      },
      {
        "id": "2131695642703474692",
        "digest": "30c1988a8042372b9b91b046815a50066e98f63b8eb7b4526375a4911b369713"
      }
    ]
  },
  {
    "slug": "citizen-income-update-steps",
    "title": "كيف أحدّث بيانات الدخل في حساب المواطن؟",
    "summary": "عند تغيّر الدخل، حدّث بياناته من «ملف المستفيد» واحفظ التعديل. يتحقق البرنامج من البيانات ويدرس الاستحقاق مجددًا.",
    "steps": [
      "سجّل الدخول إلى حسابك في البرنامج وافتح «ملف المستفيد».",
      "عدّل بيانات الدخل بما يطابق بيانات الجهات ذات العلاقة، ثم اختر «حفظ».",
      "يمكنك استخدام الحاسبة التقديرية لمعرفة قيمة الاستحقاق المتوقعة."
    ],
    "posts": [
      {
        "id": "2131985199969837261",
        "digest": "73547dd5fdacc6dd2c83ce23e1a6849c5c253e8ac657599be3f9b208da72d5ce"
      },
      {
        "id": "2131774835642564889",
        "digest": "2542c3a14f3fa2045a17d4b4d9b7ed27a4a9cdfe6efa15a0ce428349b6eab1e6"
      }
    ]
  },
  {
    "slug": "citizen-rental-contract-attachment",
    "title": "هل أحتاج إلى إرفاق عقد الإيجار المجدّد في حساب المواطن؟",
    "summary": "إذا سبق أن اخترت نوع المرفق «عقد إيجار ساري المفعول في منصة إيجار»، يتحقق البرنامج من سريان العقد عبر المنصة دون الحاجة إلى إرفاقه.",
    "steps": [
      "راجع نوع المرفق الذي اخترته في طلبك.",
      "إذا اخترت هذا النوع، فتأكد من وجود عقد ساري المفعول في منصة إيجار."
    ],
    "posts": [
      {
        "id": "2131985001616949758",
        "digest": "0cf63b9373910191fa19502d94c87ff9a795d04206da354764853bdfe8e48a44"
      }
    ]
  }
]
$editions$::jsonb
  )
), seeded AS (
  INSERT INTO service_guide_sources (id, slug, group_key, title, label, url, kind, enabled)
  SELECT plan->>'slug', plan->>'slug', 'citizen', plan->>'title', 'خدمة المستفيدين في حساب المواطن',
    'https://x.com/Citizen_care/status/' || (plan#>>'{posts,0,id}'), 'guide', false
  FROM editions
  RETURNING id, label, url
)
INSERT INTO service_guide_actions (source_id, actor_id, action, details)
SELECT id, 'editorial-release-2469', 'create', jsonb_build_object('label',label, 'url',url,'edition',plan)
FROM seeded JOIN editions ON id = plan->>'slug';
DO $$
BEGIN
  IF (SELECT count(*) FROM service_guide_actions a JOIN service_guide_sources s ON s.id=a.source_id
     WHERE a.actor_id='editorial-release-2469' AND a.action='create' AND NOT s.enabled AND a.details ? 'edition') <> 8
    THEN RAISE EXCEPTION 'Incomplete source import'; END IF;
END $$;
COMMIT;
SELECT has_table_privilege('sabq_runtime','service_guide_actions','SELECT') AS can_read,
       has_table_privilege('sabq_runtime','service_guide_publications','INSERT') AS can_publish;
