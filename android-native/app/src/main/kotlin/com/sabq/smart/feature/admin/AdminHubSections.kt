package com.sabq.smart.feature.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.sabq.smart.feature.editorial.EditorialAdminSummary
import com.sabq.smart.feature.editorial.EditorialText
import com.sabq.smart.ui.theme.SabqTheme
import java.text.DateFormatSymbols
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * لوحة «المشرف العام» بتخطيط التصور المعتمد (Admin.dc.html، 12-07) — مرآة iOS
 * `AdminDashboardView`: «ما يخصك الآن»، «اليوم»، «الأقسام»، وشريط عائم
 * اللوحة/المقالات/الصندوق.
 */
enum class AdminHubTab(val label: String) { Home("اللوحة"), Articles("المقالات"), Inbox("الصندوق") }

internal object HubColors {
    @Composable fun canvas(): Color = if (SabqTheme.colors.isDark) SabqTheme.colors.background else Color(0xFFF4F7FB)
    @Composable fun heroStart(): Color = if (SabqTheme.colors.isDark) Color(0xFF162638) else Color(0xFFE2F2FD)
    @Composable fun lavender(): Color = if (SabqTheme.colors.isDark) Color(0xFF1C2138) else Color(0xFFEEF1FE)
    @Composable fun amberInk(): Color = if (SabqTheme.colors.isDark) Color(0xFFFBBF24) else Color(0xFFB45309)
    @Composable fun amberSoft(): Color = if (SabqTheme.colors.isDark) Color(0xFF2F2515) else Color(0xFFFEF4E2)
    @Composable fun holdInk(): Color = if (SabqTheme.colors.isDark) Color(0xFFFB7185) else Color(0xFFBF3038)
    @Composable fun holdSoft(): Color = if (SabqTheme.colors.isDark) Color(0xFF351820) else Color(0xFFFDECEF)
    @Composable fun blueInk(): Color = if (SabqTheme.colors.isDark) Color(0xFF3AA9EE) else Color(0xFF1E7FC2)
    @Composable fun blueSoft(): Color = if (SabqTheme.colors.isDark) Color(0xFF152B3F) else Color(0xFFE6F4FD)
    @Composable fun indigoInk(): Color = if (SabqTheme.colors.isDark) Color(0xFF818CF8) else Color(0xFF4F46E5)
    val selected = Color(0xFF1E9BE6)
}

internal fun hubTodayLine(now: Date = Date()): String {
    val locale = Locale.forLanguageTag("ar-u-nu-latn-ca-gregory")
    val symbols = DateFormatSymbols.getInstance(locale).apply { amPmStrings = arrayOf("ص", "م") }
    return SimpleDateFormat("EEEE d MMMM · h:mm a", symbols).format(now)
}

@Composable
internal fun HubHeader(eyebrow: String, title: String, modifier: Modifier = Modifier) {
    val colors = SabqTheme.colors
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(eyebrow, fontSize = 13.sp, color = colors.secondaryInk)
        Text(title, fontSize = 28.sp, fontWeight = FontWeight.Bold, color = colors.ink, modifier = Modifier.semantics { heading() })
    }
}

@Composable
internal fun HubLabel(text: String) {
    Text(text, fontSize = 13.sp, color = SabqTheme.colors.secondaryInk, modifier = Modifier.padding(top = 4.dp))
}

@Composable
internal fun HubCard(content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(22.dp)
    Box(
        Modifier
            .fillMaxWidth()
            .shadow(2.dp, shape, ambientColor = Color(0x141B2B3A), spotColor = Color(0x141B2B3A))
            .clip(shape)
            .background(SabqTheme.colors.surface),
    ) { content() }
}

@Composable
internal fun DecisionsCard(
    queueCount: Int,
    holdsCount: Int,
    inboxCount: Int,
    oldestAt: String?,
    onQueue: () -> Unit,
    onHolds: () -> Unit,
    onInbox: () -> Unit,
) {
    val colors = SabqTheme.colors
    val total = queueCount + holdsCount + inboxCount
    val shape = RoundedCornerShape(22.dp)
    if (total == 0) {
        // لا كرت فارغ برقم صفر (ملاحظته 12-07): سطر واحد هادئ.
        Row(
            Modifier
                .fillMaxWidth()
                .clip(shape)
                .background(Brush.linearGradient(listOf(HubColors.heroStart(), HubColors.lavender())))
                .padding(horizontal = 18.dp, vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = HubColors.selected, modifier = Modifier.size(22.dp))
            Text("لا شيء ينتظر قرارك الآن", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = colors.ink)
        }
        return
    }
    Column(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Brush.linearGradient(listOf(HubColors.heroStart(), HubColors.lavender())))
            .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("ما يخصك الآن", fontSize = 13.sp, color = colors.secondaryInk)
        Row(verticalAlignment = Alignment.Bottom) {
            Text("$total", fontSize = 34.sp, fontWeight = FontWeight.Bold, color = colors.ink)
            Spacer(Modifier.size(6.dp))
            Text(if (total == 1) "قرار" else "قرارات", fontSize = 17.sp, fontWeight = FontWeight.Bold, color = colors.ink, modifier = Modifier.padding(bottom = 6.dp))
            Spacer(Modifier.weight(1f))
            if (queueCount > 0 && oldestAt != null) {
                Text("أقدمها ${EditorialText.relative(oldestAt)}", fontSize = 12.sp, color = colors.secondaryInk, modifier = Modifier.padding(bottom = 8.dp))
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (queueCount > 0) DecisionChip("$queueCount بانتظار قرارك", colors.ink, onQueue)
            if (holdsCount > 0) DecisionChip("$holdsCount محجوز", HubColors.holdInk(), onHolds)
            if (inboxCount > 0) DecisionChip("$inboxCount ${if (inboxCount == 1) "رسالة" else "رسائل"}", colors.ink, onInbox)
        }
    }
}

