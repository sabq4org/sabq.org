package com.sabq.smart.feature.author

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.PersonSearch
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import coil.compose.SubcomposeAsyncImage
import com.sabq.smart.data.Article
import com.sabq.smart.data.AuthorPage
import com.sabq.smart.data.api.ApiWriterPeer
import com.sabq.smart.feature.opinions.OpinionAuthorAvatar
import com.sabq.smart.feature.opinions.OpinionText
import com.sabq.smart.ui.components.FocalCachedAsyncImage
import com.sabq.smart.ui.components.sabqNewsSurface
import com.sabq.smart.ui.theme.SabqTheme

// صفحة الكاتب — نقل مباشر لـ iOS `AuthorArticlesView` (#2262، مطابقة للويب #2257/#2258):
//   1. رأس سماوي هادئ: الصورة، الاسم، المسمى، وسطر «N مقالًا منذ <شهر>» نصًا.
//   2. «أحدث مقال» بارزًا، ثم بقية المقالات مجمّعة بالشهر بأيقونة تقويم.
//   3. «كتّاب <اليوم>» و«موعده القادم» لكتّاب الرأي.
// بلا أعداد مشاهدات ولا أقسام مفضلة.

private val HeroTop = Color(0xFFEAF6FF)
private val MonthInk = Color(0xFF0B6FA8)
private val MonthTint = Color(0xFFE6F4FD)
private val SelectBlue = Color(0xFF1E9BE6)

@Composable
fun AuthorArticlesScreen(
    onBack: () -> Unit,
    onArticleClick: (Article) -> Unit,
    onAuthorClick: (String) -> Unit = {},
    viewModel: AuthorArticlesViewModel = hiltViewModel(),
) {
    val uiState by viewModel.state.collectAsState()
    val isLoadingMore by viewModel.isLoadingMore.collectAsState()
    val displayName = (uiState as? AuthorProfileUiState.Loaded)?.authorPage?.author?.name?.takeIf { it.isNotBlank() } ?: viewModel.name

    Column(Modifier.fillMaxSize().background(SabqTheme.colors.background)) {
        AuthorTopBar(onBack = onBack, name = displayName)
        Box(Modifier.fillMaxSize()) {
            when (val s = uiState) {
                AuthorProfileUiState.Loading -> com.sabq.smart.ui.components.ArticleListSkeleton(
                    rows = 6,
                    modifier = Modifier.padding(top = 16.dp),
                )
                is AuthorProfileUiState.Error -> Column(
                    Modifier.fillMaxSize().padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Text(s.message, style = SabqTheme.typography.meta, color = SabqTheme.colors.secondaryInk)
                    Spacer(Modifier.height(16.dp))
                    Button(
                        onClick = viewModel::retry,
                        colors = ButtonDefaults.buttonColors(containerColor = SabqTheme.colors.primaryEnd),
                    ) { Text("إعادة المحاولة", color = Color.White) }
                }
                is AuthorProfileUiState.Loaded -> AuthorFeed(
                    page = s.authorPage,
                    isLoadingMore = isLoadingMore,
                    isLastPage = viewModel.isLastPage,
                    onLoadMore = viewModel::loadMore,
                    onArticleClick = onArticleClick,
                    onAuthorClick = onAuthorClick,
                )
            }
        }
    }
}

@Composable
private fun AuthorTopBar(onBack: () -> Unit, name: String) {
    Box(
        Modifier.fillMaxWidth().background(HeroTop).statusBarsPadding().padding(horizontal = 12.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier.align(Alignment.CenterStart).size(44.dp).clip(CircleShape).clickable(onClick = onBack),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, "رجوع", tint = SabqTheme.colors.ink, modifier = Modifier.size(28.dp))
        }
        Text(
            name,
            fontSize = 17.sp,
            fontWeight = FontWeight.SemiBold,
            color = SabqTheme.colors.ink,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 56.dp).semantics { heading() },
        )
    }
}

private data class MonthGroup(val key: String, val label: String, val items: List<Article>)

