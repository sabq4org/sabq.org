package com.sabq.smart.feature.home

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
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
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Bedtime
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.FormatQuote
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.Newspaper
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.LocalFireDepartment
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.PlayCircleFilled
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Podcasts
import androidx.compose.material.icons.outlined.Contrast
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material.icons.outlined.Search
import com.sabq.smart.ui.components.HomeSectionHeader
import com.sabq.smart.ui.components.SabqCategoryPill
import com.sabq.smart.ui.components.SabqRowDivider
import com.sabq.smart.ui.components.sabqNewsSurface
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.layout
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.heightIn
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.sabq.smart.R
import com.sabq.smart.data.Article
import com.sabq.smart.data.ArticleCategory
import com.sabq.smart.data.Section
import com.sabq.smart.feature.auth.AuthViewModel
import com.sabq.smart.feature.notifications.EditorialBellViewModel
import com.sabq.smart.feature.settings.SettingsViewModel
import com.sabq.smart.ui.components.BreakingTickerBar
import com.sabq.smart.ui.components.CategoryChip
import com.sabq.smart.ui.components.CompactArticleRow
import com.sabq.smart.ui.components.FeaturedArticleCard
import com.sabq.smart.ui.components.SmallActionButton
import com.sabq.smart.ui.components.SurfaceCard
import com.sabq.smart.ui.theme.SabqTheme

/**
 * Home feed — Pillar 3-5 deliverable. Live news from the
 * `api/v1` endpoints on `https://sabq.org`. Includes:
 *   - Featured carousel (HorizontalPager, up to 5 items)
 *   - Dynamic category chips from /api/v1/sections
 *   - Section filter (chip tap re-queries /api/v1/articles?section=<slug>)
 *   - Infinite pagination (auto-loads next page near end of list)
 *   - Floating tab bar
 */
