package com.sabq.smart.feature.reels

import android.content.Intent
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardDoubleArrowUp
import androidx.compose.material.icons.filled.OpenInFull
import androidx.compose.material.icons.filled.Replay
import androidx.compose.material.icons.filled.ViewAgenda
import androidx.compose.material.icons.outlined.IosShare
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil.compose.AsyncImage
import com.sabq.smart.R
import com.sabq.smart.data.Article
import com.sabq.smart.data.BookmarksStore
import com.sabq.smart.ui.components.FocalCachedAsyncImage
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

/**
 * «Reels» — نقل iOS `NewsReelsView` + `NewsReelsPage` (#2194، #2195): لقطة ثابتة من آخر
 * الأخبار، صفحة لكل خبر بالسحب العمودي، والعودة من القارئ لا تحرّك الخبر.
 */
/** مخفي مؤقتًا حتى تطابق الشاشة iOS؛ اجعله true لإظهار زر Reels في الرئيسية. */
object ReelsFeature {
    const val ENABLED = false
}

object ReelsEditionHolder {
    @Volatile var articles: List<Article> = emptyList()
}

@HiltViewModel
class NewsReelsViewModel @Inject constructor(private val bookmarks: BookmarksStore) : ViewModel() {
    val articles: List<Article> = ReelsEditionHolder.articles
    val bookmarked = bookmarks.ids.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptySet())
    fun toggle(article: Article) { viewModelScope.launch { bookmarks.toggle(article.bookmarkKey) } }
}

private val Gold = Color(0xFFDBBF8F)
private val GoldRule = Color(0xFFD1B37D)
private val Backdrop = Color(0xFF1A242E)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NewsReelsScreen(
    onClose: () -> Unit,
    onRead: (Article) -> Unit,
    viewModel: NewsReelsViewModel = hiltViewModel(),
) {
    val articles = viewModel.articles
    val bookmarked by viewModel.bookmarked.collectAsStateWithLifecycle()
    // rememberPagerState محفوظ مع الشاشة: العودة من القارئ لا تحرّك الخبر.
    val pager = rememberPagerState { articles.size }
    val scope = rememberCoroutineScope()
    var showsIndex by remember { mutableStateOf(false) }
    var lightbox by remember { mutableStateOf<String?>(null) }
    // بعد أن ينهي Android العملية يعود الحامل فارغًا: نرجع للرئيسية بدل «لا توجد أخبار»،
    // ومنها يعيد القارئ فتح Reels بنسخة جديدة.
    LaunchedEffect(articles.isEmpty()) { if (articles.isEmpty()) onClose() }

    Box(Modifier.fillMaxSize().background(Color.Black)) {
        if (articles.isEmpty()) {
            Text("لا توجد أخبار", color = Color.White, modifier = Modifier.align(Alignment.Center))
        } else {
            VerticalPager(state = pager, modifier = Modifier.fillMaxSize(), key = { it }) { index ->
                val article = articles[index]
                ReelPage(
                    article = article,
                    next = articles.getOrNull(index + 1),
                    isActive = index == pager.currentPage,
                    canRestart = articles.size > 1,
                    isBookmarked = article.bookmarkKey in bookmarked,
                    onRead = { onRead(article) },
                    onNext = { scope.launch { pager.animateScrollToPage(index + 1) } },
                    onRestart = { scope.launch { pager.animateScrollToPage(0) } },
                    onBookmark = { viewModel.toggle(article) },
                    onImage = { lightbox = article.imageUrl },
                )
            }
        }
        ReelsHeader(
            position = if (articles.isEmpty()) 0 else pager.currentPage + 1,
            count = articles.size,
            onClose = onClose,
            onIndex = { showsIndex = true },
        )
    }

    if (showsIndex) {
        ModalBottomSheet(onDismissRequest = { showsIndex = false }) {
            Text(
                "أخبار Reels",
                fontSize = 17.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp).semantics { heading() },
            )
            LazyColumn(Modifier.fillMaxWidth().padding(bottom = 24.dp)) {
                itemsIndexed(articles) { index, article ->
                    if (index > 0) HorizontalDivider(Modifier.padding(horizontal = 20.dp))
                    Row(
                        Modifier.fillMaxWidth().clickable {
                            showsIndex = false
                            scope.launch { pager.animateScrollToPage(index) }
                        }.padding(horizontal = 20.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text("%02d".format(java.util.Locale.US, index + 1), fontFamily = FontFamily.Monospace, color = Color.Gray)
                        Text(article.title, fontSize = 17.sp, modifier = Modifier.weight(1f))
                        if (index == pager.currentPage) Icon(Icons.Filled.Check, "الخبر الحالي")
                    }
                }
            }
        }
    }

    lightbox?.let { url ->
        Box(
            Modifier.fillMaxSize().background(Color.Black).clickable { lightbox = null },
            contentAlignment = Alignment.Center,
        ) {
            AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Fit, modifier = Modifier.fillMaxWidth())
            Box(
                Modifier.align(Alignment.TopStart).statusBarsPadding().padding(16.dp).size(44.dp)
                    .background(Color.Black.copy(alpha = 0.4f), CircleShape).clickable { lightbox = null },
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Filled.Close, "إغلاق", tint = Color.White) }
        }
    }
}