@Composable
private fun AuthorFeed(
    page: AuthorPage,
    isLoadingMore: Boolean,
    isLastPage: Boolean,
    onLoadMore: () -> Unit,
    onArticleClick: (Article) -> Unit,
    onAuthorClick: (String) -> Unit,
) {
    val articles = page.recentArticles
    val months = remember(articles) {
        val groups = LinkedHashMap<String, MutableList<Article>>()
        val labels = HashMap<String, String>()
        articles.drop(1).forEach { a ->
            val i = OpinionText.publishInstant(a.publishedAtIso)
            val key = i?.let(OpinionText::monthKey) ?: "—"
            labels.getOrPut(key) { i?.let(OpinionText::monthYear) ?: "بلا تاريخ" }
            groups.getOrPut(key) { mutableListOf() }.add(a)
        }
        groups.map { (k, v) -> MonthGroup(k, labels[k].orEmpty(), v) }
    }
    val writer = page.writer
    val weekdayName = writer?.weekday?.takeIf { it in 0..6 }?.let { OpinionText.weekdays[it] }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(bottom = 120.dp),
    ) {
        item(key = "hero") { AuthorHero(page) }
        if (articles.isEmpty()) {
            item(key = "empty") {
                com.sabq.smart.ui.components.EmptyStateView(
                    icon = Icons.Filled.PersonSearch,
                    tint = SabqTheme.colors.tertiaryInk,
                    title = "لا توجد مقالات بعد",
                    subtitle = "لم نجد أي محتوى منشور لهذا الكاتب حالياً.",
                    modifier = Modifier.fillMaxWidth().padding(16.dp),
                )
            }
        } else {
            item(key = "featured") {
                Box(Modifier.padding(horizontal = 16.dp, vertical = 8.dp)) { Featured(articles.first(), onArticleClick) }
            }
            months.forEach { month ->
                item(key = "month-${month.key}") {
                    Box(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) { MonthSection(month, onArticleClick) }
                }
            }
        }
        if (writer != null && weekdayName != null && writer.peers.isNotEmpty()) {
            item(key = "peers") {
                Box(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) { PeersSection(writer.peers, weekdayName, onAuthorClick) }
            }
        }
        writer?.nextDayKey?.let { key ->
            item(key = "next") { Box(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) { NextDayCard(key) } }
        }
        if (!isLastPage && articles.isNotEmpty()) {
            item(key = "more") {
                androidx.compose.runtime.LaunchedEffect(articles.size) { onLoadMore() }
                if (isLoadingMore) {
                    Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = SabqTheme.colors.primaryEnd, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
                    }
                }
            }
        }
    }
}

// MARK: - Hero

@Composable
private fun AuthorHero(page: AuthorPage) {
    val name = page.author.name
    val role = page.author.role.takeIf { it.isNotBlank() && it != "كاتب في سبق" } ?: page.author.bio?.takeIf { it.isNotBlank() }
    val count = page.stats.articleCount
    val since = OpinionText.publishInstant(page.stats.earliestPublish)
    val countText = if (count > 0) OpinionText.count(count) + (since?.let { " منذ ${OpinionText.monthYear(it)}" } ?: "") else null

    Column(
        Modifier.fillMaxWidth()
            .background(Brush.verticalGradient(listOf(HeroTop, SabqTheme.colors.background)))
            .padding(start = 16.dp, end = 16.dp, top = 24.dp, bottom = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        val initial = name.replace("د.", "").trim().take(1)
        val placeholder: @Composable () -> Unit = {
            Box(Modifier.size(96.dp).background(SabqTheme.colors.surface, CircleShape), contentAlignment = Alignment.Center) {
                Text(initial, fontSize = 34.sp, fontWeight = FontWeight.Bold, color = MonthInk)
            }
        }
        Box(
            Modifier.padding(bottom = 4.dp).shadow(12.dp, CircleShape).size(96.dp).clip(CircleShape)
                .background(Color.White).border(4.dp, Color.White, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            val url = page.author.avatarUrl
            if (url.isNullOrBlank()) placeholder() else SubcomposeAsyncImage(
                model = url,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(96.dp).clip(CircleShape),
                loading = { placeholder() },
                error = { placeholder() },
            )
        }
        Text(name, fontSize = 26.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, textAlign = TextAlign.Center)
        if (role != null) {
            Text(role, fontSize = 15.sp, lineHeight = 23.sp, color = SabqTheme.colors.secondaryInk, textAlign = TextAlign.Center)
        }
        if (countText != null) {
            Text(countText, fontSize = 13.sp, color = SabqTheme.colors.secondaryInk, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 4.dp))
        }
    }
}

// MARK: - Articles

private fun metaLine(a: Article): String = listOfNotNull(
    OpinionText.publishInstant(a.publishedAtIso)?.let(OpinionText::publishDay),
    a.categoryLabel.takeIf { it.isNotBlank() },
).joinToString(" · ")

@Composable
private fun Featured(a: Article, onArticleClick: (Article) -> Unit) {
    val shape = RoundedCornerShape(20.dp)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("أحدث مقال", fontSize = 20.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, modifier = Modifier.semantics { heading() })
        Column(
            Modifier.fillMaxWidth().sabqNewsSurface(shape).clip(shape).background(SabqTheme.colors.surface).clickable { onArticleClick(a) },
        ) {
            FocalCachedAsyncImage(url = a.imageUrl, focalPoint = a.focalPoint, modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f))
            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(metaLine(a), fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
                Text(a.title, fontSize = 20.sp, lineHeight = 29.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, fontFamily = com.sabq.smart.ui.theme.SabqHeadlineFamily)
                if (a.excerpt.isNotBlank()) {
                    Text(a.excerpt, fontSize = 15.sp, lineHeight = 23.sp, color = SabqTheme.colors.secondaryInk, maxLines = 3, overflow = TextOverflow.Ellipsis)
                }
                Text("اقرأ المقال", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd, modifier = Modifier.padding(top = 4.dp))
            }
        }
    }
}