@Composable
fun HomeFeedScreen(
    viewModel: HomeFeedViewModel = hiltViewModel(),
    settingsViewModel: SettingsViewModel = hiltViewModel(),
    authViewModel: AuthViewModel = hiltViewModel(),
    bellViewModel: EditorialBellViewModel = hiltViewModel(),
    onArticleClick: (Article) -> Unit = {},
    onSearchClick: () -> Unit = {},
    onMomentByMomentClick: () -> Unit = {},
    onMawaeedClick: () -> Unit = {},
    onNotificationsClick: () -> Unit = {},
    onOpinionsAllClick: () -> Unit = {},
    onTrendingAllClick: () -> Unit = {},
    onWorldCupClick: () -> Unit = {},
    onGulfCupClick: () -> Unit = {},
    onAsianCupClick: () -> Unit = {},
    onKingsCupClick: () -> Unit = {},
    onRoshnClick: () -> Unit = {},
    onSportsTodayClick: () -> Unit = {},
    onEconomyClick: () -> Unit = {},
    onCalendarAllClick: () -> Unit = {},
    onGreetingClick: () -> Unit = {},
    onLoyaltyClick: () -> Unit = {},
    onStoryClick: (com.sabq.smart.data.Story) -> Unit = {},
    onAudioNewslettersClick: () -> Unit = {},
    onHajjArticleClick: (com.sabq.smart.data.HajjArticle) -> Unit = {},
    onMuqtarabAllClick: () -> Unit = {},
    onMuqtarabTopicClick: (angleSlug: String, topicSlug: String) -> Unit = { _, _ -> },
    /** «Reels» بجانب «آخر الأخبار» — يفتح تصفّح الأخبار بالصور (iOS NewsReelsView). */
    onReelsClick: ((List<Article>) -> Unit)? = null,
) {
    val uiState by viewModel.state.collectAsStateWithLifecycle()
    // Quiet live refresh while Home is resumed (iOS 30s polling parity).
    androidx.lifecycle.compose.LifecycleResumeEffect(viewModel) {
        viewModel.startLiveUpdates()
        onPauseOrDispose { viewModel.stopLiveUpdates() }
    }
    val settings by settingsViewModel.settings.collectAsStateWithLifecycle()
    val currentUser by authViewModel.currentUser.collectAsStateWithLifecycle()
    val unreadCount by bellViewModel.unreadCount.collectAsStateWithLifecycle()
    val liteManager = com.sabq.smart.feature.lite.rememberLiteModeManager()
    val isLiteActive by liteManager.isLiteActive.collectAsStateWithLifecycle()
    val liteBanner by liteManager.banner.collectAsStateWithLifecycle()
    val isDarkMode = if (settings.followsSystemDark)
        androidx.compose.foundation.isSystemInDarkTheme()
    else settings.isDarkMode
    val isLoggedIn = currentUser != null

    // Trigger the badge count fetch on first appearance for signed-in
    // users. Failures are silent (count stays 0).
    // وعند كل عودة للرئيسية (iOS يحدّثه عند صيرورة التطبيق نشطًا).
    androidx.lifecycle.compose.LifecycleResumeEffect(isLoggedIn) {
        if (isLoggedIn) bellViewModel.refresh()
        onPauseOrDispose { }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(SabqTheme.colors.background),
    ) {
        when (val s = uiState) {
            HomeFeedUiState.Loading -> LoadingState()
            is HomeFeedUiState.Error -> ErrorState(message = s.message, onRetry = { viewModel.refresh() })
            is HomeFeedUiState.Loaded -> if (isLiteActive) {
                // وضع Lite: قائمة أخبار مجردة بدل الشجرة الكاملة (مرآة iOS HomeLiteView)
                com.sabq.smart.feature.lite.HomeLiteScreen(
                    state = s,
                    onArticleClick = onArticleClick,
                    onBookmark = viewModel::toggleBookmark,
                    onLoadMore = viewModel::loadMore,
                    onRefresh = { viewModel.refresh() },
                )
            } else LoadedFeed(
                state = s,
                isDarkMode = isDarkMode,
                showNotificationsBell = isLoggedIn,
                notificationsUnreadCount = unreadCount,
                currentUser = currentUser,
                onSectionSelect = viewModel::selectSection,
                onBookmark = viewModel::toggleBookmark,
                onArticleClick = onArticleClick,
                onSearchClick = onSearchClick,
                onMomentByMomentClick = onMomentByMomentClick,
                onMawaeedClick = onMawaeedClick,
                onNotificationsClick = onNotificationsClick,
                onOpinionsAllClick = onOpinionsAllClick,
                onTrendingAllClick = onTrendingAllClick,
                onWorldCupClick = onWorldCupClick,
                onGulfCupClick = onGulfCupClick,
                onAsianCupClick = onAsianCupClick,
                onKingsCupClick = onKingsCupClick,
                onRoshnClick = onRoshnClick,
                onSportsTodayClick = onSportsTodayClick,
                onEconomyClick = onEconomyClick,
                onCalendarAllClick = onCalendarAllClick,
                onGreetingClick = onGreetingClick,
                onLoyaltyClick = onLoyaltyClick,
                onStoryClick = onStoryClick,
                onAudioNewslettersClick = onAudioNewslettersClick,
                onHajjArticleClick = onHajjArticleClick,
                onMuqtarabAllClick = onMuqtarabAllClick,
                onMuqtarabTopicClick = onMuqtarabTopicClick,
                onReelsClick = onReelsClick,
                onToggleDarkMode = {
                    // Mirrors iOS: tapping the header sun/moon flips the
                    // user's explicit darkMode flag. If the user was in
                    // "follow system" mode, drop that so the explicit
                    // toggle wins.
                    if (settings.followsSystemDark) settingsViewModel.setFollowsSystem(false)
                    settingsViewModel.setDarkMode(!isDarkMode)
                },
                onEndReached = viewModel::loadMore,
                onRefresh = { viewModel.refresh() },
            )
        }
        com.sabq.smart.feature.lite.LiteBanner(
            banner = liteBanner,
            onClearActivation = liteManager::clearActivationBanner,
            onAcceptRecovery = liteManager::acceptRecovery,
            onDismissRecovery = liteManager::dismissRecovery,
            modifier = Modifier.align(Alignment.TopCenter),
        )
    }
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
private fun LoadedFeed(
    state: HomeFeedUiState.Loaded,
    isDarkMode: Boolean,
    showNotificationsBell: Boolean,
    notificationsUnreadCount: Int,
    currentUser: com.sabq.smart.data.User?,
    onSectionSelect: (String?) -> Unit,
    onBookmark: (String) -> Unit,
    onArticleClick: (Article) -> Unit,
    onSearchClick: () -> Unit,
    onMomentByMomentClick: () -> Unit,
    onMawaeedClick: () -> Unit,
    onNotificationsClick: () -> Unit,
    onOpinionsAllClick: () -> Unit,
    onTrendingAllClick: () -> Unit,
    onWorldCupClick: () -> Unit,
    onGulfCupClick: () -> Unit,
    onAsianCupClick: () -> Unit,
    onKingsCupClick: () -> Unit,
    onRoshnClick: () -> Unit,
    onSportsTodayClick: () -> Unit,
    onEconomyClick: () -> Unit,
    onCalendarAllClick: () -> Unit,
    onGreetingClick: () -> Unit,
    onLoyaltyClick: () -> Unit,
    onStoryClick: (com.sabq.smart.data.Story) -> Unit,
    onAudioNewslettersClick: () -> Unit,
    onHajjArticleClick: (com.sabq.smart.data.HajjArticle) -> Unit,
    onMuqtarabAllClick: () -> Unit,
    onMuqtarabTopicClick: (angleSlug: String, topicSlug: String) -> Unit,
    onReelsClick: ((List<Article>) -> Unit)?,
    onToggleDarkMode: () -> Unit,
    onEndReached: () -> Unit,
    onRefresh: () -> Unit,
) {
    val listState = rememberLazyListState()
    // عتبتان (72/16 dp) تمنعان الارتجاف حول نقطة واحدة — نظير HomeHeaderCompact في iOS.
    val density = androidx.compose.ui.platform.LocalDensity.current
    var headerCompact by androidx.compose.runtime.remember { androidx.compose.runtime.mutableStateOf(false) }
    val scrolledDp by androidx.compose.runtime.remember {
        androidx.compose.runtime.derivedStateOf {
            if (listState.firstVisibleItemIndex > 0) 1000f
            else with(density) { listState.firstVisibleItemScrollOffset.toDp().value }
        }
    }
    headerCompact = HomeHeaderCompact.next(headerCompact, scrolledDp)
    val uriHandler = LocalUriHandler.current
    // «المزيد اليوم» — الكتل الثانوية خلف زر إفصاح واحد، مطوي افتراضيًا
    // (iOS HomeFeedView.swift:690 moreTodaySection + showMoreToday).

    // Re-tap on the bottom Home tab → smooth-scroll to top + refresh.
    // Wired via [TabReselectBus] which fires only when the user taps
    // the already-active Home tab (mirrors iOS SabqTabBar.onSelect).
    LaunchedEffect(Unit) {
        com.sabq.smart.nav.TabReselectBus.home.collect {
            listState.animateScrollToItem(0)
            onRefresh()
        }
    }

    // Drop statusBarsPadding from the PullToRefreshBox modifier and
    // move it into LazyColumn's contentPadding — when the padding sat
    // on the Box, the indicator's origin was pushed below the status
    // bar AND landed inside the HomeHeaderBar's opaque background,
    // so a pull would trigger onRefresh but the user saw nothing
    // happen. Box now fills the full screen; the indicator floats at
    // the top edge above the content. Reported 2026-05-24.
    androidx.compose.material3.pulltorefresh.PullToRefreshBox(
        isRefreshing = state.isRefreshing,
        onRefresh = onRefresh,
        modifier = Modifier.fillMaxSize(),
    ) {
    // «آخر الأخبار» مقسومة كما في iOS: أحدث ثلاثة لم تُقرأ تحت الكاروسيل، والباقي
    // في «بقية الأخبار» بفواصل الوقت. الاختيار يُحفظ مع بصمة القائمة فلا يتبدل
    // الخبر العلوي لمجرد قراءته والرجوع (iOS leadCache).
    val latestAll = state.visibleLatest
    val splitFeed = state.selectedSlug == null
    val leadSignature = latestAll.take(12).map { it.id }
    val leadIds = remember(leadSignature) {
        if (splitFeed) HomeLatestLayout.leadIds(latestAll) { com.sabq.smart.data.OpenedArticlesStore.isOpened(it) } else emptyList()
    }
    val leadSet = leadIds.toSet()
    val leadRows = latestAll.filter { it.id in leadSet }
    val restRows = latestAll.filterNot { it.id in leadSet }
    val restDividers = remember(restRows.map { it.id }) {
        if (splitFeed) HomeLatestLayout.dividerLabels(restRows.map(HomeLatestLayout::publishedInstant), java.time.Instant.now())
        else restRows.map { null }
    }

    LazyColumn(
        state = listState,
        modifier = Modifier
            .fillMaxSize(),
        contentPadding = PaddingValues(
            start = SabqTheme.dimens.screenPaddingH,
            end = SabqTheme.dimens.screenPaddingH,
            top = WindowInsets.statusBars.asPaddingValues().calculateTopPadding() + 16.dp,
            bottom = SabqTheme.dimens.tabBarSafeArea,
        ),
        // كان spacedBy(sectionGap) يفصل كل عناصر القائمة بمن فيها صفوف
        // «آخر الأخبار» الكسولة ففقدت شكل الكتلة الواحدة (ملاحظة المالك
        // 2026-08-02). الآن التباعد صفر والفجوات بين الأقسام صريحة عبر
        // sectionItem، والصفوف متلاصقة بفواصل داخلية كما iOS.
        verticalArrangement = Arrangement.spacedBy(0.dp),
    ) {
        sectionItem {
            HomeHeaderBar(
                compact = headerCompact,
                isDarkMode = isDarkMode,
                showNotificationsBell = showNotificationsBell,
                notificationsUnreadCount = notificationsUnreadCount,
                onSearchClick = onSearchClick,
                onMomentByMomentClick = onMomentByMomentClick,
                onMawaeedClick = onMawaeedClick,
                onNotificationsClick = onNotificationsClick,
                onToggleDarkMode = onToggleDarkMode,
            )
        }

        // بطاقة التحية أُزيلت من رئيسية iOS مع النموذج المعتمد (#1913)؛
        // الترتيب الآن: الرأس ← النشرة ← العاجل ← البارزة.

        // «نشرة سَبْق» الصوتية — شريط مدمج أعلى الرئيسية يظهر فقط عند توفر
        // نشرة معتمدة (iOS HomeFeedView.swift:171 AudioBulletinBar).
        // بلا نشرة معتمدة نسقط إلى آخر نشرة صوتية سابقة كما في iOS
        // (HomeFeedView.swift: compactLegacyNewsletterTopBar)، فتبقى قائمة
        // «النشرات الصوتية» قابلة للوصول من الرئيسية.
        sectionItem(key = "audio-bulletin") {
            com.sabq.smart.feature.audio.AudioBulletinSection(
                fallback = {
                    state.audioNewsletter?.let { newsletter ->
                        AudioNewsletterCard(newsletter = newsletter, onClick = onAudioNewslettersClick)
                    }
                },
            )
        }

        // عاجل — الشريط الوحيد المسموح فوق الهيرو (iOS HomeFeedView.swift:
        // 157-164): شريط لوحة التحكم الدوّار أولًا، وعند غيابه نسقط
        // للبطاقة المفردة القديمة (خبر بنوع "breaking").
        if (state.breakingTicker.isNotEmpty()) {
            sectionItem {
                BreakingTickerBar(
                    headlines = state.breakingTicker,
                    onHeadlineClick = { headline ->
                        val slug = headline.linkedArticleSlug
                        if (slug != null) {
                            // نفس مسار فتح المقال بالـ slug الذي تستخدمه
                            // بطاقة العاجل المفردة (SabqApp ينقل بالـ slug).
                            onArticleClick(
                                Article(
                                    id = headline.id,
                                    title = headline.headline,
                                    excerpt = "",
                                    category = ArticleCategory.Local,
                                    imageUrl = null,
                                    readingTime = "",
                                    dateFormatted = "",
                                    isBreaking = true,
                                    slug = slug,
                                ),
                            )
                        } else {
                            headline.externalUrl?.let { uriHandler.openUri(it) }
                        }
                    },
                )
            }
        } else {
            state.breaking?.let { breaking ->
                sectionItem {
                    BreakingNewsPill(
                        article = breaking,
                        onClick = { onArticleClick(breaking) },
                    )
                }
            }
        }

        // Featured carousel — الهيرو مباشرة بعد العاجل وقبل أشرطة
        // البطولات (iOS HomeFeedView.swift:166-175).
        if (state.featured.isNotEmpty()) {
            sectionItem {
                FeaturedCarousel(
                    // أول ثلاث بارزة (HomeHero.shown).
                    articles = state.featured,
                    bookmarkedIds = state.bookmarkedIds,
                    onBookmark = onBookmark,
                    onClick = onArticleClick,
                )
            }
        }

        // ترتيب iOS (#2350): الكاروسيل ← 3 أخبار ← كتلة «اليوم» ← «بقية الأخبار»
        // ← رحلتك المعرفية. مع قسم مختار تبقى القائمة كاملة كما كانت.
        if (splitFeed) {
            latestBlock(
                key = "lead",
                title = "آخر الأخبار",
                rows = leadRows,
                dividers = leadRows.map { null },
                bookmarkedIds = state.bookmarkedIds,
                onBookmark = onBookmark,
                onArticleClick = onArticleClick,
                onReels = onReelsClick?.takeIf { latestAll.isNotEmpty() }?.let { open -> { open(latestAll) } },
            )
        }

        // «اليوم»: الرياضة والاقتصاد والبطولات وروشن في سطح واحد بفواصل رفيعة
        // بدل بطاقات متتالية (iOS HomeTodayGroup، اعتماد المالك 2026-11-24).
        sectionItem(key = "today-group") {
            HomeTodayGroup {
                com.sabq.smart.feature.sports.SportsPortalStrip(onClick = onSportsTodayClick)
                if (com.sabq.smart.feature.economy.EconomyFormat.homeMode(state.economySnapshot) != com.sabq.smart.feature.economy.EconomyFormat.HomeMode.Hidden) {
                    com.sabq.smart.feature.economy.EconomyHomeBlock(snapshot = state.economySnapshot, onClick = onEconomyClick)
                }
                com.sabq.smart.feature.worldcup.WorldCupHomeStrip(onClick = onWorldCupClick)
                com.sabq.smart.feature.asiancup.AsianCupHomeStrip(onClick = onAsianCupClick)
                com.sabq.smart.feature.kingscup.KingsCupHomeStrip(onClick = onKingsCupClick)
                com.sabq.smart.feature.roshn.RoshnHomeStrip(onClick = onRoshnClick)
            }
        }

        latestBlock(
            key = "rest",
            title = if (splitFeed) "بقية الأخبار" else "آخر الأخبار",
            rows = restRows,
            dividers = restDividers,
            bookmarkedIds = state.bookmarkedIds,
            onBookmark = onBookmark,
            onArticleClick = onArticleClick,
            onReels = if (splitFeed) null else onReelsClick?.takeIf { latestAll.isNotEmpty() }?.let { open -> { open(latestAll) } },
        )

        // «تحميل المزيد» خارج سطح القائمة: كل ضغطة تضيف 15 خبرًا (iOS).
        if (state.hasMore) {
            sectionItem {
                Box(Modifier.padding(top = SabqTheme.dimens.sectionGap)) {
                    LoadMoreButton(
                        isLoading = state.isLoadingMore,
                        onClick = onEndReached,
                    )
                }
            }
        } else if (latestAll.isNotEmpty()) {
            sectionItem {
                Text(
                    text = "وصلت إلى نهاية الأخبار",
                    style = SabqTheme.typography.meta,
                    color = SabqTheme.colors.tertiaryInk,
                    modifier = Modifier.fillMaxWidth().padding(8.dp),
                )
            }
        }

        // "رحلتك المعرفية اليوم" — بعد «بقية الأخبار» كما في iOS؛ للمسجّلين فقط
        // (/api/v1/insights/today يرد 401 للزائر).
        if (currentUser != null) {
            sectionItem {
                PersonalJourneyBlock(
                    insights = state.journeyInsights,
                    currentUser = currentUser,
                    loyaltyLifetimePoints = state.loyaltySummary?.lifetimePoints ?: 0,
                    onLoyaltyTap = onLoyaltyClick,
                )
            }
        }

        // مقالات الرأي و«مُقترب» تُعرضان أسفل «آخر الأخبار» — مطابقة iOS
        // (HomeFeedView.swift: opinionsPreviewSection ثم MuqtarabHomeStrip
        // بعد latestArticlesSection).

        // Opinions preview — vertical brand-styled list of up to 5 rows +
        // "الكل" link to the full Opinions list.
        if (state.opinions.isNotEmpty()) {
            sectionItem {
                OpinionsPreviewRail(
                    opinions = state.opinions,
                    onArticleClick = onArticleClick,
                    onSeeAllClick = onOpinionsAllClick,
                )
            }
        }

        // الزوايا (مُقترب) — vertical text-only list + "كل الزوايا" link.
        // Hidden entirely when the backend returns no featured topics.
        if (state.muqtarabTopics.isNotEmpty()) {
            sectionItem {
                com.sabq.smart.feature.muqtarab.MuqtarabHomeStrip(
                    topics = state.muqtarabTopics,
                    onAllClick = onMuqtarabAllClick,
                    onTopicClick = onMuqtarabTopicClick,
                )
            }
        }

        // «الأكثر تداولًا» ظاهر مباشرة كما في iOS، ثم البلوكات الاختيارية
        // حين تتوفر لها بيانات فقط (لا إفصاح «المزيد اليوم»).
        if (state.trending.isNotEmpty()) {
            sectionItem {
                TrendingPreviewBlock(
                    trending = state.trending,
                    onArticleClick = onArticleClick,
                    onSeeAllClick = onTrendingAllClick,
                )
            }
        }
        if (state.stories.isNotEmpty()) {
            sectionItem { StoriesRail(stories = state.stories, onStoryClick = onStoryClick) }
        }
        state.hajjBlock?.let { hajj ->
            sectionItem {
                HajjBlockSection(
                    block = hajj,
                    onArticleClick = onHajjArticleClick,
                )
            }
        }
        if (state.calendar.isNotEmpty()) {
            sectionItem { CalendarTodayCard(events = state.calendar, onSeeAllClick = onCalendarAllClick) }
        }
    }
    }  // close PullToRefreshBox
}

/**
 * زر إفصاح «المزيد اليوم» — ports iOS `moreTodaySection` button
 * (HomeFeedView.swift:691-722): grid icon + label + chevron that
 * rotates 180° when expanded, on a surface tile with a thin outline.
 */
@Composable
private fun MoreTodayToggle(expanded: Boolean, onToggle: () -> Unit) {
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(SabqTheme.dimens.tileRadius)
    val chevronRotation by animateFloatAsState(
        targetValue = if (expanded) 180f else 0f,
        label = "more-today-chevron",
    )
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(SabqTheme.colors.surface, shape)
            .border(width = 0.5.dp, color = SabqTheme.colors.outline.copy(alpha = 0.45f), shape = shape)
            .clickable { onToggle() }
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(
            imageVector = Icons.Filled.GridView,
            contentDescription = null,
            tint = SabqTheme.colors.primaryEnd,
            modifier = Modifier.size(14.dp),
        )
        Text(
            text = if (expanded) "إخفاء المزيد" else "المزيد اليوم",
            style = SabqTheme.typography.metaSmall.copy(
                fontSize = 14.sp,
                fontWeight = androidx.compose.ui.text.font.FontWeight.Medium,
                color = SabqTheme.colors.ink,
            ),
        )
        Spacer(modifier = Modifier.weight(1f))
        Icon(
            imageVector = Icons.Filled.KeyboardArrowDown,
            contentDescription = if (expanded) "إخفاء المزيد اليوم" else "عرض المزيد اليوم",
            tint = SabqTheme.colors.tertiaryInk,
            modifier = Modifier
                .size(16.dp)
                .rotate(chevronRotation),
        )
    }
}

