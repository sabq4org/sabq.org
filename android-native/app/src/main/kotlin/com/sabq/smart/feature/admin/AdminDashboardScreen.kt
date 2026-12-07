package com.sabq.smart.feature.admin

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material3.AlertDialog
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.compose.foundation.layout.Spacer
import com.sabq.smart.feature.editorial.Dash
import com.sabq.smart.feature.editorial.DashActionButton
import com.sabq.smart.feature.editorial.DashCard
import com.sabq.smart.feature.editorial.DashChip
import com.sabq.smart.feature.editorial.DashChipRow
import com.sabq.smart.feature.editorial.DashEmpty
import com.sabq.smart.feature.editorial.DashHeader
import com.sabq.smart.feature.editorial.DashHero
import com.sabq.smart.feature.editorial.DashLoading
import com.sabq.smart.feature.editorial.DashMoreButton
import com.sabq.smart.feature.editorial.DashNote
import com.sabq.smart.feature.editorial.DashPillSpec
import com.sabq.smart.feature.editorial.DashSettingsDivider
import com.sabq.smart.feature.editorial.DashSettingsGroup
import com.sabq.smart.feature.editorial.DashSettingsRow
import com.sabq.smart.feature.editorial.DashTile
import com.sabq.smart.feature.editorial.DashTone
import com.sabq.smart.feature.editorial.EditorialQueueCard
import com.sabq.smart.feature.editorial.OpinionPendingSection
import com.sabq.smart.feature.editorial.PublishHoldsSection
import com.sabq.smart.feature.editorial.PublishedNewsSection
import com.sabq.smart.feature.editorial.PushTargetSettingsRow
import com.sabq.smart.feature.editorial.SupervisorNewsViewModel
import com.sabq.smart.feature.editorial.EditorialAdminSummary
import com.sabq.smart.feature.editorial.EditorialApi
import com.sabq.smart.feature.editorial.EditorialChipRow
import com.sabq.smart.feature.editorial.EditorialError
import com.sabq.smart.feature.editorial.EditorialNewsBoard
import com.sabq.smart.feature.editorial.EditorialStatusView
import com.sabq.smart.feature.editorial.EditorialSurface
import com.sabq.smart.feature.editorial.EditorialText
import com.sabq.smart.feature.editorial.editorialCall
import com.sabq.smart.feature.editorial.editorialError
import com.sabq.smart.ui.components.SabqDetailScaffold
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * «لوحة التحكم» لمسؤول المنصة — مرآة iOS `AdminDashboardView`: ملخّص ما ينتظر
 * القرار، وأخبار كل حالة مع النشر الفوري وطلب التعديل والأرشفة والحذف
 * النهائي، والعدّادان، وصندوق الإدارة (رسائل التواصل واستفسارات الكتّاب).
 * المحرر الكامل لم يُنقل: التعديل من لوحة الويب.
 */

data class AdminDashboardUiState(
    val status: AdminArticleStatus = AdminArticleStatus.Draft,
    val items: List<AdminNewsItem> = emptyList(),
    val total: Int = 0,
    val page: Int = 1,
    val loading: Boolean = true,
    val loadingMore: Boolean = false,
    val error: EditorialError? = null,
    val counts: AdminCounts? = null,
    val queue: EditorialNewsBoard? = null,
    val summary: EditorialAdminSummary? = null,
    val holdsCount: Int = 0,
    val publishing: Set<String> = emptySet(),
    val notice: String? = null,
)

