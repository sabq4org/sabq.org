package com.sabq.smart.feature.writer

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

// «محادثة التحرير» للكاتب — نظير iOS WriterTicketsViews.swift.
// ردّ التحرير يصل إشعارًا يفتح المحادثة نفسها (sabq://writer/tickets/<id>).

private val months = listOf("يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر")

internal fun ticketTime(iso: String?): String? {
    val i = iso?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return null
    val t = i.atZone(ZoneId.systemDefault())
    val hm = "%02d:%02d".format(java.util.Locale.US, t.hour, t.minute)
    return if (t.toLocalDate() == LocalDate.now()) hm else "${t.dayOfMonth} ${months[t.monthValue - 1]}، $hm"
}

@Composable
private fun ticketStatus(status: String): Pair<String, Color> = when (status) {
    "answered" -> "تم الرد" to SabqTheme.colors.success
    "closed" -> "مغلقة" to SabqTheme.colors.tertiaryInk
    else -> "بانتظار الرد" to SabqTheme.colors.primaryEnd
}

@HiltViewModel
class WriterTicketsViewModel @Inject constructor(private val api: WriterApi) : ViewModel() {
    val tickets = MutableStateFlow<List<WriterTicketSummary>>(emptyList())
    val loading = MutableStateFlow(true)
    val error = MutableStateFlow<String?>(null)
    val detail = MutableStateFlow<WriterTicketDetail?>(null)
    private val _sending = MutableStateFlow(false)
    val sending = _sending.asStateFlow()

    fun loadList() {
        viewModelScope.launch {
            loading.value = true
            runCatching { api.tickets() }
                .onSuccess { tickets.value = it.tickets; error.value = null }
                .onFailure { error.value = serverMessage(it, "تعذر تحميل المحادثات.") }
            loading.value = false
        }
    }

    fun loadThread(id: String) {
        viewModelScope.launch {
            runCatching { api.ticket(id) }
                .onSuccess { detail.value = it; error.value = null }
                .onFailure { error.value = serverMessage(it, "تعذر فتح المحادثة.") }
        }
    }

    fun reply(id: String, text: String, onSent: () -> Unit) {
        if (_sending.value || text.isBlank()) return
        _sending.value = true
        viewModelScope.launch {
            runCatching { api.reply(id, WriterTicketMessageBody(text.trim())) }
                .onSuccess { onSent(); loadThread(id) }
                .onFailure { error.value = serverMessage(it, "تعذر إرسال الرسالة، حاول مرة أخرى.") }
            _sending.value = false
        }
    }

    fun create(title: String, message: String, onCreated: (String) -> Unit, onError: (String) -> Unit) {
        if (_sending.value) return
        _sending.value = true
        viewModelScope.launch {
            runCatching { api.create(WriterNewTicketBody(title.trim(), message.trim())) }
                .onSuccess { onCreated(it.ticket.id); loadList() }
                .onFailure { onError(serverMessage(it, "تعذر إرسال الرسالة، حاول مرة أخرى.")) }
            _sending.value = false
        }
    }
}

@Composable
private fun TicketsTopBar(title: String, onBack: () -> Unit, action: (@Composable () -> Unit)? = null) {
    Box(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 12.dp, vertical = 6.dp), contentAlignment = Alignment.Center) {
        Box(Modifier.align(Alignment.CenterStart).size(44.dp).clip(CircleShape).clickable(onClick = onBack), contentAlignment = Alignment.Center) {
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, "رجوع", tint = SabqTheme.colors.ink, modifier = Modifier.size(28.dp))
        }
        Text(title, fontSize = 17.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, maxLines = 1, overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 56.dp).semantics { heading() })
        if (action != null) Box(Modifier.align(Alignment.CenterEnd)) { action() }
    }
}