@Composable
private fun FeaturedCarousel(
    articles: List<Article>,
    bookmarkedIds: Set<String>,
    onBookmark: (String) -> Unit,
    onClick: (Article) -> Unit,
) {
    // iOS FeaturedCarousel: الشرائح والنقاط داخل سطح أبيض واحد؛ صورة 16:9 ثم
    // شارة القسم (أو «عاجل») والوقت، ثم العنوان 21 عريضًا. الحفظ بالضغط المطوّل.
    val pagerState = rememberPagerState(pageCount = { articles.size })
    val shape = RoundedCornerShape(SabqTheme.dimens.cardRadius)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .sabqNewsSurface(shape)
            .background(SabqTheme.colors.surface, shape),
    ) {
        HorizontalPager(state = pagerState, verticalAlignment = Alignment.Top) { page ->
            val article = articles[page]
            FeaturedSlide(
                article = article,
                isBookmarked = article.bookmarkKey in bookmarkedIds,
                onBookmark = { onBookmark(article.bookmarkKey) },
                onClick = { onClick(article) },
            )
        }
        if (articles.size > 1) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(vertical = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
            ) {
                repeat(articles.size) { i ->
                    val isActive = i == pagerState.currentPage
                    val width by androidx.compose.animation.core.animateDpAsState(
                        targetValue = if (isActive) 16.dp else 6.dp,
                        animationSpec = androidx.compose.animation.core.tween(250),
                        label = "hero-dot",
                    )
                    Box(
                        modifier = Modifier
                            .size(width = width, height = 6.dp)
                            .clip(RoundedCornerShape(50))
                            .background(
                                if (isActive) SabqTheme.colors.primaryEnd
                                else SabqTheme.colors.tertiaryInk.copy(alpha = 0.3f),
                            ),
                    )
                }
            }
        } else {
            Spacer(Modifier.height(12.dp))
        }
    }
}