@HiltViewModel
class AdminDashboardViewModel @Inject constructor(
    private val api: AdminApi,
    private val editorial: EditorialApi,
) : ViewModel() {
    private val _state = MutableStateFlow(AdminDashboardUiState())
    val state: StateFlow<AdminDashboardUiState> = _state.asStateFlow()
    private var listJob: Job? = null
    private var moreJob: Job? = null

    fun load() {
        loadList()
        viewModelScope.launch {
            runCatching { api.counts() }.onSuccess { c -> _state.update { it.copy(counts = c) } }
        }
        viewModelScope.launch {
            // بلا مصادقة ثنائية أو صلاحية: تبقى اللوحة دون الملخّص.
            editorialCall { editorial.newsBoard("all") }.onSuccess { b -> _state.update { it.copy(queue = b) } }
        }
        viewModelScope.launch {
            editorialCall { editorial.summary() }.onSuccess { s -> _state.update { it.copy(summary = s) } }
        }
        viewModelScope.launch {
            editorialCall { editorial.holds() }.onSuccess { h -> _state.update { it.copy(holdsCount = h.pending.size) } }
        }
    }

    fun select(status: AdminArticleStatus) {
        if (status == _state.value.status && !_state.value.loading) return
        _state.update { it.copy(status = status, items = emptyList(), total = 0, page = 1, error = null) }
        loadList()
    }

    private fun loadList() {
        listJob?.cancel()
        // طلب «المزيد» القديم يُلغى: لو وصل بعد الصفحة الأولى لألحق صفحة قديمة وقفز رقم الصفحة.
        moreJob?.cancel()
        val status = _state.value.status
        _state.update { it.copy(loading = true, loadingMore = false, error = null) }
        listJob = viewModelScope.launch {
            editorialCall { api.articles(status.wire, 1) }
                .onSuccess { page ->
                    _state.update {
                        it.copy(items = page.items, total = page.total ?: page.items.size, page = 1, loading = false)
                    }
                }
                .onFailure { e -> _state.update { it.copy(loading = false, error = e.editorialError()) } }
        }
    }

    fun loadMore() {
        val s = _state.value
        if (s.loading || s.loadingMore || !AdminText.canLoadMore(s.items.size, s.total)) return
        _state.update { it.copy(loadingMore = true) }
        moreJob = viewModelScope.launch {
            val next = s.page + 1
            editorialCall { api.articles(s.status.wire, next) }
                .onSuccess { page ->
                    _state.update { cur ->
                        if (cur.status != s.status) return@update cur.copy(loadingMore = false)
                        val known = cur.items.map { it.id }.toSet()
                        cur.copy(items = cur.items + page.items.filter { it.id !in known }, page = next, loadingMore = false)
                    }
                }
                .onFailure { _state.update { it.copy(loadingMore = false, notice = "تعذّر جلب المزيد") } }
        }
    }

    fun publish(item: AdminNewsItem) {
        _state.update { it.copy(publishing = it.publishing + item.id) }
        viewModelScope.launch {
            editorialCall { api.publish(item.id) }
                .onSuccess {
                    _state.update { it.copy(publishing = it.publishing - item.id, notice = "نُشر «${item.title}»") }
                    load()
                }
                .onFailure { e -> _state.update { it.copy(publishing = it.publishing - item.id, notice = e.editorialError().message) } }
        }
    }

    /** يعيد null عند النجاح، أو رسالة الخطأ لتبقى نافذة السبب مفتوحة. */
    suspend fun perform(action: AdminWorkflowAction, item: AdminNewsItem, reason: String): String? {
        val text = reason.trim()
        val result = editorialCall {
            when (action) {
                AdminWorkflowAction.RequestRevision -> api.requestRevision(item.id, AdminReviewNotesBody(text))
                AdminWorkflowAction.Archive -> api.archive(item.id, AdminReviewNotesBody(text))
                AdminWorkflowAction.PermanentDelete -> {
                    val r = api.permanentDelete(item.id, AdminDeletionBody(text))
                    if (!r.isSuccessful) throw retrofit2.HttpException(r)
                }
            }
        }
        return result.fold(
            onSuccess = {
                _state.update { it.copy(notice = "تم: ${action.title}") }
                load()
                null
            },
            onFailure = { it.editorialError().message },
        )
    }

    fun clearNotice() = _state.update { it.copy(notice = null) }
}

/**
 * «لوحة واحدة، قائمة واحدة» للمدير العام (التصور المعتمد 12-07) — مرآة iOS
 * `AdminDashboardView`: رأس، «ما يخصك الآن» (القرارات، المحجوزة، الصندوق) مع
 * أرقام اليوم، صف شرائح واحد، قائمة بطاقات واحدة، ثم «إعدادات اللوحة».
 */
