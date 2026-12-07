package com.sabq.smart.feature.editorial

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil.compose.AsyncImage
import com.sabq.smart.data.AuthRepository
import com.sabq.smart.feature.admin.HubCardButton
import com.sabq.smart.feature.admin.HubColors
import com.sabq.smart.feature.admin.HubGradientSummary
import com.sabq.smart.feature.admin.HubHeader
import com.sabq.smart.feature.admin.HubItemCard
import com.sabq.smart.feature.admin.HubPill
import com.sabq.smart.feature.admin.HubPillBar
import com.sabq.smart.feature.admin.HubPills
import com.sabq.smart.ui.components.SabqDetailScaffold
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import javax.inject.Inject
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

// ── «بانتظار قرارك» ────────────────────────────────────────────────

/**
 * لوحة المشرف — مرآة iOS `SupervisorNewsView`: أخبار المراسلين والبريد وطلبات
 * التعديل التي تنتظر قرارًا. المصدر: GET /api/v1/editorial/news (articles.publish).
 */
@HiltViewModel
class SupervisorNewsViewModel @Inject constructor(
    private val api: EditorialApi,
    auth: AuthRepository,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {

    data class UiState(
        val filter: EditorialNewsFilter = EditorialNewsFilter.All,
        val boardFilter: EditorialNewsFilter? = null,
        val board: EditorialNewsBoard = EditorialNewsBoard(),
        val error: EditorialError? = null,
        /** مكان إشعار المحرر (12-07)؛ null قبل التحميل أو لغير المحرر. */
        val me: EditorialMe? = null,
        val pushTargetSaving: Boolean = false,
        val pushTargetError: String? = null,
        /** «أخبار محجوزة» و«المنشور» (المرحلة ٥). */
        val holds: EditorialHoldsBoard? = null,
        val holdBusyId: String? = null,
        val holdError: String? = null,
        val published: EditorialPublishedBoard? = null,
        val publishedError: String? = null,
        val publishedBusyId: String? = null,
        val publishedActionError: String? = null,
        /** مقالات الرأي بانتظار التحرير (المرحلة ٥ب). */
        val opinions: List<EditorialOpinionPending>? = null,
    )

    private val _state = MutableStateFlow(UiState(filter = EditorialNewsFilter.fromWire(savedStateHandle.get<String>("filter"))))
    val state: StateFlow<UiState> = _state.asStateFlow()
    private var loadJob: Job? = null

    init {
        viewModelScope.launch {
            auth.user.map { it?.id }.distinctUntilChanged().drop(1).collect {
                _state.value = UiState(filter = _state.value.filter)
                load()
                loadMe()
            }
        }
        loadMe()
    }

    private fun loadMe() {
        viewModelScope.launch {
            editorialCall { api.me() }.onSuccess { me ->
                _state.update { it.copy(me = me) }
                if (me.canNews) loadManagerSections()
                if (me.canOpinion.view) loadOpinions()
            }
        }
    }

    fun setPushTarget(target: EditorialPushTarget) {
        val me = _state.value.me ?: return
        if (EditorialPushTarget.fromWire(me.pushTarget) == target || _state.value.pushTargetSaving) return
        _state.update { it.copy(pushTargetSaving = true, pushTargetError = null) }
        viewModelScope.launch {
            editorialCall { api.setPushTarget(PushTargetBody(target.wire)) }
                .onSuccess { r ->
                    _state.update { s -> s.copy(pushTargetSaving = false, me = s.me?.copy(pushTarget = r.pushTarget ?: target.wire)) }
                }
                .onFailure { e -> _state.update { it.copy(pushTargetSaving = false, pushTargetError = e.editorialError().message) } }
        }
    }

    /** الرأي مستقل عن صلاحية نشر الأخبار: يكفي canOpinion.view (كما في iOS). */
    private fun loadOpinions() {
        if (_state.value.me?.canOpinion?.view != true) return
        viewModelScope.launch {
            editorialCall { api.opinionPending() }.onSuccess { env -> _state.update { it.copy(opinions = env.items.filter { i -> i.article != null }) } }
        }
    }

    private fun loadManagerSections() {
        viewModelScope.launch {
            // القسم اختياري: الفشل يُبقي آخر نسخة ناجحة.
            editorialCall { api.holds() }.onSuccess { b -> _state.update { it.copy(holds = b) } }
        }
        viewModelScope.launch {
            editorialCall { api.published() }
                .onSuccess { b -> _state.update { it.copy(published = b, publishedError = null) } }
                .onFailure { e -> _state.update { it.copy(publishedError = e.editorialError().message) } }
        }
    }

    fun decideHold(hold: EditorialPublishHold, decision: EditorialHoldDecision) {
        if (_state.value.holdBusyId != null) return
        _state.update { it.copy(holdBusyId = hold.id, holdError = null) }
        viewModelScope.launch {
            editorialCall { api.decideHold(hold.id, ActionBody(decision.wire)) }
                .onFailure { e -> _state.update { it.copy(holdError = e.editorialError().message) } }
            _state.update { it.copy(holdBusyId = null) }
            loadManagerSections()
        }
    }

    fun returnHold(hold: EditorialPublishHold, note: String) {
        if (_state.value.holdBusyId != null) return
        _state.update { it.copy(holdBusyId = hold.id, holdError = null) }
        viewModelScope.launch {
            editorialCall { api.returnHold(hold.id, NoteBody(note.trim())) }
                .onFailure { e -> _state.update { it.copy(holdError = e.editorialError().message) } }
            _state.update { it.copy(holdBusyId = null) }
            loadManagerSections()
        }
    }

    /** بعد قرار في مقال رأي: يعيد تحميل القائمة. */
    fun refreshOpinions() = loadOpinions()

    fun togglePublished(item: EditorialPublishedItem, action: EditorialPublishedAction) {
        if (_state.value.publishedBusyId != null) return
        _state.update { it.copy(publishedBusyId = item.id, publishedActionError = null) }
        viewModelScope.launch {
            editorialCall { api.togglePublished(item.id, ActionBody(action.wire)) }
                .onSuccess { env ->
                    val r = env.item
                    _state.update { s ->
                        val board = s.published ?: return@update s.copy(publishedBusyId = null)
                        val items = board.items.map { row ->
                            when {
                                row.id == item.id -> row.copy(isBreaking = r.isBreaking, isFeatured = r.isFeatured, hideFromHomepage = r.hideFromHomepage)
                                // عاجل واحد: الخادم أطفأ العاجل السابق.
                                action == EditorialPublishedAction.ToggleBreaking && r.isBreaking -> row.copy(isBreaking = false)
                                else -> row
                            }
                        }
                        s.copy(published = board.copy(items = items), publishedBusyId = null)
                    }
                }
                .onFailure { e -> _state.update { it.copy(publishedBusyId = null, publishedActionError = e.editorialError().message) } }
        }
    }

    fun select(filter: EditorialNewsFilter) {
        if (filter == _state.value.filter) return
        _state.update { it.copy(filter = filter) }
        load()
    }

    fun load() {
        loadJob?.cancel()
        val filter = _state.value.filter
        _state.update { it.copy(error = null) }
        loadJob = viewModelScope.launch {
            editorialCall { api.newsBoard(filter.wire) }
                .onSuccess { board ->
                    _state.update { it.copy(board = board, boardFilter = filter, error = null) }
                    if (_state.value.me?.canNews == true) loadManagerSections()
                    loadOpinions()
                }
                .onFailure { e -> _state.update { it.copy(error = e.editorialError()) } }
        }
    }
}

@Composable
fun SupervisorNewsScreen(
    isPlatformAdmin: Boolean,
    onBack: () -> Unit,
    onOpenDraft: (String) -> Unit,
    onOpenEditRequest: (String) -> Unit,
    onNewNews: () -> Unit,
    onNewOpinion: () -> Unit,
    onOpenNotifications: () -> Unit = {},
    viewModel: SupervisorNewsViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LifecycleResumeEffect(viewModel) {
        viewModel.load()
        onPauseOrDispose { }
    }
    var showNewChoice by remember { mutableStateOf(false) }
    // تبويبات مدير المحتوى (التصور 12-07): 0 بانتظار قرارك، 1 المنشور، 2 الإشعارات.
    var tab by rememberSaveable { mutableStateOf(0) }
    val showQueue = isPlatformAdmin || tab == 0
    val showPublished = isPlatformAdmin || tab == 1

    Box(Modifier.fillMaxSize()) {
    SabqDetailScaffold(
        // للإدارة الكاملة هذه صفحة فرعية من «لوحة التحكم»؛ للمحرر هي لوحته.
        title = if (isPlatformAdmin) "بانتظار قرارك" else "لوحة التحكم",
        onBack = onBack,
        trailing = {
            // المحرر بلا دور مراسل أو كاتب: هذه لوحته الوحيدة، فالإنشاء هنا.
            if (!isPlatformAdmin) {
                Box(
                    Modifier
                        .size(40.dp)
                        .clip(CircleShape)
                        .background(SabqTheme.colors.surface)
                        .clickable { showNewChoice = true },
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Filled.Add, contentDescription = "محتوى جديد", tint = SabqTheme.colors.ink)
                }
            }
        },
    ) {
        Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            when {
                showQueue -> HubHeader(EditorialText.todayLine(), "بانتظار قرارك")
                showPublished -> HubHeader("اليوم", "المنشور")
                else -> HubHeader("مدير المحتوى", "الإشعارات")
            }
            if (!isPlatformAdmin && tab == 2) {
                HubItemCard(onClick = onOpenNotifications) {
                    Text("كل إشعاراتك", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
                    Text("أخبار جديدة، طلبات تعديل، إعادة إرسال", fontSize = 12.sp, color = SabqTheme.colors.secondaryInk)
                }
                state.me?.takeIf { it.canNews }?.let { me ->
                    PushTargetRow(me, state.pushTargetSaving, state.pushTargetError, viewModel::setPushTarget)
                }
                return@Column
            }
            if (!showQueue) {
                state.me?.takeIf { it.canNews }?.let {
                    PublishedNewsSection(
                        board = state.published,
                        loadError = state.publishedError,
                        busyId = state.publishedBusyId,
                        actionError = state.publishedActionError,
                        onRetry = viewModel::load,
                        onToggle = viewModel::togglePublished,
                    )
                }
                return@Column
            }
            if (state.me?.canNews == true) {
                // ما ينتظر رئيس التحرير أولًا: أخبار طُلب نشرها وفيها كلمة محظورة.
                state.holds?.takeIf { it.pending.isNotEmpty() }?.let { holds ->
                    PublishHoldsSection(holds, state.holdBusyId, state.holdError, viewModel::decideHold, viewModel::returnHold)
                }
            }
            val error = state.error
            if (state.boardFilter == null) {
                EditorialStatusView(error, loading = error == null, onRetry = viewModel::load)
                return@Column
            }
            BoardSummary(state.board)
            EditorialChipRow(
                options = EditorialNewsFilter.entries,
                selected = state.filter,
                title = { it.title },
                count = { state.board.counts.count(it) },
                onSelect = viewModel::select,
            )
            if (error != null && state.boardFilter == state.filter) {
                Text(error.message, style = SabqTheme.typography.meta.copy(color = EditorialWarning))
            }
            val items = state.board.visibleItems
            when {
                state.boardFilter != state.filter -> EditorialStatusView(error, loading = error == null, onRetry = viewModel::load)
                items.isEmpty() -> Text(
                    "لا شيء ينتظر قرارك الآن.",
                    modifier = Modifier.fillMaxWidth().padding(vertical = 32.dp),
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                    style = SabqTheme.typography.excerpt.copy(color = SabqTheme.colors.secondaryInk),
                )
                else -> Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    items.forEach { item ->
                        if (item.isDraft) DraftRow(item) { onOpenDraft(item.id) } else RequestRow(item) { onOpenEditRequest(item.id) }
                    }
                }
            }
            state.me?.takeIf { it.canOpinion.view }?.let { me ->
                // مقالات الرأي بانتظار التحرير (المرحلة ٥ب)، كتبويب «الرأي» في «مكتب سبق».
                state.opinions?.takeIf { it.isNotEmpty() }?.let { items ->
                    OpinionPendingSection(items, me.canOpinion, onChanged = viewModel::refreshOpinions)
                }
            }
            if (isPlatformAdmin) {
                state.me?.takeIf { it.canNews }?.let { me ->
                    PublishedNewsSection(
                        board = state.published,
                        loadError = state.publishedError,
                        busyId = state.publishedBusyId,
                        actionError = state.publishedActionError,
                        onRetry = viewModel::load,
                        onToggle = viewModel::togglePublished,
                    )
                    PushTargetRow(me, state.pushTargetSaving, state.pushTargetError, viewModel::setPushTarget)
                }
            }
        }
    }
    if (!isPlatformAdmin) {
        HubPillBar(listOf("بانتظار قرارك", "المنشور", "الإشعارات"), tab, { tab = it }, Modifier.align(Alignment.BottomCenter))
    }
    }

    if (showNewChoice) {
        AlertDialog(
            onDismissRequest = { showNewChoice = false },
            title = { Text("نوع المحتوى") },
            confirmButton = {
                TextButton(onClick = { showNewChoice = false; onNewNews() }) { Text("خبر") }
            },
            dismissButton = {
                TextButton(onClick = { showNewChoice = false; onNewOpinion() }) { Text("مقال رأي") }
            },
        )
    }
}

