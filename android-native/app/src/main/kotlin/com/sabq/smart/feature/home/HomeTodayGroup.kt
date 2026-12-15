package com.sabq.smart.feature.home

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.unit.dp
import com.sabq.smart.ui.components.LocalSabqFlatSurface
import com.sabq.smart.ui.components.sabqNewsSurface
import com.sabq.smart.ui.theme.SabqTheme

/**
 * كتلة «اليوم» — نظير iOS `HomeTodayGroup` (HomeRefresh.swift، اعتماد المالك
 * 2026-11-24): الرياضة والاقتصاد والبطولات وروشن في سطح أبيض واحد بفواصل
 * رفيعة بدل بطاقات متتالية. الشريحة التي لا بيانات لها ترسم صفرًا فلا يُرسم
 * لها فاصل، وإن فرغت كلها لا يظهر السطح.
 */
@Composable
fun HomeTodayGroup(content: @Composable () -> Unit) {
    val separator = SabqTheme.colors.separator
    val shape = androidx.compose.foundation.shape.RoundedCornerShape(SabqTheme.dimens.cardRadius)
    // مواضع الفواصل (أعلى كل شريحة ظاهرة بعد الأولى) تُحسب في القياس وتُرسم فوق المحتوى.
    val dividerYs = remember { FloatHolder() }
    val inset = 16.dp
    Layout(
        content = {
            CompositionLocalProvider(LocalSabqFlatSurface provides true) { content() }
        },
        modifier = Modifier
            .fillMaxWidth()
            .sabqNewsSurface(shape)
            .background(SabqTheme.colors.surface, shape)
            .drawWithContent {
                drawContent()
                val insetPx = inset.toPx()
                dividerYs.values.forEach { y ->
                    drawLine(separator, Offset(insetPx, y), Offset(size.width - insetPx, y), strokeWidth = 1f)
                }
            },
    ) { measurables, constraints ->
        val placeables = measurables.map { it.measure(constraints.copy(minHeight = 0)) }
        val ys = mutableListOf<Float>()
        var y = 0
        val positions = placeables.map { p ->
            if (p.height > 0 && y > 0) ys += y.toFloat()
            val top = y
            y += p.height
            top
        }
        dividerYs.values = ys
        layout(constraints.maxWidth, y) {
            placeables.forEachIndexed { i, p -> p.placeRelative(0, positions[i]) }
        }
    }
}

private class FloatHolder { var values: List<Float> = emptyList() }
