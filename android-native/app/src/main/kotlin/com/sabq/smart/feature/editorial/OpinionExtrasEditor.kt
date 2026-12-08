package com.sabq.smart.feature.editorial

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.FormatQuote
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.sabq.smart.data.AuthRepository
import com.sabq.smart.feature.opinions.OpinionExtrasApi
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** قواعد «جملة المقال» — مرآة OpinionExtrasRules في iOS والخادم (15–240 حرفًا بعد التطبيع). */
object OpinionExtrasRules {
    const val MIN_CHARS = 15
    const val MAX_CHARS = 240
    private const val QUOTE_CHARS = "\"«»“”'"

    fun normalized(raw: String): String =
        raw.split(Regex("\\s+")).filter { it.isNotEmpty() }.joinToString(" ")
            .trim { it in QUOTE_CHARS }
            .trim()

    /** null = صالحة (أو فارغة). */
    fun problem(raw: String): String? {
        val value = normalized(raw)
        if (value.isEmpty()) return null
        if (value.length < MIN_CHARS) return "العبارة قصيرة جدًا ($MIN_CHARS حرفًا على الأقل)"
        if (value.length > MAX_CHARS) return "العبارة طويلة ($MAX_CHARS حرفًا على الأكثر)"
        return null
    }

    /** جسم PUT كما يرسله iOS: null صريح للعبارة الفارغة (الخادم strict). */
    fun body(quote: String, agreeOn: Boolean): JsonObject {
        val q = normalized(quote)
        return JsonObject(
            mapOf(
                "pullQuote" to (if (q.isEmpty()) JsonNull else JsonPrimitive(q)),
                "agreeVoteEnabled" to JsonPrimitive(agreeOn),
            ),
        )
    }
}

/** حقول «جملة المقال» + «أوافق / لا أوافق» — مرآة OpinionExtrasFields في iOS. */
@Composable
internal fun OpinionExtrasFields(
    quote: String,
    onQuoteChange: (String) -> Unit,
    agreeOn: Boolean,
    onAgreeChange: (Boolean) -> Unit,
    authorName: String?,
) {
    val normalized = OpinionExtrasRules.normalized(quote)
    val problem = OpinionExtrasRules.problem(quote)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(
                Modifier.size(32.dp).clip(CircleShape).background(Dash.blue.copy(alpha = 0.1f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.FormatQuote, contentDescription = null, tint = Dash.blue, modifier = Modifier.size(18.dp))
            }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("جملة المقال", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Ed.ink())
                Text(
                    "عبارة عميقة من مقالك تظهر بطاقةً يشاركها القرّاء صورةً",
                    fontSize = 12.sp, fontWeight = FontWeight.Medium, color = Ed.muted(),
                )
            }
        }

        val style = TextStyle(fontSize = 15.sp, lineHeight = 24.sp, color = Ed.ink())
        BasicTextField(
            value = quote,
            onValueChange = onQuoteChange,
            textStyle = style,
            cursorBrush = SolidColor(Dash.blue),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 88.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(Ed.card())
                .border(1.dp, Ed.line(), RoundedCornerShape(14.dp))
                .padding(12.dp),
            decorationBox = { inner ->
                Box {
                    if (quote.isEmpty()) Text("انسخ هنا أقوى عبارة في مقالك…", style = style.copy(color = Ed.placeholder()))
                    inner()
                }
            },
        )

        Row(verticalAlignment = Alignment.CenterVertically) {
            if (problem != null) {
                Text(problem, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = DashTone.Red.fg())
            }
            Spacer(Modifier.weight(1f))
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                Text("${normalized.length}/${OpinionExtrasRules.MAX_CHARS}", fontSize = 12.sp, color = Ed.faint())
            }
        }

        if (normalized.isNotEmpty() && problem == null) {
            Column(
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(Brush.linearGradient(listOf(Dash.heroStart(), Dash.heroEnd())))
                    .padding(16.dp)
                    .semantics(mergeDescendants = true) { contentDescription = "معاينة البطاقة" },
            ) {
                Icon(Icons.Filled.FormatQuote, contentDescription = null, tint = SabqTheme.colors.brandSky, modifier = Modifier.size(20.dp))
                Text(normalized, fontSize = 15.sp, lineHeight = 24.sp, fontWeight = FontWeight.Bold, color = Ed.ink())
                Text("${authorName?.takeIf { it.isNotBlank() } ?: "اسمك"} · كاتب رأي في سبق", fontSize = 12.sp, color = Ed.muted())
            }
        }

        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(Ed.well())
                .padding(12.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("أوافق / لا أوافق", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Ed.ink())
                Text(
                    "يظهر في نهاية المقال سؤال «هل توافق الكاتب؟» وتُعرض النسبة للقارئ فور تصويته.",
                    fontSize = 12.sp, lineHeight = 18.sp, color = Ed.muted(),
                )
            }
            Switch(
                checked = agreeOn,
                onCheckedChange = onAgreeChange,
                colors = SwitchDefaults.colors(checkedTrackColor = Dash.blue, checkedThumbColor = Color.White),
            )
        }
    }
}

/** حفظ/جلب إضافات مقال الرأي بجلسة الكاتب (PUT /api/v1/opinion-extras/:id). */
@HiltViewModel
class OpinionExtrasEditorViewModel @Inject constructor(
    private val api: OpinionExtrasApi,
    authRepo: AuthRepository,
) : ViewModel() {
    /** اسم الكاتب لمعاينة البطاقة «… · كاتب رأي في سبق». */
    val authorName: StateFlow<String?> = authRepo.user
        .map { it?.displayName }
        .stateIn(viewModelScope, SharingStarted.Eagerly, authRepo.user.value?.displayName)

    data class UiState(
        val quote: String = "",
        val agreeOn: Boolean = false,
        val loading: Boolean = false,
        val saving: Boolean = false,
        val message: String? = null,
        val error: String? = null,
        val saved: Boolean = false,
    )

    private val _state = MutableStateFlow(UiState())
    val state = _state.asStateFlow()

    fun load(articleId: String) {
        viewModelScope.launch {
            _state.update { UiState(loading = true) }
            runCatching { api.extras(articleId, "writer") }
                .onSuccess { e -> _state.update { it.copy(loading = false, quote = e.pullQuote.orEmpty(), agreeOn = e.agreeVoteEnabled) } }
                .onFailure { _state.update { it.copy(loading = false, error = "تعذر جلب إضافات المقال.") } }
        }
    }

    fun setQuote(v: String) = _state.update { it.copy(quote = v, saved = false) }
    fun setAgree(v: Boolean) = _state.update { it.copy(agreeOn = v, saved = false) }

    /** يحفظ القيم الحالية. onDone(true) عند النجاح. */
    fun save(articleId: String, quote: String = _state.value.quote, agreeOn: Boolean = _state.value.agreeOn, onDone: (Boolean) -> Unit = {}) {
        viewModelScope.launch {
            _state.update { it.copy(saving = true, error = null, message = null) }
            val ok = runCatching { api.save(articleId, OpinionExtrasRules.body(quote, agreeOn)) }.isSuccess
            _state.update {
                if (ok) it.copy(saving = false, saved = true, message = "حُفظت إضافات المقال.")
                else it.copy(saving = false, error = "تعذر حفظ إضافات المقال.")
            }
            onDone(ok)
        }
    }
}
