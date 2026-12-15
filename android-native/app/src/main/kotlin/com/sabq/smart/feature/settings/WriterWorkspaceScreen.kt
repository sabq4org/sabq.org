package com.sabq.smart.feature.settings

/**
 * «لوحة الكاتب» — مساحة كاتب الرأي بأربعة تبويبات، مرآة حرفية
 * لـ WriterWorkspaceView.swift في iOS:
 *   اليوم:   الموعد الأسبوعي، التنبيهات، موجز الشهر، المكتب، نبض القراء،
 *            فرصة متابعة، تقويم الإلهام
 *   أفكاري:  استوديو الفكرة (مدرب AI)، بوصلة الأفكار، البصمة الأسلوبية
 *   مقالاتي: عدادات المتابعة، التنبيهات، مقالات تحتاج لمستك، قائمة التتبع،
 *            ورقة «قارئ سبق الأول»
 *   أدائي:   لوحة الأداء الحالية مضمّنة (embedded)
 * غير كاتب الرأي (مراسل/مدير) يرى لوحة الأداء وحدها — كسلوك iOS تماماً.
 */

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.FormatQuote
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.ui.draw.shadow
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.ChatBubble
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.People
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.sabq.smart.feature.editorial.*
import com.sabq.smart.data.api.ApiEditorialNotificationsPage
import com.sabq.smart.data.api.ApiWriterCoachResult
import com.sabq.smart.data.api.ApiWriterIdea
import com.sabq.smart.data.api.ApiWriterReviewResult
import com.sabq.smart.data.api.ApiWriterScheduleResponse
import com.sabq.smart.data.api.ApiWriterStyleProfile
import com.sabq.smart.data.api.ApiWriterTrackingArticle
import com.sabq.smart.data.api.ApiWriterWorkspace
import com.sabq.smart.data.api.ArticleReviewRequest
import com.sabq.smart.data.api.IdeaCoachRequest
import com.sabq.smart.data.api.SabqApi
import com.sabq.smart.data.api.WriterSchedulePickRequest
import com.sabq.smart.feature.auth.AuthViewModel
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import javax.inject.Inject

// ── ViewModel ───────────────────────────────────────────────────────

data class WriterWorkspaceState(
    val isLoading: Boolean = true,
    val loadError: String? = null,
    val workspace: ApiWriterWorkspace? = null,
    val notifications: ApiEditorialNotificationsPage? = null,
    val schedule: ApiWriterScheduleResponse? = null,
    val savingDay: Boolean = false,
    val scheduleError: String? = null,
    val ideasRequested: Boolean = false,
    val ideasLoading: Boolean = false,
    val ideas: List<ApiWriterIdea> = emptyList(),
    val coachInput: String = "",
    val coachLoading: Boolean = false,
    val coachResult: ApiWriterCoachResult? = null,
    val coachError: String? = null,
    val styleProfile: ApiWriterStyleProfile? = null,
    val styleLoading: Boolean = false,
    val reviewLoading: Boolean = false,
    val reviewResult: ApiWriterReviewResult? = null,
    val reviewTitle: String = "",
)

/** يطابق iOS blockingUnpublishedArticle: (العنوان، المرحلة) لمقال مجدول أو مسودة لم تُنشر بعد. */
val WriterWorkspaceState.blockingArticle: Pair<String, String>?
    get() {
        val ws = workspace ?: return null
        ws.tracking.firstOrNull { it.status == "scheduled" }?.let { return it.title to "scheduled" }
        ws.tracking.firstOrNull { it.status == "draft" && it.reviewStatus != "rejected" }
            ?.let { return it.title to (it.reviewStatus ?: "draft") }
        ws.desk.firstOrNull { (it.status == "draft" || it.status == "scheduled") && it.reviewStatus != "rejected" }
            ?.let { return it.title to (if (it.status == "scheduled") "scheduled" else it.reviewStatus ?: "draft") }
        return null
    }

val WriterWorkspaceState.canCreateNewArticle: Boolean
    get() = !isLoading && blockingArticle == null

/** نص iOS blockingBannerText حرفيًا. */
fun writerBlockingText(title: String, stage: String): String = when (stage) {
    "scheduled" -> "لا يمكن إضافة مقال جديد حالياً؛ لديك مقال مجدول للنشر («$title»)."
    "pending_review", "approved" -> "لا يمكن إضافة مقال جديد حالياً؛ مقالك «$title» قيد المراجعة والجدولة."
    "needs_changes" -> "لا يمكن إضافة مقال جديد حالياً؛ مقالك «$title» بانتظار تعديلك."
    else -> "لا يمكن إضافة مقال جديد حالياً؛ لديك مسودة لم تُنشر بعد («$title»)."
}