@OptIn(androidx.compose.foundation.ExperimentalFoundationApi::class)
@Composable
private fun FeaturedSlide(
    article: Article,
    isBookmarked: Boolean,
    onBookmark: () -> Unit,
    onClick: () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .combinedClickable(
                onClick = onClick,
                onLongClick = onBookmark,
                onLongClickLabel = if (isBookmarked) "إزالة من المحفوظات" else "حفظ المقال",
            ),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(16f / 9f)
                .background(SabqTheme.colors.paleFill),
        ) {
            if (!article.imageUrl.isNullOrBlank()) {
                com.sabq.smart.ui.components.FocalCachedAsyncImage(
                    url = article.imageUrl,
                    focalPoint = article.focalPoint,
                    modifier = Modifier.fillMaxSize(),
                )
            }
            if (article.isAiGeneratedImage) {
                com.sabq.smart.ui.components.AIImageBadge(
                    model = article.aiImageModel,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(10.dp),
                )
            }
        }
        Row(
            modifier = Modifier.padding(start = 12.dp, end = 12.dp, top = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (article.isBreaking) {
                SabqCategoryPill(title = "عاجل", tint = SabqTheme.colors.breaking, fillAlpha = 0.1f)
            } else {
                SabqCategoryPill(title = article.categoryLabel.ifBlank { article.category.title })
                if (article.isInfographic) SabqCategoryPill(title = "إنفوجرافيك", fillAlpha = 0.12f)
            }
            Text(
                text = article.dateFormatted,
                style = SabqTheme.typography.metaSmall,
                color = SabqTheme.colors.tertiaryInk,
                maxLines = 1,
            )
        }
        Text(
            text = article.title,
            style = SabqTheme.typography.featuredCardTitle,
            color = SabqTheme.colors.ink,
            maxLines = 3,
            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 12.dp),
        )
    }
}

@Composable
private fun SectionChips(
    sections: List<Section>,
    selectedSlug: String?,
    onSelect: (String?) -> Unit,
) {
    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        sectionItem {
            CategoryChip(
                title = "الكل",
                isSelected = selectedSlug == null,
                onClick = { onSelect(null) },
            )
        }
        items(sections, key = { it.id }) { section ->
            CategoryChip(
                title = section.name,
                isSelected = selectedSlug == section.slug,
                onClick = { onSelect(section.slug) },
            )
        }
    }
}

@Composable
private fun CenteredSpinner() {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.Center,
    ) {
        CircularProgressIndicator(
            color = SabqTheme.colors.primaryEnd,
            strokeWidth = 2.dp,
            modifier = Modifier.size(22.dp),
        )
    }
}

@Composable
private fun LoadingState() {
    // Ports iOS HomeFeedSkeleton (SabqComponents.swift:126-176).
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SabqTheme.colors.background)
            .verticalScroll(rememberScrollState()),
    ) {
        com.sabq.smart.ui.components.HomeFeedSkeleton()
    }
}

@Composable
private fun ErrorState(message: String, onRetry: () -> Unit) {
    Box(modifier = Modifier.fillMaxSize().padding(32.dp), contentAlignment = Alignment.Center) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                text = "تعذّر تحميل الأخبار",
                style = SabqTheme.typography.sectionHeader,
                color = SabqTheme.colors.ink,
            )
            Text(
                text = message,
                style = SabqTheme.typography.meta,
                color = SabqTheme.colors.secondaryInk,
            )
            Spacer(modifier = Modifier.height(8.dp))
            SmallActionButton(
                title = "إعادة المحاولة",
                icon = Icons.AutoMirrored.Filled.ArrowForward,
                tint = SabqTheme.colors.primaryEnd,
                onClick = onRetry,
            )
        }
    }
}

/**
 * Top header row — ports `headerSection` from iOS
 * `HomeFeedView.swift:329-427`. Sabq logo on the leading edge (visual
 * right in RTL), Spacer, then the icon cluster.
 *
 * iOS ships four icons in the cluster (search, editorial bell,
 * moment-by-moment radiowaves, dark-mode toggle). We currently ship:
 *   - Editorial bell (signed-in only) → notifications inbox, with a
 *     coral unread dot when [notificationsUnreadCount] > 0.
 *   - `Icons.Outlined.Podcasts` → MomentByMoment (matches iOS
 *     `dot.radiowaves.left.and.right`, same icon used inside the
 *     destination screen — see [MomentByMomentScreen.kt:257]).
 *   - Sun/moon → dark-mode toggle (`SettingsViewModel.setDarkMode`).
 * Search button will land when its dedicated screen does.
 */
@Composable
private fun HomeHeaderBar(
    isDarkMode: Boolean,
    showNotificationsBell: Boolean,
    notificationsUnreadCount: Int,
    onSearchClick: () -> Unit,
    onMomentByMomentClick: () -> Unit,
    onMawaeedClick: () -> Unit,
    onNotificationsClick: () -> Unit,
    onToggleDarkMode: () -> Unit,
    compact: Boolean = false,
) {
    // تصغير الشعار عند التمرير (نقل الويب #1600): 48 → 40 خلال 180ms.
    val logoHeight by androidx.compose.animation.core.animateDpAsState(
        targetValue = if (compact) 36.dp else 40.dp,
        animationSpec = androidx.compose.animation.core.tween(180),
        label = "home-logo",
    )
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Image(
            painter = painterResource(id = R.drawable.sabq_logo),
            contentDescription = "سبق",
            contentScale = ContentScale.Fit,
            modifier = Modifier.height(logoHeight),
        )
        Spacer(modifier = Modifier.weight(1f))
        // ترتيب iOS headerSection: المظهر، مواعيدك، لحظة بلحظة، الجرس، البحث.
        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            HeaderIcon(
                icon = Icons.Outlined.Contrast,
                contentDescription = if (isDarkMode) "الوضع الفاتح" else "الوضع الداكن",
                onClick = onToggleDarkMode,
            )
            // «مواعيدك» — الرواتب والدعم والإجازات (iOS headerIcon("calendar")).
            HeaderIcon(
                icon = Icons.Outlined.CalendarMonth,
                contentDescription = "مواعيدك — الرواتب والدعم والإجازات",
                onClick = onMawaeedClick,
            )
            HeaderIcon(
                icon = Icons.Outlined.Podcasts,
                contentDescription = "لحظة بلحظة",
                onClick = onMomentByMomentClick,
            )
            if (showNotificationsBell) {
                HeaderIcon(
                    icon = Icons.Outlined.Notifications,
                    contentDescription = "الإشعارات",
                    onClick = onNotificationsClick,
                    badge = notificationsUnreadCount > 0,
                )
            }
            HeaderIcon(
                icon = Icons.Outlined.Search,
                contentDescription = "بحث",
                onClick = onSearchClick,
            )
        }
    }
}

