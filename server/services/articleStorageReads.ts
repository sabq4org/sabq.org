import { and, desc, eq, ilike, inArray, isNull, ne, not, or, sql, type SQL } from "drizzle-orm";
import { alias as aliasedTable } from "drizzle-orm/pg-core";
import { db } from "../db";
import { articles, categories, users } from "@shared/schema";
import type { ArticleWithDetails } from "@shared/schema";
import { articleListSelect, categoryBasicSelect, userPublicSelect } from "../selectHelpers";

export async function getArticleBySlugRead(
  slug: string,
  userId?: string,
  userRole?: string,
): Promise<ArticleWithDetails | undefined> {
  // OPTIMIZED: Single query with inline subqueries to reduce from 5 DB connections to 1
  // This significantly improves performance on Neon serverless (~4s -> ~800ms)

  const userIdParam = userId || null;

  const results = await db.execute(sql`
    SELECT
      a.*,
      -- Category fields
      c.id as category_id,
      c.name_ar as category_name,
      c.name_en as category_name_en,
      c.slug as category_slug,
      c.english_slug as category_english_slug,
      c.color as category_color,
      c.icon as category_icon,
      c.description as category_description,
      c.status as category_status,
      c.display_order as category_display_order,
      c.is_ifox_category as category_is_ifox_category,
      -- Author (users) fields (narrow: no password/email/secrets)
      u.id as author_id,
      u.first_name as author_first_name,
      u.last_name as author_last_name,
      u.profile_image_url as author_profile_image_url,
      u.bio as author_bio,
      u.gender as author_gender,
      -- Reporter (users) fields (narrow: no password/email/secrets)
      r.id as reporter_id,
      r.first_name as reporter_first_name,
      r.last_name as reporter_last_name,
      r.profile_image_url as reporter_profile_image_url,
      r.bio as reporter_bio,
      r.gender as reporter_gender,
      -- Staff member fields (for author)
      s.id as staff_id,
      s.name_ar as staff_name_ar,
      s.slug as staff_slug,
      s.profile_image as staff_profile_image,
      s.is_verified as staff_is_verified,
      s.bio_ar as staff_bio_ar,
      -- Reporter staff member fields
      rs.id as reporter_staff_id,
      rs.name_ar as reporter_staff_name_ar,
      rs.slug as reporter_staff_slug,
      rs.profile_image as reporter_staff_profile_image,
      rs.is_verified as reporter_staff_is_verified,
      rs.bio_ar as reporter_staff_bio_ar,
      -- Publisher fields
      p.id as publisher_id_ref,
      p.agency_name as publisher_agency_name,
      p.agency_name_en as publisher_agency_name_en,
      p.logo_url as publisher_logo_url,
      -- Inline counts (avoid separate queries)
      (SELECT COUNT(*)::int FROM reactions WHERE article_id = a.id) as reactions_count,
      (SELECT COUNT(*)::int FROM comments WHERE article_id = a.id) as comments_count,
      -- User-specific flags (use CASE to handle null userId)
      CASE
        WHEN ${userIdParam}::text IS NULL THEN false
        ELSE EXISTS(SELECT 1 FROM bookmarks WHERE article_id = a.id AND user_id = ${userIdParam})
      END as is_bookmarked,
      CASE
        WHEN ${userIdParam}::text IS NULL THEN false
        ELSE EXISTS(SELECT 1 FROM reactions WHERE article_id = a.id AND user_id = ${userIdParam})
      END as has_reacted
    FROM articles a
    LEFT JOIN categories c ON a.category_id = c.id
    LEFT JOIN users u ON a.author_id = u.id
    LEFT JOIN users r ON a.reporter_id = r.id
    LEFT JOIN staff s ON s.user_id = u.id
    LEFT JOIN staff rs ON rs.user_id = r.id
    LEFT JOIN publishers p ON a.publisher_id = p.id
    WHERE a.slug = ${slug} OR a.english_slug = ${slug}
    LIMIT 1
  `);

  if (results.rows.length === 0) return undefined;

  const row = results.rows[0] as any;

  // Security: Prevent access to archived articles for non-admin/editor users
  if (row.status === 'archived') {
    const isAuthorized = userRole === 'system_admin' || userRole === 'admin' || userRole === 'editor';
    if (!isAuthorized) {
      // الوصول المرفوض من زائر غير مسجّل سلوكٌ طبيعي (روابط قديمة/زواحف)
      // وكان يملأ السجلّات بضجيج بلا قيمة. نُسجّل فقط محاولات المستخدمين
      // المسجّلين غير المصرّح لهم لأنها الإشارة الأمنية الفعلية.
      if (userId) {
        console.warn(`[SECURITY] Archived article access denied - Article: ${row.slug}, UserRole: ${userRole || 'unknown'}, UserId: ${userId}`);
      }
      return undefined;
    }
  }

  // Reconstruct article object with proper camelCase
  const article = {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    content: row.content,
    excerpt: row.excerpt,
    slug: row.slug,
    englishSlug: row.english_slug,
    imageUrl: row.image_url,
    thumbnailUrl: row.thumbnail_url,
    imageSizes: row.image_sizes,
    videoUrl: row.video_url,
    audioUrl: row.audio_url,
    categoryId: row.category_id,
    authorId: row.author_id,
    reporterId: row.reporter_id,
    status: row.status,
    views: row.views,
    displayOrder: row.display_order,
    isBreaking: row.is_breaking,
    isFeatured: row.is_featured,
    isReading: row.is_reading ?? false,
    isEditorPick: row.is_editor_pick,
    isDeepDive: row.is_deep_dive,
    readingTime: row.reading_time,
    articleType: row.article_type,
    language: row.language,
    tags: row.tags,
    keywords: row.keywords,
    metaTitle: row.meta_title,
    metaDescription: row.meta_description,
    socialTitle: row.social_title,
    socialDescription: row.social_description,
    createdAt: row.created_at ? new Date(row.created_at + 'Z').toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at + 'Z').toISOString() : null,
    publishedAt: row.published_at ? new Date(row.published_at + 'Z').toISOString() : null,
    scheduledAt: row.scheduled_at ? new Date(row.scheduled_at + 'Z').toISOString() : null,
    archivedAt: row.archived_at ? new Date(row.archived_at + 'Z').toISOString() : null,
    archivedBy: row.archived_by,
    seo: row.seo,
    seoContent: row.seo_content,
    seoMetadata: row.seo_metadata,
    aiGenerated: row.ai_generated,
    aiBullets: row.ai_bullets,
    aiBulletsGeneratedAt: row.ai_bullets_generated_at ? new Date(row.ai_bullets_generated_at + 'Z').toISOString() : null,
    aiProvider: row.ai_provider,
    aiModel: row.ai_model,
    aiPrompt: row.ai_prompt,
    aiMetadata: row.ai_metadata,
    sourceUrl: row.source_url,
    sourceName: row.source_name,
    imageCaption: row.image_caption,
    imageSource: row.image_source,
    relatedArticleIds: row.related_article_ids,
    location: row.location,
    locationCoordinates: row.location_coordinates,
    importanceScore: row.importance_score,
    sentimentScore: row.sentiment_score,
    factCheckStatus: row.fact_check_status,
    factCheckNotes: row.fact_check_notes,
    factCheckDate: row.fact_check_date,
    factCheckedBy: row.fact_checked_by,
    newsType: row.news_type,
    isAiGeneratedImage: row.is_ai_generated_image,
    aiImageModel: row.ai_image_model,
    isAiGeneratedThumbnail: row.is_ai_generated_thumbnail,
    imageFocalPoint: row.image_focal_point,
    aiSummary: row.ai_summary,
    isVideoTemplate: row.is_video_template,
    videoThumbnailUrl: row.video_thumbnail_url,
    infographicType: row.infographic_type,
    infographicData: row.infographic_data,
    shortCode: row.short_code,
    weeklyPhotosData: row.weekly_photos_data,
    albumImages: row.album_images,
  };

  // Reconstruct category object
  const category = row.category_id ? {
    id: row.category_id,
    nameAr: row.category_name,
    nameEn: row.category_name_en,
    slug: row.category_slug,
    englishSlug: row.category_english_slug,
    color: row.category_color,
    icon: row.category_icon,
    description: row.category_description,
    status: row.category_status,
    displayOrder: row.category_display_order,
    isIfoxCategory: row.category_is_ifox_category,
  } : undefined;

  // Reconstruct author object (narrow: no password/email/secrets)
  const author = row.author_id ? {
    id: row.author_id,
    firstName: row.author_first_name,
    lastName: row.author_last_name,
    profileImageUrl: row.author_profile_image_url,
    bio: row.author_bio,
    gender: row.author_gender,
  } : undefined;

  // Reconstruct reporter object (narrow: no password/email/secrets)
  const reporter = row.reporter_id ? {
    id: row.reporter_id,
    firstName: row.reporter_first_name,
    lastName: row.reporter_last_name,
    profileImageUrl: row.reporter_profile_image_url,
    bio: row.reporter_bio,
    gender: row.reporter_gender,
  } : undefined;

  // Reconstruct staff member object
  const staffMember = row.staff_id ? {
    id: row.staff_id,
    nameAr: row.staff_name_ar,
    slug: row.staff_slug,
    profileImage: row.staff_profile_image,
    isVerified: row.staff_is_verified,
    bioAr: row.staff_bio_ar,
  } : undefined;

  // Reconstruct reporter staff member object
  const reporterStaffMember = row.reporter_staff_id ? {
    id: row.reporter_staff_id,
    nameAr: row.reporter_staff_name_ar,
    slug: row.reporter_staff_slug,
    profileImage: row.reporter_staff_profile_image,
    isVerified: row.reporter_staff_is_verified,
    bioAr: row.reporter_staff_bio_ar,
  } : undefined;

  // Reconstruct publisher object
  const publisher = row.publisher_id_ref ? {
    id: row.publisher_id_ref,
    agencyName: row.publisher_agency_name,
    agencyNameEn: row.publisher_agency_name_en,
    logoUrl: row.publisher_logo_url,
  } : undefined;

  return {
    ...article,
    category,
    author: article.articleType === 'opinion' ? (author || undefined) : (reporter || author || undefined),
    opinionAuthor: article.articleType === 'opinion' ? author : undefined,
    staff: article.articleType === 'opinion' ? (staffMember?.id ? staffMember : undefined) : (reporterStaffMember?.id ? reporterStaffMember : (!reporter && staffMember?.id ? staffMember : undefined)),
    publisher,
    isBookmarked: Boolean(row.is_bookmarked),
    hasReacted: Boolean(row.has_reacted),
    reactionsCount: Number(row.reactions_count) || 0,
    commentsCount: Number(row.comments_count) || 0,
  } as unknown as ArticleWithDetails;
}

