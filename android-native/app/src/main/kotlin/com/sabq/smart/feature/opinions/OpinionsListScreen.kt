package com.sabq.smart.feature.opinions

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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.Autorenew
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil.compose.SubcomposeAsyncImage
import com.sabq.smart.data.Article
import com.sabq.smart.ui.components.FocalCachedAsyncImage
import com.sabq.smart.ui.components.SkeletonBox
import com.sabq.smart.ui.components.sabqNewsSurface
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * «المقالات» — صفحة الرأي العادلة، نقل مباشر لـ iOS `OpinionsView` (#2259):
 *  1. شريط أيام الأسبوع واليوم مختار.
 *  2. مقالات اليوم المختار بحجم واحد (الترتيب يتناوب كل ساعة من الخادم).
 *  3. «يقرؤونه الآن»، 4. «تعرّف على كاتب»، 5. «كتّاب سبق».
 * بلا أعداد مشاهدات. البيانات من GET /api/opinion-front.
 */
sealed interface OpinionsUiState {
    data object Loading : OpinionsUiState
    data object Error : OpinionsUiState
    data class Loaded(val front: OpinionFront) : OpinionsUiState
}

@HiltViewModel
class OpinionsListViewModel @Inject constructor(
    private val repo: OpinionFrontRepository,
) : ViewModel() {
    private val _state = MutableStateFlow<OpinionsUiState>(OpinionsUiState.Loading)
    val state: StateFlow<OpinionsUiState> = _state.asStateFlow()

    init { load() }

    fun load() {
        viewModelScope.launch {
            if (_state.value !is OpinionsUiState.Loaded) _state.value = OpinionsUiState.Loading
            runCatching { repo.load() }
                .onSuccess { _state.value = OpinionsUiState.Loaded(it) }
                .onFailure { if (_state.value !is OpinionsUiState.Loaded) _state.value = OpinionsUiState.Error }
        }
    }
}

/** أزرق التحديد في سبق (#1E9BE6) بنص أبيض. */
private val SelectBlue = Color(0xFF1E9BE6)

@Composable
fun OpinionsListScreen(
    onBack: () -> Unit,
    onArticleClick: (Article) -> Unit,
    onAuthorClick: (String) -> Unit = {},
    viewModel: OpinionsListViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    Column(Modifier.fillMaxSize().background(SabqTheme.colors.background)) {
        OpinionsTopBar(onBack = onBack)
        when (val s = state) {
            OpinionsUiState.Loading -> LoadingSection()
            OpinionsUiState.Error -> Box(Modifier.fillMaxSize().padding(24.dp), contentAlignment = Alignment.Center) {
                com.sabq.smart.ui.components.EmptyStateView(
                    icon = Icons.Filled.Autorenew,
                    tint = SabqTheme.colors.coral,
                    title = "تعذر تحميل المقالات",
                    subtitle = "تحقق من الاتصال ثم أعد المحاولة",
                    actionTitle = "إعادة المحاولة",
                    onAction = viewModel::load,
                )
            }
            is OpinionsUiState.Loaded -> FrontContent(s.front, onArticleClick, onAuthorClick)
        }
    }
}

@Composable
private fun OpinionsTopBar(onBack: () -> Unit) {
    Box(
        Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 12.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier.align(Alignment.CenterStart).size(44.dp).clip(CircleShape).clickable(onClick = onBack),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                Icons.AutoMirrored.Filled.KeyboardArrowLeft,
                contentDescription = "رجوع",
                tint = SabqTheme.colors.ink,
                modifier = Modifier.size(28.dp),
            )
        }
        Text(
            "المقالات",
            fontSize = 17.sp,
            fontWeight = FontWeight.SemiBold,
            color = SabqTheme.colors.ink,
            modifier = Modifier.semantics { heading() },
        )
    }
}