@Composable
private fun MonthSection(month: MonthGroup, onArticleClick: (Article) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.size(32.dp).background(MonthTint, CircleShape), contentAlignment = Alignment.Center) {
                Icon(Icons.Filled.CalendarMonth, null, tint = SelectBlue, modifier = Modifier.size(16.dp))
            }
            Text(month.label, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = MonthInk, modifier = Modifier.semantics { heading() })
            Text("·", fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
            Text(OpinionText.count(month.items.size), fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
        }
        Column(
            Modifier.fillMaxWidth().sabqNewsSurface().background(SabqTheme.colors.surface, RoundedCornerShape(16.dp)).padding(horizontal = 16.dp),
        ) {
            month.items.forEachIndexed { index, a ->
                if (index > 0) HorizontalDivider(color = SabqTheme.colors.separator)
                Row(
                    Modifier.fillMaxWidth().clickable { onArticleClick(a) }.padding(vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(metaLine(a), fontSize = 11.sp, color = SabqTheme.colors.tertiaryInk, maxLines = 1)
                        Text(a.title, fontSize = 16.sp, lineHeight = 23.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, maxLines = 3, overflow = TextOverflow.Ellipsis)
                    }
                    FocalCachedAsyncImage(
                        url = a.imageUrl,
                        focalPoint = a.focalPoint,
                        modifier = Modifier.width(96.dp).height(72.dp).clip(RoundedCornerShape(12.dp)),
                    )
                }
            }
        }
    }
}

// MARK: - Peers + next date

@Composable
private fun PeersSection(peers: List<ApiWriterPeer>, weekdayName: String, onAuthorClick: (String) -> Unit) {
    Column(
        Modifier.fillMaxWidth().sabqNewsSurface().background(SabqTheme.colors.surface, RoundedCornerShape(16.dp)).padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("كتّاب $weekdayName", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, modifier = Modifier.semantics { heading() })
        Text("اقرأ لمن يكتب معه في اليوم نفسه.", fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
        LazyRow(horizontalArrangement = Arrangement.spacedBy(14.dp), contentPadding = PaddingValues(top = 4.dp)) {
            items(peers, key = { it.id.ifBlank { it.name } }) { peer ->
                Column(
                    Modifier.width(72.dp).clip(RoundedCornerShape(8.dp)).clickable { onAuthorClick(peer.name) },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    OpinionAuthorAvatar(peer.name, peer.avatarUrl, 52.dp)
                    Text(peer.name, fontSize = 11.sp, lineHeight = 15.sp, color = SabqTheme.colors.ink, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

@Composable
private fun NextDayCard(key: String) {
    val shape = RoundedCornerShape(20.dp)
    Column(
        Modifier.fillMaxWidth().background(HeroTop, shape).border(1.dp, Color(0xFFD6ECFB), shape).padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text("موعده القادم", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = MonthInk)
        Text(OpinionText.dayLabel(key), fontSize = 18.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
    }
}
