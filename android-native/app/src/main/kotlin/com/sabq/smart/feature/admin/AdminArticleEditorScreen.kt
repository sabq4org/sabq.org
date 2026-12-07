package com.sabq.smart.feature.admin

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SelectableDates
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil.compose.AsyncImage
import com.sabq.smart.feature.editorial.*
import com.sabq.smart.feature.editorial.EditorialApi
import com.sabq.smart.feature.editorial.EditorialCategory
import com.sabq.smart.feature.editorial.EditorialError
import com.sabq.smart.feature.editorial.EditorialStatusView
import com.sabq.smart.feature.editorial.EditorialSurface
import com.sabq.smart.feature.editorial.EditorialText
import com.sabq.smart.feature.editorial.EditorialWarning
import com.sabq.smart.feature.editorial.editorialCall
import com.sabq.smart.feature.editorial.editorialError
import com.sabq.smart.feature.revisions.RevisionImageUpload
import com.sabq.smart.ui.components.SabqDetailScaffold
import com.sabq.smart.ui.theme.SabqTheme
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import javax.inject.Inject
import kotlin.coroutines.resume
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * محرر الخبر الكامل لمسؤول المنصة في أندرويد (المرحلة ٥ج من لوحات الأدوار، 12-07)
 * — مرآة iOS `AdminArticleEditorView`: العنوان والعنوان الفرعي والمتن (محرر نص
 * منسّق في WebView يحفظ HTML كما هو)، والصورة، والقسم، والحالة والموعد، وعاجل/
 * مميز/إخفاء، والموجز وSEO مع توليدهما. المصدر: `/api/v1/admin/articles*`.
 * الحفظ يرسل `expectedUpdatedAt`؛ 409 يُبقي التعديل على الشاشة.
 */