@HiltViewModel
class WriterWorkspaceViewModel @Inject constructor(
    private val api: SabqApi,
) : ViewModel() {
    private val _state = MutableStateFlow(WriterWorkspaceState())
    val state = _state.asStateFlow()

    fun load() {
        viewModelScope.launch {
            _state.update { it.copy(isLoading = true, loadError = null) }
            coroutineScope {
                val workspace = async { runCatching { api.getContributorWorkspace() } }
                val notifications = async { runCatching { api.getEditorialNotifications() }.getOrNull() }
                val schedule = async { runCatching { api.getContributorSchedule() }.getOrNull() }
                val ws = workspace.await()
                _state.update {
                    it.copy(
                        isLoading = false,
                        loadError = if (ws.isFailure) "تعذر تجهيز مساحة الكاتب" else null,
                        workspace = ws.getOrNull() ?: it.workspace,
                        notifications = notifications.await(),
                        schedule = schedule.await(),
                    )
                }
            }
        }
    }

    fun pickDay(weekday: Int) {
        viewModelScope.launch {
            _state.update { it.copy(savingDay = true, scheduleError = null) }
            try {
                api.setContributorSchedule(WriterSchedulePickRequest(weekday))
                val schedule = runCatching { api.getContributorSchedule() }.getOrNull()
                _state.update { it.copy(savingDay = false, schedule = schedule) }
            } catch (e: Exception) {
                _state.update { it.copy(savingDay = false, scheduleError = "تعذر حفظ اليوم — حاول مرة أخرى") }
            }
        }
    }

    fun requestIdeas() {
        viewModelScope.launch {
            _state.update { it.copy(ideasRequested = true, ideasLoading = true) }
            val ideas = runCatching { api.getContributorIdeas().ideas }.getOrDefault(emptyList())
            _state.update { it.copy(ideasLoading = false, ideas = ideas) }
        }
    }

    fun setCoachInput(text: String) = _state.update { it.copy(coachInput = text) }

    fun runCoach() {
        val idea = _state.value.coachInput.trim()
        if (idea.length < 12) return
        viewModelScope.launch {
            _state.update { it.copy(coachLoading = true, coachError = null) }
            try {
                val result = api.postIdeaCoach(IdeaCoachRequest(idea))
                _state.update { it.copy(coachLoading = false, coachResult = result) }
            } catch (e: Exception) {
                _state.update { it.copy(coachLoading = false, coachError = "تعذر تطوير الفكرة — حاول بعد قليل") }
            }
        }
    }

    fun loadStyleProfileIfNeeded() {
        if (_state.value.styleProfile != null || _state.value.styleLoading) return
        viewModelScope.launch {
            _state.update { it.copy(styleLoading = true) }
            val profile = runCatching { api.getContributorStyleProfile() }.getOrNull()
            _state.update { it.copy(styleLoading = false, styleProfile = profile) }
        }
    }

    fun review(article: ApiWriterTrackingArticle) {
        viewModelScope.launch {
            _state.update { it.copy(reviewLoading = true, reviewTitle = article.title) }
            val result = runCatching { api.postArticleReview(ArticleReviewRequest(article.id)) }.getOrNull()
            _state.update { it.copy(reviewLoading = false, reviewResult = result) }
        }
    }

    fun clearReview() = _state.update { it.copy(reviewResult = null) }

    fun markAllNotificationsRead() {
        viewModelScope.launch {
            runCatching { api.markAllEditorialNotificationsRead() }
            val notifications = runCatching { api.getEditorialNotifications() }.getOrNull()
            _state.update { it.copy(notifications = notifications) }
        }
    }
}

// ── Tabs ────────────────────────────────────────────────────────────

private enum class WorkspaceTab(val label: String) {
    Today("اليوم"), Ideas("أفكاري"), Articles("مقالاتي"), Performance("أدائي")
}

