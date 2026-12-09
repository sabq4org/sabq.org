package com.sabq.smart.feature.article

import android.content.Intent
import android.app.PendingIntent
import android.os.SystemClock
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.outlined.Contrast
import androidx.compose.material.icons.outlined.RemoveCircle
import androidx.compose.material.icons.outlined.SentimentSatisfied
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.FormatQuote
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PersonAddAlt1
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.TextFields
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.Flag
import com.sabq.smart.feature.comments.CommentReportReason
import com.sabq.smart.feature.comments.visibleComments
import androidx.compose.material.icons.outlined.AutoStories
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Link
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import com.sabq.smart.util.ImageAlign
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.material.icons.outlined.IosShare
import androidx.compose.foundation.layout.heightIn
import com.sabq.smart.ui.components.sabqNewsSurface
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.sabq.smart.data.Article
import com.sabq.smart.data.BookmarksStore
import com.sabq.smart.data.LikesStore
import com.sabq.smart.data.BehaviorTracker
import com.sabq.smart.data.analytics.SabqAnalytics
import com.sabq.smart.data.analytics.AnalyticsPolicy
import com.sabq.smart.data.analytics.AnalyticsReadingSession
import com.sabq.smart.data.Comment
import com.sabq.smart.feature.auth.AuthViewModel
import com.sabq.smart.feature.settings.SettingsViewModel
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.foundation.text.ClickableText
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.filled.Collections
import android.net.Uri
import java.util.UUID
import com.sabq.smart.util.InlineRun
import com.sabq.smart.util.GalleryImage
import com.sabq.smart.util.VideoProvider
import com.sabq.smart.ui.components.BreakingPill
import com.sabq.smart.ui.components.ReadingPill
import com.sabq.smart.ui.components.CommentComposer
import com.sabq.smart.ui.components.CommentRow
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.ui.input.pointer.pointerInput
import com.sabq.smart.ui.components.FocalCachedAsyncImage
import com.sabq.smart.ui.components.ImageLightbox
import com.sabq.smart.ui.components.rememberSabqHaptics
import androidx.compose.ui.layout.ContentScale
import coil.compose.SubcomposeAsyncImage
import coil.request.ImageRequest
import androidx.compose.ui.platform.LocalContext
import com.sabq.smart.ui.components.SmallActionButton
import com.sabq.smart.ui.components.StatusChip
import com.sabq.smart.ui.theme.SabqTheme
import com.sabq.smart.ui.components.ArticleSidebarModule
import com.sabq.smart.ui.components.SidebarArticleRow
import com.sabq.smart.ui.components.SidebarRowDivider
import com.sabq.smart.util.formatRelativeDateAr
import com.sabq.smart.ui.theme.IbmPlexSansArabic
import com.sabq.smart.util.BlockNode
import com.sabq.smart.util.HtmlSimpleParser
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Article detail screen — 1:1 port of iOS `ArticleDetailView.swift`.
 *
 * Vertical layout order (matches iOS `articleDetailContent`,
 * `HomeFeedView.swift` siblings ignored):
 *   1. Hero (natural aspect, no parallax, AI badge overlay)
 *   2. Labels row     (category + breaking + Passport)
 *   3. Title
 *   4. Meta row       (author · readingTime · dateFormatted)
 *   5. Smart Summary  (sparkles + 3-line collapse + listen pill)
 *   6. Divider
 *   7. Body           (HtmlSimpleParser → BlockNode renderer)
 *   8. Action bar     (مشاركة / حفظ / Aa / قراءة)
 *   9. Tags section
 *   10. Related section (max 5)
 *   11. Comments section
 *
 * Overlays:
 *   - Top reading-progress bar (brand gradient, 4 dp, top edge)
 *   - Top toolbar: back chevron (top-end) + bookmark + share
 */
@Composable
fun ArticleDetailScreen(
    slug: String,
    onBack: () -> Unit,
    onLoginRequested: () -> Unit = {},
    onTagClick: (String) -> Unit = {},
    onAuthorClick: (String) -> Unit = {},
    onRelatedClick: (Article) -> Unit = {},
    onOpinionsSeeAll: () -> Unit = {},
    viewModel: ArticleDetailViewModel = hiltViewModel(),
    commentsViewModel: CommentsViewModel = hiltViewModel(),
    authViewModel: AuthViewModel = hiltViewModel(),
    settingsViewModel: SettingsViewModel = hiltViewModel(),
) {
    val uiState by viewModel.state.collectAsStateWithLifecycle()
    val settings by settingsViewModel.settings.collectAsStateWithLifecycle()
    val liteManager = com.sabq.smart.feature.lite.rememberLiteModeManager()
    val isLiteActive by liteManager.isLiteActive.collectAsStateWithLifecycle()

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(SabqTheme.colors.surface),
    ) {
        when (val s = uiState) {
            ArticleDetailUiState.Loading -> LoadingState()
            is ArticleDetailUiState.Error -> {
                // جلب احتياطي لمقالات الرأي: بعض روابط الرأي لا تُخدم عبر
                // api/articles/{slug} وتنجح فقط على api/opinion/{slug}.
                // نجرّبه مرة واحدة قبل تثبيت شاشة الخطأ.
                val fallbackViewModel: com.sabq.smart.feature.opinions.OpinionFallbackViewModel =
                    hiltViewModel()
                val fallback by fallbackViewModel.state.collectAsStateWithLifecycle()
                LaunchedEffect(slug) { fallbackViewModel.tryLoad(slug) }
                when (val f = fallback) {
                    is com.sabq.smart.feature.opinions.OpinionFallbackState.Loaded -> ArticleBody(
                        article = f.article,
                        related = emptyList(),
                        mediaAssets = emptyList(),
                        fontSize = settings.articleFontSize,
                        lineSpacing = settings.articleLineSpacing,
                        useSerif = settings.articleUseReaderFont,
                        settingsViewModel = settingsViewModel,
                        commentsViewModel = commentsViewModel,
                        authViewModel = authViewModel,
                        onLoginRequested = onLoginRequested,
                        onBack = onBack,
                        onTagClick = onTagClick,
                        onAuthorClick = onAuthorClick,
                        onRelatedClick = onRelatedClick,
                onOpinionsSeeAll = onOpinionsSeeAll,
                    )
                    com.sabq.smart.feature.opinions.OpinionFallbackState.Idle,
                    com.sabq.smart.feature.opinions.OpinionFallbackState.Loading,
                    -> LoadingState()
                    com.sabq.smart.feature.opinions.OpinionFallbackState.Failed ->
                        ErrorState(message = s.message, onRetry = viewModel::retry)
                }
            }
            is ArticleDetailUiState.Loaded -> if (isLiteActive) {
                // وضع Lite: نص المقال وصورته فقط (مرآة iOS ArticleLiteView)
                com.sabq.smart.feature.lite.ArticleLiteContent(
                    article = s.article,
                    fontSize = settings.articleFontSize,
                    lineSpacing = settings.articleLineSpacing,
                    useSerif = settings.articleUseReaderFont,
                    onBack = onBack,
                )
            } else ArticleBody(
                article = s.article,
                hydrating = s.hydrating,
                related = s.related,
                relatedOpinions = s.relatedOpinions,
                reporterTitle = s.reporterTitle,
                mediaAssets = s.mediaAssets,
                fontSize = settings.articleFontSize,
                lineSpacing = settings.articleLineSpacing,
                useSerif = settings.articleUseReaderFont,
                settingsViewModel = settingsViewModel,
                commentsViewModel = commentsViewModel,
                authViewModel = authViewModel,
                onLoginRequested = onLoginRequested,
                onBack = onBack,
                onTagClick = onTagClick,
                onAuthorClick = onAuthorClick,
                onRelatedClick = onRelatedClick,
                onOpinionsSeeAll = onOpinionsSeeAll,
            )
        }
    }
}

