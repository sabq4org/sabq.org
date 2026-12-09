package com.sabq.smart.data.api

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonNames

/**
 * Kotlinx-serializable shapes for the `api/v1` (Bearer) and the public
 * `api` namespaces on `https://sabq.org`. The Sabq backend is forgiving
 * — fields drift between snake_case + camelCase and between nested +
 * flat shapes. [JsonNames] gives us the same tolerance the iOS
 * `APIArticle` decoder has (FlexKey custom decoder, see
 * Services/APIModels.swift line 90).
 *
 * Decoding requires `Json { ignoreUnknownKeys = true; useAlternativeNames = true }`.
 */

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiPaginatedList<T>(
    val items: List<T> = emptyList(),
    val total: Int? = null,
    val page: Int? = null,
    @JsonNames("perPage", "per_page", "limit")
    val perPage: Int? = null,
    @JsonNames("hasMore", "has_more")
    val hasMore: Boolean? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWrappedArray<T>(
    val items: List<T> = emptyList(),
)

/**
 * Response shape for `GET /api/v1/articles`. Differs from
 * [ApiPaginatedList] in that the items field is named `articles`, not
 * `items`. Verified against live production response 2026-05-19.
 */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiArticlesResponse(
    val articles: List<ApiArticle> = emptyList(),
    val total: Int? = null,
    val limit: Int? = null,
    val offset: Int? = null,
    @JsonNames("hasMore", "has_more")
    val hasMore: Boolean? = null,
)

/**
 * Response shape for `GET /api/v1/trending`. Mirrors iOS
 * `APITrendingPageResponse` (`Services/APIModels.swift:1379-1392`) —
 * both `articles`/`data` and `tags`/`keywords` aliases are accepted
 * because backend revs have shipped each spelling at different times.
 */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiTrendingPageResponse(
    @JsonNames("articles", "data")
    val articles: List<ApiArticle> = emptyList(),
    @JsonNames("tags", "keywords")
    val tags: List<String> = emptyList(),
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiArticle(
    /** ID can come back as int or string from the legacy DB; we always
     *  declare String here. If the backend ships an int, a custom
     *  [com.sabq.smart.data.api.LenientStringSerializer] is wired in
     *  Json config to coerce it. */
    val id: String = "",
    val title: String = "",
    val excerpt: String? = null,
    @JsonNames("content", "body", "full_text", "fullText")
    val body: String? = null,

    @JsonNames("ai_summary", "aiSummary")
    val aiSummary: String? = null,
    val summary: String? = null,
    val subtitle: String? = null,

    val slug: String? = null,
    @JsonNames("english_slug", "englishSlug")
    val englishSlug: String? = null,

    @JsonNames("category_name", "section")
    val categoryName: String? = null,
    @JsonNames("category_slug", "section_slug")
    val categorySlug: String? = null,
    val category: ApiCategoryNested? = null,

    // Two shapes coexist for the author field:
    //   - List endpoint ships `"author": "صحيفة سبق"` (plain string)
    //   - Detail endpoint ships `"author": { id, firstName, lastName }`
    // We accept the raw JsonElement here and resolve to a display
    // string in the mapper, exactly the way iOS's APIArticle decoder
    // does at Services/APIModels.swift line 129-139.
    @JsonNames("author_name")
    val authorName: String? = null,
    val author: kotlinx.serialization.json.JsonElement? = null,
    /** صورة كاتب الرأي — نفس مفاتيح iOS (APIModels.swift line 665). */
    @JsonNames("author_image", "authorImage")
    val authorImage: String? = null,
    /** معرّف مُدخل الخبر ومعرّف المراسل المختار — لصفة «مراسل صحفي» (نقل #1598). */
    @JsonNames("author_id", "authorId")
    val authorId: String? = null,
    @JsonNames("reporter_id", "reporterId")
    val reporterId: String? = null,
    /** ملف المراسل الموحد (`staff`) في تفاصيل الخبر العامة. */
    val staff: ApiStaffNested? = null,
    /** `seoMetadata.editorialModifiedAt` هو المصدر الوحيد لـ«آخر تحديث». */
    @JsonNames("seo_metadata", "seoMetadata")
    val seoMetadata: ApiSeoMetadata? = null,
    @JsonNames("editorial_modified_at", "editorialModifiedAt")
    val editorialModifiedAt: String? = null,

    @JsonNames("published_at", "publishedAt", "createdAt", "created_at")
    val publishedAt: String? = null,

    @JsonNames("article_type", "articleType")
    val articleType: String? = null,
    @JsonNames("news_type", "newsType", "type")
    val newsType: String? = null,

    @JsonNames("is_featured", "isFeatured", "featured")
    val isFeatured: Boolean? = null,
    @JsonNames("is_reading", "isReading")
    val isReading: Boolean? = null,
    @JsonNames("is_breaking", "isBreaking")
    val isBreaking: Boolean? = null,

    @JsonNames("image_url", "imageUrl", "image")
    val imageUrl: String? = null,
    /** الإنفوجرافيك الطولي الكامل من `/api/v1` — في القوائم يحمل imageUrl صورة الواجهة. */
    @JsonNames("infographic_image_url", "infographicImageUrl")
    val infographicImageUrl: String? = null,
    /** صورة واجهة الإنفوجرافيك 16:9 كما ترسلها حمولة الويب (`/api/articles`). */
    @JsonNames("infographicBannerUrl", "infographic_banner_url")
    val infographicBannerUrl: String? = null,

    @JsonNames("thumbnail_url", "thumbnailUrl")
    val thumbnailUrl: String? = null,

    @JsonNames("image_focal_point", "imageFocalPoint", "focal_point", "focalPoint")
    val imageFocalPoint: ApiFocalPoint? = null,

    @JsonNames("is_ai_generated_image", "isAiGeneratedImage")
    val isAiGeneratedImage: Boolean? = null,
    @JsonNames("ai_image_model", "aiImageModel")
    val aiImageModel: String? = null,

    /** Opinion-author gender ("male" / "female" / arabic). Drives
     *  the byline label "الكاتب" / "الكاتبة" / "بقلم". Often null
     *  on the regular `/articles` endpoint; comes through on the
     *  `/api/opinion` route. */
    @JsonNames("author_gender", "authorGender")
    val authorGender: String? = null,

    @JsonNames("views", "views_count")
    val viewsCount: Int? = null,
    @JsonNames("comments_count")
    val commentsCount: Int? = null,

    /** Server-computed reading time (whole minutes). */
    @JsonNames("reading_minutes", "readingMinutes")
    val readingMinutes: Int? = null,
    @JsonNames("section_id", "sectionId")
    val sectionId: String? = null,

    /** TipTap-stored tag/keyword list. Backend ships either a string
     *  array OR a list of `{ name }` objects depending on the route; we
     *  accept the array form here and parse the object form in the
     *  domain mapper. */
    @JsonNames("tags", "keywords")
    val tags: kotlinx.serialization.json.JsonElement? = null,

    /** Canonical public article URL — used by the iOS share sheet
     *  fallback. Backend ships it under `article_url` or `articleUrl`
     *  depending on the route. */
    @JsonNames("article_url", "articleUrl", "url", "canonical_url", "canonicalUrl")
    val articleUrl: String? = null,

    val seo: ApiSeo? = null,

    /**
     * Editorial "صور الأسبوع" pack. Backend nests under
     * `weeklyPhotosData.photos` (or the snake-case variant). Present
     * only when `articleType == "weekly_photos"`. Mirrors iOS
     * `APIArticle.weeklyPhotos` decoder at `Services/APIModels.swift:213`.
     */
    @JsonNames("weeklyPhotosData", "weekly_photos_data")
    val weeklyPhotosContainer: ApiWeeklyPhotosContainer? = null,

    @JsonNames("albumImages", "album_images")
    val albumImages: List<String>? = null,

    @JsonNames("whatsappCta", "whatsapp_cta")
    val whatsappCta: ApiWhatsAppCta? = null,
)

@Serializable
data class ApiWhatsAppCta(
    val enabled: Boolean? = null,
    val phone: String? = null,
    val phrase: String? = null,
    val message: String? = null,
    val placement: String? = null,
)

@Serializable
data class ApiWeeklyPhotosContainer(
    val photos: List<ApiWeeklyPhoto> = emptyList(),
)

/**
 * One photo inside a `weekly_photos` article — image + Arabic caption +
 * photographer/source credit. Permissive defaults so a missing
 * caption / credit still yields a renderable row. Mirrors iOS
 * `APIWeeklyPhoto` decoder.
 */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWeeklyPhoto(
    @JsonNames("imageUrl", "image_url", "image")
    val imageUrl: String = "",
    val caption: String = "",
    val credit: String = "",
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiSeo(
    @JsonNames("keywords", "tags")
    val keywords: kotlinx.serialization.json.JsonElement? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiStaffNested(
    val id: String? = null,
    @JsonNames("nameAr", "name", "fullName")
    val nameAr: String? = null,
    val slug: String? = null,
    @JsonNames("profileImage", "avatarUrl", "profile_image")
    val profileImage: String? = null,
    @JsonNames("isVerified", "is_verified")
    val isVerified: Boolean? = null,
    @JsonNames("title", "titleAr", "jobTitle")
    val title: String? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiSeoMetadata(
    @JsonNames("editorialModifiedAt", "editorial_modified_at")
    val editorialModifiedAt: String? = null,
)

/** `/api/reporters/{slug}` — الصفة تُستبدل بها صفة الخبر (نقل #1598). */
@Serializable
data class ApiReporterProfile(
    val title: String? = null,
    val fullName: String? = null,
    val avatarUrl: String? = null,
)

/** «فريق سبق الذكي» — `/api/public/ai-team` (نقل e1dc9c7). */
@Serializable
data class ApiAiTeam(
    val generatedAt: String? = null,
    val team: List<ApiAiTeamMember> = emptyList(),
    val counters: ApiAiTeamCounters? = null,
) {
    /** «لا أرقام وهمية»: بلا أعضاء لا يُعرض القسم. */
    val isRenderable: Boolean get() = team.isNotEmpty()
}

@Serializable
data class ApiAiTeamMember(
    val slug: String = "",
    val nameAr: String = "",
    val titleAr: String = "",
    val departmentAr: String = "",
    val avatarUrl: String? = null,
) {
    /** الصور نسبية على الويب (`/ai-team/rased.jpg`) — نُكمّلها بأصل الموقع. */
    val absoluteAvatarUrl: String?
        get() {
            val raw = avatarUrl?.trim().orEmpty()
            if (raw.isEmpty()) return null
            if (raw.startsWith("http")) return raw
            return "https://sabq.org" + (if (raw.startsWith("/")) raw else "/$raw")
        }
}

@Serializable
data class ApiAiTeamCounters(val monthOps: Int = 0, val teamCount: Int = 0)

@Serializable
data class ApiAuthor(
    @SerialName("firstName") val firstName: String? = null,
    @SerialName("lastName") val lastName: String? = null,
    val name: String? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiCategoryNested(
    val id: String? = null,
    @JsonNames("nameAr", "name")
    val name: String? = null,
    val slug: String? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiCategory(
    val id: String = "",
    @JsonNames("nameAr", "name")
    val name: String = "",
    @JsonNames("name_en", "nameEn")
    val nameEn: String? = null,
    val slug: String? = null,
    val description: String? = null,
    @JsonNames("articles_count", "count")
    val articlesCount: Int? = null,
    val icon: String? = null,
    val color: String? = null,
    @JsonNames("display_order", "displayOrder")
    val displayOrder: Int? = null,
)

@Serializable
data class ApiSectionsResponse(
    val sections: List<ApiCategory> = emptyList(),
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiSearchResponse(
    val query: String = "",
    val articles: List<ApiArticle> = emptyList(),
    val total: Int? = null,
    @JsonNames("hasMore", "has_more")
    val hasMore: Boolean? = null,
)

/**
 * Focal point can ship as a `{x, y}` object with either 0–1 or 0–100
 * numeric encoding. We accept both as Float and normalise downstream
 * via [com.sabq.smart.ui.components.ImageFocalPoint.normalised].
 */
@Serializable
data class ApiFocalPoint(
    val x: Float? = null,
    val y: Float? = null,
)

@Serializable
data class ApiBreakingTicker(
    val items: List<ApiBreakingHeadline> = emptyList(),
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiBreakingHeadline(
    val id: String = "",
    val title: String = "",
    val slug: String? = null,
    @JsonNames("published_at", "publishedAt")
    val publishedAt: String? = null,
)

/**
 * Dashboard-curated "شريط الأخبار العاجلة" — `GET /api/breaking-ticker/
 * active` (server/routes.ts → storage.getActiveBreakingTicker). The
 * payload is `{ topic: {...}, headlines: [...] }` with camelCase keys,
 * or a bare `null` when no topic is active (decoding then fails and
 * callers treat it as "no ticker" via runCatching). Distinct from
 * [ApiBreakingTicker] (`/api/v1/breaking`), which returns breaking-type
 * *articles*. iOS counterpart: `APIBreakingTicker`
 * (Services/APIModels.swift:417).
 */
@Serializable
data class ApiBreakingTickerActive(
    val headlines: List<ApiBreakingTickerHeadline> = emptyList(),
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiBreakingTickerHeadline(
    val id: String = "",
    val headline: String = "",
    @JsonNames("linked_article_slug")
    val linkedArticleSlug: String? = null,
    @JsonNames("linked_article_id")
    val linkedArticleId: String? = null,
    @JsonNames("external_url")
    val externalUrl: String? = null,
)

/** Single entry from `GET /api/trending-keywords`. */
@Serializable
data class ApiTrendingKeyword(
    val keyword: String = "",
    val count: Int = 0,
    val category: String? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiArticleReactionResponse(
    val liked: Boolean,
    @JsonNames("likesCount", "likes_count")
    val likesCount: Int,
)

@Serializable
data class ApiBehaviorEventRequest(
    val articleId: String,
    val eventType: String,
    val dwellSeconds: Int? = null,
    val scrollDepth: Int? = null,
    val completionRate: Int? = null,
    val platform: String = "android",
)

@Serializable
data class ApiBookmarksResponse(
    val success: Boolean,
    val articleIds: List<String> = emptyList(),
    val articles: List<ApiBookmarkArticle> = emptyList(),
)

@Serializable
data class ApiBookmarkArticle(
    val id: String = "",
    val title: String = "",
    val slug: String = "",
    @JsonNames("imageUrl", "image_url")
    val imageUrl: String? = null,
    @JsonNames("categoryName", "category_name")
    val categoryName: String? = null,
    @JsonNames("publishedAt", "published_at")
    val publishedAt: String? = null,
)

@Serializable
data class ApiAuthorPage(
    val author: ApiAuthorProfile,
    val stats: ApiAuthorStats? = null,
    val topCategories: List<ApiAuthorCategory> = emptyList(),
    val recentArticles: List<ApiArticle> = emptyList(),
    /** كاتب الرأي فقط (#2257): يوم الكتابة، الموعد القادم، كتّاب اليوم نفسه. */
    val writer: ApiWriterExtras? = null,
)

@Serializable
data class ApiWriterPeer(
    val id: String = "",
    val name: String = "",
    val avatarUrl: String? = null,
)

/** `weekday`: 0 الأحد … 6 السبت بتوقيت الرياض. */
@Serializable
data class ApiWriterExtras(
    val weekday: Int? = null,
    val nextDayKey: String? = null,
    val usualCategories: List<String> = emptyList(),
    val peers: List<ApiWriterPeer> = emptyList(),
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiAuthorProfile(
    val id: String = "",
    val name: String = "",
    val role: String = "",
    @JsonNames("avatarUrl", "avatar_url")
    val avatarUrl: String? = null,
    val bio: String? = null,
    @JsonNames("jobTitle", "job_title")
    val jobTitle: String? = null,
    val department: String? = null,
    @JsonNames("joinedAt", "joined_at")
    val joinedAt: String? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiAuthorStats(
    @JsonNames("articleCount", "article_count")
    val articleCount: Int = 0,
    @JsonNames("totalViews", "total_reads", "total_views")
    val totalViews: Int = 0,
    @JsonNames("earliestPublish", "earliest_publish")
    val earliestPublish: String? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiAuthorCategory(
    val id: String = "",
    @JsonNames("nameAr", "name_ar", "name")
    val nameAr: String = "",
    val color: String? = null,
    val icon: String? = null,
    val count: Int = 0,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiMediaAsset(
    val id: String = "",
    @JsonNames("displayOrder", "display_order")
    val displayOrder: Int = 0,
    @JsonNames("altText", "alt_text")
    val altText: String? = null,
    val mediaFile: ApiMediaFile? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiMediaFile(
    val id: String = "",
    val url: String = "",
    @JsonNames("fileName", "file_name")
    val fileName: String? = null,
)

// -- Contributor Dashboard ------------------------------------------

@Serializable
data class ApiContributorAnalytics(
    val success: Boolean = true,
    val role: String = "writer",
    @JsonNames("totalArticles", "total_articles")
    val totalArticles: Int = 0,
    @JsonNames("publishedArticles", "published_articles")
    val publishedArticles: Int = 0,
    @JsonNames("draftArticles", "draft_articles")
    val draftArticles: Int = 0,
    @JsonNames("pendingArticles", "pending_articles")
    val pendingArticles: Int = 0,
    @JsonNames("needsChangesArticles", "needs_changes_articles")
    val needsChangesArticles: Int = 0,
    @JsonNames("rejectedArticles", "rejected_articles")
    val rejectedArticles: Int = 0,
    @JsonNames("totalViews", "total_views")
    val totalViews: Int = 0,
    @JsonNames("totalLikes", "total_likes")
    val totalLikes: Int = 0,
    @JsonNames("totalComments", "total_comments")
    val totalComments: Int = 0,
    @JsonNames("totalBookmarks", "total_bookmarks")
    val totalBookmarks: Int = 0,
    @JsonNames("dailyStats", "daily_stats")
    val dailyStats: List<ApiDailyStat> = emptyList(),
    @JsonNames("bestArticleThisWeek", "best_article_this_week")
    val bestArticleThisWeek: ApiBestArticle? = null,
    val comparison: ApiComparison = ApiComparison(),
    val followers: ApiFollowerData = ApiFollowerData(),
    @JsonNames("topArticles", "top_articles")
    val topArticles: List<ApiTopArticle> = emptyList(),
    @JsonNames("featuredComment", "featured_comment")
    val featuredComment: ApiFeaturedComment? = null,
    @JsonNames("publishingActivity", "publishing_activity")
    val publishingActivity: ApiPublishingActivity = ApiPublishingActivity(),
    val articles: List<ApiContributorArticle> = emptyList(),
)

@Serializable
data class ApiDailyStat(
    val date: String = "",
    val views: Int = 0,
    val likes: Int = 0,
    val comments: Int = 0,
)

@Serializable
data class ApiBestArticle(
    val id: String = "",
    val title: String = "",
    val views: Int = 0,
)

@Serializable
data class ApiComparison(
    @JsonNames("viewsThisMonth", "views_this_month")
    val viewsThisMonth: Int = 0,
    @JsonNames("viewsLastMonth", "views_last_month")
    val viewsLastMonth: Int = 0,
    @JsonNames("likesThisMonth", "likes_this_month")
    val likesThisMonth: Int = 0,
    @JsonNames("likesLastMonth", "likes_last_month")
    val likesLastMonth: Int = 0,
)

@Serializable
data class ApiFollowerData(
    val count: Int = 0,
    @JsonNames("dailyGrowth", "daily_growth")
    val dailyGrowth: List<ApiFollowerDay> = emptyList(),
)

@Serializable
data class ApiFollowerDay(
    val date: String = "",
    val count: Int = 0,
)

@Serializable
data class ApiTopArticle(
    val id: String = "",
    val title: String = "",
    val views: Int = 0,
    val likes: Int = 0,
    val comments: Int = 0,
    val bookmarks: Int = 0,
)

@Serializable
data class ApiFeaturedComment(
    val content: String = "",
    @JsonNames("userName", "user_name")
    val userName: String = "قارئ",
    @JsonNames("articleTitle", "article_title")
    val articleTitle: String = "",
    @JsonNames("articleId", "article_id")
    val articleId: String = "",
)

@Serializable
data class ApiPublishingActivity(
    @JsonNames("lastPublishedAt", "last_published_at")
    val lastPublishedAt: String? = null,
    @JsonNames("daysSinceLastPublished", "days_since_last_published")
    val daysSinceLastPublished: Int? = null,
    @JsonNames("thisWeekCount", "this_week_count")
    val thisWeekCount: Int = 0,
    @JsonNames("thisMonthCount", "this_month_count")
    val thisMonthCount: Int = 0,
)

@Serializable
data class ApiContributorArticle(
    val id: String = "",
    val title: String = "",
    val status: String = "",
    @JsonNames("reviewStatus", "review_status")
    val reviewStatus: String? = null,
    @JsonNames("reviewNotes", "review_notes")
    val reviewNotes: String? = null,
    val views: Int = 0,
    val likes: Int = 0,
    val comments: Int = 0,
    val bookmarks: Int = 0,
    @JsonNames("publishedAt", "published_at")
    val publishedAt: String? = null,
    @JsonNames("createdAt", "created_at")
    val createdAt: String? = null,
)

@Serializable
data class ApiContributorRanking(
    val success: Boolean = true,
    val rank: Int? = null,
    @JsonNames("totalAuthors", "total_authors")
    val totalAuthors: Int = 0,
    val percentile: Int = 0,
    @JsonNames("myViews", "my_views")
    val myViews: Int = 0,
    @JsonNames("isTopTen", "is_top_ten")
    val isTopTen: Boolean = false,
)

// -- موعد النشر الأسبوعي لكاتب الرأي ------------------------------

/** بانر الموعد بثلاث حالات: ok | reminder | late */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterScheduleBanner(
    val weekday: Int = 0,
    @JsonNames("publishTime", "publish_time")
    val publishTime: String = "06:00",
    @JsonNames("nextPublishAt", "next_publish_at")
    val nextPublishAt: String? = null,
    @JsonNames("submitDeadline", "submit_deadline")
    val submitDeadline: String? = null,
    val state: String = "ok",
    @JsonNames("hasUpcoming", "has_upcoming")
    val hasUpcoming: Boolean = false,
)

/** بانر لمن له يوم، أو canChoose + ازدحام الأيام لمن لا يوم له */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterScheduleResponse(
    val success: Boolean = true,
    val banner: ApiWriterScheduleBanner? = null,
    @JsonNames("canChoose", "can_choose")
    val canChoose: Boolean = false,
    @JsonNames("dayLoads", "day_loads")
    val dayLoads: List<Int> = emptyList(),
    /** مقال الكاتب الذي يقفل الإرسال (مجدول، أو مسودة قيد المراجعة/معتمدة). */
    @JsonNames("activeArticle", "active_article")
    val activeArticle: ApiWriterActiveArticle? = null,
)

@Serializable
data class ApiWriterActiveArticle(
    val id: String = "",
    val title: String = "",
    val status: String? = null,
    val reviewStatus: String? = null,
)

@Serializable
data class WriterSchedulePickRequest(val weekday: Int)

// -- مساحة الكاتب (لوحة الكاتب بأربعة تبويبات — مرآة WriterWorkspaceView في iOS) --

@Serializable
data class ApiWriterDeskItem(
    val id: String = "",
    val title: String = "",
    val status: String = "draft",
    @JsonNames("reviewStatus", "review_status")
    val reviewStatus: String? = null,
    @JsonNames("reviewNotes", "review_notes")
    val reviewNotes: String? = null,
    @JsonNames("nextAction", "next_action")
    val nextAction: String = "متابعة الكتابة",
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterTrackingArticle(
    val id: String = "",
    val title: String = "",
    val status: String = "draft",
    @JsonNames("reviewStatus", "review_status")
    val reviewStatus: String? = null,
    @JsonNames("reviewNotes", "review_notes")
    val reviewNotes: String? = null,
    @JsonNames("scheduledAt", "scheduled_at")
    val scheduledAt: String? = null,
    @JsonNames("publishedAt", "published_at")
    val publishedAt: String? = null,
    @JsonNames("updatedAt", "updated_at")
    val updatedAt: String? = null,
    /** منشور X لهذا المقال حيّ — يخفي «اقتراح منشور X» (مثل iOS). */
    @JsonNames("socialPostLive", "social_post_live")
    val socialPostLive: Boolean = false,
)

/** حالة «اقتراح منشور X» — GET /api/v1/contributor/articles/:id/social-proposal */
@Serializable
data class ApiWriterSocialProposalStatus(
    val eligible: Boolean = false,
    val reason: String? = null,
    val remainingMs: Double = 0.0,
    val existingText: String? = null,
    val existingStatus: String? = null,
)

@Serializable
data class WriterSocialProposalBody(val text: String, val textSource: String)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterPulseComment(
    val content: String = "",
    @JsonNames("articleTitle", "article_title")
    val articleTitle: String = "مقالك",
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterReaderPulse(
    @JsonNames("commentsCount", "comments_count")
    val commentsCount: Int = 0,
    @JsonNames("positiveShare", "positive_share")
    val positiveShare: Int = 0,
    @JsonNames("highlightedComment", "highlighted_comment")
    val highlightedComment: ApiWriterPulseComment? = null,
    val message: String = "",
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterFollowUp(
    @JsonNames("articleId", "article_id")
    val articleId: String = "",
    val title: String = "",
    val prompt: String = "",
)

@Serializable
data class ApiWriterCalendarItem(
    val id: String = "",
    val name: String = "",
    val date: String = "",
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterMonthlyBrief(
    @JsonNames("publishedCount", "published_count")
    val publishedCount: Int = 0,
    val views: Int = 0,
    val message: String = "",
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterWorkspace(
    val success: Boolean = true,
    val desk: List<ApiWriterDeskItem> = emptyList(),
    val tracking: List<ApiWriterTrackingArticle> = emptyList(),
    @JsonNames("readerPulse", "reader_pulse")
    val readerPulse: ApiWriterReaderPulse? = null,
    @JsonNames("followUp", "follow_up")
    val followUp: ApiWriterFollowUp? = null,
    val calendar: List<ApiWriterCalendarItem> = emptyList(),
    @JsonNames("monthlyBrief", "monthly_brief")
    val monthlyBrief: ApiWriterMonthlyBrief? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterIdea(
    val id: String = "",
    val title: String = "",
    val angle: String = "",
    @JsonNames("whyNow", "why_now")
    val whyNow: String = "",
    val audience: String = "",
    val kind: String = "specialty",
)

@Serializable
data class ApiWriterIdeasResponse(
    val success: Boolean = true,
    val ideas: List<ApiWriterIdea> = emptyList(),
)

@Serializable
data class IdeaCoachRequest(val idea: String)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterCoachResult(
    val success: Boolean = true,
    val reflection: String? = null,
    val questions: List<String> = emptyList(),
    @JsonNames("thesisOptions", "thesis_options")
    val thesisOptions: List<String> = emptyList(),
    val outline: List<String> = emptyList(),
    val counterpoint: String? = null,
    @JsonNames("sourcesToSeek", "sources_to_seek")
    val sourcesToSeek: List<String> = emptyList(),
    val cautions: List<String> = emptyList(),
)

@Serializable
data class ArticleReviewRequest(val articleId: String)

@Serializable
data class ApiWriterReviewCheck(
    val key: String = "",
    val label: String = "",
    val score: Int = 0,
    val note: String = "",
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ApiWriterReviewResult(
    val success: Boolean = true,
    @JsonNames("overallScore", "overall_score")
    val overallScore: Int? = null,
    val summary: String? = null,
    val checks: List<ApiWriterReviewCheck> = emptyList(),
    @JsonNames("headlineSuggestions", "headline_suggestions")
    val headlineSuggestions: List<String> = emptyList(),
    @JsonNames("sourceFlags", "source_flags")
    val sourceFlags: List<String> = emptyList(),
    @JsonNames("sensitiveClaims", "sensitive_claims")
    val sensitiveClaims: List<String> = emptyList(),
    val strengths: List<String> = emptyList(),
)

@Serializable
data class ApiWriterStyleProfile(
    val success: Boolean = true,
    val ready: Boolean = false,
    val message: String? = null,
    val signature: String? = null,
    val traits: List<String> = emptyList(),
    val guidance: List<String> = emptyList(),
)

@Serializable
data class ApiWriterSchedulePickResponse(
    val success: Boolean = false,
    val message: String? = null,
)



/** جسم `/articles/:id/view`؛ الخادم يفترض «ios» عند غياب platform. */
@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ArticleViewBody(
    @EncodeDefault(EncodeDefault.Mode.ALWAYS)
    val platform: String = "android",
    val appVersion: String? = null,
)

@Serializable
data class ApiArticleViewResponse(
    val success: Boolean = false,
)

/** `GET /api/cache-invalidation/check` → `{ lastUpdate }` (epoch ms). */
@Serializable
data class ApiCacheInvalidationCheck(val lastUpdate: Double? = null)
