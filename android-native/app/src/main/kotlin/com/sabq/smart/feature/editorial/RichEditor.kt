package com.sabq.smart.feature.editorial

import android.annotation.SuppressLint
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AddPhotoAlternate
import androidx.compose.material.icons.filled.FormatAlignCenter
import androidx.compose.material.icons.filled.FormatBold
import androidx.compose.material.icons.filled.FormatClear
import androidx.compose.material.icons.filled.FormatItalic
import androidx.compose.material.icons.filled.FormatListBulleted
import androidx.compose.material.icons.filled.FormatListNumbered
import androidx.compose.material.icons.filled.FormatQuote
import androidx.compose.material.icons.filled.FormatStrikethrough
import androidx.compose.material.icons.filled.FormatUnderlined
import androidx.compose.material.icons.filled.HorizontalRule
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.Redo
import androidx.compose.material.icons.filled.Undo
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.Json

/**
 * محرر النص المنسّق المشترك (مرآة iOS `SabqHTMLEditor` + `EdFormatBar`): contenteditable
 * في WebView، وشريط أدوات يلتف على سطرين ويُضيء الزر النشط عند المؤشر.
 * يستخدمه محرر المدير، وإرسال المراسل والكاتب، وإعادة الإرسال.
 */
@Stable
class EdRichEditorState {
    internal var webView: WebView? = null
    var active by mutableStateOf<Set<String>>(emptySet())
        internal set

    fun run(js: String) {
        webView?.evaluateJavascript(js, null)
    }

    fun cmd(command: String, value: String? = null) {
        val v = value?.let { Json.encodeToString(String.serializer(), it) } ?: "null"
        run("cmd('$command',$v)")
    }

    fun block(tag: String) = run("block('$tag')")

    fun link(url: String) = run("link(${Json.encodeToString(String.serializer(), url)})")

    fun image(url: String) = cmd("insertImage", url)

    /** HTML الحي من المحرر. */
    suspend fun html(): String = eval("html()")

    /** النص بلا وسوم. */
    suspend fun text(): String = eval("text()")

    private suspend fun eval(expr: String): String {
        val view = webView ?: return ""
        return suspendCancellableCoroutine { cont ->
            view.evaluateJavascript(expr) { raw ->
                val value = runCatching { Json.decodeFromString(String.serializer(), raw ?: "\"\"") }.getOrDefault("")
                if (cont.isActive) cont.resume(value)
            }
        }
    }
}

@Composable
fun rememberEdRichEditorState(): EdRichEditorState = remember { EdRichEditorState() }