/**
 * أيقونة رأس الرئيسية — iOS `headerIcon(_:)`: رمز بلون النص الأساسي بلا
 * خلفية، في مساحة لمس 44. النقطة الحمراء = إشعارات غير مقروءة.
 */
@Composable
private fun HeaderIcon(
    icon: ImageVector,
    contentDescription: String,
    onClick: () -> Unit,
    badge: Boolean = false,
) {
    val colors = SabqTheme.colors
    Box(
        modifier = Modifier
            .size(44.dp)
            .clip(CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = contentDescription,
            tint = colors.ink,
            modifier = Modifier.size(24.dp),
        )
        if (badge) {
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(9.dp)
                    .size(10.dp)
                    .clip(CircleShape)
                    .background(colors.background)
                    .padding(2.dp)
                    .clip(CircleShape)
                    .background(colors.breaking),
            )
        }
    }
}

/**
 * Time-aware Arabic greeting card. Ports iOS
 * `HomeFeedView.greetingBlock` at lines 878-1001. The headline + tip
 * are seeded by day-of-year + quarter-of-day so the copy doesn't
 * flicker between recompositions and rotates predictably across the
 * day. The backend AI override (`todayInsights.phrase/headline/
 * summary`) is wired in the iOS counterpart; we ship the static
 * SABQ-AI fallback list here. Backend hookup lands when we port
 * `fetchTodayInsights`.
 */
@Composable
private fun GreetingBlock(onClick: () -> Unit = {}) {
    val now = remember { java.time.LocalDateTime.now() }
    val slot = remember(now) { greetingSlot(now.hour) }
    val dayOfYear = remember(now) { now.dayOfYear }
    val quarterIndex = remember(slot) {
        when (slot) {
            GreetingSlot.Morning -> 0
            GreetingSlot.Afternoon -> 1
            GreetingSlot.Evening -> 2
            GreetingSlot.Night -> 3
        }
    }
    val headline = remember(dayOfYear, quarterIndex) {
        SabqHeadlines[(dayOfYear + quarterIndex) % SabqHeadlines.size]
    }
    val tip = remember(dayOfYear) {
        SabqTips[dayOfYear % SabqTips.size]
    }
    val tint = when (slot) {
        GreetingSlot.Morning   -> SabqTheme.colors.dawnTint
        GreetingSlot.Afternoon -> SabqTheme.colors.noonTint
        GreetingSlot.Evening   -> SabqTheme.colors.duskTint
        GreetingSlot.Night     -> SabqTheme.colors.nightTint
    }
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(SabqTheme.dimens.cardRadius)

    Row(
        modifier = Modifier
            .fillMaxWidth()
            // Tint-aware warm halo — iOS `shadow(tint.opacity(0.08),
            // radius: 14, y: 6)`. Gives the greeting card a soft glow
            // that matches the time-of-day icon (dawn yellow, dusk
            // orange, night indigo…).
            .shadow(
                elevation = 7.dp,
                shape = shape,
                ambientColor = Color.Transparent,
                spotColor = tint.copy(alpha = 0.08f),
            )
            .clip(shape)
            .background(SabqTheme.colors.surface.copy(alpha = 0.6f), shape)
            .background(tint.copy(alpha = 0.05f), shape)
            .border(width = 0.5.dp, color = tint.copy(alpha = 0.18f), shape = shape)
            .clickable { onClick() }
            .padding(18.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Box(
            modifier = Modifier
                .size(52.dp)
                .clip(CircleShape)
                .background(tint.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center,
        ) {
            androidx.compose.material3.Icon(
                imageVector = slot.icon,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(22.dp),
            )
        }
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = slot.greeting,
                    style = SabqTheme.typography.metaSmall.copy(
                        fontSize = 13.sp,
                        fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold,
                        color = SabqTheme.colors.secondaryInk,
                    ),
                )
                Row(
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(
                            androidx.compose.ui.graphics.Brush.linearGradient(
                                listOf(SabqTheme.colors.primaryEnd, tint),
                            ),
                            CircleShape,
                        )
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    androidx.compose.material3.Icon(
                        imageVector = Icons.Filled.AutoAwesome,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(8.dp),
                    )
                    Text(
                        text = "SABQ AI",
                        style = SabqTheme.typography.metaSmall.copy(
                            fontSize = 9.sp,
                            fontWeight = androidx.compose.ui.text.font.FontWeight.Black,
                            color = Color.White,
                        ),
                    )
                }
            }
            Text(
                text = headline,
                style = SabqTheme.typography.greetingHeadline,
                color = SabqTheme.colors.ink,
                maxLines = 3,
            )
            Text(
                text = tip,
                style = SabqTheme.typography.metaSmall.copy(
                    fontSize = 11.sp,
                    fontWeight = androidx.compose.ui.text.font.FontWeight.Medium,
                    color = SabqTheme.colors.tertiaryInk,
                ),
                maxLines = 2,
            )
        }
    }
}

private enum class GreetingSlot(
    val greeting: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
) {
    Morning(greeting = "صباح الخير", icon = Icons.Filled.WbSunny),
    Afternoon(greeting = "نهارك سعيد", icon = Icons.Filled.WbSunny),
    Evening(greeting = "مساء الخير", icon = Icons.Filled.WbSunny),
    Night(greeting = "ليلة هادئة", icon = Icons.Filled.Bedtime),
}

private fun greetingSlot(hour: Int): GreetingSlot = when (hour) {
    in 5..11 -> GreetingSlot.Morning
    in 12..16 -> GreetingSlot.Afternoon
    in 17..20 -> GreetingSlot.Evening
    else -> GreetingSlot.Night
}

/** SABQ-AI-branded headlines for the greeting block. iOS source at
 *  `HomeFeedView.swift:1194-1203`. */
private val SabqHeadlines: List<String> = listOf(
    "موجزك ينتظر اهتماماتك",
    "اختر ما يهمك وسبق ترتّب الباقي",
    "صفحتك الشخصية تبدأ من هنا",
    "أخبارك اليومية في مساحة واحدة",
    "اقتراحات أذكى كلما قرأت أكثر",
    "احفظ، تابع، واكتشف من حسابك",
    "موجز خاص بك داخل سبق",
    "ابدأ تجربة قراءة مصممة لك",
)

/** Rotating in-app tips, one per day. iOS at `HomeFeedView.swift:1208-1218`. */
private val SabqTips: List<String> = listOf(
    "أنشئ حسابك لاختيار المحليات والرياضة والاقتصاد وما يهمك",
    "بعد التسجيل يظهر لك موجز يومي مبني على اهتماماتك",
    "حسابك يحفظ المقالات ويعيدها لك من أي جهاز",
    "كل قراءة تساعد سبق AI على تحسين الاقتراحات لك",
    "صفحة حسابك تجمع اهتماماتك ومحفوظاتك وإحصاءاتك",
    "اضغط هنا لمعاينة مزايا العضوية قبل التسجيل",
    "الموجز الشخصي يختصر لك أهم ما فاتك",
    "ابدأ بعضوية مجانية واجعل الصفحة الرئيسية أقرب لك",
    "اختر اهتماماتك مرة، ودع سبق ترتّب الأخبار لك",
)

// MARK: - Breaking news pill (iOS HomeFeedView.breakingNewsSection)

