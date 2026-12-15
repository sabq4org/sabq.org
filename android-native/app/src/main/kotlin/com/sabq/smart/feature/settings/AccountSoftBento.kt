package com.sabq.smart.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.GridView
import androidx.compose.material.icons.filled.NorthWest
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sabq.smart.ui.theme.SabqTheme

/**
 * «حسابي» بالتصميم المعتمد في iOS (#2350 ثم #2398، Soft Editorial Bento):
 * سطح هوية بتدرج سماوي خفيف، مجموعات بيضاء بزوايا 22 وإطار شعري، بلاطات
 * «مساحتي» الثلاث، وشريط «لوحة التحكم» الأزرق. نقل مباشر لمكوّنات
 * SettingsView.swift (AccountPalette وما بعدها) بالقيم نفسها.
 */
internal object AccountPalette {
    private fun c(light: Long, dark: Long, isDark: Boolean) = Color(if (isDark) dark else light)

    val heroBlueBright @Composable get() = c(0xFF1E9BE6, 0xFF3AA9EE, SabqTheme.colors.isDark)
    val heroStart @Composable get() = c(0xFFEBF6FF, 0xFF162638, SabqTheme.colors.isDark)
    val heroEnd @Composable get() = c(0xFFFFFFFF, 0xFF141E29, SabqTheme.colors.isDark)
    val cardBorder @Composable get() = c(0xFFE6EEF6, 0xFF22303E, SabqTheme.colors.isDark)
    val rowDivider @Composable get() = c(0xFFEDF2F7, 0xFF1F2C39, SabqTheme.colors.isDark)

    val brandBg @Composable get() = c(0xFFE8F4FD, 0xFF152B3F, SabqTheme.colors.isDark)
    val skyBg @Composable get() = c(0xFFE6F5FE, 0xFF122A3B, SabqTheme.colors.isDark)
    val skyFg @Composable get() = c(0xFF0284C7, 0xFF38BDF8, SabqTheme.colors.isDark)
    val amberBg @Composable get() = c(0xFFFEF4E2, 0xFF2F2515, SabqTheme.colors.isDark)
    val amberFg @Composable get() = c(0xFFD97706, 0xFFFBBF24, SabqTheme.colors.isDark)
    val emeraldBg @Composable get() = c(0xFFE6F7F0, 0xFF122B24, SabqTheme.colors.isDark)
    val emeraldFg @Composable get() = c(0xFF059669, 0xFF34D399, SabqTheme.colors.isDark)
    val purpleBg @Composable get() = c(0xFFF1ECFE, 0xFF241D38, SabqTheme.colors.isDark)
    val purpleFg @Composable get() = c(0xFF7C3AED, 0xFFA78BFA, SabqTheme.colors.isDark)
    val indigoBg @Composable get() = c(0xFFECEFFE, 0xFF1C2138, SabqTheme.colors.isDark)
    val indigoFg @Composable get() = c(0xFF4F46E5, 0xFF818CF8, SabqTheme.colors.isDark)
    val tealBg @Composable get() = c(0xFFE6F7F5, 0xFF122B2A, SabqTheme.colors.isDark)
    val tealFg @Composable get() = c(0xFF0D9488, 0xFF2DD4BF, SabqTheme.colors.isDark)
    val roseBg @Composable get() = c(0xFFFDECEF, 0xFF351820, SabqTheme.colors.isDark)
    val roseFg @Composable get() = c(0xFFE11D48, 0xFFFB7185, SabqTheme.colors.isDark)
    val slateBg @Composable get() = c(0xFFEEF2F6, 0xFF1E2936, SabqTheme.colors.isDark)
    val slateFg @Composable get() = c(0xFF475569, 0xFF94A3B8, SabqTheme.colors.isDark)
    val walletPillBg @Composable get() = c(0xFF142230, 0xFF0B121A, SabqTheme.colors.isDark)

    /** أزرق الأفعال (iOS SabqTheme.actionFill). */
    val actionFill @Composable get() = SabqTheme.colors.primaryEnd
}