internal fun edRichEditorPage(seedJson: String, placeholder: String): String {
    val ph = placeholder.replace("'", "").replace("\\", "")
    return """
<!doctype html><html dir="rtl"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{margin:0;padding:6px 4px;font-family:sans-serif;font-size:16px;line-height:1.9;color:#1B2B3A;background:transparent}
#ed{min-height:300px;outline:none}#ed:empty:before{content:'$ph';color:#A6B3C2}
#ed p{margin:0 0 .9em}#ed h2{font-size:21px;margin:.6em 0 .3em}#ed h3{font-size:19px;margin:.6em 0 .3em}
#ed ul,#ed ol{padding-right:22px}#ed a{color:#0B6FA8}
#ed hr{border:0;border-top:1px solid #E1E8F0;margin:1em 0}
blockquote{border-right:3px solid #1E9BE6;margin:.6em 0;padding-right:12px;color:#55667A}img{max-width:100%;height:auto;border-radius:12px}
</style></head><body><div id="ed" contenteditable="true"></div>
<script>
var ed=document.getElementById('ed');ed.innerHTML=$seedJson;
try{document.execCommand('defaultParagraphSeparator',false,'p');}catch(e){}
function cmd(c,v){ed.focus();document.execCommand(c,false,v||null);report();state();}
function block(t){ed.focus();document.execCommand('formatBlock',false,'<'+t+'>');report();state();}
function link(u){ed.focus();var s=window.getSelection();if(s&&s.toString().length){document.execCommand('createLink',false,u);}else{document.execCommand('insertHTML',false,'<a href="'+u.replace(/"/g,'&quot;')+'">'+u.replace(/</g,'&lt;')+'</a>');}report();}
function html(){return ed.innerHTML;}
function text(){return ed.innerText;}
function report(){if(window.SabqEd){var t=(ed.innerText||'').trim();SabqEd.onInput(ed.innerHTML.length,t?t.split(/\s+/).length:0,ed.innerHTML);}}
function state(){if(!window.SabqEd)return;var on=[];['bold','italic','underline','strikeThrough','insertUnorderedList','insertOrderedList','justifyCenter'].forEach(function(c){try{if(document.queryCommandState(c))on.push(c);}catch(e){}});
try{var b=String(document.queryCommandValue('formatBlock')||'').toLowerCase();if(b)on.push('block:'+b);}catch(e){}
var n=window.getSelection()&&window.getSelection().anchorNode;while(n&&n!==ed){if(n.nodeName==='A'){on.push('link');break;}n=n.parentNode;}
SabqEd.onState(on.join(','));}
ed.addEventListener('input',function(){report();state();});document.addEventListener('selectionchange',state);
ed.addEventListener('paste',function(e){var t=(e.clipboardData||window.clipboardData).getData('text/plain');if(!t)return;e.preventDefault();
var esc=function(s){return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');};
var parts=t.split(/\n\s*\n/).map(function(p){return p.trim();}).filter(Boolean);
var h=parts.length>1?parts.map(function(p){return '<p>'+esc(p).replace(/\n/g,'<br>')+'</p>';}).join(''):esc(t).replace(/\n/g,'<br>');
document.execCommand('insertHTML',false,h);report();});
setTimeout(report,0);
</script></body></html>
""".trimIndent()
}

/**
 * سطح التحرير. [loadKey] يعيد بناء الـ WebView عند استبدال المحتوى من الخارج
 * (توليد ذكي، تحميل نسخة أحدث). [onInput] يصل بعدد الأحرف والكلمات والـ HTML الحي.
 */
@SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
@Composable
fun EdRichEditor(
    state: EdRichEditorState,
    seed: String,
    placeholder: String,
    modifier: Modifier = Modifier,
    loadKey: Any = Unit,
    height: Dp = 380.dp,
    onInput: (chars: Int, words: Int, html: String) -> Unit = { _, _, _ -> },
) {
    val latestOnInput by rememberUpdatedState(onInput)
    Box(modifier.fillMaxWidth().height(height)) {
        key(loadKey) {
            AndroidView(
                modifier = Modifier.fillMaxWidth().height(height),
                factory = { ctx ->
                    WebView(ctx).apply {
                        settings.javaScriptEnabled = true
                        settings.allowFileAccess = false
                        settings.allowContentAccess = false
                        setBackgroundColor(android.graphics.Color.TRANSPARENT)
                        webViewClient = object : WebViewClient() {
                            // المتن لا يفتح روابط داخل المحرر.
                            override fun shouldOverrideUrlLoading(view: WebView?, request: android.webkit.WebResourceRequest?): Boolean = true
                        }
                        val host = this
                        addJavascriptInterface(
                            object {
                                @JavascriptInterface
                                fun onInput(chars: Int, words: Int, html: String) {
                                    host.post { latestOnInput(chars, words, html) }
                                }

                                @JavascriptInterface
                                fun onState(csv: String) {
                                    val set = csv.split(',').filter { it.isNotBlank() }.toSet()
                                    host.post { if (state.active != set) state.active = set }
                                }
                            },
                            "SabqEd",
                        )
                        loadDataWithBaseURL(
                            "https://sabq.org/",
                            edRichEditorPage(Json.encodeToString(String.serializer(), seed), placeholder),
                            "text/html", "utf-8", null,
                        )
                        state.webView = this
                    }
                },
            )
        }
    }
}