@Composable
private fun BreakingNewsPill(article: Article, onClick: () -> Unit) {
    val coral = SabqTheme.colors.coral
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(SabqTheme.dimens.tileRadius)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(
                androidx.compose.ui.graphics.Brush.horizontalGradient(
                    listOf(coral.copy(alpha = 0.06f), coral.copy(alpha = 0.02f)),
                ),
                shape,
            )
            .border(width = 1.dp, color = coral.copy(alpha = 0.15f), shape = shape)
            .clickable { onClick() }
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        PulsingDot(color = coral)
        Text(
            text = "عاجل",
            style = SabqTheme.typography.metaSmall.copy(
                fontSize = 13.sp,
                fontWeight = androidx.compose.ui.text.font.FontWeight.Black,
                color = coral,
            ),
        )
        Text(
            text = article.title,
            style = SabqTheme.typography.cardTitle.copy(
                fontSize = 15.sp,
                fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold,
                color = SabqTheme.colors.ink,
            ),
            maxLines = 2,
            modifier = Modifier.weight(1f),
        )
        androidx.compose.material3.Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowForward,
            contentDescription = null,
            tint = coral.copy(alpha = 0.6f),
            modifier = Modifier.size(12.dp),
        )
    }
}

@Composable
private fun PulsingDot(color: Color) {
    val infinite = androidx.compose.animation.core.rememberInfiniteTransition(label = "breaking-pulse")
    val scale by infinite.animateFloat(
        initialValue = 0.85f,
        targetValue = 1.3f,
        animationSpec = androidx.compose.animation.core.infiniteRepeatable(
            androidx.compose.animation.core.tween(durationMillis = 1100, easing = androidx.compose.animation.core.LinearEasing),
            androidx.compose.animation.core.RepeatMode.Reverse,
        ),
        label = "breaking-pulse-scale",
    )
    Box(
        modifier = Modifier.size(18.dp),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            modifier = Modifier
                .size(18.dp)
                .scale(scale)
                .clip(CircleShape)
                .background(color.copy(alpha = 0.20f)),
        )
        Box(
            modifier = Modifier
                .size(8.dp)
                .clip(CircleShape)
                .background(color),
        )
    }
}

// MARK: - قسم «الرأي» — قائمة رأسية بهوية سبق (بطاقة سماوية فاتحة،
// صورة الكاتب دائرية، الاسم بأزرق سبق والتاريخ النسبي بجانبه).
// نظير iOS opinionsPreviewSection في HomeFeedView.swift.

@Composable
private fun OpinionsPreviewRail(
    opinions: List<Article>,
    onArticleClick: (Article) -> Unit,
    onSeeAllClick: () -> Unit = {},
) {
    // «آراء تستحق القراءة» — iOS opinionsPreviewSection (#2350): ثمانية صفوف
    // متساوية، صورة الكاتب ثم العنوان ثم «الاسم · الوقت» على سطح واحد.
    HomeSectionCard(
        title = "آراء تستحق القراءة",
        modifier = Modifier.padding(top = 8.dp),
        link = { HomeSectionLink(onClick = onSeeAllClick) },
    ) {
        opinions.take(8).forEachIndexed { index, opinion ->
            if (index > 0) SabqRowDivider()
            OpinionListRow(opinion = opinion, onClick = { onArticleClick(opinion) })
        }
    }
}

/** حاوية أقسام الرئيسية — iOS `HomeSectionCard`. */
@Composable
private fun HomeSectionCard(
    title: String,
    modifier: Modifier = Modifier,
    context: String? = null,
    link: (@Composable () -> Unit)? = null,
    content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(SabqTheme.dimens.cardRadius)
    Column(modifier = modifier.fillMaxWidth()) {
        HomeSectionHeader(
            title = title,
            context = context,
            link = link,
            modifier = Modifier.padding(bottom = 8.dp),
        )
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .sabqNewsSurface(shape)
                .background(SabqTheme.colors.surface, shape)
                .padding(horizontal = 12.dp),
            content = content,
        )
    }
}

/** رابط «عرض الكل ‹» في رأس القسم — iOS `HomeSectionLinkLabel`. */
@Composable
private fun HomeSectionLink(title: String = "عرض الكل", onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .heightIn(min = 44.dp)
            .padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(text = title, style = SabqTheme.typography.statusChip, color = SabqTheme.colors.primaryEnd)
        androidx.compose.material3.Icon(
            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = SabqTheme.colors.primaryEnd,
            modifier = Modifier.size(12.dp),
        )
    }
}

/**
 * شريحة من سطح «آخر الأخبار»: كل صف عنصر كسول، فالسطح الأبيض يُرسم
 * شرائح متلاصقة — الأولى بتقويس علوي والأخيرة بسفلي — والظل على الطرفين
 * فقط كي لا تظهر حواف ظل بين الصفوف.
 */
@Composable
private fun LatestSurfaceSlice(
    isFirst: Boolean,
    isLast: Boolean,
    content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit,
) {
    val radius = SabqTheme.dimens.cardRadius
    val shape = when {
        isFirst && isLast -> RoundedCornerShape(radius)
        isFirst -> RoundedCornerShape(topStart = radius, topEnd = radius)
        isLast -> RoundedCornerShape(bottomStart = radius, bottomEnd = radius)
        else -> RectangleShape
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .then(if (isFirst || isLast) Modifier.sabqNewsSurface(shape) else Modifier.clip(shape))
            .background(SabqTheme.colors.surface, shape)
            .padding(horizontal = 12.dp),
        content = content,
    )
}

@Composable
private fun OpinionMiniTile(opinion: Article, onClick: () -> Unit) {
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(12.dp)
    Column(
        modifier = Modifier
            .fillMaxSize()
            .clip(shape)
            .background(SabqTheme.colors.publicSurface, shape)
            .border(1.dp, SabqTheme.colors.outline, shape)
            .clickable { onClick() }
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OpinionAuthorAvatar(opinion = opinion, size = 36.dp)
            Text(
                text = opinion.authorName?.takeIf { it.isNotBlank() } ?: "كاتب رأي",
                fontSize = 12.sp,
                fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                color = SabqTheme.colors.brandBlue,
                maxLines = 1,
                overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            )
        }
        Text(
            text = opinion.title,
            fontSize = 13.sp,
            fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold,
            color = SabqTheme.colors.ink,
            maxLines = 2,
            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            lineHeight = 19.sp,
        )
        Spacer(Modifier.weight(1f))
        Text(
            text = com.sabq.smart.util.formatRelativeDateAr(opinion.publishedAtIso).ifBlank { opinion.dateFormatted },
            fontSize = 10.sp,
            color = SabqTheme.colors.tertiaryInk,
        )
    }
}

@Composable
private fun OpinionListRow(opinion: Article, onClick: () -> Unit) {
    // iOS OpinionWriterRow (2026-12-05): صورة الكاتب 64 على الطرف القائد، ثم
    // العنوان في سطرين، ثم «الاسم · الوقت» تحته.
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(vertical = 16.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            Modifier
                .size(64.dp)
                .border(2.dp, SabqTheme.colors.surface, CircleShape),
        ) { OpinionAuthorAvatar(opinion = opinion, size = 64.dp) }
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = opinion.title,
                style = SabqTheme.typography.compactCardTitle,
                color = SabqTheme.colors.ink,
                maxLines = 2,
                overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            )
            val name = opinion.authorName?.takeIf { it.isNotBlank() }
            val time = com.sabq.smart.util.formatRelativeDateAr(opinion.publishedAtIso).ifBlank { opinion.dateFormatted }
            Text(
                text = androidx.compose.ui.text.buildAnnotatedString {
                    if (name != null) {
                        pushStyle(SabqTheme.typography.meta.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd).toSpanStyle())
                        append(name)
                        pop()
                    }
                    if (time.isNotBlank()) {
                        pushStyle(SabqTheme.typography.metaSmall.copy(color = SabqTheme.colors.tertiaryInk).toSpanStyle())
                        append(if (name != null) " · $time" else time)
                        pop()
                    }
                },
                maxLines = 2,
                overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            )
        }
    }
}

/** صورة كاتب الرأي؛ وعند غيابها دائرة بتدرج ذهبي تحمل أول حرف من اسمه. */
@Composable
private fun OpinionAuthorAvatar(opinion: Article, size: androidx.compose.ui.unit.Dp) {
    val url = opinion.authorImageUrl
    if (!url.isNullOrBlank()) {
        coil.compose.SubcomposeAsyncImage(
            model = url,
            contentDescription = null,
            contentScale = androidx.compose.ui.layout.ContentScale.Crop,
            modifier = Modifier
                .size(size)
                .clip(CircleShape),
            loading = { OpinionInitialsAvatar(name = opinion.authorName, size = size) },
            error = { OpinionInitialsAvatar(name = opinion.authorName, size = size) },
        )
    } else {
        OpinionInitialsAvatar(name = opinion.authorName, size = size)
    }
}