@Composable
private fun ArticleBody(
    article: Article,
    hydrating: Boolean = false,
    related: List<Article>,
    relatedOpinions: List<Article> = emptyList(),
    reporterTitle: String? = null,
    mediaAssets: List<com.sabq.smart.data.MediaAsset>,
    fontSize: Float,
    lineSpacing: Float,
    useSerif: Boolean,
    settingsViewModel: SettingsViewModel,
    commentsViewModel: CommentsViewModel,
    authViewModel: AuthViewModel,
    onLoginRequested: () -> Unit,
    onBack: () -> Unit,
    onTagClick: (String) -> Unit,
    onAuthorClick: (String) -> Unit,
    onRelatedClick: (Article) -> Unit,
    onOpinionsSeeAll: () -> Unit = {},
) {
    android.util.Log.d("ArticleBody", "Article: ${article.title}, tags: ${article.tags}, related size: ${related.size}")
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()

    // Resolve dependencies via EntryPoint
    val entryPoint = remember {
        EntryPointAccessors.fromApplication(
            context.applicationContext,
            ArticleDetailEntryPoint::class.java,
        )
    }

    val bookmarks = remember { entryPoint.bookmarksStore() }
    val bookmarkedIds by bookmarks.ids.collectAsState(initial = emptySet())
    val isBookmarked = article.bookmarkKey in bookmarkedIds

    val likesStore = remember { entryPoint.likesStore() }
    val likedIds by likesStore.likedIds.collectAsState(initial = emptySet())
    val isLiked = article.id in likedIds
    var isLikeBusy by remember { mutableStateOf(false) }
    val haptics = rememberSabqHaptics()

    val behaviorTracker = remember { entryPoint.behaviorTracker() }

    // GA4 reading signals are scoped to this article's visible body. The
    // existing BehaviorTracker remains the backend/loyalty counter; these
    // events are deliberately independent and only flush foreground time.
    val lifecycleOwner = LocalLifecycleOwner.current
    val analyticsEnabled by SabqAnalytics.collectionEnabled.collectAsStateWithLifecycle()
    val readingSession = remember(article.id, analyticsEnabled) {
        AnalyticsReadingSession { SystemClock.elapsedRealtime() }
    }
    var bodyBlockCount by remember(article.id) { mutableStateOf(0) }

    DisposableEffect(article.id, lifecycleOwner, readingSession) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_RESUME -> if (analyticsEnabled) readingSession.active(true)
                Lifecycle.Event.ON_PAUSE -> readingSession.active(false)
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        if (analyticsEnabled && lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
            readingSession.active(true)
        }
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            val seconds = readingSession.finish()
            // Read the current gate at disposal so revocation or a consent
            // transition cannot flush time collected before consent.
            if (analyticsEnabled && SabqAnalytics.collectionEnabled.value && seconds != null) {
                SabqAnalytics.log(
                    "reading_time",
                    mapOf("article_id" to article.id, "reading_time_seconds" to seconds),
                )
            }
        }
    }

    // Behavior tracking session lifecycle
    DisposableEffect(article.id) {
        behaviorTracker.startSession(article.id)
        // Content view event — exactly one owner for this article screen,
        // mirrored by the iOS analytics contract.
        if (article.isOpinion) {
            com.sabq.smart.data.analytics.SabqAnalytics.opinionView(
                id = article.id,
                title = article.title,
                authorName = article.authorName ?: "",
            )
        } else {
            com.sabq.smart.data.analytics.SabqAnalytics.articleView(
                id = article.id,
                title = article.title,
                category = article.categoryLabel.ifBlank { article.category.title },
            )
        }
        onDispose {
            behaviorTracker.endSession()
        }
    }

    // Scroll progress collection to track max scroll percentage
    LaunchedEffect(listState, readingSession, analyticsEnabled, lifecycleOwner) {
        snapshotFlow {
            val info = listState.layoutInfo
            val total = info.totalItemsCount
            val last = info.visibleItemsInfo.lastOrNull()?.index ?: 0
            val fullProgress = if (total <= 1) 0f
            else (last.toFloat() / (total - 1).toFloat()).coerceIn(0f, 1f)
            val bodyProgress = info.visibleItemsInfo.mapNotNull { item ->
                val index = (item.key as? String)?.removePrefix("article_body_")?.toIntOrNull()
                    ?: return@mapNotNull null
                val visibleFraction = ((info.viewportEndOffset - item.offset).toFloat() /
                    item.size.coerceAtLeast(1)).coerceIn(0f, 1f)
                AnalyticsPolicy.readingDepth(index, bodyBlockCount, visibleFraction)
            }.maxOrNull() ?: 0f
            fullProgress to bodyProgress
        }.collect { (fullProgress, bodyProgress) ->
            behaviorTracker.updateScroll(fullProgress.toDouble())
            if (analyticsEnabled && lifecycleOwner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
                readingSession.depth((bodyProgress * 100f).toInt()).forEach { threshold ->
                    SabqAnalytics.log(
                        "scroll_depth",
                        mapOf("article_id" to article.id, "percent_scrolled" to threshold.toLong()),
                    )
                }
            }
        }
    }

    // Reconcile likes on entry/id change
    LaunchedEffect(article.id) {
        likesStore.reconcile(article.id)
    }

    // AI insights — sentiment lives here. Best-effort: silent on
    // failure (matches iOS `try? await fetchAIInsights`). The
    // server endpoint today omits `sentiment` from most articles,
    // so the pill stays hidden in that case. iOS source:
    // ArticleDetailView.swift:378-380.
    var sentiment by remember(article.slug) { mutableStateOf<String?>(null) }
    LaunchedEffect(article.slug) {
        val slug = article.slug ?: return@LaunchedEffect
        runCatching {
            entryPoint.sabqApi().fetchArticleAiInsights(slug)
        }.getOrNull()?.let { insights ->
            sentiment = (insights["sentiment"] as? String)?.lowercase()
        }
    }

    val commentsState by commentsViewModel.state.collectAsStateWithLifecycle()
    val commentSafety by commentsViewModel.safety.collectAsStateWithLifecycle()
    val currentUser by authViewModel.currentUser.collectAsStateWithLifecycle()
    val errorTint = SabqTheme.colors.coral
    var feedback by remember { mutableStateOf<CommentFeedback?>(null) }

    // Auto-dismiss the feedback banner after 4.5 s (matches iOS).
    LaunchedEffect(feedback) {
        if (feedback != null) {
            delay(4_500)
            feedback = null
        }
    }

    // Parse body off the main thread. HtmlSimpleParser walks the full
    // TipTap HTML (can be 50-300 KB) — doing it inline during composition
    // janked the first scroll on long articles. produceState runs the
    // parse on Dispatchers.Default and feeds the result back; the body
    // list (itemsIndexed below) renders empty for the brief parse window
    // while the hero + title are already on screen. iOS caches parsed
    // blocks per-article for the same reason.
    val blocks by produceState(
        initialValue = emptyList<BlockNode>(),
        article.id,
        article.body,
    ) {
        value = withContext(Dispatchers.Default) { HtmlSimpleParser.parse(article.body) }
    }
    LaunchedEffect(blocks.size) { bodyBlockCount = blocks.size }

    // Reader controls — `fontSize`, `lineSpacing`, `useSerif` arrive
    // pre-resolved from the parent (SettingsViewModel.settings flow,
    // backed by DataStore). The ReaderControlsSheet writes back via the
    // injected `settingsViewModel`, so a slider tick here also persists
    // for the next article.
    var isFocusMode by remember { mutableStateOf(false) }
    var isReaderSheetOpen by remember { mutableStateOf(false) }
    var isPassportSheetOpen by remember { mutableStateOf(false) }
    // Drives the full-screen ImageLightbox. Set by the hero-tap and
    // body inline-image-tap paths; mirrors iOS
    // `isHeroLightboxPresented` + `inlineLightboxURL` collapsed into
    // a single URL slot (Android dialog has no `item:`-style binding,
    // so we use a nullable URL).
    var lightboxUrl by remember { mutableStateOf<String?>(null) }

    // Top inset: status bar + toolbar height so the hero image starts
    // BELOW the floating TopToolbar instead of running under it. iOS
    // gets this behaviour for free from the native opaque nav bar
    // (`navigationBarTitleDisplayMode(.inline)`); on Android our custom
    // toolbar is overlay-positioned, so we have to reserve the space
    // explicitly. 56 dp covers the 40 dp icon button + 8 dp top + 8 dp
    // bottom padding configured on TopToolbar.
    val topInset = WindowInsets.statusBars.asPaddingValues().calculateTopPadding() + 56.dp

    val focusBackground = if (isFocusMode) {
        // Focus/reader mode: warm sepia (light) or deep warm dark.
        if (SabqTheme.colors.isDark) Color(0xFF1A1714) else Color(0xFFFAF2E8)
    } else {
        // Normal mode: pure white — article body reads as clean white page.
        if (SabqTheme.colors.isDark) SabqTheme.colors.surface else Color.White
    }
    Box(modifier = Modifier.fillMaxSize().background(focusBackground)) {
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(top = topInset, bottom = 60.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            // 1. Hero — full-width, NATURAL aspect ratio (no fixed
            // height, no focal-point crop). Matches the Capacitor web
            // app the user reads on Play Store today and the iOS
            // ArticleDetailView. Don't reintroduce a fixed 300dp box
            // here — portrait photos lose the subject's face.
            // الإنفوجرافيك لا يُعرض أعلى الصفحة: يأتي كاملًا بعد الموجز (البند 5ب).
            if (!article.isInfographic) {
                item {
                    HeroImage(
                        article = article,
                        onTap = {
                            if (!article.imageUrl.isNullOrBlank()) {
                                haptics.light()
                                lightboxUrl = article.imageUrl
                            }
                        },
                    )
                }
            }

            // Everything else lives in the 20 dp horizontal column.
            // We feed each row as its own item so the lazy column can
            // recycle them cleanly, but each shares the same horizontal
            // padding.

            // 2. Labels row (under the hero, NOT overlaid).
            if (!isFocusMode) {
                item {
                    LabelsRow(
                        article = article,
                        sentiment = sentiment,
                        onPassportClick = { isPassportSheetOpen = true },
                    )
                }
            }

            // 3. Title.
            item { ArticleTitle(article = article, fontSize = fontSize, useSerif = useSerif) }

            // 4. Meta row (author · reading time · date).
            item { MetaRow(article = article, reporterTitle = reporterTitle, onAuthorClick = onAuthorClick) }

            // 5. Smart Summary Card.
            if (!isFocusMode) {
                item { SmartSummaryCard(article = article) }
            }

            // 5ب. الإنفوجرافيك كاملًا بطوله الطبيعي، والنقر يفتح التكبير.
            if (article.isInfographic) {
                val fullUrl = article.infographicImageUrl ?: article.imageUrl
                if (!fullUrl.isNullOrBlank()) {
                    item(key = "infographic-full") {
                        InfographicFullImage(
                            url = fullUrl,
                            onTap = {
                                haptics.light()
                                lightboxUrl = fullUrl
                            },
                        )
                    }
                }
            }

            // 6. Divider.
            item {
                HorizontalDivider(
                    color = SabqTheme.colors.outline.copy(alpha = 0.6f),
                    modifier = Modifier.padding(horizontal = 20.dp),
                )
            }

            // 7. Article body.
            itemsIndexed(blocks, key = { index, _ -> "article_body_$index" }) { index, block ->
                BodyBlock(
                    block = block,
                    fontSize = fontSize,
                    lineSpacing = lineSpacing,
                    useSerif = useSerif,
                    isFirstParagraph = index == 0 && block is BlockNode.Paragraph,
                    onImageTap = { imageUrl ->
                        haptics.light()
                        lightboxUrl = imageUrl
                    },
                )
            }

            // نص المقال ما زال يُجلب — الترويسة والصورة معروضتان من بطاقة
            // القائمة، فيكفي مؤشر صغير مكان النص (لا شاشة فارغة).
            if (hydrating && blocks.isEmpty()) {
                item(key = "body-hydrating", contentType = "hydrating") {
                    Box(
                        modifier = Modifier.fillMaxWidth().padding(vertical = 28.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(26.dp),
                            strokeWidth = 2.5.dp,
                            color = SabqTheme.colors.primaryStart,
                        )
                    }
                }
            }

            // Empty-body fallback.
            if (!hydrating && blocks.isEmpty() && article.body.isNullOrBlank()) {
                item {
                    Text(
                        text = "النص الكامل للمقال غير متوفر حالياً.",
                        style = SabqTheme.typography.meta,
                        color = SabqTheme.colors.tertiaryInk,
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp),
                    )
                }
            }

            // 7.5 — Weekly Photos gallery. Only renders when the
            // backend tagged this article as a weekly_photos pack and
            // shipped a non-empty photos array (mapper drops blank
            // imageUrls). iOS source: ArticleDetailView.swift:150.
            if (!isFocusMode && article.weeklyPhotos.isNotEmpty()) {
                item {
                    com.sabq.smart.ui.components.WeeklyPhotosGallery(
                        photos = article.weeklyPhotos,
                        fontSize = fontSize,
                        lineSpacing = lineSpacing,
                    )
                }
            }

            // 7.6 — Attached images (from media-assets + albumImages).
            val allAttachedImages = mediaAssets.map { it.url } + article.albumImages
            if (!isFocusMode && allAttachedImages.isNotEmpty()) {
                item {
                    Column(
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                    ) {
                        Text(
                            text = "الصور المرفقة",
                            style = SabqTheme.typography.sectionHeader,
                            color = SabqTheme.colors.ink,
                            modifier = Modifier.padding(bottom = 12.dp),
                        )
                        allAttachedImages.forEachIndexed { index, url ->
                            coil.compose.AsyncImage(
                                model = url,
                                contentDescription = "صورة ${index + 1}",
                                contentScale = androidx.compose.ui.layout.ContentScale.FillWidth,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(androidx.compose.foundation.shape.RoundedCornerShape(12.dp))
                                    .clickable {
                                        haptics.light()
                                        lightboxUrl = url
                                    },
                            )
                            if (index < allAttachedImages.lastIndex) {
                                Spacer(modifier = Modifier.height(12.dp))
                            }
                        }
                    }
                }
            }

            // 7.7 — «جملة المقال» و«أوافق / لا أوافق» لمقال الرأي (iOS OpinionReaderExtrasSection).
            if (!isFocusMode && article.isOpinion) {
                item(key = "opinion_extras_${article.id}") {
                    com.sabq.smart.feature.opinions.OpinionReaderExtrasSection(
                        articleId = article.id,
                        articleTitle = article.title,
                        articleUrl = article.articleUrl,
                        modifier = Modifier.padding(start = 20.dp, end = 20.dp, top = 8.dp),
                    )
                }
            }

            // 8. Action bar (مشاركة / حفظ / Aa / قراءة) — extra top
            // padding per iOS (`.padding(.top, 16)` on top of the
            // 18 spacing).
            item {
                Spacer(modifier = Modifier.height(16.dp))
                ActionBar(
                    isBookmarked = isBookmarked,
                    isFocusMode = isFocusMode,
                    isOpinion = article.isOpinion,
                    onCopy = {
                        val url = article.articleUrl ?: article.slug?.let { "https://sabq.org/article/$it" } ?: "https://sabq.org"
                        val cm = context.getSystemService(android.content.Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
                        cm.setPrimaryClip(android.content.ClipData.newPlainText(article.title, url))
                    },
                    onShare = { shareArticle(context, article) },
                    onBookmark = { scope.launch { bookmarks.toggle(article.bookmarkKey) } },
                    onFormat = { isReaderSheetOpen = true },
                    onFocus = { isFocusMode = !isFocusMode },
                )
            }

            // 9. Tags — iOS adds 20dp extra top padding.
            if (!isFocusMode && article.tags.isNotEmpty()) {
                item {
                    Spacer(modifier = Modifier.height(2.dp))
                    TagsSection(tags = article.tags, onTagClick = onTagClick)
                }
            }

            // 10. Related articles (max 5) — iOS adds 24dp extra top padding.
            // صفحة الرأي تخفيها وتعرض «مقالات أخرى» بدلاً منها (أدناه).
            if (!isFocusMode && !article.isOpinion && related.isNotEmpty()) {
                item {
                    Spacer(modifier = Modifier.height(6.dp))
                    RelatedSection(related = related, onClick = onRelatedClick)
                }
            }

            // 10.2 — «مقالات قد تهمك»: رأي من تصنيف الخبر (نقل الويب #1609/#1624).
            if (!isFocusMode && !article.isOpinion && relatedOpinions.isNotEmpty()) {
                item {
                    Spacer(modifier = Modifier.height(10.dp))
                    RelatedOpinionsSection(
                        article = article,
                        opinions = relatedOpinions,
                        onClick = { opinion ->
                            com.sabq.smart.data.ArticleHandoff.put(opinion)
                            onRelatedClick(opinion)
                        },
                        onSeeAll = onOpinionsSeeAll,
                    )
                }
            }

            // 11. Comments — iOS adds 24dp extra top padding.
            // صفحة الرأي أيضًا: التعليقات ثم «مقالات أخرى» (iOS OpinionDetailView).
            if (!isFocusMode) {
                item {
                    CommentsSection(
                        state = commentsState,
                        isSignedIn = currentUser != null,
                        feedback = feedback,
                        onFeedbackDismiss = { feedback = null },
                        onComposeSubmit = { content ->
                            scope.launch {
                                try {
                                    val outcome = commentsViewModel.submit(content)
                                    feedback = CommentFeedback.fromOutcome(outcome)
                                } catch (e: SubmitException) {
                                    if (e.unauthorized) onLoginRequested()
                                    else feedback = CommentFeedback(
                                        icon = Icons.Filled.WifiOff,
                                        tint = errorTint,
                                        message = e.message ?: "تعذر إرسال التعليق",
                                    )
                                }
                            }
                        },
                        onCancelReply = { commentsViewModel.setReplyTarget(null) },
                        onReply = { commentsViewModel.setReplyTarget(it) },
                        onRetryLoad = { commentsViewModel.load() },
                        onLoginClick = onLoginRequested,
                        visible = visibleComments(commentsState.comments, commentSafety),
                        currentUserId = currentUser?.id,
                        onLike = { c ->
                            if (currentUser == null) onLoginRequested()
                            else commentsViewModel.toggleLike(c, onUnauthorized = onLoginRequested)
                        },
                        onReport = { c, reason ->
                            scope.launch {
                                feedback = runCatching { commentsViewModel.report(c, reason) }.fold(
                                    onSuccess = {
                                        CommentFeedback(Icons.Outlined.Flag, Color(0xFF2E8B57), "شكرًا لك، وصل بلاغك وسيراجعه فريق الإشراف")
                                    },
                                    onFailure = {
                                        CommentFeedback(Icons.Filled.WifiOff, errorTint, "تعذر إرسال البلاغ، حاول مرة أخرى")
                                    },
                                )
                            }
                        },
                        onBlock = { c ->
                            scope.launch {
                                feedback = runCatching { commentsViewModel.block(c) }.fold(
                                    onSuccess = {
                                        CommentFeedback(Icons.Outlined.Block, Color(0xFF2E8B57), "تم الحظر، لن تظهر لك تعليقاته")
                                    },
                                    onFailure = {
                                        CommentFeedback(Icons.Filled.WifiOff, errorTint, "تعذر حظر المستخدم، حاول مرة أخرى")
                                    },
                                )
                            }
                        },
                    )
                }
            }

            // 10.5 — «مقالات أخرى» لصفحات الرأي: حتى 4 مقالات رأي أخرى
            // بعد التعليقات وتحل محل ذات-الصلة (مطابقة iOS OpinionDetail).
            if (!isFocusMode && article.isOpinion) {
                item {
                    Spacer(modifier = Modifier.height(6.dp))
                    com.sabq.smart.feature.opinions.OtherOpinionsSection(
                        current = article,
                        onOpinionClick = onRelatedClick,
                    )
                }
            }
        }

        // OVERLAYS

        // Reading-progress bar — top edge, brand gradient, hidden when
        // we haven't scrolled. iOS at `ArticleDetailView.swift:302`.
        ReadingProgressBar(state = listState)

        // Top toolbar: back (top-end / RTL right) + bookmark + share + like.
        TopToolbar(
            isLiked = isLiked,
            isBookmarked = isBookmarked,
            isLikeBusy = isLikeBusy,
            onBack = onBack,
            onLike = {
                if (!isLikeBusy) {
                    haptics.medium()
                    isLikeBusy = true
                    scope.launch {
                        likesStore.toggle(article.id)?.let { (liked, _) ->
                            SabqAnalytics.articleLike(article.id, liked)
                        }
                        isLikeBusy = false
                    }
                }
            },
            onBookmark = { scope.launch { bookmarks.toggle(article.bookmarkKey) } },
            onShare = {
                shareArticle(context, article)
            },
        )

        // Bottom sheet for reader prefs (Aa). The sheet itself reads
        // and writes the same SettingsViewModel that drives the body
        // text above, so any slider tick reflows the article live.
        if (isReaderSheetOpen) {
            ReaderControlsSheet(
                onDismiss = { isReaderSheetOpen = false },
                settingsViewModel = settingsViewModel,
            )
        }

        // Content Passport sheet — opens when the user taps the
        // "موثَّق" pill in the labels row. iOS counterpart:
        // `PassportSheetView` opened via `PassportInlineBadge`.
        if (isPassportSheetOpen) {
            article.slug?.let { slug ->
                com.sabq.smart.feature.passport.PassportSheet(
                    slug = slug,
                    onDismiss = { isPassportSheetOpen = false },
                )
            }
        }

        // Full-screen image lightbox — hero + inline body images.
        // iOS source: ArticleDetailView.swift `.fullScreenCover` for
        // `isHeroLightboxPresented` and `inlineLightboxURL`.
        lightboxUrl?.let { url ->
            ImageLightbox(
                url = url,
                onDismiss = { lightboxUrl = null },
            )
        }
    }
}

