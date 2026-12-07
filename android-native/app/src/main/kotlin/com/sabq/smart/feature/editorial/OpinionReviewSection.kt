package com.sabq.smart.feature.editorial

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil.compose.AsyncImage
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

// مقالات الرأي بانتظار التحرير (المرحلة ٥ب، 12-07) — مرآة iOS
// `OpinionPendingSection` و`OpinionReviewView`. نفس تبويب «الرأي» في «مكتب سبق».

/** «مقالات رأي بانتظارك». */
@Composable
internal fun OpinionPendingSection(
    items: List<EditorialOpinionPending>,
    caps: EditorialOpinionCaps,
    onChanged: () -> Unit,
) {
    var selected by remember { mutableStateOf<EditorialOpinionPending?>(null) }
    EditorialSurface {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("مقالات رأي بانتظارك", style = SabqTheme.typography.sectionHeader.copy(color = SabqTheme.colors.ink))
                Text("${items.size}", style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.brandBlue))
            }
            items.forEachIndexed { index, item ->
                if (index > 0) HorizontalDivider(color = SabqTheme.colors.outline, thickness = 0.5.dp)
                val article = item.article ?: return@forEachIndexed
                Column(
                    Modifier.fillMaxWidth().clickable { selected = item }.padding(vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        if (item.isApproved) "معتمد، لم يُجدول" else "مسودة جديدة",
                        style = SabqTheme.typography.metaSmall.copy(fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.brandBlue),
                    )
                    Text(article.title, maxLines = 3, style = SabqTheme.typography.cardTitle.copy(color = SabqTheme.colors.ink))
                    Text(
                        listOfNotNull(
                            item.writer.name,
                            item.slotAt?.let { "موعده " + EditorialText.dayTime(it) },
                            EditorialText.relative(article.submittedAt),
                        ).filter { it.isNotBlank() }.joinToString(" · "),
                        style = SabqTheme.typography.meta.copy(color = SabqTheme.colors.secondaryInk),
                    )
                }
            }
        }
    }
    selected?.let { item ->
        OpinionReviewDialog(item, caps, onDismiss = { selected = null }, onDone = { selected = null; onChanged() })
    }
}

@HiltViewModel
class OpinionReviewViewModel @Inject constructor(private val api: EditorialApi) : ViewModel() {
    data class UiState(
        val content: EditorialOpinionContent? = null,
        val loadError: String? = null,
        val busy: Boolean = false,
        val actionError: String? = null,
        val done: Boolean = false,
    )

    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state.asStateFlow()
    private var loadedId: String? = null

    fun load(id: String, force: Boolean = false) {
        if (loadedId == id && !force && _state.value.content != null) return
        loadedId = id
        _state.value = UiState()
        viewModelScope.launch {
            editorialCall { api.opinionContent(id) }
                .onSuccess { c -> _state.update { it.copy(content = c, loadError = null) } }
                .onFailure { e -> _state.update { it.copy(loadError = e.editorialError().message) } }
        }
    }

    private fun run(block: suspend () -> Unit) {
        if (_state.value.busy) return
        _state.update { it.copy(busy = true, actionError = null) }
        viewModelScope.launch {
            editorialCall { block() }
                .onSuccess { _state.update { it.copy(busy = false, done = true) } }
                .onFailure { e -> _state.update { it.copy(busy = false, actionError = e.editorialError().message) } }
        }
    }