@Composable
private fun OpinionInitialsAvatar(name: String?, size: androidx.compose.ui.unit.Dp) {
    Box(
        modifier = Modifier
            .size(size)
            .clip(CircleShape)
            .background(
                androidx.compose.ui.graphics.Brush.linearGradient(
                    listOf(SabqTheme.colors.gold, SabqTheme.colors.primaryEnd),
                ),
            ),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = (name?.trim()?.takeIf { it.isNotEmpty() } ?: "؟").take(1),
            style = SabqTheme.typography.metaSmall.copy(
                fontSize = 20.sp,
                fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                color = Color.White,
            ),
        )
    }
}

// MARK: - Trending preview (top-3 list)

@Composable
private fun TrendingPreviewBlock(
    trending: List<Article>,
    onArticleClick: (Article) -> Unit,
    onSeeAllClick: () -> Unit = {},
) {
    // iOS trendingPreviewSection: ثلاثة صفوف مرقّمة في مربعات سماوية هادئة.
    HomeSectionCard(
        title = "الأكثر تداولًا",
        context = "آخر 48 ساعة",
        link = { HomeSectionLink(onClick = onSeeAllClick) },
    ) {
        trending
            .filter { it.title.isNotBlank() }
            .take(3)
            .forEachIndexed { idx, article ->
                if (idx > 0) SabqRowDivider()
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onArticleClick(article) }
                        .padding(vertical = 16.dp),
                    verticalAlignment = Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    val square = RoundedCornerShape(8.dp)
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .clip(square)
                            .background(SabqTheme.colors.skyTint)
                            .border(0.75.dp, SabqTheme.colors.skyOutline, square),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "${idx + 1}",
                            style = SabqTheme.typography.meta.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold),
                            color = SabqTheme.colors.primaryEnd,
                        )
                    }
                    Text(
                        text = article.title,
                        style = SabqTheme.typography.compactCardTitle,
                        color = SabqTheme.colors.ink,
                        maxLines = 3,
                        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
    }
}

// MARK: - Stories rail

@Composable
private fun StoriesRail(
    stories: List<com.sabq.smart.data.Story>,
    onStoryClick: (com.sabq.smart.data.Story) -> Unit,
) {
    LazyRow(
        modifier = Modifier.padding(vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(SabqTheme.dimens.railGap),
    ) {
        items(stories, key = { it.id }) { story ->
            StoryBubble(story = story, onClick = { onStoryClick(story) })
        }
    }
}

@Composable
private fun StoryBubble(
    story: com.sabq.smart.data.Story,
    onClick: () -> Unit,
) {
    Column(
        modifier = Modifier.clickable { onClick() },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            modifier = Modifier.size(68.dp),
            contentAlignment = Alignment.Center,
        ) {
            // Brand-gradient ring — iOS uses `Circle().stroke(brand
            // gradient, lineWidth: 2.5)`. Compose can't paint a gradient
            // stroke directly, so we fake it: full 68dp gradient disc
            // with a 63dp surface disc on top, leaving exactly 2.5dp
            // of gradient visible at the edge. Previously the inner
            // disc was 60dp → a 4dp ring, which read as too thick.
            Box(
                modifier = Modifier
                    .size(68.dp)
                    .clip(CircleShape)
                    .background(
                        androidx.compose.ui.graphics.Brush.linearGradient(
                            listOf(SabqTheme.colors.primaryStart, SabqTheme.colors.primaryEnd),
                        ),
                    ),
            )
            // Inner surface disc (63dp) — punches a hole through the
            // gradient so only the 2.5dp ring at the edge stays brand.
            Box(
                modifier = Modifier
                    .size(63.dp)
                    .clip(CircleShape)
                    .background(SabqTheme.colors.surface),
                contentAlignment = Alignment.Center,
            ) {
                // 60dp image — iOS exact. Sits inside the 63dp surface
                // disc with 1.5dp of surface visible around it.
                if (!story.imageUrl.isNullOrBlank()) {
                    coil.compose.SubcomposeAsyncImage(
                        model = story.imageUrl,
                        contentDescription = story.title,
                        contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                        modifier = Modifier
                            .size(60.dp)
                            .clip(CircleShape),
                        loading = { StoryPlaceholder() },
                        error = { StoryPlaceholder() },
                    )
                } else {
                    StoryPlaceholder()
                }
            }
        }
        Text(
            text = story.title,
            style = SabqTheme.typography.metaSmall.copy(
                fontSize = 11.sp,
                fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold,
                color = SabqTheme.colors.ink,
            ),
            maxLines = 1,
            modifier = Modifier.width(72.dp),
            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        )
    }
}

@Composable
private fun StoryPlaceholder() {
    Box(
        modifier = Modifier
            .size(60.dp)
            .clip(CircleShape)
            .background(
                androidx.compose.ui.graphics.Brush.linearGradient(
                    listOf(
                        SabqTheme.colors.primaryEnd.copy(alpha = 0.15f),
                        SabqTheme.colors.primaryStart.copy(alpha = 0.05f),
                    ),
                ),
            ),
        contentAlignment = Alignment.Center,
    ) {
        androidx.compose.material3.Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowForward,
            contentDescription = null,
            tint = SabqTheme.colors.primaryEnd.copy(alpha = 0.5f),
            modifier = Modifier.size(22.dp),
        )
    }
}

// MARK: - Calendar today card

@Composable
private fun CalendarTodayCard(
    events: List<com.sabq.smart.data.CalendarEvent>,
    onSeeAllClick: () -> Unit = {},
) {
    val gold = SabqTheme.colors.gold
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(modifier = Modifier.weight(1f)) {
                SectionRow(title = "أحداث اليوم القادمة", icon = Icons.Filled.CalendarMonth, tint = gold)
            }
            Row(
                modifier = Modifier.clickable { onSeeAllClick() },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = "الكل",
                    style = SabqTheme.typography.metaSmall.copy(
                        fontSize = 12.sp,
                        fontWeight = androidx.compose.ui.text.font.FontWeight.Black,
                        color = gold,
                    ),
                )
                androidx.compose.material3.Icon(
                    imageVector = Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = null,
                    tint = gold,
                    modifier = Modifier.size(11.dp),
                )
            }
        }
        val shape = androidx.compose.foundation.shape.RoundedCornerShape(SabqTheme.dimens.tileRadius)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(shape)
                .background(SabqTheme.colors.surface, shape)
                .border(width = 0.5.dp, color = gold.copy(alpha = 0.18f), shape = shape)
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            events.forEach { event ->
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .width(3.dp)
                            .height(28.dp)
                            .clip(androidx.compose.foundation.shape.RoundedCornerShape(3.dp))
                            .background(gold),
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = event.title,
                            style = SabqTheme.typography.cardTitle.copy(
                                fontSize = 13.sp,
                                fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                                color = SabqTheme.colors.ink,
                            ),
                            maxLines = 1,
                        )
                        if ((event.importance ?: 0) >= 4) {
                            Text(
                                text = "حدث بارز",
                                style = SabqTheme.typography.metaSmall.copy(
                                    fontSize = 10.sp,
                                    fontWeight = androidx.compose.ui.text.font.FontWeight.Medium,
                                    color = SabqTheme.colors.tertiaryInk,
                                ),
                            )
                        }
                    }
                }
            }
        }
    }
}

// MARK: - Audio newsletter card