// ── Screen ──────────────────────────────────────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WriterWorkspaceScreen(
    onBack: () -> Unit,
    onOpenSurvey: (token: String) -> Unit = {},
    onOpenNotifications: () -> Unit = {},
    onSubmitArticle: () -> Unit = {},
    /** فتح قائمة «مقالات تنتظر التعديل» — الافتراضي يسقط لمركز الإشعارات
     *  حتى تُوصَّل وجهة revisions في طبقة الملاحة. */
    onOpenRevisions: (() -> Unit)? = null,
    onOpenTickets: () -> Unit = {},
    /** «طلب تعديل» لمقال منشور خلال 48 ساعة — يفتح شاشة طلب التعديل (مثل iOS). */
    onRequestEdit: (id: String, title: String, stateLabel: String) -> Unit = { _, _, _ -> },
    /** فتح مقال من «أكثر مقالاتي قراءة». */
    onOpenArticle: (slug: String) -> Unit = {},
    viewModel: WriterWorkspaceViewModel = hiltViewModel(),
    homeViewModel: com.sabq.smart.feature.writer.WriterHomeViewModel = hiltViewModel(),
    authViewModel: AuthViewModel = hiltViewModel(),
) {
    val currentUser by authViewModel.currentUser.collectAsStateWithLifecycle()

    // حالة المستخدم تصل بعد لحظة من الفتح — انتظارها يمنع تركيب لوحة الأداء
    // خطأً (كانت تُطلق نداء analytics الثقيل مرتين وتومض قبل التبديل للمساحة)
    val user = currentUser
    if (user == null) {
        Box(
            Modifier.fillMaxSize().background(SabqTheme.colors.background),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator(color = SabqTheme.colors.sky)
        }
        return
    }
    if (!user.isWriter) {
        // مراسل/مدير: «أداء أخباري» وحدها — كسلوك iOS (PerformanceView بترويسته)
        Column(Modifier.fillMaxSize().background(Dash.canvas()).statusBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onBack) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "رجوع", tint = SabqTheme.colors.ink)
                }
            }
            com.sabq.smart.feature.editorial.PerformanceScreen(embedded = false, onOpenArticle = onOpenArticle)
        }
        return
    }

    val state by viewModel.state.collectAsStateWithLifecycle()
    var tab by remember { mutableStateOf(WorkspaceTab.Today) }
    var showSlotSheet by remember { mutableStateOf(false) }
    val ctx = androidx.compose.ui.platform.LocalContext.current
    val openUrl: (String) -> Unit = { url ->
        runCatching { ctx.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url))) }
    }
    LaunchedEffect(Unit) {
        viewModel.load()
        homeViewModel.load()
    }

    val unreadCount = state.notifications?.unread ?: 0

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Dash.canvas())
            .statusBarsPadding(),
    ) {
        // Top bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            // مثل iOS: «لوحة الكاتب» في البداية وزر «إضافة مقال» في النهاية (مقفل إن وُجد مقال نشط).
            IconButton(onClick = onBack, modifier = Modifier.size(32.dp)) {
                Icon(Icons.AutoMirrored.Filled.ArrowBack, null, tint = SabqTheme.colors.ink, modifier = Modifier.size(20.dp))
            }
            Spacer(Modifier.width(6.dp))
            Text(
                "لوحة الكاتب",
                style = SabqTheme.typography.compactCardTitle.copy(
                    fontSize = 18.sp, fontWeight = FontWeight.Black, color = SabqTheme.colors.ink
                ),
            )
            Spacer(Modifier.weight(1f))
            val canAdd = state.canCreateNewArticle
            Row(
                modifier = Modifier
                    .heightIn(min = 44.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(if (canAdd) SabqTheme.colors.primaryEnd else SabqTheme.colors.outline)
                    .clickable(enabled = canAdd) { onSubmitArticle() }
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Icon(
                    if (canAdd) Icons.Filled.EditNote else Icons.Filled.Lock,
                    contentDescription = null,
                    tint = if (canAdd) Color.White else SabqTheme.colors.secondaryInk,
                    modifier = Modifier.size(16.dp),
                )
                Text(
                    "إضافة مقال",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (canAdd) Color.White else SabqTheme.colors.secondaryInk,
                )
            }
        }

        state.blockingArticle?.let { (title, stage) ->
            Row(
                modifier = Modifier
                    .padding(horizontal = 16.dp)
                    .padding(bottom = 8.dp)
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color(0xFFF59E0B).copy(alpha = 0.12f))
                    .padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    if (stage == "scheduled") Icons.Filled.CalendarMonth else Icons.Filled.Schedule,
                    contentDescription = null,
                    tint = Color(0xFFF59E0B),
                    modifier = Modifier.size(16.dp),
                )
                Text(writerBlockingText(title, stage), fontSize = 12.5.sp, color = SabqTheme.colors.ink, lineHeight = 18.sp)
            }
        }

        // شريط التبويبات: مقطع واحد داخل كبسولة بيضاء — مطابق لـsegmentBar في iOS
        Row(
            modifier = Modifier
                .padding(horizontal = 16.dp)
                .padding(top = 2.dp, bottom = 8.dp)
                .fillMaxWidth()
                .shadow(2.dp, RoundedCornerShape(50), ambientColor = Dash.shadow, spotColor = Dash.shadow)
                .clip(RoundedCornerShape(50))
                .background(SabqTheme.colors.surface)
                .padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            WorkspaceTab.entries.forEach { item ->
                val selected = tab == item
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 40.dp)
                        .clip(RoundedCornerShape(50))
                        .background(if (selected) Dash.blue else Color.Transparent)
                        .clickable { tab = item }
                        .padding(horizontal = 6.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        item.label,
                        fontSize = 14.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                        color = if (selected) Color.White else SabqTheme.colors.ink,
                        maxLines = 1,
                    )
                    if (item == WorkspaceTab.Articles && unreadCount > 0) {
                        Spacer(Modifier.size(4.dp))
                        Text(
                            "${minOf(unreadCount, 99)}",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            color = Color.White,
                            modifier = Modifier
                                .clip(RoundedCornerShape(50))
                                .background(SabqTheme.colors.coral)
                                .padding(horizontal = 5.dp, vertical = 1.5.dp),
                        )
                    }
                }
            }
        }

        when (tab) {
            WorkspaceTab.Today -> TodaySegment(
                state = state,
                viewModel = viewModel,
                homeViewModel = homeViewModel,
                onOpenNotifications = onOpenNotifications,
                onNextStep = { step ->
                    when (step.action) {
                        "fix_article" -> (onOpenRevisions ?: onOpenNotifications)()
                        // مثل iOS (canCreateNewArticle): لا نفتح نموذجًا سيرفضه الخادم بـ OPINION_PIPELINE_BUSY.
                        "new_article" -> if (state.canCreateNewArticle) onSubmitArticle() else tab = WorkspaceTab.Articles
                        "slot_change" -> showSlotSheet = true
                        "announcement" -> homeViewModel.home.value?.announcements
                            ?.firstOrNull { it.id == step.announcementId && it.kind != "poll" }
                            ?.let { item -> homeViewModel.open(item) { url -> openUrl(url) } }
                        else -> tab = WorkspaceTab.Articles
                    }
                },
                showSlotSheet = showSlotSheet,
                onShowSlotSheet = { showSlotSheet = it },
                onOpenUrl = openUrl,
                onOpenTickets = onOpenTickets,
            ) { tab = WorkspaceTab.Ideas }
            WorkspaceTab.Ideas -> IdeasSegment(state, viewModel)
            WorkspaceTab.Articles -> ArticlesSegment(
                state,
                onOpenRevisions = onOpenRevisions ?: onOpenNotifications,
                onRequestEdit = onRequestEdit,
                onRefresh = { viewModel.load() },
            )
            WorkspaceTab.Performance -> com.sabq.smart.feature.editorial.PerformanceScreen(
                embedded = true,
                onOpenArticle = onOpenArticle,
            )
        }
    }

}