@Composable
private fun DecisionChip(text: String, tint: Color, onClick: () -> Unit) {
    Box(
        Modifier
            .heightIn(min = 38.dp)
            .clip(CircleShape)
            .background(SabqTheme.colors.surface)
            .clickable(onClick = onClick)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = tint, maxLines = 1)
    }
}

@Composable
internal fun TodayCard(summary: EditorialAdminSummary?, fallbackScheduled: Int?, fallbackDrafts: Int?, fallbackEditRequests: Int) {
    val today = summary?.today
    val cells = listOf(
        (today?.published?.toString() ?: "—") to "نُشر",
        (today?.scheduled ?: fallbackScheduled)?.toString().orEmpty().ifEmpty { "—" } to "مجدول",
        (today?.drafts ?: fallbackDrafts)?.toString().orEmpty().ifEmpty { "—" } to "مسودة",
        (today?.editRequests ?: fallbackEditRequests).toString() to "طلبات تعديل",
    )
    val colors = SabqTheme.colors
    HubCard {
        Row(Modifier.fillMaxWidth().padding(vertical = 14.dp, horizontal = 6.dp)) {
            cells.forEach { (value, label) ->
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(value, fontSize = 20.sp, fontWeight = FontWeight.Bold, color = colors.ink)
                    Text(label, fontSize = 11.sp, color = colors.secondaryInk, maxLines = 1)
                }
            }
        }
    }
}

@Composable
internal fun HubSectionRow(icon: ImageVector, title: String, detail: String, badge: Int, fg: Color, bg: Color, onClick: () -> Unit) {
    val colors = SabqTheme.colors
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .heightIn(min = 56.dp)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(36.dp).clip(RoundedCornerShape(12.dp)).background(bg), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(18.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = colors.ink, maxLines = 1)
            Text(detail, fontSize = 12.sp, color = colors.secondaryInk, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (badge > 0) {
            Text(
                "$badge",
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                color = fg,
                modifier = Modifier.clip(CircleShape).background(bg).padding(horizontal = 10.dp, vertical = 3.dp),
            )
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, contentDescription = null, tint = colors.tertiaryInk)
    }
}

@Composable
internal fun SectionsCard(queueCount: Int, holdsCount: Int, onQueue: () -> Unit, onHolds: () -> Unit) {
    // «المقالات» و«صندوق الإدارة» في الشريط السفلي، فلا تتكرر هنا (ملاحظته 12-07 «متاهة»).
    val rule = SabqTheme.colors.outline
    HubCard {
        Column {
            HubSectionRow(Icons.Filled.Schedule, "بانتظار قرارك", "أخبار المراسلين، طلبات التعديل، الرأي", queueCount, HubColors.amberInk(), HubColors.amberSoft(), onQueue)
            HorizontalDivider(color = rule)
            HubSectionRow(Icons.Filled.Pause, "أخبار محجوزة", "كلمة محظورة · قرار رئيس التحرير", holdsCount, HubColors.holdInk(), HubColors.holdSoft(), onHolds)
        }
    }
}

@Composable
internal fun InboxCard(summary: EditorialAdminSummary?, onContact: () -> Unit, onTickets: () -> Unit) {
    val contact = summary?.inbox?.contactPending ?: 0
    val tickets = summary?.inbox?.ticketsOpen ?: 0
    HubCard {
        Column {
            HubSectionRow(
                Icons.Filled.Email, "رسائل التواصل",
                if (contact > 0) "$contact لم تُقرأ بعد" else "الواردة والرد عليها",
                contact, HubColors.blueInk(), HubColors.blueSoft(), onContact,
            )
            HorizontalDivider(color = SabqTheme.colors.outline)
            HubSectionRow(
                Icons.Filled.Forum, "استفسارات كتّاب الرأي",
                if (tickets > 0) "$tickets بانتظار ردك" else "محادثات كتّاب الرأي",
                tickets, HubColors.indigoInk(), HubColors.lavender(), onTickets,
            )
        }
    }
}