/** «تصلني إشعارات الأخبار الجديدة على» — مطابق iOS `pushTargetRow`. */
@Composable
private fun PushTargetRow(
    me: EditorialMe,
    saving: Boolean,
    error: String?,
    onSelect: (EditorialPushTarget) -> Unit,
) {
    val current = EditorialPushTarget.fromWire(me.pushTarget)
    var open by remember { mutableStateOf(false) }
    EditorialSurface {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                "إشعارات الأخبار الجديدة وطلبات التعديل",
                style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.secondaryInk),
            )
            Box {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 44.dp).clickable(enabled = !saving) { open = true },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("تصلني على", modifier = Modifier.weight(1f), style = SabqTheme.typography.cardTitle.copy(color = SabqTheme.colors.ink))
                    if (saving) {
                        CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    } else {
                        Text(current.title, style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.brandBlue))
                    }
                }
                DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                    EditorialPushTarget.entries.forEach { option ->
                        DropdownMenuItem(
                            text = { Text(if (option == current) "✓ ${option.title}" else option.title) },
                            onClick = { open = false; onSelect(option) },
                        )
                    }
                }
            }
            Text(
                if (me.hasDesk) "«مكتب سبق» مثبت على جهازك." else "«مكتب سبق» غير مثبت، فتصلك هنا في الوضع التلقائي.",
                style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk),
            )
            if (error != null) {
                Text(error, style = SabqTheme.typography.meta.copy(color = EditorialWarning))
            }
        }
    }
}

