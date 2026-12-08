package com.sabq.smart.feature.settings

import androidx.compose.ui.semantics.Role

import androidx.compose.foundation.selection.selectableGroup

import androidx.compose.foundation.selection.selectable

import com.sabq.smart.ui.components.sabqNewsSurface

import androidx.compose.material.icons.filled.Diamond

import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight

import androidx.compose.material.icons.automirrored.filled.ArrowForward

import androidx.compose.foundation.layout.heightIn

import androidx.compose.material.icons.filled.Person

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material.icons.filled.Star
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.heading
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.CreditCard
import androidx.compose.material.icons.filled.Drafts
import androidx.compose.material.icons.filled.FormatSize
import androidx.compose.material.icons.filled.Inventory2
import androidx.compose.material.icons.filled.PanTool
import androidx.compose.material.icons.filled.Sell
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Tag
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.SportsSoccer
import androidx.compose.material.icons.filled.AlternateEmail
import androidx.compose.material.icons.filled.BarChart
import androidx.compose.material.icons.filled.Article
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Badge
import androidx.compose.material.icons.filled.EditNote
import androidx.compose.material.icons.filled.Stars
import androidx.compose.material.icons.filled.PersonOutline
import androidx.compose.material.icons.filled.Tune
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.Camera
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Description
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.EmojiEvents
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material.icons.filled.FormatQuote
import androidx.compose.material.icons.filled.Inbox
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.LockReset
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.PersonOff
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Psychology
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material.icons.outlined.Article
import androidx.compose.material.icons.outlined.Newspaper
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import coil.compose.SubcomposeAsyncImage
import coil.request.ImageRequest
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.sabq.smart.R
import com.sabq.smart.data.User
import com.sabq.smart.data.analytics.SabqAnalytics
import com.sabq.smart.feature.auth.AuthViewModel
import com.sabq.smart.ui.components.SurfaceCard
import com.sabq.smart.ui.theme.SabqAccent
import com.sabq.smart.ui.theme.SabqTheme

/**
 * "المزيد" tab — full account + app-settings surface. Ports
 * `Screens/SettingsView.swift` section-by-section.
 *
 * Section order (1:1 with iOS):
 *   1. CompactScreenHeader: "المزيد" / "إعدادات التطبيق وعن سبق"
 *   2. profileSection: avatar + identity + verified seal + role chip +
 *      email + job/dept + bio + email-not-verified warning + edit
 *      capsule + role-gated submission cards + change-password row.
 *   3. loyaltyEntry (signed-in only): "نقاطي والمكافآت"
 *   4. (press card entry — DEFERRED per editorial direction)
 *   5. displaySection: dark mode + accent + font slider
 *   6. subscriptionSection: newsletter
 *   7. aboutSection: privacy + terms + website + X + contact
 *   8. accountDangerSection (signed-in only): clear data + delete +
 *      logout
 *   9. appInfoSection: logo + version + slogan
 */
