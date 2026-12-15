package com.sabq.smart.feature.opinions

import com.sabq.smart.data.Article
import com.sabq.smart.data.api.ApiArticle
import com.sabq.smart.data.toDomain
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import retrofit2.Retrofit
import retrofit2.http.GET

// صفحة الرأي العادلة (GET /api/opinion-front) — نظير iOS OpinionFrontModels.swift
// ونفس بيانات الويب (#2256). العناصر كائنات مقال عادية فنفكّها بـ ApiArticle.

@Serializable
data class ApiOpinionFrontDay(
    val key: String = "",
    val count: Int = 0,
    val isToday: Boolean = false,
    val isFuture: Boolean = false,
)

@Serializable
data class ApiOpinionFrontWriter(
    val id: String = "",
    val name: String = "",
    val profileImageUrl: String? = null,
    val bio: String? = null,
    val gender: String? = null,
    val articleCount: Int = 0,
)

@Serializable
data class ApiOpinionFrontSpotlight(
    val writer: ApiOpinionFrontWriter,
    val article: JsonObject? = null,
)

@Serializable
data class ApiOpinionFrontRoster(
    val total: Int = 0,
    val writers: List<ApiOpinionFrontWriter> = emptyList(),
)

@Serializable
data class ApiOpinionFront(
    val today: String = "",
    val days: List<ApiOpinionFrontDay> = emptyList(),
    val latestDay: String? = null,
    val articlesByDay: Map<String, List<JsonObject>> = emptyMap(),
    val hot: List<JsonObject> = emptyList(),
    val spotlight: ApiOpinionFrontSpotlight? = null,
    val roster: ApiOpinionFrontRoster? = null,
)

interface OpinionFrontApi {
    @GET("api/opinion-front")
    suspend fun front(): ApiOpinionFront
}

@Module
@InstallIn(SingletonComponent::class)
object OpinionFrontModule {
    @Provides
    @Singleton
    fun provideOpinionFrontApi(retrofit: Retrofit): OpinionFrontApi = retrofit.create(OpinionFrontApi::class.java)
}

/** مقال في صفحة الرأي مع دقائق القراءة ونبذة الكاتب (لصفته تحت اسمه). */
data class OpinionFrontArticle(
    val article: Article,
    val readMinutes: Int,
    val authorBio: String?,
)

data class OpinionFront(
    val today: String,
    val days: List<ApiOpinionFrontDay>,
    val latestDay: String?,
    val articlesByDay: Map<String, List<OpinionFrontArticle>>,
    val hot: List<OpinionFrontArticle>,
    val spotlightWriter: ApiOpinionFrontWriter?,
    val spotlightArticle: OpinionFrontArticle?,
    val rosterTotal: Int,
    val roster: List<ApiOpinionFrontWriter>,
)

class OpinionFrontRepository @Inject constructor(
    private val api: OpinionFrontApi,
    private val json: Json,
) {
    private fun map(obj: JsonObject): OpinionFrontArticle? = runCatching {
        val article = json.decodeFromJsonElement(ApiArticle.serializer(), obj).toDomain()
        val bio = runCatching { obj["author"]?.jsonObject?.get("bio")?.jsonPrimitive?.contentOrNull }.getOrNull()
        OpinionFrontArticle(
            article = article.copy(articleType = article.articleType ?: "opinion"),
            readMinutes = obj["readMinutes"]?.jsonPrimitive?.intOrNull ?: 0,
            authorBio = bio,
        )
    }.getOrNull()

    suspend fun load(): OpinionFront {
        val r = api.front()
        return OpinionFront(
            today = r.today,
            days = r.days,
            latestDay = r.latestDay,
            articlesByDay = r.articlesByDay.mapValues { (_, v) -> v.mapNotNull(::map) },
            hot = r.hot.mapNotNull(::map),
            spotlightWriter = r.spotlight?.writer,
            spotlightArticle = r.spotlight?.article?.let(::map),
            rosterTotal = r.roster?.total ?: 0,
            roster = r.roster?.writers.orEmpty(),
        )
    }
}