@Composable
private fun BoardSummary(board: EditorialNewsBoard) {
    HubGradientSummary(
        eyebrow = null,
        count = board.counts.all,
        unit = "تنتظرك",
        detail = board.breakdown,
        sideLabel = "أقدمها",
        sideValue = board.oldestAt?.let { EditorialText.relative(it).removePrefix("منذ ") },
    )
}

@Composable
private fun DraftRow(item: EditorialNewsItem, onClick: () -> Unit) {
    HubItemCard(onClick) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            HubPill(if (item.channel == "email") "خبر بالبريد" else "خبر مراسل", HubPills.amberInk, HubPills.amberSoft)
            if (item.isBreaking) HubPill("عاجل", HubPills.urgentInk, HubPills.urgentSoft)
            Spacer(Modifier.weight(1f))
            Text(EditorialText.relative(item.submittedAt), fontSize = 12.sp, color = SabqTheme.colors.secondaryInk)
        }
        Text(item.title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, lineHeight = 22.sp)
        Text(
            listOf(
                item.reporterName.orEmpty(),
                item.categoryName.orEmpty(),
                if (item.albumCount > 0) "${item.albumCount + 1} صور" else "",
                channelTitle(item.channel),
            ).filter { it.isNotBlank() }.joinToString(" · "),
            fontSize = 12.sp,
            color = SabqTheme.colors.secondaryInk,
        )
        item.lockedBy?.let { LockedLine("مفتوح الآن عند $it") }
        HubCardButton("افتح وقرّر", onClick)
    }
}

