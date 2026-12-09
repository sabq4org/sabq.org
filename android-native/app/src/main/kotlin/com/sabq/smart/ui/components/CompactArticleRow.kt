package com.sabq.smart.ui.components

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.sabq.smart.data.Article
import com.sabq.smart.ui.theme.SabqTheme

/**
 * iOS [CompactArticleRow] classic layout (SabqComponents.swift,
 * `NewsRowStyle`): العنوان 16 متوسط في ثلاثة أسطر وتحته شارة القسم ووقت
 * النشر على الطرف القائد، والمصغّرة 104×78 بزوايا 8 وإطار رفيع على الطرف
 * الآخر. الحفظ بالضغط المطوّل كقائمة السياق في iOS.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun CompactArticleRow(
    article: Article,
    isBookmarked: Boolean,
    onBookmark: () -> Unit,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    /** صفحة التصنيف تسمّي القسم في رأسها فلا تكرره البطاقات (#1642). */
    showsCategory: Boolean = true,
    /** الصورة على الطرف القائد (يمين الصف) — iOS `thumbnailFirst` في «آخر الأخبار». */
    thumbnailFirst: Boolean = false,
    /** وسوم نصية بلا كبسولة (الرئيسية المحسّنة، iOS `homeRefresh`). */
    plainTags: Boolean = false,
) {
    // حالة القراءة على هذا الجهاز (iOS OpenedArticlesStore): المقروء بوزن أخف
    // ولون ثانوي وعلامة ✓، والمحدَّث بعد القراءة يحمل «محدّث».
    val opened = com.sabq.smart.data.OpenedArticlesStore.status(article)
    val isOpened = opened == com.sabq.smart.data.OpenedArticlesStore.Status.Opened
    val haptics = rememberSabqHaptics()
    val thumbShape = RoundedCornerShape(SabqTheme.dimens.thumbnailRadius)
    val bookmarkLabel = if (isBookmarked) "إزالة من المحفوظات" else "حفظ المقال"

    Row(
        modifier = modifier
            .combinedClickable(
                onClick = onClick,
                onLongClick = {
                    haptics.light()
                    onBookmark()
                },
                onLongClickLabel = bookmarkLabel,
            )
            .semantics {
                customActions = listOf(
                    CustomAccessibilityAction(bookmarkLabel) { onBookmark(); true },
                )
            }
            .padding(vertical = 16.dp),
        verticalAlignment = Alignment.Top,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (thumbnailFirst) RowThumbnail(article, thumbShape)
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = article.title,
                style = if (isOpened) {
                    SabqTheme.typography.compactCardTitle.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.Normal)
                } else {
                    SabqTheme.typography.compactCardTitle
                },
                color = if (isOpened) SabqTheme.colors.secondaryInk else SabqTheme.colors.ink,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                val categoryTitle = article.categoryLabel.ifBlank { article.category.title }
                if (showsCategory) {
                    if (plainTags) HomeTextTag(categoryTitle) else SabqCategoryPill(title = categoryTitle)
                }
                if (article.isInfographic) {
                    SabqCategoryPill(title = "إنفوجرافيك", fillAlpha = 0.12f)
                }
                if (article.isBreaking) BreakingPill()
                val isFresh = opened == com.sabq.smart.data.OpenedArticlesStore.Status.Unseen &&
                    isFreshlyPublished(article)
                when {
                    opened == com.sabq.smart.data.OpenedArticlesStore.Status.Updated -> Text(
                        text = "محدّث",
                        style = SabqTheme.typography.metaSmall,
                        color = SabqTheme.colors.primaryEnd,
                        maxLines = 1,
                    )
                    isFresh && plainTags -> HomeTextTag("جديد", tint = SabqTheme.colors.success, dot = true)
                    else -> {
                        Text(
                            text = article.dateFormatted,
                            style = SabqTheme.typography.metaSmall,
                            color = SabqTheme.colors.tertiaryInk,
                            maxLines = 1,
                        )
                        if (isOpened) {
                            Text(
                                text = "✓",
                                style = SabqTheme.typography.metaSmall,
                                color = SabqTheme.colors.tertiaryInk,
                                modifier = Modifier.semantics { contentDescription = "سبق فتحه" },
                            )
                        }
                    }
                }
            }
        }

        if (!thumbnailFirst) RowThumbnail(article, thumbShape)
    }
}

@Composable
private fun RowThumbnail(article: Article, thumbShape: RoundedCornerShape) {
        Box(
            modifier = Modifier
                .size(width = SabqTheme.dimens.rowThumbWidth, height = SabqTheme.dimens.rowThumbHeight)
                .clip(thumbShape)
                .background(SabqTheme.colors.paleFill)
                .border(0.75.dp, SabqTheme.colors.separator, thumbShape),
        ) {
            if (!article.imageUrl.isNullOrBlank()) {
                FocalCachedAsyncImage(
                    url = article.imageUrl,
                    focalPoint = article.focalPoint,
                    modifier = Modifier.fillMaxSize(),
                )
            } else {
                Icon(
                    imageVector = article.category.icon,
                    contentDescription = null,
                    tint = SabqTheme.colors.tertiaryInk.copy(alpha = 0.5f),
                    modifier = Modifier
                        .size(26.dp)
                        .align(Alignment.Center),
                )
            }

            if (article.isAiGeneratedImage) {
                AIImageBadge(
                    model = article.aiImageModel,
                    sizeScale = 0.65f,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(4.dp),
                )
            }
        }
}

/** وسم نصي بلا كبسولة — iOS `HomeTextTag`: القسم بالأزرق، و«جديد» بالأخضر بنقطة. */
@Composable
fun HomeTextTag(text: String, tint: androidx.compose.ui.graphics.Color = SabqTheme.colors.primaryEnd, dot: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        if (dot) Box(Modifier.size(6.dp).clip(androidx.compose.foundation.shape.CircleShape).background(tint))
        Text(text = text, style = SabqTheme.typography.metaSmall.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold), color = tint, maxLines = 1)
    }
}

/** نُشر خلال آخر 10 دقائق (iOS Article.freshPublishWindow). */
private fun isFreshlyPublished(article: Article): Boolean {
    val published = com.sabq.smart.feature.home.HomeLatestLayout.publishedInstant(article) ?: return false
    val age = System.currentTimeMillis() / 1000 - published.epochSecond
    return age in -60..600
}