// ============================================================
// HERO
// ============================================================

/** الإنفوجرافيك الطولي كاملًا بعرض العمود (بلا قص) — مطابق لـ iOS `infographicFullImage`. */
@Composable
private fun InfographicFullImage(url: String, onTap: () -> Unit) {
    val shape = RoundedCornerShape(14.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val context = LocalContext.current
        SubcomposeAsyncImage(
            model = ImageRequest.Builder(context).data(url).crossfade(250).build(),
            contentDescription = "الإنفوجرافيك كاملًا",
            modifier = Modifier
                .fillMaxWidth()
                .clip(shape)
                .border(0.75.dp, SabqTheme.colors.separator, shape)
                .pointerInput(url) { detectTapGestures(onTap = { onTap() }) },
            contentScale = ContentScale.FillWidth,
            loading = {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(320.dp)
                        .background(SabqTheme.colors.paleFill),
                )
            },
            error = {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(220.dp)
                        .background(SabqTheme.colors.paleFill),
                )
            },
        )
        Text(
            text = "اضغط على الإنفوجرافيك للتكبير",
            style = SabqTheme.typography.metaSmall,
            color = SabqTheme.colors.tertiaryInk,
        )
    }
}

@Composable
private fun HeroImage(article: Article, onTap: () -> Unit) {
    // Natural aspect ratio: image fills width, height follows the
    // intrinsic w/h of the photo. No fixed-height crop — matches the
    // Capacitor web app the user reads on Play Store today and the
    // iOS ArticleDetailView. Tall portraits keep the face visible.
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .background(SabqTheme.colors.paleFill)
            .pointerInput(article.imageUrl) {
                detectTapGestures(onTap = { onTap() })
            },
    ) {
        if (!article.imageUrl.isNullOrBlank()) {
            val context = LocalContext.current
            val request = ImageRequest.Builder(context)
                .data(article.imageUrl)
                .crossfade(250)
                .build()
            SubcomposeAsyncImage(
                model = request,
                contentDescription = null,
                modifier = Modifier.fillMaxWidth(),
                contentScale = ContentScale.FillWidth,
                loading = {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(220.dp)
                            .background(SabqTheme.colors.paleFill),
                    )
                },
                error = {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(220.dp)
                            .background(SabqTheme.colors.paleFill),
                    )
                },
            )
        } else if (article.isOpinion) {
            // بديل الرأي: اقتباس على تدرج العلامة — لا أيقونة الصحيفة
            // (مطابقة iOS OpinionDetail لهيرو المقالات بلا صورة).
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(220.dp)
                    .background(
                        Brush.linearGradient(
                            colors = listOf(
                                SabqTheme.colors.primaryEnd.copy(alpha = 0.18f),
                                SabqTheme.colors.primaryStart.copy(alpha = 0.05f),
                            ),
                        ),
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Filled.FormatQuote,
                    contentDescription = null,
                    tint = SabqTheme.colors.primaryEnd.copy(alpha = 0.35f),
                    modifier = Modifier.size(72.dp),
                )
            }
        } else {
            // Category-tinted fallback hero — fixed height because we
            // have no image to derive an aspect ratio from.
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(220.dp)
                    .background(
                        Brush.linearGradient(
                            colors = listOf(
                                article.category.tint().copy(alpha = 0.20f),
                                article.category.tint().copy(alpha = 0.05f),
                            ),
                        ),
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Outlined.AutoStories,
                    contentDescription = null,
                    tint = article.category.tint().copy(alpha = 0.30f),
                    modifier = Modifier.size(72.dp),
                )
            }
        }

        // AI image badge — physical top-end corner. Shared component
        // matches iOS AIImageBadge (accent fill + sparkles trailing).
        if (article.isAiGeneratedImage) {
            com.sabq.smart.ui.components.AIImageBadge(
                model = article.aiImageModel,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .statusBarsPadding()
                    .padding(12.dp),
            )
        }
    }
}

