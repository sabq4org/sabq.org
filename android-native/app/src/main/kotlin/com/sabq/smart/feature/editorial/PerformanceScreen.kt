package com.sabq.smart.feature.editorial

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.ChatBubble
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

// «أدائي» / «أداء أخباري» — مرآة PerformanceView في iOS (GET /api/v1/editorial/performance).

@Serializable
data class ContributorPerformance(
    val role: String = "writer",
    val period: String = "30",
    val views: Int = 0,
    val viewsTrendPct: Int? = null,
    val publishedInPeriod: Int = 0,
    val series: List<PerfDay> = emptyList(),
    val peak: PerfDay? = null,
    val likes: Int = 0,
    val comments: Int = 0,
    val bookmarks: Int = 0,
    val newFollowers: Int = 0,
    val topArticles: List<PerfTopArticle> = emptyList(),
    val statusCounts: PerfStatusCounts = PerfStatusCounts(),
    val activity: PerfActivity = PerfActivity(),
    val featuredComment: PerfComment? = null,
)

@Serializable data class PerfDay(val date: String = "", val views: Int = 0)

@Serializable
data class PerfTopArticle(
    val id: String = "",
    val title: String = "",
    val slug: String? = null,
    val views: Int = 0,
    val likes: Int = 0,
    val comments: Int = 0,
)

@Serializable
data class PerfStatusCounts(
    val published: Int = 0,
    val pending: Int = 0,
    val needsChanges: Int = 0,
    val scheduled: Int = 0,
    val draft: Int = 0,
)

@Serializable data class PerfActivity(val thisWeekCount: Int = 0, val lastPublishedAt: String? = null)
@Serializable data class PerfComment(val content: String = "", val articleTitle: String = "")

enum class PerformancePeriod(val key: String, val title: String, val span: String) {
    Week("7", "7 أيام", "خلال 7 أيام"),
    Month("30", "30 يومًا", "خلال 30 يومًا"),
    All("all", "كل الوقت", "منذ البداية"),
}

@HiltViewModel
class PerformanceViewModel @Inject constructor(private val api: EditorialApi) : ViewModel() {
    data class UiState(
        val period: PerformancePeriod = PerformancePeriod.Month,
        val data: ContributorPerformance? = null,
        val refreshing: Boolean = false,
        val error: String? = null,
    )

    private val _state = MutableStateFlow(UiState())
    val state = _state.asStateFlow()
    private var job: Job? = null
    private val cache = mutableMapOf<PerformancePeriod, ContributorPerformance>()

    fun select(p: PerformancePeriod) {
        if (p == _state.value.period) return
        _state.update { it.copy(period = p, data = cache[p] ?: it.data?.takeIf { d -> d.period == p.key }) }
        load()
    }