@Composable
fun SettingsScreen(
    viewModel: SettingsViewModel = hiltViewModel(),
    authViewModel: AuthViewModel = hiltViewModel(),
    onLoginClick: () -> Unit = {},
    onLoyaltyClick: () -> Unit = {},
    onPredictionsClick: () -> Unit = {},
    onEditProfileClick: () -> Unit = {},
    onChangePasswordClick: () -> Unit = {},
    onDeleteAccountClick: () -> Unit = {},
    onForgotPasswordClick: () -> Unit = {},
    onNotificationsClick: () -> Unit = {},
    onContactClick: () -> Unit = {},
    onNewsletterClick: () -> Unit = {},
    onPrivacyClick: () -> Unit = {},
    onTermsClick: () -> Unit = {},
    onAiTeamClick: () -> Unit = {},
    onOpenWebsite: () -> Unit = {},
    onOpenTwitter: () -> Unit = {},
    onSubmitOpinionClick: () -> Unit = {},
    onSubmitNewsClick: () -> Unit = {},
    onPickInterestsClick: () -> Unit = {},
    onDashboardClick: () -> Unit = {},
    onMyNewsClick: () -> Unit = {},
    onSupervisorClick: () -> Unit = {},
    onAdminDashboardClick: () -> Unit = {},
    onSabqPlusClick: () -> Unit = {},
    onPressCardClick: () -> Unit = {},
    onOpenRevisionsClick: () -> Unit = {},
    onBlockedUsersClick: () -> Unit = {},
    onReaderNotificationSettingsClick: () -> Unit = {},
    onMyKeywordsClick: () -> Unit = {},
    onLogout: () -> Unit = {},
) {
    val settings by viewModel.settings.collectAsStateWithLifecycle()
    val currentUser by authViewModel.currentUser.collectAsStateWithLifecycle()
    val editorialMe by viewModel.editorialMe.collectAsStateWithLifecycle()
    LaunchedEffect(currentUser?.id) { viewModel.refreshEditorialMe(currentUser) }
    val settingsContext = androidx.compose.ui.platform.LocalContext.current
    var analyticsAllowed by remember {
        mutableStateOf(SabqAnalytics.consentState(settingsContext) == SabqAnalytics.Consent.GRANTED)
    }
    val revisionsStore = remember {
        dagger.hilt.android.EntryPointAccessors.fromApplication(
            settingsContext.applicationContext,
            com.sabq.smart.feature.revisions.RevisionsStoreEntryPoint::class.java,
        ).revisionsStore()
    }
    val revisionsState by revisionsStore.state.collectAsStateWithLifecycle()
    val clearState by viewModel.clearLocalDataState.collectAsStateWithLifecycle()
    var showClearConfirm by remember { mutableStateOf(false) }
    var showLogoutConfirm by remember { mutableStateOf(false) }

    val pendingDecisions by viewModel.pendingDecisions.collectAsStateWithLifecycle()
    val keywords by viewModel.followedKeywordList.collectAsStateWithLifecycle()

    // «حسابي» بالتصميم المعتمد في iOS (SettingsView.swift، #2350 + #2398): الهوية،
    // ثم «عملي في سبق»، ثم «مساحتي»، ثم العرض، والتنبيهات، والأمان، وعن سبق،
    // وزرّا الخروج والحذف، ثم الشعار والإصدار.
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(SabqTheme.colors.background)
            .statusBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp)
            .padding(top = 10.dp, bottom = SabqTheme.dimens.tabBarSafeArea),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        AccountTitleBar(showEdit = currentUser != null, onEditClick = onEditProfileClick)

        val user = currentUser
        if (user != null) {
            AccountHeroSignedIn(
                user = user,
                onEditProfileClick = onEditProfileClick,
                onPickInterestsClick = onPickInterestsClick,
                onLoyaltyClick = onLoyaltyClick,
                onPressCardClick = onPressCardClick,
            )
            WorkSection(
                user = user,
                me = editorialMe?.takeIf { it.userId == user.id },
                pendingDecisions = pendingDecisions,
                waiting = revisionsState.count,
                onAdminDashboardClick = onAdminDashboardClick,
                onSupervisorClick = onSupervisorClick,
                onMyNewsClick = onMyNewsClick,
                onDashboardClick = onDashboardClick,
                onSabqPlusClick = onSabqPlusClick,
            )
        } else {
            AccountHeroGuest(onLoginClick = onLoginClick)
        }

        // مساحتي — ثلاث بلاطات (iOS mySpaceSection).
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            AccountSectionHeader("مساحتي")
            Row(
                modifier = Modifier.fillMaxWidth().height(androidx.compose.foundation.layout.IntrinsicSize.Max),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (user != null) {
                    SpaceBentoTile(
                        title = "اهتماماتي",
                        subtitle = interestsShortSubtitle(user.interests.size),
                        icon = Icons.Filled.Sell,
                        iconBg = AccountPalette.skyBg,
                        iconFg = AccountPalette.skyFg,
                        onClick = onPickInterestsClick,
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                    )
                }
                SpaceBentoTile(
                    title = "كلماتي",
                    subtitle = if (keywords.isEmpty()) "تابع كلمة" else "${keywords.size} كلمة",
                    icon = Icons.Filled.Tag,
                    iconBg = AccountPalette.emeraldBg,
                    iconFg = AccountPalette.emeraldFg,
                    onClick = onMyKeywordsClick,
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                )
                SpaceBentoTile(
                    title = "عقل سبق",
                    subtitle = "منظومة الذكاء",
                    icon = Icons.Filled.AutoAwesome,
                    iconBg = AccountPalette.purpleBg,
                    iconFg = AccountPalette.purpleFg,
                    onClick = onAiTeamClick,
                    modifier = Modifier.weight(1f).fillMaxHeight(),
                )
            }
        }

        // العرض والقراءة — المظهر وحجم خط الأخبار بمعاينة فورية.
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            AccountSectionHeader("العرض والقراءة")
            AccountGroupCard {
                val appearance = when {
                    settings.followsSystemDark -> 0
                    settings.isDarkMode -> 2
                    else -> 1
                }
                Row(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    AccountIconBadge(Icons.Filled.WbSunny, AccountPalette.amberBg, AccountPalette.amberFg)
                    Text("المظهر", fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, modifier = Modifier.weight(1f), maxLines = 1)
                    AccountSegmented(listOf("تلقائي", "فاتح", "داكن"), appearance) { i ->
                        when (i) {
                            0 -> viewModel.setFollowsSystem(true)
                            1 -> { viewModel.setFollowsSystem(false); viewModel.setDarkMode(false) }
                            else -> { viewModel.setFollowsSystem(false); viewModel.setDarkMode(true) }
                        }
                    }
                }
                AccountRowDivider()
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        AccountIconBadge(Icons.Filled.FormatSize, AccountPalette.indigoBg, AccountPalette.indigoFg)
                        Text("حجم خط الأخبار", fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink, modifier = Modifier.weight(1f), maxLines = 1)
                        AccountStepButton("أ-", "تصغير خط المقالات") { viewModel.setFontSize((settings.articleFontSize - 1).coerceAtLeast(14f)) }
                        Text(
                            "${settings.articleFontSize.toInt()}",
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.Bold,
                            color = SabqTheme.colors.primaryEnd,
                            modifier = Modifier.widthIn(min = 26.dp),
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        )
                        AccountStepButton("أ+", "تكبير خط المقالات") { viewModel.setFontSize((settings.articleFontSize + 1).coerceAtMost(24f)) }
                    }
                    Text(
                        "عاجل: المملكة تطلق مبادرة تقنية جديدة لتعزيز الابتكار الرقمي.",
                        fontSize = (settings.articleFontSize - 1).coerceIn(13f, 22f).sp,
                        fontWeight = FontWeight.Medium,
                        color = SabqTheme.colors.ink,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(SabqTheme.colors.background)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                    )
                }
            }
        }

        // التنبيهات والتجربة.
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            AccountSectionHeader("التنبيهات والتجربة")
            AccountGroupCard {
                if (user != null) {
                    AccountRow(
                        title = "إعدادات الإشعارات",
                        subtitle = "الملخص اليومي والتوصيات وأوقات الهدوء",
                        icon = Icons.Filled.Notifications,
                        iconBg = AccountPalette.roseBg,
                        iconFg = AccountPalette.roseFg,
                        onClick = onReaderNotificationSettingsClick,
                    )
                    AccountRowDivider()
                }
                AccountRow(
                    title = "النشرة البريدية",
                    subtitle = "اشترك في ملخص الأخبار اليومي",
                    icon = Icons.Filled.Email,
                    iconBg = AccountPalette.skyBg,
                    iconFg = AccountPalette.skyFg,
                    onClick = onNewsletterClick,
                )
                AccountRowDivider()
                Column(
                    modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        AccountIconBadge(Icons.Filled.Tune, AccountPalette.tealBg, AccountPalette.tealFg)
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text("وضع التصفح", fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
                            Text(settings.browsingMode.arabicSubtitle, fontSize = 12.sp, color = SabqTheme.colors.secondaryInk)
                        }
                    }
                    val modes = com.sabq.smart.data.SabqBrowsingMode.entries
                    SabqSegmented(
                        options = modes.map { it.arabicLabel },
                        selected = modes.indexOf(settings.browsingMode).coerceAtLeast(0),
                        onSelect = { i -> viewModel.setBrowsingMode(modes[i]) },
                    )
                }
            }
        }

        // الأمان والخصوصية.
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            AccountSectionHeader("الأمان والخصوصية")
            AccountGroupCard {
                if (user != null) {
                    AccountRow(
                        title = "كلمة المرور",
                        subtitle = "تحديث كلمة المرور الخاصة بحسابك",
                        icon = Icons.Filled.Lock,
                        iconBg = AccountPalette.indigoBg,
                        iconFg = AccountPalette.indigoFg,
                        onClick = onChangePasswordClick,
                    )
                    AccountRowDivider()
                    AccountRow(
                        title = "المستخدمون المحظورون",
                        subtitle = "من حظرتهم لا تظهر لك تعليقاتهم",
                        icon = Icons.Filled.PanTool,
                        iconBg = AccountPalette.amberBg,
                        iconFg = AccountPalette.amberFg,
                        onClick = onBlockedUsersClick,
                    )
                    AccountRowDivider()
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    AccountIconBadge(Icons.Filled.Shield, AccountPalette.tealBg, AccountPalette.tealFg)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("تحليلات الاستخدام", fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.ink)
                        Text("تساعدنا على تحسين الأخبار، ويمكنك إيقافها في أي وقت.", fontSize = 12.sp, color = SabqTheme.colors.secondaryInk)
                    }
                    androidx.compose.material3.Switch(
                        checked = analyticsAllowed,
                        onCheckedChange = { enabled ->
                            analyticsAllowed = enabled
                            SabqAnalytics.setConsent(settingsContext, enabled)
                        },
                        colors = androidx.compose.material3.SwitchDefaults.colors(
                            checkedTrackColor = SabqTheme.colors.primaryEnd,
                            checkedThumbColor = Color.White,
                        ),
                    )
                }
                AccountRowDivider()
                AccountRow(
                    title = "مسح البيانات المحلية",
                    subtitle = "المحفوظات وعمليات البحث والكلمات وذاكرة الصور",
                    icon = Icons.Filled.Inventory2,
                    iconBg = AccountPalette.slateBg,
                    iconFg = AccountPalette.slateFg,
                    onClick = { showClearConfirm = true },
                )
            }
        }

        // عن سبق.
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            AccountSectionHeader("عن سبق")
            AccountGroupCard {
                AccountRow("راسلنا", null, Icons.Filled.Drafts, AccountPalette.skyBg, AccountPalette.skyFg, onContactClick)
                AccountRowDivider()
                AccountRow("تابعنا على إكس", "@sabqorg", Icons.Filled.AlternateEmail, AccountPalette.slateBg, AccountPalette.slateFg, onOpenTwitter, external = true)
                AccountRowDivider()
                AccountRow("اقرأ أكثر على موقعنا", "sabq.org", Icons.Filled.Language, AccountPalette.brandBg, SabqTheme.colors.primaryEnd, onOpenWebsite, external = true)
                AccountRowDivider()
                AccountRow("شروط الاستخدام", null, Icons.Filled.Description, AccountPalette.slateBg, AccountPalette.slateFg, onTermsClick)
                AccountRowDivider()
                AccountRow("خصوصيتك أولاً", null, Icons.Filled.VerifiedUser, AccountPalette.emeraldBg, AccountPalette.emeraldFg, onPrivacyClick)
            }
        }

        // تسجيل الخروج وحذف الحساب — زرّان في الآخر.
        if (user != null) {
            Row(Modifier.fillMaxWidth().padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                val shape = RoundedCornerShape(16.dp)
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .heightIn(min = 48.dp)
                        .clip(shape)
                        .background(SabqTheme.colors.surface)
                        .border(1.dp, AccountPalette.cardBorder, shape)
                        .clickable { showLogoutConfirm = true },
                    horizontalArrangement = Arrangement.spacedBy(7.dp, Alignment.CenterHorizontally),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = null, tint = SabqTheme.colors.ink, modifier = Modifier.size(16.dp))
                    Text("تسجيل الخروج", fontSize = 14.5.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
                }
                Box(
                    modifier = Modifier
                        .heightIn(min = 48.dp)
                        .clip(shape)
                        .background(AccountPalette.roseBg)
                        .clickable(onClickLabel = "حذف نهائي لحسابك وكل بياناتك من سبق") { onDeleteAccountClick() }
                        .padding(horizontal = 16.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("حذف الحساب", fontSize = 13.5.sp, fontWeight = FontWeight.SemiBold, color = AccountPalette.roseFg)
                }
            }
        }

        AppInfoSection()
    }

    // Confirm + result dialogs for "مسح البيانات المحلية" — mirrors the
    // two .alert() blocks at SettingsView.swift:102-112.
    if (showClearConfirm) {
        ClearLocalDataConfirmDialog(
            onCancel = { showClearConfirm = false },
            onConfirm = {
                showClearConfirm = false
                viewModel.clearLocalData()
            },
        )
    }

    // Logout confirmation — mirrors iOS SettingsView.swift:132-139.
    if (showLogoutConfirm) {
        LogoutConfirmDialog(
            onCancel = { showLogoutConfirm = false },
            onConfirm = {
                showLogoutConfirm = false
                onLogout()
            },
        )
    }

    when (clearState) {
        SettingsViewModel.ClearLocalDataState.Cleared -> ClearLocalDataResultDialog(
            title = "تم المسح",
            message = "تم مسح البيانات المحلية بنجاح.",
            tint = SabqTheme.colors.leaf,
            onDismiss = viewModel::acknowledgeClearLocalData,
        )
        SettingsViewModel.ClearLocalDataState.Error -> ClearLocalDataResultDialog(
            title = "تعذّر المسح",
            message = "حدث خطأ أثناء مسح البيانات. حاول مرة أخرى.",
            tint = SabqTheme.colors.coral,
            onDismiss = viewModel::acknowledgeClearLocalData,
        )
        SettingsViewModel.ClearLocalDataState.Idle -> Unit
    }
}

