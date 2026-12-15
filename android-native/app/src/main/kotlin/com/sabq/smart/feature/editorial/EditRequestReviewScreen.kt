package com.sabq.smart.feature.editorial

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.CheckBoxOutlineBlank
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * مراجعة طلب تعديل من المراسل — مرآة iOS `EditRequestReviewView`: كل حقل بقبله
 * وبعده، واختيار ما يُطبَّق، وإعادة توليد الموجز والسيو، أو الرفض مع سبب.
 * سطر «تحديث:» لا يُعرض: أُخفي عن القارئ منذ #2054.
 */
@HiltViewModel
class EditRequestReviewViewModel @Inject constructor(
    private val api: EditorialApi,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {
    private val id: String = savedStateHandle.get<String>("id").orEmpty()

    data class UiState(
        val review: EditRequestReview? = null,
        val error: EditorialError? = null,
        val selected: Set<EditRequestField> = emptySet(),
        val regenerate: Boolean = true,
        val busy: Boolean = false,
        val actionError: String? = null,
        val doneMessage: String? = null,
    )

    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state.asStateFlow()

    init {
        load()
    }

    fun load() {
        _state.update { it.copy(error = null) }
        viewModelScope.launch {
            editorialCall { api.editRequestReview(id) }
                .onSuccess { r -> _state.update { it.copy(review = r, selected = r.knownFields.toSet(), error = null) } }
                .onFailure { e -> _state.update { it.copy(error = e.editorialError()) } }
        }
    }

    fun toggle(field: EditRequestField) = _state.update { s ->
        if (s.review?.request?.isPending != true) s
        else s.copy(selected = if (field in s.selected) s.selected - field else s.selected + field)
    }

    fun setRegenerate(v: Boolean) = _state.update { it.copy(regenerate = v) }

    fun approve() {
        val s = _state.value
        val review = s.review ?: return
        if (s.busy) return
        val fields = review.knownFields
        val all = s.selected.size == fields.size
        val ordered = fields.filter { it in s.selected }.map { it.wire }
        _state.update { it.copy(busy = true, actionError = null) }
        viewModelScope.launch {
            editorialCall { api.approveEditRequest(id, ApproveBody(fields = if (all) null else ordered, regenerate = s.regenerate)) }
                .onSuccess { r ->
                    val msg = if (r.regenerating == true) "طُبّق التعديل، والموجز والسيو قيد التوليد" else "طُبّق التعديل"
                    _state.update { it.copy(busy = false, doneMessage = msg) }
                }
                .onFailure { e -> _state.update { it.copy(busy = false, actionError = e.editorialError().message) } }
        }
    }

    fun reject(reason: String) {
        if (_state.value.busy) return
        _state.update { it.copy(busy = true, actionError = null) }
        viewModelScope.launch {
            editorialCall { api.rejectEditRequest(id, ReasonBody(reason.trim())) }
                .onSuccess { _state.update { it.copy(busy = false, doneMessage = "رُفض الطلب وأُبلغ المراسل") } }
                .onFailure { e -> _state.update { it.copy(busy = false, actionError = e.editorialError().message) } }
        }
    }
}

@Composable
fun EditRequestReviewScreen(
    onBack: () -> Unit,
    viewModel: EditRequestReviewViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var showReject by remember { mutableStateOf(false) }
    val review = state.review

    val statusLabel = when {
        review == null -> null
        state.doneMessage != null -> "أُغلق"
        review.request.isPending -> "بانتظار قرارك"
        review.request.status == "approved" -> "معتمد"
        else -> "مغلق"
    }
    val statusTone = when {
        review == null || state.doneMessage != null -> DashTone.Gray
        review.request.isPending -> DashTone.Amber
        review.request.status == "approved" -> DashTone.Green
        else -> DashTone.Gray
    }

    EdScreen(
        bottom = {
            if (review != null) {
                val total = review.knownFields.size
                when {
                    state.doneMessage != null -> Box(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                        EditorialDoneLine(state.doneMessage!!)
                    }
                    review.request.isPending -> {
                        state.actionError?.let { EdErrorStrip(it) }
                        if (total == 0) {
                            EdBottomBar(
                                meta = "ملاحظة بلا تعديل في الخبر. ارفضها واطلب من المراسل أن يعدّل الخبر نفسه.",
                                primaryTitle = "ارفض مع سبب",
                                primaryDisabled = state.busy,
                                onPrimary = { showReject = true },
                            )
                        } else {
                            EdBottomBar(
                                ready = "${state.selected.size}/$total",
                                meta = "المحدد فقط يُطبَّق",
                                secondaryTitle = "ارفض",
                                onSecondary = { if (!state.busy) showReject = true },
                                primaryTitle = EditRequestReview.approveTitle(state.selected.size, total),
                                primaryLoading = state.busy,
                                primaryDisabled = state.selected.isEmpty(),
                                onPrimary = viewModel::approve,
                            )
                        }
                    }
                    else -> Text(
                        if (review.request.status == "approved") "اعتُمد هذا الطلب" else "أُغلق هذا الطلب",
                        modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp).padding(horizontal = 16.dp, vertical = 14.dp),
                        fontSize = 13.sp,
                        color = Ed.muted(),
                    )
                }
            }
        },
    ) {
        EdHeaderCard(title = "استعراض طلب تعديل", status = statusLabel, tone = statusTone, onBack = onBack)
        if (review == null) {
            EditorialStatusView(state.error, loading = state.error == null, onRetry = viewModel::load)
        } else {
            ReviewContent(review, state, viewModel)
        }
    }

    if (showReject) {
        var reason by rememberSaveable { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showReject = false },
            title = { Text("رفض الطلب") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("السبب يصل للمراسل مع الإشعار.", fontSize = 13.sp, color = Ed.muted())
                    EdWellField(reason, { reason = it }, "سبب الرفض", minLines = 3, maxLines = 8)
                }
            },
            confirmButton = {
                TextButton(enabled = reason.trim().length >= 3, onClick = { showReject = false; viewModel.reject(reason) }) {
                    Text("ارفض الطلب", color = DashTone.Red.fg())
                }
            },
            dismissButton = { TextButton(onClick = { showReject = false }) { Text("إلغاء") } },
        )
    }
}