@HiltViewModel
class AdminArticleEditorViewModel @Inject constructor(
    private val api: AdminApi,
    private val aiApi: AdminAiApi,
    private val editorialApi: EditorialApi,
    @ApplicationContext private val context: Context,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {

    val articleId: String? = savedStateHandle.get<String>("id")?.takeIf { it.isNotBlank() }
    private val newType: String = savedStateHandle.get<String>("type")?.takeIf { it == "opinion" } ?: "news"

    data class UiState(
        val loading: Boolean = true,
        val loadError: EditorialError? = null,
        val title: String = "",
        val subtitle: String = "",
        val aiSummary: String = "",
        val excerpt: String = "",
        /** HTML الأولي للمحرر؛ النص الحي يُقرأ من WebView عند الحفظ. */
        val contentSeed: String = "",
        val status: AdminArticleStatus = AdminArticleStatus.Draft,
        val articleType: String = "news",
        val isBreaking: Boolean = false,
        val isFeatured: Boolean = false,
        val isReading: Boolean = false,
        /** يتغير عند كل تحميل من الخادم فقط، فيعيد بناء محرر المتن؛ الحفظ لا يغيّره. */
        val loadKey: Int = 0,
        /** أُنشئت المادة: تُغلق الشاشة كي لا يُنشئ حفظ ثانٍ مادة أخرى (كما في iOS). */
        val created: Boolean = false,
        val hideFromHomepage: Boolean = false,
        val imageUrl: String = "",
        val categoryId: String? = null,
        val categoryName: String? = null,
        val authorId: String? = null,
        val authorName: String? = null,
        val scheduledAt: Instant? = null,
        val clearSchedule: Boolean = false,
        val seoTitle: String = "",
        val seoDescription: String = "",
        val keywords: List<String> = emptyList(),
        val version: String? = null,
        val categories: List<EditorialCategory> = emptyList(),
        val saving: Boolean = false,
        val saveError: String? = null,
        val conflict: Boolean = false,
        val saved: Boolean = false,
        val uploadingImage: Boolean = false,
        val summarizing: Boolean = false,
        val generatingSeo: Boolean = false,
        val generatingAll: Boolean = false,
        val editGenerating: Boolean = false,
        val proofreading: Boolean = false,
        val generatingImage: Boolean = false,
        val proofIssues: List<AdminProofIssue>? = null,
        /** الحالة المحفوظة على الخادم: «نشر» أو «تحديث» في الشريط السفلي. */
        val savedStatus: AdminArticleStatus = AdminArticleStatus.Draft,
        /** طول المتن الحي وعدد كلماته من المحرر (تُفعّل أدوات التوليد كما في iOS). */
        val liveChars: Int = 0,
        val liveWords: Int = 0,
        val toolError: String? = null,
    ) {
        val isOpinion: Boolean get() = articleType == "opinion"
    }

    private val _state = MutableStateFlow(UiState(articleType = newType, loading = articleId != null))
    val state: StateFlow<UiState> = _state.asStateFlow()

    init {
        load()
    }

    fun load() {
        viewModelScope.launch {
            editorialCall { editorialApi.categories() }.onSuccess { env -> _state.update { it.copy(categories = env.categories) } }
        }
        val id = articleId ?: return
        _state.update { it.copy(loading = true, loadError = null, conflict = false, saveError = null) }
        viewModelScope.launch {
            editorialCall { api.articleDetail(id) }
                .onSuccess { env ->
                    val a = env.article
                    if (a == null) {
                        _state.update { it.copy(loading = false, loadError = EditorialError.Other("الخبر غير موجود")) }
                        return@onSuccess
                    }
                    _state.update {
                        it.copy(
                            loading = false,
                            title = a.title,
                            subtitle = a.subtitle,
                            aiSummary = a.aiSummary,
                            excerpt = a.excerpt,
                            contentSeed = a.content,
                            status = AdminArticleStatus.from(a.status),
                            savedStatus = AdminArticleStatus.from(a.status),
                            liveChars = a.content.length,
                            articleType = a.articleType,
                            isBreaking = a.newsType == "breaking",
                            isFeatured = a.isFeatured,
                            isReading = a.isReading,
                            loadKey = it.loadKey + 1,
                            hideFromHomepage = a.hideFromHomepage,
                            imageUrl = a.imageUrl,
                            categoryId = a.categoryId,
                            categoryName = a.categoryName,
                            authorId = a.authorId,
                            authorName = a.authorName,
                            scheduledAt = a.scheduledAt?.let { raw -> runCatching { Instant.parse(raw) }.getOrNull() },
                            clearSchedule = false,
                            seoTitle = a.seo.metaTitle,
                            seoDescription = a.seo.metaDescription,
                            keywords = a.seo.keywords,
                            version = a.updatedAt,
                        )
                    }
                }
                .onFailure { e -> _state.update { it.copy(loading = false, loadError = e.editorialError()) } }
        }
    }

    fun edit(transform: (UiState) -> UiState) = _state.update { transform(it).copy(saved = false, saveError = null) }

    fun setStatus(status: AdminArticleStatus) = edit {
        when (status) {
            // «منشور» يمسح الموعد كما في iOS؛ «مجدول» يطلب اختيار الموعد صراحة.
            AdminArticleStatus.Published -> it.copy(status = status, clearSchedule = it.scheduledAt != null, scheduledAt = null)
            else -> it.copy(status = status)
        }
    }

    fun setSchedule(at: Instant) = edit { it.copy(status = AdminArticleStatus.Scheduled, scheduledAt = at, clearSchedule = false) }

    fun addKeyword(raw: String) {
        val k = raw.trim()
        if (k.isEmpty()) return
        edit { if (k in it.keywords) it else it.copy(keywords = it.keywords + k) }
    }

    fun removeKeyword(k: String) = edit { it.copy(keywords = it.keywords - k) }

    fun pickImage(uri: Uri?) {
        uri ?: return
        _state.update { it.copy(uploadingImage = true, toolError = null) }
        viewModelScope.launch {
            val bytes = withContext(Dispatchers.IO) { RevisionImageUpload.prepare(context, uri) }
            val url = if (bytes == null) null else {
                val dataUri = withContext(Dispatchers.Default) {
                    "data:${RevisionImageUpload.MIME};base64," + android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)
                }
                editorialCall { api.uploadMedia(AdminUploadBody(dataUri)) }.getOrNull()?.url?.takeIf { it.startsWith("https://") }
            }
            _state.update {
                if (url == null) it.copy(uploadingImage = false, toolError = "تعذّر رفع الصورة")
                else it.copy(uploadingImage = false, imageUrl = url, saved = false)
            }
        }
    }

    fun summarize(plainText: String) {
        if (plainText.length < 50) {
            _state.update { it.copy(toolError = "اكتب متنًا أطول قبل توليد الموجز") }
            return
        }
        _state.update { it.copy(summarizing = true, toolError = null) }
        viewModelScope.launch {
            editorialCall { api.summarize(AdminContentBody(plainText)) }
                .onSuccess { r -> _state.update { it.copy(summarizing = false, aiSummary = r.summary.orEmpty().ifBlank { it.aiSummary }) } }
                .onFailure { e -> _state.update { it.copy(summarizing = false, toolError = e.editorialError().message) } }
        }
    }

    fun generateSeo(plainText: String) {
        val s = _state.value
        if (s.title.isBlank() || plainText.length < 50) {
            _state.update { it.copy(toolError = "اكتب العنوان والمتن قبل توليد SEO") }
            return
        }
        _state.update { it.copy(generatingSeo = true, toolError = null) }
        viewModelScope.launch {
            editorialCall { api.generateSeo(AdminSeoBody(s.title, plainText, s.aiSummary.ifBlank { s.excerpt })) }
                .onSuccess { r ->
                    val seo = r.seo ?: AdminSeo()
                    _state.update {
                        it.copy(
                            generatingSeo = false,
                            seoTitle = seo.metaTitle.ifBlank { it.seoTitle },
                            seoDescription = seo.metaDescription.ifBlank { it.seoDescription },
                            keywords = seo.keywords.ifEmpty { it.keywords },
                        )
                    }
                }
                .onFailure { e -> _state.update { it.copy(generatingSeo = false, toolError = e.editorialError().message) } }
        }
    }

    fun save(html: String) {
        val s = _state.value
        if (s.saving || s.created) return
        if (s.title.isBlank()) {
            _state.update { it.copy(saveError = "العنوان مطلوب") }
            return
        }
        if (s.status == AdminArticleStatus.Scheduled && s.scheduledAt == null) {
            _state.update { it.copy(saveError = "اختر موعد النشر") }
            return
        }
        _state.update { it.copy(saving = true, saveError = null, conflict = false) }
        val body = buildJsonObject {
            put("title", s.title.trim())
            if (!s.isOpinion) put("subtitle", s.subtitle)
            put("excerpt", s.aiSummary.ifBlank { s.excerpt })
            put("content", html)
            put("status", s.status.wire)
            put("newsType", if (s.isBreaking && !s.isOpinion) "breaking" else "regular")
            put("isFeatured", s.isFeatured)
            put("isReading", s.isReading)
            put("hideFromHomepage", s.hideFromHomepage)
            put("aiSummary", s.aiSummary)
            put("imageUrl", s.imageUrl)
            s.categoryId?.let { put("categoryId", it) }
            put(
                "seo",
                buildJsonObject {
                    put("metaTitle", s.seoTitle)
                    put("metaDescription", s.seoDescription)
                    put("keywords", buildJsonArray { s.keywords.forEach { k -> add(JsonPrimitive(k)) } })
                },
            )
            when {
                s.status == AdminArticleStatus.Scheduled && s.scheduledAt != null -> put("scheduledAt", s.scheduledAt.toString())
                s.clearSchedule || s.status == AdminArticleStatus.Published -> if (articleId != null) put("scheduledAt", JsonNull)
                s.scheduledAt != null -> put("scheduledAt", s.scheduledAt.toString())
            }
            if (articleId == null) {
                put("articleType", s.articleType)
                if (s.isOpinion) s.authorId?.let { put("opinionAuthorId", it) }
            } else {
                s.version?.let { put("expectedUpdatedAt", it) }
            }
        }
        viewModelScope.launch {
            if (articleId == null) {
                editorialCall { api.createArticle(body) }
                    .onSuccess { _state.update { it.copy(saving = false, saved = true, created = true) } }
                    .onFailure { e -> _state.update { it.copy(saving = false, saveError = e.editorialError().message) } }
            } else {
                editorialCall { api.saveArticle(articleId, body) }
                    .onSuccess { env -> _state.update { it.copy(saving = false, saved = true, savedStatus = it.status, version = env.article?.updatedAt ?: it.version, clearSchedule = false, contentSeed = html) } }
                    .onFailure { e ->
                        val err = e.editorialError()
                        _state.update { it.copy(saving = false, saveError = err.message, conflict = err is EditorialError.Conflict) }
                    }
            }
        }
    }

    fun onLiveText(chars: Int, words: Int) = _state.update { it.copy(liveChars = chars, liveWords = words) }

    /** يضع متنًا جديدًا في المحرر (يعيد بنائه بالنص الجديد). */
    private fun replaceContent(html: String) = _state.update {
        it.copy(contentSeed = html, loadKey = it.loadKey + 1, liveChars = html.length, saved = false)
    }

    private fun applyGeneration(r: AdminGenerationResult) = _state.update {
        it.copy(
            title = r.title?.takeIf(String::isNotBlank) ?: it.title,
            subtitle = r.subtitle?.takeIf(String::isNotBlank) ?: it.subtitle,
            aiSummary = r.summary?.takeIf(String::isNotBlank) ?: it.aiSummary,
            keywords = r.keywords?.takeIf { k -> k.isNotEmpty() } ?: it.keywords,
            seoTitle = r.seo?.metaTitle?.takeIf(String::isNotBlank) ?: it.seoTitle,
            seoDescription = r.seo?.metaDescription?.takeIf(String::isNotBlank) ?: it.seoDescription,
            categoryId = r.categoryId?.takeIf(String::isNotBlank) ?: it.categoryId,
            categoryName = if (r.categoryId.isNullOrBlank()) it.categoryName else r.categoryName,
            saved = false,
        )
    }

    /** توليد ذكي شامل — يملأ الحقول ويُبقي المتن. */
    fun generateAll(html: String) {
        _state.update { it.copy(generatingAll = true, toolError = null) }
        viewModelScope.launch {
            editorialCall { aiApi.generateAll(AdminContentBody(html)) }
                .onSuccess { r -> r.result?.let { g -> applyGeneration(g) }; _state.update { it.copy(generatingAll = false) } }
                .onFailure { _state.update { it.copy(generatingAll = false, toolError = "تعذّر التوليد الذكي الشامل") } }
        }
    }

    /** تحرير وتوليد شامل — يملأ الحقول ويعيد كتابة المتن. */
    fun editAndGenerate(html: String) {
        _state.update { it.copy(editGenerating = true, toolError = null) }
        viewModelScope.launch {
            editorialCall { aiApi.editAndGenerate(AdminContentBody(html)) }
                .onSuccess { r ->
                    r.result?.let { g -> applyGeneration(g) }
                    r.result?.content?.takeIf(String::isNotBlank)?.let { html -> replaceContent(html) }
                    _state.update { it.copy(editGenerating = false) }
                }
                .onFailure { _state.update { it.copy(editGenerating = false, toolError = "تعذّر التحرير والتوليد الشامل") } }
        }
    }

    fun proofread(html: String) {
        _state.update { it.copy(proofreading = true, toolError = null) }
        viewModelScope.launch {
            editorialCall { aiApi.proofread(AdminContentBody(html)) }
                .onSuccess { r -> _state.update { it.copy(proofreading = false, proofIssues = r.issues.orEmpty()) } }
                .onFailure { _state.update { it.copy(proofreading = false, toolError = "تعذّر التدقيق اللغوي") } }
        }
    }

    fun dismissProof() = _state.update { it.copy(proofIssues = null) }

    /** يطبّق كل اقتراحات التدقيق على المتن الحي ثم يعيد تحميله في المحرر. */
    fun applyProof(html: String) {
        var out = html
        _state.value.proofIssues.orEmpty().filter { it.original.isNotEmpty() }.forEach { out = out.replace(it.original, it.suggestion) }
        _state.update { it.copy(proofIssues = null) }
        replaceContent(out)
    }

    /** توليد صورة بضغطة — يحتاج خبرًا محفوظًا (له معرّف)، كما في iOS. */
    fun autoImage(html: String) {
        val id = articleId
        if (id == null) {
            _state.update { it.copy(toolError = "احفظ الخبر أولًا للتوليد التلقائي، أو ارفع صورة من الجهاز") }
            return
        }
        val s = _state.value
        _state.update { it.copy(generatingImage = true, toolError = null) }
        viewModelScope.launch {
            editorialCall {
                aiApi.autoImage(AdminAutoImageBody(id, s.title, html, s.aiSummary, s.categoryName.orEmpty(), s.articleType))
            }
                .onSuccess { r ->
                    val url = r.imageUrl?.takeIf { it.startsWith("https://") }
                    _state.update {
                        if (url == null) it.copy(generatingImage = false, toolError = "تعذّر توليد الصورة")
                        else it.copy(generatingImage = false, imageUrl = url, saved = false)
                    }
                }
                .onFailure { _state.update { it.copy(generatingImage = false, toolError = "تعذّر توليد الصورة (تحقق من إعدادات الصور)") } }
        }
    }

    fun searchAuthors(query: String, onResult: (List<AdminUser>) -> Unit) {
        viewModelScope.launch {
            onResult(editorialCall { api.users("opinion_author", query.ifBlank { null }) }.getOrNull()?.items.orEmpty())
        }
    }
}