@Composable
private fun LogoutConfirmDialog(onCancel: () -> Unit, onConfirm: () -> Unit) {
    AlertDialog(
        onDismissRequest = onCancel,
        containerColor = SabqTheme.colors.surface,
        titleContentColor = SabqTheme.colors.ink,
        textContentColor = SabqTheme.colors.secondaryInk,
        title = { Text("تسجيل الخروج؟", fontWeight = FontWeight.Bold) },
        text = { Text("سيتم إنهاء جلستك على هذا الجهاز.") },
        confirmButton = {
            TextButton(onClick = onConfirm) {
                Text("خروج", color = SabqTheme.colors.coral, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onCancel) {
                Text("إلغاء", color = SabqTheme.colors.secondaryInk)
            }
        },
    )
}

@Composable
private fun ClearLocalDataConfirmDialog(onCancel: () -> Unit, onConfirm: () -> Unit) {
    AlertDialog(
        onDismissRequest = onCancel,
        containerColor = SabqTheme.colors.surface,
        titleContentColor = SabqTheme.colors.ink,
        textContentColor = SabqTheme.colors.secondaryInk,
        title = { Text("مسح البيانات المحلية؟", fontWeight = FontWeight.Bold) },
        text = {
            Text(
                "سيتم حذف المقالات المحفوظة، عمليات البحث الأخيرة، والكلمات المتابعة من هذا الجهاز. " +
                    "لن يتأثر حسابك ولن يتم تسجيل خروجك.",
            )
        },
        confirmButton = {
            TextButton(onClick = onConfirm) {
                Text("مسح", color = SabqTheme.colors.coral, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onCancel) {
                Text("إلغاء", color = SabqTheme.colors.secondaryInk)
            }
        },
    )
}

@Composable
private fun ClearLocalDataResultDialog(
    title: String,
    message: String,
    tint: Color,
    onDismiss: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = SabqTheme.colors.surface,
        titleContentColor = SabqTheme.colors.ink,
        textContentColor = SabqTheme.colors.secondaryInk,
        title = { Text(title, fontWeight = FontWeight.Bold) },
        text = { Text(message) },
        confirmButton = {
            TextButton(onClick = onDismiss) {
                Text("حسناً", color = tint, fontWeight = FontWeight.Bold)
            }
        },
    )
}

// MARK: - Header

@Composable
private fun CompactScreenHeader(title: String) {
    // iOS: عنوان التنقّل المضمَّن في الوسط فقط.
    Text(
        text = title,
        style = SabqTheme.typography.compactCardTitle.copy(fontSize = 17.sp, fontWeight = FontWeight.SemiBold),
        color = SabqTheme.colors.ink,
        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
        modifier = Modifier.fillMaxWidth(),
    )
}

// MARK: - Profile section

@Composable
private fun ProfileSection(
    user: User?,
    onLoginClick: () -> Unit,
    onEditProfileClick: () -> Unit,
    onChangePasswordClick: () -> Unit,
    onSubmitOpinionClick: () -> Unit,
    onSubmitNewsClick: () -> Unit,
    onNotificationsClick: () -> Unit,
) {
    SurfaceCard(accent = SabqTheme.colors.primaryEnd) {
        if (user != null) {
            SignedInProfile(
                user = user,
                onEditProfileClick = onEditProfileClick,
                onChangePasswordClick = onChangePasswordClick,
                onSubmitOpinionClick = onSubmitOpinionClick,
                onSubmitNewsClick = onSubmitNewsClick,
                onNotificationsClick = onNotificationsClick,
            )
        } else {
            SignedOutPrompt(onLoginClick = onLoginClick)
        }
    }
}

@Composable
private fun SignedInProfile(
    user: User,
    onEditProfileClick: () -> Unit,
    onChangePasswordClick: () -> Unit,
    onSubmitOpinionClick: () -> Unit,
    onSubmitNewsClick: () -> Unit,
    onNotificationsClick: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        // Identity row: avatar + name + verified + role + email
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            ProfileAvatar(user = user, size = 64.dp)

            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        text = user.displayName,
                        style = SabqTheme.typography.compactCardTitle.copy(
                            fontSize = 17.sp,
                            fontWeight = FontWeight.Bold,
                            color = SabqTheme.colors.ink,
                        ),
                    )
                    if (user.isVerified) {
                        Icon(
                            imageVector = Icons.Filled.Verified,
                            contentDescription = "موثّق",
                            tint = SabqTheme.colors.primaryEnd,
                            modifier = Modifier.size(14.dp),
                        )
                    }
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = roleIcon(user.primaryRoleKey),
                        contentDescription = null,
                        tint = SabqTheme.colors.primaryEnd,
                        modifier = Modifier.size(11.dp),
                    )
                    Text(
                        text = user.localizedRole,
                        style = SabqTheme.typography.metaSmall.copy(
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = SabqTheme.colors.primaryEnd,
                        ),
                    )
                }

                user.email?.takeIf { it.isNotBlank() }?.let { email ->
                    Text(
                        text = email,
                        style = SabqTheme.typography.metaSmall.copy(
                            fontSize = 12.sp,
                            color = SabqTheme.colors.secondaryInk,
                        ),
                        maxLines = 1,
                    )
                }
            }
        }

        // Job title + department row (when set, and not duplicate of role)
        user.jobTitle?.takeIf { it.isNotBlank() && it != user.localizedRole }?.let { title ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    imageVector = Icons.Filled.Business,
                    contentDescription = null,
                    tint = SabqTheme.colors.tertiaryInk,
                    modifier = Modifier.size(12.dp),
                )
                Text(
                    text = title,
                    style = SabqTheme.typography.metaSmall.copy(
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Medium,
                        color = SabqTheme.colors.secondaryInk,
                    ),
                )
                user.department?.takeIf { it.isNotBlank() }?.let { dept ->
                    Text(
                        text = "·",
                        style = SabqTheme.typography.metaSmall.copy(color = SabqTheme.colors.tertiaryInk),
                    )
                    Text(
                        text = dept,
                        style = SabqTheme.typography.metaSmall.copy(
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            color = SabqTheme.colors.secondaryInk,
                        ),
                    )
                }
            }
        }

        // Bio (3 lines max)
        user.bio?.takeIf { it.isNotBlank() }?.let { bio ->
            Text(
                text = bio,
                style = SabqTheme.typography.meta.copy(
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Normal,
                    color = SabqTheme.colors.secondaryInk,
                ),
                maxLines = 3,
            )
        }

        // Email not verified warning (orange)
        if (user.emailVerified == false) {
            EmailNotVerifiedWarning()
        }

        // Edit profile capsule
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.10f))
                    .clickable { onEditProfileClick() }
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    imageVector = Icons.Filled.Edit,
                    contentDescription = null,
                    tint = SabqTheme.colors.primaryEnd,
                    modifier = Modifier.size(13.dp),
                )
                Text(
                    text = "تعديل الملف الشخصي",
                    style = SabqTheme.typography.metaSmall.copy(
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = SabqTheme.colors.primaryEnd,
                    ),
                )
            }
            Spacer(modifier = Modifier.weight(1f))
        }

        // Role-gated submission cards
        SubmissionCards(
            user = user,
            onSubmitOpinionClick = onSubmitOpinionClick,
            onSubmitNewsClick = onSubmitNewsClick,
            onNotificationsClick = onNotificationsClick,
        )

        // Change password row (inside profile card per iOS)
        AccountActionsRow(onChangePasswordClick = onChangePasswordClick)
    }
}

