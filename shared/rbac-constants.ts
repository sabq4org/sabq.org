// RBAC Constants - Roles and Permissions Definitions
// هذا الملف يحتوي على تعريفات الأدوار والصلاحيات المستخدمة في النظام

export const ROLE_NAMES = {
  SYSTEM_ADMIN: "system_admin",
  ADMIN: "admin",
  EDITOR: "editor",
  CONTENT_MANAGER: "content_manager",
  REPORTER: "reporter",
  OPINION_AUTHOR: "opinion_author",
  COMMENTS_MODERATOR: "comments_moderator",
  MEDIA_MANAGER: "media_manager",
  ANGLE_WRITER: "angle_writer",
  PUBLISHER: "publisher",
  READER: "reader",
} as const;

// Role names that grant superuser access — every permission check
// short-circuits to true when the user's role (text column) OR any of
// their user_roles entries matches one of these. The text "system.admin"
// is kept for legacy data; new accounts should use "system_admin".
// SECURITY: this list MUST stay in sync with seed data and any
// permission-check shortcut. Single source of truth (audit H5).
export const SUPERUSER_ROLE_NAMES = [
  "admin",
  "superadmin",
  "system_admin",
  "system.admin",
] as const;

export const ROLE_LABELS_AR = {
  [ROLE_NAMES.SYSTEM_ADMIN]: "مدير النظام",
  [ROLE_NAMES.ADMIN]: "مسؤول",
  [ROLE_NAMES.EDITOR]: "محرر",
  [ROLE_NAMES.CONTENT_MANAGER]: "مدير محتوى",
  [ROLE_NAMES.REPORTER]: "مراسل",
  [ROLE_NAMES.OPINION_AUTHOR]: "كاتب مقال رأي",
  [ROLE_NAMES.COMMENTS_MODERATOR]: "مشرف تعليقات",
  [ROLE_NAMES.MEDIA_MANAGER]: "مدير وسائط",
  [ROLE_NAMES.ANGLE_WRITER]: "كاتب زاوية",
  [ROLE_NAMES.PUBLISHER]: "ناشر",
  [ROLE_NAMES.READER]: "قارئ",
} as const;

export const ROLE_LABELS_EN = {
  [ROLE_NAMES.SYSTEM_ADMIN]: "System Admin",
  [ROLE_NAMES.ADMIN]: "Admin",
  [ROLE_NAMES.EDITOR]: "Editor",
  [ROLE_NAMES.CONTENT_MANAGER]: "Content Manager",
  [ROLE_NAMES.REPORTER]: "Reporter",
  [ROLE_NAMES.OPINION_AUTHOR]: "Opinion Author",
  [ROLE_NAMES.COMMENTS_MODERATOR]: "Comments Moderator",
  [ROLE_NAMES.MEDIA_MANAGER]: "Media Manager",
  [ROLE_NAMES.ANGLE_WRITER]: "Angle Writer",
  [ROLE_NAMES.PUBLISHER]: "Publisher",
  [ROLE_NAMES.READER]: "Reader",
} as const;

export const ROLE_DESCRIPTIONS_AR = {
  [ROLE_NAMES.SYSTEM_ADMIN]: "صلاحيات كاملة على النظام",
  [ROLE_NAMES.ADMIN]: "إدارة المستخدمين والموافقات التحريرية والإعدادات العامة",
  [ROLE_NAMES.EDITOR]: "إنشاء وتحرير ونشر المحتوى وإدارة الوسائط والتصنيفات",
  [ROLE_NAMES.CONTENT_MANAGER]: "إدارة المحتوى والمقالات مع إمكانية رفع الوسائط وألبومات الصور",
  [ROLE_NAMES.REPORTER]: "إنشاء وتحرير المقالات الخاصة فقط دون صلاحيات النشر، مع إمكانية رفع الوسائط ومتابعة التعليقات والإحصائيات على مقالاته",
  [ROLE_NAMES.OPINION_AUTHOR]: "كتابة وتحرير مقالات الرأي الخاصة فقط وإرسالها للمراجعة، دون صلاحيات النشر المباشر",
  [ROLE_NAMES.COMMENTS_MODERATOR]: "إدارة التعليقات: الموافقة والرفض والتعديل والحذف والحظر",
  [ROLE_NAMES.MEDIA_MANAGER]: "إدارة المكتبة الإعلامية والألبومات",
  [ROLE_NAMES.ANGLE_WRITER]: "كاتب زاوية في مُقترب: يدير زاويته الخاصة ويضيف مواضيع ويرسلها لمراجعة الإدارة قبل النشر",
  [ROLE_NAMES.PUBLISHER]: "ناشر خارجي (وكالة إعلامية): يضيف مواده الخاصة فقط عبر بوابة الناشرين، ويخضع نشره لباقة رصيد ونافذة نشر زمنية، مع مراجعة تحريرية ما لم يُفعَّل له النشر الفوري",
  [ROLE_NAMES.READER]: "مستخدم عادي بدون صلاحيات تحريرية",
} as const;