// ── تبويب «اليوم» ───────────────────────────────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TodaySegment(
    state: WriterWorkspaceState,
    viewModel: WriterWorkspaceViewModel,
    homeViewModel: com.sabq.smart.feature.writer.WriterHomeViewModel,
    onOpenNotifications: () -> Unit,
    onNextStep: (com.sabq.smart.feature.writer.WriterNextStep) -> Unit,
    showSlotSheet: Boolean,
    onShowSlotSheet: (Boolean) -> Unit,
    onOpenUrl: (String) -> Unit,
    onOpenTickets: () -> Unit,
    onGoToIdeas: () -> Unit,
) {
    val home by homeViewModel.home.collectAsStateWithLifecycle()
    val ticketsUnread by homeViewModel.ticketsUnread.collectAsStateWithLifecycle()
    if (state.isLoading) {
        Box(Modifier.fillMaxWidth().heightIn(min = 200.dp), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = SabqTheme.colors.sky)
        }
        return
    }
    val workspace = state.workspace
    androidx.compose.material3.pulltorefresh.PullToRefreshBox(
        isRefreshing = false,
        onRefresh = { viewModel.load(); homeViewModel.load() },
    ) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp)
            .padding(top = 12.dp, bottom = 130.dp),
        verticalArrangement = Arrangement.spacedBy(26.dp),
    ) {
        state.loadError?.let { ErrorBanner(message = it) }

        // ترتيب iOS todaySegment: (الخطوة التالية، التنبيهات، الموعد، تغيير اليوم) ثم الإعلانات
        // ثم المكتب ثم هذا الشهر ثم (المتابعة والتقويم) ثم الأدوات.
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            // «خطوتك التالية» أولًا (iOS todaySegment)، ثم يومك الأسبوعي وفرصة تغييره.
            home?.nextStep?.let { step -> com.sabq.smart.feature.writer.WriterNextStepCard(step) { onNextStep(step) } }
            val unread = state.notifications?.unread ?: 0
            if (unread > 0) {
                AlertsCard(state, unread, onOpenNotifications, viewModel::markAllNotificationsRead)
            }

            // بطاقة الموعد الأسبوعي (بانر أو اختيار اليوم)
            state.schedule?.let { sched ->
                sched.banner?.let { WriterScheduleBannerCard(it) }
                    ?: if (sched.canChoose) {
                        WriterDayPickerCard(
                            dayLoads = sched.dayLoads,
                            saving = state.savingDay,
                            errorText = state.scheduleError,
                            onPick = viewModel::pickDay,
                        )
                    } else Unit
            }

            home?.slotChange?.let { slot ->
                com.sabq.smart.feature.writer.WriterSlotChangeRow(slot, homeViewModel, showSlotSheet, onShowSlotSheet)
            }
        }
        home?.announcements?.takeIf { it.isNotEmpty() }?.let { items ->
            com.sabq.smart.feature.writer.WriterAnnouncementsGroup(
                items = items,
                onOpen = { item -> homeViewModel.open(item, onOpenUrl) },
                onVote = homeViewModel::vote,
            )
        }

        // على مكتبك الآن
        WorkspaceCard(Icons.Filled.EditNote, SabqTheme.colors.sky, "على مكتبك الآن") {
            val desk = workspace?.desk.orEmpty()
            if (desk.isEmpty()) {
                EmptyHint(Icons.Filled.CheckCircle, "مكتبك مرتب — لا مسودات أو ملاحظات تنتظر إجراءك.")
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    desk.forEach { item ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp))
                                .background(SabqTheme.colors.paleFill)
                                .padding(10.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Box(
                                Modifier
                                    .padding(top = 5.dp)
                                    .size(7.dp)
                                    .clip(CircleShape)
                                    .background(if (item.reviewStatus == "needs_changes") SabqTheme.colors.gold else SabqTheme.colors.sky),
                            )
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(item.title, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, maxLines = 1)
                                Text(item.nextAction, fontSize = 11.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.secondaryInk)
                            }
                        }
                    }
                }
            }
        }

        // هذا الشهر: أربع خانات في بطاقة واحدة (كان «موجزك» و«نبض قرائك» منفصلين)
        WorkspaceCard(Icons.Filled.BarChart, Dash.blue, "هذا الشهر") {
            val brief = workspace?.monthlyBrief
            val pulse = workspace?.readerPulse
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MetricTile("${brief?.publishedCount ?: 0}", "مقال منشور", Icons.Filled.Description, DashTone.Blue, Modifier.weight(1f))
                MetricTile(String.format(Locale.US, "%,d", brief?.views ?: 0), "قراءة", Icons.Filled.Visibility, DashTone.Indigo, Modifier.weight(1f))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                MetricTile("${pulse?.commentsCount ?: 0}", "تعليق حديث", Icons.Filled.ChatBubble, DashTone.Amber, Modifier.weight(1f))
                MetricTile("${pulse?.positiveShare ?: 0}%", "نبض إيجابي", Icons.Filled.Favorite, DashTone.Green, Modifier.weight(1f))
            }
            val highlight = pulse?.highlightedComment
            if (highlight != null) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(Dash.canvas())
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text("«${highlight.content}»", fontSize = 13.sp, color = SabqTheme.colors.ink, maxLines = 3)
                    Text("حول: ${highlight.articleTitle}", fontSize = 11.sp, color = SabqTheme.colors.tertiaryInk, maxLines = 1)
                }
            } else if (!brief?.message.isNullOrBlank()) {
                QuoteText(brief!!.message)
            }
        }

        if (workspace?.followUp != null || workspace?.calendar.orEmpty().isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                // فرصة متابعة
                workspace?.followUp?.let { followUp ->
                    WorkspaceCard(Icons.Filled.AutoAwesome, SabqTheme.colors.gold, "فرصة متابعة") {
                        Text(followUp.title, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
                        Text(followUp.prompt, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.secondaryInk)
                        Text(
                            "طوّر المتابعة",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = SabqTheme.colors.sky,
                            modifier = Modifier
                                .clip(RoundedCornerShape(6.dp))
                                .clickable {
                                    viewModel.setCoachInput(followUp.prompt)
                                    onGoToIdeas()
                                }
                                .padding(vertical = 2.dp),
                        )
                    }
                }

                // تقويم الإلهام
                val calendar = workspace?.calendar.orEmpty()
                if (calendar.isNotEmpty()) {
                    WorkspaceCard(Icons.Filled.CalendarMonth, SabqTheme.colors.secondaryInk, "تقويم الإلهام") {
                        Column {
                            calendar.forEachIndexed { index, item ->
                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(item.name, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, maxLines = 1, modifier = Modifier.weight(1f))
                                    Text(writerShortDate(item.date, withTime = false), fontSize = 11.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.tertiaryInk)
                                }
                                if (index < calendar.lastIndex) {
                                    Box(Modifier.fillMaxWidth().heightIn(min = 0.5.dp).background(SabqTheme.colors.outline.copy(alpha = 0.3f)))
                                }
                            }
                        }
                    }
                }

            }
        }
        com.sabq.smart.feature.writer.WriterToolsSection(ticketsUnread = ticketsUnread, onOpenTickets = onOpenTickets)
    }
    }
}

