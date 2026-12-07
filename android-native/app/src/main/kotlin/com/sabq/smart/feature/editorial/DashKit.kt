package com.sabq.smart.feature.editorial

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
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
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sabq.smart.ui.theme.SabqTheme
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// «لوحة واحدة، قائمة واحدة» — التصور المعتمد 12-07
// (https://claude.ai/artifact/WuN3LBWeD8Yz9uWzhH8ZyH)، مرآة iOS `DashKit.swift`.
// كل لوحات الأدوار تُبنى من هذه القطع فقط: رأس، «ما يخصك الآن» أرقامها هي
// التنقل، صف شرائح واحد، بطاقات بنود بنفس الشكل، ثم «إعدادات اللوحة».

internal object Dash {
    @Composable fun canvas(): Color = if (SabqTheme.colors.isDark) SabqTheme.colors.background else Color(0xFFF4F7FB)
    @Composable fun heroStart(): Color = if (SabqTheme.colors.isDark) Color(0xFF162638) else Color(0xFFE2F2FD)
    @Composable fun heroEnd(): Color = if (SabqTheme.colors.isDark) Color(0xFF1C2138) else Color(0xFFEEF1FE)
    val blue = Color(0xFF1E9BE6)
    @Composable fun blueSoft(): Color = if (SabqTheme.colors.isDark) Color(0xFF152B3F) else Color(0xFFE6F4FD)
    @Composable fun link(): Color = if (SabqTheme.colors.isDark) Color(0xFF5CC4FF) else Color(0xFF0B6FA8)
    @Composable fun hairline(): Color = if (SabqTheme.colors.isDark) Color(0xFF1F2B38) else Color(0xFFEEF2F6)
    val shadow = Color(0x141B2B3A)

    /** «الاثنين 7 ديسمبر · المدير العام»: أرقام لاتينية وتقويم ميلادي. */
    fun eyebrow(role: String, now: Date = Date()): String {
        val f = SimpleDateFormat("EEEE d MMMM", Locale.forLanguageTag("ar-u-nu-latn-ca-gregory"))
        return "${f.format(now)} · $role"
    }
}

/** شارة البند: خلفية هادئة ونص أغمق من العائلة نفسها. */
internal enum class DashTone {
    Amber, Blue, Indigo, Red, Green, Gray;

    @Composable fun fg(): Color {
        val dark = SabqTheme.colors.isDark
        return when (this) {
            Amber -> if (dark) Color(0xFFFBBF24) else Color(0xFF946000)
            Blue -> if (dark) Color(0xFF5CC4FF) else Color(0xFF0B6FA8)
            Indigo -> if (dark) Color(0xFF818CF8) else Color(0xFF4F46E5)
            Red -> if (dark) Color(0xFFFB7185) else Color(0xFFBF3038)
            Green -> if (dark) Color(0xFF4ADE80) else Color(0xFF13734E)
            Gray -> if (dark) Color(0xFFA6B5C4) else Color(0xFF55667A)
        }
    }

    @Composable fun bg(): Color {
        val dark = SabqTheme.colors.isDark
        return when (this) {
            Amber -> if (dark) Color(0xFF2F2515) else Color(0xFFFFF6E5)
            Blue -> if (dark) Color(0xFF152B3F) else Color(0xFFE6F4FD)
            Indigo -> if (dark) Color(0xFF1C2138) else Color(0xFFEEF1FE)
            Red -> if (dark) Color(0xFF351820) else Color(0xFFFDECEF)
            Green -> if (dark) Color(0xFF14291F) else Color(0xFFE8F6EF)
            Gray -> if (dark) Color(0xFF1A2430) else Color(0xFFF0F3F7)
        }
    }
}

internal data class DashTile(val id: String, val count: Int, val label: String)
internal data class DashChip(val id: String, val title: String, val count: Int?)
// الترتيب حسب النشاط (طلبه 12-07): ما فيه عدد أولًا، ثم الباقي بترتيبه.
@JvmName("activeFirstTiles")
internal fun List<DashTile>.activeFirst(): List<DashTile> = filter { it.count > 0 } + filter { it.count <= 0 }

@JvmName("activeFirstChips")
internal fun List<DashChip>.activeFirst(): List<DashChip> = filter { (it.count ?: 0) > 0 } + filter { (it.count ?: 0) <= 0 }

internal data class DashPillSpec(val text: String, val tone: DashTone)