// Permission codes mapping to roles
export const PERMISSION_CODES = {
  // Articles
  ARTICLES_VIEW: "articles.view",
  ARTICLES_CREATE: "articles.create",
  ARTICLES_EDIT_OWN: "articles.edit_own",
  ARTICLES_EDIT_ANY: "articles.edit_any",
  ARTICLES_PUBLISH: "articles.publish",
  // اعتماد الأخبار المحجوزة بسبب كلمة محظورة (رئيس التحرير). تُمنح لحساب بعينه.
  ARTICLES_APPROVE_HELD: "articles.approve_held",
  ARTICLES_UNPUBLISH: "articles.unpublish",
  ARTICLES_DELETE: "articles.delete",
  ARTICLES_ARCHIVE: "articles.archive",
  ARTICLES_FEATURE: "articles.feature",
  
  // Article Editor Features - ميزات محرر المقالات
  ARTICLES_AI_GENERATE: "articles.ai_generate",
  ARTICLES_SCHEDULE: "articles.schedule",
  ARTICLES_POLLS: "articles.polls",
  ARTICLES_SMART_LINKS: "articles.smart_links",
  ARTICLES_GENERATE_IMAGES: "articles.generate_images",
  ARTICLES_INFOGRAPHICS: "articles.infographics",
  ARTICLES_NEWS_TYPE: "articles.news_type",
  ARTICLES_MUQTARAB_ANGLES: "articles.muqtarab_angles",
  ARTICLES_COMPREHENSIVE_EDIT: "articles.comprehensive_edit",
  ARTICLES_CONTENT_TYPE_SELECTOR: "articles.content_type_selector",
  ARTICLES_HIDE_HOMEPAGE: "articles.hide_homepage",

  // Categories
  CATEGORIES_VIEW: "categories.view",
  CATEGORIES_CREATE: "categories.create",
  CATEGORIES_UPDATE: "categories.update",
  CATEGORIES_DELETE: "categories.delete",

  // Users
  USERS_VIEW: "users.view",
  USERS_CREATE: "users.create",
  USERS_UPDATE: "users.update",
  USERS_DELETE: "users.delete",
  USERS_SUSPEND: "users.suspend",
  USERS_BAN: "users.ban",
  USERS_CHANGE_ROLE: "users.change_role",

  // Comments
  COMMENTS_VIEW: "comments.view",
  COMMENTS_VIEW_OWN: "comments.view_own",
  COMMENTS_CREATE: "comments.create",
  COMMENTS_EDIT: "comments.edit",
  COMMENTS_APPROVE: "comments.approve",
  COMMENTS_REJECT: "comments.reject",
  COMMENTS_DELETE: "comments.delete",
  COMMENTS_BAN_USER: "comments.ban_user",

  // Media
  MEDIA_VIEW: "media.view",
  MEDIA_UPLOAD: "media.upload",
  MEDIA_EDIT: "media.edit",
  MEDIA_DELETE: "media.delete",

  // Settings
  SETTINGS_VIEW: "settings.view",
  SETTINGS_UPDATE: "settings.update",

  // Analytics
  ANALYTICS_VIEW: "analytics.view",
  ANALYTICS_VIEW_OWN: "analytics.view_own",
  
  // Tags
  TAGS_VIEW: "tags.view",
  TAGS_CREATE: "tags.create",
  TAGS_UPDATE: "tags.update",
  TAGS_DELETE: "tags.delete",
  
  // Audio Newsletters - النشرات الصوتية
  AUDIO_NEWSLETTERS_VIEW: "audio_newsletters.view",
  AUDIO_NEWSLETTERS_CREATE: "audio_newsletters.create",
  AUDIO_NEWSLETTERS_EDIT: "audio_newsletters.edit",
  AUDIO_NEWSLETTERS_DELETE: "audio_newsletters.delete",
  AUDIO_NEWSLETTERS_PUBLISH: "audio_newsletters.publish",
  AUDIO_NEWSLETTERS_MANAGE_ALL: "audio_newsletters.manage_all",
  
  // Audio Briefs - الأخبار الصوتية السريعة
  AUDIO_BRIEFS_VIEW: "audio_briefs.view",
  AUDIO_BRIEFS_CREATE: "audio_briefs.create",
  AUDIO_BRIEFS_EDIT: "audio_briefs.edit",
  AUDIO_BRIEFS_DELETE: "audio_briefs.delete",
  AUDIO_BRIEFS_PUBLISH: "audio_briefs.publish",
  AUDIO_BRIEFS_GENERATE: "audio_briefs.generate",
  AUDIO_BRIEFS_MANAGE_ALL: "audio_briefs.manage_all",
  
  // Opinion Articles - مقالات الرأي
  OPINION_VIEW: "opinion.view",
  OPINION_CREATE: "opinion.create",
  OPINION_EDIT_OWN: "opinion.edit_own",
  OPINION_EDIT_ANY: "opinion.edit_any",
  OPINION_SUBMIT_REVIEW: "opinion.submit_review",
  OPINION_REVIEW: "opinion.review",
  OPINION_PUBLISH: "opinion.publish",
  OPINION_REJECT: "opinion.reject",
  OPINION_DELETE_OWN: "opinion.delete_own",
  OPINION_DELETE_ANY: "opinion.delete_any",
  
  // System
  SYSTEM_VIEW_AUDIT: "system.view_audit",
  SYSTEM_MANAGE_SETTINGS: "system.manage_settings",
  // بوتات الموصل (صفحة «صلاحيات البوتات») — docs/systems/mcp-connector
  MCP_BOTS_MANAGE: "mcp_bots.manage",
  // «الموصلات» (خدمات خارجية لبوتات الاستوديو) — docs/systems/connectors
  CONNECTORS_MANAGE: "connectors.manage",
  CONNECTORS_USE: "connectors.use",
  
  // Dashboard - لوحة التحكم (صلاحيات فرعية)
  DASHBOARD_VIEW: "dashboard.view",
  DASHBOARD_VIEW_STATS: "dashboard.view_stats",
  DASHBOARD_VIEW_MESSAGES: "dashboard.view_messages",
  DASHBOARD_VIEW_MODERATORS: "dashboard.view_moderators",
  DASHBOARD_VIEW_QUICK_ACTIONS: "dashboard.view_quick_actions",
  DASHBOARD_VIEW_VISITORS: "dashboard.view_visitors",
  
  // Communications - التواصل
  COMMUNICATIONS_STAFF: "communications.staff",

  // Breaking News Ticker - شريط الأخبار العاجلة
  BREAKING_TICKER_MANAGE: "breaking_ticker.manage",
  
  // Staff Productivity - إنتاجية الموظفين
  VIEW_STAFF_PRODUCTIVITY: "staff.view_productivity",

  // Muqtarab - Self-Service Angle Writer (كاتب زاوية مُقترب)
  // صلاحيات خاصة بكاتب الزاوية لإدارة زاويته الخاصة فقط (ليست muqtarab.manage
  // التي تخص الأدمن/المحرر). يُفرض ملكية الزاوية على مستوى المسار في الخلفية.
  MUQTARAB_OWN_VIEW: "muqtarab.own.view",
  MUQTARAB_OWN_TOPIC_CREATE: "muqtarab.own.topic.create",
  MUQTARAB_OWN_TOPIC_EDIT: "muqtarab.own.topic.edit",
  MUQTARAB_OWN_TOPIC_SUBMIT: "muqtarab.own.topic.submit",

  // Social Publishing (X) - النشر الاجتماعي على منصة X
  SOCIAL_PUBLISH_VIEW: "social_publish.view",
  SOCIAL_PUBLISH_CREATE: "social_publish.create",
  SOCIAL_PUBLISH_AI_GENERATE: "social_publish.ai_generate",
  SOCIAL_PUBLISH_NOW: "social_publish.publish_now",
  SOCIAL_PUBLISH_SCHEDULE: "social_publish.schedule",
  SOCIAL_PUBLISH_MANAGE_SCHEDULED: "social_publish.manage_scheduled",
  SOCIAL_PUBLISH_VIEW_LOG: "social_publish.view_log",
  SOCIAL_PUBLISH_MANAGE_ACCOUNTS: "social_publish.manage_accounts",

  // مواعيدك — تحرير الصفحة العامة /mawaeed. الأدمن يمر عبر "*".
  MAWAEED_EDIT: "mawaeed.edit",

  // مزادات إنفاذ — حساب إنفاذ يُدخل ويرسل، ومحرر سبق يعتمد. الأدمن يمر عبر "*".
  INFATH_SUBMIT: "infath.submit",
  INFATH_APPROVE: "infath.approve",

  // «عين المناوبة» — قراءة تنبيهات الورديات وحالتها عبر /api/internal/bot-desk/duty/* فقط.
  // ليست في أي دور؛ الأدمن يمر عبر "*". (migrations/20261123_content_duty_alerts.sql)
  CONTENT_DUTY_MONITOR: "content_duty.monitor",
} as const;

