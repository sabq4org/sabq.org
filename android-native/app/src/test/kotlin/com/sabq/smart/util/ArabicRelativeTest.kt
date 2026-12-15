package com.sabq.smart.util

import java.time.ZoneId
import java.time.ZonedDateTime
import org.junit.Assert.assertEquals
import org.junit.Test

/** نفس صيغ iOS `SabqFormatters.arabicRelative`. */
class ArabicRelativeTest {
    private val zone = ZoneId.of("Asia/Riyadh")
    private val now = ZonedDateTime.of(2026, 12, 8, 14, 0, 0, 0, zone)

    @Test fun wording() {
        assertEquals("الآن", arabicRelative(now.minusSeconds(20), now))
        assertEquals("قبل دقيقة", arabicRelative(now.minusMinutes(1), now))
        assertEquals("قبل دقيقتين", arabicRelative(now.minusMinutes(2), now))
        assertEquals("قبل 5 دقائق", arabicRelative(now.minusMinutes(5), now))
        assertEquals("قبل 15 دقيقة", arabicRelative(now.minusMinutes(15), now))
        assertEquals("قبل ساعة", arabicRelative(now.minusHours(1), now))
        assertEquals("قبل ساعتين", arabicRelative(now.minusHours(2), now))
        assertEquals("أمس", arabicRelative(now.minusHours(30), now))
        assertEquals("قبل 3 أيام", arabicRelative(now.minusDays(3), now))
        assertEquals("20 نوفمبر", arabicRelative(now.minusDays(18), now))
        assertEquals("8 ديسمبر 2025", arabicRelative(now.minusYears(1), now))
    }
}
