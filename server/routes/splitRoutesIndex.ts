import type { Express } from "express";
import { aiHubRouter } from "./aiHub";
import sabqAdsRouter from "./sabqAds";
import sabqAdsPublicRouter from "./sabqAdsPublic";
import sabqAdsAccountingRouter from "./sabqAdsAccounting";
import advertiserPortalRouter from "./advertiserPortal";
import { editAndGenerateStreamRouter } from "./editAndGenerateStream";
import { integrationsStatusRouter } from "./integrationsStatus";
import systemSettingsRouter from "./systemSettings";
import unpublishedArticleGuardRouter from "./unpublishedArticleGuard";
import articleSummaryAudioRouter from "./articleSummaryAudio";
import audioBulletinRouter from "./audioBulletin";
import enAutoTranslateRouter from "./enAutoTranslate";
import articleTranslationsRouter from "./articleTranslations";
import enArticleSeoRouter from "./enArticleSeo";
import enArticleViewsRouter from "./enArticleViews";
import enArticleDeletionRouter from "./enArticleDeletion";
import userDashboardThemeRouter from "./userDashboardTheme";
import adminActivityLogsRouter from "./adminActivityLogs";
import keywordFollowingRouter from "./keywordFollowing";
import interestsRouter from "./interests";
import newsMapRouter from "./newsMap";
import dailyBriefTodayRouter from "./dailyBriefToday";
import trendingKeywordsRouter from "./trendingKeywords";
import socialFollowingRouter from "./socialFollowing";
import liveNewsRouter from "./liveNews";
import enLiveNewsRouter from "./enLiveNews";
import urLiveNewsRouter from "./urLiveNews";
import setupRouter from "./setup";
import smartInterestsRouter from "./smartInterests";
import homepageRouter from "./homepage";
import focalPointsRouter from "./focalPoints";
import { registerTwoFactorRoutes } from "./twoFactorRoutes";
import editorPresenceRouter from "./editorPresence";
import { registerThemeRoutes } from "./themes";
import { registerStoryRoutes } from "./stories";
import { registerAbTestRoutes } from "./abTests";
import focusSessionsRouter from "./focusSessions";
import edgeMetaRouter from "./edgeMeta";
import aiPublicStatsRouter from "./aiPublicStats";
import aiStaffRouter from "./aiStaff";
import opsRoomRouter from "./opsRoom";
import agentStudioRouter from "./agentStudio";
import editorUiFlagsRouter from "./editorUiFlags";
import articleEditLocksRouter from "./articleEditLocks";
import articleDraftLockRouter from "./articleDraftLock";
import opinionTicketsRouter from "./opinionTickets";
import opinionAuthorWorkspaceRouter from "./opinionAuthorWorkspace";
import opinionWritersRouter from "./opinionWriters";
import opinionWriterFilesRouter from "./opinionWriterFiles";
import writerVoiceRouter from "./writerVoice";
import opinionWriterFeedbackRouter from "./opinionWriterFeedback";
import opinionWriterAnnouncementsRouter from "./opinionWriterAnnouncements";
import opinionReaderExtrasRouter from "./opinionReaderExtras";
import opinionFrontRouter from "./opinionFront";
import newsFeedRouter from "./newsFeed";
import opinionSlotChangeRouter from "./opinionSlotChange";
import authorsPublicRouter from "./authorsPublic";
import reporterMediaLicenseRouter from "./reporterMediaLicense";
import reporterArticleListRouter from "./reporterArticleList";
import reporterAnalyticsRouter from "./reporterAnalytics";
import sabqPlusPreviewRouter from "./sabqPlusPreview";
import nationalDayBlockRouter from "./nationalDayBlock";
import staffProfilesRouter from "./staffProfiles";
import publicBylineRouter from "./publicByline";
import meetingsRouter from "./meetingsRoutes";
import meetingMinutesRouter from "./meetingMinutesRoutes";
import meetingArchiveRouter from "./meetingArchiveRoutes";
import botDraftsRouter from "./botDrafts";
import enBotDraftsRouter from "./enBotDrafts";
import enSearchRouter from "./enSearch";
import urSearchRouter from "./urSearch";
import enDashboardStatsRouter from "./enDashboardStats";
import botDeskRouter from "./botDesk";
import botDeskDutyRouter from "./botDeskDuty";
import staffAppMobileRouter, { deskWebRouter } from "./staffAppMobile";
import mobileEditorialRouter from "./mobileEditorial";
import botPublisherTokensRouter from "./botPublisherTokens";
import botSocialRouter from "./botSocial";
import publishFirstRouter from "./publishFirst";
import articleHistoryRouter from "./articleHistory";
import smartEditRunsRouter from "./smartEditRuns";
import articleEditRequestsRouter from "./articleEditRequests";
import reportersAdminRouter from "./reportersAdmin";
import replyPolishRouter from "./replyPolish";
import deployWebhooksRouter from "./deployWebhooks";
import mailersendWebhookRouter from "./mailersendWebhook";
import cspReportRouter from "./cspReport";
import accessibilityTelemetryRouter from "./accessibilityTelemetry";
import readingSettingsRouter from "./readingSettings";
import muqtarabOwnRouter from "./muqtarabOwn";
import muqtarabAIRouter from "./muqtarabAI";
import muqtarabWriterRouter from "./muqtarabWriter";
import { registerAnnouncementRoutes } from "./announcements";
import { registerShortsRoutes } from "./shorts";
import { registerCalendarRoutes } from "./calendar";
import coverageRouter from "./coverage";
import promiseTrackerRouter from "./promiseTracker";
import { registerTaskRoutes } from "./tasks";
import { registerWalletRoutes } from "./wallet";
import { registerWorldCupRoutes } from "./worldCup";
import { registerAsianCupRoutes } from "./asianCup";
import { registerGulfCupRoutes } from "./gulfCup";
import { registerKingsCupRoutes } from "./kingsCup";
import { registerSportsRoutes } from "./sports";
import { registerTransferCenterRoutes } from "./transferCenter";
import { registerSportsIntelRoutes } from "./sportsIntel";
import { registerSportsSnapsRoutes } from "./sportsSnaps";
import sportsTournamentsRouter from "./sportsTournaments";
import { registerSportsLiveStreamRoutes } from "./sportsLiveStream";
import { registerEconomyRoutes } from "./economyRoutes";
import { registerRadarRoutes } from "./radar";
import { registerNewsRadarRoutes } from "./newsRadar";
import { registerCoverageGapRoutes } from "./coverageGaps";
import { registerSportmonksNewsRoutes } from "./sportmonksNews";
import { registerSportsNamesRoutes } from "./sportsNames";
import commentReactionsRouter from "./commentReactions";
import topicCommentsRouter from "./topicComments";
import commentAppealsRouter from "./commentAppeals";
import commentFarmingRouter from "./commentFarming";
import topicSummaryAudioRouter from "./topicSummaryAudio";
import wcPredictionsRouter from "./wcPredictions";
import predictionsCoreRouter from "./predictionsCore";
import predictionsMobileRouter from "./predictionsMobile";
import commentReactionsMobileRouter from "./commentReactionsMobile";
import commentSafetyMobileRouter from "./commentSafetyMobile";
import keywordFollowingMobileRouter from "./keywordFollowingMobile";
import readerInboxMobileRouter from "./readerInboxMobile";
import gcMajlisRouter from "./gcMajlis";
import gcFantasyRouter from "./gcFantasy";
import rslPredictionsRouter from "./rslPredictions";
import mediaLibraryRouter from "./mediaLibrary";
import logoLibraryRouter from "./logoLibrary";
import userAdminRouter from "./userAdmin";
import socialPublishingRouter from "./socialPublishing";
import promptStudioRouter from "./promptStudio";
import articleViewStatsRouter from "./articleViewStats";
import articleResurfaceRouter from "./articleResurface";
import titleChecksRouter from "./titleChecks";
import { storage } from "../storage";
import { installTitleCheckStorageHooks } from "../services/titleConsistencyHooks";
import articlePrClientReportRouter from "./articlePrClientReport";
import keywordRouter from "./keywordRoutes";
import editorAlertsRouter from "./editorAlerts";
import dashboardPulseRouter from "./dashboardPulse";
import adminToolsRouter from "./adminToolsRoutes";
import { systemsCatalogRouter } from "./systemsCatalog";
import surveysRouter from "./surveys";
import correspondentApplicationsRouter from "./correspondentApplications";
import promoteCorrespondentRouter from "./promoteCorrespondent";
import publisherPortalRouter from "./publisherPortal";
import publisherStoreRouter from "./publisherStore";
import publisherCampaignsRouter from "./publisherCampaigns";
import publisherApplicationsRouter from "./publisherApplications";
import publisherOnBehalfRouter from "./publisherOnBehalf";
import adminPublisherNotificationsRouter from "./adminPublisherNotifications";
import smartBlocksRouter from "./smartBlocks";
import sahraaTvBlockRouter from "./sahraaTvBlock";
import wcNumbersReportRouter from "./wcNumbersReport";
import officialLettersRouter from "./officialLetters";
import accountSecurityRouter from "./accountSecurity";
import phoneRegistrationRouter from "./phoneRegistration";
import audioNewsletterCompatibilityRouter from "./audioNewsletterCompatibility";
import editorialAiRouter from "./editorialAi";
import editorialResearchRouter from "./editorialResearch";
import imageStylesRouter from "./imageStyles";
import deepseekLabRouter from "./deepseekLab";
import editorialImagesRouter from "./editorialImages";
import infographicStudioRouter from "./infographicStudio";
import videoResolverRouter from "./videoResolver";
import mawaeedRouter from "./mawaeed";
import entityPagesRouter from "./entityPages";
import sportsPagesRouter from "./sportsPages";
import publishBannedWordsRouter from "./publishBannedWords";
import articleArchiversRouter from "./articleArchivers";
import botBannedWordsRouter from "./botBannedWords";
import mcpRouter from "./mcp";
import mcpBotsAdminRouter from "./mcpBotsAdmin";
import connectorsAdminRouter from "./connectorsAdmin";
import seoWeeklyRouter from "./seoWeekly";
import infathRouter from "./infath";
import threadSeriesRouter from "./threadSeries";
import servicePagesRouter from "./servicePages";
import serviceGuideDeskRouter from "./serviceGuideDesk";
import serviceGuidesRouter from "./serviceGuides";
import serviceGuideAdminRouter from "./serviceGuideAdmin";
import contentDutyRouter from "./contentDuty";
import contentDutyMonthlyReportsRouter from "./contentDutyMonthlyReports";
import dutyChatRouter from "./dutyChat";
import irabRouter from "./irab";
import serviceGuideAskRouter from "./serviceGuideAsk";
import newsAskRouter from "./newsAsk";
import { botAiContextMiddleware } from "../ai/gateway/botAiContext";

