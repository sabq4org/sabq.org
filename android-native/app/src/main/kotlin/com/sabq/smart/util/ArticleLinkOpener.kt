package com.sabq.smart.util

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.browser.customtabs.CustomTabsIntent

/**
 * يفتح رابطًا من متن المقال.
 *
 * صفحات المحتوى التفاعلي (sabq.org/interactive/...) تظهر في التطبيق رابطًا بديلًا
 * «استعرض المحتوى التفاعلي». ACTION_VIEW العادي يعيد روابط sabq.org إلى التطبيق نفسه
 * (App Links في AndroidManifest) ولا يعرض الصفحة، لذلك تُفتح في Custom Tab.
 */
object ArticleLinkOpener {
    private val SABQ_HOSTS = setOf("sabq.org", "www.sabq.org")

    fun isInteractivePage(uri: Uri): Boolean =
        uri.scheme == "https" &&
            uri.host?.lowercase() in SABQ_HOSTS &&
            (uri.path ?: "").startsWith("/interactive/")

    fun open(context: Context, url: String) {
        val uri = Uri.parse(url)
        try {
            if (isInteractivePage(uri)) {
                CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(context, uri)
            } else {
                context.startActivity(Intent(Intent.ACTION_VIEW, uri))
            }
        } catch (e: Exception) {
            // لا متصفح متاح: نتجاهل كما كان السلوك السابق.
        }
    }
}
