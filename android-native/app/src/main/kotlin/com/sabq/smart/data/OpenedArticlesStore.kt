package com.sabq.smart.data

import android.content.Context
import android.content.SharedPreferences
import androidx.compose.runtime.mutableStateMapOf
import java.time.Instant
import java.time.OffsetDateTime
import org.json.JSONObject

/**
 * الأخبار التي فتحها القارئ على هذا الجهاز — نظير iOS `OpenedArticlesStore`
 * (Stores/OpenedArticlesStore.swift). يُسجَّل الخبر عند فتحه فقط، لا عند ظهوره
 * في القائمة. الخبر الذي تغيّر عنوانه أو عنوانه الفرعي أو عُدّل تحريريًا بعد
 * القراءة يعود «محدّثًا» لا «مقروءًا».
 *
 * الحالة في [visits] خريطة Compose قابلة للمراقبة، فتتحدث الصفوف فور الرجوع من
 * الخبر دون تمرير حالة عبر الشاشات.
 */
object OpenedArticlesStore {
    enum class Status { Unseen, Opened, Updated }

    private data class Visit(
        val title: String,
        val subtitle: String?,
        val openedAtMillis: Long,
        val editorialModifiedAtMillis: Long?,
    )

    private const val PREFS = "opened_articles"
    private const val KEY = "visits.v1"
    private const val MAX = 500

    private var prefs: SharedPreferences? = null
    private val visits = mutableStateMapOf<String, Visit>()

    fun init(context: Context) {
        if (prefs != null) return
        val p = context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs = p
        runCatching {
            val root = JSONObject(p.getString(KEY, null) ?: return@runCatching)
            root.keys().forEach { id ->
                val o = root.getJSONObject(id)
                visits[id] = Visit(
                    title = o.optString("t"),
                    subtitle = if (o.has("s")) o.optString("s") else null,
                    openedAtMillis = o.optLong("o"),
                    editorialModifiedAtMillis = if (o.has("m")) o.optLong("m") else null,
                )
            }
        }
    }

    fun status(article: Article): Status {
        val visit = visits[article.id] ?: return Status.Unseen
        if (article.title != visit.title) return Status.Updated
        val subtitle = article.subtitle
        if (subtitle != null && visit.subtitle != null && subtitle != visit.subtitle) return Status.Updated
        val revision = parseMillis(article.editorialModifiedAtIso)
        if (revision != null && revision > (visit.editorialModifiedAtMillis ?: visit.openedAtMillis)) {
            return Status.Updated
        }
        return Status.Opened
    }

    fun isOpened(article: Article): Boolean = status(article) == Status.Opened

    fun record(article: Article) {
        if (article.id.isBlank() || article.title.isBlank()) return
        visits[article.id] = Visit(
            title = article.title,
            subtitle = article.subtitle,
            openedAtMillis = System.currentTimeMillis(),
            editorialModifiedAtMillis = parseMillis(article.editorialModifiedAtIso),
        )
        if (visits.size > MAX) {
            visits.minByOrNull { it.value.openedAtMillis }?.key?.let { visits.remove(it) }
        }
        persist()
    }

    private fun persist() {
        val p = prefs ?: return
        val root = JSONObject()
        visits.forEach { (id, v) ->
            root.put(
                id,
                JSONObject().apply {
                    put("t", v.title)
                    v.subtitle?.let { put("s", it) }
                    put("o", v.openedAtMillis)
                    v.editorialModifiedAtMillis?.let { put("m", it) }
                },
            )
        }
        p.edit().putString(KEY, root.toString()).apply()
    }

    private fun parseMillis(iso: String?): Long? {
        if (iso.isNullOrBlank()) return null
        return runCatching { Instant.parse(iso).toEpochMilli() }.getOrNull()
            ?: runCatching { OffsetDateTime.parse(iso).toInstant().toEpochMilli() }.getOrNull()
    }
}