/**
 * Registers all route modules that were split out of the monolithic server/routes.ts.
 * Each module is a mounted Express.Router with absolute /api/... paths, so
 * behavior is identical to the original inline definitions.
 */
export function registerSplitRoutes(app: Express) {
  // Must run after setupAuth (caller guarantees that).
  // First: hides drafts/scheduled articles from the public article handlers in routes.ts.
  app.use(unpublishedArticleGuardRouter);
  // «قفل المسودات»: يسبق كل مسارات الكتابة على المقالات هنا وفي routes.ts.
  app.use(articleDraftLockRouter);
  // «استمع» audio: after the guard, so a draft's clip stays staff-only.
  app.use(articleSummaryAudioRouter);
  app.use(systemSettingsRouter);
  app.use(audioBulletinRouter);
  app.use(enAutoTranslateRouter);
  app.use(articleTranslationsRouter);
  app.use(enArticleSeoRouter);
  app.use(enArticleViewsRouter);
  app.use(enArticleDeletionRouter);
  app.use(userDashboardThemeRouter);
  app.use(aiHubRouter);
  app.use(editAndGenerateStreamRouter);
  app.use(integrationsStatusRouter);
  app.use(adminActivityLogsRouter);
  app.use(keywordFollowingRouter);
  app.use(interestsRouter);
  app.use(newsMapRouter);
  app.use(dailyBriefTodayRouter);
  app.use(trendingKeywordsRouter);
  app.use(socialFollowingRouter);
  app.use(liveNewsRouter);
  app.use(enLiveNewsRouter);
  app.use(urLiveNewsRouter);
  app.use(setupRouter);
  app.use(smartInterestsRouter);
  app.use(homepageRouter);
  app.use(focalPointsRouter);
  registerTwoFactorRoutes(app);
  app.use(editorPresenceRouter);
  registerThemeRoutes(app);
  registerStoryRoutes(app);
  registerAbTestRoutes(app);
  app.use(focusSessionsRouter);
  app.use(edgeMetaRouter);
  app.use(aiPublicStatsRouter);
  app.use(aiStaffRouter);
  app.use(opsRoomRouter);
  app.use(agentStudioRouter);
  app.use(editorUiFlagsRouter);
  app.use(articleEditLocksRouter);
  app.use(opinionTicketsRouter);
  app.use(opinionAuthorWorkspaceRouter);
  app.use(opinionWritersRouter);
  app.use(opinionWriterFilesRouter);
  app.use(writerVoiceRouter);
  app.use(opinionWriterFeedbackRouter);
  app.use(opinionWriterAnnouncementsRouter);
  app.use(opinionReaderExtrasRouter);
  app.use(opinionFrontRouter);
  app.use(newsFeedRouter);
  app.use(opinionSlotChangeRouter);
  app.use(authorsPublicRouter);
  app.use(reporterMediaLicenseRouter);
  app.use(reporterArticleListRouter);
  app.use(reporterAnalyticsRouter);
  app.use(sabqPlusPreviewRouter);
  app.use(nationalDayBlockRouter);
  app.use(staffProfilesRouter);
  app.use(publicBylineRouter);
  app.use(meetingsRouter);
  app.use(meetingMinutesRouter);
  app.use(meetingArchiveRouter);
  // طلبات البوتات (/api/internal/bot-*) تفضّل Claude في نصوص الذكاء الاصطناعي (2026-12-02).
  app.use(botAiContextMiddleware);
  // النسخة الإنجليزية أولاً حتى لا يلتقط راوتر العربية المسار /en كمعرّف مادة.
  app.use(enBotDraftsRouter);
  // بحث القارئ في النسخة الإنجليزية — GET /api/en/search (en_articles المنشورة فقط)
  app.use(enSearchRouter);
  // بحث القارئ في النسخة الأوردية — GET /api/ur/search (ur_articles المنشورة فقط)
  app.use(urSearchRouter);
  app.use(enDashboardStatsRouter);
  // مسودات البوتات (نشر سبق / Grok) — /api/internal/bot-drafts، Bearer لكل بوت، draft فقط
  app.use(botDraftsRouter);
  // بوت الديسك (استفسارات المساهمين + مقترحات النشر الاجتماعي) — /api/internal/bot-desk، Bearer botpub_*
  app.use(botDeskRouter);
  // «عين المناوبة» — /api/internal/bot-desk/duty/*، قراءة فقط، superuser أو content_duty.monitor
  app.use(botDeskDutyRouter);
  // تطبيق الديسك للمنسوبين (Sabq Desk iOS — com.sabq.desk) — /api/v1/staff، Bearer جلسة عضو + 2FA إلزامي
  app.use("/api/v1/staff", staffAppMobileRouter);
  // «مكتب سبق» على الويب (sabq.org/desk) — الواجهة نفسها بجلسة الويب (Passport + CSRF)، لا Bearer
  app.use("/api/desk", deskWebRouter);
  // لوحة المراسل والمشرف في تطبيق «سبق» (iOS) — /api/v1/editorial، Bearer جلسة عضو + 2FA إلزامي
  app.use("/api/v1/editorial", mobileEditorialRouter);
  app.use(botPublisherTokensRouter);
  // نشر X للبوت الخارجي — /api/internal/bot-social، توكن منفصل عن مسودات البوت
  app.use(botSocialRouter);
  app.use(publishFirstRouter);
  app.use(articleHistoryRouter);
  // سجل «تحرير وتوليد شامل» (للمسؤول ومدير النظام)
  app.use(smartEditRunsRouter);
  app.use(articleEditRequestsRouter);
  app.use(reportersAdminRouter);
  app.use(replyPolishRouter);
  app.use(correspondentApplicationsRouter);
  app.use(promoteCorrespondentRouter);
  app.use(publisherCampaignsRouter);
  app.use(publisherApplicationsRouter);
  app.use(publisherOnBehalfRouter);
  app.use(adminPublisherNotificationsRouter);
  app.use(publisherPortalRouter);
  app.use(publisherStoreRouter);
  app.use(deployWebhooksRouter);
  app.use(mailersendWebhookRouter);
  app.use(cspReportRouter);
  app.use(accessibilityTelemetryRouter);
  app.use(readingSettingsRouter);
  app.use(muqtarabOwnRouter);
  app.use(muqtarabAIRouter);
  app.use(muqtarabWriterRouter);
  registerAnnouncementRoutes(app);
  registerShortsRoutes(app);
  registerCalendarRoutes(app);
  // خطط التغطية ورابط الاشتراك في «تقويم سبق» (المرحلة 3، docs/systems/calendar/SYSTEM.md)
  app.use(coverageRouter);
  app.use(promiseTrackerRouter);
  registerTaskRoutes(app);
  registerWalletRoutes(app);
  registerWorldCupRoutes(app);
  registerAsianCupRoutes(app);
  registerGulfCupRoutes(app);
  registerKingsCupRoutes(app);
  registerSportsRoutes(app);
  registerTransferCenterRoutes(app);
  registerSportsIntelRoutes(app);
  registerSportsSnapsRoutes(app);
  app.use(sportsTournamentsRouter);
  registerSportsLiveStreamRoutes(app);
  // اقتصاد سبق الحي — بيانات ساما + SSE
  registerEconomyRoutes(app);
  registerRadarRoutes(app);
  registerNewsRadarRoutes(app);
  registerCoverageGapRoutes(app);
  registerSportmonksNewsRoutes(app);
  registerSportsNamesRoutes(app);
  app.use(commentReactionsRouter);
  app.use(commentReactionsMobileRouter);
  app.use(commentSafetyMobileRouter);
  app.use(keywordFollowingMobileRouter);
  app.use(readerInboxMobileRouter);
  app.use(topicCommentsRouter);
  app.use(commentAppealsRouter);
  app.use(commentFarmingRouter);
  app.use(topicSummaryAudioRouter);
  app.use(wcPredictionsRouter);
  app.use(predictionsCoreRouter);
  app.use(predictionsMobileRouter);
  app.use(gcMajlisRouter);
  app.use(gcFantasyRouter);
  app.use(rslPredictionsRouter);
  app.use(mediaLibraryRouter);
  app.use(logoLibraryRouter);
  app.use(userAdminRouter);
  app.use(socialPublishingRouter);
  app.use(promptStudioRouter);
  app.use(articleViewStatsRouter);
  app.use(articleResurfaceRouter);
  // فحص الظل لتطابق العنوان مع المتن (مطفأ افتراضياً): القائمة + ربط حفظ storage.
  app.use(titleChecksRouter);
  installTitleCheckStorageHooks(storage);
  app.use(articlePrClientReportRouter);
  app.use(keywordRouter);
  app.use(editorAlertsRouter);
  app.use(dashboardPulseRouter);
  app.use(adminToolsRouter);
  app.use(systemsCatalogRouter);
  app.use(surveysRouter);
  // Smart Blocks / Homepage Stage — قبل معالجات routes.ts القديمة لنفس المسارات
  app.use(smartBlocksRouter);
  app.use("/api/sahraa-tv-block", sahraaTvBlockRouter);
  app.use(wcNumbersReportRouter);
  app.use(accountSecurityRouter);
  app.use(officialLettersRouter);
  // إكمال تسجيل عضوية الجوال + استكمال الحسابات القديمة (auth-rbac)
  app.use(phoneRegistrationRouter);
  app.use(audioNewsletterCompatibilityRouter);
  // نظام التحرير الموحد «محرر سبق» (docs/editorial-ai-unified-system-plan-2026-08-03.md)
  app.use(editorialAiRouter);
  app.use(editorialResearchRouter);
  // أنماط توليد الصور (editorial)
  app.use(imageStylesRouter);
  app.use(deepseekLabRouter);
  app.use(editorialImagesRouter);
  app.use(infographicStudioRouter);
  // معالج استخراج ومعاينة روابط الفيديو (YouTube, Dailymotion, X/Twitter)
  app.use(videoResolverRouter);
  app.use(mawaeedRouter);
  // صفحات الشخصيات والمدن والجهات (/entity، /entities) وخريطتها.
  app.use(entityPagesRouter);
  // صفحات البطولات والأندية (/sports/league، /sports/club): أخبارها وخريطتها.
  app.use(sportsPagesRouter);
  app.use(publishBannedWordsRouter);
  // من أرشف المادة (سطر سبب الأرشفة في قائمة الأخبار) — قبل /api/admin/articles/:id.
  app.use(articleArchiversRouter);
  // Grok Bot يضيف الكلمات المحظورة (Bearer توكن البوت المشترك).
  app.use(botBannedWordsRouter);
  // موصل MCP للوحة التحكم — POST /api/mcp، Bearer botpub_ لحساب بوت مخصص (docs/systems/mcp-connector)
  app.use(mcpRouter);
  // صفحة «صلاحيات البوتات» — /api/admin/mcp-bots (mcp_bots.manage)
  app.use(mcpBotsAdminRouter);
  // صفحة «الموصلات» — /api/admin/connectors (connectors.manage): بوتات الاستوديو تستخدم خدمات خارجية عبر MCP
  app.use(connectorsAdminRouter);
  app.use(seoWeeklyRouter);
  app.use(infathRouter);
  // «سلاسل سبق» — /api/threads (عام) و/api/threads/admin (articles.publish)
  app.use(threadSeriesRouter);
  app.use(servicePagesRouter);
  app.use(serviceGuidesRouter);
  app.use(serviceGuideDeskRouter);
  app.use(serviceGuideAdminRouter);
  app.use(contentDutyRouter);
  app.use(contentDutyMonthlyReportsRouter);
  app.use(dutyChatRouter);
  // «أعرِب»: إعراب الجمل للعموم (docs/systems/irab/SYSTEM.md)
  app.use(irabRouter);
  // «اسأل مُعين» في دليل الخدمات (docs/systems/mawaeed/SYSTEM.md)
  app.use(serviceGuideAskRouter);
  app.use(newsAskRouter);
  // «إعلانات سبق» الموحدة (docs/systems/ads/SYSTEM.md)
  app.use(sabqAdsPublicRouter);
  // «محاسب سبق»: عروض الأسعار والفواتير من بوت المحاسبة
  app.use(sabqAdsAccountingRouter);
  app.use(advertiserPortalRouter);
  app.use(sabqAdsRouter);
}