@Composable
fun WriterTicketsListScreen(
    onBack: () -> Unit,
    onOpenTicket: (String) -> Unit,
    viewModel: WriterTicketsViewModel = hiltViewModel(),
) {
    val tickets by viewModel.tickets.collectAsStateWithLifecycle()
    val loading by viewModel.loading.collectAsStateWithLifecycle()
    val error by viewModel.error.collectAsStateWithLifecycle()
    var showCompose by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { viewModel.loadList() }

    Column(Modifier.fillMaxSize().background(SabqTheme.colors.background)) {
        TicketsTopBar("محادثة التحرير", onBack) {
            Box(
                Modifier.size(44.dp).clip(CircleShape).clickable { showCompose = true }
                    .semantics { contentDescription = "رسالة جديدة" },
                contentAlignment = Alignment.Center,
            ) { Icon(Icons.Filled.Edit, null, tint = SabqTheme.colors.primaryEnd) }
        }
        when {
            loading && tickets.isEmpty() -> Box(Modifier.fillMaxWidth().padding(top = 40.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = SabqTheme.colors.primaryEnd)
            }
            tickets.isEmpty() -> Column(
                Modifier.fillMaxWidth().padding(32.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Filled.Forum, null, tint = SabqTheme.colors.tertiaryInk, modifier = Modifier.size(28.dp))
                Text(error ?: "لا محادثات بعد. اكتب لفريق التحرير متى احتجت.", fontSize = 15.sp, color = SabqTheme.colors.secondaryInk, textAlign = TextAlign.Center)
                Box(
                    Modifier.padding(top = 8.dp).heightIn(min = 44.dp).clip(CircleShape).background(SabqTheme.colors.primaryEnd)
                        .clickable { showCompose = true }.padding(horizontal = 20.dp),
                    contentAlignment = Alignment.Center,
                ) { Text("رسالة جديدة", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Color.White) }
            }
            else -> LazyColumn(contentPadding = PaddingValues(16.dp)) {
                item {
                    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(SabqTheme.colors.surface)) {
                        tickets.forEachIndexed { index, t ->
                            if (index > 0) HorizontalDivider(Modifier.padding(horizontal = 16.dp), color = SabqTheme.colors.separator)
                            TicketRow(t) { onOpenTicket(t.id) }
                        }
                    }
                }
            }
        }
    }

    if (showCompose) {
        NewTicketDialog(viewModel, onDismiss = { showCompose = false }) { id ->
            showCompose = false
            onOpenTicket(id)
        }
    }
}

@Composable
private fun TicketRow(t: WriterTicketSummary, onClick: () -> Unit) {
    val (label, tint) = ticketStatus(t.status)
    Row(
        Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        if (t.hasUnread) Box(Modifier.size(8.dp).background(SabqTheme.colors.primaryEnd, CircleShape))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(t.title, fontSize = 15.sp, fontWeight = if (t.hasUnread) FontWeight.Bold else FontWeight.SemiBold, color = SabqTheme.colors.ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
            t.excerpt?.takeIf { it.isNotBlank() }?.let { Text(it, fontSize = 13.sp, color = SabqTheme.colors.secondaryInk, maxLines = 2, overflow = TextOverflow.Ellipsis) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = tint)
                ticketTime(t.lastMessageAt)?.let { Text(it, fontSize = 12.sp, color = SabqTheme.colors.tertiaryInk) }
            }
        }
        Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft, null, tint = SabqTheme.colors.tertiaryInk, modifier = Modifier.size(18.dp))
    }
}

@Composable
private fun NewTicketDialog(viewModel: WriterTicketsViewModel, onDismiss: () -> Unit, onCreated: (String) -> Unit) {
    var title by remember { mutableStateOf("") }
    var message by remember { mutableStateOf("") }
    var errorText by remember { mutableStateOf<String?>(null) }
    val sending by viewModel.sending.collectAsStateWithLifecycle()
    val valid = title.trim().length >= 3 && message.isNotBlank()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("رسالة للتحرير") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(value = title, onValueChange = { title = it }, label = { Text("الموضوع") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(value = message, onValueChange = { message = it }, label = { Text("رسالتك") }, minLines = 5, modifier = Modifier.fillMaxWidth())
                Text("تصل رسالتك لفريق إدارة كتّاب الرأي، ويصلك إشعار حين يردّون.", fontSize = 12.sp, color = SabqTheme.colors.secondaryInk)
                errorText?.let { Text(it, fontSize = 12.sp, color = SabqTheme.colors.coral) }
            }
        },
        confirmButton = {
            TextButton(enabled = valid && !sending, onClick = {
                errorText = null
                viewModel.create(title, message, onCreated) { errorText = it }
            }) { if (sending) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp) else Text("إرسال") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("إلغاء") } },
    )
}

