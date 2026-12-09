package com.sabq.smart.feature.editorial

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Newspaper
import androidx.compose.material.icons.outlined.Notifications
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.sabq.smart.data.AuthRepository
import com.sabq.smart.ui.components.SabqDetailScaffold
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import java.text.NumberFormat
import java.util.Locale
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * «أخباري» — لوحة المراسل. نسخة من iOS `ReporterNewsView`: ملخّص «يحتاج تعديلك»،
 * الشرائح، قائمة فيها ملاحظة المحرر وملصق طلب التعديل، ثم «أداء أخباري».
 * المصدر: GET /api/v1/editorial/my-news.
 */
@HiltViewModel
class ReporterNewsViewModel @Inject constructor(
    private val api: EditorialApi,
    auth: AuthRepository,
) : ViewModel() {

    data class UiState(
        val filter: MyNewsFilter = MyNewsFilter.All,
        /** الفلتر الذي تخصه [board] (null قبل أول تحميل ناجح). */
        val boardFilter: MyNewsFilter? = null,
        val board: MyNewsBoard = MyNewsBoard(),
        val error: EditorialError? = null,
        val actionError: String? = null,
        val cancelTarget: MyNewsItem? = null,
    )

    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state.asStateFlow()
    private var loadJob: Job? = null

    init {
        // حساب آخر: لا يبقى شيء من قائمة السابق.
        viewModelScope.launch {
            auth.user.map { it?.id }.distinctUntilChanged().drop(1).collect {
                _state.value = UiState(filter = _state.value.filter)
                load()
            }
        }
    }

    fun select(filter: MyNewsFilter) {
        if (filter == _state.value.filter) return
        _state.update { it.copy(filter = filter) }
        load()
    }

    /** «الأحدث يفوز»: طلب فلتر سابق يُلغى فلا يبدّل القائمة الحالية. */
    fun load() {
        loadJob?.cancel()
        val filter = _state.value.filter
        _state.update { it.copy(error = null) }
        loadJob = viewModelScope.launch {
            editorialCall { api.myNews(filter.wire) }
                .onSuccess { board -> _state.update { it.copy(board = board, boardFilter = filter, error = null) } }
                .onFailure { e -> _state.update { it.copy(error = e.editorialError()) } }
        }
    }

    fun askCancel(item: MyNewsItem?) = _state.update { it.copy(cancelTarget = item) }

    fun confirmCancel() {
        val item = _state.value.cancelTarget ?: return
        val id = item.pendingEditRequest?.id ?: return
        _state.update { it.copy(cancelTarget = null) }
        viewModelScope.launch {
            editorialCall { api.cancelEditRequest(id) }
                .onSuccess { _state.update { it.copy(actionError = null) }; load() }
                .onFailure { e -> _state.update { it.copy(actionError = e.editorialError().message) } }
        }
    }
}

/**
 * لوحة المراسل — «لوحة واحدة، قائمة واحدة» (التصور المعتمد 12-07)، مرآة iOS
 * `ReporterNewsView`: «+ خبر جديد» في الرأس، «يحتاج تعديلك» خاناته هي التنقل،
 * صف شرائح واحد، بطاقات بنود بنفس الشكل، ثم «إعدادات اللوحة».
 */
@Composable
fun ReporterNewsScreen(
    onBack: () -> Unit,
    onOpenNotifications: () -> Unit,
    onNewNews: () -> Unit,
    onRequestEdit: (MyNewsItem) -> Unit,
    onResubmit: (String) -> Unit,
    onOpenArticle: (String) -> Unit,
    onOpenPerformance: () -> Unit,
    viewModel: ReporterNewsViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    // يعود من «طلب تعديل» أو «خبر جديد» أو إعادة الإرسال: حدّث القائمة.
    LifecycleResumeEffect(viewModel) {
        viewModel.load()
        onPauseOrDispose { }
    }
    fun select(id: String) = viewModel.select(MyNewsFilter.entries.firstOrNull { it.wire == id } ?: MyNewsFilter.All)

    SabqDetailScaffold(
        title = "",
        onBack = onBack,
        modifier = Modifier.background(Dash.canvas()),
        trailing = {
            Row(
                Modifier.heightIn(min = 40.dp).clip(CircleShape).background(Dash.blue).clickable(onClick = onNewNews).padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(Icons.Filled.Add, null, tint = Color.White, modifier = Modifier.size(16.dp))
                Text("خبر جديد", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
            }
        },
    ) {
        Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            DashHeader(Dash.eyebrow("مراسل"))
            val counts = state.board.counts
            DashHero(
                label = "يحتاج تعديلك",
                total = counts.needs_changes,
                unit = "خبر",
                calmText = "لا شيء يحتاج تعديلك الآن",
                tiles = listOf(
                    DashTile(MyNewsFilter.NeedsChanges.wire, counts.needs_changes, "يحتاج تعديلك"),
                    DashTile(MyNewsFilter.Pending.wire, counts.pending, "قيد المراجعة"),
                    DashTile(MyNewsFilter.Scheduled.wire, counts.scheduled, "مجدول"),
                ),
                selected = state.filter.wire,
                onSelect = ::select,
            )
            DashChipRow(
                chips = MyNewsFilter.entries.map { DashChip(it.wire, it.title, counts.count(it)) },
                selected = state.filter.wire,
                onSelect = ::select,
            )
            state.actionError?.let { DashNote(it, DashTone.Red) }
            val error = state.error
            if (state.boardFilter == null || state.boardFilter != state.filter) {
                EditorialStatusView(error, loading = error == null, onRetry = viewModel::load)
            } else {
                error?.let { DashNote(it.message, DashTone.Red, onClick = viewModel::load) }
                val items = state.board.visibleItems
                if (items.isEmpty()) {
                    DashEmpty(
                        if (state.filter == MyNewsFilter.All) "لا توجد أخبار بعد" else "لا توجد أخبار هنا",
                        "أرسل خبرك من «خبر جديد» ويصل للمحررين فورًا.",
                    )
                } else {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        items.forEach { item ->
                            ReporterItemCard(
                                item = item,
                                onResubmit = { onResubmit(item.id) },
                                onRequestEdit = { onRequestEdit(item) },
                                onOpenArticle = { item.publishedSlug?.let(onOpenArticle) },
                                onCancel = { viewModel.askCancel(item) },
                            )
                        }
                    }
                }
            }
            DashSettingsGroup {
                DashSettingsRow("إشعاراتي التحريرية", "افتح", onClick = onOpenNotifications)
                DashSettingsDivider()
                DashSettingsRow("أداء أخباري", "المشاهدات والتفاعل", onClick = onOpenPerformance)
            }
        }
    }

    if (state.cancelTarget != null) {
        AlertDialog(
            onDismissRequest = { viewModel.askCancel(null) },
            title = { Text("إلغاء طلب التعديل؟") },
            text = { Text("يمكنك إرسال طلب جديد بعد الإلغاء.") },
            confirmButton = {
                TextButton(onClick = viewModel::confirmCancel) {
                    Text(EditorialStates.CANCEL_REQUEST, color = SabqTheme.colors.coral)
                }
            },
            dismissButton = { TextButton(onClick = { viewModel.askCancel(null) }) { Text("تراجع") } },
        )
    }
}

