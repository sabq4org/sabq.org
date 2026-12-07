package com.sabq.smart.feature.editorial

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.sabq.smart.ui.theme.SabqTheme

// أدوات المدير في لوحة المحرر (المرحلة ٥ من لوحات الأدوار، 12-07) — مرآة iOS
// `SupervisorManagerSections.swift`: «أخبار محجوزة» و«المنشور».

/** «أخبار محجوزة»: يقرر فيها من يملك الاعتماد؛ غيره يرى الخبر وسببه فقط. */
@Composable
internal fun PublishHoldsSection(
    board: EditorialHoldsBoard,
    busyId: String?,
    error: String?,
    onDecide: (EditorialPublishHold, EditorialHoldDecision) -> Unit,
    onReturn: (EditorialPublishHold, String) -> Unit,
) {
    var returning by remember { mutableStateOf<EditorialPublishHold?>(null) }
    var deleting by remember { mutableStateOf<EditorialPublishHold?>(null) }
    EditorialSurface {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("أخبار محجوزة", style = SabqTheme.typography.sectionHeader.copy(color = SabqTheme.colors.ink))
                Text("${board.pending.size}", style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = EditorialWarning))
            }
            Text(
                if (board.canApprove) "طُلب نشرها وفيها كلمة محظورة، فتنتظر قرارك." else "طُلب نشرها وفيها كلمة محظورة، وتنتظر قرار رئيس التحرير.",
                style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk),
            )
            if (error != null) Text(error, style = SabqTheme.typography.meta.copy(color = EditorialWarning))
            board.pending.forEachIndexed { index, hold ->
                if (index > 0) HorizontalDivider(color = SabqTheme.colors.outline, thickness = 0.5.dp)
                HoldRow(
                    hold = hold,
                    canApprove = board.canApprove,
                    busy = busyId == hold.id,
                    onDecide = { onDecide(hold, it) },
                    onAskReturn = { returning = hold },
                    onAskDelete = { deleting = hold },
                )
            }
        }
    }

    returning?.let { hold ->
        var note by rememberSaveable(hold.id) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { returning = null },
            title = { Text("أعده للمحرر") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("يبقى الخبر مسودة، ويصل المحرر تنبيه بالسبب.")
                    OutlinedTextField(value = note, onValueChange = { note = it.take(500) }, label = { Text("السبب (اختياري)") })
                }
            },
            confirmButton = { TextButton(onClick = { returning = null; onReturn(hold, note) }) { Text("أعده") } },
            dismissButton = { TextButton(onClick = { returning = null }) { Text("إلغاء") } },
        )
    }
    deleting?.let { hold ->
        AlertDialog(
            onDismissRequest = { deleting = null },
            title = { Text("حذف الخبر؟") },
            text = { Text("ينتقل إلى المؤرشف، ويمكن استرجاعه من لوحة الويب.") },
            confirmButton = {
                TextButton(onClick = { deleting = null; onDecide(hold, EditorialHoldDecision.Delete) }) {
                    Text("احذفه", color = SabqTheme.colors.breaking)
                }
            },
            dismissButton = { TextButton(onClick = { deleting = null }) { Text("إلغاء") } },
        )
    }
}

@Composable
private fun HoldRow(
    hold: EditorialPublishHold,
    canApprove: Boolean,
    busy: Boolean,
    onDecide: (EditorialHoldDecision) -> Unit,
    onAskReturn: () -> Unit,
    onAskDelete: () -> Unit,
) {
    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(
            hold.articleTitle?.takeIf { it.isNotBlank() } ?: "خبر بلا عنوان",
            maxLines = 3,
            style = SabqTheme.typography.cardTitle.copy(color = SabqTheme.colors.ink),
        )
        Text(
            "الكلمة: " + hold.words.joinToString("، "),
            style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = EditorialWarning),
        )
        Text(
            listOfNotNull(
                hold.actorName ?: hold.actorLabel,
                if (hold.wantsSchedule) "طلب جدولته " + EditorialText.dayTime(hold.requestedScheduledAt) else "طلب نشره",
                EditorialText.relative(hold.createdAt),
            ).filter { it.isNotBlank() }.joinToString(" · "),
            style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk),
        )
        if (!canApprove) return@Column
        when {
            busy -> Box(Modifier.fillMaxWidth().heightIn(min = 44.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
            }
            hold.canDecideHere -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = { onDecide(if (hold.wantsSchedule) EditorialHoldDecision.Schedule else EditorialHoldDecision.Publish) }) {
                    Text(if (hold.wantsSchedule) "اعتمد الموعد" else "انشر الآن")
                }
                var open by remember { mutableStateOf(false) }
                Box {
                    TextButton(onClick = { open = true }) { Text("قرار آخر") }
                    DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                        if (hold.wantsSchedule) {
                            DropdownMenuItem(text = { Text("انشر الآن") }, onClick = { open = false; onDecide(EditorialHoldDecision.Publish) })
                        }
                        DropdownMenuItem(text = { Text("أعده للمحرر") }, onClick = { open = false; onAskReturn() })
                        DropdownMenuItem(
                            text = { Text("احذف الخبر", color = SabqTheme.colors.breaking) },
                            onClick = { open = false; onAskDelete() },
                        )
                    }
                }
            }
            else -> Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (hold.isOpinion == true) "مقال رأي: انشره من المحرر على الويب." else "افتحه في المحرر على الويب لتقرر فيه.",
                    modifier = Modifier.weight(1f),
                    style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk),
                )
                TextButton(onClick = onAskReturn) { Text("أعده") }
            }
        }
    }
}