export type ArticleReadFilters = {
  categoryId?: string;
  status?: string;
  authorId?: string;
  searchQuery?: string;
  userRole?: string;
  includeAI?: boolean;
  limit?: number;
  orderBy?: string;
};

export async function getArticlesRead(
  filters: ArticleReadFilters | undefined,
  getIfoxCategoryIds: () => Promise<string[]>,
): Promise<ArticleWithDetails[]> {
  // Security: Check authorization BEFORE applying status filter
  const isAuthorized = filters?.userRole === 'system_admin' ||
                      filters?.userRole === 'admin' ||
                      filters?.userRole === 'editor';

  // CRITICAL SECURITY: Prevent unauthorized access to archived articles
  if (filters?.status === 'archived' && !isAuthorized) {
    console.warn(`[SECURITY] Unauthorized attempt to access archived articles - UserRole: ${filters.userRole || 'unauthenticated'}`);
    return []; // Early return: no results for unauthorized archived requests
  }

  const conditions: (SQL<unknown> | undefined)[] = [];

  if (filters?.categoryId) {
    conditions.push(eq(articles.categoryId, filters.categoryId));
  }

  if (filters?.status) {
    conditions.push(eq(articles.status, filters.status));
  } else {
    // Default to published articles only
    conditions.push(eq(articles.status, "published"));
  }

  if (filters?.authorId) {
    conditions.push(eq(articles.authorId, filters.authorId));
  }

  // شرط البحث يُحل لاحقًا عبر مسار المرشحين (انظر أسفل بناء الشروط) —
  // دمجه مباشرة مع ORDER BY يدفع المخطط لمشي فهرس الترتيب والترشيح صفًا
  // صفًا (قياس 2026-07-25: متوسط 44s للكلمات النادرة).
  const searchPattern = filters?.searchQuery ? `%${filters.searchQuery}%` : null;

  // Exclude opinion articles from regular news feeds
  conditions.push(
    or(
      isNull(articles.articleType),
      ne(articles.articleType, 'opinion')
    )
  );

  // IMPORTANT: Exclude AI/iFox articles from regular news feed unless explicitly requested
  if (!filters?.includeAI) {
    const ifoxCategoryIds = await getIfoxCategoryIds();

    if (ifoxCategoryIds.length > 0) {
      conditions.push(
        or(
          isNull(articles.categoryId),
          not(inArray(articles.categoryId, ifoxCategoryIds))
        )
      );
    }
  }

  // مسار المرشحين للبحث: صفِّ المطابقات أولًا بلا ترتيب — فيستعمل المخطط
  // فهارس trgm (title/excerpt) عبر Bitmap Scan — ثم رتّب الدفعة الصغيرة في
  // الاستعلام الرئيسي. سقف 1000 مرشح يغطي limit الأقصى (500) مرتين.
  if (searchPattern) {
    const candidates = await db
      .select({ id: articles.id })
      .from(articles)
      .where(and(
        ...conditions.filter((c): c is SQL<unknown> => Boolean(c)),
        or(
          sql`lower(${articles.title}) LIKE lower(${searchPattern})`,
          ilike(articles.excerpt, searchPattern),
        ),
      ))
      .limit(1000);
    if (candidates.length === 0) return [];
    conditions.push(inArray(articles.id, candidates.map((c) => c.id)));
  }

  const reporterAlias = aliasedTable(users, 'reporter');

  // ملاحظة انحدار 2026-07-25: كان هذا الاستعلام ملفوفًا بـwithStatementTimeout،
  // وهي معاملة صريحة (BEGIN/SET LOCAL/COMMIT). على نقطة Neon `-pooler` يعمل
  // PgBouncer في وضع transaction pooling، فالمعاملة تُثبّت اتصال خادم طوال
  // مدتها بينما الاستعلام المفرد يحرره فور انتهائه. لفّ أسخن استعلام في
  // التطبيق بمعاملة خفّض التوازي الفعلي عند الـpooler وأنتج موجة
  // «timeout exceeded when trying to connect». سقف زمن الاستعلام يُضبط الآن
  // على مستوى الدور في Neon (ALTER ROLE ... SET statement_timeout) فيسري بلا
  // معاملة ولا اتصال إضافي. لا تُعِد لفّ هذا المسار.
  const results = await db
    .select({
      article: articleListSelect,
      category: categoryBasicSelect,
      author: userPublicSelect,
      reporter: {
        id: reporterAlias.id,
        firstName: reporterAlias.firstName,
        lastName: reporterAlias.lastName,
        profileImageUrl: reporterAlias.profileImageUrl,
        bio: reporterAlias.bio,
      },
    })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .leftJoin(users, eq(articles.authorId, users.id))
    .leftJoin(reporterAlias, eq(articles.reporterId, reporterAlias.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    // «إنعاش»: COALESCE يقدّم الخبر المُنعش دون تغيير تاريخ نشره الظاهر
    .orderBy(desc(articles.displayOrder), desc(sql`COALESCE(${articles.resurfacedAt}, ${articles.publishedAt})`), desc(articles.createdAt))
    .limit(filters?.limit || 500);

  return results.map((r) => ({
    ...r.article,
    category: r.category || undefined,
    author: r.reporter || r.author || undefined,
  })) as unknown as ArticleWithDetails[];
}