// Role to permissions mapping (for UI display)
export const ROLE_PERMISSIONS_MAP: Record<string, string[]> = {
  [ROLE_NAMES.SYSTEM_ADMIN]: ["*"], // All permissions
  
  // ADMIN gets all permissions in the UI to match the backend's behavior
  // (server/rbac.ts treats 'admin' as a superuser via the superuserRoles
  // list). The previous explicit list silently omitted dozens of codes
  // (categories.*, tags.*, roles.*, permissions.*, articles.create,
  // articles.edit_own, articles.unpublish, articles.archive, articles.feature,
  // smart_links.*, ads.*, ai.*, blocks.*, integrations.*, ...)
  // which hid sidebar items and dashboard buttons even though the backend
  // would have allowed the actions. Role-assignment restrictions (e.g.
  // admin can't create system_admin) are enforced separately by
  // canAssignRole below, so granting "*" here doesn't widen what an admin
  // can do — it just unhides what they could already do.
  [ROLE_NAMES.ADMIN]: ["*"],
  
  [ROLE_NAMES.EDITOR]: [
    PERMISSION_CODES.ARTICLES_VIEW,
    PERMISSION_CODES.ARTICLES_CREATE,
    PERMISSION_CODES.ARTICLES_EDIT_ANY,
    PERMISSION_CODES.ARTICLES_PUBLISH,
    PERMISSION_CODES.ARTICLES_UNPUBLISH,
    PERMISSION_CODES.ARTICLES_FEATURE,
    // Article Editor Features
    PERMISSION_CODES.ARTICLES_AI_GENERATE,
    PERMISSION_CODES.ARTICLES_SCHEDULE,
    PERMISSION_CODES.ARTICLES_POLLS,
    PERMISSION_CODES.ARTICLES_SMART_LINKS,
    PERMISSION_CODES.ARTICLES_GENERATE_IMAGES,
    PERMISSION_CODES.ARTICLES_INFOGRAPHICS,
    PERMISSION_CODES.ARTICLES_NEWS_TYPE,
    PERMISSION_CODES.ARTICLES_MUQTARAB_ANGLES,
    PERMISSION_CODES.ARTICLES_COMPREHENSIVE_EDIT,
    PERMISSION_CODES.ARTICLES_CONTENT_TYPE_SELECTOR,
    PERMISSION_CODES.ARTICLES_HIDE_HOMEPAGE,
    PERMISSION_CODES.MEDIA_VIEW,
    PERMISSION_CODES.MEDIA_UPLOAD,
    PERMISSION_CODES.MEDIA_EDIT,
    PERMISSION_CODES.CATEGORIES_VIEW,
    PERMISSION_CODES.CATEGORIES_CREATE,
    PERMISSION_CODES.CATEGORIES_UPDATE,
    PERMISSION_CODES.ANALYTICS_VIEW,
    PERMISSION_CODES.AUDIO_NEWSLETTERS_VIEW,
    PERMISSION_CODES.AUDIO_NEWSLETTERS_CREATE,
    PERMISSION_CODES.AUDIO_NEWSLETTERS_EDIT,
    PERMISSION_CODES.AUDIO_NEWSLETTERS_PUBLISH,
    PERMISSION_CODES.AUDIO_BRIEFS_VIEW,
    PERMISSION_CODES.AUDIO_BRIEFS_CREATE,
    PERMISSION_CODES.AUDIO_BRIEFS_EDIT,
    PERMISSION_CODES.AUDIO_BRIEFS_PUBLISH,
    PERMISSION_CODES.AUDIO_BRIEFS_GENERATE,
    PERMISSION_CODES.OPINION_VIEW,
    PERMISSION_CODES.OPINION_CREATE,
    PERMISSION_CODES.OPINION_EDIT_ANY,
    PERMISSION_CODES.OPINION_REVIEW,
    PERMISSION_CODES.OPINION_PUBLISH,
    PERMISSION_CODES.OPINION_REJECT,
    PERMISSION_CODES.OPINION_DELETE_ANY,
    // Dashboard - المحرر يرى الإحصائيات ولكن ليس رسائل التواصل
    PERMISSION_CODES.DASHBOARD_VIEW,
    PERMISSION_CODES.DASHBOARD_VIEW_STATS,
    PERMISSION_CODES.DASHBOARD_VIEW_MODERATORS,
    PERMISSION_CODES.DASHBOARD_VIEW_QUICK_ACTIONS,
    PERMISSION_CODES.DASHBOARD_VIEW_VISITORS,
    // Breaking News Ticker
    PERMISSION_CODES.BREAKING_TICKER_MANAGE,
    // Social Publishing — المحرر ينشر ويجدول على X (بلا إدارة الحسابات)
    PERMISSION_CODES.SOCIAL_PUBLISH_VIEW,
    PERMISSION_CODES.SOCIAL_PUBLISH_CREATE,
    PERMISSION_CODES.SOCIAL_PUBLISH_AI_GENERATE,
    PERMISSION_CODES.SOCIAL_PUBLISH_NOW,
    PERMISSION_CODES.SOCIAL_PUBLISH_SCHEDULE,
    PERMISSION_CODES.SOCIAL_PUBLISH_MANAGE_SCHEDULED,
    PERMISSION_CODES.SOCIAL_PUBLISH_VIEW_LOG,
    // اجتماعات سبق — أكواد نصية كنمط hr أدناه
    "meetings.view",
    "meetings.create",
  ],

  // مدير المحتوى: بلا إنشاء اجتماعات وبلا إنتاجية الموظفين (قرار المنتج 2026-07-26).
  // أي ربط قديم في DB يُستبعد عبر ROLE_PERMISSION_DENY_MAP أدناه.
  [ROLE_NAMES.CONTENT_MANAGER]: [
    PERMISSION_CODES.ARTICLES_VIEW,
    PERMISSION_CODES.ARTICLES_CREATE,
    PERMISSION_CODES.ARTICLES_EDIT_OWN,
    PERMISSION_CODES.ARTICLES_EDIT_ANY,
    PERMISSION_CODES.ARTICLES_PUBLISH,
    PERMISSION_CODES.ARTICLES_UNPUBLISH,
    PERMISSION_CODES.ARTICLES_DELETE,
    PERMISSION_CODES.ARTICLES_ARCHIVE,
    PERMISSION_CODES.ARTICLES_FEATURE,
    PERMISSION_CODES.ARTICLES_AI_GENERATE,
    PERMISSION_CODES.ARTICLES_SCHEDULE,
    PERMISSION_CODES.ARTICLES_POLLS,
    PERMISSION_CODES.ARTICLES_SMART_LINKS,
    PERMISSION_CODES.ARTICLES_GENERATE_IMAGES,
    PERMISSION_CODES.ARTICLES_INFOGRAPHICS,
    PERMISSION_CODES.ARTICLES_NEWS_TYPE,
    PERMISSION_CODES.ARTICLES_COMPREHENSIVE_EDIT,
    PERMISSION_CODES.ARTICLES_CONTENT_TYPE_SELECTOR,
    PERMISSION_CODES.ARTICLES_HIDE_HOMEPAGE,
    PERMISSION_CODES.MEDIA_VIEW,
    PERMISSION_CODES.MEDIA_UPLOAD,
    PERMISSION_CODES.CATEGORIES_VIEW,
    PERMISSION_CODES.DASHBOARD_VIEW,
    PERMISSION_CODES.BREAKING_TICKER_MANAGE,
    // Social Publishing — مدير المحتوى ينشر ويجدول على X
    PERMISSION_CODES.SOCIAL_PUBLISH_VIEW,
    PERMISSION_CODES.SOCIAL_PUBLISH_CREATE,
    PERMISSION_CODES.SOCIAL_PUBLISH_AI_GENERATE,
    PERMISSION_CODES.SOCIAL_PUBLISH_NOW,
    PERMISSION_CODES.SOCIAL_PUBLISH_SCHEDULE,
    PERMISSION_CODES.SOCIAL_PUBLISH_MANAGE_SCHEDULED,
    PERMISSION_CODES.SOCIAL_PUBLISH_VIEW_LOG,
    "meetings.view",
  ],

  [ROLE_NAMES.REPORTER]: [
    PERMISSION_CODES.ARTICLES_VIEW,
    PERMISSION_CODES.ARTICLES_CREATE,
    PERMISSION_CODES.ARTICLES_EDIT_OWN,
    // Article Editor Features - المراسل له صلاحيات أساسية فقط (بدون الميزات المتقدمة)
    PERMISSION_CODES.ARTICLES_AI_GENERATE, // التوليد الذكي الشامل (زر توليد ذكي شامل فقط)
    PERMISSION_CODES.MEDIA_VIEW,
    PERMISSION_CODES.MEDIA_UPLOAD,
    PERMISSION_CODES.COMMENTS_VIEW_OWN, // عرض التعليقات على مقالاته فقط
    PERMISSION_CODES.ANALYTICS_VIEW_OWN, // عرض إحصائيات مقالاته فقط
    // Dashboard - يدخل إلى مساحة أخباره الشخصية فقط، بلا إحصاءات عامة للصحيفة
    PERMISSION_CODES.DASHBOARD_VIEW,
    "meetings.view",
  ],

  [ROLE_NAMES.OPINION_AUTHOR]: [
    PERMISSION_CODES.OPINION_VIEW,
    PERMISSION_CODES.OPINION_CREATE,
    PERMISSION_CODES.OPINION_EDIT_OWN,
    PERMISSION_CODES.OPINION_SUBMIT_REVIEW,
    PERMISSION_CODES.OPINION_DELETE_OWN,
    PERMISSION_CODES.MEDIA_VIEW,
    PERMISSION_CODES.MEDIA_UPLOAD,
    PERMISSION_CODES.ANALYTICS_VIEW_OWN,
    // Dashboard - كاتب الرأي يدخل لوحته (/dashboard/opinion-author). Without
    // DASHBOARD_VIEW the "لوحة التحكم" link in the public header dropdown is
    // hidden (it gates on dashboard.view), so writers couldn't find their panel.
    PERMISSION_CODES.DASHBOARD_VIEW,
    PERMISSION_CODES.DASHBOARD_VIEW_STATS,
    "meetings.view",
  ],

  [ROLE_NAMES.COMMENTS_MODERATOR]: [
    PERMISSION_CODES.COMMENTS_VIEW,
    PERMISSION_CODES.COMMENTS_EDIT,
    PERMISSION_CODES.COMMENTS_APPROVE,
    PERMISSION_CODES.COMMENTS_REJECT,
    PERMISSION_CODES.COMMENTS_DELETE,
    PERMISSION_CODES.COMMENTS_BAN_USER,
  ],

  [ROLE_NAMES.MEDIA_MANAGER]: [
    PERMISSION_CODES.MEDIA_VIEW,
    PERMISSION_CODES.MEDIA_UPLOAD,
    PERMISSION_CODES.MEDIA_EDIT,
    PERMISSION_CODES.MEDIA_DELETE,
  ],

  // كاتب زاوية مُقترب: يرى "زاويتي" فقط في القائمة. صلاحياته الحد الأدنى عمداً —
  // لا media/chat/analytics حتى لا تظهر أي عناصر أخرى (مكتبة الوسائط/الدردشة/...).
  // ملاحظات:
  //  - رفع صور الموضوع يعمل بلا media.* لأن /api/media/upload يتطلب مصادقة فقط.
  //  - مسارات الكاتب تُحرَس بالملكية (managerUserId/createdBy)، لا بصلاحية.
  //  - dashboard.view فقط ليظهر رابط "لوحة التحكم" في الهيدر ويصل للوحة؛ لا يُظهر
  //    "نظرة عامة" لأن ذلك العنصر role-gated (والكاتب ليس ضمن أدواره).
  [ROLE_NAMES.ANGLE_WRITER]: [
    PERMISSION_CODES.MUQTARAB_OWN_VIEW,
    PERMISSION_CODES.MUQTARAB_OWN_TOPIC_CREATE,
    PERMISSION_CODES.MUQTARAB_OWN_TOPIC_EDIT,
    PERMISSION_CODES.MUQTARAB_OWN_TOPIC_SUBMIT,
    PERMISSION_CODES.DASHBOARD_VIEW,
  ],

  // الناشر (وكالة خارجية): كان الدور معرّفاً في seed قاعدة البيانات فقط وغائباً
  // عن هذه الخريطة، فكان /api/auth/user يعيد permissions فارغة لأصحابه.
  // الحد الأدنى عمداً — بوابة الناشر تُحرَس بالملكية على مستوى المسارات،
  // وdashboard.view مطلوب ليظهر رابط «لوحة التحكم» في الهيدر.
  [ROLE_NAMES.PUBLISHER]: [
    PERMISSION_CODES.ARTICLES_VIEW,
    PERMISSION_CODES.ARTICLES_CREATE,
    PERMISSION_CODES.ARTICLES_EDIT_OWN,
    // أدوات الذكاء في المحرر الأساسي (توليد شامل، تدقيق لغوي، تحرير وتوليد)
    // — الناشر الموثوق يستخدم المحرر الكامل ويحتاجها لتجهيز مواده
    PERMISSION_CODES.ARTICLES_AI_GENERATE,
    PERMISSION_CODES.ARTICLES_COMPREHENSIVE_EDIT,
    PERMISSION_CODES.MEDIA_VIEW,
    PERMISSION_CODES.MEDIA_UPLOAD,
    PERMISSION_CODES.ANALYTICS_VIEW_OWN,
    PERMISSION_CODES.DASHBOARD_VIEW,
  ],

  // الموارد البشرية — ملفات المنسوبين ووثائقهم فقط (قرار المالك 2026-07-21).
  // الأكواد نصية لأن hr غير معرف في PERMISSION_CODES بعد؛ getPermissionsForRoles
  // يمررها كما هي والواجهة تتحقق بالنص.
  hr: [
    "staff_profiles.view",
    "staff_profiles.manage",
    "staff_documents.view",
    "users.view",
    "dashboard.view",
    "meetings.view",
    "meetings.create",
  ],

  [ROLE_NAMES.READER]: [],
};

