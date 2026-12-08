package com.sabq.smart.feature.search

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.NorthEast
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.sabq.smart.data.Article
import com.sabq.smart.feature.explore.RecentSearchesViewModel
import com.sabq.smart.feature.explore.SearchUiState
import com.sabq.smart.feature.explore.SearchViewModel
import com.sabq.smart.ui.components.CompactArticleRow
import com.sabq.smart.ui.components.CompactScreenHeader
import com.sabq.smart.ui.components.EmptyStateView
import com.sabq.smart.ui.components.SabqSearchBar
import com.sabq.smart.ui.components.SurfaceCard
import com.sabq.smart.ui.components.sabqNewsSurface
import com.sabq.smart.ui.theme.SabqTheme

/**
 * "البحث" — dedicated search screen ported from iOS `SearchView`
 * (`Screens/SearchView.swift`). Reuses the same `SearchViewModel` and
 * `RecentSearchesViewModel` Explore depends on; the difference vs.
 * Explore is the framing — Explore opens with a categories grid and
 * uses search as a secondary mode, whereas SearchScreen opens with
 * the search bar focused and the idle content is just
 * recent-searches + trending tags. iOS ships both as separate tabs
 * (SearchView.swift:33–66).
 *
 * Layout (top → bottom):
 *   1. Back chevron top bar.
 *   2. CompactScreenHeader ("البحث" + "ابحث في آلاف الأخبار المحلية…")
 *   3. SabqSearchBar.
 *   4. Idle (no query): trending tags FlowRow + recent searches list.
 *   5. Searching: spinner.
 *   6. Results: count chip + CompactArticleRow list inside a SurfaceCard.
 *   7. Empty / error: shared EmptyStateView / ErrorStateView.
 */
@Composable
fun SearchScreen(
    onBack: () -> Unit,
    onArticleClick: (Article) -> Unit,
    onTagClick: (String) -> Unit,
    searchViewModel: SearchViewModel = hiltViewModel(),
    recentViewModel: RecentSearchesViewModel = hiltViewModel(),
    exploreViewModel: com.sabq.smart.feature.explore.ExploreViewModel = hiltViewModel(),
) {
    val apiTrending by exploreViewModel.trendingKeywords.collectAsStateWithLifecycle()
    // iOS NewsService.fetchTrending: الكلمات الرائجة من الخادم، وإلا قائمة ثابتة.
    val trendingTags = apiTrending.ifEmpty { DefaultTrendingTags }
    // iOS suggestedTopics: ما بعد أول 5 رائجة (حتى 10)، وإلا قائمة المواضيع الثابتة.
    val suggestedTopics = if (apiTrending.isNotEmpty()) {
        apiTrending.drop(5).take(10).ifEmpty { DefaultSuggestedTopics }
    } else {
        DefaultSuggestedTopics
    }
    val query by searchViewModel.query.collectAsStateWithLifecycle()
    val state by searchViewModel.state.collectAsStateWithLifecycle()
    val recents by recentViewModel.items.collectAsStateWithLifecycle()
    val hasQuery = query.trim().length >= 2

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SabqTheme.colors.background),
    ) {
        SearchTopBar(onBack = onBack)

        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = SabqTheme.dimens.screenPaddingH,
                end = SabqTheme.dimens.screenPaddingH,
                top = 18.dp,
                bottom = SabqTheme.dimens.tabBarSafeArea,
            ),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            item {
                CompactScreenHeader(
                    title = "البحث",
                    subtitle = "ابحث في آلاف الأخبار المحلية والعالمية",
                )
            }

            item {
                SabqSearchBar(
                    value = query,
                    onValueChange = { searchViewModel.setQuery(it) },
                )
            }

            if (!hasQuery) {
                // ترتيب iOS SearchView: الأخيرة ← الأكثر بحثاً (1–5) ← مواضيع مقترحة.
                if (recents.isNotEmpty()) {
                    item {
                        RecentSearchesBlock(
                            recents = recents,
                            onPickRecent = { searchViewModel.setQuery(it) },
                            onClear = { recentViewModel.clear() },
                        )
                    }
                }
                if (trendingTags.isNotEmpty()) {
                    item {
                        TrendingRankBlock(
                            keywords = trendingTags.take(5),
                            onPick = { searchViewModel.setQuery(it) },
                        )
                    }
                }
                item {
                    SuggestedTopicsBlock(
                        topics = suggestedTopics,
                        onPick = { searchViewModel.setQuery(it) },
                    )
                }
            } else {
                item {
                    SearchResultsBlock(
                        state = state,
                        onArticleClick = { article ->
                            recentViewModel.add(query.trim())
                            onArticleClick(article)
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun SearchTopBar(onBack: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .statusBarsPadding()
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(SabqTheme.colors.surface.copy(alpha = 0.92f))
                .clickable { onBack() },
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ArrowForward,
                contentDescription = "رجوع",
                tint = SabqTheme.colors.ink,
                modifier = Modifier.size(18.dp),
            )
        }
    }
}

/** iOS DiscoverySectionHeading: شريط أزرق قصير + عنوان + سطر فرعي. */
@Composable
private fun DiscoveryHeading(title: String, subtitle: String?, modifier: Modifier = Modifier) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(
                Modifier
                    .size(width = 4.dp, height = 18.dp)
                    .clip(CircleShape)
                    .background(SabqTheme.colors.primaryEnd),
            )
            Text(text = title, style = SabqTheme.typography.sectionHeader, color = SabqTheme.colors.ink)
        }
        if (subtitle != null) {
            Text(text = subtitle, style = SabqTheme.typography.meta, color = SabqTheme.colors.tertiaryInk)
        }
    }
}

