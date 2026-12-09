package com.sabq.smart.util

import java.time.Duration
import java.time.OffsetDateTime
import java.time.ZonedDateTime

private val arabicMonths = listOf(
    "يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر",
)

/** العدد العربي مع تمييزه: 1 «دقيقة»، 2 «دقيقتين»، 3–10 «5 دقائق»، 11+ «15 دقيقة». */
private fun arabicCount(n: Long, one: String, two: String, few: String, many: String): String = when {
    n <= 1 -> one
    n == 2L -> two
    n in 3..10 -> "$n $few"
    else -> "$n $many"
}

/**
 * الوقت النسبي بصيغة iOS `SabqFormatters.arabicRelative` حرفيًا: «الآن»، «قبل 5 دقائق»،
 * «قبل ساعة»، «قبل ساعتين»، «أمس»، «قبل 3 أيام»، ثم «5 يناير» (أو «5 يناير 2025»).
 * أرقام لاتينية، وبتوقيت جهاز القارئ.
 */
fun arabicRelative(date: ZonedDateTime, now: ZonedDateTime = ZonedDateTime.now(displayZone())): String {
    val seconds = Duration.between(date, now).seconds
    if (seconds < 60) return if (seconds > -300) "الآن" else calendarLabel(date, now)
    val minutes = seconds / 60
    if (minutes < 60) return "قبل " + arabicCount(minutes, "دقيقة", "دقيقتين", "دقائق", "دقيقة")
    val hours = minutes / 60
    if (hours < 24) return "قبل " + arabicCount(hours, "ساعة", "ساعتين", "ساعات", "ساعة")
    val local = date.withZoneSameInstant(now.zone)
    if (local.toLocalDate() == now.toLocalDate().minusDays(1)) return "أمس"
    val days = maxOf(1, hours / 24)
    if (days < 7) return "قبل " + arabicCount(days, "يوم", "يومين", "أيام", "يومًا")
    return calendarLabel(date, now)
}

private fun calendarLabel(date: ZonedDateTime, now: ZonedDateTime): String {
    val d = date.withZoneSameInstant(now.zone)
    val base = "${d.dayOfMonth} ${arabicMonths[d.monthValue - 1]}"
    return if (d.year == now.year) base else "$base ${d.year}"
}

/** يحلّل طابع ISO-8601 ويعيد الوقت النسبي بصيغة iOS. */
fun formatRelativeDateAr(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    val zone = displayZone()
    val zoned = runCatching { OffsetDateTime.parse(iso).toInstant().atZone(zone) }.getOrNull()
        ?: runCatching { ZonedDateTime.parse(iso).withZoneSameInstant(zone) }.getOrNull()
        ?: return iso
    return arabicRelative(zoned)
}