@Composable
private fun EmailNotVerifiedWarning() {
    val orange = Color(red = 0.95f, green = 0.55f, blue = 0.20f)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(orange.copy(alpha = 0.08f))
            .padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(
            imageVector = Icons.Filled.WarningAmber,
            contentDescription = null,
            tint = orange,
            modifier = Modifier.size(13.dp),
        )
        Text(
            text = "لم يتم تأكيد البريد الإلكتروني بعد",
            style = SabqTheme.typography.metaSmall.copy(
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                color = orange,
            ),
        )
    }
}

@Composable
private fun AccountActionsRow(onChangePasswordClick: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        HorizontalDivider(
            color = SabqTheme.colors.outline.copy(alpha = 0.5f),
            thickness = 0.5.dp,
        )
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { onChangePasswordClick() }
                .padding(vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Icon(
                imageVector = Icons.Filled.LockReset,
                contentDescription = null,
                tint = SabqTheme.colors.primaryEnd,
                modifier = Modifier.size(14.dp),
            )
            Text(
                text = "تغيير كلمة المرور",
                style = SabqTheme.typography.metaSmall.copy(
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = SabqTheme.colors.ink,
                ),
                modifier = Modifier.weight(1f),
            )
            Icon(
                imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
                contentDescription = null,
                tint = SabqTheme.colors.tertiaryInk,
                modifier = Modifier.size(12.dp),
            )
        }
    }
}

// MARK: - Submission cards (role-gated)

@Composable
private fun SubmissionCards(
    user: User,
    onSubmitOpinionClick: () -> Unit,
    onSubmitNewsClick: () -> Unit,
    onNotificationsClick: () -> Unit,
) {
    val writerVisible = user.isWriter || user.isAdminLike
    val reporterVisible = user.isReporter || user.isAdminLike

    if (!writerVisible && !reporterVisible) return

    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier.padding(top = 4.dp),
    ) {
        if (writerVisible) {
            SubmissionCard(
                title = "إرسال مقالة للنشر",
                subtitle = "اكتب رأيك أو مقالتك وسنراجعها للنشر",
                icon = Icons.Filled.Edit,
                tint = SabqTheme.colors.primaryEnd,
                onClick = onSubmitOpinionClick,
            )
        }
        if (reporterVisible) {
            SubmissionCard(
                title = "إرسال خبر",
                subtitle = "أرسل خبرك مع الصور — يصل لغرفة الأخبار",
                icon = Icons.Outlined.Article,
                tint = SabqTheme.colors.coral,
                onClick = onSubmitNewsClick,
            )
        }
        SubmissionCard(
            title = "إشعاراتي التحريرية",
            subtitle = "متابعة جدولة ونشر ومراجعة محتواك",
            icon = Icons.Filled.Notifications,
            tint = SabqTheme.colors.teal,
            onClick = onNotificationsClick,
        )
    }
}

@Composable
private fun SubmissionCard(
    title: String,
    subtitle: String,
    icon: ImageVector,
    @Suppress("UNUSED_PARAMETER") tint: Color,
    onClick: () -> Unit,
) {
    // داخل بطاقة الملف: صف بلا خلفية ملوّنة، أيقونة زرقاء فقط (هوية «مكتب سبق»).
    ProfileEntryContent(title = title, subtitle = subtitle, icon = icon, onClick = onClick)
}

@Composable
private fun ProfileAvatar(user: User, size: Dp) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val avatarUrl = user.avatarUrl?.takeIf { it.isNotBlank() }
    Box(
        modifier = Modifier
            .size(size)
            .clip(CircleShape)
            .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.15f)),
        contentAlignment = Alignment.Center,
    ) {
        if (avatarUrl != null) {
            SubcomposeAsyncImage(
                model = ImageRequest.Builder(context)
                    .data(avatarUrl)
                    .crossfade(true)
                    .build(),
                contentDescription = user.displayName,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(size),
                loading = { AvatarInitial(user = user, size = size) },
                error = { AvatarInitial(user = user, size = size) },
            )
        } else {
            AvatarInitial(user = user, size = size)
        }
    }
}

@Composable
private fun AvatarInitial(user: User, size: Dp) {
    Text(
        text = user.displayName.take(1),
        style = SabqTheme.typography.cardTitle.copy(
            fontSize = (size.value * 0.38f).sp,
            fontWeight = FontWeight.Bold,
            color = SabqTheme.colors.primaryEnd,
        ),
    )
}

@Composable
private fun SignedOutPrompt(onLoginClick: () -> Unit) {
    // iOS: صورة رمزية دائرية، «حسابك في سبق» ووصف قصير، ثم زر دخول ممتلئ.
    Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Box(
                modifier = Modifier
                    .size(56.dp)
                    .clip(CircleShape)
                    .background(SabqTheme.colors.softFill),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Filled.Person,
                    contentDescription = null,
                    tint = SabqTheme.colors.secondaryInk,
                    modifier = Modifier.size(26.dp),
                )
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = "حسابك في سبق",
                    style = SabqTheme.typography.compactCardTitle.copy(fontSize = 18.sp, fontWeight = FontWeight.Bold),
                    color = SabqTheme.colors.ink,
                )
                Text(
                    text = "احفظ أخبارك وتابع اهتماماتك عبر أجهزتك.",
                    style = SabqTheme.typography.meta,
                    color = SabqTheme.colors.secondaryInk,
                )
            }
        }

        val shape = RoundedCornerShape(SabqTheme.dimens.buttonRadius)
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(shape)
                .background(SabqTheme.colors.primaryEnd, shape)
                .clickable { onLoginClick() }
                .heightIn(min = 48.dp)
                .padding(vertical = 12.dp),
            horizontalArrangement = Arrangement.Center,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = "تسجيل الدخول",
                style = SabqTheme.typography.ctaButton,
                color = Color.White,
            )
            Spacer(modifier = Modifier.size(8.dp))
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ArrowForward,
                contentDescription = null,
                tint = Color.White,
                modifier = Modifier.size(16.dp),
            )
        }
    }
}

// MARK: - Profile completion banner

/** "أكمل بياناتك" banner — mirrors iOS PR #58. The two CTAs are gated
 *  independently so the whole thing collapses gracefully as the user
 *  fills in pieces. */
@Composable
private fun ProfileCompletionBanner(
    needsBasics: Boolean,
    needsInterests: Boolean,
    onEditProfileClick: () -> Unit,
    onPickInterestsClick: () -> Unit,
) {
    if (!needsBasics && !needsInterests) return

    val outerShape = RoundedCornerShape(12.dp)
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(outerShape)
            .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.06f), outerShape)
            .border(BorderStroke(1.dp, SabqTheme.colors.primaryEnd.copy(alpha = 0.18f)), outerShape)
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(32.dp)
                    .clip(CircleShape)
                    .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.12f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Filled.AutoAwesome,
                    contentDescription = null,
                    tint = SabqTheme.colors.primaryEnd,
                    modifier = Modifier.size(18.dp),
                )
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(
                    text = "أكمل بياناتك",
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold,
                    color = SabqTheme.colors.ink,
                )
                val hint = when {
                    needsBasics && needsInterests -> "ساعدنا نقدّم لك تجربة شخصية أذكى"
                    needsBasics -> "أكمل بياناتك الشخصية لتجربة أدق"
                    else -> "اختر اهتماماتك لنرشّح لك ما يهمّك"
                }
                Text(
                    text = hint,
                    fontSize = 12.sp,
                    color = SabqTheme.colors.secondaryInk,
                    maxLines = 2,
                )
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (needsBasics) {
                ProfileCompletionCTA(
                    label = "البيانات الشخصية",
                    icon = Icons.Filled.PersonOutline,
                    isPrimary = true,
                    onClick = onEditProfileClick,
                    modifier = Modifier.weight(1f),
                )
            }
            if (needsInterests) {
                ProfileCompletionCTA(
                    label = "اهتماماتك",
                    icon = Icons.Filled.Tune,
                    isPrimary = !needsBasics, // standalone interest CTA becomes the filled primary
                    onClick = onPickInterestsClick,
                    modifier = Modifier.weight(1f),
                )
            }
        }
    }
}