/** ظل ناعم جدًا (iOS SoftElevationModifier: 2.5% بنصف قطر 4). */
@Composable
internal fun Modifier.softElevation(shape: RoundedCornerShape): Modifier =
    this.shadow(
        elevation = 2.dp,
        shape = shape,
        ambientColor = Color(0x0A1B2B3A),
        spotColor = Color(0x0F1B2B3A),
    )

@Composable
internal fun AccountHeroSurface(content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(24.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .softElevation(shape)
            .clip(shape)
            .background(Brush.linearGradient(listOf(AccountPalette.heroStart, AccountPalette.heroEnd)))
            .border(1.dp, AccountPalette.cardBorder, shape)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
        content = content,
    )
}

@Composable
internal fun AccountGroupCard(content: @Composable ColumnScope.() -> Unit) {
    val shape = RoundedCornerShape(22.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .softElevation(shape)
            .clip(shape)
            .background(SabqTheme.colors.surface)
            .border(1.dp, AccountPalette.cardBorder, shape),
        content = content,
    )
}

@Composable
internal fun AccountSectionHeader(title: String) {
    Text(
        text = title,
        fontSize = 12.5.sp,
        fontWeight = FontWeight.Bold,
        color = SabqTheme.colors.secondaryInk,
        modifier = Modifier.padding(horizontal = 6.dp).semantics { heading() },
    )
}

@Composable
internal fun AccountIconBadge(icon: ImageVector, bg: Color, fg: Color) {
    Box(
        modifier = Modifier.size(32.dp).clip(RoundedCornerShape(10.dp)).background(bg),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(17.dp))
    }
}

/** سهم «إلى الأمام» في RTL يشير لليسار. */
@Composable
private fun ForwardChevron(tint: Color, size: Dp = 16.dp) {
    Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, contentDescription = null, tint = tint, modifier = Modifier.size(size))
}