/** نصوص عربية مشتركة بين صفحة الرأي وصفحة الكاتب — نظير iOS `OpinionText`. */
object OpinionText {
    val weekdays = listOf("الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت")
    private val months = listOf(
        "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
        "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
    )
    private val riyadh: ZoneId = ZoneId.of("Asia/Riyadh")

    fun count(n: Int): String = when {
        n == 0 -> "لا مقالات"
        n == 1 -> "مقال واحد"
        n == 2 -> "مقالان"
        n in 3..10 -> "$n مقالات"
        else -> "$n مقالًا"
    }

    fun readTime(n: Int): String = when {
        n == 1 -> "دقيقة قراءة"
        n == 2 -> "دقيقتان قراءة"
        n in 3..10 -> "$n دقائق قراءة"
        else -> "$n دقيقة قراءة"
    }

    private fun day(key: String): LocalDate? = runCatching { LocalDate.parse(key) }.getOrNull()

    /** DayOfWeek.value: الاثنين 1 … الأحد 7 → فهرس weekdays (الأحد 0). */
    private fun weekdayIndex(d: LocalDate) = d.dayOfWeek.value % 7

    fun weekdayName(key: String): String = day(key)?.let { weekdays[weekdayIndex(it)] } ?: ""
    fun dayNumber(key: String): String = day(key)?.dayOfMonth?.toString() ?: ""
    fun dayLabel(key: String): String = day(key)?.let { "${weekdays[weekdayIndex(it)]} ${it.dayOfMonth} ${months[it.monthValue - 1]}" } ?: key

    fun publishInstant(iso: String?): Instant? {
        if (iso.isNullOrBlank()) return null
        runCatching { return Instant.parse(iso) }
        var s = iso.trim().replace(' ', 'T')
        if (!s.endsWith("Z") && !s.contains('+')) s += "Z"
        return runCatching { Instant.parse(s) }.getOrNull()
    }

    /** «الثلاثاء 24 نوفمبر» بتوقيت الرياض. */
    fun publishDay(i: Instant): String {
        val d = i.atZone(riyadh).toLocalDate()
        return "${weekdays[weekdayIndex(d)]} ${d.dayOfMonth} ${months[d.monthValue - 1]}"
    }

    fun monthYear(i: Instant): String {
        val d = i.atZone(riyadh)
        return "${months[d.monthValue - 1]} ${d.year}"
    }

    fun monthKey(i: Instant): String = DateTimeFormatter.ofPattern("yyyy-MM", Locale.US).format(i.atZone(riyadh))

    /** «9:30 ص» بتوقيت الرياض بأرقام لاتينية. */
    fun clock12(i: Instant): String {
        val t = i.atZone(riyadh)
        val h = t.hour % 12
        return "${if (h == 0) 12 else h}:${"%02d".format(Locale.US, t.minute)} ${if (t.hour < 12) "ص" else "م"}"
    }

    /** صفة الكاتب تحت اسمه: أول جملة قصيرة من النبذة، وإلا «كاتب/كاتبة رأي». */
    fun role(bio: String?, name: String, gender: String?): String {
        val fallback = if (gender == "female") "كاتبة رأي" else "كاتب رأي"
        if (bio.isNullOrBlank()) return fallback
        var line = bio.lines().map { it.trim() }.firstOrNull { it.isNotEmpty() && !it.contains("http") } ?: ""
        if (name.isNotEmpty() && line.startsWith(name)) {
            line = line.drop(name.length).trim { it == ' ' || it in "،,:-–—|" }
        }
        val cut = line.indexOfFirst { it in ".،؛!؟" }
        if (cut >= 0) line = line.substring(0, cut)
        line = line.trim()
        return if (line.length < 3 || line.length > 68) fallback else line
    }
}