/** رأس واحد لكل لوحة: سطر صغير بالدور والتاريخ، ثم «لوحة التحكم». */
@Composable
internal fun DashHeader(eyebrow: String, title: String = "لوحة التحكم", modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth().padding(bottom = 2.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(eyebrow, fontSize = 13.sp, color = SabqTheme.colors.secondaryInk)
        Text(
            title,
            fontSize = 28.sp,
            fontWeight = FontWeight.Bold,
            color = SabqTheme.colors.ink,
            modifier = Modifier.semantics { heading() },
        )
    }
}

/**
 * «ما يخصك الآن»: الرقم الكبير، وتحته خانات هي نفسها التنقل (لمس خانة يختار
 * شريحتها). لا شيء ينتظر؟ سطر هادئ بدل «0».
 */
@Composable
internal fun DashHero(
    total: Int,
    unit: String,
    tiles: List<DashTile>,
    selected: String?,
    onSelect: (String) -> Unit,
    label: String = "ما يخصك الآن",
    note: String? = null,
    calmText: String? = "لا شيء ينتظر قرارك الآن",
    footer: List<Pair<String, String>> = emptyList(),
) {
    val colors = SabqTheme.colors
    val shape = RoundedCornerShape(22.dp)
    Column(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Brush.linearGradient(listOf(Dash.heroStart(), Dash.heroEnd())))
            .border(1.dp, Color.White.copy(alpha = if (colors.isDark) 0.06f else 0.9f), shape)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        if (total == 0 && calmText != null) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = Dash.blue, modifier = Modifier.size(22.dp))
                Text(calmText, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = colors.ink)
            }
        } else {
            Column {
                Text(label, fontSize = 13.sp, color = colors.secondaryInk)
                Row(verticalAlignment = Alignment.Bottom) {
                    Text("$total", fontSize = 34.sp, fontWeight = FontWeight.Bold, color = colors.ink)
                    Spacer(Modifier.width(6.dp))
                    Text(unit, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = colors.ink, modifier = Modifier.padding(bottom = 6.dp))
                    Spacer(Modifier.weight(1f))
                    if (note != null) Text(note, fontSize = 12.sp, color = colors.secondaryInk, modifier = Modifier.padding(bottom = 8.dp))
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            tiles.activeFirst().forEach { tile ->
                val on = selected == tile.id
                val tileShape = RoundedCornerShape(14.dp)
                Column(
                    Modifier
                        .weight(1f)
                        .heightIn(min = 58.dp)
                        .shadow(if (on) 6.dp else 0.dp, tileShape, ambientColor = Dash.blue.copy(alpha = 0.25f), spotColor = Dash.blue.copy(alpha = 0.25f))
                        .clip(tileShape)
                        .background(colors.surface.copy(alpha = if (on) 1f else 0.85f))
                        .border(2.dp, if (on) Dash.blue else Color.Transparent, tileShape)
                        .clickable { onSelect(tile.id) }
                        .semantics { this.selected = on }
                        .padding(horizontal = 10.dp, vertical = 9.dp),
                ) {
                    Text(
                        "${tile.count}",
                        fontSize = 22.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (tile.count == 0) colors.tertiaryInk else colors.ink,
                    )
                    Text(tile.label, fontSize = 12.sp, color = colors.secondaryInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        if (footer.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                footer.forEach { (k, v) ->
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(k, fontSize = 12.sp, color = colors.secondaryInk)
                        Text(v, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = colors.ink)
                    }
                }
            }
        }
    }
}

/** صف الشرائح الوحيد في اللوحة. */
@Composable
internal fun DashChipRow(chips: List<DashChip>, selected: String, onSelect: (String) -> Unit) {
    EditorialChipRow(
        options = chips.activeFirst(),
        selected = chips.firstOrNull { it.id == selected } ?: chips.first(),
        title = { it.title },
        count = { it.count },
        onSelect = { onSelect(it.id) },
    )
}

@Composable
internal fun DashPill(spec: DashPillSpec) {
    Text(
        spec.text,
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        color = spec.tone.fg(),
        maxLines = 1,
        modifier = Modifier.clip(CircleShape).background(spec.tone.bg()).padding(horizontal = 10.dp, vertical = 3.dp),
    )
}

/** زر الفعل الأهم في البطاقة: أزرق ممتلئ، أو ناعم إن كان ثانويًا. */
@Composable
internal fun DashActionButton(title: String, soft: Boolean = false, busy: Boolean = false, onClick: () -> Unit) {
    Row(
        Modifier
            .heightIn(min = 40.dp)
            .clip(CircleShape)
            .background(if (soft) Dash.blueSoft() else Dash.blue)
            .clickable(enabled = !busy, onClick = onClick)
            .padding(horizontal = 18.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        val ink = if (soft) Dash.link() else Color.White
        if (busy) CircularProgressIndicator(color = ink, strokeWidth = 2.dp, modifier = Modifier.size(14.dp))
        Text(title, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = ink, maxLines = 1)
    }
}

/** زر ⋯ وقائمته. */
@Composable
internal fun DashMoreButton(busy: Boolean = false, items: @Composable ColumnScope.(close: () -> Unit) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) {
        if (busy) {
            CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
        } else {
            Box(
                Modifier.size(40.dp).clip(CircleShape).background(Dash.canvas()).clickable { open = true },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.MoreHoriz, contentDescription = "إجراءات", tint = SabqTheme.colors.secondaryInk, modifier = Modifier.size(18.dp))
            }
            DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                items { open = false }
            }
        }
    }
}