@Composable
private fun ReelsHeader(position: Int, count: Int, onClose: () -> Unit, onIndex: () -> Unit) {
    // الرأس بترتيب iOS: الإغلاق والعدّاد يسارًا، «Reels | سبق» يمينًا.
    androidx.compose.runtime.CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Row(
            Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 18.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                Modifier.size(44.dp).background(Color.Black.copy(alpha = 0.28f), CircleShape).clip(CircleShape).clickable(onClick = onClose),
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Filled.Close, "إغلاق Reels", tint = Color.White) }
            Row(
                Modifier.heightIn(min = 32.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.28f))
                    .clickable(enabled = count > 0, onClick = onIndex).padding(horizontal = 10.dp, vertical = 6.dp)
                    .semantics(mergeDescendants = true) { contentDescription = "فهرس الأخبار، خبر $position من $count" },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text("%02d / %02d".format(java.util.Locale.US, position, count), color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, fontFamily = FontFamily.Monospace)
                Icon(Icons.Filled.ViewAgenda, null, tint = Color.White, modifier = Modifier.size(12.dp))
            }
            Spacer(Modifier.weight(1f))
            Text("Reels", color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            Box(Modifier.width(1.dp).height(22.dp).background(Color.White.copy(alpha = 0.4f)))
            Image(
                painter = painterResource(R.drawable.sabq_logo),
                contentDescription = "سبق",
                colorFilter = ColorFilter.tint(Color.White),
                modifier = Modifier.size(34.dp),
            )
        }
    }
}

@Composable
private fun ReelPage(
    article: Article,
    next: Article?,
    isActive: Boolean,
    canRestart: Boolean,
    isBookmarked: Boolean,
    onRead: () -> Unit,
    onNext: () -> Unit,
    onRestart: () -> Unit,
    onBookmark: () -> Unit,
    onImage: () -> Unit,
) {
    val context = LocalContext.current
    BoxWithConstraints(Modifier.fillMaxSize().background(Backdrop)) {
        val imageHeight = maxHeight * 0.55f
        // خلفية مشتقة من الصورة نفسها (مموّهة) بدل السواد.
        if (!article.imageUrl.isNullOrBlank()) {
            AsyncImage(
                model = article.imageUrl,
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().blur(60.dp).graphicsLayer { alpha = 0.55f },
            )
            LiveShot(article, isActive, Modifier.fillMaxWidth().height(imageHeight))
        } else {
            Image(
                painterResource(R.drawable.sabq_logo),
                contentDescription = null,
                colorFilter = ColorFilter.tint(Color.White.copy(alpha = 0.16f)),
                modifier = Modifier.align(Alignment.Center).size(90.dp),
            )
        }
        Box(
            Modifier.fillMaxSize().background(
                Brush.verticalGradient(
                    0f to Color.Black.copy(alpha = 0.42f),
                    0.2f to Color.Transparent,
                    0.42f to Color.Transparent,
                    1f to Color.Black.copy(alpha = 0.5f),
                ),
            ),
        )
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(start = 18.dp, end = 18.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp),
        ) {
            Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Box(Modifier.width(14.dp).height(2.dp).background(GoldRule))
                        Text(article.categoryLabel.ifBlank { article.category.title }, color = Color.White, fontSize = 11.sp)
                        Text("·", color = Color.White, fontSize = 11.sp)
                        Text(article.dateFormatted, color = Color.White.copy(alpha = 0.7f), fontSize = 11.sp)
                    }
                    Text(
                        article.title,
                        color = Color.White,
                        fontSize = 28.sp,
                        lineHeight = 38.sp,
                        fontWeight = FontWeight.Bold,
                        maxLines = 5,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.semantics { heading() },
                    )
                    val excerpt = article.excerpt.trim()
                    if (excerpt.isNotEmpty()) {
                        Text(excerpt, color = Color.White.copy(alpha = 0.8f), fontSize = 15.sp, lineHeight = 23.sp, maxLines = 3, overflow = TextOverflow.Ellipsis)
                    }
                    Row(
                        Modifier.heightIn(min = 44.dp).clip(RoundedCornerShape(8.dp)).clickable(onClick = onRead),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text("اقرأ الخبر كاملاً", color = Gold, fontSize = 14.sp, fontWeight = FontWeight.SemiBold)
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, null, tint = Gold, modifier = Modifier.size(16.dp))
                    }
                }
                Column(Modifier.padding(bottom = 42.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (!article.imageUrl.isNullOrBlank()) RailIcon(Icons.Filled.OpenInFull, "عرض الصورة كاملة", onImage)
                    val url = article.articleUrl ?: article.slug?.let { "https://sabq.org/article/$it" }
                    if (url != null) RailIcon(Icons.Outlined.IosShare, "مشاركة الخبر") {
                        val send = Intent(Intent.ACTION_SEND).apply {
                            type = "text/plain"
                            putExtra(Intent.EXTRA_TEXT, "${article.title}\n$url")
                        }
                        runCatching { context.startActivity(Intent.createChooser(send, "مشاركة")) }
                    }
                    RailIcon(
                        if (isBookmarked) Icons.Filled.Bookmark else Icons.Filled.BookmarkBorder,
                        if (isBookmarked) "إزالة الخبر من المحفوظات" else "حفظ الخبر",
                        onBookmark,
                    )
                }
            }
            NextPreview(next, canRestart, onNext, onRestart)
        }
    }
}

