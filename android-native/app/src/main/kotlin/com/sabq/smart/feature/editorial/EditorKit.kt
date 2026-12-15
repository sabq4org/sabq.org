package com.sabq.smart.feature.editorial

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.PriorityHigh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sabq.smart.R
import com.sabq.smart.ui.theme.SabqTheme

// «محرر بشكل الويب» — التصور المعتمد 12-07
// (https://claude.ai/artifact/XTjzgC2WeGydrw5scYa63w)، مرآة iOS `EditorKit.swift`.
// كل شاشات الإدخال (محرر المدير العام، إضافة الخبر، طلب التعديل واستعراضه)
// تُبنى من هذه القطع فقط: بطاقة رأس، «قبل النشر»، بطاقات بيضاء ناعمة، حبوب،
// صفوف بعنوان جانبي، وشريط سفلي ثابت فيه الفعل الأهم، و«حِبر».

internal object Ed {
    @Composable fun ink(): Color = if (SabqTheme.colors.isDark) Color(0xFFE8EEF4) else Color(0xFF1B2B3A)
    @Composable fun body(): Color = if (SabqTheme.colors.isDark) Color(0xFFC9D3DE) else Color(0xFF3A4B5C)
    @Composable fun muted(): Color = if (SabqTheme.colors.isDark) Color(0xFFA6B5C4) else Color(0xFF55667A)
    @Composable fun faint(): Color = if (SabqTheme.colors.isDark) Color(0xFF7D8B9A) else Color(0xFF8A99AA)
    @Composable fun placeholder(): Color = if (SabqTheme.colors.isDark) Color(0xFF5F6D7C) else Color(0xFFA6B3C2)
    @Composable fun line(): Color = if (SabqTheme.colors.isDark) Color(0xFF26323F) else Color(0xFFE1E8F0)
    @Composable fun card(): Color = if (SabqTheme.colors.isDark) Color(0xFF16202B) else Color.White
    @Composable fun well(): Color = if (SabqTheme.colors.isDark) Color(0xFF0F1720) else Color(0xFFF4F7FB)
    @Composable fun warnLine(): Color = if (SabqTheme.colors.isDark) Color(0xFF4A3A1C) else Color(0xFFF3E3C2)
    val violet = Color(0xFF7B6CF6)
}

internal data class EdCheck(val id: String, val label: String, val ok: Boolean)

internal data class EdTip(val text: String, val actionTitle: String? = null, val action: (() -> Unit)? = null)

/**
 * هيكل الشاشة: خلفية فاتحة، عمود يمرَّر بفجوة 12، ثم في الأسفل «حِبر» فوق
 * الشريط الثابت. الشريط يرتفع مع الكيبورد.
 */
@Composable
internal fun EdScreen(
    bottom: (@Composable ColumnScope.() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(Modifier.fillMaxSize().background(Dash.canvas())) {
        Column(
            Modifier
                .weight(1f)
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .statusBarsPadding()
                .padding(horizontal = 14.dp)
                .padding(top = 4.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            content = content,
        )
        if (bottom != null) {
            Column(Modifier.fillMaxWidth().imePadding(), content = bottom)
        }
    }
}

/** بطاقة بيضاء ناعمة (حافة 20 وظل خفيف) مع عنوان اختياري وسطر صغير بجانبه. */
@Composable
internal fun EdCard(
    title: String? = null,
    trailing: String? = null,
    trailingContent: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .shadow(3.dp, RoundedCornerShape(20.dp), ambientColor = Dash.shadow, spotColor = Dash.shadow)
            .clip(RoundedCornerShape(20.dp))
            .background(Ed.card())
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (title != null) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    title,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = Ed.ink(),
                    modifier = Modifier.weight(1f).semantics { heading() },
                )
                if (trailingContent != null) {
                    trailingContent()
                } else if (trailing != null) {
                    Text(trailing, fontSize = 12.sp, color = Ed.faint())
                }
            }
        }
        content()
    }
}

