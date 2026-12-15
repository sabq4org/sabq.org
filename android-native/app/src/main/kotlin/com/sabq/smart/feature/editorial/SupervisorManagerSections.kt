package com.sabq.smart.feature.editorial

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.sabq.smart.ui.theme.SabqTheme

// أدوات المدير في «لوحة واحدة، قائمة واحدة» (التصور المعتمد 12-07) — مرآة iOS
// `SupervisorManagerSections.swift`: شريحتا «محجوزة» و«منشورة» ببطاقة البند الموحدة.

/** شريحة «محجوزة»: يقرر فيها من يملك الاعتماد؛ غيره يرى الخبر وسببه فقط. */
@Composable
internal fun PublishHoldsSection(
    board: EditorialHoldsBoard?,
    busyId: String?,
    error: String?,
    onDecide: (EditorialPublishHold, EditorialHoldDecision) -> Unit,
    onReturn: (EditorialPublishHold, String) -> Unit,
) {
    var returning by remember { mutableStateOf<EditorialPublishHold?>(null) }
    var deleting by remember { mutableStateOf<EditorialPublishHold?>(null) }
    when {
        board == null -> DashLoading()
        board.pending.isEmpty() -> DashEmpty("لا أخبار محجوزة", "يُحجز الخبر هنا إن طُلب نشره وفيه كلمة محظورة.")
        else -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (!board.canApprove) {
                DashNote("تنتظر قرار رئيس التحرير.", DashTone.Gray)
            }
            if (error != null) DashNote(error, DashTone.Red)
            board.pending.forEach { hold ->
                HoldCard(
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
private fun HoldCard(
    hold: EditorialPublishHold,
    canApprove: Boolean,
    busy: Boolean,
    onDecide: (EditorialHoldDecision) -> Unit,
    onAskReturn: () -> Unit,
    onAskDelete: () -> Unit,
) {
    val pills = buildList {
        add(DashPillSpec("كلمة محظورة", DashTone.Red))
        if (hold.wantsSchedule) add(DashPillSpec("طلب جدولة", DashTone.Blue))
        if (hold.isOpinion == true) add(DashPillSpec("مقال رأي", DashTone.Indigo))
    }
    DashCard(
        pills = pills,
        title = hold.articleTitle?.takeIf { it.isNotBlank() } ?: "خبر بلا عنوان",
        meta = listOfNotNull(
            hold.actorName ?: hold.actorLabel,
            if (hold.wantsSchedule) "موعده " + EditorialText.dayTime(hold.requestedScheduledAt) else "طلب نشره",
            EditorialText.relative(hold.createdAt),
        ).filter { it.isNotBlank() }.joinToString(" · "),
        extra = { DashNote("الكلمة: " + hold.words.joinToString("، "), DashTone.Red) },
    ) {
        when {
            !canApprove -> Unit
            hold.canDecideHere -> {
                DashActionButton(
                    if (hold.wantsSchedule) "اعتمد الموعد" else "انشر رغم الكلمة",
                    busy = busy,
                ) { onDecide(if (hold.wantsSchedule) EditorialHoldDecision.Schedule else EditorialHoldDecision.Publish) }
                Spacer(Modifier.weight(1f))
                DashMoreButton(busy = busy) { close ->
                    if (hold.wantsSchedule) {
                        DropdownMenuItem(text = { Text("انشر الآن") }, onClick = { close(); onDecide(EditorialHoldDecision.Publish) })
                    }
                    DropdownMenuItem(text = { Text("أعده للمحرر") }, onClick = { close(); onAskReturn() })
                    DropdownMenuItem(
                        text = { Text("احذف الخبر", color = SabqTheme.colors.breaking) },
                        onClick = { close(); onAskDelete() },
                    )
                }
            }
            else -> {
                Text(
                    if (hold.isOpinion == true) "انشره من المحرر على الويب." else "قرّر فيه من المحرر على الويب.",
                    modifier = Modifier.weight(1f).padding(end = 4.dp),
                    color = SabqTheme.colors.secondaryInk,
                    style = SabqTheme.typography.meta,
                )
                DashActionButton("أعده", soft = true, busy = busy, onClick = onAskReturn)
            }
        }
    }
}

private const val PUBLISHED_COLLAPSED = 10

/** شريحة «منشورة» (آخر ٤٨ ساعة): «عرض» ظاهر، وعاجل / مميز / إخفاء تحت ⋯ حسب الصلاحية. */
@Composable
internal fun PublishedNewsSection(
    board: EditorialPublishedBoard?,
    loadError: String?,
    busyId: String?,
    actionError: String?,
    onRetry: () -> Unit,
    onToggle: (EditorialPublishedItem, EditorialPublishedAction) -> Unit,
    onOpen: ((EditorialPublishedItem) -> Unit)? = null,
) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    when {
        board == null && loadError != null -> DashNote("$loadError · اضغط لإعادة المحاولة", DashTone.Red, onClick = onRetry)
        board == null -> DashLoading()
        board.items.isEmpty() -> DashEmpty("لا أخبار منشورة في آخر ٤٨ ساعة")
        else -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (actionError != null) DashNote(actionError, DashTone.Red)
            val actions = board.knownActions
            val visible = if (expanded) board.items else board.items.take(PUBLISHED_COLLAPSED)
            visible.forEach { item ->
                PublishedCard(item, actions, busy = busyId == item.id, onOpen = onOpen) { onToggle(item, it) }
            }
            if (board.items.size > PUBLISHED_COLLAPSED) {
                DashActionButton(if (expanded) "أقل" else "عرض الكل (${board.items.size})", soft = true) { expanded = !expanded }
            }
        }
    }
}

@Composable
private fun PublishedCard(
    item: EditorialPublishedItem,
    actions: List<EditorialPublishedAction>,
    busy: Boolean,
    onOpen: ((EditorialPublishedItem) -> Unit)?,
    onToggle: (EditorialPublishedAction) -> Unit,
) {
    val pills = buildList {
        add(DashPillSpec("منشور", DashTone.Green))
        if (item.isBreaking) add(DashPillSpec("عاجل", DashTone.Red))
        if (item.isFeatured) add(DashPillSpec("مميز", DashTone.Blue))
        if (item.hideFromHomepage) add(DashPillSpec("مخفي", DashTone.Gray))
    }
    DashCard(
        pills = pills,
        title = item.title,
        meta = listOfNotNull(EditorialText.relative(item.publishedAt), item.categoryName, item.byline)
            .filter { it.isNotBlank() }.joinToString(" · "),
    ) {
        if (onOpen != null) DashActionButton("عرض", soft = true) { onOpen(item) }
        Spacer(Modifier.weight(1f))
        if (actions.isNotEmpty()) {
            DashMoreButton(busy = busy) { close ->
                if (EditorialPublishedAction.ToggleBreaking in actions) {
                    DropdownMenuItem(
                        text = { Text(if (item.isBreaking) "ألغِ العاجل" else "اجعله العاجل") },
                        onClick = { close(); onToggle(EditorialPublishedAction.ToggleBreaking) },
                    )
                }
                if (EditorialPublishedAction.ToggleFeatured in actions) {
                    DropdownMenuItem(
                        text = { Text(if (item.isFeatured) "ألغِ التمييز" else "ميّزه") },
                        onClick = { close(); onToggle(EditorialPublishedAction.ToggleFeatured) },
                    )
                }
                if (EditorialPublishedAction.ToggleHidden in actions) {
                    DropdownMenuItem(
                        text = { Text(if (item.hideFromHomepage) "أظهره في الرئيسية" else "أخفه من الرئيسية") },
                        onClick = { close(); onToggle(EditorialPublishedAction.ToggleHidden) },
                    )
                }
            }
        }
    }
}