    fun publish(id: String) = run { api.publishOpinion(id) }
    fun scheduleAtSlot(id: String) = run { api.scheduleOpinion(id, OpinionScheduleBody(mode = "fixed_slot")) }
    fun scheduleAt(id: String, at: Instant) = run { api.scheduleOpinion(id, OpinionScheduleBody(scheduledAt = at.toString())) }
    fun returnToWriter(id: String, note: String) = run { api.returnOpinion(id, NoteBody(note.trim())) }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun OpinionReviewDialog(
    item: EditorialOpinionPending,
    caps: EditorialOpinionCaps,
    onDismiss: () -> Unit,
    onDone: () -> Unit,
) {
    val id = item.article?.id ?: return
    val viewModel: OpinionReviewViewModel = hiltViewModel(key = "opinion-review-$id")
    val state by viewModel.state.collectAsStateWithLifecycle()
    // كل فتح يجلب النص الحالي: لا تُنشر نسخة لم يرها المراجع.
    LaunchedEffect(id) { viewModel.load(id, force = true) }
    LaunchedEffect(state.done) { if (state.done) onDone() }

    var menuOpen by remember { mutableStateOf(false) }
    var confirmPublish by remember { mutableStateOf(false) }
    var showReturn by remember { mutableStateOf(false) }
    var pickDate by remember { mutableStateOf(false) }
    var pickedDate by remember { mutableStateOf<LocalDate?>(null) }

    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Column(Modifier.fillMaxSize().background(SabqTheme.colors.background)) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("مقال رأي", modifier = Modifier.weight(1f).padding(horizontal = 8.dp), style = SabqTheme.typography.cardTitle.copy(color = SabqTheme.colors.ink))
                TextButton(onClick = onDismiss) { Text("إغلاق") }
            }
            Column(
                Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                val content = state.content
                when {
                    content != null -> {
                        Text(item.writer.name, style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.brandBlue))
                        Text(content.title, style = SabqTheme.typography.sectionHeader.copy(color = SabqTheme.colors.ink))
                        content.subtitle?.takeIf { it.isNotBlank() }?.let {
                            Text(it, style = SabqTheme.typography.excerpt.copy(color = SabqTheme.colors.secondaryInk))
                        }
                        EditorialText.https(content.imageUrl)?.let { url ->
                            AsyncImage(
                                model = url,
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxWidth().height(200.dp).clip(RoundedCornerShape(8.dp)),
                            )
                        }
                        EditorialText.paragraphs(content.content).forEach { paragraph ->
                            Text(paragraph, style = SabqTheme.typography.excerpt.copy(color = SabqTheme.colors.ink))
                        }
                    }
                    state.loadError != null -> Text(
                        "${state.loadError} · أعد المحاولة",
                        modifier = Modifier.heightIn(min = 44.dp).clickable { viewModel.load(id, force = true) },
                        style = SabqTheme.typography.meta.copy(color = EditorialWarning),
                    )
                    else -> Box(Modifier.fillMaxWidth().height(120.dp), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(24.dp))
                    }
                }
            }
            if (state.content != null) {
                Column(Modifier.fillMaxWidth().background(SabqTheme.colors.surface).padding(horizontal = 16.dp, vertical = 8.dp)) {
                    state.actionError?.let { Text(it, style = SabqTheme.typography.meta.copy(color = EditorialWarning)) }
                    if (state.busy) {
                        Box(Modifier.fillMaxWidth().heightIn(min = 48.dp), contentAlignment = Alignment.Center) {
                            CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                        }
                    } else {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (caps.schedule) {
                                Button(onClick = { if (item.slotAt != null) viewModel.scheduleAtSlot(id) else pickDate = true }) {
                                    Text(if (item.slotAt != null) "جدول في موعد الكاتب" else "جدول")
                                }
                            }
                            Box {
                                TextButton(onClick = { menuOpen = true }) { Text("قرار آخر") }
                                DropdownMenu(expanded = menuOpen, onDismissRequest = { menuOpen = false }) {
                                    if (caps.schedule && item.slotAt != null) {
                                        DropdownMenuItem(text = { Text("جدول في وقت آخر") }, onClick = { menuOpen = false; pickDate = true })
                                    }
                                    if (caps.publish) {
                                        DropdownMenuItem(text = { Text("انشر الآن") }, onClick = { menuOpen = false; confirmPublish = true })
                                    }
                                    if (caps.returnToWriter) {
                                        DropdownMenuItem(text = { Text("أعده للكاتب") }, onClick = { menuOpen = false; showReturn = true })
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (confirmPublish) {
        AlertDialog(
            onDismissRequest = { confirmPublish = false },
            title = { Text("نشر المقال الآن؟") },
            confirmButton = { TextButton(onClick = { confirmPublish = false; viewModel.publish(id) }) { Text("انشر الآن") } },
            dismissButton = { TextButton(onClick = { confirmPublish = false }) { Text("تراجع") } },
        )
    }

    if (showReturn) {
        var note by rememberSaveable { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showReturn = false },
            title = { Text("أعده للكاتب") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("تصل الملاحظة للكاتب، ويعدّل ثم يعيد الإرسال.")
                    OutlinedTextField(value = note, onValueChange = { note = it.take(2000) }, label = { Text("ملاحظتك للكاتب") })
                }
            },
            confirmButton = {
                TextButton(
                    enabled = note.trim().length >= 3,
                    onClick = { showReturn = false; viewModel.returnToWriter(id, note) },
                ) { Text("أعده") }
            },
            dismissButton = { TextButton(onClick = { showReturn = false }) { Text("إلغاء") } },
        )
    }

    if (pickDate) {
        val today = LocalDate.now(ZoneId.of("Asia/Riyadh"))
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
                    viewModel.scheduleAt(id, at)
                }) { Text("جدول") }
            },
            dismissButton = { TextButton(onClick = { pickedDate = null }) { Text("إلغاء") } },
        )
    }
}