@Composable
fun AdminDashboardScreen(
    onBack: () -> Unit,
    onOpenDraft: (id: String) -> Unit,
    onOpenEditRequest: (id: String) -> Unit,
    onOpenContactMessages: () -> Unit,
    onOpenTickets: () -> Unit,
    onNewNews: () -> Unit,
    onNewOpinion: () -> Unit = {},
    onEditArticle: (id: String) -> Unit = {},
    onOpenArticle: (slug: String) -> Unit = {},
    onOpenNotifications: () -> Unit = {},
    viewModel: AdminDashboardViewModel = hiltViewModel(),
    board: SupervisorNewsViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val desk by board.state.collectAsStateWithLifecycle()
    LifecycleResumeEffect(viewModel) {
        viewModel.load()
        board.load()
        onPauseOrDispose { }
    }
    var showNewChoice by remember { mutableStateOf(false) }
    var pendingPublish by remember { mutableStateOf<AdminNewsItem?>(null) }
    var pendingAction by remember { mutableStateOf<Pair<AdminWorkflowAction, AdminNewsItem>?>(null) }
    var selection by rememberSaveable { mutableStateOf("queue") }
    val colors = SabqTheme.colors

    val newsCount = desk.board.counts.all
    val opinionCount = if (desk.me?.canOpinion?.view == true) desk.opinions?.size ?: 0 else 0
    val queueCount = newsCount + opinionCount
    val holdsCount = desk.holds?.pending?.size ?: state.holdsCount
    val inbox = state.summary?.inbox
    val inboxCount = inbox?.let { it.contactPending + it.ticketsOpen } ?: 0

    fun select(id: String) {
        selection = id
        AdminArticleStatus.entries.firstOrNull { it.wire == id }?.let { status ->
            if (status != AdminArticleStatus.Published) viewModel.select(status)
        }
    }

    SabqDetailScaffold(
        title = "",
        onBack = onBack,
        modifier = Modifier.background(Dash.canvas()),
        trailing = {
            Box(
                Modifier.size(40.dp).clip(CircleShape).background(colors.surface).clickable { showNewChoice = true },
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Add, contentDescription = "محتوى جديد", tint = colors.ink)
                DropdownMenu(expanded = showNewChoice, onDismissRequest = { showNewChoice = false }) {
                    DropdownMenuItem(text = { Text("خبر") }, onClick = { showNewChoice = false; onNewNews() })
                    DropdownMenuItem(text = { Text("مقال رأي") }, onClick = { showNewChoice = false; onNewOpinion() })
                }
            }
        },
    ) {
        Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            DashHeader(Dash.eyebrow("المدير العام"))
            state.notice?.let { notice -> DashNote(notice, DashTone.Blue, onClick = viewModel::clearNotice) }

            val today = state.summary?.today
            DashHero(
                total = queueCount + holdsCount + inboxCount,
                unit = "تنتظرك",
                tiles = listOf(
                    DashTile("queue", queueCount, "بانتظار قرارك"),
                    DashTile("holds", holdsCount, "محجوزة"),
                    DashTile("inbox", inboxCount, "الصندوق"),
                ),
                selected = selection.takeIf { it == "queue" || it == "holds" || it == "inbox" },
                onSelect = ::select,
                note = desk.board.oldestAt?.let { "أقدمها " + EditorialText.relative(it).removePrefix("منذ ") },
                footer = listOf(
                    "نُشر اليوم" to (today?.published?.toString() ?: "—"),
                    "مجدول" to (state.counts?.scheduled ?: today?.scheduled)?.toString().orEmpty().ifBlank { "—" },
                    "مسودة" to (state.counts?.draft ?: today?.drafts)?.toString().orEmpty().ifBlank { "—" },
                ),
            )

            val chips = listOf(
                DashChip("queue", "بانتظار قرارك", queueCount),
                DashChip("holds", "محجوزة", holdsCount),
                DashChip("inbox", "الصندوق", inboxCount),
                DashChip(AdminArticleStatus.Draft.wire, "مسودات", state.counts?.draft),
                DashChip(AdminArticleStatus.Scheduled.wire, "مجدولة", state.counts?.scheduled),
                DashChip(AdminArticleStatus.Published.wire, "منشورة", null),
                DashChip(AdminArticleStatus.Archived.wire, "مؤرشفة", null),
            )
            DashChipRow(chips, selection, ::select)

            when (selection) {
                "queue" -> AdminQueueList(desk, board, onOpenDraft, onOpenEditRequest)
                "holds" -> PublishHoldsSection(desk.holds, desk.holdBusyId, desk.holdError, board::decideHold, board::returnHold)
                "inbox" -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    DashCard(
                        pills = listOf(DashPillSpec("رسائل القراء", DashTone.Blue)),
                        title = "رسائل التواصل",
                        meta = inbox?.let { "${it.contactPending} بانتظار الرد" } ?: "",
                    ) { DashActionButton("افتح", onClick = onOpenContactMessages) }
                    DashCard(
                        pills = listOf(DashPillSpec("الكتّاب", DashTone.Indigo)),
                        title = "استفسارات الكتّاب",
                        meta = inbox?.let { "${it.ticketsOpen} مفتوحة" } ?: "",
                    ) { DashActionButton("افتح", onClick = onOpenTickets) }
                }
                AdminArticleStatus.Published.wire -> PublishedNewsSection(
                    board = desk.published,
                    loadError = desk.publishedError,
                    busyId = desk.publishedBusyId,
                    actionError = desk.publishedActionError,
                    onRetry = board::load,
                    onToggle = board::togglePublished,
                    onOpen = { item -> onOpenArticle(item.slug.ifBlank { item.id }) },
                )
                else -> AdminArticlesList(
                    state = state,
                    onRetry = viewModel::load,
                    onLoadMore = viewModel::loadMore,
                    onPublish = { pendingPublish = it },
                    onAction = { action, item -> pendingAction = action to item },
                    onEdit = onEditArticle,
                )
            }

            DashSettingsGroup {
                desk.me?.takeIf { it.canNews }?.let { me ->
                    PushTargetSettingsRow(me, desk.pushTargetSaving, board::setPushTarget)
                    DashSettingsDivider()
                }
                DashSettingsRow("كل إشعاراتك", "افتح", onClick = onOpenNotifications)
            }
            desk.pushTargetError?.let { DashNote(it, DashTone.Red) }
        }
    }

    pendingPublish?.let { item ->
        val schedule = AdminScheduleText.of(item)
        val noun = if (item.isOpinion) "المقال" else "الخبر"
        AlertDialog(
            onDismissRequest = { pendingPublish = null },
            title = { Text("تأكيد النشر الآن") },
            text = {
                Text(
                    if (schedule != null && schedule.detail.isNotBlank()) {
                        "سيُنشر $noun فورًا. موعده المعروض: ${schedule.detail}. للجدولة في موعد آخر، افتحه في المحرر."
                    } else {
                        "سيُنشر $noun فورًا. للجدولة في موعد لاحق، افتحه في المحرر."
                    },
                )
            },
            confirmButton = { TextButton(onClick = { pendingPublish = null; viewModel.publish(item) }) { Text("نشر الآن") } },
            dismissButton = { TextButton(onClick = { pendingPublish = null }) { Text("إلغاء") } },
        )
    }

    pendingAction?.let { (action, item) ->
        AdminReasonDialog(
            action = action,
            onDismiss = { pendingAction = null },
            onSubmit = { reason -> viewModel.perform(action, item, reason).also { if (it == null) pendingAction = null } },
        )
    }
}