// ── تبويب «أفكاري» ──────────────────────────────────────────────────

@Composable
private fun IdeasSegment(state: WriterWorkspaceState, viewModel: WriterWorkspaceViewModel) {
    LaunchedEffect(Unit) { viewModel.loadStyleProfileIfNeeded() }
    Column(
        modifier = Modifier
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp)
            .padding(top = 8.dp, bottom = 100.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        // استوديو الفكرة
        WorkspaceCard(Icons.Filled.Psychology, SabqTheme.colors.sky, "استوديو الفكرة") {
            Text(
                "اكتب بذرة الفكرة، وسنساعدك بالأسئلة والخريطة دون كتابة المقال بدلًا عنك.",
                fontSize = 12.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.secondaryInk,
            )
            BasicTextField(
                value = state.coachInput,
                onValueChange = viewModel::setCoachInput,
                textStyle = SabqTheme.typography.metaSmall.copy(fontSize = 13.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.ink),
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 90.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(SabqTheme.colors.paleFill)
                    .padding(8.dp),
            )
            state.coachError?.let { Text(it, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.coral) }
            val enabled = !state.coachLoading && state.coachInput.trim().length >= 12
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(SabqTheme.colors.sky.copy(alpha = if (enabled) 1f else 0.4f))
                    .clickable(enabled = enabled) { viewModel.runCoach() }
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (state.coachLoading) {
                    CircularProgressIndicator(color = Color.White, modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                } else {
                    Icon(Icons.Filled.AutoAwesome, null, tint = Color.White, modifier = Modifier.size(14.dp))
                }
                Text("تحدث مع فكرتك", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Color.White)
            }
            state.coachResult?.let { result ->
                result.reflection?.takeIf { it.isNotBlank() }?.let { QuoteText(it) }
                BulletBlock("أسئلة تشحذ الفكرة", result.questions)
                BulletBlock("أطروحات محتملة", result.thesisOptions)
                BulletBlock("خريطة المقال", result.outline)
                BulletBlock("الرأي المضاد", listOfNotNull(result.counterpoint?.takeIf { it.isNotBlank() }))
                BulletBlock("مصادر تبحث عنها", result.sourcesToSeek)
                BulletBlock("احذر", result.cautions)
            }
        }

        // بوصلة الأفكار
        WorkspaceCard(Icons.Filled.Lightbulb, SabqTheme.colors.gold, "بوصلة الأفكار") {
            when {
                !state.ideasRequested -> {
                    Text(
                        "ثلاث فرص منتقاة لك بالذكاء الاصطناعي — تُولَّد عند طلبك فقط.",
                        fontSize = 12.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.secondaryInk,
                    )
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(SabqTheme.colors.gold)
                            .clickable { viewModel.requestIdeas() }
                            .padding(horizontal = 16.dp, vertical = 9.dp),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Filled.AutoAwesome, null, tint = Color.White, modifier = Modifier.size(14.dp))
                        Text("اقترح 3 أفكار", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = Color.White)
                    }
                }
                state.ideasLoading -> Box(Modifier.fillMaxWidth().heightIn(min = 80.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = SabqTheme.colors.gold)
                }
                state.ideas.isEmpty() -> EmptyHint(Icons.Filled.Lightbulb, "تعذر جلب الأفكار — جرّب مرة أخرى بعد قليل.")
                else -> {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        state.ideas.forEach { idea -> IdeaCard(idea) { viewModel.setCoachInput("${idea.title}\n\nالزاوية: ${idea.angle}") } }
                    }
                    Row(
                        modifier = Modifier.clickable { viewModel.requestIdeas() }.padding(vertical = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(Icons.Filled.Refresh, null, tint = SabqTheme.colors.sky, modifier = Modifier.size(12.dp))
                        Text("أفكار جديدة", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.sky)
                    }
                }
            }
        }

        // بصمتك الأسلوبية
        WorkspaceCard(Icons.Filled.Edit, SabqTheme.colors.teal, "بصمتك الأسلوبية") {
            val profile = state.styleProfile
            when {
                state.styleLoading -> Box(Modifier.fillMaxWidth().heightIn(min = 60.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = SabqTheme.colors.teal)
                }
                profile?.ready == true -> {
                    profile.signature?.takeIf { it.isNotBlank() }?.let { QuoteText(it) }
                    BulletBlock("ملامح صوتك", profile.traits)
                    BulletBlock("لتقوية أثرك", profile.guidance)
                }
                profile != null -> EmptyHint(Icons.Filled.Edit, profile.message ?: "يُبنى ملف أسلوبك بعد نشر أول مقال.")
                else -> EmptyHint(Icons.Filled.Edit, "يُبنى ملف الأسلوب من مقالاتك المنشورة.")
            }
        }
    }
}