private const val PUBLISHED_COLLAPSED = 6

/** «المنشور خلال ٤٨ ساعة» مع عاجل / مميز / إخفاء من الرئيسية حسب الصلاحية. */
@Composable
internal fun PublishedNewsSection(
    board: EditorialPublishedBoard?,
    loadError: String?,
    busyId: String?,
    actionError: String?,
    onRetry: () -> Unit,
    onToggle: (EditorialPublishedItem, EditorialPublishedAction) -> Unit,
) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    EditorialSurface {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("المنشور خلال ٤٨ ساعة", style = SabqTheme.typography.sectionHeader.copy(color = SabqTheme.colors.ink))
            when {
                board == null && loadError != null -> Text(
                    "$loadError · أعد المحاولة",
                    modifier = Modifier.heightIn(min = 44.dp).clickable(onClick = onRetry),
                    style = SabqTheme.typography.meta.copy(color = EditorialWarning),
                )
                board == null -> Box(Modifier.fillMaxWidth().heightIn(min = 44.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                }
                board.items.isEmpty() -> Text(
                    "لا أخبار منشورة في آخر ٤٨ ساعة.",
                    style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk),
                )
                else -> {
                    if (actionError != null) Text(actionError, style = SabqTheme.typography.meta.copy(color = EditorialWarning))
                    val actions = board.knownActions
                    val visible = if (expanded) board.items else board.items.take(PUBLISHED_COLLAPSED)
                    visible.forEachIndexed { index, item ->
                        if (index > 0) HorizontalDivider(color = SabqTheme.colors.outline, thickness = 0.5.dp)
                        PublishedRow(item, actions, busy = busyId == item.id) { onToggle(item, it) }
                    }
                    if (board.items.size > PUBLISHED_COLLAPSED) {
                        TextButton(onClick = { expanded = !expanded }) {
                            Text(if (expanded) "أقل" else "عرض الكل (${board.items.size})")
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PublishedRow(
    item: EditorialPublishedItem,
    actions: List<EditorialPublishedAction>,
    busy: Boolean,
    onToggle: (EditorialPublishedAction) -> Unit,
) {
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.Top) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if (item.isBreaking) Badge("عاجل", SabqTheme.colors.breaking)
                if (item.isFeatured) Badge("مميز", SabqTheme.colors.brandBlue)
                if (item.hideFromHomepage) Badge("مخفي من الرئيسية", SabqTheme.colors.secondaryInk)
            }
            Text(item.title, maxLines = 3, style = SabqTheme.typography.cardTitle.copy(color = SabqTheme.colors.ink))
            Text(
                listOfNotNull(EditorialText.relative(item.publishedAt), item.categoryName, item.byline)
                    .filter { it.isNotBlank() }.joinToString(" · "),
                style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk),
            )
        }
        when {
            busy -> Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
            }
            actions.isNotEmpty() -> {
                var open by remember { mutableStateOf(false) }
                Box {
                    Box(Modifier.size(44.dp).clickable { open = true }, contentAlignment = Alignment.Center) {
                        Icon(Icons.Filled.MoreVert, contentDescription = "إجراءات الخبر", tint = SabqTheme.colors.brandBlue)
                    }
                    DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                        if (EditorialPublishedAction.ToggleBreaking in actions) {
                            DropdownMenuItem(
                                text = { Text(if (item.isBreaking) "ألغِ العاجل" else "اجعله العاجل") },
                                onClick = { open = false; onToggle(EditorialPublishedAction.ToggleBreaking) },
                            )
                        }
                        if (EditorialPublishedAction.ToggleFeatured in actions) {
                            DropdownMenuItem(
                                text = { Text(if (item.isFeatured) "ألغِ التمييز" else "ميّزه") },
                                onClick = { open = false; onToggle(EditorialPublishedAction.ToggleFeatured) },
                            )
                        }
                        if (EditorialPublishedAction.ToggleHidden in actions) {
                            DropdownMenuItem(
                                text = { Text(if (item.hideFromHomepage) "أظهره في الرئيسية" else "أخفه من الرئيسية") },
                                onClick = { open = false; onToggle(EditorialPublishedAction.ToggleHidden) },
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Badge(text: String, color: Color) {
    Text(text, style = SabqTheme.typography.metaSmall.copy(fontWeight = FontWeight.SemiBold, color = color))
}