/** «بانتظار قرارك» للمدير العام: أخبار وطلبات تعديل ثم مقالات الرأي، في قائمة واحدة. */
@Composable
private fun AdminQueueList(
    desk: SupervisorNewsViewModel.UiState,
    board: SupervisorNewsViewModel,
    onOpenDraft: (String) -> Unit,
    onOpenEditRequest: (String) -> Unit,
) {
    val items = desk.board.visibleItems
    val opinions = desk.opinions.orEmpty().filter { it.article != null }
    val me = desk.me
    when {
        desk.boardFilter == null && desk.error == null -> DashLoading()
        items.isEmpty() && opinions.isEmpty() -> {
            desk.error?.let { DashNote(it.message, DashTone.Red, onClick = board::load) }
            DashEmpty("لا شيء ينتظر قرارك الآن")
        }
        else -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            items.forEach { item -> EditorialQueueCard(item, onOpenDraft, onOpenEditRequest) }
            if (opinions.isNotEmpty() && me != null) {
                OpinionPendingSection(opinions, me.canOpinion, onChanged = board::refreshOpinions)
            }
        }
    }
}

@Composable
private fun AdminArticlesList(
    state: AdminDashboardUiState,
    onRetry: () -> Unit,
    onLoadMore: () -> Unit,
    onPublish: (AdminNewsItem) -> Unit,
    onAction: (AdminWorkflowAction, AdminNewsItem) -> Unit,
    onEdit: (String) -> Unit,
) {
    when {
        state.loading && state.items.isEmpty() -> DashLoading()
        state.error != null && state.items.isEmpty() -> EditorialStatusView(state.error, loading = false, onRetry = onRetry)
        state.items.isEmpty() -> DashEmpty("لا شيء في ${state.status.label} حاليًا")
        else -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            state.items.forEach { item ->
                AdminItemCard(
                    item = item,
                    publishing = item.id in state.publishing,
                    onPublish = { onPublish(item) },
                    onAction = { action -> onAction(action, item) },
                    onEdit = { onEdit(item.id) },
                )
            }
            if (AdminText.canLoadMore(state.items.size, state.total)) {
                DashActionButton(if (state.loadingMore) "جارٍ الجلب…" else "جلب المزيد", soft = true, busy = state.loadingMore, onClick = onLoadMore)
            }
        }
    }
}