/** عنوان صغير رمادي فوق الحقل، وعدّاد الأحرف في الطرف الآخر. */
@Composable
internal fun EdFieldLabel(text: String, counter: String? = null) {
    Row(Modifier.fillMaxWidth()) {
        Text(text, fontSize = 12.sp, color = Ed.faint(), modifier = Modifier.weight(1f))
        if (counter != null) {
            Text(counter, fontSize = 12.sp, color = Ed.faint(), style = TextStyle(textDirection = TextDirection.Ltr))
        }
    }
}

@Composable
internal fun EdHairline() {
    Box(Modifier.fillMaxWidth().height(1.dp).background(Dash.hairline()))
}

internal enum class EdPillStyle { Outline, Soft, Blue }

/** زر حبة (دائري الطرفين). */
@Composable
internal fun EdPill(
    title: String,
    style: EdPillStyle = EdPillStyle.Outline,
    loading: Boolean = false,
    enabled: Boolean = true,
    icon: String? = null,
    onClick: () -> Unit,
) {
    val fg = when (style) {
        EdPillStyle.Outline -> Ed.ink()
        EdPillStyle.Soft -> Dash.link()
        EdPillStyle.Blue -> Color.White
    }
    val bg = when (style) {
        EdPillStyle.Outline -> Ed.card()
        EdPillStyle.Soft -> Dash.blueSoft()
        EdPillStyle.Blue -> Dash.blue
    }
    val stroke = when (style) {
        EdPillStyle.Outline -> Ed.line()
        EdPillStyle.Soft -> Dash.blueSoft()
        EdPillStyle.Blue -> Dash.blue
    }
    Row(
        Modifier
            .heightIn(min = 36.dp)
            .clip(CircleShape)
            .background(bg)
            .border(1.dp, stroke, CircleShape)
            .clickable(enabled = enabled && !loading, onClick = onClick)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (loading) {
            CircularProgressIndicator(color = fg, strokeWidth = 2.dp, modifier = Modifier.size(12.dp))
        } else if (icon != null) {
            Text(icon, fontSize = 12.sp, color = fg)
        }
        Text(title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (enabled) fg else fg.copy(alpha = 0.5f), maxLines = 1)
    }
}

/** صف حبوب يلتف إلى سطر جديد عند الضيق. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun EdPillRow(content: @Composable () -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) { content() }
}

/** الزر المتدرج «تحرير وتوليد شامل»: اللمسة الجريئة الوحيدة في الشاشة. */
@Composable
internal fun EdGradientButton(title: String, loading: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) {
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val colors = if (rtl) listOf(Ed.violet, Dash.blue) else listOf(Dash.blue, Ed.violet)
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(Brush.horizontalGradient(colors))
            .clickable(enabled = enabled && !loading, onClick = onClick)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center,
    ) {
        if (loading) {
            CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
            Spacer(Modifier.size(8.dp))
        } else {
            Text("✦ ", fontSize = 15.sp, color = Color.White)
        }
        Text(title, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Color.White.copy(alpha = if (enabled) 1f else 0.6f))
    }
}

/** بطاقة الرأس: رجوع، اسم الشاشة، شارة الحالة، «تم الحفظ»، و⋯. */
@Composable
internal fun EdHeaderCard(
    title: String,
    status: String? = null,
    tone: DashTone = DashTone.Gray,
    savedText: String? = null,
    close: Boolean = false,
    onBack: () -> Unit,
    menu: (@Composable ColumnScope.(close: () -> Unit) -> Unit)? = null,
) {
    Row(
        Modifier
            .fillMaxWidth()
            .shadow(3.dp, RoundedCornerShape(20.dp), ambientColor = Dash.shadow, spotColor = Dash.shadow)
            .clip(RoundedCornerShape(20.dp))
            .background(Ed.card())
            .padding(horizontal = 10.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            Modifier.size(44.dp).clip(CircleShape).clickable(onClick = onBack).semantics {
                contentDescription = if (close) "إغلاق" else "رجوع"
            },
            contentAlignment = Alignment.Center,
        ) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(Ed.well()), contentAlignment = Alignment.Center) {
                Icon(
                    if (close) Icons.Filled.Close else Icons.AutoMirrored.Filled.ArrowBack,
                    contentDescription = null,
                    tint = Ed.ink(),
                    modifier = Modifier.size(20.dp),
                )
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    title,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold,
                    color = Ed.ink(),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f, fill = false).semantics { heading() },
                )
                if (status != null) DashPill(DashPillSpec(status, tone))
            }
            if (savedText != null) Text(savedText, fontSize = 11.5.sp, color = DashTone.Green.fg())
        }
        if (menu != null) {
            var open by remember { mutableStateOf(false) }
            Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) {
                Box(
                    Modifier.size(40.dp).clip(CircleShape).background(Ed.well()).clickable { open = true }
                        .semantics { contentDescription = "خيارات أخرى" },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.MoreHoriz, contentDescription = null, tint = Ed.ink(), modifier = Modifier.size(20.dp))
                }
                DropdownMenu(expanded = open, onDismissRequest = { open = false }) { menu { open = false } }
            }
        }
    }
}