// ============================================================
// LABELS ROW (below hero, not on it)
// ============================================================

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LabelsRow(
    article: Article,
    sentiment: String?,
    onPassportClick: () -> Unit,
) {
    // FlowRow so the labels wrap to a second line on narrow screens
    // instead of clipping. iOS uses `FlowLayout(spacing: 8)` for the
    // same reason — ArticleDetailView.swift:528.
    FlowRow(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (article.isOpinion) {
            OpinionMarkerPill()
        } else {
            // iOS DetailLabelPill: القسم سياق لا خطورة — كبسولة بلون الأساس.
            com.sabq.smart.ui.components.SabqCategoryPill(
                title = article.categoryLabel.ifBlank { article.category.title },
                fillAlpha = 0.08f,
            )
            if (article.isInfographic) {
                com.sabq.smart.ui.components.SabqCategoryPill(title = "إنفوجرافيك", fillAlpha = 0.12f)
            }
            if (article.isReading) {
                com.sabq.smart.ui.components.SabqCategoryPill(title = "قراءة", tint = SabqTheme.colors.success, fillAlpha = 0.08f)
            }
            if (article.isBreaking) {
                com.sabq.smart.ui.components.SabqCategoryPill(title = "عاجل", tint = SabqTheme.colors.breaking, fillAlpha = 0.08f)
            }
        }

        // Sentiment pill — only renders when the backend returned a
        // recognized sentiment value. Mirrors iOS `sentimentPill`
        // at ArticleDetailView.swift:562.
        SentimentPill(sentiment = sentiment)

        // Always-visible "موثَّق" pill — tap opens the Content Passport
        // sheet. Mirrors iOS `PassportInlineBadge` in `labelsRow`.
        if (!article.slug.isNullOrBlank()) {
            com.sabq.smart.ui.components.PassportInlineBadge(onClick = onPassportClick)
        }
    }
}

/**
 * Sentiment pill — rendered when AI insights returned a sentiment key
 * for this article. Accepts canonical English keys OR localized
 * Arabic labels. Mirrors iOS `sentimentMapping` at
 * ArticleDetailView.swift:585 1:1: same labels, same tints, same icon
 * family.
 */
@Composable
private fun SentimentPill(sentiment: String?) {
    val mapped = remember(sentiment) { sentimentMapping(sentiment) } ?: return
    val (label, icon, tint) = mapped
    val capsule = CircleShape
    Row(
        modifier = Modifier
            .clip(capsule)
            .background(tint.copy(alpha = 0.10f), capsule)
            .border(
                BorderStroke(width = 0.5.dp, color = tint.copy(alpha = 0.25f)),
                capsule,
            )
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(11.dp),
        )
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = FontWeight.Black,
            color = tint,
        )
    }
}

private data class SentimentMapping(
    val label: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val tint: Color,
)

private fun sentimentMapping(raw: String?): SentimentMapping? {
    val key = raw?.lowercase()?.trim().orEmpty()
    return when (key) {
        "positive", "ايجابي", "إيجابي" -> SentimentMapping(
            label = "إيجابي",
            icon = Icons.Outlined.SentimentSatisfied,
            tint = Color(0xFF29AE66), // iOS RGB(0.16, 0.68, 0.40)
        )
        "neutral", "محايد" -> SentimentMapping(
            label = "محايد",
            icon = Icons.Outlined.RemoveCircle,
            tint = Color(0xFF606675), // iOS SabqTheme.secondaryInk (light variant)
        )
        "negative", "سلبي" -> SentimentMapping(
            label = "سلبي",
            icon = Icons.Filled.Warning,
            tint = Color(0xFFF24D5C), // iOS SabqTheme.coral
        )
        "mixed", "مختلط" -> SentimentMapping(
            label = "مختلط",
            icon = Icons.Outlined.Contrast,
            tint = Color(0xFF9E5CEB), // iOS RGB(0.62, 0.36, 0.92)
        )
        else -> null
    }
}

// ============================================================
// TITLE
// ============================================================

@Composable
private fun ArticleTitle(article: Article, fontSize: Float, useSerif: Boolean) {
    // iOS SabqType.articleTitle: 23 عريض عند حجم القراءة الافتراضي، ويتبع
    // إعداد «حجم الخط» بالقدر نفسه.
    val size = fontSize + 6
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = article.title,
            fontSize = size.sp,
            fontWeight = FontWeight.Bold,
            color = SabqTheme.colors.ink,
            fontFamily = if (useSerif) FontFamily.Serif else com.sabq.smart.ui.theme.SabqHeadlineFamily,
            lineHeight = (size * 1.3f + 3).sp,
        )
        // العنوان الفرعي: 14 عند الحجم الافتراضي بلون ثانوي (iOS articleSubtitle).
        article.subtitle?.let { subtitle ->
            Text(
                text = subtitle,
                fontSize = (fontSize - 3).sp,
                color = SabqTheme.colors.secondaryInk,
                fontFamily = com.sabq.smart.ui.theme.SabqTextFamily,
                lineHeight = ((fontSize - 3) * 1.4f + 3).sp,
            )
        }
    }
}

// ============================================================
// META ROW
// ============================================================

@Composable
private fun MetaRow(article: Article, reporterTitle: String?, onAuthorClick: (String) -> Unit) {
    if (article.isOpinion) {
        OpinionMetaRow(article = article, onAuthorClick = onAuthorClick)
    } else {
        NewsBylineRow(article = article, reporterTitle = reporterTitle, onAuthorClick = onAuthorClick)
    }
}

/**
 * سطر الكاتب كما في الويب (#1598) بتصميم iOS المضغوط (#1642/#1644): صورة 34،
 * الاسم (رابط) + شارة التوثيق · الصفة، ثم التاريخ | الوقت | «قراءة N دقيقة»
 * بأيقونات صغيرة، ثم «آخر تحديث» سطرًا ظاهرًا عند وجود تعديل تحريري فقط.
 */
@Composable
private fun NewsBylineRow(article: Article, reporterTitle: String?, onAuthorClick: (String) -> Unit) {
    val name = article.authorName?.takeIf { it.isNotBlank() } ?: "صحيفة سبق"
    val role = reporterTitle ?: article.authorRole ?: "كاتب الخبر"
    val date = com.sabq.smart.data.ArticleByline.publicationDate(article.publishedAtIso)
    val clock = com.sabq.smart.data.ArticleByline.publicationClock(article.publishedAtIso)
    // تفاصيل الخبر العامة بلا reading_minutes؛ نقدّرها من طول النص كما في iOS (800 حرف/دقيقة).
    val readingMinutes = article.readingMinutesInt
        ?: article.body?.takeIf { it.isNotBlank() }?.let { maxOf(1, it.length / 800) }
    val reading = com.sabq.smart.data.ArticleByline.readingLabel(readingMinutes)
    val updated = com.sabq.smart.data.ArticleByline.lastUpdatedLabel(article.editorialModifiedAtIso)
    // iOS articleMeta: صورة 40، ثم الاسم (13 شبه عريض) وشارة التوثيق، وتحته
    // «التاريخ · الوقت · مدة القراءة» بخط التوقيت 11. السطر كله رابط الكاتب.
    val publication = listOfNotNull(date, clock, reading).joinToString(" · ")
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp)
            .clickable { onAuthorClick(name) }
            .heightIn(min = 44.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = listOfNotNull(name, role, publication, updated?.let { "آخر تحديث $it" }).joinToString("، ")
            },
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        BylineAvatar(name = name, imageUrl = article.authorImageUrl, size = 40.dp)
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = name,
                    style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold),
                    color = SabqTheme.colors.ink,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (article.isAuthorVerified) {
                    Icon(
                        imageVector = Icons.Filled.Verified,
                        contentDescription = null,
                        tint = SabqTheme.colors.primaryEnd,
                        modifier = Modifier.size(12.dp),
                    )
                }
            }
            Text(
                // U+200F: التاريخ يبدأ برقم فيُقرأ السطر من اليسار بلا علامة اتجاه عربية.
                text = "\u200F$publication",
                style = SabqTheme.typography.metaSmall,
                color = SabqTheme.colors.tertiaryInk,
                maxLines = 2,
            )
            if (updated != null) {
                Text(
                    text = "آخر تحديث: $updated",
                    style = SabqTheme.typography.metaSmall,
                    color = SabqTheme.colors.tertiaryInk,
                    maxLines = 2,
                )
            }
        }
    }
}

@Composable
private fun BylineItem(text: String, icon: ImageVector) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = SabqTheme.colors.secondaryInk,
            modifier = Modifier.size(11.dp),
        )
        Text(
            text = text,
            fontSize = 11.sp,
            color = SabqTheme.colors.secondaryInk,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun BylineAvatar(name: String, imageUrl: String?, size: androidx.compose.ui.unit.Dp) {
    val initials: @Composable () -> Unit = {
        Box(
            modifier = Modifier
                .size(size)
                .clip(CircleShape)
                .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.12f)),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = name.trim().take(1),
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = SabqTheme.colors.primaryEnd,
            )
        }
    }
    if (!imageUrl.isNullOrBlank()) {
        SubcomposeAsyncImage(
            model = imageUrl,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.size(size).clip(CircleShape),
            loading = { initials() },
            error = { initials() },
        )
    } else {
        initials()
    }
}

@Composable
private fun MiddleDot() {
    Text(
        text = "·",
        fontSize = 11.sp,
        color = SabqTheme.colors.tertiaryInk.copy(alpha = 0.6f),
    )
}

// ============================================================
// SMART SUMMARY CARD
// ============================================================