@Composable
private fun RequestRow(item: EditorialNewsItem, onClick: () -> Unit) {
    HubItemCard(onClick) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            HubPill("طلب تعديل", HubPills.indigoInk, HubColors.lavender())
            if (item.urgent) HubPill("عاجل", HubPills.urgentInk, HubPills.urgentSoft)
            Spacer(Modifier.weight(1f))
            Text(EditorialText.relative(item.submittedAt), fontSize = 12.sp, color = SabqTheme.colors.secondaryInk)
        }
        Text(item.title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, lineHeight = 22.sp)
        Text(
            listOf(item.requesterName.orEmpty(), item.label?.takeIf { it.isNotBlank() } ?: item.onWhat)
                .filter { it.isNotBlank() }.joinToString(" · "),
            fontSize = 12.sp,
            color = SabqTheme.colors.secondaryInk,
        )
        HubCardButton(EditorialStates.REVIEW_REQUEST, onClick)
    }
}

@Composable
private fun LockedLine(text: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Icon(Icons.Outlined.Lock, null, tint = EditorialWarning, modifier = Modifier.size(14.dp))
        Text(text, style = SabqTheme.typography.meta.copy(color = EditorialWarning))
    }
}

// ── استعراض الخبر ──────────────────────────────────────────────────

/** استعراض خبر ينتظر القرار: انشر الآن، جدول، أو أعده للمراسل، مع اختيار القسم. */
@HiltViewModel
class SupervisorNewsPreviewViewModel @Inject constructor(
    private val api: EditorialApi,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {
    private val id: String = savedStateHandle.get<String>("id").orEmpty()

    data class UiState(
        val article: EditorialNewsPreview? = null,
        val categories: List<EditorialCategory> = emptyList(),
        val categoryId: String? = null,
        val error: EditorialError? = null,
        val busy: Boolean = false,
        val actionError: String? = null,
        val doneMessage: String? = null,
    ) {
        val categoryName: String
            get() = categories.firstOrNull { it.id == categoryId }?.name ?: article?.category?.name ?: "اختر القسم"

        /** القسم يُرسل فقط إن غيّره المحرر. */
        val chosenCategory: String? get() = categoryId?.takeIf { it != article?.category?.id }
    }

    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state.asStateFlow()

    init {
        load()
    }

    fun load() {
        _state.update { it.copy(error = null) }
        viewModelScope.launch {
            val categories = async { editorialCall { api.categories() }.getOrNull()?.categories.orEmpty() }
            editorialCall { api.preview(id) }
                .onSuccess { env -> _state.update { it.copy(article = env.article, categories = categories.await(), error = null) } }
                .onFailure { e -> _state.update { it.copy(error = e.editorialError()) } }
        }
    }

    fun chooseCategory(id: String) = _state.update { it.copy(categoryId = id) }

    private fun act(done: String, call: suspend () -> Unit) {
        if (_state.value.busy) return
        _state.update { it.copy(busy = true, actionError = null) }
        viewModelScope.launch {
            editorialCall { call() }
                .onSuccess { _state.update { it.copy(busy = false, doneMessage = done) } }
                .onFailure { e -> _state.update { it.copy(busy = false, actionError = e.editorialError().message) } }
        }
    }

    fun publish() {
        val s = _state.value
        val article = s.article ?: return
        act("نُشر الخبر") { api.publish(id, PublishBody(article.updatedAt, s.chosenCategory)) }
    }

    fun schedule(at: Instant) {
        val s = _state.value
        val article = s.article ?: return
        // موعد مضى يُنشر فورًا على الخادم بلا قصد: نرفضه هنا برسالة واضحة.
        if (!at.isAfter(Instant.now().plusSeconds(60))) {
            _state.update { it.copy(actionError = "اختر موعدًا لاحقًا. للنشر الآن استخدم «انشر الآن».") }
            return
        }
        act("جُدول للنشر ${EditorialText.dayTime(at, zone = ZoneId.of("Asia/Riyadh"))} بتوقيت الرياض") {
            api.schedule(id, ScheduleBody(EditorialText.isoUtc(at), article.updatedAt, s.chosenCategory))
        }
    }

    fun returnToReporter(note: String) = act("أُعيد للمراسل") { api.returnToReporter(id, NoteBody(note.trim())) }

    /** تعديل سريع قبل القرار (12-07): يحفظ ثم يعيد تحميل الخبر بنسخته الجديدة. */
    fun quickEdit(title: String, subtitle: String, breaking: Boolean, featured: Boolean, hidden: Boolean, done: (String?) -> Unit) {
        val article = _state.value.article ?: return
        val version = article.updatedAt ?: return done("حدّث الشاشة ثم أعد المحاولة")
        val t = title.trim()
        val sub = subtitle.trim()
        val body = QuickEditBody(
            expectedUpdatedAt = version,
            title = t.takeIf { it != article.title },
            subtitle = sub.takeIf { it != (article.subtitle ?: "") },
            isBreaking = breaking.takeIf { it != article.isBreaking },
            isFeatured = featured.takeIf { it != article.isFeatured },
            hideFromHomepage = hidden.takeIf { it != article.hideFromHomepage },
        )
        if (body.isEmpty) return done(null)
        _state.update { it.copy(busy = true) }
        viewModelScope.launch {
            editorialCall { api.quickEdit(id, body) }
                .onSuccess {
                    _state.update { it.copy(busy = false) }
                    done(null)
                    load()
                }
                .onFailure { e ->
                    _state.update { it.copy(busy = false) }
                    done(e.editorialError().message)
                }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SupervisorNewsPreviewScreen(
    onBack: () -> Unit,
    viewModel: SupervisorNewsPreviewViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var confirmPublish by remember { mutableStateOf(false) }
    var pickDate by remember { mutableStateOf(false) }
    var pickedDate by remember { mutableStateOf<LocalDate?>(null) }
    var showReturn by remember { mutableStateOf(false) }
    var showQuickEdit by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().background(SabqTheme.colors.background)) {
        Box(Modifier.weight(1f)) {
            SabqDetailScaffold(title = "استعراض الخبر", onBack = onBack) {
                Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    val article = state.article
                    if (article == null) {
                        EditorialStatusView(state.error, loading = state.error == null, onRetry = viewModel::load)
                    } else {
                        PreviewContent(article, state, viewModel, onQuickEdit = { showQuickEdit = true })
                    }
                }
            }
        }
        val article = state.article
        if (article != null) {
            EditorialBottomBar {
                when {
                    state.doneMessage != null -> EditorialDoneLine(state.doneMessage!!)
                    article.isDecidable -> {
                        state.actionError?.let {
                            Text(it, modifier = Modifier.fillMaxWidth(), style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.coral))
                        }
                        EditorialActionButton("انشر الآن", busy = state.busy) { confirmPublish = true }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            EditorialActionButton(
                                "جدول",
                                modifier = Modifier.weight(1f),
                                style = EditorialButtonStyle.Secondary,
                                enabled = !state.busy,
                            ) { pickDate = true }
                            EditorialActionButton(
                                "أعده للمراسل",
                                modifier = Modifier.weight(1f),
                                style = EditorialButtonStyle.Secondary,
                                enabled = !state.busy,
                            ) { showReturn = true }
                        }
                        Text(
                            "نفس القرار يظهر فورًا على الويب و«مكتب سبق»",
                            modifier = Modifier.navigationBarsPadding(),
                            style = SabqTheme.typography.metaSmall.copy(color = SabqTheme.colors.secondaryInk),
                        )
                    }
                    else -> Text(
                        "هذا الخبر لم يعد ينتظر قرارًا (${editorialStatusLabel(article.status)}).",
                        modifier = Modifier.navigationBarsPadding().heightIn(min = 50.dp).padding(top = 14.dp),
                        style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk),
                    )
                }
            }
        }
    }

    if (confirmPublish) {
        AlertDialog(
            onDismissRequest = { confirmPublish = false },
            title = { Text("نشر الخبر الآن؟") },
            text = { Text("يظهر للقراء فورًا على الموقع والتطبيقات.") },
            confirmButton = { TextButton(onClick = { confirmPublish = false; viewModel.publish() }) { Text("انشر الآن") } },
            dismissButton = { TextButton(onClick = { confirmPublish = false }) { Text("تراجع") } },
        )
    }

    if (pickDate) {
        val riyadh = ZoneId.of("Asia/Riyadh")
        val today = LocalDate.now(riyadh)
        val dateState = rememberDatePickerState(
            initialSelectedDateMillis = today.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(),
            selectableDates = object : SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long): Boolean =
                    !Instant.ofEpochMilli(utcTimeMillis).atZone(ZoneOffset.UTC).toLocalDate().isBefore(today)
            },
        )
        DatePickerDialog(
            onDismissRequest = { pickDate = false },
            confirmButton = {
                TextButton(onClick = {
                    pickedDate = dateState.selectedDateMillis?.let { Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate() }
                    pickDate = false
                }) { Text("التالي") }
            },
            dismissButton = { TextButton(onClick = { pickDate = false }) { Text("إلغاء") } },
        ) { DatePicker(state = dateState) }
    }

    pickedDate?.let { date ->
        val riyadh = ZoneId.of("Asia/Riyadh")
        val next = LocalTime.now(riyadh).plusHours(1)
        val timeState = rememberTimePickerState(initialHour = next.hour, initialMinute = next.minute, is24Hour = true)
        AlertDialog(
            onDismissRequest = { pickedDate = null },
            title = { Text("وقت النشر (بتوقيت الرياض)") },
            text = { TimePicker(state = timeState) },
            confirmButton = {
                TextButton(onClick = {
                    val at = date.atTime(timeState.hour, timeState.minute).atZone(riyadh).toInstant()
                    pickedDate = null
                    viewModel.schedule(at)
                }) { Text("جدول النشر") }
            },
            dismissButton = { TextButton(onClick = { pickedDate = null }) { Text("إلغاء") } },
        )
    }

    val quickArticle = state.article
    if (showQuickEdit && quickArticle != null) {
        var title by rememberSaveable { mutableStateOf(quickArticle.title) }
        var subtitle by rememberSaveable { mutableStateOf(quickArticle.subtitle.orEmpty()) }
        var breaking by rememberSaveable { mutableStateOf(quickArticle.isBreaking) }
        var featured by rememberSaveable { mutableStateOf(quickArticle.isFeatured) }
        var hidden by rememberSaveable { mutableStateOf(quickArticle.hideFromHomepage) }
        var error by remember { mutableStateOf<String?>(null) }
        AlertDialog(
            onDismissRequest = { showQuickEdit = false },
            title = { Text("تعديل سريع") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("العنوان") }, maxLines = 4, modifier = Modifier.fillMaxWidth())
                    OutlinedTextField(value = subtitle, onValueChange = { subtitle = it }, label = { Text("العنوان الفرعي") }, maxLines = 3, modifier = Modifier.fillMaxWidth())
                    QuickToggle("عاجل", breaking) { breaking = it }
                    QuickToggle("مميز", featured) { featured = it }
                    QuickToggle("إخفاء من الرئيسية", hidden) { hidden = it }
                    error?.let { Text(it, style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.coral)) }
                    Text(
                        "يُحفظ قبل النشر ويظهر فورًا على الويب و«مكتب سبق».",
                        style = SabqTheme.typography.metaSmall.copy(color = SabqTheme.colors.secondaryInk),
                    )
                }
            },
            confirmButton = {
                TextButton(
                    enabled = title.trim().length >= 3 && !state.busy,
                    onClick = {
                        viewModel.quickEdit(title, subtitle, breaking, featured, hidden) { message ->
                            if (message == null) showQuickEdit = false else error = message
                        }
                    },
                ) { Text("احفظ") }
            },
            dismissButton = { TextButton(onClick = { showQuickEdit = false }) { Text("إلغاء") } },
        )
    }

    if (showReturn) {
        var note by rememberSaveable { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showReturn = false },
            title = { Text("إعادة للمراسل") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("ملاحظتك تصل للمراسل مع الإشعار.", style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk))
                    OutlinedTextField(
                        value = note,
                        onValueChange = { note = it },
                        placeholder = { Text("مثال: أضف موعد الافتتاح ومكانه") },
                        minLines = 3,
                        maxLines = 8,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                TextButton(
                    enabled = note.trim().length >= 3,
                    onClick = { showReturn = false; viewModel.returnToReporter(note) },
                ) { Text("أعده للمراسل") }
            },
            dismissButton = { TextButton(onClick = { showReturn = false }) { Text("إلغاء") } },
        )
    }
}