@Composable
internal fun HubTabBar(selected: AdminHubTab, onSelect: (AdminHubTab) -> Unit, modifier: Modifier = Modifier) {
    HubPillBar(AdminHubTab.entries.map { it.label }, AdminHubTab.entries.indexOf(selected), { onSelect(AdminHubTab.entries[it]) }, modifier)
}

/** الشريط العائم في لوحات التصور (المشرف والمحرر). */
@Composable
internal fun HubPillBar(labels: List<String>, selectedIndex: Int, onSelect: (Int) -> Unit, modifier: Modifier = Modifier) {
    val colors = SabqTheme.colors
    Row(
        modifier
            .navigationBarsPadding()
            .padding(horizontal = 24.dp, vertical = 10.dp)
            .fillMaxWidth()
            .height(62.dp)
            .shadow(12.dp, CircleShape, ambientColor = Color(0x1F1B2B3A), spotColor = Color(0x1F1B2B3A))
            .clip(CircleShape)
            .background(colors.surface)
            .padding(horizontal = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        labels.forEachIndexed { index, label ->
            val isSelected = index == selectedIndex
            Box(
                Modifier
                    .weight(1f)
                    .height(46.dp)
                    .clip(CircleShape)
                    .background(if (isSelected) HubColors.selected else Color.Transparent)
                    .clickable { onSelect(index) }
                    .semantics { this.selected = isSelected },
                contentAlignment = Alignment.Center,
            ) {
                Text(label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (isSelected) Color.White else colors.secondaryInk, maxLines = 1)
            }
        }
    }
}

/** ملصق نوع البند (خبر مراسل، طلب تعديل، عاجل…) كما في التصور. */
@Composable
internal fun HubPill(text: String, fg: Color, bg: Color) {
    Text(
        text,
        fontSize = 12.sp,
        fontWeight = FontWeight.SemiBold,
        color = fg,
        modifier = Modifier.clip(CircleShape).background(bg).padding(horizontal = 10.dp, vertical = 4.dp),
    )
}

/** زر البطاقة الأزرق («افتح وقرّر»، «راجع الطلب»). */
@Composable
internal fun HubCardButton(text: String, onClick: () -> Unit) {
    Box(
        Modifier
            .heightIn(min = 40.dp)
            .clip(CircleShape)
            .background(HubColors.selected)
            .clickable(onClick = onClick)
            .padding(horizontal = 18.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(text, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
    }
}

/** بطاقة «N تنتظرك» / «ما يخصك الآن» بالتدرج، وخانة جانبية («أقدمها»، «آخر قرار»). */
@Composable
internal fun HubGradientSummary(
    eyebrow: String?,
    count: Int,
    unit: String,
    detail: String,
    sideLabel: String?,
    sideValue: String?,
    onClick: (() -> Unit)? = null,
) {
    val colors = SabqTheme.colors
    val shape = RoundedCornerShape(22.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(Brush.linearGradient(listOf(HubColors.heroStart(), HubColors.lavender())))
            .let { if (onClick != null) it.clickable(onClick = onClick) else it }
            .padding(18.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            eyebrow?.let { Text(it, fontSize = 13.sp, color = colors.secondaryInk) }
            Row(verticalAlignment = Alignment.Bottom) {
                Text("$count", fontSize = 34.sp, fontWeight = FontWeight.Bold, color = colors.ink)
                Spacer(Modifier.size(6.dp))
                Text(unit, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = colors.ink, modifier = Modifier.padding(bottom = 6.dp))
            }
            if (detail.isNotBlank()) Text(detail, fontSize = 12.sp, color = colors.secondaryInk)
        }
        if (sideLabel != null && !sideValue.isNullOrBlank()) {
            Column(
                Modifier.clip(RoundedCornerShape(16.dp)).background(colors.surface.copy(alpha = 0.7f)).padding(horizontal = 12.dp, vertical = 10.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(sideLabel, fontSize = 11.sp, color = colors.secondaryInk)
                Text(sideValue, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = colors.ink)
            }
        }
    }
}

/** بطاقة بند بيضاء مستقلة (بدل القائمة بفواصل). */
@Composable
internal fun HubItemCard(onClick: () -> Unit, content: @Composable () -> Unit) {
    val shape = RoundedCornerShape(18.dp)
    Column(
        Modifier
            .fillMaxWidth()
            .shadow(1.dp, shape, ambientColor = Color(0x0F1B2B3A), spotColor = Color(0x0F1B2B3A))
            .clip(shape)
            .background(SabqTheme.colors.surface)
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) { content() }
}

internal object HubPills {
    val amberInk = Color(0xFF946000)
    val amberSoft = Color(0xFFFFF6E5)
    val indigoInk = Color(0xFF4B4FB0)
    val urgentInk = Color(0xFFBF3038)
    val urgentSoft = Color(0xFFFDECEC)
    val noteInk = Color(0xFF6B4600)
}