@Composable
private fun SmartSummaryCard(article: Article) {
    val rawBody = (article.aiSummary?.takeIf { it.isNotBlank() } ?: article.excerpt).trim()
    // Defensive: some editors copy-paste the headline into the
    // `excerpt` field. iOS hides the smart-summary card in that case
    // so the reader doesn't see "الموجز الذكي: <title>" right under
    // the actual title. Mirror that behaviour here.
    val title = article.title.trim()
    val body = if (rawBody.isNotEmpty() && rawBody == title) "" else rawBody
    if (body.isEmpty()) return

    var isExpanded by remember(article.id) { mutableStateOf(false) }
    val needsToggle = body.length > 120
    val shape = RoundedCornerShape(SabqTheme.dimens.cardRadius)

    // iOS sabqSkyCardSurface: خلفية سماوية هادئة وإطار سماوي ناعم.
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp)
            .clip(shape)
            .background(SabqTheme.colors.skyTint, shape)
            .border(width = 0.75.dp, color = SabqTheme.colors.skyOutline.copy(alpha = 0.85f), shape = shape)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = Icons.Filled.AutoAwesome,
                contentDescription = null,
                tint = SabqTheme.colors.primaryEnd,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = "الموجز الذكي",
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                color = SabqTheme.colors.primaryEnd,
            )
            Spacer(modifier = Modifier.weight(1f))
            // Listen pill — streams the AI-generated MP3 summary via
            // ExoPlayer (AudioPlayerController). Mirrors iOS
            // `listenButton` (ArticleDetailView.swift:712-732).
            article.slug?.takeIf { it.isNotBlank() }?.let { slug ->
                SummaryAudioAttribution(slug = slug)
                ListenPill(slug = slug)
            }
        }

        Text(
            text = body,
            style = SabqTheme.typography.excerpt,
            color = SabqTheme.colors.secondaryInk,
            maxLines = if (isExpanded) Int.MAX_VALUE else 3,
            overflow = TextOverflow.Ellipsis,
        )

        if (needsToggle) {
            Row(
                modifier = Modifier.clickable { isExpanded = !isExpanded },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = if (isExpanded) "إخفاء التفاصيل" else "قراءة الموجز كاملًا",
                    style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold),
                    color = SabqTheme.colors.primaryEnd,
                    modifier = Modifier.padding(vertical = 12.dp),
                )
            }
        }
    }
}

/**
 * Listen pill — taps fire the shared [com.sabq.smart.data.audio.AudioPlayerController].
 * Icon flips Play ↔ Pause based on the live ExoPlayer state for THIS
 * article's slug. Shows a small spinner while buffering.
 *
 * Mirrors iOS `listenButton` (ArticleDetailView.swift:712-732):
 *   - "استماع" + play.fill when idle
 *   - "إيقاف" + pause.fill when playing
 *   - emerald-ish brand pill backdrop + shadow
 */
/**
 * إسناد المزوّد بعبارة الويب حرفيًا (`SummaryAudioAttribution.tsx`) — يظهر فقط
 * عندما يكون مقطع هذا الخبر عبر HUMAIN (رأس `X-TTS-Provider`).
 */
@Composable
private fun SummaryAudioAttribution(slug: String) {
    val context = LocalContext.current
    val controller = remember {
        dagger.hilt.android.EntryPointAccessors
            .fromApplication(context.applicationContext, AudioPlayerEntryPoint::class.java)
            .audioPlayerController()
    }
    val playerState by controller.state.collectAsState()
    if (playerState.playingSlug == slug && playerState.isHumain) {
        Text(
            text = "الصوت عبر HUMAIN",
            fontSize = 11.sp,
            color = Color(0.016f, 0.47f, 0.34f),
            maxLines = 1,
            modifier = Modifier.semantics { contentDescription = "الصوت عبر هيومن" },
        )
    }
}

@Composable
private fun ListenPill(slug: String) {
    val context = LocalContext.current
    val controller = remember {
        dagger.hilt.android.EntryPointAccessors
            .fromApplication(
                context.applicationContext,
                AudioPlayerEntryPoint::class.java,
            )
            .audioPlayerController()
    }
    val playerState by controller.state.collectAsState()
    val isThisPlaying = playerState.playingSlug == slug && playerState.isPlaying
    val isThisLoading = playerState.playingSlug == slug && playerState.isLoading

    val shape = CircleShape
    Row(
        modifier = Modifier
            .clip(shape)
            .background(SabqTheme.colors.primaryEnd, shape)
            .clickable(enabled = !isThisLoading) { controller.toggle(slug) }
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        if (isThisLoading) {
            androidx.compose.material3.CircularProgressIndicator(
                color = Color.White,
                strokeWidth = 1.5.dp,
                modifier = Modifier.size(11.dp),
            )
        } else {
            Icon(
                imageVector = if (isThisPlaying) Icons.Filled.Pause else Icons.Filled.PlayArrow,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(11.dp),
            )
        }
        Text(
            text = if (isThisPlaying) "إيقاف" else "استماع",
            color = Color.White,
            maxLines = 1,
            style = TextStyle(
                fontSize = 11.sp,
                fontWeight = FontWeight.Black,
                lineHeight = 11.sp,
                platformStyle = PlatformTextStyle(includeFontPadding = false),
                lineHeightStyle = LineHeightStyle(
                    alignment = LineHeightStyle.Alignment.Center,
                    trim = LineHeightStyle.Trim.Both,
                ),
            ),
        )
    }
}

@dagger.hilt.EntryPoint
@dagger.hilt.InstallIn(dagger.hilt.components.SingletonComponent::class)
interface AudioPlayerEntryPoint {
    fun audioPlayerController(): com.sabq.smart.data.audio.AudioPlayerController
}

// ============================================================
// BODY BLOCKS
// ============================================================

@Composable
fun rememberAnnotatedString(
    runs: List<InlineRun>,
    fontSize: Float,
    lineSpacing: Float,
    useSerif: Boolean,
): AnnotatedString {
    val linkColor = SabqTheme.colors.primaryEnd
    return remember(runs, fontSize, lineSpacing, useSerif, linkColor) {
        buildAnnotatedString {
            runs.forEach { run ->
                val start = length
                append(run.text)
                val end = length

                var style = SpanStyle()
                if (run.bold) {
                    style = style.copy(fontWeight = FontWeight.Bold)
                }
                if (run.italic) {
                    style = style.copy(fontStyle = FontStyle.Italic)
                }
                if (run.underline || run.strikethrough) {
                    style = style.copy(
                        textDecoration = TextDecoration.combine(
                            listOfNotNull(
                                if (run.underline) TextDecoration.Underline else null,
                                if (run.strikethrough) TextDecoration.LineThrough else null
                            )
                        )
                    )
                }
                if (run.colorHex != null) {
                    try {
                        val color = Color(android.graphics.Color.parseColor(if (run.colorHex!!.startsWith("#")) run.colorHex else "#${run.colorHex}"))
                        style = style.copy(color = color)
                    } catch (e: Exception) {
                        // ignore
                    }
                } else if (run.link != null) {
                    style = style.copy(color = linkColor)
                    addStringAnnotation(
                        tag = "URL",
                        annotation = run.link!!,
                        start = start,
                        end = end
                    )
                }

                addStyle(style, start, end)
            }
        }
    }
}

@Composable
private fun RichText(
    runs: List<InlineRun>,
    fontSize: Float,
    lineSpacing: Float,
    useSerif: Boolean,
    modifier: Modifier = Modifier,
    color: Color = SabqTheme.colors.ink.copy(alpha = 0.92f),
    fontWeight: FontWeight = FontWeight.Normal,
    fontStyle: FontStyle = FontStyle.Normal,
    textAlign: TextAlign = TextAlign.Start,
) {
    val context = LocalContext.current
    val annotatedString = rememberAnnotatedString(runs, fontSize, lineSpacing, useSerif)

    ClickableText(
        text = annotatedString,
        modifier = modifier,
        style = TextStyle(
            fontSize = fontSize.sp,
            lineHeight = (fontSize + lineSpacing + 3).sp,
            color = color,
            fontFamily = if (useSerif) FontFamily.Serif else com.sabq.smart.ui.theme.SabqTextFamily,
            fontWeight = fontWeight,
            fontStyle = fontStyle,
            textAlign = textAlign,
        ),
        onClick = { offset ->
            annotatedString.getStringAnnotations(tag = "URL", start = offset, end = offset)
                .firstOrNull()?.let { annotation ->
                    com.sabq.smart.util.ArticleLinkOpener.open(context, annotation.item)
                }
        }
    )
}