@Composable
private fun QuickToggle(title: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 44.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(title, modifier = Modifier.weight(1f), style = SabqTheme.typography.body.copy(color = SabqTheme.colors.ink))
        Switch(checked = checked, onCheckedChange = onChange)
    }
}

@Composable
private fun PreviewContent(
    article: EditorialNewsPreview,
    state: SupervisorNewsPreviewViewModel.UiState,
    viewModel: SupervisorNewsPreviewViewModel,
    onQuickEdit: () -> Unit,
) {
    article.hero?.let {
        AsyncImage(
            model = it,
            contentDescription = "الصورة البارزة",
            contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxWidth().height(220.dp).clip(RoundedCornerShape(16.dp)).background(SabqTheme.colors.softFill),
        )
    }
    if (article.album.isNotEmpty()) {
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            article.album.forEach { EditorialThumbnail(it, 64.dp) }
        }
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        if (state.categories.isNotEmpty() && article.isDecidable) {
            var open by remember { mutableStateOf(false) }
            Box {
                Row(
                    Modifier
                        .heightIn(min = 34.dp)
                        .clip(CircleShape)
                        .background(SabqTheme.colors.softFill)
                        .clickable { open = true }
                        .padding(horizontal = 12.dp, vertical = 7.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(state.categoryName, style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.brandBlue))
                    Icon(Icons.Filled.KeyboardArrowDown, null, tint = SabqTheme.colors.brandBlue, modifier = Modifier.size(16.dp))
                }
                DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
                    state.categories.forEach { category ->
                        DropdownMenuItem(text = { Text(category.name) }, onClick = { open = false; viewModel.chooseCategory(category.id) })
                    }
                }
            }
        } else {
            article.category?.name?.let {
                Text(it, style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.brandBlue))
            }
        }
        if (article.isBreaking) {
            Text("المراسل يراه عاجلًا", style = SabqTheme.typography.metaSmall.copy(fontWeight = FontWeight.Bold, color = SabqTheme.colors.coral))
        }
    }
    Text(article.title, style = SabqTheme.typography.articleDetailTitle.copy(color = SabqTheme.colors.ink))
    article.subtitle?.takeIf { it.isNotBlank() }?.let {
        Text(it, style = SabqTheme.typography.body.copy(color = SabqTheme.colors.secondaryInk))
    }
    if (article.isDecidable) {
        val flags = listOfNotNull(
            "عاجل".takeIf { article.isBreaking },
            "مميز".takeIf { article.isFeatured },
            "مخفي من الرئيسية".takeIf { article.hideFromHomepage },
        ).joinToString(" · ")
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 40.dp)
                .clip(RoundedCornerShape(10.dp))
                .border(1.dp, SabqTheme.colors.brandBlue.copy(alpha = 0.4f), RoundedCornerShape(10.dp))
                .clickable(onClick = onQuickEdit)
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                "✎ عدّل العنوان والشارات",
                modifier = Modifier.weight(1f),
                style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.brandBlue),
            )
            if (flags.isNotEmpty()) {
                Text(flags, style = SabqTheme.typography.metaSmall.copy(color = SabqTheme.colors.secondaryInk))
            }
        }
    }
    Text(
        listOfNotNull(
            article.reporterName,
            article.submittedAt?.let { "وصل ${EditorialText.dayTime(it)}" },
            article.readinessLine,
        ).filter { it.isNotBlank() }.joinToString(" · "),
        style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk),
    )
    article.lockedBy?.let { LockedLine("مفتوح الآن عند $it على الويب") }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        article.paragraphs.forEach { Text(it, style = SabqTheme.typography.body.copy(color = SabqTheme.colors.ink)) }
    }
}