// ── تبويب «مقالاتي» ─────────────────────────────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ArticlesSegment(
    state: WriterWorkspaceState,
    onOpenRevisions: () -> Unit,
    onRequestEdit: (id: String, title: String, stateLabel: String) -> Unit,
    onRefresh: () -> Unit,
) {
    if (state.isLoading) {
        Box(Modifier.fillMaxWidth().heightIn(min = 200.dp), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(color = Dash.blue)
        }
        return
    }
    val tracking = state.workspace?.tracking.orEmpty()
    var filter by remember { mutableStateOf("all") }
    var socialTarget by remember { mutableStateOf<ApiWriterTrackingArticle?>(null) }
    var extrasTarget by remember { mutableStateOf<ApiWriterTrackingArticle?>(null) }
    fun declined(a: ApiWriterTrackingArticle) = a.reviewStatus == "rejected" || a.status == "archived" || a.status == "rejected"
    fun matches(a: ApiWriterTrackingArticle): Boolean = when (filter) {
        "action" -> a.reviewStatus == "needs_changes"
        "pending" -> a.reviewStatus == "pending_review"
        "scheduled" -> a.status == "scheduled"
        "published" -> a.status == "published"
        "declined" -> declined(a)
        else -> true
    }
    // نفس شرائح iOS (EditorialStates) بالترتيب نفسه.
    val chips = listOf(
        DashChip("all", "الكل", null),
        DashChip("action", WriterEditorialStates.FILTER_NEEDS_CHANGES, tracking.count { it.reviewStatus == "needs_changes" }),
        DashChip("pending", WriterEditorialStates.FILTER_PENDING, tracking.count { it.reviewStatus == "pending_review" }),
        DashChip("scheduled", WriterEditorialStates.FILTER_SCHEDULED, tracking.count { it.status == "scheduled" }),
        DashChip("published", WriterEditorialStates.FILTER_PUBLISHED, tracking.count { it.status == "published" }),
        DashChip("declined", WriterEditorialStates.NOT_PUBLISHED, tracking.count(::declined)),
    )
    val visible = tracking.filter(::matches)

    androidx.compose.material3.pulltorefresh.PullToRefreshBox(
        isRefreshing = false,
        onRefresh = onRefresh,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp)
                .padding(top = 12.dp, bottom = 130.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (tracking.isEmpty()) {
                Box(Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface)) {
                    DashEmpty("هنا تبدأ الحكاية", "أرسل مقالك الأول من «إضافة مقال».")
                }
            } else {
                DashChipRow(chips, filter) { filter = it }
                if (visible.isEmpty()) {
                    Box(Modifier.fillMaxWidth().dashSurface().background(SabqTheme.colors.surface)) {
                        DashEmpty("لا مقالات في هذه الشريحة")
                    }
                }
                visible.forEach { article ->
                    TrackingCard(
                        article = article,
                        onOpenRevisions = onOpenRevisions,
                        onAction = { action ->
                            when (action) {
                                TrackingAction.Revise -> onOpenRevisions()
                                TrackingAction.EditRequest -> onRequestEdit(
                                    article.id, article.title.trim(),
                                    WriterEditorialStates.label(article.status, article.reviewStatus),
                                )
                                TrackingAction.Social -> socialTarget = article
                                TrackingAction.Extras -> extrasTarget = article
                            }
                        },
                    )
                }
            }
        }
    }
    socialTarget?.let { a ->
        WriterSocialProposalSheet(a.id, a.title.trim(), onDismiss = { socialTarget = null })
    }
    extrasTarget?.let { a ->
        WriterOpinionExtrasSheet(a.id, a.title.trim(), onDismiss = { extrasTarget = null })
    }
}

