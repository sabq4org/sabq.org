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

@Composable
fun AdminDashboardScreen(
    onBack: () -> Unit,
    onOpenQueue: (filter: String) -> Unit,
    onOpenContactMessages: () -> Unit,
    onOpenTickets: () -> Unit,
    onNewNews: () -> Unit,
    onNewOpinion: () -> Unit = {},
    onEditArticle: (id: String) -> Unit = {},
    viewModel: AdminDashboardViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LifecycleResumeEffect(viewModel) {
        viewModel.load()
        onPauseOrDispose { }
    }
    var showNewChoice by remember { mutableStateOf(false) }
    var pendingPublish by remember { mutableStateOf<AdminNewsItem?>(null) }
    var pendingAction by remember { mutableStateOf<Pair<AdminWorkflowAction, AdminNewsItem>?>(null) }
    val colors = SabqTheme.colors

    var hubTab by rememberSaveable { mutableStateOf(AdminHubTab.Home) }
    val queueCount = state.queue?.counts?.all ?: 0
    val inboxCount = state.summary?.inbox?.let { it.contactPending + it.ticketsOpen } ?: 0
    val todayLine = remember { hubTodayLine() }

    Box(Modifier.fillMaxSize().background(HubColors.canvas())) {
    SabqDetailScaffold(
        title = "",
        onBack = onBack,
        modifier = Modifier.background(HubColors.canvas()),
        trailing = {
            // في «المقالات» زر «+ خبر أو رأي» في الرأس، فلا زر ثانٍ هنا.
            if (hubTab != AdminHubTab.Articles) Box(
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
        Column(Modifier.padding(horizontal = 18.dp, vertical = 6.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            state.notice?.let { notice ->
                Text(
                    notice,
                    fontSize = 13.sp,
                    color = colors.ink,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(colors.paleFill)
                        .clickable { viewModel.clearNotice() }
                        .padding(12.dp),
                )
            }

            when (hubTab) {
                AdminHubTab.Home -> {
                    HubHeader(todayLine, "لوحة التحكم")
                    DecisionsCard(
                        queueCount = queueCount,
                        holdsCount = state.holdsCount,
                        inboxCount = inboxCount,
                        oldestAt = state.queue?.oldestAt,
                        onQueue = { onOpenQueue("all") },
                        onHolds = { onOpenQueue("all") },
                        onInbox = { hubTab = AdminHubTab.Inbox },
                    )
                    HubLabel("اليوم")
                    TodayCard(state.summary, state.counts?.scheduled, state.counts?.draft, state.queue?.counts?.editRequests ?: 0)
                    HubLabel("الأقسام")
                    SectionsCard(
                        queueCount = queueCount,
                        holdsCount = state.holdsCount,
                        onQueue = { onOpenQueue("all") },
                        onHolds = { onOpenQueue("all") },
                    )
                }
                AdminHubTab.Articles -> {
                    Row(verticalAlignment = Alignment.Bottom) {
                        HubHeader("كل الأقسام", "المقالات", Modifier.weight(1f))
                        Box(
                            Modifier
                                .heightIn(min = 40.dp)
                                .clip(CircleShape)
                                .background(HubColors.selected)
                                .clickable { showNewChoice = true }
                                .padding(horizontal = 16.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text("+ خبر أو رأي", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
                        }
                    }
                    EditorialChipRow(
                        options = AdminArticleStatus.entries,
                        selected = state.status,
                        title = { it.label },
                        count = { status ->
                            when (status) {
                                AdminArticleStatus.Draft -> state.counts?.draft
                                AdminArticleStatus.Scheduled -> state.counts?.scheduled
                                else -> null
                            }
                        },
                        onSelect = viewModel::select,
                    )

                    when {
                        state.loading && state.items.isEmpty() -> Box(Modifier.fillMaxWidth().heightIn(min = 200.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(color = colors.primaryEnd)
                        }
                        state.error != null && state.items.isEmpty() -> EditorialStatusView(state.error, loading = false, onRetry = viewModel::load)
                        state.items.isEmpty() -> Text(
                            "لا شيء في ${state.status.label} حاليًا",
                            fontSize = 14.sp,
                            color = colors.secondaryInk,
                            modifier = Modifier.fillMaxWidth().padding(vertical = 40.dp),
                        )
                        else -> {
                            EditorialSurface(padding = 0.dp) {
                                Column(Modifier.padding(horizontal = 16.dp)) {
                                    state.items.forEachIndexed { index, item ->
                                        if (index > 0) HorizontalDivider(color = colors.outline)
                                        AdminCompactRow(
                                            item = item,
                                            publishing = item.id in state.publishing,
                                            onPublish = { pendingPublish = item },
                                            onAction = { action -> pendingAction = action to item },
                                            onEdit = { onEditArticle(item.id) },
                                        )
                                    }
                                }
                            }
                            if (AdminText.canLoadMore(state.items.size, state.total)) {
                                Box(
                                    Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(12.dp))
                                        .border(1.dp, colors.outline, RoundedCornerShape(12.dp))
                                        .clickable(enabled = !state.loadingMore) { viewModel.loadMore() }
                                        .padding(vertical = 12.dp),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Text(if (state.loadingMore) "جارٍ الجلب…" else "جلب المزيد", color = colors.primaryEnd, fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
                AdminHubTab.Inbox -> {
                    HubHeader("رسائل القراء والكتّاب", "صندوق الإدارة")
                    InboxCard(state.summary, onOpenContactMessages, onOpenTickets)
                }
            }
        }
    }
    HubTabBar(hubTab, { hubTab = it }, Modifier.align(Alignment.BottomCenter))
    }

    pendingPublish?.let { item ->
        val schedule = AdminScheduleText.of(item)
        AlertDialog(
            onDismissRequest = { pendingPublish = null },
            title = { Text("تأكيد النشر الآن") },
            text = {
                Text(
                    if (schedule != null && schedule.detail.isNotBlank()) {
                        "سيُنشر المقال فورًا. موعده المعروض: ${schedule.detail}. للجدولة في موعد آخر، افتح تعديل المقال."
                    } else {
                        "سيُنشر المقال فورًا. للجدولة في موعد لاحق، افتح تعديل المقال."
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

@Composable
private fun AdminCompactRow(
    item: AdminNewsItem,
    publishing: Boolean,
    onPublish: () -> Unit,
    onAction: (AdminWorkflowAction) -> Unit,
    onEdit: () -> Unit = {},
) {
    // سطر واحد لكل مقال كما في iOS AdminCompactRow: العنوان يفتح المحرر، والأوامر كلها تحت ⋯.
    val colors = SabqTheme.colors
    var menu by remember { mutableStateOf(false) }
    Row(
        Modifier.fillMaxWidth().padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(
            Modifier.weight(1f).clickable(onClickLabel = "تحرير", onClick = onEdit),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                item.title,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                color = colors.ink,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            val (label, at) = AdminText.timestamp(item)
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    if (item.isOpinion) "رأي" else "خبر",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (item.isOpinion) HubColors.indigoInk() else colors.primaryEnd,
                )
                Text(
                    "· ${item.author.ifBlank { "—" }} · $label ${EditorialText.dayTime(at)}",
                    fontSize = 12.sp,
                    color = colors.secondaryInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            val schedule = AdminScheduleText.of(item)
            if (item.awaitingRevision) {
                Text("بانتظار تعديل الكاتب", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = HubColors.holdInk())
            } else if (schedule != null && (item.state == AdminArticleStatus.Scheduled || schedule.overdue)) {
                Text(
                    "${schedule.title} ${schedule.detail}",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = if (schedule.overdue) HubColors.holdInk() else colors.primaryEnd,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) {
            if (publishing) {
                CircularProgressIndicator(color = colors.primaryEnd, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
            } else {
                Box(
                    Modifier.size(34.dp).clip(CircleShape).background(HubColors.canvas()).clickable { menu = true },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.MoreHoriz, contentDescription = "إجراءات", tint = colors.secondaryInk, modifier = Modifier.size(18.dp))
                }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    if (AdminText.canPublish(item)) {
                        DropdownMenuItem(text = { Text("نشر الآن", color = colors.ink) }, onClick = { menu = false; onPublish() })
                    }
                    AdminWorkflowAction.available(item.state).forEach { action ->
                        DropdownMenuItem(
                            text = { Text(action.title, color = if (action.destructive) colors.coral else colors.ink) },
                            onClick = { menu = false; onAction(action) },
                        )
                    }
                }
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