/** صفحة HTML بسيطة لمحرر المتن: contenteditable بالعربية، وأوامر التنسيق عبر execCommand. */
private fun editorPage(seedJson: String): String = """
<!doctype html><html dir="rtl"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{margin:0;padding:4px 2px;font-family:sans-serif;font-size:16px;line-height:1.9;color:#1B2B3A;background:#fff}
#ed{min-height:320px;outline:none}#ed:empty:before{content:'اكتب متن الخبر هنا';color:#8E9EAE}
blockquote{border-right:3px solid #096EBD;margin:0;padding-right:12px;color:#55667A}img{max-width:100%;height:auto}
</style></head><body><div id="ed" contenteditable="true"></div>
<script>
var ed=document.getElementById('ed');ed.innerHTML=$seedJson;
function cmd(c,v){ed.focus();document.execCommand(c,false,v||null);}
function block(t){ed.focus();document.execCommand('formatBlock',false,t);}
function html(){return ed.innerHTML;}
function text(){return ed.innerText;}
function report(){if(window.SabqEd){var t=(ed.innerText||'').trim();SabqEd.onInput(ed.innerHTML.length,t?t.split(/\s+/).length:0);}}
ed.addEventListener('input',report);setTimeout(report,0);
</script></body></html>
""".trimIndent()

