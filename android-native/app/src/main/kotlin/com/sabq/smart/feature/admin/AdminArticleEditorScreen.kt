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
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.ui.viewinterop.AndroidView
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import coil.compose.AsyncImage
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
                    .onSuccess { env -> _state.update { it.copy(saving = false, saved = true, version = env.article?.updatedAt ?: it.version, clearSchedule = false, contentSeed = html) } }
                    .onFailure { e ->
                        val err = e.editorialError()
                        _state.update { it.copy(saving = false, saveError = err.message, conflict = err is EditorialError.Conflict) }
                    }
            }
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
body{margin:0;padding:12px;font-family:sans-serif;font-size:17px;line-height:1.8;color:#1B2B3A;background:#fff}
#ed{min-height:320px;outline:none}#ed:empty:before{content:'اكتب متن الخبر هنا';color:#8E9EAE}
blockquote{border-right:3px solid #096EBD;margin:0;padding-right:12px;color:#55667A}img{max-width:100%;height:auto}
</style></head><body><div id="ed" contenteditable="true"></div>
<script>
var ed=document.getElementById('ed');ed.innerHTML=$seedJson;
function cmd(c,v){ed.focus();document.execCommand(c,false,v||null);}
function block(t){ed.focus();document.execCommand('formatBlock',false,t);}
function html(){return ed.innerHTML;}
function text(){return ed.innerText;}
</script></body></html>
""".trimIndent()

private suspend fun WebView.js(expr: String): String = suspendCancellableCoroutine { cont ->
    evaluateJavascript(expr) { raw ->
        val value = runCatching { Json.decodeFromString(String.serializer(), raw ?: "\"\"") }.getOrDefault("")
        if (cont.isActive) cont.resume(value)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun AdminArticleEditorScreen(
    onBack: () -> Unit,
    viewModel: AdminArticleEditorViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val colors = SabqTheme.colors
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
    var statusOpen by remember { mutableStateOf(false) }
    var authorPicker by remember { mutableStateOf(false) }
    var keywordDraft by remember { mutableStateOf("") }
    var linkDialog by remember { mutableStateOf(false) }
    val imagePicker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> viewModel.pickImage(uri) }

    androidx.compose.runtime.LaunchedEffect(state.created) { if (state.created) onBack() }

    val title = when {
        viewModel.articleId == null && state.isOpinion -> "مقال رأي جديد"
        viewModel.articleId == null -> "خبر جديد"
        else -> "تحرير"
    }

    SabqDetailScaffold(
        title = title,
        onBack = onBack,
        trailing = {
            if (!state.loading && state.loadError == null) {
                if (state.saving) {
                    CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(22.dp))
                } else {
                    TextButton(onClick = { withEditor { v -> viewModel.save(v.js("html()")) } }) {
                        Text("حفظ", fontWeight = FontWeight.SemiBold)
                    }
                }
            }
        },
    ) {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            if (state.loading || state.loadError != null) {
                EditorialStatusView(state.loadError, loading = state.loading, onRetry = viewModel::load)
                return@Column
            }
            state.saveError?.let { message ->
                EditorialSurface {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(message, style = SabqTheme.typography.meta.copy(color = EditorialWarning))
                        if (state.conflict) {
                            Text(
                                "تعديلك باقٍ على الشاشة. أعد التحميل لتأخذ آخر نسخة (يضيع تعديلك).",
                                style = SabqTheme.typography.metaSmall.copy(color = colors.secondaryInk),
                            )
                            TextButton(onClick = viewModel::load) { Text("أعد التحميل") }
                        }
                    }
                }
            }
            if (state.saved) {
                Text(
                    if (viewModel.articleId == null) "أُنشئ. تجده في القائمة." else "حُفظت التعديلات.",
                    style = SabqTheme.typography.meta.copy(color = com.sabq.smart.feature.editorial.EditorialSuccess),
                )
            }

            Field("العنوان") {
                OutlinedTextField(value = state.title, onValueChange = { v -> viewModel.edit { it.copy(title = v) } }, modifier = Modifier.fillMaxWidth(), maxLines = 4)
            }
            if (!state.isOpinion) {
                Field("العنوان الفرعي") {
                    OutlinedTextField(value = state.subtitle, onValueChange = { v -> viewModel.edit { it.copy(subtitle = v) } }, modifier = Modifier.fillMaxWidth(), maxLines = 3)
                }
            } else if (viewModel.articleId == null) {
                Field("الكاتب") {
                    Text(
                        state.authorName ?: "اختر كاتب المقال",
                        modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp).clickable { authorPicker = true }.padding(vertical = 10.dp),
                        style = SabqTheme.typography.cardTitle.copy(color = if (state.authorName == null) colors.brandBlue else colors.ink),
                    )
                }
            }

            Field("الصورة الرئيسية") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    EditorialText.https(state.imageUrl)?.let { url ->
                        AsyncImage(
                            model = url,
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.fillMaxWidth().height(190.dp).clip(RoundedCornerShape(10.dp)),
                        )
                    }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(
                            enabled = !state.uploadingImage,
                            onClick = { imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                        ) { Text(if (state.imageUrl.isBlank()) "＋ أضف صورة" else "غيّر الصورة") }
                        if (state.uploadingImage) CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
                    }
                }
            }

            Field("المتن") {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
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
                    Box(Modifier.fillMaxWidth().heightIn(min = 340.dp).clip(RoundedCornerShape(10.dp)).border(1.dp, colors.outline, RoundedCornerShape(10.dp))) {
                        androidx.compose.runtime.key(versionKey) {
                            AndroidView(
                                modifier = Modifier.fillMaxWidth().heightIn(min = 340.dp),
                                factory = { ctx ->
                                    WebView(ctx).apply {
                                        settings.javaScriptEnabled = true
                                        settings.allowFileAccess = false
                                        settings.allowContentAccess = false
                                        webViewClient = object : WebViewClient() {
                                            // المتن لا يفتح روابط داخل المحرر.
                                            override fun shouldOverrideUrlLoading(view: WebView?, request: android.webkit.WebResourceRequest?): Boolean = true
                                        }
                                        loadDataWithBaseURL("https://sabq.org/", editorPage(Json.encodeToString(String.serializer(), seed)), "text/html", "utf-8", null)
                                        webView = this
                                    }
                                },
                            )
                        }
                    }
                }
            }

            Field("الموجز") {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(value = state.aiSummary, onValueChange = { v -> viewModel.edit { it.copy(aiSummary = v) } }, modifier = Modifier.fillMaxWidth(), maxLines = 6)
                    ToolAction("ولّد الموجز", state.summarizing) { withEditor { v -> viewModel.summarize(v.js("text()")) } }
                }
            }

            Field("القسم") {
                Box {
                    Text(
                        state.categoryName ?: state.categories.firstOrNull { it.id == state.categoryId }?.name ?: "اختر القسم",
                        modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp).clickable { categoryOpen = true }.padding(vertical = 10.dp),
                        style = SabqTheme.typography.cardTitle.copy(color = if (state.categoryId == null) colors.brandBlue else colors.ink),
                    )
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

            Field("الحالة") {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box {
                        Text(
                            state.status.badge,
                            modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp).clickable { statusOpen = true }.padding(vertical = 10.dp),
                            style = SabqTheme.typography.cardTitle.copy(color = colors.ink),
                        )
                        DropdownMenu(expanded = statusOpen, onDismissRequest = { statusOpen = false }) {
                            listOf(AdminArticleStatus.Draft, AdminArticleStatus.Published, AdminArticleStatus.Scheduled).forEach { option ->
                                DropdownMenuItem(
                                    text = { Text(option.badge) },
                                    onClick = {
                                        statusOpen = false
                                        if (option == AdminArticleStatus.Scheduled) pickDate = true else viewModel.setStatus(option)
                                    },
                                )
                            }
                        }
                    }
                    state.scheduledAt?.let { at ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("الموعد: " + EditorialText.dayTime(at), modifier = Modifier.weight(1f), style = SabqTheme.typography.meta.copy(color = colors.secondaryInk))
                            TextButton(onClick = { pickDate = true }) { Text("غيّر") }
                            TextButton(onClick = { viewModel.edit { it.copy(scheduledAt = null, clearSchedule = true, status = if (it.status == AdminArticleStatus.Scheduled) AdminArticleStatus.Draft else it.status) } }) { Text("امسح") }
                        }
                    }
                }
            }

            EditorialSurface {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (!state.isOpinion) Toggle("عاجل", state.isBreaking) { v -> viewModel.edit { it.copy(isBreaking = v) } }
                    Toggle("مميز", state.isFeatured) { v -> viewModel.edit { it.copy(isFeatured = v) } }
                    Toggle("قراءة من سبق", state.isReading) { v -> viewModel.edit { it.copy(isReading = v) } }
                    Toggle("إخفاء من الرئيسية", state.hideFromHomepage) { v -> viewModel.edit { it.copy(hideFromHomepage = v) } }
                }
            }

            Field("SEO") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = state.seoTitle, onValueChange = { v -> viewModel.edit { it.copy(seoTitle = v) } }, label = { Text("عنوان SEO") }, modifier = Modifier.fillMaxWidth(), maxLines = 2)
                    OutlinedTextField(value = state.seoDescription, onValueChange = { v -> viewModel.edit { it.copy(seoDescription = v) } }, label = { Text("وصف SEO") }, modifier = Modifier.fillMaxWidth(), maxLines = 4)
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        state.keywords.forEach { k ->
                            Text(
                                "$k ✕",
                                modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(colors.paleFill).clickable { viewModel.removeKeyword(k) }.padding(horizontal = 10.dp, vertical = 6.dp),
                                style = SabqTheme.typography.meta.copy(color = colors.ink),
                            )
                        }
                    }
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(value = keywordDraft, onValueChange = { keywordDraft = it }, label = { Text("كلمة مفتاحية") }, modifier = Modifier.weight(1f), singleLine = true)
                        TextButton(onClick = { viewModel.addKeyword(keywordDraft); keywordDraft = "" }) { Text("أضف") }
                    }
                    ToolAction("ولّد SEO والكلمات", state.generatingSeo) { withEditor { v -> viewModel.generateSeo(v.js("text()")) } }
                }
            }
            state.toolError?.let { Text(it, style = SabqTheme.typography.meta.copy(color = EditorialWarning)) }

            Button(
                onClick = { withEditor { v -> viewModel.save(v.js("html()")) } },
                enabled = !state.saving,
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) { Text(if (state.saving) "جارٍ الحفظ…" else "حفظ") }
        }
    }

    DisposableEffect(Unit) { onDispose { webView = null } }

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
private fun Field(label: String, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.secondaryInk))
        content()
    }
}

@Composable
private fun ToolButton(label: String, onClick: () -> Unit) {
    Text(
        label,
        modifier = Modifier
            .clip(RoundedCornerShape(8.dp))
            .background(SabqTheme.colors.paleFill)
            .clickable(onClick = onClick)
            .heightIn(min = 36.dp)
            .padding(horizontal = 12.dp, vertical = 8.dp),
        style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink),
    )
}

@Composable
private fun ToolAction(label: String, loading: Boolean, onClick: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        TextButton(enabled = !loading, onClick = onClick) { Text("✦ $label") }
        if (loading) CircularProgressIndicator(strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
    }
}

@Composable
private fun Toggle(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label, modifier = Modifier.weight(1f), style = SabqTheme.typography.cardTitle.copy(color = SabqTheme.colors.ink))
        Switch(checked = checked, onCheckedChange = onChange)
    }
}