    fun load() {
        job?.cancel()
        val requested = _state.value.period
        job = viewModelScope.launch {
            _state.update { it.copy(refreshing = true, error = null) }
            try {
                val fresh = api.performance(requested.key)
                cache[requested] = fresh
                // الأحدث يفوز: رد فترة قديمة لا يكتب فوق الحالية.
                if (_state.value.period == requested) _state.update { it.copy(data = fresh, refreshing = false) }
            } catch (e: kotlinx.coroutines.CancellationException) {
                throw e
            } catch (e: Throwable) {
                if (_state.value.period == requested) {
                    _state.update { it.copy(refreshing = false, error = e.editorialError().message.ifBlank { "تعذر تحميل الأداء" }) }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PerformanceScreen(
    embedded: Boolean,
    onOpenArticle: (slug: String) -> Unit,
    viewModel: PerformanceViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { viewModel.load() }
    PullToRefreshBox(isRefreshing = false, onRefresh = viewModel::load, modifier = Modifier.fillMaxSize().background(Dash.canvas())) {
        Column(
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(top = if (embedded) 14.dp else 8.dp, bottom = 130.dp),
            verticalArrangement = Arrangement.spacedBy(22.dp),
        ) {
            if (!embedded) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    val writer = state.data?.role == "writer"
                    Text(if (writer) "لوحة الكاتب" else "لوحة المراسل", fontSize = 13.sp, color = SabqTheme.colors.tertiaryInk)
                    Text(if (writer) "أدائي" else "أداء أخباري", fontSize = 28.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
                    Freshness(state)
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                PeriodPicker(state.period, viewModel::select)
                if (embedded) Freshness(state)
            }
            val data = state.data
            when {
                data != null -> {
                    Hero(data, state.period)
                    Engagement(data, state.period)
                    StatusSection(data)
                    TopArticles(data, onOpenArticle)
                    ActivitySection(data)
                    data.featuredComment?.let { CommentSection(it) }
                }
                state.error != null -> Column(
                    Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface).padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(state.error ?: "", fontSize = 14.sp, color = SabqTheme.colors.secondaryInk)
                    TextButton(onClick = viewModel::load) { Text("إعادة المحاولة", color = Dash.blue, fontWeight = FontWeight.Bold) }
                }
                else -> Skeleton()
            }
        }
    }
}

@Composable
private fun Freshness(state: PerformanceViewModel.UiState) {
    if (state.refreshing && state.data != null) {
        Text(
            "يحدّث الأرقام…", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Dash.link(),
            modifier = Modifier.clip(CircleShape).background(Dash.blueSoft()).padding(horizontal = 12.dp, vertical = 6.dp),
        )
    } else if (state.error != null && state.data != null) {
        Text("آخر أرقام محفوظة", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = DashTone.Amber.fg())
    }
}

@Composable
private fun PeriodPicker(selected: PerformancePeriod, onSelect: (PerformancePeriod) -> Unit) {
    Row(
        Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface, CircleShape).clip(CircleShape).padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        PerformancePeriod.entries.forEach { p ->
            val on = p == selected
            Box(
                Modifier
                    .weight(1f)
                    .heightIn(min = 38.dp)
                    .clip(CircleShape)
                    .background(if (on) Dash.blue else Color.Transparent)
                    .clickable { onSelect(p) },
                contentAlignment = Alignment.Center,
            ) {
                Text(p.title, fontSize = 13.sp, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal, color = if (on) Color.White else SabqTheme.colors.ink, maxLines = 1)
            }
        }
    }
}

private fun latin(n: Int): String = String.format(Locale.US, "%,d", n)

@Composable
private fun Hero(data: ContributorPerformance, period: PerformancePeriod) {
    val writer = data.role == "writer"
    Column(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(22.dp))
            .background(Brush.linearGradient(listOf(Dash.heroStart(), Dash.heroEnd())))
            .border(1.dp, Color.White.copy(alpha = if (SabqTheme.colors.isDark) 0.08f else 0.9f), RoundedCornerShape(22.dp))
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(if (writer) "مشاهدات مقالاتي" else "مشاهدات أخباري", fontSize = 13.sp, color = SabqTheme.colors.secondaryInk)
                Text(latin(data.views), fontSize = 40.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
                Text(publishedLine(data, period), fontSize = 13.sp, color = SabqTheme.colors.secondaryInk)
            }
            data.viewsTrendPct?.let { t ->
                Text(
                    if (t >= 0) "+$t% عن الفترة السابقة" else "$t% عن الفترة السابقة",
                    fontSize = 12.sp, fontWeight = FontWeight.SemiBold,
                    color = if (t >= 0) DashTone.Green.fg() else DashTone.Amber.fg(),
                    modifier = Modifier.clip(CircleShape).background(SabqTheme.colors.surface.copy(alpha = 0.85f)).padding(horizontal = 12.dp, vertical = 6.dp),
                )
            }
        }
        val peakIndex = data.peak?.let { p -> data.series.indexOfFirst { it.date == p.date && it.views == p.views } }?.takeIf { it >= 0 }
        Sparkline(data.series.map { it.views }, peakIndex)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(dayLabel(data.series.firstOrNull()?.date), fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
            Spacer(Modifier.weight(1f))
            data.peak?.let { Text("الذروة: ${it.views} يوم ${dayLabel(it.date)}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Dash.blue) }
            Spacer(Modifier.weight(1f))
            Text("اليوم", fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
        }
    }
}

private fun publishedLine(data: ContributorPerformance, period: PerformancePeriod): String {
    val writer = data.role == "writer"
    val noun = if (writer) "مقال" else "خبر"
    val c = data.publishedInPeriod
    val counted = when (c) {
        1 -> "$noun واحد منشور"
        2 -> if (writer) "مقالين منشورين" else "خبرين منشورين"
        else -> "$c $noun منشور"
    }
    return "من $counted ${period.span}"
}

@Composable
private fun Sparkline(values: List<Int>, peakIndex: Int?) {
    val line = Dash.blue
    val dot = Color.White
    // الزمن من اليسار لليمين كما في iOS.
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Canvas(Modifier.fillMaxWidth().height(70.dp)) {
            if (values.size < 2) return@Canvas
            val top = maxOf(values.maxOrNull() ?: 1, 1).toFloat()
            val stepX = size.width / (values.size - 1)
            val pts = values.mapIndexed { i, v -> Offset(i * stepX, size.height - 6f - (size.height - 12f) * v / top) }
            val fill = Path().apply {
                moveTo(pts.first().x, size.height)
                pts.forEach { lineTo(it.x, it.y) }
                lineTo(pts.last().x, size.height)
                close()
            }
            drawPath(fill, Brush.verticalGradient(listOf(line.copy(alpha = 0.22f), line.copy(alpha = 0f))))
            val stroke = Path().apply {
                moveTo(pts.first().x, pts.first().y)
                pts.drop(1).forEach { lineTo(it.x, it.y) }
            }
            drawPath(stroke, line, style = Stroke(width = 2.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round))
            peakIndex?.let { i ->
                pts.getOrNull(i)?.let { p ->
                    drawCircle(dot, radius = 5.dp.toPx(), center = p)
                    drawCircle(line, radius = 5.dp.toPx(), center = p, style = Stroke(width = 2.5.dp.toPx()))
                }
            }
        }
    }
}

@Composable
private fun Engagement(data: ContributorPerformance, period: PerformancePeriod) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            EngagementCell(data.likes, "إعجاب", Icons.Filled.Favorite, DashTone.Red, Modifier.weight(1f))
            EngagementCell(data.comments, "تعليق", Icons.Filled.ChatBubble, DashTone.Blue, Modifier.weight(1f))
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            EngagementCell(data.bookmarks, "حفظ", Icons.Filled.Bookmark, DashTone.Amber, Modifier.weight(1f))
            EngagementCell(data.newFollowers, if (period == PerformancePeriod.All) "متابع" else "متابع جديد", Icons.Filled.PersonAdd, DashTone.Green, Modifier.weight(1f))
        }
    }
}