// Permission labels in Arabic for UI display
export const PERMISSION_LABELS_AR: Record<string, string> = {
  [PERMISSION_CODES.ARTICLES_VIEW]: "عرض المقالات",
  [PERMISSION_CODES.ARTICLES_CREATE]: "إنشاء المقالات",
  [PERMISSION_CODES.ARTICLES_EDIT_OWN]: "تعديل المقالات الخاصة",
  [PERMISSION_CODES.ARTICLES_EDIT_ANY]: "تعديل أي مقال",
  [PERMISSION_CODES.ARTICLES_PUBLISH]: "نشر المقالات",
  [PERMISSION_CODES.ARTICLES_APPROVE_HELD]: "اعتماد الأخبار المحجوزة",
  [PERMISSION_CODES.ARTICLES_UNPUBLISH]: "إلغاء نشر المقالات",
  [PERMISSION_CODES.ARTICLES_DELETE]: "حذف المقالات",
  [PERMISSION_CODES.ARTICLES_ARCHIVE]: "أرشفة المقالات",
  [PERMISSION_CODES.ARTICLES_FEATURE]: "تمييز المقالات",
  
  // Article Editor Features - ميزات محرر المقالات
  [PERMISSION_CODES.ARTICLES_AI_GENERATE]: "التوليد الذكي الشامل",
  [PERMISSION_CODES.ARTICLES_SCHEDULE]: "جدولة النشر",
  [PERMISSION_CODES.ARTICLES_POLLS]: "استطلاع الرأي",
  [PERMISSION_CODES.ARTICLES_SMART_LINKS]: "الروابط الذكية",
  [PERMISSION_CODES.ARTICLES_GENERATE_IMAGES]: "توليد الصور بالذكاء الاصطناعي",
  [PERMISSION_CODES.ARTICLES_INFOGRAPHICS]: "الانفوجرافيك",
  [PERMISSION_CODES.ARTICLES_NEWS_TYPE]: "نوع الخبر",
  [PERMISSION_CODES.ARTICLES_MUQTARAB_ANGLES]: "زوايا مُقترب",
  [PERMISSION_CODES.ARTICLES_COMPREHENSIVE_EDIT]: "تحرير وتوليد شامل",
  [PERMISSION_CODES.ARTICLES_CONTENT_TYPE_SELECTOR]: "اختيار نوع المحتوى",
  [PERMISSION_CODES.ARTICLES_HIDE_HOMEPAGE]: "إخفاء من الواجهة الرئيسية",

  [PERMISSION_CODES.CATEGORIES_VIEW]: "عرض التصنيفات",
  [PERMISSION_CODES.CATEGORIES_CREATE]: "إنشاء التصنيفات",
  [PERMISSION_CODES.CATEGORIES_UPDATE]: "تعديل التصنيفات",
  [PERMISSION_CODES.CATEGORIES_DELETE]: "حذف التصنيفات",

  [PERMISSION_CODES.USERS_VIEW]: "عرض المستخدمين",
  [PERMISSION_CODES.USERS_CREATE]: "إنشاء المستخدمين",
  [PERMISSION_CODES.USERS_UPDATE]: "تعديل المستخدمين",
  [PERMISSION_CODES.USERS_DELETE]: "حذف المستخدمين",
  [PERMISSION_CODES.USERS_SUSPEND]: "تعليق المستخدمين",
  [PERMISSION_CODES.USERS_BAN]: "حظر المستخدمين",
  [PERMISSION_CODES.USERS_CHANGE_ROLE]: "تغيير أدوار المستخدمين",

  [PERMISSION_CODES.COMMENTS_VIEW]: "عرض جميع التعليقات",
  [PERMISSION_CODES.COMMENTS_VIEW_OWN]: "عرض التعليقات على مقالاتي",
  [PERMISSION_CODES.COMMENTS_CREATE]: "إنشاء التعليقات",
  [PERMISSION_CODES.COMMENTS_EDIT]: "تعديل التعليقات",
  [PERMISSION_CODES.COMMENTS_APPROVE]: "الموافقة على التعليقات",
  [PERMISSION_CODES.COMMENTS_REJECT]: "رفض التعليقات",
  [PERMISSION_CODES.COMMENTS_DELETE]: "حذف التعليقات",
  [PERMISSION_CODES.COMMENTS_BAN_USER]: "حظر المستخدمين من التعليق",

  [PERMISSION_CODES.MEDIA_VIEW]: "عرض الوسائط",
  [PERMISSION_CODES.MEDIA_UPLOAD]: "رفع الوسائط",
  [PERMISSION_CODES.MEDIA_EDIT]: "تعديل الوسائط",
  [PERMISSION_CODES.MEDIA_DELETE]: "حذف الوسائط",

  [PERMISSION_CODES.SETTINGS_VIEW]: "عرض الإعدادات",
  [PERMISSION_CODES.SETTINGS_UPDATE]: "تحديث الإعدادات",

  [PERMISSION_CODES.ANALYTICS_VIEW]: "عرض جميع التحليلات",
  [PERMISSION_CODES.ANALYTICS_VIEW_OWN]: "عرض التحليلات الخاصة",

  [PERMISSION_CODES.TAGS_VIEW]: "عرض الوسوم",
  [PERMISSION_CODES.TAGS_CREATE]: "إنشاء الوسوم",
  [PERMISSION_CODES.TAGS_UPDATE]: "تعديل الوسوم",
  [PERMISSION_CODES.TAGS_DELETE]: "حذف الوسوم",
  
  [PERMISSION_CODES.AUDIO_NEWSLETTERS_VIEW]: "عرض النشرات الصوتية",
  [PERMISSION_CODES.AUDIO_NEWSLETTERS_CREATE]: "إنشاء نشرة صوتية",
  [PERMISSION_CODES.AUDIO_NEWSLETTERS_EDIT]: "تعديل نشرة صوتية",
  [PERMISSION_CODES.AUDIO_NEWSLETTERS_DELETE]: "حذف نشرة صوتية",
  [PERMISSION_CODES.AUDIO_NEWSLETTERS_PUBLISH]: "نشر نشرة صوتية",
  [PERMISSION_CODES.AUDIO_NEWSLETTERS_MANAGE_ALL]: "إدارة كاملة للنشرات الصوتية",
  
  [PERMISSION_CODES.AUDIO_BRIEFS_VIEW]: "عرض الأخبار الصوتية",
  [PERMISSION_CODES.AUDIO_BRIEFS_CREATE]: "إنشاء خبر صوتي",
  [PERMISSION_CODES.AUDIO_BRIEFS_EDIT]: "تعديل خبر صوتي",
  [PERMISSION_CODES.AUDIO_BRIEFS_DELETE]: "حذف خبر صوتي",
  [PERMISSION_CODES.AUDIO_BRIEFS_PUBLISH]: "نشر خبر صوتي",
  [PERMISSION_CODES.AUDIO_BRIEFS_GENERATE]: "توليد صوت للخبر",
  [PERMISSION_CODES.AUDIO_BRIEFS_MANAGE_ALL]: "إدارة كاملة للأخبار الصوتية",
  
  [PERMISSION_CODES.OPINION_VIEW]: "عرض مقالات الرأي",
  [PERMISSION_CODES.OPINION_CREATE]: "إنشاء مقال رأي",
  [PERMISSION_CODES.OPINION_EDIT_OWN]: "تعديل مقالات الرأي الخاصة",
  [PERMISSION_CODES.OPINION_EDIT_ANY]: "تعديل أي مقال رأي",
  [PERMISSION_CODES.OPINION_SUBMIT_REVIEW]: "إرسال مقال رأي للمراجعة",
  [PERMISSION_CODES.OPINION_REVIEW]: "مراجعة مقالات الرأي",
  [PERMISSION_CODES.OPINION_PUBLISH]: "نشر مقالات الرأي",
  [PERMISSION_CODES.OPINION_REJECT]: "رفض مقالات الرأي",
  [PERMISSION_CODES.OPINION_DELETE_OWN]: "حذف مقالات الرأي الخاصة",
  [PERMISSION_CODES.OPINION_DELETE_ANY]: "حذف أي مقال رأي",
  
  [PERMISSION_CODES.SYSTEM_VIEW_AUDIT]: "عرض سجلات النشاط",
  [PERMISSION_CODES.SYSTEM_MANAGE_SETTINGS]: "إدارة إعدادات النظام",
  [PERMISSION_CODES.MCP_BOTS_MANAGE]: "إدارة البوتات وصلاحياتها",
  [PERMISSION_CODES.CONNECTORS_MANAGE]: "إدارة الموصلات",
  [PERMISSION_CODES.CONNECTORS_USE]: "استخدام الموصلات عبر البوتات",
  
  // Dashboard - لوحة التحكم
  [PERMISSION_CODES.DASHBOARD_VIEW]: "عرض لوحة التحكم",
  [PERMISSION_CODES.DASHBOARD_VIEW_STATS]: "عرض الإحصائيات",
  [PERMISSION_CODES.DASHBOARD_VIEW_MESSAGES]: "عرض رسائل التواصل",
  [PERMISSION_CODES.DASHBOARD_VIEW_MODERATORS]: "عرض المشرفين المتواجدين",
  [PERMISSION_CODES.DASHBOARD_VIEW_QUICK_ACTIONS]: "عرض الإجراءات السريعة",
  [PERMISSION_CODES.DASHBOARD_VIEW_VISITORS]: "عرض الزوار الحاليين",
  
  // Communications - التواصل
  [PERMISSION_CODES.COMMUNICATIONS_STAFF]: "مراسلة الزملاء",
  [PERMISSION_CODES.BREAKING_TICKER_MANAGE]: "إدارة شريط الأخبار العاجلة",
  
  // Staff Productivity - إنتاجية الموظفين
  [PERMISSION_CODES.VIEW_STAFF_PRODUCTIVITY]: "عرض إنتاجية الموظفين",

  // Muqtarab - كاتب زاوية مُقترب
  [PERMISSION_CODES.MUQTARAB_OWN_VIEW]: "عرض زاويتي في مُقترب",
  [PERMISSION_CODES.MUQTARAB_OWN_TOPIC_CREATE]: "إضافة موضوع في زاويتي",
  [PERMISSION_CODES.MUQTARAB_OWN_TOPIC_EDIT]: "تعديل مواضيع زاويتي",
  [PERMISSION_CODES.MUQTARAB_OWN_TOPIC_SUBMIT]: "إرسال موضوع لمراجعة الإدارة",

  // Social Publishing - النشر الاجتماعي على X
  [PERMISSION_CODES.SOCIAL_PUBLISH_VIEW]: "عرض واجهة النشر الاجتماعي",
  [PERMISSION_CODES.SOCIAL_PUBLISH_CREATE]: "إنشاء مسودة منشور اجتماعي",
  [PERMISSION_CODES.SOCIAL_PUBLISH_AI_GENERATE]: "توليد نص المنشور بالذكاء",
  [PERMISSION_CODES.SOCIAL_PUBLISH_NOW]: "النشر الفوري على X",
  [PERMISSION_CODES.SOCIAL_PUBLISH_SCHEDULE]: "جدولة منشور على X",
  [PERMISSION_CODES.SOCIAL_PUBLISH_MANAGE_SCHEDULED]: "تعديل/إلغاء المنشورات المجدولة",
  [PERMISSION_CODES.SOCIAL_PUBLISH_VIEW_LOG]: "عرض سجل النشر الاجتماعي",
  [PERMISSION_CODES.SOCIAL_PUBLISH_MANAGE_ACCOUNTS]: "إدارة حسابات المنصات وربطها",

  // عين المناوبة
  [PERMISSION_CODES.CONTENT_DUTY_MONITOR]: "متابعة ورديات المناوبة (واجهة البوت، قراءة فقط)",
};