@Composable
private fun BodyBlock(
    block: BlockNode,
    fontSize: Float,
    lineSpacing: Float,
    useSerif: Boolean,
    isFirstParagraph: Boolean = false,
    onImageTap: (String) -> Unit = {},
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp),
    ) {
        when (block) {
            is BlockNode.Heading -> {
                val size = when (block.level) {
                    1 -> fontSize + 9
                    2 -> fontSize + 6
                    3 -> fontSize + 4
                    4 -> fontSize + 2
                    else -> fontSize + 1
                }
                RichText(
                    runs = block.runs,
                    fontSize = size,
                    lineSpacing = lineSpacing,
                    useSerif = useSerif,
                    fontWeight = FontWeight.Black,
                    color = SabqTheme.colors.ink,
                    modifier = Modifier.padding(top = 6.dp)
                )
            }
            is BlockNode.Paragraph -> {
                RichText(
                    runs = block.runs,
                    fontSize = if (isFirstParagraph) fontSize + 1 else fontSize,
                    lineSpacing = lineSpacing,
                    useSerif = useSerif,
                    fontWeight = if (isFirstParagraph) FontWeight.Medium else FontWeight.Normal,
                    color = SabqTheme.colors.ink.copy(alpha = 0.92f)
                )
            }
            is BlockNode.ListBlock -> {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    block.items.forEachIndexed { idx, runs ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text(
                                text = if (block.ordered) "${idx + 1}." else "•",
                                fontSize = fontSize.sp,
                                fontWeight = FontWeight.Bold,
                                color = SabqTheme.colors.primaryEnd,
                                modifier = Modifier.width(18.dp),
                                textAlign = TextAlign.End,
                            )
                            RichText(
                                runs = runs,
                                fontSize = fontSize,
                                lineSpacing = lineSpacing,
                                useSerif = useSerif,
                                modifier = Modifier.weight(1f)
                            )
                        }
                    }
                }
            }
            is BlockNode.Blockquote -> {
                QuoteBlock(
                    runs = block.runs,
                    fontSize = fontSize,
                    lineSpacing = lineSpacing,
                    useSerif = useSerif,
                )
            }
            is BlockNode.Image -> {
                // Inline body images render at their NATURAL aspect
                // ratio — never force-cropped to 16:10 (`ContentScale.Fit`,
                // no fixed aspectRatio). عرض جزئي من المحرر (25/33/50/75٪)
                // يضيّق الصورة إلى نسبة العمود ويحاذيها إلى الجهة المطلوبة
                // (نقل الويب #1512) — بلا التفاف نص كما في iOS.
                val fraction = block.layout.widthFraction ?: 1f
                val isRtl = LocalLayoutDirection.current == LayoutDirection.Rtl
                val boxAlignment = when (block.layout.align) {
                    ImageAlign.Center -> Alignment.Center
                    ImageAlign.Right -> if (isRtl) Alignment.CenterStart else Alignment.CenterEnd
                    ImageAlign.Left -> if (isRtl) Alignment.CenterEnd else Alignment.CenterStart
                }
                Box(
                    modifier = Modifier.fillMaxWidth(),
                    contentAlignment = if (fraction < 1f) boxAlignment else Alignment.CenterStart,
                ) {
                    Column(
                        modifier = Modifier.fillMaxWidth(fraction),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        val shape = RoundedCornerShape(SabqTheme.dimens.tileRadius)
                        val placeholderHeight = (220f * fraction).dp
                        SubcomposeAsyncImage(
                            model = block.url,
                            contentDescription = block.alt,
                            contentScale = ContentScale.Fit,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(shape)
                                .background(SabqTheme.colors.paleFill, shape)
                                .pointerInput(block.url) {
                                    detectTapGestures(onTap = { onImageTap(block.url) })
                                },
                            loading = {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(placeholderHeight)
                                        .background(SabqTheme.colors.paleFill),
                                )
                            },
                            error = {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(placeholderHeight)
                                        .background(SabqTheme.colors.paleFill),
                                )
                            },
                        )
                        if (!block.caption.isNullOrEmpty()) {
                            Text(
                                text = block.caption,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = SabqTheme.colors.tertiaryInk,
                                lineHeight = 16.sp,
                            )
                        }
                    }
                }
            }
            is BlockNode.ImageGallery -> {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector = Icons.Filled.Collections,
                                contentDescription = null,
                                tint = SabqTheme.colors.primaryEnd,
                                modifier = Modifier.size(14.dp)
                            )
                            Text(
                                text = "ألبوم صور",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Black,
                                color = SabqTheme.colors.primaryEnd
                            )
                        }
                        Text(
                            text = "${block.images.size} صورة",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = SabqTheme.colors.tertiaryInk
                        )
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        block.images.forEach { img ->
                            Column(
                                modifier = Modifier.width(260.dp),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(260.dp)
                                        .clip(RoundedCornerShape(16.dp))
                                        .background(SabqTheme.colors.paleFill)
                                ) {
                                    FocalCachedAsyncImage(
                                        url = img.url,
                                        focalPoint = null,
                                        modifier = Modifier.fillMaxSize()
                                    )
                                }
                                if (!img.caption.isNullOrEmpty()) {
                                    Text(
                                        text = img.caption,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Medium,
                                        color = SabqTheme.colors.tertiaryInk,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        lineHeight = 15.sp
                                    )
                                }
                            }
                        }
                    }
                }
            }
            is BlockNode.TwitterEmbed -> {
                // Inline widgets.js render via WebView — mirrors iOS
                // `TwitterEmbedView` (Components/TwitterEmbedView.swift)
                // 1:1. Falls back to an "افتح التغريدة في X" link below
                // the embed if widgets.js can't render in-process.
                com.sabq.smart.ui.components.TwitterEmbedView(tweetUrl = block.tweetUrl)
            }
            is BlockNode.VideoEmbed -> {
                val context = LocalContext.current
                val openUrl = block.sourceUrl ?: block.embedUrl
                val providerColor = when (block.provider) {
                    VideoProvider.YOUTUBE -> Color(0xFFEC3333)
                    VideoProvider.DAILYMOTION -> Color(0xFF00ADEE)
                    VideoProvider.OTHER -> SabqTheme.colors.secondaryInk
                }
                val providerName = when (block.provider) {
                    VideoProvider.YOUTUBE -> "يوتيوب"
                    VideoProvider.DAILYMOTION -> "Dailymotion"
                    VideoProvider.OTHER -> "فيديو"
                }

                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(16f / 9f)
                        .clip(RoundedCornerShape(18.dp))
                        .background(
                            Brush.linearGradient(
                                colors = listOf(
                                    providerColor.copy(alpha = 0.20f),
                                    providerColor.copy(alpha = 0.05f)
                                )
                            )
                        )
                        .border(
                            width = 0.5.dp,
                            color = providerColor.copy(alpha = 0.25f),
                            shape = RoundedCornerShape(18.dp)
                        )
                        .clickable {
                            try {
                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(openUrl))
                                context.startActivity(intent)
                            } catch (e: Exception) {}
                        },
                    contentAlignment = Alignment.Center
                ) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(60.dp)
                                .clip(CircleShape)
                                .background(Color.White),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(
                                imageVector = Icons.Filled.PlayArrow,
                                contentDescription = null,
                                tint = providerColor,
                                modifier = Modifier.size(24.dp)
                            )
                        }
                        Box(
                            modifier = Modifier
                                .clip(CircleShape)
                                .background(providerColor)
                                .padding(horizontal = 10.dp, vertical = 4.dp)
                        ) {
                            Text(
                                text = providerName,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Black,
                                color = Color.White
                            )
                        }
                    }
                }
            }
            is BlockNode.WhatsAppCta -> {
                WhatsAppCtaCard(phrase = block.phrase, url = block.url)
            }
            is BlockNode.Table -> {
                com.sabq.smart.ui.components.ArticleTableBlock(
                    block = block,
                    fontSize = fontSize,
                    lineSpacing = lineSpacing,
                    useSerif = useSerif,
                )
            }
            is BlockNode.Divider -> {
                HorizontalDivider(
                    color = SabqTheme.colors.outline.copy(alpha = 0.5f)
                )
            }
        }
    }
}

@Composable
private fun WhatsAppCtaCard(
    phrase: String,
    url: String,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val waGreen = Color(0xFF25D366)
    val waDark = Color(0xFF128C7E)
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(Brush.linearGradient(listOf(waGreen, waDark)))
            .clickable {
                runCatching {
                    context.startActivity(
                        android.content.Intent(
                            android.content.Intent.ACTION_VIEW,
                            android.net.Uri.parse(url),
                        )
                    )
                }
            }
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(CircleShape)
                .background(Color.White.copy(alpha = 0.2f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Outlined.ChatBubbleOutline,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(20.dp),
            )
        }
        Text(
            text = phrase,
            fontSize = 16.sp,
            fontWeight = FontWeight.Bold,
            color = Color.White,
            modifier = Modifier.weight(1f),
        )
        Icon(
            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowLeft,
            contentDescription = null,
            tint = Color.White.copy(alpha = 0.85f),
            modifier = Modifier.size(18.dp),
        )
    }
}

@Composable
private fun QuoteBlock(
    runs: List<InlineRun>,
    fontSize: Float,
    lineSpacing: Float,
    useSerif: Boolean,
) {
    val shape = RoundedCornerShape(SabqTheme.dimens.tileRadius)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(SabqTheme.colors.surface.copy(alpha = 0.85f), shape)
            .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.04f), shape)
            .border(width = 0.5.dp, color = SabqTheme.colors.primaryEnd.copy(alpha = 0.18f), shape = shape)
            .padding(16.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Box(
            modifier = Modifier
                .width(3.dp)
                .height(((fontSize + 4) * 1.6f).dp.coerceAtLeast(40.dp))
                .clip(RoundedCornerShape(3.dp))
                .background(SabqTheme.colors.primaryEnd),
        )
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = Icons.Filled.FormatQuote,
                contentDescription = null,
                tint = SabqTheme.colors.primaryEnd.copy(alpha = 0.55f),
                modifier = Modifier.size(18.dp),
            )
            RichText(
                runs = runs,
                fontSize = fontSize + 1,
                lineSpacing = lineSpacing + 1,
                useSerif = useSerif,
                fontWeight = FontWeight.Medium,
                fontStyle = FontStyle.Italic,
                color = SabqTheme.colors.ink.copy(alpha = 0.88f)
            )
        }
    }
}

// ============================================================
// ACTION BAR
// ============================================================

@Composable
private fun ActionBar(
    isBookmarked: Boolean,
    isFocusMode: Boolean,
    isOpinion: Boolean,
    onCopy: () -> Unit,
    onShare: () -> Unit,
    onBookmark: () -> Unit,
    onFormat: () -> Unit,
    onFocus: () -> Unit,
) {
    val shape = RoundedCornerShape(SabqTheme.dimens.tileRadius)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp)
            .clip(shape)
            .background(SabqTheme.colors.softFill, shape)
            .border(width = 1.dp, color = SabqTheme.colors.outline, shape = shape)
            .padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(0.dp),
    ) {
        // الخبر: «تنسيق» و«قراءة» فقط (المشاركة والحفظ في الشريط العلوي، #1651).
        // مقال الرأي: «مشاركة» و«نسخ» قبلهما — مطابق لـ actionBar في OpinionDetailView (iOS).
        if (isOpinion) {
            var copied by remember { mutableStateOf(false) }
            LaunchedEffect(copied) { if (copied) { kotlinx.coroutines.delay(1600); copied = false } }
            ActionCell(icon = Icons.Filled.Share, label = "مشاركة", isActive = false, modifier = Modifier.weight(1f), onClick = onShare)
            VerticalSeparator()
            ActionCell(
                icon = if (copied) Icons.Filled.CheckCircle else Icons.Filled.Link,
                label = if (copied) "تم النسخ" else "نسخ",
                isActive = copied,
                modifier = Modifier.weight(1f),
                onClick = { onCopy(); copied = true },
            )
            VerticalSeparator()
        }
        ActionCell(
            icon = Icons.Filled.TextFields,
            glyph = "Aa",
            label = "تنسيق",
            isActive = false,
            modifier = Modifier.weight(1f),
            onClick = onFormat,
        )
        VerticalSeparator()
        ActionCell(
            icon = Icons.Outlined.AutoStories,
            label = if (isFocusMode) "خروج" else "قراءة",
            isActive = isFocusMode,
            modifier = Modifier.weight(1f),
            onClick = onFocus,
        )
    }
}

@Composable
private fun ActionCell(
    icon: ImageVector,
    label: String,
    isActive: Boolean,
    modifier: Modifier = Modifier,
    glyph: String? = null,
    onClick: () -> Unit,
) {
    // أيقونة ونص في سطر واحد بارتفاع 44 — مثل actionButton في iOS.
    Row(
        modifier = modifier
            .heightIn(min = 44.dp)
            .clickable { onClick() }
            .padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val tint = if (isActive) SabqTheme.colors.primaryEnd else SabqTheme.colors.secondaryInk
        if (glyph != null) {
            // iOS textformat.size = «Aa».
            Text(text = glyph, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = tint)
        } else {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(16.dp),
            )
        }
        Text(
            text = label,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
            color = if (isActive) SabqTheme.colors.primaryEnd else SabqTheme.colors.secondaryInk,
        )
    }
}

