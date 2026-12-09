package com.sabq.smart.feature.home

import com.sabq.smart.data.api.ApiArticle
import com.sabq.smart.data.toDomain
import com.sabq.smart.data.Article
import java.time.Instant
import java.time.ZonedDateTime
import org.junit.Assert.assertEquals
import org.junit.Test

/** نظير iOS HomeLatestLayoutTests — نفس الحالات ونفس النتائج. */
class HomeLatestLayoutTest {
    private fun article(id: String): Article = ApiArticle(id = id, title = "خبر $id", slug = "news-$id").toDomain()

    @Test fun leadSkipsReadStoriesAndKeepsOrder() {
        val list = listOf("a", "b", "c", "d", "e").map(::article)
        val read = setOf("a", "c")
        assertEquals(listOf("b", "d", "e"), HomeLatestLayout.leadIds(list, 3) { it.id in read })
    }

    @Test fun leadFillsWithReadWhenTooFewUnread() {
        val list = listOf("a", "b", "c", "d").map(::article)
        val read = setOf("a", "b", "c")
        assertEquals(listOf("a", "b", "d"), HomeLatestLayout.leadIds(list, 3) { it.id in read })
    }

    @Test fun leadNeverPullsStoriesBeyondWindow() {
        val list = listOf("a", "b", "c", "d", "e", "f", "g", "h").map(::article)
        val read = setOf("a", "b", "c", "d", "e")
        assertEquals(listOf("a", "b", "f"), HomeLatestLayout.leadIds(list, 3) { it.id in read })
    }

    @Test fun dividersOnlyWhenPeriodChanges() {
        val now = ZonedDateTime.of(2026, 12, 5, 16, 0, 0, 0, HomeLatestLayout.riyadh).toInstant()
        val dates = listOf(-0.5, -0.8, -2.0, -5.0, -20.0, -30.0).map { now.plusSeconds((it * 3_600).toLong()) }
        assertEquals(
            listOf("خلال الساعة الأخيرة", null, "قبل ساعات", "في وقت سابق اليوم", "أمس", null),
            HomeLatestLayout.dividerLabels(dates, now),
        )
    }

    @Test fun noDividersForSinglePeriod() {
        val now = Instant.now()
        assertEquals(listOf(null, null), HomeLatestLayout.dividerLabels(listOf(now.minusSeconds(60), now.minusSeconds(600)), now))
    }
}