/** سطح البطاقة: أبيض، حواف 18، ظل خفيف جدًا. */
internal fun Modifier.dashSurface(): Modifier = this
    .shadow(3.dp, RoundedCornerShape(18.dp), ambientColor = Dash.shadow, spotColor = Dash.shadow)
    .clip(RoundedCornerShape(18.dp))

/**
 * بطاقة البند الواحدة لكل اللوحات: شارات، العنوان، من ومتى، ثم `extra`، ثم
 * `actions` (زر أزرق واحد، والباقي تحت ⋯).
 */
@Composable
internal fun DashCard(
    pills: List<DashPillSpec>,
    title: String,
    meta: String,
    extra: @Composable ColumnScope.() -> Unit = {},
    actions: @Composable RowScope.() -> Unit,
) {
    Column(
        Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (pills.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) { pills.forEach { DashPill(it) } }
        }
        Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, lineHeight = 23.sp)
        if (meta.isNotBlank()) {
            Text(meta, fontSize = 12.sp, color = SabqTheme.colors.secondaryInk, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        extra()
        Row(
            Modifier.fillMaxWidth().padding(top = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            content = actions,
        )
    }
}

/** ملاحظة داخل البطاقة (ملاحظة المحرر، الكلمة المحظورة…). */
@Composable
internal fun DashNote(text: String, tone: DashTone = DashTone.Amber, onClick: (() -> Unit)? = null) {
    Text(
        text,
        fontSize = 12.sp,
        color = tone.fg(),
        lineHeight = 18.sp,
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 4.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(tone.bg())
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 10.dp, vertical = 8.dp),
    )
}

/** «لا شيء هنا الآن» لشريحة فارغة. */
@Composable
internal fun DashEmpty(text: String = "لا شيء هنا الآن", detail: String? = null) {
    Column(
        Modifier.fillMaxWidth().padding(vertical = 30.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(Modifier.size(40.dp).clip(CircleShape).background(Dash.blueSoft()), contentAlignment = Alignment.Center) {
            Icon(Icons.Filled.Check, contentDescription = null, tint = Dash.blue, modifier = Modifier.size(20.dp))
        }
        Text(text, fontSize = 14.sp, color = SabqTheme.colors.secondaryInk)
        if (detail != null) Text(detail, fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk)
    }
}

@Composable
internal fun DashLoading() {
    Box(Modifier.fillMaxWidth().heightIn(min = 120.dp), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(color = Dash.blue, strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
    }
}

/** «إعدادات اللوحة»: صفوف داخل مجموعة بيضاء واحدة آخر الصفحة. */
@Composable
internal fun DashSettingsGroup(content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth().padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text("إعدادات اللوحة", fontSize = 13.sp, color = SabqTheme.colors.secondaryInk, modifier = Modifier.padding(horizontal = 4.dp))
        Column(Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface), content = content)
    }
}

@Composable
internal fun DashSettingsDivider() = HorizontalDivider(color = Dash.hairline())

/** صف داخل «إعدادات اللوحة». */
@Composable
internal fun DashSettingsRow(title: String, value: String, busy: Boolean = false, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(enabled = !busy, onClick = onClick).padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, fontSize = 14.sp, color = SabqTheme.colors.ink, modifier = Modifier.weight(1f))
        if (busy) {
            CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(16.dp))
        } else {
            Text(value, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Dash.link())
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, contentDescription = null, tint = SabqTheme.colors.tertiaryInk, modifier = Modifier.size(18.dp))
        }
    }
}