private enum class TrackingAction(val title: String, val icon: ImageVector) {
    Revise("عدّل حسب الملاحظات", Icons.Filled.Edit),
    EditRequest(WriterEditorialStates.REQUEST_EDIT, Icons.Filled.Edit),
    Social("اقتراح منشور X", Icons.AutoMirrored.Filled.Send),
    Extras("جملة المقال والتصويت", Icons.Filled.FormatQuote),
}

/** أفعال البطاقة بالترتيب؛ الأول هو الزر الأزرق والباقي تحت ⋯ — مرآة trackingActions في iOS. */
private fun trackingActions(a: ApiWriterTrackingArticle): List<TrackingAction> = buildList {
    if (a.reviewStatus == "needs_changes") add(TrackingAction.Revise)
    if (a.status == "published" && writerWindowOpen(a.publishedAt, 48)) add(TrackingAction.EditRequest)
    if (a.status == "published" && !a.socialPostLive && writerWindowOpen(a.publishedAt, 72)) add(TrackingAction.Social)
    if (a.reviewStatus != "rejected" && a.status != "archived") add(TrackingAction.Extras)
}

@Composable
private fun TrackingCard(
    article: ApiWriterTrackingArticle,
    onOpenRevisions: () -> Unit,
    onAction: (TrackingAction) -> Unit,
) {
    // نفس بطاقة لوحات التحرير: شارة، العنوان، التاريخ، زر أزرق واحد والباقي تحت ⋯.
    val label = WriterEditorialStates.label(article.status, article.reviewStatus)
    val tone = WriterEditorialStates.tone(label)
    val dateLine = when {
        article.status == "published" && article.publishedAt != null -> "نُشرت ${writerShortDate(article.publishedAt)}"
        article.status == "scheduled" && article.scheduledAt != null -> "موعد النشر ${writerShortDate(article.scheduledAt)}"
        else -> article.updatedAt?.let { "آخر تحديث ${writerShortDate(it)}" }
    }
    val actions = trackingActions(article)
    val primary = actions.firstOrNull()
    val rest = actions.drop(1)
    DashCard(
        pills = listOf(DashPillSpec(label, tone)),
        // بعض العناوين تصل بسطر فارغ في أولها، فيظهر فراغ فوق العنوان.
        title = article.title.trim(),
        meta = dateLine.orEmpty(),
        extra = {
            if (!article.reviewNotes.isNullOrBlank() && (article.reviewStatus == "needs_changes" || article.reviewStatus == "rejected")) {
                DashNote(
                    "ملاحظة التحرير: ${article.reviewNotes}",
                    if (article.reviewStatus == "rejected") DashTone.Red else DashTone.Amber,
                )
            }
        },
    ) {
        if (primary != null) {
            // زر أزرق ممتلئ للفعل المطلوب منك، وناعم لـ«جملة المقال والتصويت».
            DashActionButton(primary.title, soft = primary == TrackingAction.Extras) {
                if (primary == TrackingAction.Revise) onOpenRevisions() else onAction(primary)
            }
        }
        Spacer(Modifier.weight(1f))
        if (rest.isNotEmpty()) {
            DashMoreButton { close ->
                rest.forEach { action ->
                    androidx.compose.material3.DropdownMenuItem(
                        text = { Text(action.title) },
                        leadingIcon = { Icon(action.icon, contentDescription = null, modifier = Modifier.size(18.dp)) },
                        onClick = { close(); onAction(action) },
                    )
                }
            }
        }
    }
}