// Helper function to get all permissions for given roles.
//
// Wildcard handling: returns the literal ["*"] (instead of expanding to
// Object.values(PERMISSION_CODES)) when any role has "*". This matters
// because nav.config.ts and feature components reference dozens of
// permission codes (roles.view, permissions.manage, ads.manage, ai.view,
// blocks.manage, ...) that are NOT defined in PERMISSION_CODES, and
// expanding "*" would silently drop them. Keeping the literal "*" lets
// hasPermission/hasAnyPermission treat it as "matches anything".
export function getPermissionsForRoles(roleNames: string[]): string[] {
  const allPermissions = new Set<string>();

  for (const roleName of roleNames) {
    const permissions = ROLE_PERMISSIONS_MAP[roleName] || [];

    if (permissions.includes("*")) {
      return ["*"];
    }

    permissions.forEach(p => allPermissions.add(p));
  }

  return Array.from(allPermissions);
}

/**
 * صلاحيات تُستبعد صراحة لدور معيّن حتى لو بقيت مربوطة في `role_permissions`
 * (الدمج DB ∪ ROLE_PERMISSIONS_MAP كان يُبقي منحًا قديمة).
 */
export const ROLE_PERMISSION_DENY_MAP: Record<string, readonly string[]> = {
  [ROLE_NAMES.CONTENT_MANAGER]: [
    "meetings.create",
    PERMISSION_CODES.VIEW_STAFF_PRODUCTIVITY,
  ],
  [ROLE_NAMES.OPINION_AUTHOR]: [
    PERMISSION_CODES.ARTICLES_PUBLISH,
    PERMISSION_CODES.ARTICLES_SCHEDULE,
    PERMISSION_CODES.ARTICLES_UNPUBLISH,
    PERMISSION_CODES.ARTICLES_EDIT_ANY,
    PERMISSION_CODES.ARTICLES_DELETE,
    PERMISSION_CODES.ARTICLES_ARCHIVE,
    PERMISSION_CODES.ARTICLES_FEATURE,
    PERMISSION_CODES.OPINION_PUBLISH,
    PERMISSION_CODES.OPINION_REVIEW,
    PERMISSION_CODES.OPINION_REJECT,
    PERMISSION_CODES.OPINION_EDIT_ANY,
    PERMISSION_CODES.OPINION_DELETE_ANY,
  ],
  [ROLE_NAMES.REPORTER]: [
    PERMISSION_CODES.ARTICLES_PUBLISH,
    PERMISSION_CODES.ARTICLES_SCHEDULE,
    PERMISSION_CODES.ARTICLES_UNPUBLISH,
    PERMISSION_CODES.ARTICLES_EDIT_ANY,
    PERMISSION_CODES.ARTICLES_DELETE,
    PERMISSION_CODES.ARTICLES_ARCHIVE,
    PERMISSION_CODES.ARTICLES_FEATURE,
  ],
};