@Composable
private fun EngagementCell(value: Int, label: String, icon: ImageVector, tone: DashTone, modifier: Modifier) {
    Row(
        modifier.dashSurface().background(SabqTheme.colors.surface).padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.size(36.dp).clip(CircleShape).background(tone.bg()), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = tone.fg(), modifier = Modifier.size(16.dp))
        }
        Column {
            Text(latin(value), fontSize = 20.sp, fontWeight = FontWeight.Bold, color = if (value == 0) SabqTheme.colors.tertiaryInk else SabqTheme.colors.ink)
            Text(label, fontSize = 12.sp, color = SabqTheme.colors.secondaryInk, maxLines = 1)
        }
    }
}

@Composable
private fun SectionTitle(text: String, trailing: String? = null) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, modifier = Modifier.weight(1f))
        trailing?.let { Text(it, fontSize = 12.sp, color = SabqTheme.colors.secondaryInk) }
    }
}

private data class StatusPart(val title: String, val count: Int, val color: Color)

@Composable
private fun StatusSection(data: ContributorPerformance) {
    val c = data.statusCounts
    val all = listOf(
        StatusPart("منشورة", c.published, DashTone.Green.fg()),
        StatusPart("قيد المراجعة", c.pending, Dash.blue),
        StatusPart("تحتاج تعديلك", c.needsChanges, Color(0xFFF59E0B)),
        StatusPart("مجدولة", c.scheduled, SabqTheme.colors.teal),
        StatusPart("مسودات", c.draft, Color(0xFFC4CFDB)),
    )
    val parts = all.filter { it.count > 0 } + all.filter { it.count == 0 }
    val sum = all.sumOf { it.count }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SectionTitle(if (data.role == "writer") "مقالاتي الآن" else "أخباري الآن", "$sum إجمالًا")
        Column(Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface).padding(bottom = 4.dp)) {
            Row(
                Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = 14.dp, bottom = 6.dp).height(10.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                if (sum == 0) Box(Modifier.weight(1f).height(10.dp).clip(CircleShape).background(Dash.hairline()))
                parts.filter { it.count > 0 }.forEach { part ->
                    Box(Modifier.weight(part.count.toFloat()).height(10.dp).clip(CircleShape).background(part.color))
                }
            }
            parts.forEachIndexed { i, part ->
                if (i > 0) Box(Modifier.padding(horizontal = 14.dp).fillMaxWidth().height(1.dp).background(Dash.hairline()))
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 44.dp).padding(horizontal = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Box(Modifier.size(10.dp).clip(CircleShape).background(if (part.count == 0) Dash.hairline() else part.color))
                    Text(part.title, fontSize = 14.sp, color = if (part.count == 0) SabqTheme.colors.tertiaryInk else SabqTheme.colors.ink, modifier = Modifier.weight(1f))
                    Text("${part.count}", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = if (part.count == 0) SabqTheme.colors.tertiaryInk else SabqTheme.colors.ink)
                }
            }
        }
    }
}

