package com.sabq.smart.feature.home

import com.sabq.smart.data.readerErrorMessage
import androidx.compose.runtime.Immutable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.sabq.smart.data.Article
import com.sabq.smart.data.ArticleRepository
import com.sabq.smart.data.AudioNewsletter
import com.sabq.smart.data.BookmarksStore
import com.sabq.smart.data.BreakingTickerHeadline
import com.sabq.smart.data.CalendarEvent
import com.sabq.smart.data.HajjBlock
import com.sabq.smart.data.HomeExtrasRepository
import com.sabq.smart.data.InsightsRepository
import com.sabq.smart.data.LoyaltyRepository
import com.sabq.smart.data.LoyaltySummary
import com.sabq.smart.data.MuqTopic
import com.sabq.smart.data.MuqtarabRepository
import com.sabq.smart.data.Section
import com.sabq.smart.data.Story
import com.sabq.smart.data.TodayInsights
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

sealed interface HomeFeedUiState {
    data object Loading : HomeFeedUiState
    data class Error(val message: String) : HomeFeedUiState
    @Immutable
    data class Loaded(
        val sections: List<Section>,
        val featured: List<Article>,
        val articles: List<Article>,
        val selectedSlug: String?,    // null = "الكل"
        val currentPage: Int,
        val hasMore: Boolean,
        val isRefreshing: Boolean = false,
        val isLoadingMore: Boolean = false,
        val bookmarkedIds: Set<String> = emptySet(),
        /** Top breaking-news headline — shown as a single coral pill
         *  between the greeting and the featured carousel. Fallback
         *  when [breakingTicker] is empty. */
        val breaking: Article? = null,
        /** Dashboard-curated breaking ticker headlines. When non-empty
         *  the rotating [BreakingTickerBar] takes precedence over the
         *  single [breaking] pill — mirrors iOS HomeFeedView.swift:157. */
        val breakingTicker: List<BreakingTickerHeadline> = emptyList(),
        /** Top opinion articles (max 5). Rendered as a horizontal
         *  rail under the opinionsPreview section. */
        val opinions: List<Article> = emptyList(),
        /** Top trending articles (max 3). Rendered as a ranked list
         *  inside a SurfaceCard. */
        val trending: List<Article> = emptyList(),
        /** Featured story rails (circular bubbles). */
        val stories: List<Story> = emptyList(),
        /** Today's upcoming calendar events (max 3 shown). */
        val calendar: List<CalendarEvent> = emptyList(),
        /** Latest audio newsletter — surfaced as a play card. */
        val audioNewsletter: AudioNewsletter? = null,
        /** Personal-journey insights for the signed-in member. Null
         *  before the fetch completes OR for signed-out viewers. */
        val journeyInsights: TodayInsights? = null,
        /** Loyalty summary — used to render the LoyaltyStripView and
         *  the "نقاط الولاء" metric cell. Null before fetch / signed
         *  out. */
        val loyaltySummary: LoyaltySummary? = null,
        /** Seasonal Hajj block. Null when the backend hides it (out
         *  of season / no articles) — Home then renders nothing in
         *  this slot. */
        val hajjBlock: HajjBlock? = null,
        /** Featured «مُقترب» topics — rendered as a horizontal strip
         *  with an "الكل" link to the Muqtarab landing. Empty hides
         *  the whole block. */
        val muqtarabTopics: List<MuqTopic> = emptyList(),
        /** لقطة «الاقتصاد الحي» — بطاقة الرقم الواحد بعد الهيرو؛ null تخفيها. */
        val economySnapshot: com.sabq.smart.feature.economy.EconomySnapshot? = null,
        /** كم خبرًا من [articles] معروض في «آخر الأخبار» (iOS displayedCount):
         *  25 أولًا ثم 15 مع كل «تحميل المزيد». الباقي مخزّن محليًا. */
        val latestDisplayed: Int = HomeLatestLayout.INITIAL_COUNT,
        /** إزاحة الصفحة التالية من الخادم لقائمة «الكل». */
        val nextOffset: Int = 0,
        /** هل بقي عند الخادم أخبار بعد [nextOffset]. */
        val apiHasMore: Boolean = true,
    ) : HomeFeedUiState {
        /** الأخبار المعروضة في «آخر الأخبار». مع قسم مختار تُعرض القائمة كلها كما كانت. */
        val visibleLatest: List<Article>
            get() = if (selectedSlug == null) articles.take(latestDisplayed) else articles
    }
}