@Composable
private fun AudioNewsletterCard(
    newsletter: com.sabq.smart.data.AudioNewsletter,
    onClick: () -> Unit,
) {
    // شريط مدمج على سطح الرئيسية الأبيض — نظير compactLegacyNewsletterTopBar في iOS.
    val coral = SabqTheme.colors.primaryEnd
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val shape = androidx.compose.foundation.shape.RoundedCornerShape(SabqTheme.dimens.tileRadius)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .sabqNewsSurface(shape)
                .background(SabqTheme.colors.surface, shape)
                .clickable { onClick() }
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .clip(androidx.compose.foundation.shape.RoundedCornerShape(8.dp))
                    .background(SabqTheme.colors.softFill),
                contentAlignment = Alignment.Center,
            ) {
                androidx.compose.material3.Icon(
                    imageVector = Icons.Filled.GraphicEq,
                    contentDescription = null,
                    tint = coral,
                    modifier = Modifier.size(20.dp),
                )
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = newsletter.title,
                    style = SabqTheme.typography.compactCardTitle,
                    color = SabqTheme.colors.ink,
                    maxLines = 2,
                )
                newsletter.durationSeconds?.let { sec ->
                    Text(
                        text = "${sec / 60} دقيقة استماع",
                        style = SabqTheme.typography.metaSmall.copy(
                            fontSize = 11.sp,
                            fontWeight = androidx.compose.ui.text.font.FontWeight.Medium,
                            color = SabqTheme.colors.tertiaryInk,
                        ),
                    )
                }
            }
            androidx.compose.material3.Icon(
                imageVector = Icons.Filled.PlayCircleFilled,
                contentDescription = "تشغيل",
                tint = coral,
                modifier = Modifier.size(28.dp),
            )
        }
    }
}

@Composable
private fun SectionRow(title: String, icon: androidx.compose.ui.graphics.vector.ImageVector, tint: Color) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            modifier = Modifier
                .size(26.dp)
                .clip(CircleShape)
                .background(tint.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center,
        ) {
            androidx.compose.material3.Icon(
                imageVector = icon,
                contentDescription = null,
                tint = tint,
                modifier = Modifier.size(12.dp),
            )
        }
        Text(
            text = title,
            style = SabqTheme.typography.cardTitle.copy(
                fontSize = 16.sp,
                fontWeight = androidx.compose.ui.text.font.FontWeight.Black,
                color = SabqTheme.colors.ink,
            ),
        )
    }
}

/**
 * "آخر الأخبار" block header — newspaper icon + title + subtitle.
 * Ports iOS HomeFeedView.swift:834-848 (SectionHeader). Mirrors the
 * TrendingPreviewBlock header layout so all home blocks share the same
 * 19/bold title + 11/medium subtitle rhythm.
 */
@Composable
private fun LatestNewsHeader() {
    val accent = SabqTheme.colors.primaryEnd
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            imageVector = Icons.Filled.Newspaper,
            contentDescription = null,
            tint = accent,
            modifier = Modifier
                .padding(top = 2.dp)
                .size(16.dp),
        )
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                text = "آخر الأخبار",
                style = SabqTheme.typography.cardTitle.copy(
                    fontSize = 17.sp,
                    fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                    color = SabqTheme.colors.ink,
                ),
            )
            Text(
                text = "تابع أحدث الأخبار المحلية والعالمية",
                style = SabqTheme.typography.metaSmall.copy(
                    fontSize = 11.sp,
                    fontWeight = androidx.compose.ui.text.font.FontWeight.Medium,
                    color = SabqTheme.colors.tertiaryInk,
                ),
            )
        }
    }
}

/**
 * "تحميل المزيد" — explicit pagination trigger replacing the previous
 * scroll-end auto-loader. Ports iOS HomeFeedView.swift:863-879 button
 * behavior: shows a spinner while loading, hidden once `hasMore` is
 * false (handled by the caller).
 */
@Composable
private fun LoadMoreButton(isLoading: Boolean, onClick: () -> Unit) {
    val accent = SabqTheme.colors.primaryEnd
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(androidx.compose.foundation.shape.RoundedCornerShape(12.dp))
            .clickable(enabled = !isLoading) { onClick() }
            .padding(vertical = 12.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (isLoading) {
            CircularProgressIndicator(
                color = accent,
                strokeWidth = 2.dp,
                modifier = Modifier.size(18.dp),
            )
        } else {
            Text(
                text = "تحميل المزيد",
                style = SabqTheme.typography.cardTitle.copy(
                    fontSize = 14.sp,
                    fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold,
                    color = accent,
                ),
            )
        }
    }
}

@Suppress("unused")
private val _markers = listOf<Any>(Color.Transparent)


/** عنصر قسم بفجوة سفلية موحّدة — بديل spacedBy العام الذي كان يفصل
 *  صفوف «آخر الأخبار» الكسولة عن بعضها. */
private fun androidx.compose.foundation.lazy.LazyListScope.sectionItem(
    key: Any? = null,
    contentType: Any? = null,
    content: @androidx.compose.runtime.Composable () -> Unit,
) {
    item(key = key, contentType = contentType) {
        // الشرائط التي تختفي ذاتيًا (البطولات/الاقتصاد) ترسم صفرًا؛ لا نحجز
        // لها فجوة وإلا تراكمت الفراغات تحت بطاقة الاقتصاد (نظير iOS #1644).
        val gap = SabqTheme.dimens.sectionGap
        Box(
            Modifier.layout { measurable, constraints ->
                val placeable = measurable.measure(constraints)
                if (placeable.height == 0) {
                    layout(placeable.width, 0) {}
                } else {
                    val extra = gap.roundToPx()
                    layout(placeable.width, placeable.height + extra) { placeable.placeRelative(0, 0) }
                }
            },
        ) { content() }
    }
}


/** قاعدة تصغير الشعار بعتبتين — نظير `HomeHeaderCompact` في iOS (نقل الويب #1600). */
object HomeHeaderCompact {
    fun next(current: Boolean, y: Float): Boolean = when {
        y > 72f -> true
        y <= 16f -> false
        else -> current
    }
}

/**
 * قائمة أخبار على سطح أبيض واحد بفواصل رفيعة — iOS `HomeSectionCard` + صفوف
 * `CompactArticleRow(thumbnailFirst:)` مع فواصل الفترة (`LatestPeriodDivider`).
 */
private fun androidx.compose.foundation.lazy.LazyListScope.latestBlock(
    key: String,
    title: String,
    rows: List<Article>,
    dividers: List<String?>,
    bookmarkedIds: Set<String>,
    onBookmark: (String) -> Unit,
    onArticleClick: (Article) -> Unit,
    onReels: (() -> Unit)? = null,
) {
    if (rows.isEmpty()) return
    item(key = "$key-header", contentType = "header") {
        HomeSectionHeader(
            title = title,
            modifier = Modifier.padding(top = 16.dp, bottom = 8.dp),
            link = if (onReels != null) ({ ReelsChip(onClick = onReels) }) else null,
        )
    }
    itemsIndexed(
        items = rows,
        key = { _, article -> "$key-${article.id}" },
        contentType = { _, _ -> "latest-row" },
    ) { index, article ->
        LatestSurfaceSlice(isFirst = index == 0, isLast = index == rows.lastIndex) {
            val label = dividers.getOrNull(index)
            if (label != null) {
                LatestPeriodDivider(label = label, isFirst = index == 0)
            } else if (index > 0) {
                SabqRowDivider()
            }
            CompactArticleRow(
                article = article,
                isBookmarked = article.bookmarkKey in bookmarkedIds,
                onBookmark = { onBookmark(article.bookmarkKey) },
                onClick = { onArticleClick(article) },
                thumbnailFirst = true,
                plainTags = true,
            )
        }
    }
}

/** فاصل الفترة داخل «بقية الأخبار» — iOS `LatestPeriodDivider`. */
@Composable
private fun LatestPeriodDivider(label: String, isFirst: Boolean) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = if (isFirst) 16.dp else 12.dp, bottom = 4.dp)
            .semantics { heading() },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = label,
            style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold),
            color = SabqTheme.colors.secondaryInk,
            maxLines = 1,
        )
        Box(Modifier.weight(1f).height(1.dp).background(SabqTheme.colors.separator))
    }
}

/** زر «Reels» بجانب «آخر الأخبار» — iOS home.newsReels. */
@Composable
private fun ReelsChip(onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .heightIn(min = 44.dp)
            .clip(RoundedCornerShape(50))
            .clickable(onClickLabel = "Reels، تصفّح آخر الأخبار بالصور", onClick = onClick)
            .padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Icon(
            imageVector = Icons.Filled.PlayCircleFilled,
            contentDescription = null,
            tint = SabqTheme.colors.primaryEnd,
            modifier = Modifier.size(16.dp),
        )
        Text("Reels", style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold), color = SabqTheme.colors.primaryEnd)
    }
}