@Composable
private fun FrontContent(
    front: OpinionFront,
    onArticleClick: (Article) -> Unit,
    onAuthorClick: (String) -> Unit,
) {
    var selectedDay by rememberSaveable { mutableStateOf<String?>(null) }
    val defaultDay = if (front.articlesByDay[front.today].isNullOrEmpty()) front.latestDay ?: front.today else front.today
    val dayKey = selectedDay ?: defaultDay
    val dayArticles = front.articlesByDay[dayKey].orEmpty()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        item(key = "week") { WeekStrip(front.days, dayKey) { selectedDay = it } }
        item(key = "day-$dayKey") {
            DaySection(
                isToday = dayKey == front.today,
                dayKey = dayKey,
                items = dayArticles,
                onArticleClick = onArticleClick,
                onAuthorClick = onAuthorClick,
            )
        }
        if (front.hot.isNotEmpty()) item(key = "hot") { HotSection(front.hot, onArticleClick) }
        front.spotlightWriter?.let { w ->
            item(key = "spotlight") { SpotlightSection(w, front.spotlightArticle, onArticleClick, onAuthorClick) }
        }
        if (front.roster.isNotEmpty()) item(key = "roster") { RosterSection(front.rosterTotal, front.roster, onAuthorClick) }
    }
}

// MARK: - Week strip

@Composable
private fun WeekStrip(days: List<ApiOpinionFrontDay>, dayKey: String, onSelect: (String) -> Unit) {
    val listState = rememberLazyListState()
    LaunchedEffect(Unit) {
        val i = days.indexOfFirst { it.key == dayKey }
        if (i > 0) listState.scrollToItem((i - 1).coerceAtLeast(0))
    }
    LazyRow(
        state = listState,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(vertical = 4.dp),
    ) {
        items(days, key = { it.key }) { day -> DayChip(day, day.key == dayKey) { onSelect(day.key) } }
    }
}

@Composable
private fun DayChip(day: ApiOpinionFrontDay, selected: Boolean, onClick: () -> Unit) {
    val disabled = day.isFuture || day.count == 0
    val ink = when {
        selected -> Color.White
        disabled -> SabqTheme.colors.tertiaryInk
        else -> SabqTheme.colors.ink
    }
    val shape = RoundedCornerShape(14.dp)
    val label = "${OpinionText.weekdayName(day.key)} ${OpinionText.dayNumber(day.key)}، ${OpinionText.count(day.count)}"
    Column(
        modifier = Modifier
            .width(76.dp)
            .height(84.dp)
            .then(if (selected) Modifier.shadow(8.dp, shape, ambientColor = SelectBlue, spotColor = SelectBlue) else Modifier)
            .clip(shape)
            .background(if (selected) SelectBlue else SabqTheme.colors.surface)
            .then(if (selected) Modifier else Modifier.border(0.75.dp, SabqTheme.colors.skyOutline, shape))
            .clickable(enabled = !disabled, role = Role.Tab, onClick = onClick)
            .semantics(mergeDescendants = true) {
                contentDescription = label
                this.selected = selected
            },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(OpinionText.weekdayName(day.key), fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = ink)
        Text(OpinionText.dayNumber(day.key), fontSize = 22.sp, fontWeight = FontWeight.Bold, color = ink)
        Text(
            if (day.isFuture) "قريبًا" else OpinionText.count(day.count),
            fontSize = 11.sp,
            color = ink.copy(alpha = if (selected) 0.9f else 1f),
        )
    }
}

// MARK: - Day articles

@Composable
private fun DaySection(
    isToday: Boolean,
    dayKey: String,
    items: List<OpinionFrontArticle>,
    onArticleClick: (Article) -> Unit,
    onAuthorClick: (String) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                if (isToday) "مقالات اليوم" else "مقالات ${OpinionText.dayLabel(dayKey)}",
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                color = SabqTheme.colors.ink,
                modifier = Modifier.semantics { heading() },
            )
            if (isToday && items.size > 1) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(Icons.Filled.Autorenew, null, tint = SabqTheme.colors.tertiaryInk, modifier = Modifier.size(14.dp))
                    Text("الترتيب يتناوب كل ساعة، فيأخذ كل مقال دوره في الأعلى", fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
                }
            }
        }
        if (items.isEmpty()) {
            Box(
                Modifier.fillMaxWidth().sabqNewsSurface().background(SabqTheme.colors.surface, RoundedCornerShape(16.dp))
                    .padding(vertical = 32.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text("لا مقالات منشورة في هذا اليوم", fontSize = 15.sp, color = SabqTheme.colors.secondaryInk)
            }
        } else {
            Column(Modifier.fillMaxWidth().sabqNewsSurface().background(SabqTheme.colors.surface, RoundedCornerShape(16.dp))) {
                items.forEachIndexed { index, item ->
                    if (index > 0) HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = SabqTheme.colors.separator)
                    DayRow(item, onArticleClick, onAuthorClick)
                }
            }
        }
    }
}

