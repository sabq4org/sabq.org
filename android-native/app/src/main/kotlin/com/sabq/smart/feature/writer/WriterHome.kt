package com.sabq.smart.feature.writer

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.ListAlt
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.sabq.smart.ui.theme.SabqTheme
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.components.SingletonComponent
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

// لوحة الكاتب: «خطوتك التالية» والإعلانات وفرصة تغيير اليوم ومحادثة التحرير —
// نظير iOS WriterHomeSections.swift + WriterTicketsViews.swift (#2280).
// الخادم: server/routes/mobileWriterRoutes.ts (/api/v1/contributor/*).

@Serializable
data class WriterNextStep(
    val kind: String = "",
    val tone: String = "info",
    val title: String = "",
    val body: String? = null,
    val action: String = "none",
    val actionLabel: String? = null,
    val articleId: String? = null,
    val announcementId: String? = null,
)

@Serializable
data class WriterAnnouncementFile(val id: String = "", val title: String = "")

@Serializable
data class WriterAnnouncement(
    val id: String,
    val kind: String = "note",
    val title: String = "",
    val body: String? = null,
    val linkUrl: String? = null,
    val file: WriterAnnouncementFile? = null,
    val pollOptions: List<String> = emptyList(),
    val pollCounts: List<Int>? = null,
    val myVote: Int? = null,
    val acted: Boolean = false,
    val seen: Boolean = false,
    val expiresAt: String = "",
)

@Serializable
data class WriterSlotRound(val id: String = "", val closesAt: String? = null, val note: String? = null)

@Serializable
data class WriterSlotCurrent(val weekday: Int = 0, val publishTime: String = "19:00")

@Serializable
data class WriterSlotChangeState(
    val round: WriterSlotRound? = null,
    val current: WriterSlotCurrent? = null,
    val canChange: Boolean = false,
    val dayLoads: List<Int>? = null,
    val cap: Int = 20,
)

@Serializable
data class WriterHome(
    val nextStep: WriterNextStep? = null,
    val announcements: List<WriterAnnouncement> = emptyList(),
    val slotChange: WriterSlotChangeState? = null,
)

@Serializable data class WriterFileLink(val url: String = "")
@Serializable data class WriterSeenBody(val ids: List<String>)
@Serializable data class WriterVoteBody(val optionIndex: Int)
@Serializable data class WriterSlotBody(val weekday: Int, val time: String, val acceptedTerms: Boolean)

@Serializable
data class WriterTicketSummary(
    val id: String,
    val title: String = "",
    val status: String = "open",
    val lastMessageAt: String? = null,
    val hasUnread: Boolean = false,
    val excerpt: String? = null,
)

@Serializable
data class WriterTicketsResponse(val unreadCount: Int = 0, val tickets: List<WriterTicketSummary> = emptyList())

@Serializable
data class WriterTicketMessage(
    val id: String,
    val mine: Boolean = false,
    val senderRole: String = "",
    val senderName: String? = null,
    val message: String = "",
    val createdAt: String? = null,
)

@Serializable data class WriterTicketHead(val id: String = "", val title: String = "", val status: String = "open")
@Serializable data class WriterTicketDetail(val ticket: WriterTicketHead, val messages: List<WriterTicketMessage> = emptyList())
@Serializable data class WriterTicketMessageBody(val message: String)
@Serializable data class WriterNewTicketBody(val title: String, val message: String)
@Serializable data class WriterCreatedTicket(val ticket: WriterTicketHead)

interface WriterApi {
    @GET("api/v1/contributor/home") suspend fun home(): WriterHome
    @POST("api/v1/contributor/announcements/seen") suspend fun seen(@Body body: WriterSeenBody): JsonObject
    @POST("api/v1/contributor/announcements/{id}/vote") suspend fun vote(@Path("id") id: String, @Body body: WriterVoteBody): JsonObject
    @POST("api/v1/contributor/announcements/{id}/acted") suspend fun acted(@Path("id") id: String): JsonObject
    @GET("api/v1/contributor/files/{id}/link") suspend fun fileLink(@Path("id") id: String): WriterFileLink
    @POST("api/v1/contributor/slot-change") suspend fun slotChange(@Body body: WriterSlotBody): JsonObject
    @GET("api/v1/contributor/tickets") suspend fun tickets(): WriterTicketsResponse
    @GET("api/v1/contributor/tickets/{id}") suspend fun ticket(@Path("id") id: String): WriterTicketDetail
    @POST("api/v1/contributor/tickets/{id}/messages") suspend fun reply(@Path("id") id: String, @Body body: WriterTicketMessageBody): JsonObject
    @POST("api/v1/contributor/tickets") suspend fun create(@Body body: WriterNewTicketBody): WriterCreatedTicket
}