/** بطاقة مقال في شرائح الحالات — نفس بطاقة البند: «افتح» ظاهر، والباقي تحت ⋯. */
@Composable
private fun AdminItemCard(
    item: AdminNewsItem,
    publishing: Boolean,
    onPublish: () -> Unit,
    onAction: (AdminWorkflowAction) -> Unit,
    onEdit: () -> Unit,
) {
    val colors = SabqTheme.colors
    val schedule = AdminScheduleText.of(item)
    val pills = buildList {
        add(if (item.isOpinion) DashPillSpec("رأي", DashTone.Indigo) else DashPillSpec("خبر", DashTone.Blue))
        when {
            item.awaitingRevision -> add(DashPillSpec("بانتظار تعديل الكاتب", DashTone.Amber))
            schedule != null && schedule.overdue -> add(DashPillSpec(schedule.title, DashTone.Red))
            schedule != null && item.state == AdminArticleStatus.Scheduled -> add(DashPillSpec("مجدول ${schedule.detail}", DashTone.Blue))
            else -> add(DashPillSpec(item.state.badge, if (item.state == AdminArticleStatus.Published) DashTone.Green else DashTone.Gray))
        }
    }
    val (label, at) = AdminText.timestamp(item)
    DashCard(
        pills = pills,
        title = item.title,
        meta = listOf(item.author.ifBlank { "—" }, "$label ${EditorialText.dayTime(at)}").joinToString(" · "),
    ) {
        DashActionButton("افتح", soft = true, onClick = onEdit)
        Spacer(Modifier.weight(1f))
        DashMoreButton(busy = publishing) { close ->
            if (AdminText.canPublish(item)) {
                DropdownMenuItem(text = { Text("نشر الآن", color = colors.ink) }, onClick = { close(); onPublish() })
            }
            AdminWorkflowAction.available(item.state).forEach { action ->
                DropdownMenuItem(
                    text = { Text(action.title, color = if (action.destructive) colors.coral else colors.ink) },
                    onClick = { close(); onAction(action) },
                )
            }
        }
    }
}

@Composable
internal fun ShortcutRow(title: String, subtitle: String, icon: ImageVector, tint: Color, onClick: () -> Unit) {
    val colors = SabqTheme.colors
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).heightIn(min = 56.dp).padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(34.dp).clip(RoundedCornerShape(9.dp)).background(tint.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
            Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = colors.ink, maxLines = 1)
            Text(subtitle, fontSize = 12.sp, color = colors.secondaryInk, maxLines = 2)
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, contentDescription = null, tint = colors.tertiaryInk)
    }
}

/** نافذة السبب الإلزامي (5 أحرف على الأقل) — مرآة iOS `AdminReasonSheet`. */
@Composable
internal fun AdminReasonDialog(
    action: AdminWorkflowAction,
    onDismiss: () -> Unit,
    onSubmit: suspend (String) -> String?,
) {
    val colors = SabqTheme.colors
    var text by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    val valid = AdminWorkflowAction.isValidReason(text)
    AlertDialog(
        onDismissRequest = { if (!busy) onDismiss() },
        title = { Text(action.title) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(action.explanation, fontSize = 13.sp, color = colors.secondaryInk)
                OutlinedTextField(
                    value = text,
                    onValueChange = { text = it },
                    label = { Text(action.fieldLabel) },
                    minLines = 4,
                    modifier = Modifier.fillMaxWidth(),
                )
                Text(
                    "5 أحرف على الأقل",
                    fontSize = 11.sp,
                    color = if (text.isNotBlank() && !valid) colors.coral else colors.tertiaryInk,
                )
                error?.let { Text(it, fontSize = 12.sp, color = colors.coral) }
            }
        },
        confirmButton = {
            TextButton(
                enabled = valid && !busy,
                onClick = {
                    busy = true
                    error = null
                    scope.launch {
                        val failure = onSubmit(text)
                        busy = false
                        error = failure
                    }
                },
            ) {
                Text(if (busy) "جارٍ التنفيذ…" else action.confirmTitle, color = if (action.destructive) colors.coral else colors.brandBlue)
            }
        },
        dismissButton = { TextButton(enabled = !busy, onClick = onDismiss) { Text("إلغاء") } },
    )
}
