package com.sabq.smart.feature.settings

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Tag
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.sabq.smart.ui.components.EmptyStateView
import com.sabq.smart.ui.components.SabqDetailScaffold
import com.sabq.smart.ui.components.SurfaceCard
import com.sabq.smart.ui.theme.SabqTheme

/** «كلماتي» — الكلمات المتابعة من «حسابي» (نظير صف iOS في «مساحتي»). */
@Composable
fun MyKeywordsScreen(
    onBack: () -> Unit,
    onKeywordClick: (String) -> Unit,
    viewModel: SettingsViewModel = hiltViewModel(),
) {
    val keywords by viewModel.followedKeywordList.collectAsStateWithLifecycle()
    SabqDetailScaffold(title = "كلماتي", onBack = onBack) {
        Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                "تصلك أخبار الكلمات التي تتابعها. افتح أي كلمة لتقرأ أخبارها.",
                fontSize = 13.sp,
                color = SabqTheme.colors.secondaryInk,
            )
            if (keywords.isEmpty()) {
                EmptyStateView(
                    icon = Icons.Filled.Tag,
                    tint = SabqTheme.colors.primaryEnd,
                    title = "لا تتابع كلمات بعد",
                    subtitle = "اضغط «تابع» على أي كلمة في صفحة الخبر.",
                    modifier = Modifier.fillMaxWidth().padding(top = 24.dp),
                )
            } else {
                SurfaceCard { Column {
                    keywords.forEachIndexed { index, keyword ->
                        if (index > 0) HorizontalDivider(color = SabqTheme.colors.outline.copy(alpha = 0.5f))
                        Row(
                            Modifier.fillMaxWidth().clickable { onKeywordClick(keyword) }.padding(vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(Icons.Filled.Tag, contentDescription = null, tint = SabqTheme.colors.primaryEnd)
                            Text(
                                keyword,
                                fontSize = 15.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = SabqTheme.colors.ink,
                                modifier = Modifier.weight(1f),
                            )
                            TextButton(onClick = { viewModel.unfollowKeyword(keyword) }) {
                                Text("إلغاء المتابعة", color = SabqTheme.colors.primaryEnd)
                            }
                        }
                    }
                } }
            }
        }
    }
}