@Composable
private fun ReviewContent(review: EditRequestReview, state: EditRequestReviewViewModel.UiState, viewModel: EditRequestReviewViewModel) {
    EdCard {
        Text(
            listOf(
                review.request.requesterName,
                EditorialText.relative(review.request.createdAt),
                if (review.article.status == "published") "على خبر منشور" else "على مسودة",
            ).filter { it.isNotBlank() }.joinToString(" · "),
            fontSize = 12.5.sp,
            color = Ed.faint(),
        )
        Text(review.article.title, fontSize = 17.sp, fontWeight = FontWeight.Bold, color = Ed.ink())
        if (review.request.urgent) {
            Text(
                "عاجل",
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                color = DashTone.Red.fg(),
                modifier = Modifier.clip(RoundedCornerShape(99.dp)).background(DashTone.Red.bg()).padding(horizontal = 10.dp, vertical = 3.dp),
            )
        }
        review.request.note?.takeIf { it.isNotBlank() }?.let {
            EdFieldLabel("سبب المراسل")
            Text(
                "«$it»",
                fontSize = 14.sp,
                color = Ed.body(),
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Ed.well()).padding(12.dp),
            )
        }
    }

    val fields = review.knownFields
    if (fields.isNotEmpty()) {
        EdCard(title = "التعديلات", trailing = if (review.request.isPending) "المس لاختيار ما يُطبَّق" else null) {
            Column {
                fields.forEachIndexed { index, field ->
                    if (index > 0) EdHairline()
                    FieldRow(field, review, field in state.selected) { viewModel.toggle(field) }
                }
            }
        }
    }

    if (review.request.isPending && fields.isNotEmpty()) {
        EdCard(title = "عند الاعتماد") {
            EdToggleRow("أعد توليد الموجز والسيو", state.regenerate, divider = false, onChange = viewModel::setRegenerate)
        }
    }

    if (review.hasMissingParagraphs) {
        Text(
            "بعض الفقرات تغيّرت في الخبر منذ الطلب، ولن تُطبَّق إلا من محرر الويب.",
            fontSize = 12.5.sp,
            fontWeight = FontWeight.SemiBold,
            color = DashTone.Amber.fg(),
            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(DashTone.Amber.bg()).padding(12.dp),
        )
    }
}

@Composable
private fun FieldRow(field: EditRequestField, review: EditRequestReview, selected: Boolean, onToggle: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(enabled = review.request.isPending, onClick = onToggle).padding(vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            if (selected) Icons.Filled.CheckBox else Icons.Filled.CheckBoxOutlineBlank,
            contentDescription = null,
            tint = if (selected) Dash.blue else Ed.line(),
            modifier = Modifier.size(22.dp),
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(field.title, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = Ed.muted())
            FieldBody(field, review)
        }
    }
}

@Composable
private fun FieldBody(field: EditRequestField, review: EditRequestReview) {
    val proposed = review.request.proposed
    when (field) {
        EditRequestField.Title -> BeforeAfter(review.article.title, proposed.title)
        EditRequestField.Subtitle -> BeforeAfter(review.article.subtitle, proposed.subtitle)
        EditRequestField.Content -> {
            review.contentEdits.forEach { edit ->
                BeforeAfter(edit.before, edit.after.ifEmpty { "(حذف الفقرة)" })
                if (!edit.found) {
                    Text("الفقرة لم تعد موجودة في الخبر", fontSize = 12.sp, color = DashTone.Amber.fg())
                }
            }
            proposed.appendParagraph?.takeIf { it.isNotBlank() }?.let { BeforeAfter(null, "فقرة جديدة: $it") }
        }
        EditRequestField.ImageUrl -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            EditorialThumbnail(EditorialText.https(review.article.imageUrl), 64.dp, dimmed = true)
            Icon(Icons.AutoMirrored.Filled.ArrowBack, null, tint = Ed.faint())
            EditorialThumbnail(EditorialText.https(proposed.imageUrl), 64.dp)
        }
        EditRequestField.AlbumImages -> Row(
            Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            proposed.albumAdd.orEmpty().forEach { EditorialThumbnail(EditorialText.https(it), 64.dp) }
        }
    }
}

/** قبل (أحمر مشطوب) وبعد (أخضر) كما في التصور. */
@Composable
private fun BeforeAfter(before: String?, after: String?) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        before?.takeIf { it.isNotBlank() }?.let {
            Text(
                it,
                fontSize = 14.sp,
                color = DashTone.Red.fg(),
                textDecoration = TextDecoration.LineThrough,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(DashTone.Red.bg()).padding(10.dp),
            )
        }
        after?.takeIf { it.isNotBlank() }?.let {
            Text(
                it,
                fontSize = 14.sp,
                color = DashTone.Green.fg(),
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(DashTone.Green.bg()).padding(10.dp),
            )
        }
    }
}