@Composable
internal fun MemberMiniCard(
    title: String,
    subtitle: String,
    icon: ImageVector,
    iconBg: Color,
    iconFg: Color,
    trailingPill: String?,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(18.dp)
    Column(
        modifier = modifier
            .clip(shape)
            .background(SabqTheme.colors.surface)
            .border(1.dp, AccountPalette.cardBorder, shape)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            AccountIconBadge(icon, iconBg, iconFg)
            Spacer(Modifier.weight(1f))
            if (trailingPill != null) {
                Text(
                    trailingPill,
                    fontSize = 10.5.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                    modifier = Modifier.clip(CircleShape).background(AccountPalette.walletPillBg).padding(horizontal = 8.dp, vertical = 3.dp),
                )
            } else {
                ForwardChevron(SabqTheme.colors.tertiaryInk, 14.dp)
            }
        }
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, fontSize = 14.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(subtitle, fontSize = 11.5.sp, color = SabqTheme.colors.secondaryInk, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
internal fun WorkGradientBanner(title: String, subtitle: String, pendingCount: Int?, onClick: () -> Unit) {
    val shape = RoundedCornerShape(22.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .softElevation(shape)
            .clip(shape)
            .background(Brush.linearGradient(listOf(Color(0xFF0B5FA5), AccountPalette.heroBlueBright)))
            .clickable(role = Role.Button, onClick = onClick)
            .padding(15.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            Modifier.size(42.dp).clip(RoundedCornerShape(13.dp)).background(Color.White.copy(alpha = 0.18f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.GridView, contentDescription = null, tint = Color.White, modifier = Modifier.size(20.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(title, fontSize = 16.sp, fontWeight = FontWeight.Bold, color = Color.White)
                if (pendingCount != null && pendingCount > 0) {
                    Text(
                        "$pendingCount بانتظارك",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = AccountPalette.actionFill,
                        modifier = Modifier.clip(CircleShape).background(Color.White).padding(horizontal = 9.dp, vertical = 3.dp),
                    )
                }
            }
            Text(subtitle, fontSize = 12.sp, color = Color.White.copy(alpha = 0.86f), maxLines = 2)
        }
        ForwardChevron(Color.White.copy(alpha = 0.85f))
    }
}

@Composable
internal fun SpaceBentoTile(
    title: String,
    subtitle: String,
    icon: ImageVector,
    iconBg: Color,
    iconFg: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(18.dp)
    Column(
        modifier = modifier
            .softElevation(shape)
            .clip(shape)
            .background(SabqTheme.colors.surface)
            .border(1.dp, AccountPalette.cardBorder, shape)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        AccountIconBadge(icon, iconBg, iconFg)
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, fontSize = 13.5.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(subtitle, fontSize = 11.5.sp, color = SabqTheme.colors.secondaryInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
internal fun AccountRow(
    title: String,
    subtitle: String?,
    icon: ImageVector,
    iconBg: Color,
    iconFg: Color,
    onClick: () -> Unit,
    badgeText: String? = null,
    external: Boolean = false,
    enabled: Boolean = true,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 54.dp)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        AccountIconBadge(icon, iconBg, iconFg)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(title, fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
                if (badgeText != null) {
                    Text(
                        badgeText,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = SabqTheme.colors.primaryEnd,
                        modifier = Modifier.clip(CircleShape).background(AccountPalette.brandBg).padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                }
            }
            if (subtitle != null) {
                Text(subtitle, fontSize = 12.sp, color = SabqTheme.colors.secondaryInk, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
        val tint = SabqTheme.colors.tertiaryInk.copy(alpha = 0.65f)
        if (external) {
            Icon(Icons.Filled.NorthWest, contentDescription = null, tint = tint, modifier = Modifier.size(14.dp))
        } else {
            ForwardChevron(tint)
        }
    }
}

/** فاصل الصفوف: يبدأ بعد مربع الأيقونة (iOS leading 58، trailing 14). */
@Composable
internal fun AccountRowDivider() {
    Box(
        Modifier
            .fillMaxWidth()
            .padding(start = 58.dp, end = 14.dp)
            .height(1.dp)
            .background(AccountPalette.rowDivider),
    )
}

/** مبدّل كبسولي صغير — iOS AccountSegmentedControl. */
@Composable
internal fun AccountSegmented(options: List<String>, selected: Int, onSelect: (Int) -> Unit) {
    Row(
        modifier = Modifier.clip(CircleShape).background(SabqTheme.colors.background).padding(3.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        options.forEachIndexed { i, label ->
            val active = i == selected
            Box(
                modifier = Modifier
                    .heightIn(min = 30.dp)
                    .then(if (active) Modifier.shadow(1.dp, CircleShape) else Modifier)
                    .clip(CircleShape)
                    .background(if (active) SabqTheme.colors.surface else Color.Transparent)
                    .clickable(role = Role.Tab) { onSelect(i) }
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    fontSize = 12.sp,
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                    color = if (active) SabqTheme.colors.ink else SabqTheme.colors.secondaryInk,
                )
            }
        }
    }
}

/** زر «أ-»/«أ+» الدائري — iOS AccountStepButton. */
@Composable
internal fun AccountStepButton(label: String, description: String, onClick: () -> Unit) {
    Box(
        modifier = Modifier
            .size(40.dp)
            .clickable(role = Role.Button, onClickLabel = description, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier.size(34.dp).clip(CircleShape).background(SabqTheme.colors.background).border(1.dp, AccountPalette.cardBorder, CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Text(label, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
        }
    }
}

/** زر ممتلئ/فاتح في «أكمل بياناتك» — iOS completionButtonLabel. */
@Composable
internal fun CompletionButton(title: String, icon: ImageVector, filled: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .heightIn(min = 40.dp)
            .clip(RoundedCornerShape(12.dp))
            .background(if (filled) AccountPalette.actionFill else AccountPalette.brandBg)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
    ) {
        val fg = if (filled) Color.White else SabqTheme.colors.primaryEnd
        Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(15.dp))
        Text(title, fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = fg, maxLines = 1)
    }
}

internal fun Modifier.minTouchWidth(): Modifier = this.widthIn(min = 44.dp)