/** يستبعد صلاحيات ROLE_PERMISSION_DENY_MAP من قائمة فعّالة حسب أدوار المستخدم (مع الحفاظ على ما يمنحه دور آخر صراحةً في الكود). */
export function denyPermissionsForRoles(
  roleNames: string[],
  permissions: string[],
): string[] {
  if (permissions.includes("*")) return permissions;

  const codeGranted = new Set(getPermissionsForRoles(roleNames));
  const denied = new Set<string>();
  for (const roleName of roleNames) {
    for (const code of ROLE_PERMISSION_DENY_MAP[roleName] || []) {
      if (!codeGranted.has(code)) {
        denied.add(code);
      }
    }
  }
  if (denied.size === 0) return permissions;
  return permissions.filter((code) => !denied.has(code));
}

/** دمج المنح ثم تطبيق استبعادات الدور والمنع الفردي؛ عقد الأدمن "*" يبقى كما هو. */
export function resolveEffectivePermissions(
  roleNames: string[],
  dbPermissions: string[] = [],
  deniedPermissionCodes: string[] = [],
): string[] {
  const codePerms = getPermissionsForRoles(roleNames);
  if (codePerms.includes("*")) return ["*"];
  const merged = [...new Set([...dbPermissions, ...codePerms])];
  const denied = new Set(deniedPermissionCodes);
  return denyPermissionsForRoles(roleNames, merged).filter(code => !denied.has(code));
}

