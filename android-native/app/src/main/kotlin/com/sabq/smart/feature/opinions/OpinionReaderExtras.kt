package com.sabq.smart.feature.opinions

import android.content.Context
import android.content.Intent
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.FormatQuote
import androidx.compose.material.icons.filled.IosShare
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.FileProvider
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.sabq.smart.ui.theme.SabqTheme
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import java.io.File
import java.net.URL
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import retrofit2.HttpException
import retrofit2.Retrofit
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST
import retrofit2.http.PUT
import retrofit2.http.Path

// «جملة المقال» وبطاقتها و«أوافق / لا أوافق» أسفل مقال الرأي — نظير iOS
// OpinionReaderExtrasSection (#2280). الخادم: server/routes/mobileOpinionExtras.ts.

@Serializable
data class ApiOpinionAgreeState(
    val pollId: String = "",
    val agree: Int = 0,
    val disagree: Int = 0,
    val agreePct: Int = 0,
    val disagreePct: Int = 0,
    val total: Int = 0,
    /** "agree" | "disagree" | null */
    val userChoice: String? = null,
) {
    val hasVoted: Boolean get() = userChoice != null
}

@Serializable
data class ApiOpinionExtras(
    val articleId: String = "",
    val pullQuote: String? = null,
    val agreeVoteEnabled: Boolean = false,
    val agree: ApiOpinionAgreeState? = null,
    val quoteCardUrl: String? = null,
)

@Serializable
data class OpinionVoteBody(val choice: String)

@Serializable
data class OpinionVoteResponse(val agree: ApiOpinionAgreeState)

interface OpinionExtrasApi {
    @GET("api/v1/opinion-extras/{id}")
    suspend fun extras(@Path("id") id: String, @Header("X-Session-Id") voter: String): ApiOpinionExtras

    @POST("api/v1/opinion-extras/{id}/vote")
    suspend fun vote(
        @Path("id") id: String,
        @Header("X-Session-Id") voter: String,
        @Body body: OpinionVoteBody,
    ): OpinionVoteResponse

    /** حفظ «جملة المقال» + التصويت — لكاتب المقال أو التحرير (Bearer من NetworkModule). */
    @PUT("api/v1/opinion-extras/{id}")
    suspend fun save(
        @Path("id") id: String,
        @Body body: kotlinx.serialization.json.JsonObject,
    ): kotlinx.serialization.json.JsonElement
}

@Module
@InstallIn(SingletonComponent::class)
object OpinionExtrasModule {
    @Provides
    @Singleton
    fun provideOpinionExtrasApi(retrofit: Retrofit): OpinionExtrasApi = retrofit.create(OpinionExtrasApi::class.java)
}

/** معرّف ثابت للجهاز في X-Session-Id لتصويت القارئ غير المسجّل؛ لا يحمل بيانات شخصية. */
@Singleton
class OpinionVoterIdentity @Inject constructor(@ApplicationContext private val context: Context) {
    val current: String by lazy {
        val prefs = context.getSharedPreferences("opinion_voter", Context.MODE_PRIVATE)
        prefs.getString("voter", null)?.takeIf { it.isNotBlank() } ?: ("android-" + UUID.randomUUID().toString()).also {
            prefs.edit().putString("voter", it).apply()
        }
    }
}

data class OpinionExtrasState(
    val extras: ApiOpinionExtras? = null,
    val agree: ApiOpinionAgreeState? = null,
    val voting: Boolean = false,
    val voteError: String? = null,
)

@HiltViewModel
class OpinionExtrasViewModel @Inject constructor(
    private val api: OpinionExtrasApi,
    private val voter: OpinionVoterIdentity,
) : ViewModel() {
    private val _state = MutableStateFlow(OpinionExtrasState())
    val state: StateFlow<OpinionExtrasState> = _state.asStateFlow()
    private var loadedId: String? = null

    fun load(articleId: String) {
        if (loadedId == articleId) return
        loadedId = articleId
        viewModelScope.launch {
            runCatching { api.extras(articleId, voter.current) }
                .onSuccess { _state.value = OpinionExtrasState(extras = it, agree = if (it.agreeVoteEnabled) it.agree else null) }
                // إضافة لا تمنع القراءة: أي فشل يخفي القسم بلا رسالة.
                .onFailure { _state.value = OpinionExtrasState() }
        }
    }

    fun vote(articleId: String, agree: Boolean) {
        if (_state.value.voting) return
        _state.value = _state.value.copy(voting = true, voteError = null)
        viewModelScope.launch {
            runCatching { api.vote(articleId, voter.current, OpinionVoteBody(if (agree) "agree" else "disagree")) }
                .onSuccess { r -> _state.value = _state.value.copy(agree = r.agree, voting = false) }
                .onFailure { e ->
                    val msg = if ((e as? HttpException)?.code() == 429) "محاولات كثيرة، حاول بعد قليل." else "تعذر تسجيل صوتك، حاول مرة أخرى."
                    _state.value = _state.value.copy(voting = false, voteError = msg)
                }
        }
    }
}