@Composable
private fun ProfileCompletionCTA(
    label: String,
    icon: ImageVector,
    isPrimary: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val shape = RoundedCornerShape(9.dp)
    val bg = if (isPrimary) SabqTheme.colors.primaryEnd else SabqTheme.colors.primaryEnd.copy(alpha = 0.10f)
    val fg = if (isPrimary) Color.White else SabqTheme.colors.primaryEnd
    Row(
        modifier = modifier
            .clip(shape)
            .background(bg, shape)
            .border(
                BorderStroke(
                    width = if (isPrimary) 0.dp else 1.dp,
                    color = if (isPrimary) Color.Transparent else SabqTheme.colors.primaryEnd.copy(alpha = 0.35f),
                ),
                shape,
            )
            .clickable { onClick() }
            .padding(vertical = 9.dp, horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = fg,
            modifier = Modifier.size(12.dp),
        )
        Text(
            text = label,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = fg,
            modifier = Modifier.weight(1f, fill = false),
        )
    }
}

// MARK: - Dashboard entry

@Composable
private fun DashboardEntryRow(
    title: String = "لوحة الكاتب",
    subtitle: String = "خطوتك التالية، ومقالاتي، وأدائي",
    icon: ImageVector = Icons.Filled.BarChart,
    onClick: () -> Unit,
) {
    ProfileEntryRow(title = title, subtitle = subtitle, icon = icon, onClick = onClick)
}

/** مدخل على سطح أبيض بظل خفيف — صفوف «حسابي» بنمط iOS. */
@Composable
private fun ProfileEntryRow(title: String, subtitle: String, icon: ImageVector, onClick: () -> Unit) {
    val shape = RoundedCornerShape(SabqTheme.dimens.cardRadius)
    Box(
        Modifier
            .fillMaxWidth()
            .sabqNewsSurface(shape)
            .background(SabqTheme.colors.surface, shape)
            .padding(horizontal = 16.dp),
    ) {
        ProfileEntryContent(title = title, subtitle = subtitle, icon = icon, onClick = onClick)
    }
}

/** محتوى الصف: مربع أيقونة أزرق هادئ، العنوان والوصف، وسهم يشير لليسار. */
@Composable
private fun ProfileEntryContent(title: String, subtitle: String, icon: ImageVector, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(SabqTheme.colors.primaryEnd.copy(alpha = 0.12f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(imageVector = icon, contentDescription = null, tint = SabqTheme.colors.primaryEnd, modifier = Modifier.size(18.dp))
        }
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = SabqTheme.typography.compactCardTitle.copy(fontWeight = FontWeight.SemiBold), color = SabqTheme.colors.ink)
            Text(subtitle, style = SabqTheme.typography.meta, color = SabqTheme.colors.secondaryInk, maxLines = 2)
        }
        Icon(
            imageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
            contentDescription = null,
            tint = SabqTheme.colors.tertiaryInk,
            modifier = Modifier.size(18.dp),
        )
    }
}

// MARK: - Loyalty entry

@Composable
private fun LoyaltyEntryRow(onClick: () -> Unit) {
    ProfileEntryRow(title = "نقاطي والمكافآت", subtitle = "تابع مستواك واستبدل نقاطك", icon = Icons.Filled.EmojiEvents, onClick = onClick)
}

@Composable
private fun PressCardEntryRow(onClick: () -> Unit) {
    ProfileEntryRow(title = "بطاقتي الصحفية", subtitle = "أصدر بطاقتك الرسمية من سبق", icon = Icons.Filled.Badge, onClick = onClick)
}

@Composable
private fun SabqPlusEntryRow(onClick: () -> Unit) {
    ProfileEntryRow(title = "سبق بلس (معاينة)", subtitle = "معاينة داخلية — نقاطك بالريال وقسائم الشركاء", icon = Icons.Filled.Diamond, onClick = onClick)
}

@Composable
private fun RevisionsBadgeCard(count: Int, onClick: () -> Unit) {
    val amber = Color(0xFFF29E33)
    val shape = RoundedCornerShape(SabqTheme.dimens.cardRadius)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(shape)
            .background(amber.copy(alpha = 0.05f), shape)
            .border(BorderStroke(0.5.dp, amber.copy(alpha = 0.20f)), shape)
            .clickable { onClick() }
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Box(
            modifier = Modifier
                .size(44.dp)
                .clip(RoundedCornerShape(12.dp))
                .background(amber.copy(alpha = 0.14f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(
                imageVector = Icons.Filled.EditNote,
                contentDescription = null,
                tint = amber,
                modifier = Modifier.size(19.dp),
            )
        }
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(
                    text = "مقالات تنتظر التعديل",
                    style = SabqTheme.typography.compactCardTitle.copy(
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Black,
                        color = SabqTheme.colors.ink,
                    ),
                )
                Text(
                    text = "$count",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Black,
                    color = Color.White,
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(amber)
                        .padding(horizontal = 6.dp, vertical = 2.dp),
                )
            }
            Text(
                text = "أعد إرسالها بعد معالجة ملاحظات المراجع",
                style = SabqTheme.typography.metaSmall.copy(
                    fontSize = 12.sp,
                    color = SabqTheme.colors.secondaryInk,
                ),
            )
        }
        Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = null,
            tint = SabqTheme.colors.secondaryInk,
            modifier = Modifier.size(13.dp),
        )
    }
}

// مدخل مركز التوقّعات — نفس بنية LoyaltyEntryRow
@Composable
private fun PredictionsEntryRow(onClick: () -> Unit) {
    ProfileEntryRow(title = "توقّعات البطولات", subtitle = "توقّع نتائج المباريات وتنافس على النقاط والجوائز", icon = Icons.Filled.SportsSoccer, onClick = onClick)
}

// MARK: - Display

@Composable
private fun DisplaySection(viewModel: SettingsViewModel, settings: com.sabq.smart.data.AppSettings) {
    SurfaceCard {
        SectionHeader(
            title = "العرض",
            subtitle = "تخصيص مظهر التطبيق",
            icon = Icons.Filled.PhotoCamera,
            tint = SabqTheme.colors.primaryEnd,
        )

        // المظهر: نظام الجهاز / فاتح / داكن (iOS AppAppearance).
        val appearance = when {
            settings.followsSystemDark -> 0
            settings.isDarkMode -> 2
            else -> 1
        }
        SettingBlockTitle("المظهر", "اختر مظهر التطبيق أو اتبع إعداد الجهاز")
        SabqSegmented(
            options = listOf("نظام الجهاز", "فاتح", "داكن"),
            selected = appearance,
            onSelect = { i ->
                when (i) {
                    0 -> viewModel.setFollowsSystem(true)
                    1 -> { viewModel.setFollowsSystem(false); viewModel.setDarkMode(false) }
                    else -> { viewModel.setFollowsSystem(false); viewModel.setDarkMode(true) }
                }
            },
        )
        com.sabq.smart.ui.components.SabqRowDivider()

        // حجم الخط بشارة «N نقطة» ومعاينة على سطح سماوي (iOS).
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.Top) {
                Column(Modifier.weight(1f)) {
                    SettingBlockTitle("حجم الخط", "تحكّم بحجم النص داخل المقالات")
                }
                com.sabq.smart.ui.components.SabqCategoryPill(title = "${settings.articleFontSize.toInt()} نقطة")
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("أ", style = SabqTheme.typography.meta, color = SabqTheme.colors.tertiaryInk)
                Slider(
                    value = settings.articleFontSize,
                    onValueChange = { viewModel.setFontSize(it) },
                    valueRange = 14f..24f,
                    steps = 9,
                    modifier = Modifier.weight(1f),
                    colors = SliderDefaults.colors(
                        thumbColor = SabqTheme.colors.primaryEnd,
                        activeTrackColor = SabqTheme.colors.primaryEnd,
                        inactiveTrackColor = SabqTheme.colors.chipFill,
                        activeTickColor = Color.Transparent,
                        inactiveTickColor = Color.Transparent,
                    ),
                )
                Text("أ", style = SabqTheme.typography.sectionHeader, color = SabqTheme.colors.ink)
            }
            val previewShape = RoundedCornerShape(SabqTheme.dimens.cardRadius)
            Text(
                text = "معاينة حجم الخط في المقالات الإخبارية لتجربة قراءة مريحة وواضحة.",
                style = SabqTheme.typography.body.copy(fontSize = settings.articleFontSize.sp),
                color = SabqTheme.colors.ink,
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(previewShape)
                    .background(SabqTheme.colors.skyTint, previewShape)
                    .padding(16.dp),
            )
        }
    }
}

