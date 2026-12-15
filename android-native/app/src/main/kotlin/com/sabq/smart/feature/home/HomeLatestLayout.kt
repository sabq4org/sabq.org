package com.sabq.smart.feature.home

import com.sabq.smart.data.Article
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * ترتيب «آخر الأخبار» في الرئيسية — نقل حرفي لـ iOS `HomeLatestLayout`
 * (Stores/HomeLatestLayout.swift): الأخبار الثلاثة العلوية تحت الكاروسيل،
 * وفواصل الوقت في «بقية الأخبار». منطق صرف بلا واجهة كي يُختبر.
 */
object HomeLatestLayout {
    const val LEAD_COUNT = 3
    const val INITIAL_COUNT = 25
    const val PAGE_SIZE = 15

    /**
     * أحدث ما لم يُقرأ بترتيب النشر. لا يُرقّى إلا خبر من أحدث [window] أخبار
     * (الافتراضي ضعف العدد) كي لا يصعد خبر قديم مكان خبر قُرئ للتو. إن قلّ غير
     * المقروء عن العدد تُكمل الأخبار المقروءة بترتيبها.
     */
    fun leadIds(
        articles: List<Article>,
        count: Int = LEAD_COUNT,
        window: Int? = null,
        isRead: (Article) -> Boolean,
    ): List<String> {
        val pool = articles.take(window ?: (count * 2))
        val unread = pool.filterNot(isRead).take(count).map { it.id }
        if (unread.size >= count) return unread
        val chosen = unread.toSet()
        val fill = articles.asSequence().filter { it.id !in chosen }.take(count - unread.size).map { it.id }.toList()
        val picked = chosen + fill
        return articles.map { it.id }.filter { it in picked }
    }

    sealed interface Period {
        data object LastHour : Period
        data object FewHours : Period
        data object EarlierToday : Period
        data object Yesterday : Period
        data class Day(val date: LocalDate) : Period
        data object Unknown : Period
    }

    val riyadh: ZoneId = ZoneId.of("Asia/Riyadh")

    fun period(date: Instant?, now: Instant, zone: ZoneId = riyadh): Period {
        if (date == null) return Period.Unknown
        val ageSeconds = now.epochSecond - date.epochSecond
        if (ageSeconds < 3_600) return Period.LastHour
        if (ageSeconds < 3 * 3_600) return Period.FewHours
        val day = date.atZone(zone).toLocalDate()
        val today = now.atZone(zone).toLocalDate()
        if (day == today) return Period.EarlierToday
        if (day == today.minusDays(1)) return Period.Yesterday
        return Period.Day(day)
    }

    private val dayFormatter: DateTimeFormatter =
        DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.forLanguageTag("ar-SA-u-nu-latn"))

    fun label(period: Period): String? = when (period) {
        Period.LastHour -> "خلال الساعة الأخيرة"
        Period.FewHours -> "قبل ساعات"
        Period.EarlierToday -> "في وقت سابق اليوم"
        Period.Yesterday -> "أمس"
        is Period.Day -> period.date.format(dayFormatter)
        Period.Unknown -> null
    }

    /** عنوان الفاصل قبل كل صف، أو null حين لا تتغير الفترة. لا فواصل إن كانت القائمة كلها في فترة واحدة. */
    fun dividerLabels(dates: List<Instant?>, now: Instant, zone: ZoneId = riyadh): List<String?> {
        val periods = dates.map { period(it, now, zone) }
        if (periods.toSet().size <= 1) return periods.map { null }
        return periods.indices.map { i ->
            if (periods[i] == Period.Unknown) null
            else if (i == 0 || periods[i] != periods[i - 1]) label(periods[i]) else null
        }
    }

    fun publishedInstant(article: Article): Instant? {
        val iso = article.publishedAtIso ?: return null
        return runCatching { Instant.parse(iso) }.getOrNull()
            ?: runCatching { OffsetDateTime.parse(iso).toInstant() }.getOrNull()
    }
}