@Composable
private fun VerticalSeparator() {
    Box(
        modifier = Modifier
            .width(0.5.dp)
            .height(28.dp)
            .background(SabqTheme.colors.outline.copy(alpha = 0.5f)),
    )
}

// ============================================================
// TAGS
// ============================================================

@Composable
private fun TagsSection(tags: List<String>, onTagClick: (String) -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Text(
            text = "الوسوم",
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            color = SabqTheme.colors.secondaryInk,
        )
        FlowChips(items = tags, onClick = onTagClick)
    }
}

/** Flowing chip layout using FlowRow to handle dynamic wrapping
 *  and match iOS tags section appearance. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FlowChips(items: List<String>, onClick: (String) -> Unit) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        items.forEach { tag ->
            TagChip(tag = tag, onClick = { onClick(tag) })
        }
    }
}

@Composable
private fun TagChip(tag: String, onClick: () -> Unit) {
    val shape = CircleShape
    Box(
        modifier = Modifier
            .clip(shape)
            .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.08f), shape)
            .clickable { onClick() }
            .padding(horizontal = 12.dp, vertical = 7.dp),
    ) {
        Text(
            text = tag,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = SabqTheme.colors.primaryStart,
        )
    }
}

// ============================================================
// RELATED ARTICLES
// ============================================================

@Composable
private fun RelatedSection(related: List<Article>, onClick: (Article) -> Unit) {
    // الحاوية الموحدة (نقل #1610): تسمية الويب (4ad1892) — القائمة آخر ما
    // نُشر في القسم لا تشابهًا.
    ArticleSidebarModule(
        title = "اقرأ أيضًا",
        description = "آخر ما نُشر في القسم",
        icon = Icons.Outlined.Link,
        modifier = Modifier.padding(horizontal = 20.dp),
    ) {
        related.forEachIndexed { idx, item ->
            if (idx > 0) SidebarRowDivider()
            SidebarArticleRow(
                title = item.title,
                imageUrl = item.imageUrl,
                date = formatRelativeDateAr(item.publishedAtIso).ifBlank { item.dateFormatted },
                placeholderIcon = Icons.Outlined.AutoStories,
                placeholderTint = item.category.tint(),
                onClick = { onClick(item) },
            )
        }
    }
}

/**
 * «مقالات قد تهمك»: مقالات رأي من تصنيف الخبر — صورة الكاتب الصغيرة قبل اسمه
 * وبلا توقيت (تُقرأ كقائمة كتّاب لا خطًّا زمنيًا)، ومقال الرأي بلا صورة يعرض
 * صورة الكاتب داخل الإطار نفسه، و«عرض المزيد» يفتح قسم الرأي.
 */
@Composable
private fun RelatedOpinionsSection(
    article: Article,
    opinions: List<Article>,
    onClick: (Article) -> Unit,
    onSeeAll: () -> Unit,
) {
    val categoryTitle = article.categoryLabel.ifBlank { article.category.title }
    ArticleSidebarModule(
        title = "مقالات قد تهمك",
        description = "من تصنيف «$categoryTitle»",
        icon = Icons.Outlined.AutoStories,
        modifier = Modifier.padding(horizontal = 20.dp),
        action = {
            Row(
                modifier = Modifier.clickable { onSeeAll() },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = "عرض المزيد",
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Medium,
                    color = SabqTheme.colors.primaryEnd,
                )
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.KeyboardArrowLeft,
                    contentDescription = null,
                    tint = SabqTheme.colors.primaryEnd,
                    modifier = Modifier.size(14.dp),
                )
            }
        },
    ) {
        opinions.take(5).forEachIndexed { idx, opinion ->
            if (idx > 0) SidebarRowDivider()
            SidebarArticleRow(
                title = opinion.title,
                imageUrl = opinion.imageUrl?.takeIf { it.isNotBlank() } ?: opinion.authorImageUrl,
                byline = opinion.authorName?.takeIf { it.isNotBlank() } ?: "كاتب رأي",
                bylineAvatarUrl = opinion.authorImageUrl,
                placeholderIcon = Icons.Filled.FormatQuote,
                onClick = { onClick(opinion) },
            )
        }
    }
}

@Composable
private fun SectionHeaderRow(
    title: String,
    subtitle: String,
    icon: ImageVector,
    tint: Color,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = title,
                fontSize = 19.sp,
                fontWeight = FontWeight.Black,
                color = SabqTheme.colors.ink,
            )
            Text(
                text = subtitle,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                color = SabqTheme.colors.secondaryInk,
            )
        }
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(RoundedCornerShape(13.dp))
                .background(tint.copy(alpha = 0.12f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = icon,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(18.dp),
            )
        }
    }
}

// ============================================================
// READING PROGRESS BAR
// ============================================================

@Composable
private fun ReadingProgressBar(state: LazyListState) {
    val progress by remember {
        derivedStateOf {
            val info = state.layoutInfo
            val total = info.totalItemsCount
            if (total <= 0) return@derivedStateOf 0f
            val last = info.visibleItemsInfo.lastOrNull()?.index ?: return@derivedStateOf 0f
            (last.toFloat() / (total - 1).coerceAtLeast(1).toFloat()).coerceIn(0f, 1f)
        }
    }
    if (progress <= 0.001f) return
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .height(4.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth(progress)
                .height(4.dp)
                .background(
                    Brush.linearGradient(
                        listOf(SabqTheme.colors.primaryStart, SabqTheme.colors.primaryEnd),
                    ),
                ),
        )
    }
}

// ============================================================
// TOP TOOLBAR
// ============================================================

@Composable
private fun TopToolbar(
    isLiked: Boolean,
    isBookmarked: Boolean,
    isLikeBusy: Boolean,
    onBack: () -> Unit,
    onLike: () -> Unit,
    onBookmark: () -> Unit,
    onShare: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // Back chevron — FIRST in code order so RTL places it at the
        // start (right edge). The previous order put it after a
        // weight=1f spacer, which sent it to the left edge in RTL —
        // visually inconsistent with the rest of the app's TopBars
        // and with iOS's `.cancellationAction` placement. Reported
        // 2026-05-24.
        // iOS: زر الرجوع دائرة زجاجية مستقلة، والإجراءات الثلاثة في كبسولة
        // واحدة على الطرف الآخر (يمينًا لليسار: حفظ، مشاركة، إعجاب).
        val glass = SabqTheme.colors.surface.copy(alpha = 0.92f)
        Box(
            modifier = Modifier
                .size(44.dp)
                .sabqNewsSurface(CircleShape)
                .background(glass, CircleShape)
                .clickable { onBack() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.KeyboardArrowLeft,
                contentDescription = "رجوع",
                tint = SabqTheme.colors.ink,
                modifier = Modifier.size(28.dp),
            )
        }

        Spacer(modifier = Modifier.weight(1f))

        val capsule = RoundedCornerShape(50)
        Row(
            modifier = Modifier
                .sabqNewsSurface(capsule)
                .background(glass, capsule)
                .padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            ToolbarIcon(
                icon = if (isBookmarked) Icons.Filled.Bookmark else Icons.Filled.BookmarkBorder,
                contentDescription = if (isBookmarked) "إزالة الحفظ" else "حفظ",
                tint = SabqTheme.colors.primaryEnd,
                onClick = onBookmark,
            )
            ToolbarIcon(
                icon = Icons.Outlined.IosShare,
                contentDescription = "مشاركة",
                tint = SabqTheme.colors.primaryEnd,
                onClick = onShare,
            )
            ToolbarIcon(
                icon = if (isLiked) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                contentDescription = if (isLiked) "إلغاء الإعجاب" else "إعجاب",
                tint = if (isLiked) SabqTheme.colors.breaking else SabqTheme.colors.ink,
                onClick = if (isLikeBusy) ({}) else onLike,
            )
        }
    }
}

@Composable
private fun ToolbarIcon(
    icon: ImageVector,
    contentDescription: String,
    tint: Color,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(44.dp)
            .clip(CircleShape)
            .clickable { onClick() },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = tint,
            modifier = Modifier.size(22.dp),
        )
    }
}

// ============================================================
// SHARE
// ============================================================

private fun shareArticle(context: android.content.Context, article: Article) {
    val url = article.articleUrl
        ?: article.slug?.let { "https://sabq.org/article/$it" }
        ?: "https://sabq.org"
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "text/plain"
        putExtra(Intent.EXTRA_TEXT, "${article.title}\n$url")
        putExtra(Intent.EXTRA_SUBJECT, article.title)
    }
    val nonce = UUID.randomUUID().toString()
    val callback = Intent(context, ShareDestinationReceiver::class.java).apply {
        putExtra(ShareDestinationReceiver.EXTRA_NONCE, nonce)
        putExtra(ShareDestinationReceiver.EXTRA_ARTICLE_ID, article.id)
    }
    val callbackPendingIntent = PendingIntent.getBroadcast(
        context,
        nonce.hashCode(),
        callback,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_MUTABLE,
    )
    val chooser = Intent.createChooser(intent, "مشاركة المقال", callbackPendingIntent.intentSender).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    com.sabq.smart.data.analytics.SabqAnalytics.log(
        "share_intent",
        mapOf("article_id" to article.id, "method" to "system_share"),
    )
    context.startActivity(chooser)
}

// ============================================================
// OPINION ATOMS
// ============================================================

@Composable
private fun OpinionMarkerPill() {
    val capsule = CircleShape
    Row(
        modifier = Modifier
            .clip(capsule)
            .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.10f), capsule)
            .border(
                BorderStroke(width = 0.5.dp, color = SabqTheme.colors.primaryEnd.copy(alpha = 0.25f)),
                capsule,
            )
            .padding(horizontal = 10.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(
            imageVector = Icons.Filled.FormatQuote,
            contentDescription = null,
            tint = SabqTheme.colors.primaryEnd,
            modifier = Modifier.size(11.dp),
        )
        Text(
            text = "مقال رأي",
            fontSize = 11.sp,
            fontWeight = FontWeight.Black,
            letterSpacing = 0.5.sp,
            color = SabqTheme.colors.primaryEnd,
        )
    }
}

@Composable
private fun OpinionMetaRow(article: Article, onAuthorClick: (String) -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        article.authorName?.takeIf { it.isNotBlank() }?.let { name ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(5.dp),
                modifier = Modifier.clickable { onAuthorClick(name) }
            ) {
                Icon(
                    imageVector = Icons.Outlined.Edit,
                    contentDescription = null,
                    tint = SabqTheme.colors.primaryEnd,
                    modifier = Modifier.size(11.dp),
                )
                Text(
                    text = "${article.bylineLabel}:",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = SabqTheme.colors.primaryEnd,
                )
                Text(
                    text = name,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = SabqTheme.colors.primaryEnd,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            MiddleDot()
        }
        Text(
            text = article.readingTime,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            color = SabqTheme.colors.tertiaryInk,
            maxLines = 1,
        )
        MiddleDot()
        Text(
            text = article.dateFormatted,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            color = SabqTheme.colors.tertiaryInk,
            maxLines = 1,
        )
    }
}