private fun stateTone(state: String): DashTone = when (state) {
    "needs_changes" -> DashTone.Amber
    "pending" -> DashTone.Blue
    "scheduled" -> DashTone.Indigo
    "published" -> DashTone.Green
    else -> DashTone.Gray
}

@Composable
private fun ReporterItemCard(
    item: MyNewsItem,
    onResubmit: () -> Unit,
    onRequestEdit: () -> Unit,
    onOpenArticle: () -> Unit,
    onCancel: () -> Unit,
) {
    val returned = item.state == "needs_changes"
    val hasPending = item.pendingEditRequest != null
    DashCard(
        pills = listOf(DashPillSpec(item.stateLabel, stateTone(item.state))),
        title = item.title,
        meta = metaLine(item),
        extra = {
            val notes = item.reviewNotes
            if (returned && !notes.isNullOrBlank()) DashNote("ملاحظة المحرر: $notes", DashTone.Amber)
            RequestBadge(item)
        },
    ) {
        when {
            returned -> DashActionButton(EditorialStates.RESUBMIT, onClick = onResubmit)
            item.canRequestEdit && !hasPending -> DashActionButton(EditorialStates.REQUEST_EDIT, onClick = onRequestEdit)
        }
        if (item.publishedSlug != null) DashActionButton(EditorialStates.OPEN_ARTICLE, soft = true, onClick = onOpenArticle)
        Spacer(Modifier.weight(1f))
        if (hasPending) {
            DashMoreButton { close ->
                DropdownMenuItem(
                    text = { Text(EditorialStates.CANCEL_REQUEST, color = SabqTheme.colors.coral) },
                    onClick = { close(); onCancel() },
                )
            }
        }
    }
}

/** الملصق كما في الويب. سيرفر أقدم بلا lastEditRequest: المفتوح فقط. */
@Composable
private fun RequestBadge(item: MyNewsItem) {
    val last = item.lastEditRequest
    if (last != null) {
        when (last.outcome) {
            "pending" -> EditRequestBadge(RequestOutcome.Pending, last.label, last.urgent)
            "approved" -> EditRequestBadge(RequestOutcome.Approved, EditorialText.relative(last.decidedAt))
            "rejected" -> {
                EditRequestBadge(RequestOutcome.Rejected, EditorialText.relative(last.decidedAt))
                last.decisionNote?.takeIf { it.isNotBlank() }?.let {
                    Text("السبب: $it", style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk))
                }
            }
        }
        return
    }
    item.pendingEditRequest?.let { EditRequestBadge(RequestOutcome.Pending, it.label) }
}

/** التاريخ وما يخص الحالة؛ اسم الحالة في الشارة وحدها. */
internal fun metaLine(item: MyNewsItem): String = when (item.state) {
    "published" -> {
        val views = if (item.views > 0) " · ${NumberFormat.getIntegerInstance(Locale.US).format(item.views)} مشاهدة" else ""
        EditorialText.dayTime(item.publishedAt) + views
    }
    "scheduled" -> EditorialText.dayTime(item.scheduledAt)
    "needs_changes" -> EditorialText.relative(item.reviewedAt ?: item.updatedAt)
    "pending" -> EditorialText.dayTime(item.submittedAt ?: item.createdAt)
    else -> EditorialText.dayTime(item.updatedAt)
}