@Composable
private fun SettingBlockTitle(title: String, subtitle: String) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(title, style = SabqTheme.typography.compactCardTitle.copy(fontWeight = FontWeight.SemiBold), color = SabqTheme.colors.ink)
        Text(subtitle, style = SabqTheme.typography.meta, color = SabqTheme.colors.secondaryInk)
    }
}

/** مبدّل مقاطع بنمط iOS: مسار رمادي هادئ والمحدد بلون الأساس. */
@Composable
private fun SabqSegmented(options: List<String>, selected: Int, onSelect: (Int) -> Unit) {
    val track = RoundedCornerShape(SabqTheme.dimens.cardRadius)
    Row(
        Modifier
            .fillMaxWidth()
            .clip(track)
            .background(SabqTheme.colors.paleFill, track)
            .selectableGroup()
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        options.forEachIndexed { i, label ->
            val isOn = i == selected
            val pill = RoundedCornerShape(12.dp)
            Box(
                Modifier
                    .weight(1f)
                    .clip(pill)
                    .background(if (isOn) SabqTheme.colors.primaryEnd else Color.Transparent, pill)
                    // يعلن TalkBack الخيار المحدد كما يفعل iOS بـ .isSelected.
                    .selectable(selected = isOn, role = Role.RadioButton, onClick = { onSelect(i) })
                    .heightIn(min = 40.dp)
                    .padding(vertical = 10.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    label,
                    style = SabqTheme.typography.meta.copy(fontWeight = FontWeight.SemiBold),
                    color = if (isOn) Color.White else SabqTheme.colors.secondaryInk,
                )
            }
        }
    }
}

@Composable
private fun AccentDot(
    accent: SabqAccent,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val isDark = SabqTheme.colors.isDark
    val color = if (isDark) accent.dark else accent.light
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            modifier = Modifier
                .size(40.dp)
                .clip(CircleShape)
                .background(color)
                .border(
                    width = if (selected) 3.dp else 0.dp,
                    color = Color.White,
                    shape = CircleShape,
                )
                .clickable { onClick() },
        )
        Text(
            text = accent.arabicName,
            style = SabqTheme.typography.metaSmall.copy(
                fontSize = 11.sp,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                color = if (selected) color else SabqTheme.colors.tertiaryInk,
            ),
        )
    }
}

@Composable
private fun AnalyticsConsentSection(
    allowed: Boolean,
    onChange: (Boolean) -> Unit,
) {
    SurfaceCard(accent = SabqTheme.colors.teal) {
        SectionHeader(
            title = "الخصوصية والقياس",
            subtitle = "تحكم في قياس الاستخدام لتحسين التطبيق",
            icon = Icons.Filled.BarChart,
            tint = SabqTheme.colors.teal,
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            SmallSquareBadge(icon = Icons.Filled.Security, tint = SabqTheme.colors.teal)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(
                    text = "السماح بتحليلات الاستخدام",
                    style = SabqTheme.typography.cardTitle.copy(
                        fontSize = 15.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = SabqTheme.colors.ink,
                    ),
                )
                Text(
                    text = "قد يرتبط بمعرف حسابك عند تسجيل الدخول، ولا يرسل الاسم أو البريد أو الهاتف",
                    style = SabqTheme.typography.metaSmall.copy(fontSize = 13.sp, color = SabqTheme.colors.secondaryInk),
                )
            }
            Switch(
                checked = allowed,
                onCheckedChange = onChange,
                colors = SwitchDefaults.colors(
                    checkedThumbColor = Color.White,
                    checkedTrackColor = SabqTheme.colors.teal,
                    uncheckedThumbColor = Color.White,
                    uncheckedTrackColor = SabqTheme.colors.outline,
                ),
            )
        }
    }
}

// MARK: - Subscription

@Composable
private fun SubscriptionSection(onNewsletterClick: () -> Unit) {
    SurfaceCard(accent = SabqTheme.colors.teal) {
        SectionHeader(
            title = "اشتراكات",
            subtitle = "ابقَ على اطلاع دائم",
            icon = Icons.Filled.Email,
            tint = SabqTheme.colors.teal,
        )
        SettingsRow(
            title = "النشرة البريدية",
            subtitle = "اشترك في ملخص الأخبار اليومي",
            icon = Icons.Filled.Inbox,
            tint = SabqTheme.colors.teal,
            onClick = onNewsletterClick,
        )
    }
}

// MARK: - About

@Composable
private fun AboutSection(
    onPrivacyClick: () -> Unit,
    onTermsClick: () -> Unit,
    onAiTeamClick: () -> Unit,
    onOpenWebsite: () -> Unit,
    onOpenTwitter: () -> Unit,
    onContactClick: () -> Unit,
) {
    SurfaceCard(accent = SabqTheme.colors.primaryEnd) {
        SectionHeader(
            title = "عن سبق",
            subtitle = "صحيفة إلكترونية سعودية",
            icon = Icons.Filled.Campaign,
            tint = SabqTheme.colors.primaryEnd,
        )
        Text(
            text = "سبق.. حيث يلتقي الخبر الموثوق بذكاء المستقبل ✨. تغطية لحظية لا تتوقف، بتقنيات الذكاء الاصطناعي وأقلام محررين من قلب الحدث.",
            style = SabqTheme.typography.body.copy(
                fontSize = 15.sp,
                color = SabqTheme.colors.secondaryInk,
            ),
        )
        // كما في iOS: «عقل سبق» يضم فريق سبق الذكي ضمن أقسامه.
        SettingsRow(
            title = "عقل سبق",
            subtitle = "منظومة الذكاء في سبق وفريقها الرقمي — والقرار للمحرر",
            icon = Icons.Filled.Psychology,
            tint = SabqTheme.colors.primaryEnd,
            onClick = onAiTeamClick,
        )
        SettingsRow(
            title = "خصوصيتك أولاً",
            subtitle = "كيف نحمي بياناتك الشخصية؟",
            icon = Icons.Filled.Security,
            tint = SabqTheme.colors.leaf,
            onClick = onPrivacyClick,
        )
        SettingsRow(
            title = "شروط الاستخدام",
            subtitle = "اعرف حقوقك وحقوقنا",
            icon = Icons.Filled.Description,
            tint = SabqTheme.colors.sky,
            onClick = onTermsClick,
        )
        SettingsRow(
            title = "اقرأ أكثر على موقعنا",
            subtitle = "sabq.org",
            icon = Icons.Filled.Language,
            tint = SabqTheme.colors.primaryEnd,
            trailingIcon = Icons.AutoMirrored.Filled.OpenInNew,
            onClick = onOpenWebsite,
        )
        SettingsRow(
            title = "تابعنا على إكس",
            subtitle = "@sabqorg آخر الأخبار لحظة بلحظة",
            icon = Icons.Filled.AlternateEmail,
            tint = SabqTheme.colors.sky,
            trailingIcon = Icons.AutoMirrored.Filled.OpenInNew,
            onClick = onOpenTwitter,
        )
        SettingsRow(
            title = "راسلنا",
            subtitle = "آراؤك تهمنا، نرد في أقرب وقت",
            icon = Icons.Filled.Email,
            tint = SabqTheme.colors.teal,
            onClick = onContactClick,
        )
    }
}