/**
 * «اللقطة الحيّة» المبسّطة: الصورة الأفقية أعلى الشاشة بتكبير محدود تبدأ من نقطة
 * تركيز المحرر ثم تمسح المشهد ببطء ذهابًا وإيابًا (iOS `ReelLiveShot`).
 */
@Composable
private fun LiveShot(article: Article, isActive: Boolean, modifier: Modifier) {
    val transition = rememberInfiniteTransition(label = "reel-pan")
    val t by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(12_000, easing = LinearEasing), RepeatMode.Reverse),
        label = "pan",
    )
    val focalX = article.focalPoint?.x ?: 0.5f
    val pan = if (isActive) t else 0.5f
    Box(modifier) {
        FocalCachedAsyncImage(
            url = article.imageUrl,
            focalPoint = article.focalPoint,
            modifier = Modifier.fillMaxSize().graphicsLayer {
                scaleX = 1.35f
                scaleY = 1.35f
                // من موضع التركيز نحو الطرفين بهدوء.
                translationX = (focalX - 0.5f) * -size.width * 0.2f + (pan - 0.5f) * size.width * 0.22f
            },
        )
        Box(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().height(120.dp)
                .background(Brush.verticalGradient(listOf(Color.Transparent, Backdrop.copy(alpha = 0.9f)))),
        )
    }
}

@Composable
private fun RailIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, onClick: () -> Unit) {
    Box(
        Modifier.size(44.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.18f))
            .border(0.7.dp, Color.White.copy(alpha = 0.3f), CircleShape).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, label, tint = Color.White, modifier = Modifier.size(20.dp)) }
}

@Composable
private fun NextPreview(next: Article?, canRestart: Boolean, onNext: () -> Unit, onRestart: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Box(Modifier.fillMaxWidth().height(0.5.dp).background(Color.White.copy(alpha = 0.25f)))
        when {
            next != null -> Row(
                Modifier.fillMaxWidth().heightIn(min = 44.dp).clickable(onClick = onNext)
                    .semantics(mergeDescendants = true) { contentDescription = "الخبر التالي: ${next.title}" },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                FocalCachedAsyncImage(
                    url = next.imageUrl,
                    focalPoint = next.focalPoint,
                    modifier = Modifier.width(36.dp).height(40.dp).clip(RoundedCornerShape(4.dp)),
                )
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text("اسحب للأعلى · الخبر التالي", color = Color.White.copy(alpha = 0.55f), fontSize = 10.sp)
                    Text(next.title, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Icon(Icons.Filled.KeyboardDoubleArrowUp, null, tint = Color.White, modifier = Modifier.size(18.dp))
            }
            canRestart -> Row(
                Modifier.heightIn(min = 44.dp).clickable(onClick = onRestart),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.Filled.Replay, null, tint = Color.White.copy(alpha = 0.75f), modifier = Modifier.size(14.dp))
                Text("وصلت إلى آخر الأخبار · العودة إلى البداية", color = Color.White.copy(alpha = 0.75f), fontSize = 12.sp)
            }
            else -> Text("هذا آخر خبر متاح · اقرأ التفاصيل أو عد للرئيسية", color = Color.White.copy(alpha = 0.65f), fontSize = 12.sp, modifier = Modifier.heightIn(min = 44.dp))
        }
    }
}