// ── لبنات مشتركة (مرآة helpers في iOS) ──────────────────────────────

@Composable
private fun WorkspaceCard(
    icon: ImageVector,
    tint: Color,
    title: String,
    content: @Composable () -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .dashSurface()
            .background(SabqTheme.colors.surface)
            .padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = tint, modifier = Modifier.size(16.dp))
            Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
        }
        content()
    }
}

@Composable
private fun AlertsCard(
    state: WriterWorkspaceState,
    unread: Int,
    onOpenNotifications: () -> Unit,
    onMarkAll: () -> Unit,
) {
    WorkspaceCard(Icons.Filled.NotificationsActive, SabqTheme.colors.coral, "تنبيهات تحريرية بانتظارك") {
        val items = state.notifications?.items.orEmpty().filter { it.readAt == null }.take(2)
        items.forEach { item ->
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(item.title, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
                Text(item.body, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.secondaryInk, maxLines = 2)
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(
                "عرض كل التنبيهات ($unread)",
                fontSize = 12.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.sky,
                modifier = Modifier.clickable { onOpenNotifications() }.padding(vertical = 2.dp),
            )
            Spacer(Modifier.weight(1f))
            Text(
                "تمت قراءتها",
                fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.secondaryInk,
                modifier = Modifier.clickable { onMarkAll() }.padding(vertical = 2.dp),
            )
        }
    }
}

@Composable
private fun MetricTile(value: String, label: String, icon: ImageVector, tone: DashTone, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(14.dp))
            .background(Dash.canvas())
            .padding(10.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(32.dp).clip(CircleShape).background(tone.bg()), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = tone.fg(), modifier = Modifier.size(15.dp))
        }
        Column {
            Text(value, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, maxLines = 1)
            Text(label, fontSize = 12.sp, color = SabqTheme.colors.secondaryInk, maxLines = 1)
        }
    }
}

@Composable
private fun QuoteText(text: String) {
    Text(
        text,
        fontSize = 12.sp,
        fontWeight = FontWeight.Medium,
        color = SabqTheme.colors.secondaryInk,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(SabqTheme.colors.paleFill)
            .padding(10.dp),
    )
}

@Composable
private fun BulletBlock(title: String, items: List<String>) {
    if (items.isEmpty()) return
    Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(title, fontSize = 12.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
        items.forEach { item ->
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(
                    Modifier
                        .padding(top = 6.dp)
                        .size(4.dp)
                        .clip(CircleShape)
                        .background(SabqTheme.colors.tertiaryInk),
                )
                Text(item, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.secondaryInk)
            }
        }
    }
}

@Composable
private fun EmptyHint(icon: ImageVector, text: String) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(vertical = 20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, null, tint = SabqTheme.colors.tertiaryInk, modifier = Modifier.size(22.dp))
        Text(text, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.secondaryInk)
    }
}

@Composable
private fun IdeaCard(idea: ApiWriterIdea, onStart: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(SabqTheme.colors.paleFill)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        val kindLabel = when (idea.kind) {
            "follow_up" -> "متابعة"
            "timely" -> "مناسبة قريبة"
            else -> "تخصصك"
        }
        Text(
            kindLabel,
            fontSize = 10.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.sky,
            modifier = Modifier
                .clip(RoundedCornerShape(50))
                .background(SabqTheme.colors.sky.copy(alpha = 0.10f))
                .padding(horizontal = 8.dp, vertical = 3.dp),
        )
        Text(idea.title, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
        Text(idea.angle, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.secondaryInk)
        Text(idea.whyNow, fontSize = 11.sp, fontWeight = FontWeight.Medium, color = SabqTheme.colors.tertiaryInk)
        Text(
            "ابدأ من هذه الفكرة",
            fontSize = 12.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.sky,
            modifier = Modifier.clickable { onStart() }.padding(vertical = 2.dp),
        )
    }
}

private fun writerShortDate(iso: String, withTime: Boolean = true): String {
    return try {
        val instant = Instant.parse(iso)
        val pattern = if (withTime) "EEEE d MMMM — h:mm a" else "d MMMM"
        DateTimeFormatter.ofPattern(pattern, Locale("ar"))
            .withZone(ZoneId.of("Asia/Riyadh"))
            .format(instant)
    } catch (_: Exception) {
        ""
    }
}
