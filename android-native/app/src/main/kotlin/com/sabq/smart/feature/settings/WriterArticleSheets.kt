package com.sabq.smart.feature.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.sabq.smart.data.api.ApiWriterSocialProposalStatus
import com.sabq.smart.data.api.SabqApi
import com.sabq.smart.data.api.WriterSocialProposalBody
import com.sabq.smart.feature.editorial.*
import com.sabq.smart.feature.writer.serverMessage
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** نصوص الحالات — مرآة EditorialStates في iOS (والويب shared/editorialStates.ts). */
object WriterEditorialStates {
    const val DRAFT = "مسودة"
    const val PENDING = "أُرسل للمراجعة"
    const val NEEDS_CHANGES = "يحتاج تعديلك"
    const val APPROVED = "اعتُمد، بانتظار الجدولة"
    const val SCHEDULED = "مجدول"
    const val PUBLISHED = "منشور"
    const val NOT_PUBLISHED = "لم يُنشر"
    const val ARCHIVED = "مؤرشف"

    const val FILTER_NEEDS_CHANGES = "تحتاج تعديلك"
    const val FILTER_PENDING = "قيد المراجعة"
    const val FILTER_SCHEDULED = "مجدولة"
    const val FILTER_PUBLISHED = "منشورة"

    const val REQUEST_EDIT = "طلب تعديل"

    fun label(status: String?, reviewStatus: String?): String {
        when (status ?: "draft") {
            "published" -> return PUBLISHED
            "scheduled" -> return SCHEDULED
            "archived", "deleted" -> return ARCHIVED
            "rejected" -> return NOT_PUBLISHED
        }
        return when (reviewStatus) {
            "rejected" -> NOT_PUBLISHED
            "needs_changes" -> NEEDS_CHANGES
            "pending_review" -> PENDING
            "approved" -> APPROVED
            else -> if (status == "pending") PENDING else DRAFT
        }
    }

    internal fun tone(label: String): DashTone = when (label) {
        PUBLISHED -> DashTone.Green
        SCHEDULED -> DashTone.Indigo
        NEEDS_CHANGES, APPROVED -> DashTone.Amber
        PENDING -> DashTone.Blue
        NOT_PUBLISHED -> DashTone.Red
        else -> DashTone.Gray
    }
}

/** نافذة بالساعات بعد النشر (طلب التعديل 48، منشور X 72) — كما في iOS والخادم. */
internal fun writerWindowOpen(publishedAt: String?, hours: Int): Boolean {
    val iso = publishedAt ?: return false
    val t = runCatching { java.time.Instant.parse(iso).toEpochMilli() }.getOrNull()
        ?: runCatching { java.time.OffsetDateTime.parse(iso).toInstant().toEpochMilli() }.getOrNull()
        ?: return false
    val elapsed = System.currentTimeMillis() - t
    return elapsed >= 0 && elapsed < hours * 3_600_000L
}

// ── غلاف ورقة بشريط iOS: «إلغاء» يمينًا، العنوان، فعل التأكيد يسارًا ──

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun WriterSheet(
    title: String,
    cancelTitle: String,
    confirmTitle: String?,
    confirmEnabled: Boolean,
    confirmBusy: Boolean,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    content: @Composable () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = SabqTheme.colors.background,
        contentColor = SabqTheme.colors.ink,
    ) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding()) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TextButton(onClick = onDismiss) { Text(cancelTitle, color = Dash.blue, fontSize = 15.sp) }
                Text(
                    title,
                    fontSize = 16.sp,
                    fontWeight = FontWeight.Bold,
                    color = SabqTheme.colors.ink,
                    modifier = Modifier.weight(1f),
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                )
                Box(Modifier.heightIn(min = 40.dp), contentAlignment = Alignment.Center) {
                    when {
                        confirmTitle == null -> Spacer(Modifier.size(64.dp, 1.dp))
                        confirmBusy -> CircularProgressIndicator(strokeWidth = 2.dp, color = Dash.blue, modifier = Modifier.padding(horizontal = 20.dp).size(18.dp))
                        else -> TextButton(onClick = onConfirm, enabled = confirmEnabled) {
                            Text(confirmTitle, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = if (confirmEnabled) Dash.blue else SabqTheme.colors.tertiaryInk)
                        }
                    }
                }
            }
            Column(
                Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp)
                    .padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) { content() }
        }
    }
}

// ── «جملة المقال والتصويت» من «مقالاتي» — مرآة WriterOpinionExtrasSheet ──

@Composable
fun WriterOpinionExtrasSheet(
    articleId: String,
    articleTitle: String,
    onDismiss: () -> Unit,
    viewModel: OpinionExtrasEditorViewModel = hiltViewModel(key = "extras-$articleId"),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val authorName by viewModel.authorName.collectAsStateWithLifecycle()
    LaunchedEffect(articleId) { viewModel.load(articleId) }
    WriterSheet(
        title = "إضافات القارئ",
        cancelTitle = if (state.saved) "تم" else "إلغاء",
        confirmTitle = "حفظ",
        confirmEnabled = !state.loading && OpinionExtrasRules.problem(state.quote) == null,
        confirmBusy = state.saving,
        onConfirm = { viewModel.save(articleId) },
        onDismiss = onDismiss,
    ) {
        Text(articleTitle, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.secondaryInk, maxLines = 2, overflow = TextOverflow.Ellipsis)
        if (state.loading) {
            Box(Modifier.fillMaxWidth().padding(top = 40.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = Dash.blue)
            }
        } else {
            OpinionExtrasFields(
                quote = state.quote,
                onQuoteChange = viewModel::setQuote,
                agreeOn = state.agreeOn,
                onAgreeChange = viewModel::setAgree,
                authorName = authorName,
            )
        }
        state.error?.let { Text(it, fontSize = 12.sp, color = DashTone.Red.fg()) }
        if (state.saved) Text("حُفظت إضافات المقال.", fontSize = 13.sp, fontWeight = FontWeight.Bold, color = DashTone.Green.fg())
    }
}