/** شريط التنسيق: نفس أدوات iOS، يلتف بدل التمرير الأفقي. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun EdFormatBar(state: EdRichEditorState, onLink: () -> Unit, onImage: (() -> Unit)? = null) {
    val on = state.active
    FlowRow(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(Ed.well()).padding(6.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Tool(Icons.Filled.Undo, "تراجع") { state.cmd("undo") }
        Tool(Icons.Filled.Redo, "إعادة") { state.cmd("redo") }
        Sep()
        Tool(Icons.Filled.FormatBold, "عريض", "bold" in on) { state.cmd("bold") }
        Tool(Icons.Filled.FormatItalic, "مائل", "italic" in on) { state.cmd("italic") }
        Tool(Icons.Filled.FormatUnderlined, "تسطير", "underline" in on) { state.cmd("underline") }
        Tool(Icons.Filled.FormatStrikethrough, "شطب", "strikeThrough" in on) { state.cmd("strikeThrough") }
        Sep()
        TextTool("H2", "عنوان فرعي", "block:h2" in on) { state.block("h2") }
        TextTool("H3", "عنوان صغير", "block:h3" in on) { state.block("h3") }
        TextTool("ف", "فقرة عادية", "block:p" in on) { state.block("p") }
        Sep()
        Tool(Icons.Filled.FormatListBulleted, "قائمة نقطية", "insertUnorderedList" in on) { state.cmd("insertUnorderedList") }
        Tool(Icons.Filled.FormatListNumbered, "قائمة مرقمة", "insertOrderedList" in on) { state.cmd("insertOrderedList") }
        Tool(Icons.Filled.FormatQuote, "اقتباس", "block:blockquote" in on) { state.block("blockquote") }
        Sep()
        // على رابط قائم: اللمسة تزيله، وإلا تفتح إدخال الرابط.
        Tool(Icons.Filled.Link, "رابط", "link" in on) { if ("link" in on) state.cmd("unlink") else onLink() }
        Tool(Icons.Filled.FormatAlignCenter, "توسيط", "justifyCenter" in on) {
            state.cmd(if ("justifyCenter" in on) "justifyRight" else "justifyCenter")
        }
        Tool(Icons.Filled.HorizontalRule, "فاصل") { state.cmd("insertHorizontalRule") }
        if (onImage != null) Tool(Icons.Filled.AddPhotoAlternate, "صورة داخل النص", onClick = onImage)
        Tool(Icons.Filled.FormatClear, "مسح التنسيق") { state.cmd("removeFormat"); state.block("p") }
    }
}

@Composable
private fun Sep() {
    Box(Modifier.padding(vertical = 9.dp).width(1.dp).height(22.dp).background(Ed.line()))
}

@Composable
private fun Tool(icon: ImageVector, label: String, active: Boolean = false, onClick: () -> Unit) {
    Box(
        Modifier
            .size(40.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (active) Dash.blue else Color.Transparent)
            .clickable(onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, contentDescription = null, tint = if (active) Color.White else Ed.ink(), modifier = Modifier.size(20.dp))
    }
}

@Composable
private fun TextTool(text: String, label: String, active: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .size(40.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(if (active) Dash.blue else Color.Transparent)
            .clickable(onClick = onClick)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Text(text, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = if (active) Color.White else Ed.ink())
    }
}

/** النص بلا وسوم (للعد والتحقق من الطول). */
internal fun edPlain(html: String): String =
    html.replace(Regex("<[^>]+>"), " ").replace("&nbsp;", " ").replace(Regex("\\s+"), " ").trim()

/** يغلّف سطرًا بلا وسم كتلة بفقرة حتى لا يهرّب الخادم وسوم العريض والرابط كنص. */
internal fun edForSubmit(html: String): String {
    val t = html.trim()
    if (t.isEmpty()) return ""
    return if (Regex("<(p|h[1-6]|ul|ol|blockquote|div)\\b", RegexOption.IGNORE_CASE).containsMatchIn(t)) t else "<p>$t</p>"
}

/** نص عادي (فقرات بسطر فارغ) إلى HTML للمحرر. */
internal fun edFromPlain(text: String): String {
    val t = text.trim()
    if (t.isEmpty()) return ""
    if (Regex("<(p|h[1-6]|ul|ol|blockquote|div)\\b", RegexOption.IGNORE_CASE).containsMatchIn(t)) return t
    fun esc(s: String) = s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return t.split(Regex("\n\\s*\n")).map { it.trim() }.filter { it.isNotEmpty() }
        .joinToString("") { "<p>${esc(it).replace("\n", "<br>")}</p>" }
}