/** «قبل النشر»: شريط تقدم وشرائح فحص في عمودين. */
@Composable
internal fun EdReadinessCard(checks: List<EdCheck>, title: String = "قبل النشر") {
    val done = checks.count { it.ok }
    EdCard(title = title, trailing = "$done من ${checks.size} جاهز") {
        Box(Modifier.fillMaxWidth().height(6.dp).clip(CircleShape).background(Dash.hairline())) {
            val fraction = if (checks.isEmpty()) 0f else done.toFloat() / checks.size
            Box(Modifier.fillMaxWidth(fraction).height(6.dp).clip(CircleShape).background(Dash.blue))
        }
        checks.chunked(2).forEach { pair ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                pair.forEach { check -> EdCheckChip(check, Modifier.weight(1f)) }
                if (pair.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun EdCheckChip(check: EdCheck, modifier: Modifier) {
    val shape = RoundedCornerShape(14.dp)
    Row(
        modifier
            .heightIn(min = 38.dp)
            .clip(shape)
            .background(if (check.ok) DashTone.Green.bg() else Ed.card())
            .border(1.dp, if (check.ok) Color.Transparent else Ed.warnLine(), shape)
            .padding(horizontal = 10.dp)
            .semantics(mergeDescendants = true) { contentDescription = "${check.label}: ${if (check.ok) "جاهز" else "ناقص"}" },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            Modifier.size(20.dp).clip(CircleShape).background(if (check.ok) DashTone.Green.fg() else DashTone.Amber.bg()),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                if (check.ok) Icons.Filled.Check else Icons.Filled.PriorityHigh,
                contentDescription = null,
                tint = if (check.ok) Color.White else DashTone.Amber.fg(),
                modifier = Modifier.size(12.dp),
            )
        }
        Text(
            check.label,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (check.ok) DashTone.Green.fg() else DashTone.Amber.fg(),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** صف بعنوان جانبي رمادي ثابت العرض وقيمة عريضة، وفاصل رفيع تحته. */
@Composable
internal fun EdSideRow(label: String, divider: Boolean = true, content: @Composable RowScope.() -> Unit) {
    Column {
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(label, fontSize = 13.5.sp, color = Ed.muted(), modifier = Modifier.widthIn(min = 84.dp, max = 84.dp))
            Spacer(Modifier.size(10.dp))
            Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, content = content)
        }
        if (divider) EdHairline()
    }
}

/** قيمة صف قابلة للضغط مع سهم اختيار. */
@Composable
internal fun RowScope.EdRowValue(text: String, placeholder: Boolean = false, onClick: () -> Unit) {
    Row(
        Modifier.weight(1f).heightIn(min = 44.dp).clickable(onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text,
            fontSize = 14.5.sp,
            fontWeight = if (placeholder) FontWeight.Normal else FontWeight.SemiBold,
            color = if (placeholder) Ed.placeholder() else Ed.ink(),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        Icon(Icons.Filled.KeyboardArrowDown, contentDescription = null, tint = Ed.placeholder(), modifier = Modifier.size(18.dp))
    }
}

/** مفتاح مقسّم بشكل حبة: المحدد أزرق بنص أبيض. */
@Composable
internal fun EdSegmented(options: List<Pair<String, String>>, selected: String, modifier: Modifier = Modifier, onSelect: (String) -> Unit) {
    Row(
        modifier.fillMaxWidth().clip(CircleShape).background(Ed.well()).padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        options.forEach { (id, title) ->
            val on = id == selected
            Box(
                Modifier
                    .weight(1f)
                    .heightIn(min = 36.dp)
                    .clip(CircleShape)
                    .background(if (on) Dash.blue else Color.Transparent)
                    .clickable { onSelect(id) }
                    .semantics { this.selected = on },
                contentAlignment = Alignment.Center,
            ) {
                Text(title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (on) Color.White else Ed.muted())
            }
        }
    }
}

@Composable
internal fun EdToggleRow(title: String, checked: Boolean, divider: Boolean = true, onChange: (Boolean) -> Unit) {
    Column {
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(title, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, color = Ed.ink(), modifier = Modifier.weight(1f))
            Switch(
                checked = checked,
                onCheckedChange = onChange,
                colors = SwitchDefaults.colors(checkedTrackColor = Dash.blue, checkedThumbColor = Color.White),
            )
        }
        if (divider) EdHairline()
    }
}

/** حقل نص بلا إطار داخل بطاقة (العنوان الكبير، الوصف، الموجز). */
@Composable
internal fun EdTextArea(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    size: Int = 15,
    bold: Boolean = false,
    minLines: Int = 1,
    maxLines: Int = 8,
) {
    val style = TextStyle(
        fontSize = size.sp,
        lineHeight = (size * 1.6f).sp,
        fontWeight = if (bold) FontWeight.Bold else FontWeight.Normal,
        color = if (bold) Ed.ink() else Ed.body(),
    )
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        textStyle = style,
        minLines = minLines,
        maxLines = maxLines,
        cursorBrush = SolidColor(Dash.blue),
        modifier = Modifier.fillMaxWidth(),
        decorationBox = { inner ->
            Box {
                if (value.isEmpty()) Text(placeholder, style = style.copy(color = Ed.placeholder()))
                inner()
            }
        },
    )
}

/** حقل نص في بئر رمادي خفيف (SEO، رابط الصورة، السبب). */
@Composable
internal fun EdWellField(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    minLines: Int = 1,
    maxLines: Int = 3,
    ltr: Boolean = false,
    trailing: (@Composable () -> Unit)? = null,
) {
    val style = TextStyle(
        fontSize = 14.sp,
        lineHeight = 22.sp,
        color = Ed.ink(),
        textDirection = if (ltr) TextDirection.Ltr else TextDirection.Content,
    )
    Row(
        Modifier.fillMaxWidth().heightIn(min = 44.dp).clip(RoundedCornerShape(12.dp)).background(Ed.well())
            .padding(start = 12.dp, end = if (trailing != null) 0.dp else 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        BasicTextField(
            value = value,
            onValueChange = onValueChange,
            textStyle = style,
            minLines = minLines,
            maxLines = maxLines,
            cursorBrush = SolidColor(Dash.blue),
            modifier = Modifier.weight(1f).padding(vertical = 10.dp),
            decorationBox = { inner ->
                Box {
                    if (value.isEmpty()) Text(placeholder, style = style.copy(color = Ed.placeholder()))
                    inner()
                }
            },
        )
        trailing?.invoke()
    }
}

/** الشريط السفلي الثابت: الجاهزية، عدد الكلمات/حالة الحفظ، ثم «مسودة» و«نشر». */
@Composable
internal fun EdBottomBar(
    primaryTitle: String,
    onPrimary: () -> Unit,
    ready: String? = null,
    meta: String? = null,
    secondaryTitle: String? = null,
    onSecondary: (() -> Unit)? = null,
    secondaryLoading: Boolean = false,
    primaryLoading: Boolean = false,
    primaryDisabled: Boolean = false,
) {
    Column(Modifier.fillMaxWidth().background(Ed.card().copy(alpha = 0.97f))) {
        EdHairline()
        Row(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (ready != null) {
                Text(
                    ready,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = Dash.link(),
                    modifier = Modifier.clip(CircleShape).background(Dash.blueSoft()).padding(horizontal = 10.dp, vertical = 5.dp),
                )
            }
            Text(meta.orEmpty(), fontSize = 11.5.sp, color = Ed.faint(), maxLines = 2, modifier = Modifier.weight(1f))
            if (secondaryTitle != null && onSecondary != null) {
                val shape = RoundedCornerShape(14.dp)
                Row(
                    Modifier.heightIn(min = 44.dp).clip(shape).background(Ed.card()).border(1.dp, Ed.line(), shape)
                        .clickable(enabled = !primaryLoading && !secondaryLoading, onClick = onSecondary)
                        .padding(horizontal = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (secondaryLoading) CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(12.dp))
                    Text(secondaryTitle, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = Ed.ink())
                }
            }
            val shape = RoundedCornerShape(14.dp)
            Box(
                Modifier.heightIn(min = 44.dp).widthIn(min = 96.dp).clip(shape)
                    .background(if (primaryDisabled) Dash.blue.copy(alpha = 0.5f) else Dash.blue)
                    .clickable(enabled = !primaryDisabled && !primaryLoading && !secondaryLoading, onClick = onPrimary)
                    .padding(horizontal = 16.dp),
                contentAlignment = Alignment.Center,
            ) {
                if (primaryLoading) {
                    CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                } else {
                    Text(primaryTitle, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = Color.White, maxLines = 1)
                }
            }
        }
    }
}

/**
 * بوت المحرر «حِبر»: يطفو فوق الشريط السفلي في الزاوية اليسرى، عليه عدد
 * الملاحظات، وبضغطة يفتح فقاعة فيها أول ملاحظة وفعلها. لا يمنع الحفظ أبدًا.
 */
@Composable
internal fun EdBot(count: Int, tip: EdTip?) {
    var open by remember { mutableStateOf(false) }
    val bob by rememberInfiniteTransition(label = "hibr").animateFloat(
        initialValue = 0f,
        targetValue = -5f,
        animationSpec = infiniteRepeatable(tween(1500), RepeatMode.Reverse),
        label = "bob",
    )
    Column(
        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp),
        horizontalAlignment = Alignment.End,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        AnimatedVisibility(visible = open && tip != null, enter = fadeIn(), exit = fadeOut()) {
            if (tip != null) {
                Column(
                    Modifier
                        .widthIn(max = 290.dp)
                        .shadow(12.dp, RoundedCornerShape(18.dp), ambientColor = Dash.shadow, spotColor = Dash.shadow)
                        .clip(RoundedCornerShape(18.dp))
                        .background(Ed.card())
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text("حِبر", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = Dash.blue)
                    Text(tip.text, fontSize = 13.5.sp, color = Ed.ink(), lineHeight = 22.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (tip.actionTitle != null && tip.action != null) {
                            EdPill(tip.actionTitle, EdPillStyle.Blue) { open = false; tip.action.invoke() }
                        }
                        EdPill("لاحقًا") { open = false }
                    }
                }
            }
        }
        Box(
            Modifier.size(64.dp, 68.dp).clickable(enabled = tip != null) { open = !open }
                .semantics { contentDescription = if (count > 0) "حِبر: $count ملاحظات" else "حِبر" },
        ) {
            Image(
                painterResource(R.drawable.editor_bot_zip),
                contentDescription = null,
                modifier = Modifier.size(58.dp, 62.dp).align(Alignment.Center).offset(y = bob.dp),
            )
            if (count > 0) {
                Box(
                    Modifier.align(Alignment.TopEnd).size(22.dp).clip(CircleShape).background(Color.White).padding(2.dp)
                        .clip(CircleShape).background(Dash.blue),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("$count", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = Color.White)
                }
            }
        }
    }
}

/** شريط خطأ فوق الشريط السفلي. */
@Composable
internal fun EdErrorStrip(text: String) {
    Text(
        text,
        fontSize = 12.5.sp,
        fontWeight = FontWeight.SemiBold,
        color = DashTone.Red.fg(),
        modifier = Modifier.fillMaxWidth().background(DashTone.Red.bg()).padding(horizontal = 14.dp, vertical = 8.dp),
    )
}