@Module
@InstallIn(SingletonComponent::class)
object WriterApiModule {
    @Provides
    @Singleton
    fun provideWriterApi(retrofit: Retrofit): WriterApi = retrofit.create(WriterApi::class.java)
}

/** رسالة الخادم العربية إن وُجدت (`{ message }`)، وإلا النص الاحتياطي. */
internal fun serverMessage(e: Throwable, fallback: String): String {
    val raw = (e as? HttpException)?.response()?.errorBody()?.string() ?: return fallback
    return runCatching {
        Json.parseToJsonElement(raw).let { it as JsonObject }["message"]?.jsonPrimitive?.contentOrNull
    }.getOrNull()?.takeIf { it.isNotBlank() } ?: fallback
}

val WriterWeekdays = listOf("الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت")
fun writerWeekday(i: Int): String = WriterWeekdays.getOrElse(i) { "" }

@HiltViewModel
class WriterHomeViewModel @Inject constructor(private val api: WriterApi) : ViewModel() {
    private val _home = MutableStateFlow<WriterHome?>(null)
    val home: StateFlow<WriterHome?> = _home.asStateFlow()
    private val _ticketsUnread = MutableStateFlow(0)
    val ticketsUnread: StateFlow<Int> = _ticketsUnread.asStateFlow()

    /** فشلها لا يُظهر خطأ: بطاقة الخطوة والإعلانات إضافة فوق المكتب. */
    fun load() {
        viewModelScope.launch {
            val fresh = runCatching { api.home() }.getOrNull() ?: return@launch
            _home.value = fresh
            val unseen = fresh.announcements.filter { !it.seen }.map { it.id }
            if (unseen.isNotEmpty()) runCatching { api.seen(WriterSeenBody(unseen)) }
        }
        viewModelScope.launch { runCatching { api.tickets() }.onSuccess { _ticketsUnread.value = it.unreadCount } }
    }

    fun vote(item: WriterAnnouncement, option: Int) {
        viewModelScope.launch {
            runCatching { api.vote(item.id, WriterVoteBody(option)) }
            load()
        }
    }

    /** رابط الإعلان أو ملفه (رابط موقّع مؤقت). يُسجَّل التفاعل بالاسم في الخادم. */
    fun open(item: WriterAnnouncement, onUrl: (String) -> Unit) {
        viewModelScope.launch {
            val url = if (item.file != null) {
                runCatching { api.fileLink(item.file.id).url }.getOrNull()
            } else {
                runCatching { api.acted(item.id) }
                item.linkUrl?.let { if (it.startsWith("/")) "https://sabq.org$it" else it }
            }
            url?.takeIf { it.isNotBlank() }?.let(onUrl)
            load()
        }
    }

    suspend fun changeSlot(weekday: Int, time: String): Result<Unit> =
        runCatching { api.slotChange(WriterSlotBody(weekday, time, true)); Unit }
}

// MARK: - «خطوتك التالية»