// ============================================================
// COMMENTS SECTION (unchanged from prior version)
// ============================================================

@Composable
private fun CommentsSection(
    state: CommentsViewModel.UiState,
    isSignedIn: Boolean,
    feedback: CommentFeedback?,
    onFeedbackDismiss: () -> Unit,
    onComposeSubmit: (String) -> Unit,
    onCancelReply: () -> Unit,
    onReply: (Comment) -> Unit,
    onRetryLoad: () -> Unit,
    onLoginClick: () -> Unit,
    visible: List<Comment> = state.comments,
    currentUserId: String? = null,
    onLike: (Comment) -> Unit = {},
    onReport: (Comment, CommentReportReason) -> Unit = { _, _ -> },
    onBlock: (Comment) -> Unit = {},
) {
    var reportTarget by remember { mutableStateOf<Comment?>(null) }
    var blockTarget by remember { mutableStateOf<Comment?>(null) }
    reportTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { reportTarget = null },
            title = { Text("لماذا تبلّغ عن هذا التعليق؟") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        "يُخفى التعليق عنك فورًا، ويراجعه فريق الإشراف.",
                        style = SabqTheme.typography.metaSmall.copy(color = SabqTheme.colors.secondaryInk),
                    )
                    CommentReportReason.entries.forEach { reason ->
                        TextButton(
                            onClick = {
                                reportTarget = null
                                onReport(target, reason)
                            },
                            modifier = Modifier.fillMaxWidth(),
                        ) { Text(reason.label, modifier = Modifier.fillMaxWidth()) }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { reportTarget = null }) { Text("إلغاء") } },
        )
    }
    blockTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { blockTarget = null },
            title = { Text("حظر ${target.userName ?: "المستخدم"}؟") },
            text = { Text("لن ترى تعليقاته بعد الآن. يمكنك إلغاء الحظر من «حسابي» ← «المستخدمون المحظورون».") },
            confirmButton = {
                TextButton(onClick = {
                    blockTarget = null
                    onBlock(target)
                }) { Text("حظر", color = SabqTheme.colors.coral) }
            },
            dismissButton = { TextButton(onClick = { blockTarget = null }) { Text("إلغاء") } },
        )
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        HorizontalDivider(color = SabqTheme.colors.outline)
        CommentsSectionHeader(state = state)
        feedback?.let { CommentFeedbackBanner(feedback = it, onDismiss = onFeedbackDismiss) }
        if (isSignedIn) {
            CommentComposer(
                replyingTo = state.replyingTo,
                isSubmitting = state.isSubmitting,
                onSubmit = onComposeSubmit,
                onCancelReply = onCancelReply,
            )
        } else {
            SignInPromptCard(onLoginClick = onLoginClick)
        }
        CommentsList(
            state = state,
            comments = visible,
            currentUserId = currentUserId,
            onLike = onLike,
            onReport = { c -> if (isSignedIn) reportTarget = c else onLoginClick() },
            onBlock = { c -> if (isSignedIn) blockTarget = c else onLoginClick() },
            onReply = onReply,
            onRetryLoad = onRetryLoad,
        )
    }
}

@Composable
private fun CommentsSectionHeader(state: CommentsViewModel.UiState) {
    val subtitle = when (val ls = state.loadState) {
        CommentsViewModel.LoadState.Idle,
        CommentsViewModel.LoadState.Loading -> "يتم التحميل…"
        is CommentsViewModel.LoadState.Failed -> "تعذر التحميل"
        CommentsViewModel.LoadState.Loaded ->
            if (state.totalCount == 0) "كن أول من يعلّق" else "${state.totalCount} تعليق"
    }
    // الرأس الموحّد (شريط أزرق + عنوان 20 + سياق) كبقية أقسام iOS.
    com.sabq.smart.ui.components.HomeSectionHeader(title = "التعليقات", context = subtitle)
}

@Composable
private fun CommentsList(
    state: CommentsViewModel.UiState,
    comments: List<Comment>,
    currentUserId: String?,
    onLike: (Comment) -> Unit,
    onReport: (Comment) -> Unit,
    onBlock: (Comment) -> Unit,
    onReply: (Comment) -> Unit,
    onRetryLoad: () -> Unit,
) {
    if (comments.isEmpty()) {
        when (val ls = state.loadState) {
            CommentsViewModel.LoadState.Idle,
            CommentsViewModel.LoadState.Loading -> CommentSkeletonList()
            is CommentsViewModel.LoadState.Failed -> CommentErrorState(message = ls.message, onRetry = onRetryLoad)
            CommentsViewModel.LoadState.Loaded -> CommentEmptyState()
        }
    } else {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            comments.forEach { comment ->
                CommentRow(
                    comment = comment,
                    currentUserId = currentUserId,
                    likeState = { c -> state.isLiked(c) to state.likes(c) },
                    onLike = onLike,
                    onReport = onReport,
                    onBlock = onBlock,
                    onReply = { tapped -> onReply(tapped) },
                )
                HorizontalDivider(color = SabqTheme.colors.outline.copy(alpha = 0.4f))
            }
        }
    }
}

@Composable
private fun SignInPromptCard(onLoginClick: () -> Unit) {
    val cardShape = RoundedCornerShape(SabqTheme.dimens.cardRadius)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(cardShape)
            .background(SabqTheme.colors.skyTint, cardShape)
            .border(0.75.dp, SabqTheme.colors.skyOutline.copy(alpha = 0.85f), cardShape)
            .padding(vertical = 18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(
            imageVector = Icons.Filled.PersonAddAlt1,
            contentDescription = null,
            tint = SabqTheme.colors.primaryEnd,
            modifier = Modifier.size(26.dp),
        )
        Text(
            text = "سجّل دخولك لإضافة تعليق",
            fontSize = 14.sp,
            fontWeight = FontWeight.SemiBold,
            color = SabqTheme.colors.ink,
        )
        Row(
            modifier = Modifier
                .clip(CircleShape)
                .background(SabqTheme.colors.primaryEnd)
                .clickable { onLoginClick() }
                .padding(horizontal = 18.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "تسجيل الدخول",
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = Color.White,
            )
        }
    }
}

@Composable
private fun CommentEmptyState() {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            imageVector = Icons.Outlined.ChatBubbleOutline,
            contentDescription = null,
            tint = SabqTheme.colors.tertiaryInk,
            modifier = Modifier.size(14.dp),
        )
        Text(
            text = "لا توجد تعليقات بعد",
            fontSize = 13.sp,
            color = SabqTheme.colors.secondaryInk,
        )
    }
}

@Composable
private fun CommentSkeletonList() {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        repeat(3) {
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                com.sabq.smart.ui.components.SkeletonCircle(diameter = 32.dp)
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    com.sabq.smart.ui.components.SkeletonBox(
                        width = 110.dp, height = 12.dp, radius = 4.dp,
                    )
                    com.sabq.smart.ui.components.SkeletonBox(height = 10.dp, radius = 4.dp)
                    com.sabq.smart.ui.components.SkeletonBox(
                        width = 220.dp, height = 10.dp, radius = 4.dp,
                    )
                }
            }
        }
    }
}

@Composable
private fun CommentErrorState(message: String, onRetry: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 18.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            imageVector = Icons.Filled.WifiOff,
            contentDescription = null,
            tint = SabqTheme.colors.tertiaryInk,
            modifier = Modifier.size(22.dp),
        )
        Text(
            text = message,
            fontSize = 13.sp,
            color = SabqTheme.colors.secondaryInk,
        )
        Row(
            modifier = Modifier
                .clip(CircleShape)
                .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.12f))
                .clickable { onRetry() }
                .padding(horizontal = 14.dp, vertical = 6.dp),
        ) {
            Text(
                text = "إعادة المحاولة",
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = SabqTheme.colors.primaryEnd,
            )
        }
    }
}

@Composable
private fun CommentFeedbackBanner(feedback: CommentFeedback, onDismiss: () -> Unit) {
    val shape = RoundedCornerShape(SabqTheme.dimens.chipRadius)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(feedback.tint.copy(alpha = 0.12f), shape)
            .padding(12.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(
            imageVector = feedback.icon,
            contentDescription = null,
            tint = feedback.tint,
            modifier = Modifier.size(14.dp),
        )
        Text(
            text = feedback.message,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = SabqTheme.colors.ink,
            modifier = Modifier.weight(1f),
        )
        Icon(
            imageVector = Icons.Filled.Close,
            contentDescription = "إغلاق",
            tint = SabqTheme.colors.tertiaryInk,
            modifier = Modifier
                .size(14.dp)
                .clickable { onDismiss() },
        )
    }
}

private data class CommentFeedback(
    val icon: ImageVector,
    val tint: Color,
    val message: String,
) {
    companion object {
        fun fromOutcome(outcome: CommentsViewModel.SubmitOutcome): CommentFeedback {
            return when (outcome) {
                CommentsViewModel.SubmitOutcome.PUBLISHED -> CommentFeedback(
                    icon = Icons.Filled.Check,
                    tint = Color(0xFF2E8B57),
                    message = "تم نشر تعليقك",
                )
                CommentsViewModel.SubmitOutcome.AWAITING_REVIEW -> CommentFeedback(
                    icon = Icons.Filled.AutoAwesome,
                    tint = Color(0xFF1E88E5),
                    message = "تم استلام تعليقك — سيُراجع قبل النشر",
                )
                CommentsViewModel.SubmitOutcome.REJECTED -> CommentFeedback(
                    icon = Icons.Filled.WifiOff,
                    tint = Color(0xFFE53935),
                    message = "تعذّر قبول التعليق",
                )
            }
        }
    }
}

// ============================================================
// LOADING / ERROR
// ============================================================

@Composable
private fun LoadingState() {
    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(color = SabqTheme.colors.primaryEnd)
    }
}

@Composable
private fun ErrorState(message: String, onRetry: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(32.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "تعذّر تحميل المقال",
                fontSize = 18.sp,
                fontWeight = FontWeight.Black,
                color = SabqTheme.colors.ink,
            )
            Text(
                text = message,
                fontSize = 13.sp,
                color = SabqTheme.colors.secondaryInk,
            )
            SmallActionButton(
                title = "إعادة المحاولة",
                icon = Icons.AutoMirrored.Filled.ArrowForward,
                tint = SabqTheme.colors.primaryEnd,
                onClick = onRetry,
            )
        }
    }
}

// ============================================================
// HILT ENTRY POINT (for BookmarksStore access without a dedicated VM)
// ============================================================

@EntryPoint
@InstallIn(SingletonComponent::class)
interface ArticleDetailEntryPoint {
    fun bookmarksStore(): BookmarksStore
    fun likesStore(): LikesStore
    fun behaviorTracker(): BehaviorTracker
    fun sabqApi(): com.sabq.smart.data.api.SabqApi
}