@Composable
private fun TopArticles(data: ContributorPerformance, onOpenArticle: (String) -> Unit) {
    if (data.topArticles.isEmpty()) return
    val top = maxOf(data.topArticles.first().views, 1)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SectionTitle(if (data.role == "writer") "أكثر مقالاتي قراءة" else "أكثر أخباري قراءة")
        Column(Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface)) {
            data.topArticles.forEachIndexed { i, a ->
                if (i > 0) Box(Modifier.fillMaxWidth().height(1.dp).background(Dash.hairline()))
                val slug = a.slug?.takeIf { it.isNotBlank() }
                Row(
                    Modifier
                        .fillMaxWidth()
                        .then(if (slug != null) Modifier.clickable { onOpenArticle(slug) } else Modifier)
                        .padding(14.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        Modifier.size(26.dp).clip(CircleShape).background(if (i == 0) Dash.blue else Dash.blueSoft()),
                        contentAlignment = Alignment.Center,
                    ) { Text("${i + 1}", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = if (i == 0) Color.White else Dash.link()) }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(a.title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Box(Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(Dash.blueSoft())) {
                            Box(
                                Modifier
                                    .fillMaxWidth((a.views.toFloat() / top).coerceIn(0.03f, 1f))
                                    .height(6.dp)
                                    .clip(CircleShape)
                                    .background(if (i == 0) Dash.blue else Dash.blue.copy(alpha = 0.55f)),
                            )
                        }
                        Text("${a.views} مشاهدة · ${a.likes} إعجاب · ${a.comments} تعليق", fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
                    }
                }
            }
        }
    }
}

@Composable
private fun ActivitySection(data: ContributorPerformance) {
    val writer = data.role == "writer"
    val noun = if (writer) "مقال" else "خبر"
    val week = data.activity.thisWeekCount
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SectionTitle("نشاطي")
        Column(Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface)) {
            ActivityRow(Icons.Filled.CalendarMonth, Dash.blue, "نشرت هذا الأسبوع", if (week == 0) "لا شيء بعد" else if (week == 1) "$noun واحد" else "$week")
            Box(Modifier.fillMaxWidth().height(1.dp).background(Dash.hairline()))
            ActivityRow(Icons.Filled.Schedule, DashTone.Green.fg(), if (writer) "آخر مقال نُشر" else "آخر خبر نُشر", lastPublished(data.activity.lastPublishedAt))
        }
    }
}

@Composable
private fun ActivityRow(icon: ImageVector, tint: Color, title: String, value: String) {
    Row(Modifier.fillMaxWidth().padding(14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.size(36.dp).clip(RoundedCornerShape(12.dp)).background(tint.copy(alpha = 0.12f)), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
        }
        Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, modifier = Modifier.weight(1f))
        Text(value, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
    }
}

@Composable
private fun CommentSection(c: PerfComment) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SectionTitle("من القرّاء")
        Column(Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface).padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("«${c.content}»", fontSize = 15.sp, lineHeight = 24.sp, color = SabqTheme.colors.ink)
            Text("على: ${c.articleTitle}", fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun Skeleton() {
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Box(Modifier.fillMaxWidth().height(200.dp).clip(RoundedCornerShape(22.dp)).background(Brush.linearGradient(listOf(Dash.heroStart(), Dash.heroEnd()))))
        repeat(2) {
            Column(Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface).padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Box(Modifier.width(180.dp).height(14.dp).clip(CircleShape).background(Dash.hairline()))
                Box(Modifier.fillMaxWidth().height(14.dp).clip(CircleShape).background(Dash.hairline()))
                Box(Modifier.width(120.dp).height(14.dp).clip(CircleShape).background(Dash.hairline()))
            }
        }
    }
}

private fun dayLabel(raw: String?): String {
    raw ?: return ""
    val parser = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = TimeZone.getTimeZone("UTC") }
    val d = runCatching { parser.parse(raw) }.getOrNull() ?: return ""
    return SimpleDateFormat("d MMMM", Locale.forLanguageTag("ar-u-nu-latn-ca-gregory")).apply { timeZone = TimeZone.getTimeZone("UTC") }.format(d)
}

private fun lastPublished(raw: String?): String {
    raw ?: return "لا شيء بعد"
    val ms = runCatching { java.time.Instant.parse(raw).toEpochMilli() }.getOrNull()
        ?: runCatching { java.time.OffsetDateTime.parse(raw).toInstant().toEpochMilli() }.getOrNull()
        ?: return ""
    val date = java.util.Date(ms)
    val cal = Calendar.getInstance().apply { time = date }
    val now = Calendar.getInstance()
    val today = cal.get(Calendar.YEAR) == now.get(Calendar.YEAR) && cal.get(Calendar.DAY_OF_YEAR) == now.get(Calendar.DAY_OF_YEAR)
    val loc = Locale.forLanguageTag("ar-u-nu-latn-ca-gregory")
    return if (today) "اليوم " + SimpleDateFormat("h:mm", loc).format(date) else SimpleDateFormat("d MMMM", loc).format(date)
}