@Composable
fun WriterNextStepCard(step: WriterNextStep, onAction: () -> Unit) {
    val tone = when (step.tone) {
        "warning" -> SabqTheme.colors.gold
        "success" -> SabqTheme.colors.success
        else -> SabqTheme.colors.primaryEnd
    }
    val shape = RoundedCornerShape(22.dp)
    Column(
        Modifier.fillMaxWidth().clip(shape)
            .background(Brush.linearGradient(listOf(Color(0xFFE2F2FD), Color(0xFFEEF1FE))))
            .border(1.dp, Color.White, shape)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text("خطوتك التالية", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = tone)
        Text(step.title, fontSize = 16.sp, lineHeight = 23.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
        step.body?.takeIf { it.isNotBlank() }?.let { Text(it, fontSize = 13.sp, lineHeight = 19.sp, color = SabqTheme.colors.secondaryInk) }
        val label = step.actionLabel
        if (label != null && step.action != "none") {
            Box(
                Modifier.padding(top = 4.dp).heightIn(min = 44.dp).clip(CircleShape).background(SabqTheme.colors.primaryEnd)
                    .clickable(role = Role.Button, onClick = onAction).padding(horizontal = 24.dp),
                contentAlignment = Alignment.Center,
            ) { Text(label, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Color.White) }
        }
    }
}

// MARK: - الإعلانات

@Composable
fun WriterAnnouncementsGroup(
    items: List<WriterAnnouncement>,
    onOpen: (WriterAnnouncement) -> Unit,
    onVote: (WriterAnnouncement, Int) -> Unit,
) {
    // أول إعلانين ظاهران، والباقي خلف «عرض الكل» (طلبه 12-07: كانت تأتي مكدسة).
    var expanded by remember { mutableStateOf(false) }
    val visible = if (expanded) items else items.take(2)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(Modifier.padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("من الإدارة", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, modifier = Modifier.semantics { heading() })
            Box(Modifier.clip(CircleShape).background(SabqTheme.colors.sky.copy(alpha = 0.12f)).padding(horizontal = 8.dp, vertical = 2.dp)) {
                Text("${items.size}", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.sky)
            }
            Spacer(Modifier.weight(1f))
            if (items.size > 2) {
                Box(Modifier.heightIn(min = 44.dp).clickable { expanded = !expanded }, contentAlignment = Alignment.Center) {
                    Text(if (expanded) "أقل" else "عرض الكل", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd)
                }
            }
        }
        visible.forEach { item ->
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(SabqTheme.colors.surface)
                    .padding(horizontal = 14.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    val icon = when (item.kind) {
                        "file" -> Icons.Filled.Description
                        "form" -> Icons.Filled.ListAlt
                        "poll" -> Icons.Filled.BarChart
                        "link" -> Icons.Filled.Link
                        else -> Icons.Filled.Campaign
                    }
                    Box(Modifier.size(36.dp).background(SabqTheme.colors.sky.copy(alpha = 0.12f), CircleShape), contentAlignment = Alignment.Center) {
                        Icon(icon, null, tint = SabqTheme.colors.primaryEnd, modifier = Modifier.size(18.dp))
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(item.title.trim(), fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        item.body?.takeIf { it.isNotBlank() }?.let {
                            Text(it, fontSize = 13.sp, color = SabqTheme.colors.secondaryInk, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    if (item.kind != "poll" && item.kind != "note") {
                        Box(Modifier.widthIn(min = 44.dp).heightIn(min = 44.dp).clickable { onOpen(item) }, contentAlignment = Alignment.Center) {
                            Text(if (item.kind == "file") "فتح" else "افتح", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd)
                        }
                    }
                }
                if (item.kind == "poll") {
                    item.pollOptions.forEachIndexed { index, option ->
                        val selected = item.myVote == index
                        Row(
                            Modifier.fillMaxWidth().heightIn(min = 44.dp).clip(CircleShape)
                                .background(if (selected) SabqTheme.colors.primaryEnd else SabqTheme.colors.paleFill)
                                .clickable { onVote(item, index) }.padding(horizontal = 16.dp)
                                .semantics { this.selected = selected },
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(option, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (selected) Color.White else SabqTheme.colors.ink, modifier = Modifier.weight(1f))
                            item.pollCounts?.getOrNull(index)?.let {
                                Text("$it", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (selected) Color.White else SabqTheme.colors.secondaryInk)
                            }
                        }
                    }
                }
            }
        }
    }
}

// MARK: - اليوم الأسبوعي + فرصة التغيير

@Composable
fun WriterSlotChangeRow(
    state: WriterSlotChangeState,
    viewModel: WriterHomeViewModel,
    showSheet: Boolean,
    onShowSheet: (Boolean) -> Unit,
) {
    val current = state.current ?: return
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(SabqTheme.colors.surface).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(Icons.Filled.CalendarMonth, null, tint = SabqTheme.colors.primaryEnd)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text("يومك الأسبوعي: ${writerWeekday(current.weekday)} · ${current.publishTime}", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
            Text("بتوقيت الرياض", fontSize = 12.sp, color = SabqTheme.colors.secondaryInk)
        }
        if (state.canChange && state.round != null) {
            Box(Modifier.heightIn(min = 44.dp).clip(CircleShape).background(SabqTheme.colors.primaryEnd).clickable { onShowSheet(true) }.padding(horizontal = 16.dp), contentAlignment = Alignment.Center) {
                Text("تغيير", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
            }
        }
    }
    if (showSheet) WriterSlotChangeDialog(state, viewModel) { onShowSheet(false) }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WriterSlotChangeDialog(state: WriterSlotChangeState, viewModel: WriterHomeViewModel, onDismiss: () -> Unit) {
    val scope = rememberCoroutineScope()
    var weekday by remember { mutableStateOf(state.current?.weekday ?: 0) }
    var time by remember { mutableStateOf(state.current?.publishTime ?: "19:00") }
    var accepted by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var errorText by remember { mutableStateOf<String?>(null) }
    var doneText by remember { mutableStateOf<String?>(null) }
    val times = remember { (14..23).flatMap { h -> listOf("%02d:00".format(java.util.Locale.US, h), "%02d:30".format(java.util.Locale.US, h)) } }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("تغيير يومك الأسبوعي") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                state.current?.let { Text("يومك الحالي: ${writerWeekday(it.weekday)} · ${it.publishTime}", fontSize = 14.sp) }
                Text("اليوم الجديد", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    (0..6).forEach { d ->
                        val full = (state.dayLoads?.getOrNull(d) ?: 0) >= state.cap
                        SlotChip(if (full) "${writerWeekday(d)} (مكتمل)" else writerWeekday(d), d == weekday) { weekday = d }
                    }
                }
                Text("الوقت (بتوقيت الرياض)", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    times.forEach { t -> SlotChip(t, t == time) { time = t } }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = accepted, onCheckedChange = { accepted = it })
                    Text("أفهم أن التغيير مرة واحدة في هذه الفرصة، ولا يُلغى، وقد تعدّله الإدارة عند الازدحام.", fontSize = 12.sp)
                }
                state.round?.note?.takeIf { it.isNotBlank() }?.let { Text("ملاحظة الإدارة: $it", fontSize = 12.sp, color = SabqTheme.colors.secondaryInk) }
                errorText?.let { Text(it, fontSize = 12.sp, color = SabqTheme.colors.coral) }
                doneText?.let { Text(it, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.success) }
            }
        },
        confirmButton = {
            if (doneText == null) {
                TextButton(enabled = accepted && !saving, onClick = {
                    saving = true
                    errorText = null
                    scope.launch {
                        viewModel.changeSlot(weekday, time)
                            .onSuccess { doneText = "تم. موعدك الجديد ${writerWeekday(weekday)} $time." }
                            .onFailure { errorText = serverMessage(it, "تعذر حفظ الموعد الجديد، حاول مرة أخرى.") }
                        saving = false
                    }
                }) { if (saving) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp) else Text("حفظ") }
            }
        },
        dismissButton = {
            TextButton(onClick = {
                if (doneText != null) viewModel.load()
                onDismiss()
            }) { Text(if (doneText == null) "إلغاء" else "تم") }
        },
    )
}