@HiltViewModel
class HomeFeedViewModel @Inject constructor(
    private val repo: ArticleRepository,
    private val extrasRepo: HomeExtrasRepository,
    private val bookmarks: BookmarksStore,
    private val insightsRepo: InsightsRepository,
    private val loyaltyRepo: LoyaltyRepository,
    private val muqtarabRepo: MuqtarabRepository,
    private val economyRepo: com.sabq.smart.feature.economy.EconomyRepository,
) : ViewModel() {

    private companion object {
        /** 25 للعرض + هامش للهيرو والعاجل (iOS NewsService.homepageNewsLimit = 30). */
        const val FIRST_FETCH = 30
    }

    private val _state = MutableStateFlow<HomeFeedUiState>(HomeFeedUiState.Loading)
    val state: StateFlow<HomeFeedUiState> = _state.asStateFlow()

    init {
        initialLoad()
        // Mirror persisted bookmark IDs into the Loaded state so the
        // home feed's bookmark icons stay in sync with the Bookmarks
        // tab + survive process death.
        viewModelScope.launch {
            bookmarks.ids.collectLatest { ids ->
                _state.update { c ->
                    if (c is HomeFeedUiState.Loaded) c.copy(bookmarkedIds = ids) else c
                }
            }
        }
    }

    private var livePollJob: kotlinx.coroutines.Job? = null
    private var lastServerUpdate: Double? = null

    /**
     * iOS parity (HomeFeedView.swift ~L299): while Home is on screen,
     * poll `/api/cache-invalidation/check` every 30s and refresh quietly
     * only when the server marker moves. Every second tick (60s) also
     * refreshes the extras (breaking ticker, audio bulletin) even if the
     * marker did not move, like the iOS hero/ticker check.
     */
    fun startLiveUpdates() {
        if (livePollJob?.isActive == true) return
        livePollJob = viewModelScope.launch {
            var tick = 0
            while (true) {
                kotlinx.coroutines.delay(30_000)
                tick++
                val marker = repo.lastServerUpdate() ?: continue
                val previous = lastServerUpdate
                lastServerUpdate = marker
                if (previous != null && marker != previous) {
                    refresh(silent = true)
                } else if (tick % 2 == 0) {
                    loadExtras()
                }
            }
        }
    }

    fun stopLiveUpdates() {
        livePollJob?.cancel()
        livePollJob = null
    }

    fun refresh(silent: Boolean = false) {
        val current = _state.value
        // بعد فشل التحميل الأول لا توجد حالة Loaded يحدّثها التحديث العادي،
        // فكان زر «إعادة المحاولة» لا يفعل شيئًا: نعيد التحميل الأول كاملًا.
        if (current !is HomeFeedUiState.Loaded) {
            if (current !is HomeFeedUiState.Loading) initialLoad()
            return
        }
        val slug = if (current is HomeFeedUiState.Loaded) current.selectedSlug else null
        viewModelScope.launch {
            if (!silent) _state.update { c ->
                if (c is HomeFeedUiState.Loaded) c.copy(isRefreshing = true) else c
            }
            runCatching {
                val featuredJob = async { repo.getArticles(page = 1, limit = 5, featuredOnly = true) }
                val articlesJob = async {
                    if (slug == null) repo.getArticlesAt(offset = 0, limit = FIRST_FETCH)
                    else repo.getArticles(page = 1, section = slug)
                }
                Pair(featuredJob.await(), articlesJob.await())
            }
                .onSuccess { (featured, articles) ->
                    _state.update { c ->
                        if (c !is HomeFeedUiState.Loaded) return@update c
                        val latest = HomeHero.latestExcludingShown(articles.items, featured.items)
                        c.copy(
                            featured = HomeHero.shown(featured.items),
                            articles = latest,
                            selectedSlug = slug,
                            currentPage = articles.page,
                            latestDisplayed = HomeLatestLayout.INITIAL_COUNT,
                            nextOffset = articles.items.size,
                            apiHasMore = articles.hasMore,
                            hasMore = if (slug == null) latest.size > HomeLatestLayout.INITIAL_COUNT || articles.hasMore else articles.hasMore,
                            isRefreshing = false,
                        )
                    }
                    loadExtras()
                }
                .onFailure {
                    _state.update { c ->
                        if (c is HomeFeedUiState.Loaded) c.copy(isRefreshing = false) else c
                    }
                }
        }
    }

    fun selectSection(slug: String?) {
        val current = _state.value
        if (current is HomeFeedUiState.Loaded && current.selectedSlug == slug) return
        loadFeed(slug = slug, page = 1, append = false)
    }

    fun loadMore() {
        val current = _state.value
        if (current !is HomeFeedUiState.Loaded) return
        if (!current.hasMore || current.isLoadingMore) return
        if (current.selectedSlug != null) {
            loadFeed(slug = current.selectedSlug, page = current.currentPage + 1, append = true)
            return
        }
        // iOS ArticlesStore.loadMore: كل ضغطة تضيف صفحة كاملة (15). إن قلّ المخزّن
        // المحلي عن صفحة نطلب من الخادم أولًا بدل إظهار البقية القليلة ثم التوقف.
        val buffered = current.articles.size - current.latestDisplayed
        if (buffered >= HomeLatestLayout.PAGE_SIZE || (buffered > 0 && !current.apiHasMore)) {
            _state.update { c -> if (c is HomeFeedUiState.Loaded) c.showNextPage() else c }
            return
        }
        viewModelScope.launch {
            _state.update { c -> if (c is HomeFeedUiState.Loaded) c.copy(isLoadingMore = true) else c }
            runCatching { repo.getArticlesAt(offset = current.nextOffset, limit = FIRST_FETCH) }
                .onSuccess { page ->
                    _state.update { c ->
                        if (c !is HomeFeedUiState.Loaded) return@update c
                        val existing = (c.articles.map { it.id } + c.featured.map { it.id }).toHashSet()
                        c.copy(
                            articles = c.articles + page.items.filter { it.id !in existing },
                            nextOffset = c.nextOffset + page.items.size,
                            apiHasMore = page.hasMore && page.items.isNotEmpty(),
                            isLoadingMore = false,
                        ).showNextPage()
                    }
                }
                .onFailure {
                    _state.update { c -> if (c is HomeFeedUiState.Loaded) c.copy(isLoadingMore = false) else c }
                }
        }
    }

    private fun HomeFeedUiState.Loaded.showNextPage(): HomeFeedUiState.Loaded {
        val displayed = minOf(latestDisplayed + HomeLatestLayout.PAGE_SIZE, articles.size)
        return copy(latestDisplayed = displayed, hasMore = displayed < articles.size || apiHasMore)
    }

    fun toggleBookmark(id: String) {
        viewModelScope.launch { bookmarks.toggle(id) }
        // Optimistic local flip — the persistent flow will re-emit the
        // canonical set in the next tick and re-update state.
        _state.update { c ->
            if (c is HomeFeedUiState.Loaded) {
                val ids = if (id in c.bookmarkedIds) c.bookmarkedIds - id else c.bookmarkedIds + id
                c.copy(bookmarkedIds = ids)
            } else c
        }
    }

    private fun initialLoad() {
        viewModelScope.launch {
            _state.value = HomeFeedUiState.Loading
            runCatching {
                coroutineScope {
                    val featuredJob = async { repo.getArticles(page = 1, limit = 5, featuredOnly = true) }
                    val articlesJob = async { repo.getArticlesAt(offset = 0, limit = FIRST_FETCH) }
                    val sectionsJob = async { repo.getSections() }
                    Triple(featuredJob.await(), articlesJob.await(), sectionsJob.await())
                }
            }
                .onSuccess { (featured, articles, sections) ->
                    val latest = HomeHero.latestExcludingShown(articles.items, featured.items)
                    _state.value = HomeFeedUiState.Loaded(
                        sections = sections.take(10),
                        featured = HomeHero.shown(featured.items),
                        articles = latest,
                        selectedSlug = null,
                        currentPage = articles.page,
                        hasMore = latest.size > HomeLatestLayout.INITIAL_COUNT || articles.hasMore,
                        latestDisplayed = HomeLatestLayout.INITIAL_COUNT,
                        nextOffset = articles.items.size,
                        apiHasMore = articles.hasMore,
                    )
                    // Side-fetches: best-effort, populate post-render.
                    loadExtras()
                }
                .onFailure { e ->
                    _state.value = HomeFeedUiState.Error(
                        message = readerErrorMessage(e, "تعذّر تحميل الأخبار. حاول مرة أخرى."),
                    )
                }
        }
    }

    /** Fetch the secondary Home blocks (breaking pill, opinions rail,
     *  trending top-3, plus the auth-gated personal-journey insights +
     *  loyalty summary). Each call is best-effort — failures keep the
     *  section empty rather than crash the screen. */
    private fun loadExtras() {
        viewModelScope.launch {
            val breakingJob = async { runCatching { repo.getBreaking() }.getOrDefault(emptyList()) }
            // بار العاجل من لوحة التحكم — الخادم يرجع `null` حرفيًا عند عدم
            // وجود موضوع نشط ففشلُ الترميز هنا يعني «لا شريط» (سقوط للبطاقة).
            val tickerJob = async { runCatching { extrasRepo.getBreakingTicker() }.getOrDefault(emptyList()) }
            val opinionsJob = async { runCatching { repo.getOpinions(page = 1, limit = 8) }.getOrNull()?.items ?: emptyList() }
            val trendingJob = async { runCatching { repo.getTrending() }.getOrDefault(emptyList()) }
            val storiesJob = async { runCatching { extrasRepo.getStories() }.getOrDefault(emptyList()) }
            val calendarJob = async { runCatching { extrasRepo.getCalendarUpcoming() }.getOrDefault(emptyList()) }
            val audioJob = async { runCatching { extrasRepo.getLatestAudioNewsletter() }.getOrNull() }
            val hajjJob = async { runCatching { extrasRepo.getHajjBlock() }.getOrNull() }
            val muqtarabJob = async { runCatching { muqtarabRepo.getFeaturedTopics(limit = 6) }.getOrDefault(emptyList()) }
            // الاقتصاد الحي: إيقاع الرئيسية 5 دقائق؛ الفشل صامت (البطاقة تختفي).
            val economyJob = async { runCatching { economyRepo.loadSnapshotIfNeeded(300_000) }.getOrNull() }
            // Auth-required side-fetches. Anonymous users will 401 here;
            // we swallow that and the personal-journey block stays
            // hidden because [journeyInsights] remains null.
            val insightsJob = async { runCatching { insightsRepo.getToday() }.getOrNull() }
            val loyaltyJob = async { runCatching { loyaltyRepo.getSummary() }.getOrNull() }
            // Sync bookmarks with the server (two-way merge). Best-effort
            // — failure keeps local state. Fires on every home load so a
            // reinstall or cross-platform session picks up server state.
            async { runCatching { bookmarks.syncFromServer() } }

            val breaking = breakingJob.await().firstOrNull()
            val breakingTicker = tickerJob.await()
            val opinions = opinionsJob.await()
            val trending = trendingJob.await().take(3)
            val stories = storiesJob.await()
            val calendar = calendarJob.await().take(3)
            val audioNewsletter = audioJob.await()
            val hajjBlock = hajjJob.await()
            val muqtarabTopics = muqtarabJob.await()
            val economySnapshot = economyJob.await()
            val insights = insightsJob.await()
            val loyalty = loyaltyJob.await()

            _state.update { c ->
                if (c is HomeFeedUiState.Loaded) {
                    c.copy(
                        breaking = breaking,
                        breakingTicker = breakingTicker,
                        opinions = opinions,
                        trending = trending,
                        stories = stories,
                        calendar = calendar,
                        audioNewsletter = audioNewsletter,
                        hajjBlock = hajjBlock,
                        muqtarabTopics = muqtarabTopics,
                        economySnapshot = economySnapshot,
                        journeyInsights = insights,
                        loyaltySummary = loyalty,
                    )
                } else c
            }
        }
    }

    private fun loadFeed(slug: String?, page: Int, append: Boolean) {
        viewModelScope.launch {
            // Flip the right indicator (refresh vs. load-more) without
            // dropping currently-loaded content.
            _state.update { c ->
                if (c is HomeFeedUiState.Loaded) {
                    if (append) c.copy(isLoadingMore = true)
                    else c.copy(isRefreshing = true)
                } else c
            }

            runCatching { repo.getArticles(page = page, section = slug) }
                .onSuccess { page2 ->
                    _state.update { c ->
                        if (c !is HomeFeedUiState.Loaded) return@update c
                        val newArticles = if (append) {
                            val existingIds = c.articles.map { it.id }.toHashSet()
                            c.articles + page2.items.filter { it.id !in existingIds }
                        } else page2.items
                        c.copy(
                            articles = newArticles,
                            selectedSlug = slug,
                            currentPage = page2.page,
                            latestDisplayed = if (append) c.latestDisplayed else HomeLatestLayout.INITIAL_COUNT,
                            nextOffset = if (append) c.nextOffset else page2.items.size,
                            apiHasMore = page2.hasMore,
                            hasMore = page2.hasMore,
                            isRefreshing = false,
                            isLoadingMore = false,
                        )
                    }
                }
                .onFailure {
                    _state.update { c ->
                        if (c is HomeFeedUiState.Loaded)
                            c.copy(isRefreshing = false, isLoadingMore = false)
                        else c
                    }
                }
        }
    }
}