// MARK: - Danger

@Composable
private fun AccountDangerSection(
    onClearDataClick: () -> Unit,
    onDeleteAccountClick: () -> Unit,
    onLogoutClick: () -> Unit,
) {
    SurfaceCard(accent = SabqTheme.colors.coral) {
        SectionHeader(
            title = "منطقة الخطر",
            subtitle = "إجراءات تخصّ حسابك وبياناتك",
            icon = Icons.Filled.WarningAmber,
            tint = SabqTheme.colors.coral,
        )
        DangerRow(
            title = "مسح البيانات المحلية",
            subtitle = "إزالة المقالات المحفوظة وعمليات البحث والكلمات المتابعة من هذا الجهاز. لن يتأثر حسابك.",
            icon = Icons.Filled.Inbox,
            onClick = onClearDataClick,
        )
        DangerRow(
            title = "حذف الحساب",
            subtitle = "حذف نهائي لحسابك وكل بياناتك من سبق. لا يمكن التراجع عن هذه الخطوة.",
            icon = Icons.Filled.PersonOff,
            onClick = onDeleteAccountClick,
        )
        DangerRow(
            title = "تسجيل الخروج",
            subtitle = "إنهاء جلستك على هذا الجهاز. يمكنك تسجيل الدخول مجددًا في أي وقت.",
            icon = Icons.Filled.Logout,
            onClick = onLogoutClick,
        )
    }
}

@Composable
private fun DangerRow(
    title: String,
    subtitle: String,
    icon: ImageVector,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SmallSquareBadge(icon = icon, tint = SabqTheme.colors.coral)
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = title,
                style = SabqTheme.typography.cardTitle.copy(
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = SabqTheme.colors.coral,
                ),
            )
            Text(
                text = subtitle,
                style = SabqTheme.typography.metaSmall.copy(
                    fontSize = 13.sp,
                    color = SabqTheme.colors.secondaryInk,
                ),
            )
        }
        Icon(
            imageVector = Icons.AutoMirrored.Filled.ArrowBack,
            contentDescription = null,
            tint = SabqTheme.colors.tertiaryInk,
            modifier = Modifier.size(13.dp),
        )
    }
}

// MARK: - App info

@Composable
private fun AppInfoSection() {
    // iOS appInfoSection: الشعار 44 بشفافية 0.9، الإصدار 12، ثم «صنع بكل حب».
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 12.dp, bottom = 16.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Image(
            painter = painterResource(id = R.drawable.sabq_logo),
            contentDescription = "سبق",
            contentScale = ContentScale.Fit,
            modifier = Modifier.height(44.dp).alpha(0.9f),
        )
        Text(
            text = "الإصدار ${com.sabq.smart.BuildConfig.VERSION_NAME} (${com.sabq.smart.BuildConfig.VERSION_CODE})",
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            color = SabqTheme.colors.tertiaryInk,
        )
        Text(
            text = "صنع بكل حب في السعودية 🇸🇦",
            fontSize = 12.sp,
            color = SabqTheme.colors.secondaryInk,
        )
    }
}

// MARK: - «حسابي» بنمط iOS (Soft Bento)

/** عنوان الشاشة الكبير «حسابي» وزر «تعديل» للمسجّل (iOS navigationTitle + toolbar). */
@Composable
private fun AccountTitleBar(showEdit: Boolean, onEditClick: () -> Unit) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            "حسابي",
            fontSize = 32.sp,
            fontWeight = FontWeight.Bold,
            color = SabqTheme.colors.ink,
            modifier = Modifier.weight(1f).semantics { heading() },
        )
        if (showEdit) {
            Row(
                modifier = Modifier
                    .heightIn(min = 44.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(onClickLabel = "تعديل الملف الشخصي", onClick = onEditClick)
                    .padding(horizontal = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Icon(Icons.Filled.EditNote, contentDescription = null, tint = SabqTheme.colors.primaryEnd, modifier = Modifier.size(18.dp))
                Text("تعديل", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.primaryEnd)
            }
        }
    }
}

@Composable
private fun AccountHeroSignedIn(
    user: User,
    onEditProfileClick: () -> Unit,
    onPickInterestsClick: () -> Unit,
    onLoyaltyClick: () -> Unit,
    onPressCardClick: () -> Unit,
) {
    AccountHeroSurface {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            // صورة 62 داخل حلقة متدرجة سماوية (iOS profileAvatar).
            Box(
                Modifier
                    .size(62.dp)
                    .clip(CircleShape)
                    .background(Brush.linearGradient(listOf(SabqTheme.colors.brandSky, SabqTheme.colors.primaryEnd))),
                contentAlignment = Alignment.Center,
            ) {
                Box(Modifier.size(57.dp).clip(CircleShape).background(SabqTheme.colors.surface), contentAlignment = Alignment.Center) {
                    ProfileAvatar(user = user, size = 57.dp)
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(user.displayName, fontSize = 20.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink, maxLines = 2)
                    if (user.isVerified) {
                        Icon(Icons.Filled.Verified, contentDescription = "حساب موثّق", tint = AccountPalette.heroBlueBright, modifier = Modifier.size(17.dp))
                    }
                }
                user.email?.takeIf { it.isNotBlank() }?.let { email ->
                    Text(
                        email,
                        fontSize = 12.5.sp,
                        color = SabqTheme.colors.secondaryInk,
                        maxLines = 1,
                        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                    )
                }
                val inNewsroom = user.isWriter || user.isReporter || user.isAdminLike || !user.department.isNullOrBlank()
                Row(Modifier.padding(top = 2.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        user.localizedRole,
                        fontSize = 11.5.sp,
                        fontWeight = FontWeight.Bold,
                        color = SabqTheme.colors.primaryEnd,
                        maxLines = 1,
                        modifier = Modifier.clip(CircleShape).background(AccountPalette.brandBg).padding(horizontal = 10.dp, vertical = 3.dp),
                    )
                    if (inNewsroom) {
                        Text(
                            "هيئة التحرير",
                            fontSize = 11.5.sp,
                            fontWeight = FontWeight.Medium,
                            color = SabqTheme.colors.secondaryInk,
                            modifier = Modifier.clip(CircleShape).background(SabqTheme.colors.chipFill).padding(horizontal = 9.dp, vertical = 3.dp),
                        )
                    }
                }
            }
        }

        user.bio?.takeIf { it.isNotBlank() }?.let { bio ->
            Text(bio, fontSize = 13.5.sp, color = SabqTheme.colors.secondaryInk, maxLines = 3)
        }

        if (user.emailVerified == false) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(SabqTheme.colors.gold.copy(alpha = 0.10f))
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(Icons.Filled.Warning, contentDescription = null, tint = SabqTheme.colors.gold, modifier = Modifier.size(15.dp))
                Text("لم يتم تأكيد البريد الإلكتروني بعد", fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold, color = SabqTheme.colors.gold)
            }
        }

        val needsBasics = !user.hasMinimumBasicProfile
        val needsInterests = !user.hasAtLeastOneInterest
        if (needsBasics || needsInterests) {
            val shape = RoundedCornerShape(16.dp)
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(shape)
                    .background(SabqTheme.colors.surface)
                    .border(1.dp, AccountPalette.cardBorder, shape)
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Filled.AutoAwesome, contentDescription = null, tint = SabqTheme.colors.primaryEnd, modifier = Modifier.size(16.dp))
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text("أكمل بياناتك", fontSize = 14.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
                        Text(
                            when {
                                needsBasics && needsInterests -> "ساعدنا نقدّم لك تجربة شخصية أذكى"
                                needsBasics -> "أكمل بياناتك الشخصية لتجربة أدق"
                                else -> "اختر اهتماماتك لنرشّح لك ما يهمّك"
                            },
                            fontSize = 12.sp,
                            color = SabqTheme.colors.secondaryInk,
                            maxLines = 2,
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (needsBasics) {
                        CompletionButton("البيانات الشخصية", Icons.Filled.Badge, filled = true, onClick = onEditProfileClick, modifier = Modifier.weight(1f))
                    }
                    if (needsInterests) {
                        CompletionButton("اهتماماتك", Icons.Filled.Tune, filled = !needsBasics, onClick = onPickInterestsClick, modifier = Modifier.weight(1f))
                    }
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth().height(androidx.compose.foundation.layout.IntrinsicSize.Max),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            MemberMiniCard(
                title = "نقاطي والمكافآت",
                subtitle = "تابع مستواك واستبدل نقاطك",
                icon = Icons.Filled.Star,
                iconBg = AccountPalette.amberBg,
                iconFg = AccountPalette.amberFg,
                trailingPill = null,
                onClick = onLoyaltyClick,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
            MemberMiniCard(
                title = "بطاقتي الصحفية",
                subtitle = "أضفها إلى Google Wallet",
                icon = Icons.Filled.CreditCard,
                iconBg = AccountPalette.brandBg,
                iconFg = SabqTheme.colors.primaryEnd,
                trailingPill = "Wallet",
                onClick = onPressCardClick,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            )
        }
    }
}