@Composable
fun WriterTicketThreadScreen(
    ticketId: String,
    onBack: () -> Unit,
    viewModel: WriterTicketsViewModel = hiltViewModel(),
) {
    val detail by viewModel.detail.collectAsStateWithLifecycle()
    val error by viewModel.error.collectAsStateWithLifecycle()
    val sending by viewModel.sending.collectAsStateWithLifecycle()
    var draft by remember { mutableStateOf("") }
    val listState = rememberLazyListState()
    LaunchedEffect(ticketId) { viewModel.loadThread(ticketId) }
    val messages = detail?.messages.orEmpty()
    LaunchedEffect(messages.size) { if (messages.isNotEmpty()) listState.animateScrollToItem(messages.size - 1) }
    val closed = detail?.ticket?.status == "closed"

    Column(Modifier.fillMaxSize().background(SabqTheme.colors.background).imePadding()) {
        TicketsTopBar(detail?.ticket?.title ?: "محادثة التحرير", onBack)
        LazyColumn(
            state = listState,
            modifier = Modifier.weight(1f).fillMaxWidth(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (detail == null && error == null) {
                item { Box(Modifier.fillMaxWidth().padding(top = 40.dp), contentAlignment = Alignment.Center) { CircularProgressIndicator(color = SabqTheme.colors.primaryEnd) } }
            }
            items(messages, key = { it.id }) { m -> Bubble(m) }
            error?.let { e -> item { Text(e, fontSize = 12.sp, color = SabqTheme.colors.coral) } }
        }
        if (closed) {
            Text(
                "أُغلقت هذه المحادثة. ابدأ رسالة جديدة إن احتجت.",
                fontSize = 13.sp,
                color = SabqTheme.colors.secondaryInk,
                textAlign = TextAlign.Center,
                modifier = Modifier.fillMaxWidth().background(SabqTheme.colors.surface).navigationBarsPadding().padding(16.dp),
            )
        } else {
            Row(
                Modifier.fillMaxWidth().background(SabqTheme.colors.surface).navigationBarsPadding().padding(12.dp),
                verticalAlignment = Alignment.Bottom,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text("اكتب ردك…") },
                    maxLines = 5,
                    shape = RoundedCornerShape(22.dp),
                    modifier = Modifier.weight(1f),
                )
                val canSend = !sending && draft.isNotBlank()
                Box(
                    Modifier.size(44.dp).clip(CircleShape)
                        .background(if (canSend) SabqTheme.colors.primaryEnd else SabqTheme.colors.primaryEnd.copy(alpha = 0.4f))
                        .clickable(enabled = canSend) { viewModel.reply(ticketId, draft) { draft = "" } }
                        .semantics { contentDescription = "إرسال" },
                    contentAlignment = Alignment.Center,
                ) {
                    if (sending) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                    else Icon(Icons.Filled.ArrowUpward, null, tint = Color.White)
                }
            }
        }
    }
}

@Composable
private fun Bubble(m: WriterTicketMessage) {
    // رسائل الكاتب جهة الإرسال، والتحرير في الجهة الأخرى.
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (m.mine) Arrangement.End else Arrangement.Start) {
        Column(
            Modifier.widthIn(max = 300.dp).clip(RoundedCornerShape(18.dp))
                .background(if (m.mine) Color(0xFFEAF7FF) else SabqTheme.colors.surface).padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (!m.mine) Text(m.senderName ?: "فريق التحرير", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd)
            SelectionContainer { Text(m.message, fontSize = 15.sp, lineHeight = 23.sp, color = SabqTheme.colors.ink) }
            ticketTime(m.createdAt)?.let { Text(it, fontSize = 11.sp, color = SabqTheme.colors.tertiaryInk) }
        }
    }
    Spacer(Modifier.size(0.dp))
}