@Composable
private fun DayRow(item: OpinionFrontArticle, onArticleClick: (Article) -> Unit, onAuthorClick: (String) -> Unit) {
    val a = item.article
    val name = a.authorName.orEmpty()
    val role = OpinionText.role(item.authorBio, name, a.authorGender)
    val published = OpinionText.publishInstant(a.publishedAtIso)
    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Row(
                Modifier.weight(1f).clip(RoundedCornerShape(8.dp)).clickable(enabled = name.isNotBlank()) { onAuthorClick(name) },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                OpinionAuthorAvatar(name, a.authorImageUrl, 42.dp)
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(name, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(role, fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (published != null) {
                Text(OpinionText.clock12(published), fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
            }
        }
        Column(
            Modifier.fillMaxWidth().clickable { onArticleClick(a) },
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (!a.imageUrl.isNullOrBlank()) {
                FocalCachedAsyncImage(
                    url = a.imageUrl,
                    focalPoint = a.focalPoint,
                    modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(14.dp)),
                )
            }
            Text(a.title, fontSize = 19.sp, lineHeight = 28.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, fontFamily = com.sabq.smart.ui.theme.SabqHeadlineFamily)
            if (a.excerpt.isNotBlank()) {
                Text(a.excerpt, fontSize = 15.sp, lineHeight = 23.sp, color = SabqTheme.colors.secondaryInk, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                if (item.readMinutes > 0) Text(OpinionText.readTime(item.readMinutes), fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
                Text("اقرأ المقال", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd)
            }
        }
    }
}

// MARK: - Hot

@Composable
private fun SectionHeading(title: String, subtitle: String? = null, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(title, fontSize = 20.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, modifier = Modifier.semantics { heading() })
        if (subtitle != null) Text(subtitle, fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
    }
}

@Composable
private fun HotSection(hot: List<OpinionFrontArticle>, onArticleClick: (Article) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SectionHeading("يقرؤونه الآن", "الأسرع قراءة في آخر 72 ساعة، مقال واحد لكل كاتب")
        Column(
            Modifier.fillMaxWidth().sabqNewsSurface().background(SabqTheme.colors.surface, RoundedCornerShape(16.dp))
                .padding(horizontal = 16.dp),
        ) {
            hot.forEachIndexed { index, item ->
                val a = item.article
                if (index > 0) HorizontalDivider(color = SabqTheme.colors.separator)
                Row(
                    Modifier.fillMaxWidth().clickable { onArticleClick(a) }.padding(vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Text(
                        "${index + 1}",
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = SabqTheme.colors.primaryEnd,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.width(22.dp),
                    )
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(a.title, fontSize = 16.sp, lineHeight = 23.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        Text(
                            listOfNotNull(a.authorName, a.dateFormatted.takeIf { it.isNotBlank() }).joinToString(" · "),
                            fontSize = 12.sp,
                            color = SabqTheme.colors.tertiaryInk,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}

// MARK: - Spotlight

@Composable
private fun SpotlightSection(
    w: ApiOpinionFrontWriter,
    article: OpinionFrontArticle?,
    onArticleClick: (Article) -> Unit,
    onAuthorClick: (String) -> Unit,
) {
    val shape = RoundedCornerShape(14.dp)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        SectionHeading("تعرّف على كاتب")
        Column(
            Modifier.fillMaxWidth()
                .clip(shape)
                .background(Brush.verticalGradient(listOf(Color(0xFFEAF6FF), SabqTheme.colors.surface)))
                .border(0.75.dp, SabqTheme.colors.skyOutline, shape)
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OpinionAuthorAvatar(w.name, w.profileImageUrl, 56.dp)
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(w.name, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
                    Text(OpinionText.role(w.bio, w.name, w.gender), fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk, maxLines = 2)
                }
            }
            article?.let { item ->
                Column(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(SabqTheme.colors.skyTint)
                        .clickable { onArticleClick(item.article) }.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text("آخر ما كتب", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd)
                    Text(item.article.title, fontSize = 16.sp, lineHeight = 23.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
                }
            }
            Box(
                Modifier.fillMaxWidth().heightIn(min = 44.dp).clip(CircleShape)
                    .border(1.dp, SabqTheme.colors.skyOutline, CircleShape)
                    .clickable(role = Role.Button) { onAuthorClick(w.name) },
                contentAlignment = Alignment.Center,
            ) {
                Text("صفحة الكاتب", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd)
            }
        }
    }
}

// MARK: - Roster

@Composable
private fun RosterSection(total: Int, roster: List<ApiOpinionFrontWriter>, onAuthorClick: (String) -> Unit) {
    var showAll by rememberSaveable { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            SectionHeading("كتّاب سبق", "$total كاتبًا، مرتبون أبجديًا", Modifier.weight(1f))
            Box(
                Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(8.dp)).clickable { showAll = !showAll }.padding(horizontal = 8.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(if (showAll) "أقل" else "الكل", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd)
            }
        }
        val surface = Modifier.fillMaxWidth().sabqNewsSurface().background(SabqTheme.colors.surface, RoundedCornerShape(16.dp))
        if (showAll) {
            Column(surface.padding(12.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                roster.chunked(4).forEach { row ->
                    Row(Modifier.fillMaxWidth()) {
                        row.forEach { w -> Box(Modifier.weight(1f), contentAlignment = Alignment.TopCenter) { WriterTile(w, onAuthorClick) } }
                        repeat(4 - row.size) { Spacer(Modifier.weight(1f)) }
                    }
                }
            }
        } else {
            LazyRow(
                modifier = surface,
                contentPadding = PaddingValues(12.dp),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                items(roster, key = { it.id }) { w -> WriterTile(w, onAuthorClick) }
            }
        }
    }
}

@Composable
private fun WriterTile(w: ApiOpinionFrontWriter, onAuthorClick: (String) -> Unit) {
    Column(
        Modifier.width(72.dp).clip(RoundedCornerShape(8.dp)).clickable { onAuthorClick(w.name) },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        OpinionAuthorAvatar(w.name, w.profileImageUrl, 56.dp)
        Text(
            w.name,
            fontSize = 12.sp,
            lineHeight = 16.sp,
            fontWeight = FontWeight.SemiBold,
            color = SabqTheme.colors.ink,
            textAlign = TextAlign.Center,
            maxLines = 2,
            minLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

// MARK: - Loading

@Composable
private fun LoadingSection() {
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            repeat(4) { SkeletonBox(width = 76.dp, height = 84.dp, radius = 14.dp) }
        }
        SkeletonBox(width = 140.dp, height = 20.dp, radius = 6.dp)
        repeat(2) {
            Column(
                Modifier.fillMaxWidth().sabqNewsSurface().background(SabqTheme.colors.surface, RoundedCornerShape(16.dp)).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    SkeletonBox(width = 42.dp, height = 42.dp, radius = 21.dp)
                    SkeletonBox(width = 140.dp, height = 14.dp, radius = 6.dp)
                }
                SkeletonBox(height = 180.dp, radius = 14.dp)
                SkeletonBox(height = 18.dp, radius = 6.dp)
            }
        }
    }
}

/** صورة الكاتب الدائرية، وإلا أول حرف على دائرة رمادية بحد رفيع — نظير iOS `OpinionAuthorAvatar`. */
@Composable
fun OpinionAuthorAvatar(name: String, imageUrl: String?, size: Dp) {
    val placeholder: @Composable () -> Unit = {
        Box(
            Modifier.size(size).clip(CircleShape).background(SabqTheme.colors.paleFill)
                .border(0.75.dp, SabqTheme.colors.separator, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(name.take(1), fontSize = (size.value * 0.42f).sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.secondaryInk)
        }
    }
    if (imageUrl.isNullOrBlank()) {
        placeholder()
    } else {
        SubcomposeAsyncImage(
            model = imageUrl,
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.size(size).clip(CircleShape),
            loading = { placeholder() },
            error = { placeholder() },
        )
    }
}