// Roles that grant full superuser via getUserPermissions' name check — assigning
// ANY of these must be gated the same way, not just the literal "system_admin".
export const SYSTEM_ADMIN_TIER_ROLES = ["system_admin", "system.admin", "superadmin"];

// Helper function to check if a role can be assigned by another role
export function canAssignRole(assignerRole: string, targetRole: string): boolean {
  // System admin can assign any role
  if (assignerRole === ROLE_NAMES.SYSTEM_ADMIN) {
    return true;
  }

  // Admin can assign any role EXCEPT any system-admin-equivalent tier. Blocking
  // only the literal "system_admin" let an admin create+assign a role named
  // "superadmin"/"system.admin" — also superuser tiers — and self-escalate (audit #2).
  if (assignerRole === ROLE_NAMES.ADMIN) {
    return !SYSTEM_ADMIN_TIER_ROLES.includes(targetRole);
  }

  // Other roles cannot assign roles
  return false;
}

// Activity log action types
export const ACTIVITY_ACTIONS = {
  USER_CREATED: "user_created",
  USER_UPDATED: "user_updated",
  USER_DELETED: "user_deleted",
  ROLES_UPDATED: "roles_updated",
  STATUS_UPDATED: "status_updated",
  PASSWORD_RESET: "password_reset",
} as const;