@Composable
private fun SlotChip(label: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        Modifier.heightIn(min = 36.dp).clip(CircleShape)
            .background(if (selected) SabqTheme.colors.primaryEnd else SabqTheme.colors.paleFill)
            .clickable(onClick = onClick).padding(horizontal = 12.dp)
            .semantics { this.selected = selected },
        contentAlignment = Alignment.Center,
    ) { Text(label, fontSize = 12.sp, color = if (selected) Color.White else SabqTheme.colors.ink) }
}

// MARK: - «أدوات»: محادثة التحرير + «صوتي»

@Composable
fun WriterToolsSection(ticketsUnread: Int, onOpenTickets: () -> Unit) {
    val context = LocalContext.current
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("أدوات", fontSize = 16.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, modifier = Modifier.padding(horizontal = 4.dp).semantics { heading() })
        ToolRow(Icons.Filled.Forum, "محادثة التحرير", "اسأل فريق التحرير أو تابع ردودهم", badge = ticketsUnread, trailing = Icons.AutoMirrored.Filled.KeyboardArrowLeft, onClick = onOpenTickets)
        // «صوتي» يبقى في الويب (التسجيل والموافقة هناك).
        ToolRow(Icons.Filled.GraphicEq, "صوتي", "سجّل صوتك لقراءة مقالاتك، يُفتح في الموقع", badge = 0, trailing = Icons.AutoMirrored.Filled.OpenInNew) {
            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://sabq.org/dashboard/opinion-author/voice"))) }
        }
    }
}

@Composable
private fun ToolRow(icon: ImageVector, title: String, subtitle: String, badge: Int, trailing: ImageVector, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(SabqTheme.colors.surface).clickable(onClick = onClick).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(36.dp).background(SabqTheme.colors.primaryEnd.copy(alpha = 0.1f), CircleShape), contentAlignment = Alignment.Center) {
            Icon(icon, null, tint = SabqTheme.colors.primaryEnd, modifier = Modifier.size(18.dp))
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
            Text(subtitle, fontSize = 12.sp, color = SabqTheme.colors.secondaryInk)
        }
        if (badge > 0) {
            Box(Modifier.heightIn(min = 24.dp).widthIn(min = 24.dp).clip(CircleShape).background(SabqTheme.colors.primaryEnd).padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                Text("$badge", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = Color.White)
            }
        }
        Icon(trailing, null, tint = SabqTheme.colors.tertiaryInk, modifier = Modifier.size(18.dp))
    }
}