@Composable
fun OpinionReaderExtrasSection(
    articleId: String,
    articleTitle: String,
    articleUrl: String?,
    modifier: Modifier = Modifier,
    viewModel: OpinionExtrasViewModel = hiltViewModel(key = "opinion-extras-$articleId"),
) {
    LaunchedEffect(articleId) { viewModel.load(articleId) }
    val state by viewModel.state.collectAsStateWithLifecycle()
    val quote = state.extras?.pullQuote?.takeIf { it.isNotBlank() }
    val agree = state.agree
    if (quote == null && agree == null) return

    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (quote != null) PullQuoteBlock(quote, state.extras?.quoteCardUrl, articleTitle, articleUrl)
        if (agree != null) AgreeBlock(agree, state.voting, state.voteError) { viewModel.vote(articleId, it) }
    }
}

@Composable
private fun PullQuoteBlock(quote: String, cardUrl: String?, title: String, articleUrl: String?) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var sharing by remember { mutableStateOf(false) }
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(SabqTheme.colors.paleFill).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // علامة الاقتباس الافتتاحية بالاتجاه العربي.
        Icon(
            Icons.Filled.FormatQuote,
            contentDescription = null,
            tint = SabqTheme.colors.brandSky,
            modifier = Modifier.size(28.dp).graphicsLayer { scaleX = -1f; scaleY = -1f },
        )
        Text(quote, fontSize = 20.sp, lineHeight = 31.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
        if (cardUrl != null) {
            Row(
                Modifier.heightIn(min = 44.dp).clip(CircleShape).background(SabqTheme.colors.surface)
                    .clickable(enabled = !sharing, role = Role.Button) {
                        sharing = true
                        scope.launch {
                            shareCard(context, cardUrl, title, articleUrl)
                            sharing = false
                        }
                    }
                    .padding(horizontal = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (sharing) {
                    CircularProgressIndicator(Modifier.size(14.dp), strokeWidth = 2.dp, color = SabqTheme.colors.primaryEnd)
                } else {
                    Icon(Icons.Filled.IosShare, null, tint = SabqTheme.colors.primaryEnd, modifier = Modifier.size(16.dp))
                }
                Text("شارك البطاقة", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd)
            }
        }
    }
}

private suspend fun shareCard(context: Context, cardUrl: String, title: String, articleUrl: String?) {
    val file = withContext(Dispatchers.IO) {
        runCatching {
            val dir = File(context.cacheDir, "gc-shares").apply { mkdirs() }
            File(dir, "opinion-quote.png").also { f -> URL(cardUrl).openStream().use { input -> f.outputStream().use { input.copyTo(it) } } }
        }.getOrNull()
    }
    val text = listOfNotNull(title, articleUrl).joinToString("\n")
    val intent = Intent(Intent.ACTION_SEND).apply {
        if (file != null) {
            type = "image/png"
            putExtra(Intent.EXTRA_STREAM, FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file))
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } else {
            type = "text/plain"
        }
        putExtra(Intent.EXTRA_TEXT, text)
    }
    runCatching { context.startActivity(Intent.createChooser(intent, "مشاركة")) }
}

@Composable
private fun AgreeBlock(state: ApiOpinionAgreeState, voting: Boolean, error: String?, onVote: (Boolean) -> Unit) {
    val shape = RoundedCornerShape(20.dp)
    Column(
        Modifier.fillMaxWidth().border(1.dp, SabqTheme.colors.separator, shape).padding(16.dp).animateContentSize(),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text("هل توافق الكاتب؟", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
        if (state.hasVoted) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ResultRow("أوافق", state.agreePct, state.userChoice == "agree", SabqTheme.colors.primaryEnd)
                ResultRow("لا أوافق", state.disagreePct, state.userChoice == "disagree", SabqTheme.colors.tertiaryInk)
                Text("%,d صوتًا".format(java.util.Locale.US, state.total), fontSize = 12.sp, color = SabqTheme.colors.secondaryInk)
            }
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                VoteButton("أوافق", filled = true, enabled = !voting, modifier = Modifier.weight(1f)) { onVote(true) }
                VoteButton("لا أوافق", filled = false, enabled = !voting, modifier = Modifier.weight(1f)) { onVote(false) }
            }
        }
        if (error != null) Text(error, fontSize = 12.sp, color = SabqTheme.colors.coral)
    }
}

@Composable
private fun VoteButton(title: String, filled: Boolean, enabled: Boolean, modifier: Modifier, onClick: () -> Unit) {
    Box(
        modifier.height(48.dp).clip(CircleShape)
            .background(if (filled) SabqTheme.colors.primaryEnd else SabqTheme.colors.surface)
            .then(if (filled) Modifier else Modifier.border(1.dp, SabqTheme.colors.outline, CircleShape))
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .graphicsLayer { alpha = if (enabled) 1f else 0.6f },
        contentAlignment = Alignment.Center,
    ) {
        Text(title, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = if (filled) Color.White else SabqTheme.colors.ink)
    }
}

@Composable
private fun ResultRow(label: String, pct: Int, mine: Boolean, tint: Color) {
    val p = pct.coerceIn(0, 100)
    Column(
        Modifier.clearAndSetSemantics { contentDescription = "$label $p بالمئة" + if (mine) "، صوتك" else "" },
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(if (mine) "$label · صوتك" else label, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, modifier = Modifier.weight(1f))
            Text("$p%", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.secondaryInk)
        }
        Box(Modifier.fillMaxWidth().height(8.dp).clip(CircleShape).background(SabqTheme.colors.chipFill)) {
            if (p > 0) Box(Modifier.fillMaxWidth(p / 100f).height(8.dp).clip(CircleShape).background(tint))
        }
    }
}