export const ACTIVITY_LABELS_AR: Record<string, string> = {
  [ACTIVITY_ACTIONS.USER_CREATED]: "إنشاء مستخدم",
  [ACTIVITY_ACTIONS.USER_UPDATED]: "تحديث مستخدم",
  [ACTIVITY_ACTIONS.USER_DELETED]: "حذف مستخدم",
  [ACTIVITY_ACTIONS.ROLES_UPDATED]: "تحديث الأدوار",
  [ACTIVITY_ACTIONS.STATUS_UPDATED]: "تحديث الحالة",
  [ACTIVITY_ACTIONS.PASSWORD_RESET]: "إعادة تعيين كلمة المرور",
};

// Article Editor Permissions for UI display
// صلاحيات محرر المقالات للعرض في الواجهة
export const ARTICLE_EDITOR_PERMISSIONS = [
  {
    code: PERMISSION_CODES.ARTICLES_PUBLISH,
    label: "نشر المقالات",
    labelEn: "Publish Articles",
    description: "صلاحية نشر المقالات مباشرة (مطلوبة للجدولة)"
  },
  {
    code: PERMISSION_CODES.ARTICLES_AI_GENERATE,
    label: "التوليد الذكي الشامل",
    labelEn: "AI Generation",
    description: "توليد العناوين والمحتوى والملخصات بالذكاء الاصطناعي"
  },
  {
    code: PERMISSION_CODES.ARTICLES_SCHEDULE,
    label: "جدولة النشر",
    labelEn: "Scheduling",
    description: "جدولة المقالات للنشر في وقت لاحق"
  },
  {
    code: PERMISSION_CODES.ARTICLES_POLLS,
    label: "استطلاع الرأي",
    labelEn: "Polls",
    description: "إضافة استطلاعات رأي للمقالات"
  },
  {
    code: PERMISSION_CODES.ARTICLES_SMART_LINKS,
    label: "الروابط الذكية",
    labelEn: "Smart Links",
    description: "تحليل المحتوى وإضافة روابط ذكية"
  },
  {
    code: PERMISSION_CODES.ARTICLES_GENERATE_IMAGES,
    label: "توليد الصور",
    labelEn: "Image Generation",
    description: "توليد صور بالذكاء الاصطناعي"
  },
  {
    code: PERMISSION_CODES.ARTICLES_INFOGRAPHICS,
    label: "الانفوجرافيك",
    labelEn: "Infographics",
    description: "إنشاء انفوجرافيك للمقالات"
  },
  {
    code: PERMISSION_CODES.ARTICLES_CONTENT_TYPE_SELECTOR,
    label: "اختيار نوع المحتوى",
    labelEn: "Content Type Selector",
    description: "إمكانية اختيار نوع المحتوى (خبر، تقرير، انفوجرافيك، الخ)"
  },
  {
    code: PERMISSION_CODES.ARTICLES_HIDE_HOMEPAGE,
    label: "إخفاء من الواجهة الرئيسية",
    labelEn: "Hide from Homepage",
    description: "إخفاء المقال من الصفحة الرئيسية مع إبقائه متاحاً عبر الرابط المباشر"
  },
  {
    code: PERMISSION_CODES.ARTICLES_APPROVE_HELD,
    label: "اعتماد الأخبار المحجوزة",
    labelEn: "Approve Held News",
    description: "ينشر الأخبار التي وردت فيها كلمة محظورة، ويصله تنبيه بكل خبر محجوز (رئيس التحرير)"
  },
  {
    code: PERMISSION_CODES.SOCIAL_PUBLISH_NOW,
    label: "النشر الفوري على X",
    labelEn: "Publish Now on X",
    description: "تُنشر تغريداته مباشرة (من اللوحة ومن «نشر سبق»)، ومن دونها تذهب إلى «مكتب سبق» للموافقة"
  },
  {
    code: PERMISSION_CODES.SOCIAL_PUBLISH_SCHEDULE,
    label: "جدولة منشورات X",
    labelEn: "Schedule X Posts",
    description: "جدولة التغريدات للنشر في وقت لاحق"
  }
];