/** سطح أبيض واحد بفواصل رفيعة — نفس سطح نتائج البحث (sabqNewsSurface في iOS). */
@Composable
private fun RowsSurface(content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(SabqTheme.dimens.cardRadius)
    Column(
        Modifier
            .fillMaxWidth()
            .sabqNewsSurface(shape)
            .background(SabqTheme.colors.surface, shape)
            .padding(horizontal = 12.dp),
    ) { content() }
}

/** iOS queryRow: أيقونة هادئة، النص، وسهم «املأ البحث». */
@Composable
private fun QueryRow(text: String, onClick: () -> Unit, leading: @Composable () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 44.dp)
            .clickable(onClick = onClick)
            .padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        leading()
        Text(
            text = text,
            style = SabqTheme.typography.excerpt,
            color = SabqTheme.colors.ink,
            modifier = Modifier.weight(1f),
        )
        Icon(
            imageVector = Icons.Filled.NorthEast,
            contentDescription = null,
            tint = SabqTheme.colors.tertiaryInk,
            modifier = Modifier.size(14.dp),
        )
    }
}

@Composable
private fun RecentSearchesBlock(
    recents: List<String>,
    onPickRecent: (String) -> Unit,
    onClear: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            DiscoveryHeading(
                title = "عمليات البحث الأخيرة",
                subtitle = "اضغط للبحث مجدداً",
                modifier = Modifier.weight(1f),
            )
            Text(
                text = "مسح",
                style = SabqTheme.typography.meta,
                color = SabqTheme.colors.tertiaryInk,
                modifier = Modifier
                    .clip(CircleShape)
                    .clickable(onClick = onClear)
                    .padding(horizontal = 8.dp, vertical = 4.dp),
            )
        }
        RowsSurface {
            recents.take(10).forEachIndexed { index, recent ->
                if (index > 0) com.sabq.smart.ui.components.SabqRowDivider()
                QueryRow(text = recent, onClick = { onPickRecent(recent) }) {
                    Icon(
                        imageVector = Icons.Filled.Search,
                        contentDescription = null,
                        tint = SabqTheme.colors.tertiaryInk,
                        modifier = Modifier.size(16.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun TrendingRankBlock(keywords: List<String>, onPick: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        DiscoveryHeading(title = "الأكثر بحثاً", subtitle = "المواضيع الرائجة الآن")
        RowsSurface {
            keywords.forEachIndexed { index, keyword ->
                if (index > 0) com.sabq.smart.ui.components.SabqRowDivider()
                QueryRow(text = keyword, onClick = { onPick(keyword) }) {
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .clip(RoundedCornerShape(8.dp))
                            .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.08f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = "${index + 1}",
                            style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold),
                            color = SabqTheme.colors.primaryEnd,
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SuggestedTopicsBlock(topics: List<String>, onPick: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        DiscoveryHeading(title = "مواضيع مقترحة", subtitle = "استكشف مواضيع متنوعة")
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            topics.forEach { topic ->
                Row(
                    modifier = Modifier
                        .heightIn(min = 36.dp)
                        .clip(CircleShape)
                        .background(SabqTheme.colors.chipFill, CircleShape)
                        .clickable { onPick(topic) }
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Icon(
                        imageVector = Icons.Filled.Add,
                        contentDescription = null,
                        tint = SabqTheme.colors.secondaryInk,
                        modifier = Modifier.size(12.dp),
                    )
                    Text(text = topic, style = SabqTheme.typography.chipLabel, color = SabqTheme.colors.ink)
                }
            }
        }
    }
}

@Composable
private fun SearchResultsBlock(
    state: SearchUiState,
    onArticleClick: (Article) -> Unit,
) {
    when (state) {
        SearchUiState.Idle -> {
            // Caller filters out hasQuery=false; if we land here while
            // hasQuery=true the VM hasn't yet emitted Searching — show
            // a brief hint while the debounce window settles.
            Box(
                modifier = Modifier.fillMaxWidth().padding(top = 32.dp),
                contentAlignment = Alignment.TopCenter,
            ) {
                Text(
                    text = "اكتب كلمتين على الأقل لبدء البحث",
                    fontSize = 13.sp,
                    color = SabqTheme.colors.tertiaryInk,
                )
            }
        }
        is SearchUiState.Searching -> Box(
            modifier = Modifier.fillMaxWidth().padding(top = 32.dp),
            contentAlignment = Alignment.TopCenter,
        ) {
            CircularProgressIndicator(
                color = SabqTheme.colors.primaryEnd,
                strokeWidth = 2.dp,
                modifier = Modifier.size(22.dp),
            )
        }
        is SearchUiState.Error -> EmptyStateView(
            icon = Icons.Filled.Search,
            tint = SabqTheme.colors.coral,
            title = "تعذّر البحث",
            subtitle = state.message,
        )
        is SearchUiState.Results -> {
            if (state.items.isEmpty()) {
                EmptyStateView(
                    icon = Icons.Filled.Search,
                    tint = SabqTheme.colors.tertiaryInk,
                    title = "لا توجد نتائج",
                    subtitle = "جرّب كلمات مختلفة أو تصفّح الأقسام.",
                )
                return
            }
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text(
                    text = "${state.total.coerceAtLeast(state.items.size)} نتيجة",
                    style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold),
                    color = SabqTheme.colors.tertiaryInk,
                )
                // iOS: النتائج على سطح أبيض واحد بفواصل رفيعة.
                val listShape = androidx.compose.foundation.shape.RoundedCornerShape(SabqTheme.dimens.cardRadius)
                Column(
                    Modifier
                        .fillMaxWidth()
                        .sabqNewsSurface(listShape)
                        .background(SabqTheme.colors.surface, listShape)
                        .padding(horizontal = 12.dp),
                ) {
                    state.items.forEachIndexed { index, article ->
                        if (index > 0) com.sabq.smart.ui.components.SabqRowDivider()
                        CompactArticleRow(
                            article = article,
                            isBookmarked = false,
                            onBookmark = {},
                            onClick = { onArticleClick(article) },
                        )
                    }
                }
            }
        }
    }
}

/** iOS NewsService.fallbackTrending. */
private val DefaultTrendingTags = listOf("رؤية 2030", "نيوم", "الهلال", "أرامكو", "موسم الرياض", "كأس العالم")

/** iOS SearchView.suggestedTopics fallback. */
private val DefaultSuggestedTopics = listOf(
    "رؤية 2030", "نيوم", "الهلال", "أرامكو", "موسم الرياض",
    "كأس العالم", "تعليم", "فضاء", "سياحة", "ذكاء اصطناعي",
)