@Composable
private fun AccountHeroGuest(onLoginClick: () -> Unit) {
    AccountHeroSurface {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            Box(
                Modifier
                    .size(56.dp)
                    .clip(CircleShape)
                    .background(Brush.linearGradient(listOf(SabqTheme.colors.brandSky, SabqTheme.colors.primaryEnd))),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Filled.Person, contentDescription = null, tint = Color.White, modifier = Modifier.size(28.dp))
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("أهلاً بك في سبق", fontSize = 19.sp, fontWeight = FontWeight.Bold, color = SabqTheme.colors.ink)
                Text(
                    "سجّل دخولك لحفظ أخبارك، متابعة اهتماماتك، والاستفادة من نقاطك وبطاقتك الصحفية.",
                    fontSize = 13.sp,
                    color = SabqTheme.colors.secondaryInk,
                )
            }
        }
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clip(RoundedCornerShape(15.dp))
                .background(Brush.linearGradient(listOf(AccountPalette.heroBlueBright, SabqTheme.colors.primaryEnd)))
                .clickable(onClickLabel = "يفتح شاشة تسجيل الدخول", onClick = onLoginClick),
            horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.AutoMirrored.Filled.ArrowForward, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
            Text("تسجيل الدخول", fontSize = 15.sp, fontWeight = FontWeight.Bold, color = Color.White)
        }
    }
}

/** «عملي في سبق» ثم «معاينات» — iOS editorialAndAdminSection. */
@Composable
private fun WorkSection(
    user: User,
    me: com.sabq.smart.feature.editorial.EditorialMe?,
    pendingDecisions: Int?,
    waiting: Int,
    onAdminDashboardClick: () -> Unit,
    onSupervisorClick: () -> Unit,
    onMyNewsClick: () -> Unit,
    onDashboardClick: () -> Unit,
    onSabqPlusClick: () -> Unit,
) {
    val supervisorVisible = user.isPlatformAdmin || user.isAdminLike || me?.canNews == true
    // canReport في /me يشمل المحرر؛ «أخباري» لصاحب الأخبار الذي ليس محررًا.
    val reporterVisible = user.isReporter || (me?.canReport == true && me?.canNews != true)
    val writerVisible = user.isWriter || me?.canWrite == true
    if (supervisorVisible || reporterVisible || writerVisible) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            AccountSectionHeader("عملي في سبق")
            if (supervisorVisible) {
                if (user.isPlatformAdmin) {
                    WorkGradientBanner("لوحة التحكم", "ما ينتظر قرارك، والأخبار، والمؤشرات", pendingDecisions, onAdminDashboardClick)
                } else {
                    WorkGradientBanner("لوحة التحكم", "أخبار المراسلين وطلبات التعديل بانتظار قرارك", pendingDecisions, onSupervisorClick)
                }
            }
            if (reporterVisible || writerVisible) {
                AccountGroupCard {
                    if (reporterVisible) {
                        AccountRow(
                            title = "أخباري",
                            subtitle = "ما يحتاج تعديلك، وحالة أخبارك، وخبر جديد",
                            icon = Icons.Outlined.Newspaper,
                            iconBg = AccountPalette.brandBg,
                            iconFg = SabqTheme.colors.primaryEnd,
                            onClick = onMyNewsClick,
                            badgeText = if (!writerVisible && waiting > 0) "$waiting" else null,
                        )
                    }
                    if (reporterVisible && writerVisible) AccountRowDivider()
                    if (writerVisible) {
                        AccountRow(
                            title = "لوحة الكاتب",
                            subtitle = "خطوتك التالية، ومقالاتي، وأدائي",
                            icon = Icons.Filled.EditNote,
                            iconBg = AccountPalette.indigoBg,
                            iconFg = AccountPalette.indigoFg,
                            onClick = onDashboardClick,
                            badgeText = if (waiting > 0) "$waiting" else null,
                        )
                    }
                }
            }
        }
    }
    if (user.isPlatformAdmin) {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            AccountSectionHeader("معاينات")
            AccountGroupCard {
                AccountRow("سبق بلس (معاينة)", "محاكاة الاستبدال عبر ولاء ون", Icons.Filled.Diamond, AccountPalette.amberBg, AccountPalette.amberFg, onSabqPlusClick)
            }
        }
    }
}

private fun interestsShortSubtitle(count: Int): String = when (count) {
    0 -> "اختر أقسامك"
    1 -> "قسم واحد"
    2 -> "قسمان"
    in 3..10 -> "$count أقسام"
    else -> "$count قسماً"
}

// MARK: - Shared atoms

@Composable
private fun SectionHeader(
    title: String,
    subtitle: String,
    @Suppress("UNUSED_PARAMETER") icon: ImageVector,
    @Suppress("UNUSED_PARAMETER") tint: Color,
) {
    // iOS: عنوان القسم 20 عريضًا ووصف قصير تحته، بلا مربع أيقونة.
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(text = title, style = SabqTheme.typography.sectionHeader, color = SabqTheme.colors.ink)
        Text(text = subtitle, style = SabqTheme.typography.meta, color = SabqTheme.colors.secondaryInk)
    }
}

@Composable
private fun SettingsRow(
    title: String,
    subtitle: String,
    icon: ImageVector,
    tint: Color,
    trailingIcon: ImageVector = Icons.AutoMirrored.Filled.KeyboardArrowRight,
    onClick: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        SmallSquareBadge(icon = icon, tint = tint)
        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Text(
                text = title,
                style = SabqTheme.typography.cardTitle.copy(
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = SabqTheme.colors.ink,
                ),
            )
            Text(
                text = subtitle,
                style = SabqTheme.typography.metaSmall.copy(
                    fontSize = 13.sp,
                    color = SabqTheme.colors.secondaryInk,
                ),
            )
        }
        Icon(
            imageVector = trailingIcon,
            contentDescription = null,
            tint = SabqTheme.colors.tertiaryInk,
            modifier = Modifier.size(13.dp),
        )
    }
}

@Composable
private fun SmallSquareBadge(icon: ImageVector, tint: Color) {
    Box(
        modifier = Modifier
            .size(34.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(tint.copy(alpha = 0.14f)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = tint,
            modifier = Modifier.size(15.dp),
        )
    }
}

// MARK: - Role icons

@Composable
private fun roleIcon(key: String?): ImageVector = when (key?.lowercase()) {
    "admin", "system_admin", "system-admin" -> Icons.Filled.AdminPanelSettings
    "editor", "editor_in_chief", "editor-in-chief",
    "senior_editor", "senior-editor",
    "managing_editor", "managing-editor",
    "editorial_manager", "editorial-manager",
    -> Icons.Filled.Edit
    "journalist", "reporter", "correspondent",
    "writer", "author",
    "article_writer", "article-writer",
    "article_author", "article-author",
    "opinion_author", "opinion-author",
    -> Icons.Outlined.Article
    "columnist" -> Icons.Filled.FormatQuote
    "photographer" -> Icons.Filled.Camera
    "moderator", "comments_moderator", "comments-moderator" -> Icons.Filled.Flag
    "publisher" -> Icons.Filled.Campaign
    "contributor" -> Icons.Filled.Send
    else -> Icons.Filled.CheckCircle
}