// ── «اقتراح منشور X» — مرآة WriterSocialProposalSheet ──

@HiltViewModel
class WriterSocialProposalViewModel @Inject constructor(
    private val api: SabqApi,
) : ViewModel() {
    data class UiState(
        val loading: Boolean = true,
        val status: ApiWriterSocialProposalStatus? = null,
        val useTitle: Boolean = true,
        val text: String = "",
        val sending: Boolean = false,
        val result: String? = null,
        val error: String? = null,
    )

    private val _state = MutableStateFlow(UiState())
    val state = _state.asStateFlow()

    fun load(articleId: String, articleTitle: String) {
        viewModelScope.launch {
            _state.update { UiState(loading = true) }
            try {
                val s = api.getWriterSocialProposal(articleId)
                val existing = s.existingText?.takeIf { it.isNotBlank() && it != articleTitle }
                _state.update {
                    it.copy(loading = false, status = s, useTitle = existing == null, text = existing.orEmpty())
                }
            } catch (e: Throwable) {
                _state.update { it.copy(loading = false, error = serverMessage(e, "تعذر التحقق من حالة النشر الاجتماعي.")) }
            }
        }
    }

    fun setUseTitle(v: Boolean) = _state.update { it.copy(useTitle = v) }
    fun setText(v: String) = _state.update { it.copy(text = v) }

    fun send(articleId: String, articleTitle: String) {
        val s = _state.value
        val body = if (s.useTitle) WriterSocialProposalBody(articleTitle, "title")
        else WriterSocialProposalBody(s.text.trim(), "custom")
        viewModelScope.launch {
            _state.update { it.copy(sending = true, error = null) }
            try {
                api.postWriterSocialProposal(articleId, body)
                _state.update { it.copy(sending = false, result = "وصل مقترحك لفريق سبق، وسيصلك تنبيه حين يُنشر.") }
            } catch (e: Throwable) {
                _state.update { it.copy(sending = false, error = serverMessage(e, "تعذر إرسال المقترح، حاول مرة أخرى.")) }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WriterSocialProposalSheet(
    articleId: String,
    articleTitle: String,
    onDismiss: () -> Unit,
    viewModel: WriterSocialProposalViewModel = hiltViewModel(key = "social-$articleId"),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(articleId) { viewModel.load(articleId, articleTitle) }
    val eligible = state.status?.eligible == true
    val hoursLeft = ((state.status?.remainingMs ?: 0.0) / 3_600_000.0).toInt()
    WriterSheet(
        title = "اقتراح منشور X",
        cancelTitle = if (state.result == null) "إلغاء" else "تم",
        confirmTitle = if (state.result == null && eligible) "إرسال" else null,
        confirmEnabled = !state.sending && (state.useTitle || state.text.isNotBlank()),
        confirmBusy = state.sending,
        onConfirm = { viewModel.send(articleId, articleTitle) },
        onDismiss = onDismiss,
    ) {
        val status = state.status
        when {
            state.loading -> Box(Modifier.fillMaxWidth().padding(top = 30.dp), contentAlignment = Alignment.Center) {
                CircularProgressIndicator(color = Dash.blue)
            }
            status != null && !status.eligible -> EdCard {
                Text(status.reason ?: "انتهت نافذة اقتراح المنشور لهذا المقال.", fontSize = 15.sp, lineHeight = 24.sp, color = Ed.body())
            }
            status != null -> {
                EdCard {
                    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                        listOf(true to "عنوان المقال", false to "نص من عندي").forEachIndexed { i, (v, label) ->
                            SegmentedButton(
                                selected = state.useTitle == v,
                                onClick = { viewModel.setUseTitle(v) },
                                shape = SegmentedButtonDefaults.itemShape(i, 2),
                                colors = SegmentedButtonDefaults.colors(activeContainerColor = Dash.blueSoft(), activeContentColor = Dash.link()),
                                icon = {},
                            ) { Text(label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold) }
                        }
                    }
                    Spacer(Modifier.size(12.dp))
                    if (state.useTitle) {
                        Text(articleTitle, fontSize = 15.sp, lineHeight = 24.sp, color = Ed.ink())
                    } else {
                        Box(Modifier.fillMaxWidth().heightIn(min = 120.dp).clip(RoundedCornerShape(12.dp)).background(Ed.well()).padding(12.dp)) {
                            EdTextArea(value = state.text, onValueChange = viewModel::setText, placeholder = "اكتب نص المنشور", minLines = 4, maxLines = 10)
                        }
                    }
                }
                Text(
                    "يُرفق رابط المقال وصورته تلقائيًا، ويراجع فريق سبق المقترح قبل نشره. باقي $hoursLeft ساعة.",
                    fontSize = 12.sp, lineHeight = 18.sp, color = SabqTheme.colors.secondaryInk,
                )
                status.existingText?.takeIf { it.isNotBlank() }?.let { existing ->
                    EdCard(title = "مقترحك السابق") { Text(existing, fontSize = 13.sp, color = Ed.body()) }
                }
            }
        }
        state.error?.let { Text(it, fontSize = 12.sp, color = DashTone.Red.fg()) }
        state.result?.let { Text(it, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = DashTone.Green.fg()) }
    }
}