private suspend fun WebView.js(expr: String): String = suspendCancellableCoroutine { cont ->
    evaluateJavascript(expr) { raw ->
        val value = runCatching { Json.decodeFromString(String.serializer(), raw ?: "\"\"") }.getOrDefault("")
        if (cont.isActive) cont.resume(value)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
@Composable
fun AdminArticleEditorScreen(
    onBack: () -> Unit,
    viewModel: AdminArticleEditorViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var webView by remember { mutableStateOf<WebView?>(null) }
    // أوامر تحتاج نص المحرر الحي (حفظ، موجز، SEO): coroutine مستقلة عن إعادة التركيب
    // حتى لا تُلغى قبل وصول رد evaluateJavascript.
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    fun withEditor(job: suspend (WebView) -> Unit) {
        val view = webView ?: return
        scope.launch { job(view) }
    }
    var pickDate by remember { mutableStateOf(false) }
    var pickedDate by remember { mutableStateOf<LocalDate?>(null) }
    var categoryOpen by remember { mutableStateOf(false) }
    var authorPicker by remember { mutableStateOf(false) }
    var keywordDraft by remember { mutableStateOf("") }
    var linkDialog by remember { mutableStateOf(false) }
    var showImageUrl by remember { mutableStateOf(false) }
    var confirmUnpublish by remember { mutableStateOf(false) }
    var confirmPublish by remember { mutableStateOf(false) }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> viewModel.pickImage(uri) }
    fun pickFromDevice() = imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))

    androidx.compose.runtime.LaunchedEffect(state.created) { if (state.created) onBack() }

    val isNew = viewModel.articleId == null
    val title = when {
        isNew && state.isOpinion -> "مقال رأي جديد"
        isNew -> "خبر جديد"
        state.isOpinion -> "تعديل المقال"
        else -> "تعديل الخبر"
    }
    val tone = when (state.status) {
        AdminArticleStatus.Draft -> DashTone.Gray
        AdminArticleStatus.Scheduled -> DashTone.Blue
        AdminArticleStatus.Published -> DashTone.Green
        AdminArticleStatus.Archived -> DashTone.Amber
    }
    val checks = listOf(
        EdCheck("title", "العنوان", state.title.isNotBlank()),
        EdCheck("category", "التصنيف", state.categoryId != null),
        EdCheck("content", "المحتوى", state.liveChars >= 100),
        EdCheck("image", "الصورة", state.imageUrl.isNotBlank()),
        EdCheck("byline", if (state.isOpinion) "الكاتب" else "المراسل", if (state.isOpinion) !state.authorName.isNullOrBlank() || !isNew else true),
        EdCheck("seo", "SEO", state.seoTitle.isNotBlank() && state.seoDescription.isNotBlank()),
    )
    val primaryTitle = when {
        state.status == AdminArticleStatus.Scheduled -> "جدولة"
        state.savedStatus == AdminArticleStatus.Published -> "تحديث"
        else -> "نشر"
    }
    fun submit(target: AdminArticleStatus, confirmed: Boolean = false) {
        if (target == AdminArticleStatus.Scheduled && state.scheduledAt == null) {
            pickDate = true
            return
        }
        // النشر الفوري لمادة غير منشورة يحتاج تأكيدًا كما في iOS.
        if (target == AdminArticleStatus.Published && state.savedStatus != AdminArticleStatus.Published && !confirmed) {
            confirmPublish = true
            return
        }
        if (state.status != target) viewModel.setStatus(target)
        withEditor { v -> viewModel.save(v.js("html()")) }
    }
    val missing = checks.filterNot { it.ok }
    val tip: EdTip? = when (missing.firstOrNull()?.id) {
        null -> EdTip("كل شيء جاهز. راجع العنوان مرة أخيرة ثم اضغط «$primaryTitle».")
        "title" -> EdTip("ابدأ بالعنوان: سطر واضح يقول الخبر كله.")
        "category" -> EdTip("اختر تصنيف الخبر من «التفاصيل» حتى يظهر في قسمه.")
        "content" -> EdTip("اكتب المحتوى أولًا (100 حرف على الأقل) لتعمل أدوات التوليد.")
        "image" -> if (isNew) EdTip("الخبر بلا صورة بارزة. ارفع صورة من جهازك.", "ارفع صورة") { pickFromDevice() }
        else EdTip("الخبر بلا صورة بارزة. أولّد لك صورة من المحتوى؟", "ولّد صورة") { withEditor { v -> viewModel.autoImage(v.js("html()")) } }
        "byline" -> EdTip("اختر كاتب المقال من «التفاصيل».")
        else -> EdTip("عنوان البحث ووصفه ناقصان. أولّدهما لك من المحتوى؟", "ولّد SEO") { withEditor { v -> viewModel.generateSeo(v.js("text()")) } }
    }

    EdScreen(
        bottom = {
            if (!state.loading && state.loadError == null) {
                EdBot(count = missing.size, tip = tip)
                state.toolError?.let { EdErrorStrip(it) }
                state.saveError?.let { msg ->
                    EdErrorStrip(if (state.conflict) "$msg — تعديلك باقٍ على الشاشة؛ «أعد التحميل» من ⋯ يأخذ آخر نسخة." else msg)
                }
                val canDraft = state.savedStatus != AdminArticleStatus.Published
                EdBottomBar(
                    ready = "جاهز ${checks.count { it.ok }}/${checks.size}",
                    meta = if (state.saved) (if (isNew) "أُنشئ" else "✓ حُفظت التعديلات") else "${state.liveWords} كلمة",
                    secondaryTitle = if (canDraft) "مسودة" else null,
                    onSecondary = if (canDraft) ({ submit(AdminArticleStatus.Draft) }) else null,
                    primaryTitle = primaryTitle,
                    primaryLoading = state.saving,
                    primaryDisabled = state.title.isBlank(),
                    onPrimary = { submit(if (state.status == AdminArticleStatus.Scheduled) AdminArticleStatus.Scheduled else AdminArticleStatus.Published) },
                )
            }
        },
    ) {
        EdHeaderCard(
            title = title,
            status = if (state.loading) null else state.status.badge,
            tone = tone,
            savedText = if (state.saving) "جارٍ الحفظ…" else null,
            onBack = onBack,
            menu = { close ->
                DropdownMenuItem(
                    text = { Text("تدقيق لغوي") },
                    enabled = !state.loading && state.loadError == null && state.liveChars >= 20,
                    onClick = { close(); withEditor { v -> viewModel.proofread(v.js("html()")) } },
                )
                if (state.conflict) {
                    DropdownMenuItem(text = { Text("أعد التحميل (يضيع تعديلك)") }, onClick = { close(); viewModel.load() })
                }
                if (state.savedStatus == AdminArticleStatus.Published) {
                    DropdownMenuItem(text = { Text("إرجاع إلى المسودات") }, onClick = { close(); confirmUnpublish = true })
                }
                DropdownMenuItem(text = { Text("إغلاق بلا حفظ") }, onClick = { close(); onBack() })
            },
        )
        if (state.loading || state.loadError != null) {
            EditorialStatusView(state.loadError, loading = state.loading, onRetry = viewModel::load)
            return@EdScreen
        }

        EdReadinessCard(checks)

        // ── العنوان ──
        EdCard {
            EdFieldLabel(if (state.isOpinion) "عنوان المقال" else "العنوان الرئيسي", "${state.title.length}/200")
            EdTextArea(
                value = state.title,
                onValueChange = { v -> viewModel.edit { it.copy(title = v) } },
                placeholder = if (state.isOpinion) "اكتب عنوان المقال" else "اكتب عنوان الخبر",
                size = 21, bold = true, maxLines = 6,
            )
            if (!state.isOpinion) {
                EdHairline()
                EdFieldLabel("العنوان الفرعي", "${state.subtitle.length}/120")
                EdTextArea(
                    value = state.subtitle,
                    onValueChange = { v -> viewModel.edit { it.copy(subtitle = v) } },
                    placeholder = "اختياري",
                    maxLines = 4,
                )
            }
        }

        // ── الصورة ──
        EdCard(title = "الصورة البارزة") {
            val url = EditorialText.https(state.imageUrl)
            if (url != null) {
                Box(Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(RoundedCornerShape(16.dp))) {
                    AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxWidth().aspectRatio(16f / 9f))
                    Box(Modifier.align(Alignment.BottomStart).padding(10.dp)) {
                        EdPill(if (state.uploadingImage) "جارٍ الرفع…" else "تغيير الصورة", loading = state.uploadingImage) { pickFromDevice() }
                    }
                }
            } else {
                Column(
                    Modifier.fillMaxWidth().heightIn(min = 130.dp).clip(RoundedCornerShape(16.dp)).background(Ed.well())
                        .border(1.5.dp, Ed.line(), RoundedCornerShape(16.dp))
                        .clickable(enabled = !state.uploadingImage) { pickFromDevice() }
                        .padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
                ) {
                    if (state.uploadingImage) CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                    else Text("＋", color = Dash.blue, fontWeight = FontWeight.Bold)
                    Text(if (state.uploadingImage) "جارٍ الرفع…" else "أضف صورة بارزة", color = Ed.muted(), fontWeight = FontWeight.SemiBold)
                }
            }
            EdPillRow {
                EdPill(
                    if (state.generatingImage) "جارٍ التوليد… (~30 ثانية)" else "توليد صورة بالذكاء",
                    EdPillStyle.Soft, loading = state.generatingImage, icon = "✦",
                ) { withEditor { v -> viewModel.autoImage(v.js("html()")) } }
                EdPill("رفع من الجهاز", loading = state.uploadingImage) { pickFromDevice() }
                EdPill("رابط", icon = "🔗") { showImageUrl = !showImageUrl }
            }
            if (showImageUrl) {
                EdWellField(state.imageUrl, { v -> viewModel.edit { it.copy(imageUrl = v) } }, "https://", ltr = true)
            }
        }

        // ── المحتوى ──
        EdCard(title = "المحتوى", trailing = "${state.liveWords} كلمة") {
            EdGradientButton(
                if (state.editGenerating) "جارٍ التحرير والتوليد…" else "تحرير وتوليد شامل",
                loading = state.editGenerating,
                enabled = state.liveChars >= 100,
            ) { withEditor { v -> viewModel.editAndGenerate(v.js("html()")) } }
            EdPillRow {
                EdPill(
                    if (state.generatingAll) "جارٍ التوليد…" else "توليد ذكي شامل",
                    loading = state.generatingAll, enabled = state.liveChars >= 100,
                ) { withEditor { v -> viewModel.generateAll(v.js("html()")) } }
                EdPill(
                    if (state.proofreading) "جارٍ التدقيق…" else "تدقيق لغوي",
                    loading = state.proofreading, enabled = state.liveChars >= 20,
                ) { withEditor { v -> viewModel.proofread(v.js("html()")) } }
            }
            if (state.liveChars < 100) Text("اكتب المحتوى أولًا لتفعيل التوليد", fontSize = 12.sp, color = Ed.faint())
            Row(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Ed.well()).horizontalScroll(rememberScrollState()).padding(4.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                ToolButton("غامق") { webView?.evaluateJavascript("cmd('bold')", null) }
                ToolButton("مائل") { webView?.evaluateJavascript("cmd('italic')", null) }
                ToolButton("عنوان") { webView?.evaluateJavascript("block('h2')", null) }
                ToolButton("فقرة") { webView?.evaluateJavascript("block('p')", null) }
                ToolButton("اقتباس") { webView?.evaluateJavascript("block('blockquote')", null) }
                ToolButton("قائمة") { webView?.evaluateJavascript("cmd('insertUnorderedList')", null) }
                ToolButton("رابط") { linkDialog = true }
                ToolButton("تراجع") { webView?.evaluateJavascript("cmd('undo')", null) }
            }
            val seed = state.contentSeed
            val versionKey = state.loadKey
            Box(Modifier.fillMaxWidth().heightIn(min = 360.dp)) {
                androidx.compose.runtime.key(versionKey) {
                    AndroidView(
                        modifier = Modifier.fillMaxWidth().heightIn(min = 360.dp),
                        factory = { ctx ->
                            WebView(ctx).apply {
                                settings.javaScriptEnabled = true
                                settings.allowFileAccess = false
                                settings.allowContentAccess = false
                                webViewClient = object : WebViewClient() {
                                    // المتن لا يفتح روابط داخل المحرر.
                                    override fun shouldOverrideUrlLoading(view: WebView?, request: android.webkit.WebResourceRequest?): Boolean = true
                                }
                                val host = this
                                addJavascriptInterface(
                                    object {
                                        @android.webkit.JavascriptInterface
                                        fun onInput(chars: Int, words: Int) {
                                            host.post { viewModel.onLiveText(chars, words) }
                                        }
                                    },
                                    "SabqEd",
                                )
                                loadDataWithBaseURL("https://sabq.org/", editorPage(Json.encodeToString(String.serializer(), seed)), "text/html", "utf-8", null)
                                webView = this
                            }
                        },
                    )
                }
            }
        }

        // ── الموجز ──
        EdCard(
            title = "الموجز الذكي",
            trailingContent = {
                EdPill(if (state.aiSummary.isBlank()) "ولّد الموجز" else "أعد التوليد", EdPillStyle.Soft, loading = state.summarizing, icon = "✦") {
                    withEditor { v -> viewModel.summarize(v.js("text()")) }
                }
            },
        ) {
            EdTextArea(state.aiSummary, { v -> viewModel.edit { it.copy(aiSummary = v) } }, "ملخّص قصير للخبر يظهر للقارئ", minLines = 2, maxLines = 8)
        }

        // ── التفاصيل ──
        EdCard(title = "التفاصيل") {
            Column {
                EdSideRow("التصنيف") {
                    Box(Modifier.weight(1f)) {
                        Row {
                            EdRowValue(
                                state.categoryName ?: state.categories.firstOrNull { it.id == state.categoryId }?.name ?: "اختر تصنيفًا",
                                placeholder = state.categoryId == null,
                            ) { categoryOpen = true }
                        }
                        DropdownMenu(expanded = categoryOpen, onDismissRequest = { categoryOpen = false }) {
                            state.categories.forEach { c ->
                                DropdownMenuItem(
                                    text = { Text(if (c.id == state.categoryId) "✓ ${c.name}" else c.name) },
                                    onClick = { categoryOpen = false; viewModel.edit { it.copy(categoryId = c.id, categoryName = c.name) } },
                                )
                            }
                        }
                    }
                }
                if (state.isOpinion) {
                    EdSideRow("الكاتب", divider = false) {
                        EdRowValue(state.authorName ?: "اختر الكاتب", placeholder = state.authorName == null) {
                            if (isNew) authorPicker = true
                        }
                    }
                } else {
                    EdSideRow("نوع الخبر", divider = false) {
                        EdSegmented(
                            listOf("regular" to "عادي", "breaking" to "عاجل"),
                            if (state.isBreaking) "breaking" else "regular",
                            Modifier.weight(1f),
                        ) { id -> viewModel.edit { it.copy(isBreaking = id == "breaking") } }
                    }
                }
            }
        }

        // ── التوقيت ──
        EdCard(title = "التوقيت") {
            EdSegmented(
                listOf("now" to "فوري", "scheduled" to "مجدول"),
                if (state.status == AdminArticleStatus.Scheduled) "scheduled" else "now",
            ) { id ->
                if (id == "scheduled") {
                    pickDate = true
                } else if (state.status == AdminArticleStatus.Scheduled) {
                    viewModel.setStatus(if (state.savedStatus == AdminArticleStatus.Published) AdminArticleStatus.Published else AdminArticleStatus.Draft)
                }
            }
            state.scheduledAt?.let { at ->
                Row(
                    Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Dash.blueSoft()).padding(start = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("الموعد: " + EditorialText.dayTime(at), modifier = Modifier.weight(1f), fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = Dash.link())
                    TextButton(onClick = { pickDate = true }) { Text("غيّر") }
                    TextButton(onClick = {
                        viewModel.edit { it.copy(scheduledAt = null, clearSchedule = true, status = if (it.status == AdminArticleStatus.Scheduled) AdminArticleStatus.Draft else it.status) }
                    }) { Text("امسح", color = DashTone.Red.fg()) }
                }
            }
            Column {
                EdToggleRow("خبر مميّز", state.isFeatured) { v -> viewModel.edit { it.copy(isFeatured = v) } }
                EdToggleRow("قراءة من سبق", state.isReading) { v -> viewModel.edit { it.copy(isReading = v) } }
                EdToggleRow("إخفاء من الصفحة الرئيسية", state.hideFromHomepage, divider = false) { v -> viewModel.edit { it.copy(hideFromHomepage = v) } }
            }
        }

        // ── SEO ──
        EdCard(
            title = "SEO ومعاينة البحث",
            trailingContent = {
                EdPill(if (state.seoTitle.isBlank()) "ولّد" else "أعد التوليد", EdPillStyle.Soft, loading = state.generatingSeo, icon = "✦") {
                    withEditor { v -> viewModel.generateSeo(v.js("text()")) }
                }
            },
        ) {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Ed.well()).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Text("sabq.org › article", fontSize = 11.5.sp, color = Ed.faint())
                Text(
                    state.seoTitle.ifBlank { state.title }.ifBlank { "عنوان الخبر يظهر هنا" },
                    fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = Dash.link(), maxLines = 2,
                )
                Text(
                    state.seoDescription.ifBlank { state.aiSummary }.ifBlank { "وصف الخبر في نتائج البحث يظهر هنا." },
                    fontSize = 12.5.sp, color = Ed.muted(), maxLines = 3,
                )
            }
            EdFieldLabel("عنوان البحث", "${state.seoTitle.length}/70")
            EdWellField(state.seoTitle, { v -> viewModel.edit { it.copy(seoTitle = v) } }, "يظهر في نتائج جوجل")
            EdFieldLabel("وصف البحث", "${state.seoDescription.length}/160")
            EdWellField(state.seoDescription, { v -> viewModel.edit { it.copy(seoDescription = v) } }, "جملتان تشرحان الخبر للباحث", minLines = 2, maxLines = 5)
            EdFieldLabel("الكلمات المفتاحية")
            if (state.keywords.isNotEmpty()) {
                EdPillRow {
                    state.keywords.forEach { k -> EdPill("$k ✕", EdPillStyle.Soft) { viewModel.removeKeyword(k) } }
                }
            }
            EdWellField(keywordDraft, { keywordDraft = it }, "أضف كلمة", trailing = {
                TextButton(onClick = { viewModel.addKeyword(keywordDraft); keywordDraft = "" }) { Text("أضف", color = Dash.blue) }
            })
        }
    }

    DisposableEffect(Unit) { onDispose { webView = null } }

    state.proofIssues?.let { issues ->
        AlertDialog(
            onDismissRequest = viewModel::dismissProof,
            title = { Text(if (issues.isEmpty()) "لا أخطاء لغوية" else "اقتراحات التدقيق (${issues.size})") },
            text = {
                Column(Modifier.heightIn(max = 360.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (issues.isEmpty()) Text("النص سليم.")
                    issues.forEach { issue ->
                        Column {
                            Text(issue.original, color = DashTone.Red.fg(), textDecoration = androidx.compose.ui.text.style.TextDecoration.LineThrough)
                            Text(issue.suggestion, color = DashTone.Green.fg(), fontWeight = FontWeight.SemiBold)
                            issue.explanation?.takeIf { it.isNotBlank() }?.let { Text(it, fontSize = 12.sp, color = Ed.muted()) }
                        }
                    }
                }
            },
            confirmButton = {
                if (issues.isNotEmpty()) {
                    TextButton(onClick = { withEditor { v -> viewModel.applyProof(v.js("html()")) } }) { Text("طبّق الكل") }
                }
            },
            dismissButton = { TextButton(onClick = viewModel::dismissProof) { Text("إغلاق") } },
        )
    }

    if (confirmPublish) {
        AlertDialog(
            onDismissRequest = { confirmPublish = false },
            title = { Text("تأكيد النشر الآن") },
            text = { Text(if (state.isOpinion) "سيُنشر المقال فورًا. هل تريد المتابعة؟" else "سيُنشر الخبر فورًا. هل تريد المتابعة؟") },
            confirmButton = {
                TextButton(onClick = { confirmPublish = false; submit(AdminArticleStatus.Published, confirmed = true) }) { Text("تأكيد") }
            },
            dismissButton = { TextButton(onClick = { confirmPublish = false }) { Text("إلغاء") } },
        )
    }

    if (confirmUnpublish) {
        AlertDialog(
            onDismissRequest = { confirmUnpublish = false },
            title = { Text("إرجاع إلى المسودات؟") },
            text = { Text("يختفي من الموقع والتطبيق حتى يُنشر مرة أخرى.") },
            confirmButton = {
                TextButton(onClick = { confirmUnpublish = false; submit(AdminArticleStatus.Draft) }) { Text("إرجاع", color = DashTone.Red.fg()) }
            },
            dismissButton = { TextButton(onClick = { confirmUnpublish = false }) { Text("إلغاء") } },
        )
    }

    if (linkDialog) {
        var url by remember { mutableStateOf("https://") }
        AlertDialog(
            onDismissRequest = { linkDialog = false },
            title = { Text("رابط على النص المحدد") },
            text = { OutlinedTextField(value = url, onValueChange = { url = it }, singleLine = true) },
            confirmButton = {
                TextButton(onClick = {
                    linkDialog = false
                    val safe = url.trim().takeIf { it.startsWith("https://") || it.startsWith("http://") }
                    if (safe != null) webView?.evaluateJavascript("cmd('createLink', ${Json.encodeToString(String.serializer(), safe)})", null)
                }) { Text("أضف") }
            },
            dismissButton = { TextButton(onClick = { linkDialog = false }) { Text("إلغاء") } },
        )
    }

    if (authorPicker) {
        var query by remember { mutableStateOf("") }
        var results by remember { mutableStateOf<List<AdminUser>>(emptyList()) }
        androidx.compose.runtime.LaunchedEffect(query) {
            kotlinx.coroutines.delay(250)
            viewModel.searchAuthors(query) { results = it }
        }
        AlertDialog(
            onDismissRequest = { authorPicker = false },
            title = { Text("كاتب المقال") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(value = query, onValueChange = { query = it }, label = { Text("ابحث بالاسم") }, singleLine = true)
                    results.take(12).forEach { u ->
                        Text(
                            u.name,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 40.dp).clickable {
                                authorPicker = false
                                viewModel.edit { it.copy(authorId = u.id, authorName = u.name) }
                            }.padding(vertical = 8.dp),
                        )
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { authorPicker = false }) { Text("إغلاق") } },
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
        var tooEarly by remember { mutableStateOf(false) }
        AlertDialog(
            onDismissRequest = { pickedDate = null },
            title = { Text("وقت النشر (بتوقيت الرياض)") },
            text = {
                Column {
                    TimePicker(state = timeState)
                    if (tooEarly) Text("اختر وقتًا بعد الآن", style = SabqTheme.typography.meta.copy(color = EditorialWarning))
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    val at = date.atTime(timeState.hour, timeState.minute).atZone(riyadh).toInstant()
                    if (at.isBefore(Instant.now().plusSeconds(60))) {
                        tooEarly = true
                    } else {
                        pickedDate = null
                        viewModel.setSchedule(at)
                    }
                }) { Text("جدول") }
            },
            dismissButton = { TextButton(onClick = { pickedDate = null }) { Text("إلغاء") } },
        )
    }
}

@Composable
private fun ToolButton(label: String, onClick: () -> Unit) {
    Text(
        label,
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .clickable(onClick = onClick)
            .heightIn(min = 36.dp)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = Ed.body()),
    )
}

