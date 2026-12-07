import SwiftUI
import PhotosUI

import UIKit

struct SettingsView: View {
    /// "الإصدار {short} ({build})" sourced from the bundle's Info.plist,
    /// so the about-section label tracks the actual TestFlight / App
    /// Store build instead of the previously hard-coded "1.0.0".
    static var versionLabel: String {
        let info = Bundle.main.infoDictionary
        let short = info?["CFBundleShortVersionString"] as? String ?? "—"
        let build = info?["CFBundleVersion"] as? String ?? ""
        return build.isEmpty ? "الإصدار \(short)" : "الإصدار \(short) (\(build))"
    }

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(BookmarksStore.self) private var bookmarksStore
    @Environment(AuthStore.self) private var authStore
    /// Pending-revision count drives the "مقالات تنتظر التعديل" card
    /// visibility inside `submissionCards(for:)`.
    @Environment(ArticleRevisionsStore.self) private var revisionsStore
    @Environment(FollowedKeywordsStore.self) private var followedKeywords
    @AppStorage("appAppearance") private var appearanceRaw: String = AppAppearance.system.rawValue
    @AppStorage("articleFontSize") private var textSize: Double = Double(SabqType.articleBody.size)
    @AppStorage("homeCardStyle") private var cardStyleRaw: String = "classic"
    @AppStorage("sabq.analytics.consent") private var analyticsConsent = false
    @State private var showLogin = false
    @State private var showRoleDebug = false
    @State private var roleDebugMessage = ""
    @State private var showContact = false
    @State private var showNewsletter = false
    @State private var showEditProfile = false
    @State private var showInterestsPicker = false
    @State private var interestsCategories: [APICategory] = []
    @State private var showChangePassword = false
    @State private var showDeleteAccount = false
    @State private var showForgotPassword = false
    @State private var submissionKind: ArticleSubmissionKind?
    @State private var showClearDataConfirm = false
    @State private var showLogoutConfirm = false
    @State private var didClearData = false
    /// عدد ما ينتظر قرار المشرف، للشارة على مدخل «لوحة التحكم». فشله يخفي الشارة فقط.
    @State private var pendingDecisions: Int?
    /// قدرات الحساب من الخادم (/editorial/me، 12-07): تفتح اللوحة الصحيحة لأدوار
    /// مخصصة لا تعرفها قائمة الأسماء. غيابها (قارئ أو فشل) = أسماء الأدوار وحدها.
    @State private var editorialMe: EditorialMe?
    /// Live observable so the toggle reflects the current state +
    /// reacts to changes from elsewhere (e.g. scenePhase recompute
    /// when the user opens the app at the start of the window).

    var body: some View {
        ScrollView(showsIndicators: false) {
            // «الاتجاه الثاني» (تجربة 2026-12-05): صفحة بيضاء مفتوحة، الأقسام
            // تفصلها خطوط شعرية وتسمية رمادية صغيرة، بلا صناديق.
            VStack(alignment: .leading, spacing: 0) {
                profileSection
                if authStore.isLoggedIn, let user = authStore.currentUser {
                    editorialAndAdminSection(for: user)
                }
                quickIndexSection
                displaySection
                notificationsSection
                browsingExperienceSection
                analyticsPrivacySection
                aboutSection
                if authStore.isLoggedIn {
                    accountActionsSection
                }
                appInfoSection
            }
            .padding(.horizontal, 20)
            .padding(.top, SabqLayout.space8)
            .padding(.bottom, SabqLayout.tabBarClearance)
            .frame(maxWidth: SabqLayout.readingWidth, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .sabqNavigationEdge()
        .sabqAutoHideTabBar()
        .navigationTitle("حسابي")
        .navigationBarTitleDisplayMode(.large)
        .toolbarBackground(V2.canvas, for: .navigationBar)
        .background(V2.canvas)
        .task(id: authStore.currentUser?.id) { await loadPendingDecisions() }
        .sabqRTL()
        .sabqScreen("More")
        .sheet(isPresented: $showLogin) {
            LoginSheet()
        }
        .alert("بيانات الدور المستلمة", isPresented: $showRoleDebug) {
            Button("نسخ") {
                UIPasteboard.general.string = roleDebugMessage
            }
            Button("إغلاق", role: .cancel) { }
        } message: {
            Text(roleDebugMessage)
        }
        .sheet(isPresented: $showContact) {
            ContactSheet()
        }
        .sheet(isPresented: $showNewsletter) {
            NewsletterSheet()
        }
        .sheet(isPresented: $showEditProfile) {
            EditProfileSheet()
        }
        .sheet(isPresented: $showInterestsPicker) {
            InterestsPickerSheet(
                allCategories: interestsCategories,
                selectedIds: Set(authStore.currentUser?.interests.map(\.id) ?? [])
            )
            .environment(authStore)
        }
        .task {
            // Warm the shared cache so the interests sheet opens
            // instantly when the OAuth-completion banner is tapped.
            await InterestsCategoryCache.shared.loadIfStale()
            interestsCategories = InterestsCategoryCache.shared.get()
        }
        .sheet(isPresented: $showChangePassword) {
            ChangePasswordSheet()
        }
        .sheet(isPresented: $showDeleteAccount) {
            DeleteAccountSheet()
        }
        .sheet(isPresented: $showForgotPassword) {
            ForgotPasswordSheet()
        }
        .sheet(item: $submissionKind) { kind in
            ArticleSubmissionView(kind: kind)
        }
        .alert("مسح البيانات المحلية؟", isPresented: $showClearDataConfirm) {
            Button("مسح", role: .destructive) { clearLocalData() }
            Button("إلغاء", role: .cancel) { }
        } message: {
            Text("سيتم حذف المقالات المحفوظة، عمليات البحث الأخيرة، والكلمات المتابعة من هذا الجهاز. لن يتأثر حسابك ولن يتم تسجيل خروجك.")
        }
        .alert("تم المسح", isPresented: $didClearData) {
            Button("حسناً", role: .cancel) { }
        } message: {
            Text("تم مسح البيانات المحلية بنجاح.")
        }
        .alert("تسجيل الخروج؟", isPresented: $showLogoutConfirm) {
            Button("خروج", role: .destructive) {
                Task { await authStore.logout() }
            }
            Button("إلغاء", role: .cancel) { }
        } message: {
            Text("سيتم إنهاء جلستك على هذا الجهاز.")
        }
    }

    /// Clears bookmarks, recent searches, followed keywords, and the
    /// in-memory image cache. Does NOT touch auth, reading preferences,
    /// or dark mode — those are explicit user settings that aren't
    /// considered "data" for this control.
    private func clearLocalData() {
        // Drop in-memory state on the live stores too — clearing only
        // UserDefaults left the Observable bookmarks/followed lists
        // populated until the next launch, so the user saw "nothing
        // changed" right after tapping the button.
        bookmarksStore.clear()
        followedKeywords.clear()
        UserDefaults.standard.removeObject(forKey: "sabq_recent_searches")
        ImageCache.clear()
        URLCache.shared.removeAllCachedResponses()
        didClearData = true
    }

    // MARK: - Profile / Auth

    /// الهوية مفتوحة بلا صندوق، ثم شريط النقاط والبطاقة الصحفية، ويفصلهما خط شعري.
    private var profileSection: some View {
        VStack(alignment: .leading, spacing: 0) {
            profileHeaderBlock
                .padding(.bottom, 18)
            V2Rule()

            if authStore.isLoggedIn {
                memberQuickCards
                    .padding(.vertical, 16)
                V2Rule()
            }
        }
    }

    private var memberQuickCards: some View {
        HStack(alignment: .top, spacing: 10) {
            NavigationLink(value: LoyaltyAccountRoute()) {
                memberQuickCard(
                    title: "نقاطي والمكافآت",
                    subtitle: "تابع مستواك واستبدل نقاطك",
                    icon: "star",
                    accent: true,
                    walletPill: false
                )
            }
            .buttonStyle(.plain)

            NavigationLink(value: PressCardRoute()) {
                memberQuickCard(
                    title: "بطاقتي الصحفية",
                    subtitle: "أضف بطاقتك إلى Apple Wallet",
                    icon: "creditcard",
                    accent: false,
                    walletPill: true
                )
            }
            .buttonStyle(.plain)
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private func memberQuickCard(title: String, subtitle: String, icon: String, accent: Bool, walletPill: Bool) -> some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Image(systemName: icon)
                    .font(V2.font(17, .medium))
                    .foregroundStyle(V2.blue)
                    .accessibilityHidden(true)
                Spacer(minLength: 0)
                if walletPill {
                    Text("Wallet")
                        .font(V2.font(11, .semibold))
                        .foregroundStyle(V2.inkSecondary)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(Capsule().fill(V2.canvas))
                        .overlay(Capsule().stroke(V2.hairline, lineWidth: 1))
                } else {
                    Image(systemName: "chevron.forward")
                        .font(V2.font(12, .semibold))
                        .foregroundStyle(V2.blue)
                        .accessibilityHidden(true)
                }
            }
            Spacer(minLength: 0)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(V2.font(15, .semibold))
                    .foregroundStyle(V2.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                Text(subtitle)
                    .font(V2.font(12))
                    .foregroundStyle(V2.inkSecondary)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 13)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(shape.fill(accent ? V2.tint : V2.canvas))
        .overlay(shape.stroke(accent ? V2.tintBorder : V2.hairline, lineWidth: 1))
        .contentShape(shape)
    }

    private var profileHeaderBlock: some View {
        VStack(alignment: .leading, spacing: SabqLayout.space16) {
            if authStore.isLoggedIn, let user = authStore.currentUser {
                loggedInHeader(user: user)
            } else {
                guestIdentity
                .onTapGesture { showLogin = true }

                Button { showLogin = true } label: {
                    HStack(spacing: SabqLayout.space8) {
                        Image(systemName: "arrow.forward.circle.fill")
                            .font(SabqType.button.font)
                        Text("تسجيل الدخول")
                            .sabqText(SabqType.button)
                    }
                    .foregroundStyle(SabqTheme.onAction)
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: SabqLayout.controlHeight)
                    .background(SabqTheme.actionFill, in: RoundedRectangle(cornerRadius: SabqRadius.medium, style: .continuous))
                }
                .buttonStyle(.plain)
                .accessibilityHint("يفتح شاشة تسجيل الدخول")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// محتوى رأس الحساب للمستخدم المسجّل، بنوع مُمحى: شجرة الأنواع المتداخلة
    /// هنا كانت تستنفد مكدس الخيط في نسخ Debug فيقفل التطبيق عند فتح «حسابي».
    private func loggedInHeader(user: APIUser) -> AnyView {
        AnyView(VStack(alignment: .leading, spacing: 14) {
                Group {
                    if dynamicTypeSize.isAccessibilitySize {
                        VStack(alignment: .leading, spacing: SabqLayout.space12) {
                            profileIdentity(user: user)
                        }
                    } else {
                        profileIdentity(user: user)
                    }
                }

                if let bio = user.bio, !bio.isEmpty {
                    Text(bio)
                        .sabqText(SabqType.excerpt)
                        .foregroundStyle(SabqTheme.textSecondary)
                        .lineLimit(3)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                if user.emailVerified == false {
                    HStack(spacing: SabqLayout.space8) {
                        Image(systemName: "exclamationmark.triangle.fill")
                            .font(SabqType.meta.font)
                        Text("لم يتم تأكيد البريد الإلكتروني بعد")
                            .sabqText(SabqType.metaEmphasis)
                    }
                    .foregroundStyle(SabqTheme.warning)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }

                // Profile-completion nudge — computed live from the
                // user's actual fields so the banner stays accurate
                // even for legacy accounts whose stale
                // `isProfileComplete` flag was wrong. Each CTA is
                // gated independently: missing city/gender shows
                // البيانات الشخصية, empty interests shows اهتماماتك,
                // and the whole banner collapses once both are done.
                let needsBasics = !user.hasMinimumBasicProfile
                let needsInterests = !user.hasAtLeastOneInterest
                if needsBasics || needsInterests {
                    VStack(alignment: .leading, spacing: SabqLayout.space12) {
                        HStack(alignment: .top, spacing: SabqLayout.space8) {
                            Image(systemName: "sparkles")
                                .font(SabqType.rowTitle.font)
                                .foregroundStyle(SabqTheme.primary)
                                .accessibilityHidden(true)

                            VStack(alignment: .leading, spacing: SabqLayout.space4) {
                                Text("أكمل بياناتك")
                                    .sabqText(SabqType.rowTitle)
                                    .foregroundStyle(SabqTheme.textPrimary)
                                Text(completionBannerHint(needsBasics: needsBasics, needsInterests: needsInterests))
                                    .sabqText(SabqType.meta)
                                    .foregroundStyle(SabqTheme.textSecondary)
                                    .lineLimit(2)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }

                        HStack(spacing: SabqLayout.space8) {
                            if needsBasics {
                                Button { showEditProfile = true } label: {
                                    completionButtonLabel(
                                        title: "البيانات الشخصية",
                                        icon: "person.text.rectangle",
                                        filled: true
                                    )
                                }
                                .buttonStyle(.plain)
                            }

                            if needsInterests {
                                Button {
                                    // Refresh categories on tap in case the
                                    // initial .task hasn't completed yet
                                    // (cold start, slow network).
                                    if interestsCategories.isEmpty {
                                        interestsCategories = InterestsCategoryCache.shared.get()
                                    }
                                    showInterestsPicker = true
                                } label: {
                                    completionButtonLabel(
                                        title: "اهتماماتك",
                                        icon: "slider.horizontal.3",
                                        filled: !needsBasics
                                    )
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                    .padding(SabqLayout.space12)
                    .background(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .fill(V2.subtle)
                    )
                }

                HStack(spacing: SabqLayout.space8) {
                    Button { showEditProfile = true } label: {
                        V2OutlinePill(title: "تعديل الملف الشخصي", systemImage: "square.and.pencil")
                    }
                    .buttonStyle(.plain)

                    Button { showChangePassword = true } label: {
                        V2OutlinePill(title: "كلمة المرور", systemImage: "lock")
                    }
                    .buttonStyle(.plain)
                }
        })
    }

    /// Primary (filled) or secondary (outlined) button label used by the
    /// profile-completion nudge.
    private func completionButtonLabel(title: String, icon: String, filled: Bool) -> some View {
        HStack(spacing: SabqLayout.space8) {
            Image(systemName: icon)
                .font(SabqType.meta.font)
            Text(title)
                .sabqText(SabqType.button)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .foregroundStyle(filled ? SabqTheme.onAction : SabqTheme.primary)
        .frame(maxWidth: .infinity)
        .frame(minHeight: SabqLayout.touchTarget)
        .padding(.horizontal, SabqLayout.space8)
        .background(
            RoundedRectangle(cornerRadius: SabqRadius.medium, style: .continuous)
                .fill(filled ? SabqTheme.actionFill : SabqTheme.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: SabqRadius.medium, style: .continuous)
                .stroke(filled ? Color.clear : SabqTheme.outline, lineWidth: 1)
        )
        .contentShape(Rectangle())
    }

    @ViewBuilder
    private var guestIdentity: some View {
        Group {
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: SabqLayout.space12) {
                    guestAvatar
                    guestCopy
                }
            } else {
                HStack(alignment: .center, spacing: SabqLayout.space12) {
                    guestAvatar
                    guestCopy
                }
            }
        }
    }

    private var guestAvatar: some View {
        Circle()
            .fill(SabqTheme.surfaceMuted)
            .frame(width: 56, height: 56)
            .overlay {
                Image(systemName: "person.fill")
                    .font(SabqFonts.app(size: 22, weight: .semibold))
                    .foregroundStyle(SabqTheme.textSecondary)
            }
            .accessibilityHidden(true)
    }

    private var guestCopy: some View {
        VStack(alignment: .leading, spacing: SabqLayout.space4) {
            Text("حسابك في سبق")
                .sabqText(SabqType.sectionHeading)
                .foregroundStyle(SabqTheme.textPrimary)
            Text("احفظ أخبارك وتابع اهتماماتك عبر أجهزتك.")
                .sabqText(SabqType.excerpt)
                .foregroundStyle(SabqTheme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private func profileIdentity(user: APIUser) -> some View {
        Group {
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: SabqLayout.space12) {
                    profileAvatar(user: user, size: 60)
                    profileDetails(user: user)
                }
            } else {
                HStack(alignment: .center, spacing: 14) {
                    profileAvatar(user: user, size: 60)
                    profileDetails(user: user)
                }
            }
        }
    }

    @ViewBuilder
    private func profileDetails(user: APIUser) -> some View {
        let inNewsroom = user.isWriter || user.isReporter || user.isAdminLike || !(user.department ?? "").isEmpty
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .center, spacing: 8) {
                Text(user.displayName)
                    .font(V2.font(22, .bold))
                    .foregroundStyle(V2.ink)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)

                if user.isVerified {
                    Image(systemName: "checkmark.seal.fill")
                        .font(V2.font(15, .semibold))
                        .foregroundStyle(V2.blue)
                        .accessibilityLabel("حساب موثّق")
                }

                Spacer(minLength: 0)

                roleBadge(user: user)
            }

            HStack(spacing: 8) {
                if let email = user.email, !email.isEmpty {
                    Text(email)
                        .font(V2.font(13))
                        .foregroundStyle(V2.inkMuted)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
                if inNewsroom {
                    Circle().fill(V2.inkSubtle).frame(width: 3, height: 3).accessibilityHidden(true)
                    Text("هيئة التحرير")
                        .font(V2.font(13))
                        .foregroundStyle(V2.inkMuted)
                        .lineLimit(1)
                        .fixedSize()
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func roleBadge(user: APIUser) -> some View {
        V2OutlineBadge(text: user.localizedRole)
            .contentShape(Rectangle())
            #if DEBUG
            .onLongPressGesture(minimumDuration: 0.6) {
                roleDebugMessage = user.roleDebugSummary
                showRoleDebug = true
            }
            #endif
    }

    @ViewBuilder
    private func profileAvatar(user: APIUser, size: CGFloat) -> some View {
        if let avatarURL = user.avatar, let url = URL(string: avatarURL) {
            CachedAsyncImage(url: url, contentMode: .fill) {
                profileInitial(user: user, size: size)
            }
            .frame(width: size, height: size)
            .clipShape(Circle())
        } else {
            profileInitial(user: user, size: size)
        }
    }

    private func profileInitial(user: APIUser, size: CGFloat) -> some View {
        Circle()
            .fill(SabqTheme.surface)
            .frame(width: size, height: size)
            .overlay {
                Text(String(user.displayName.prefix(1)))
                    .font(SabqFonts.app(size: size * 0.38, weight: .bold))
                    .foregroundStyle(SabqTheme.primary)
            }
    }

    // MARK: - Editorial & Admin Section

    /// مدخل واحد لكل دور (نموذج 2026-10-31): لوحة التحكم للإدارة، و«أخباري»
    /// للمراسل، و«لوحة الكاتب» لكاتب الرأي. إرسال خبر أو مقال، وما ينتظر
    /// التعديل، والإشعارات التحريرية صارت داخل كل لوحة كما في الويب.
    @ViewBuilder
    private func editorialAndAdminSection(for user: APIUser) -> some View {
        let me = editorialMe?.userId == user.id ? editorialMe : nil
        let supervisorVisible = user.isPlatformAdmin || user.isAdminLike || me?.canNews == true
        // canReport في /me يشمل المحرر؛ «أخباري» لصاحب الأخبار الذي ليس محررًا.
        let reporterVisible = user.isReporter || (me?.canReport == true && me?.canNews != true)
        let writerVisible = user.isWriter || me?.canWrite == true
        let waiting = revisionsStore.count

        if supervisorVisible || reporterVisible || writerVisible {
            SettingsSection(title: "عملي في سبق") {
                if supervisorVisible {
                    if user.isPlatformAdmin {
                        NavigationLink(value: AdminDashboardRoute()) {
                            workFeaturedRow(
                                title: "لوحة التحكم",
                                subtitle: "ما ينتظر قرارك، والأخبار، والمؤشرات"
                            )
                        }
                        .buttonStyle(.plain)
                    } else {
                        NavigationLink(value: SupervisorNewsRoute()) {
                            workFeaturedRow(
                                title: "لوحة التحكم",
                                subtitle: "أخبار المراسلين وطلبات التعديل بانتظار قرارك"
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }

                if reporterVisible {
                    NavigationLink(value: MyNewsRoute()) {
                        submissionCardContent(
                            title: "أخباري",
                            subtitle: "ما يحتاج تعديلك، وحالة أخبارك، وخبر جديد",
                            icon: "newspaper",
                            tint: SabqTheme.primary,
                            badgeCount: writerVisible ? nil : waiting
                        )
                    }
                    .buttonStyle(.plain)
                }

                if writerVisible {
                    if reporterVisible { SettingsRowDivider() }
                    NavigationLink(value: ContributorDashboardRoute()) {
                        submissionCardContent(
                            title: "لوحة الكاتب",
                            subtitle: "خطوتك التالية، ومقالاتي، وأدائي",
                            icon: "square.and.pencil",
                            tint: SabqTheme.primary,
                            badgeCount: waiting
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
        }

        if user.isPlatformAdmin {
            SettingsSection(title: "معاينات") {
                NavigationLink(value: SabqPlusRoute()) {
                    submissionCardContent(
                        title: "سبق بلس (معاينة)",
                        subtitle: "محاكاة الاستبدال عبر ولاء ون",
                        icon: "plus.diamond",
                        tint: SabqTheme.primary
                    )
                }
                .buttonStyle(.plain)
            }
        }
    }

    /// المدخل المميَّز للوحة التحكم: سطح رمادي خفيف، أيقونة على مربع أزرق،
    /// وشارة «N بانتظارك» حين يُعرف العدد.
    private func workFeaturedRow(title: String, subtitle: String) -> some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        return HStack(alignment: .center, spacing: 11) {
            Image(systemName: "square.grid.2x2")
                .font(V2.font(16, .semibold))
                .foregroundStyle(Color.white)
                .frame(width: 36, height: 36)
                .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(V2.blue))
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(title)
                        .font(V2.font(16, .semibold))
                        .foregroundStyle(V2.ink)
                    if let pendingDecisions, pendingDecisions > 0 {
                        V2OutlineBadge(text: "\(pendingDecisions) بانتظارك")
                    }
                }
                Text(subtitle)
                    .font(V2.font(12.5))
                    .foregroundStyle(V2.inkSecondary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Image(systemName: "chevron.forward")
                .font(V2.font(13, .semibold))
                .foregroundStyle(V2.blue)
                .accessibilityHidden(true)
        }
        .padding(14)
        .background(shape.fill(V2.subtle))
        .overlay(shape.stroke(V2.hairline, lineWidth: 1))
        .contentShape(shape)
        .padding(.vertical, 4)
    }

    private func loadPendingDecisions() async {
        guard let user = authStore.currentUser else {
            editorialMe = nil
            pendingDecisions = nil
            return
        }
        let generation = EditorialAccountScope.generation
        if user.mayHaveEditorialAccess {
            let me = try? await EditorialAPI.me()
            guard generation == EditorialAccountScope.generation else { return }
            editorialMe = me
        } else {
            editorialMe = nil
        }
        guard user.isPlatformAdmin || user.isAdminLike || editorialMe?.canNews == true else {
            pendingDecisions = nil
            return
        }
        let board = try? await EditorialAPI.newsBoard(filter: .all)
        guard generation == EditorialAccountScope.generation else { return }
        pendingDecisions = board?.counts.all
    }

    /// Visual shell for a submission-style row — reusable inside Button or
    /// NavigationLink wrappers without nesting tap handlers.
    /// `badgeCount` paints a small numeric chip beside the title for
    /// queue-style rows (e.g. pending revisions).
    private func submissionCardContent(
        title: String,
        subtitle: String,
        icon: String,
        tint: Color,
        badgeCount: Int? = nil
    ) -> some View {
        HStack(alignment: .center, spacing: SabqLayout.space12) {
            SettingsRowIcon(systemImage: icon, tint: tint)

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: SabqLayout.space8) {
                    Text(title)
                        .font(V2.font(15, .medium))
                        .foregroundStyle(V2.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    if let badgeCount, badgeCount > 0 {
                        V2OutlineBadge(text: "\(badgeCount)")
                    }
                }
                Text(subtitle)
                    .font(V2.font(12.5))
                    .foregroundStyle(V2.inkMuted)
                    .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 2)
                    .multilineTextAlignment(.leading)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            SettingsChevron()
        }
        .padding(.vertical, SabqLayout.space12)
        .frame(maxWidth: .infinity, minHeight: SabqLayout.touchTarget, alignment: .leading)
        .contentShape(Rectangle())
    }

    private func submissionCard(
        title: String,
        subtitle: String,
        icon: String,
        tint: Color,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            submissionCardContent(title: title, subtitle: subtitle, icon: icon, tint: tint)
        }
        .buttonStyle(.plain)
    }

    /// تسجيل الخروج وحذف الحساب زرّان في آخر الصفحة.
    private var accountActionsSection: some View {
        let shape = RoundedRectangle(cornerRadius: 12, style: .continuous)
        return VStack(spacing: 8) {
            Button { showLogoutConfirm = true } label: {
                HStack(spacing: 7) {
                    Image(systemName: "rectangle.portrait.and.arrow.right")
                        .font(V2.font(14, .medium))
                        .accessibilityHidden(true)
                    Text("تسجيل الخروج").font(V2.font(15, .medium))
                }
                .foregroundStyle(V2.ink)
                .frame(maxWidth: .infinity, minHeight: 46)
                .background(shape.fill(V2.subtle))
                .overlay(shape.stroke(V2.hairline, lineWidth: 1))
                .contentShape(shape)
            }
            .buttonStyle(.plain)

            Button { showDeleteAccount = true } label: {
                HStack(spacing: 7) {
                    Image(systemName: "trash")
                        .font(V2.font(14, .medium))
                        .accessibilityHidden(true)
                    Text("حذف الحساب").font(V2.font(15, .medium))
                }
                .foregroundStyle(V2.urgent)
                .frame(maxWidth: .infinity, minHeight: 46)
                .background(shape.fill(V2.urgentFill))
                .contentShape(shape)
            }
            .buttonStyle(.plain)
            .accessibilityHint("حذف نهائي لحسابك وكل بياناتك من سبق")
        }
        .padding(.top, 20)
    }

    // MARK: - Quick index

    /// ثلاثة مداخل متجاورة: اهتماماتي، كلماتي، عقل سبق.
    private var quickIndexSection: some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 8) {
                if authStore.isLoggedIn {
                    Button {
                        if interestsCategories.isEmpty {
                            interestsCategories = InterestsCategoryCache.shared.get()
                        }
                        showInterestsPicker = true
                    } label: {
                        indexTile(title: "اهتماماتي", subtitle: interestsShortSubtitle, icon: "tag")
                    }
                    .buttonStyle(.plain)
                }

                NavigationLink(value: MyKeywordsRoute()) {
                    indexTile(
                        title: "كلماتي",
                        subtitle: followedKeywords.followed.isEmpty
                            ? "تابع كلمة"
                            : "تتابع \(followedKeywords.followed.count.formatted()) كلمة",
                        icon: "number"
                    )
                }
                .buttonStyle(.plain)

                NavigationLink(value: SabqAIRoute()) {
                    indexTile(title: "عقل سبق", subtitle: "منظومة الذكاء", icon: "sparkles")
                }
                .buttonStyle(.plain)
            }
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, 14)
            V2Rule()
        }
    }

    private func indexTile(title: String, subtitle: String, icon: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: icon)
                .font(V2.font(17, .medium))
                .foregroundStyle(V2.blue)
                .accessibilityHidden(true)
            Text(title)
                .font(V2.font(14, .semibold))
                .foregroundStyle(V2.ink)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
            Text(subtitle)
                .font(V2.font(11.5))
                .foregroundStyle(V2.inkMuted)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .padding(.horizontal, 10)
        .padding(.vertical, 11)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(V2.subtle))
        .contentShape(Rectangle())
    }

    private var interestsShortSubtitle: String {
        let count = authStore.currentUser?.interests.count ?? 0
        switch count {
        case 0: return "اختر أقسامك"
        case 1: return "تتابع قسمًا واحدًا"
        case 2: return "تتابع قسمين"
        case 3...10: return "تتابع \(count) أقسام"
        default: return "تتابع \(count) قسمًا"
        }
    }

    /// Sub-headline copy for the profile-completion banner. Tailored to
    /// exactly which gate the user is missing so the message stays honest
    /// — "اختر اهتماماتك" reads weird if they've already picked some, and
    /// the generic "نقدّم لك تجربة أذكى" is fine for the mixed case.
    private func completionBannerHint(needsBasics: Bool, needsInterests: Bool) -> String {
        switch (needsBasics, needsInterests) {
        case (true, true):
            return "ساعدنا نقدّم لك تجربة شخصية أذكى"
        case (true, false):
            return "أكمل بياناتك الشخصية لتجربة أدق"
        case (false, true):
            return "اختر اهتماماتك لنرشّح لك ما يهمّك"
        case (false, false):
            return ""
        }
    }

    // MARK: - Display

    /// إعدادات الإشعارات وتنبيهات المباريات للمسجّل، والنشرة البريدية للجميع.
    /// تنبيهات المباريات تصل من فارا وحده؛ الصف يوجّه إليه.
    private var notificationsSection: some View {
        SettingsSection(title: "التنبيهات") {
            if authStore.isLoggedIn {
                NavigationLink(value: ReaderNotificationSettingsRoute()) {
                    settingsRow(
                        title: "إعدادات الإشعارات",
                        subtitle: "الملخص اليومي والتوصيات وأوقات الهدوء",
                        icon: "bell"
                    )
                }
                .buttonStyle(.plain)

                SettingsRowDivider()

                NavigationLink(destination: WCMatchEventNotificationsView()) {
                    settingsRow(
                        title: "تنبيهات المباريات",
                        subtitle: "تصلك من تطبيق فارا حتى لا تتكرر",
                        icon: "soccerball"
                    )
                }
                .buttonStyle(.plain)

                SettingsRowDivider()
            }

            Button { showNewsletter = true } label: {
                settingsRow(
                    title: "النشرة البريدية",
                    subtitle: "اشترك في ملخص الأخبار اليومي",
                    icon: "envelope"
                )
            }
            .buttonStyle(.plain)
        }
    }

    private var browsingExperienceSection: some View {
        SettingsSection(title: "تجربة التصفح", subtitle: "تحكّم بكثافة الواجهة") {
            let lite = LiteModeManager.shared

            VStack(alignment: .leading, spacing: SabqLayout.space12) {
                settingLabel(title: "وضع التصفح", subtitle: lite.browsingMode.arabicSubtitle)

                SabqSegmentedPicker(
                    "وضع التصفح",
                    selection: Bindable(lite).browsingMode,
                    options: SabqBrowsingMode.allCases.map { ($0, $0.arabicLabel) },
                    onSurface: true
                )
            }
            .padding(.vertical, SabqLayout.space12)
        }
    }

    private var analyticsPrivacySection: some View {
        SettingsSection(title: "الخصوصية والبيانات", subtitle: "تحكم في إرسال بيانات الاستخدام لتحسين التطبيق.") {
            Toggle(isOn: Binding(
                get: { analyticsConsent },
                set: {
                    analyticsConsent = $0
                    SabqAnalytics.setAnalyticsConsent($0)
                }
            )) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("تحليلات الاستخدام")
                        .font(V2.font(15, .medium))
                        .foregroundStyle(V2.ink)
                    Text("تساعدنا على تحسين الأخبار، ويمكنك سحب الاختيار في أي وقت.")
                        .font(V2.font(12.5))
                        .foregroundStyle(V2.inkMuted)
                }
            }
            .tint(V2.blue)
            .padding(.vertical, SabqLayout.space12)
            .frame(minHeight: SabqLayout.touchTarget)

            if authStore.isLoggedIn {
                SettingsRowDivider()

                NavigationLink(destination: BlockedUsersView()) {
                    settingsRow(
                        title: "المستخدمون المحظورون",
                        subtitle: "من حظرتهم لا تظهر لك تعليقاتهم",
                        icon: "hand.raised"
                    )
                }
                .buttonStyle(.plain)
            }

            SettingsRowDivider()

            Button { showClearDataConfirm = true } label: {
                settingsRow(
                    title: "مسح البيانات المحلية",
                    subtitle: "المحفوظات وعمليات البحث والكلمات على هذا الجهاز فقط",
                    icon: "tray.2"
                )
            }
            .buttonStyle(.plain)
        }
    }

    private var displaySection: some View {
        SettingsSection(title: "العرض") {
            displayRow(title: "المظهر", icon: "sun.max") {
                Menu {
                    Picker("المظهر", selection: $appearanceRaw) {
                        ForEach(AppAppearance.allCases, id: \.rawValue) { option in
                            Text(option.arabicLabel).tag(option.rawValue)
                        }
                    }
                } label: {
                    HStack(spacing: 4) {
                        Text(AppAppearance(rawValue: appearanceRaw)?.arabicLabel ?? "")
                            .font(V2.font(13, .medium))
                            .foregroundStyle(V2.inkSecondary)
                        Image(systemName: "chevron.up.chevron.down")
                            .font(V2.font(11, .semibold))
                            .foregroundStyle(V2.inkSubtle)
                    }
                    .frame(minHeight: SabqLayout.touchTarget)
                    .contentShape(Rectangle())
                }
                .accessibilityLabel("المظهر")
            }

            SettingsRowDivider()

            displayRow(title: "نمط البطاقة", icon: "rectangle.grid.1x2") {
                V2Segmented(
                    accessibilityTitle: "نمط البطاقة",
                    selection: $cardStyleRaw,
                    options: [("classic", "كلاسيكي"), ("spacious", "موسّع")]
                )
            }

            SettingsRowDivider()

            displayRow(title: "حجم الخط", icon: "textformat.size") {
                HStack(spacing: 0) {
                    V2StepButton(label: "أ-", accessibilityTitle: "تصغير خط المقالات") {
                        textSize = max(14, textSize - 1)
                    }
                    Text("\(Int(textSize))")
                        .font(V2.font(13, .medium))
                        .monospacedDigit()
                        .foregroundStyle(V2.inkSecondary)
                        .frame(minWidth: 26)
                        .accessibilityLabel("حجم خط المقالات \(Int(textSize)) نقطة")
                    V2StepButton(label: "أ+", accessibilityTitle: "تكبير خط المقالات") {
                        textSize = min(24, textSize + 1)
                    }
                }
            }
        }
    }

    /// صف إعداد بعنوان وأيقونة يمينًا وعنصر التحكم يسارًا.
    private func displayRow<Control: View>(title: String, icon: String, @ViewBuilder control: () -> Control) -> some View {
        HStack(spacing: 10) {
            SettingsRowIcon(systemImage: icon, tint: SabqTheme.primary)
            Text(title)
                .font(V2.font(15, .medium))
                .foregroundStyle(V2.ink)
                .lineLimit(1)
            Spacer(minLength: 8)
            control()
        }
        .padding(.vertical, 6)
        .frame(minHeight: 52)
    }

    // MARK: - About

    private var aboutSection: some View {
        SettingsSection(title: "عن سبق") {
            Button { showContact = true } label: {
                settingsRow(title: "راسلنا", subtitle: nil, icon: "envelope.open")
            }
            .buttonStyle(.plain)

            SettingsRowDivider()

            Link(destination: URL(string: "https://x.com/sabqorg")!) {
                settingsRow(title: "تابعنا على إكس", subtitle: "@sabqorg", icon: "at", external: true)
            }
            .buttonStyle(.plain)

            SettingsRowDivider()

            Link(destination: URL(string: URLConstants.webOrigin)!) {
                settingsRow(title: "اقرأ أكثر على موقعنا", subtitle: "sabq.org", icon: "globe", external: true)
            }
            .buttonStyle(.plain)

            SettingsRowDivider()

            NavigationLink(destination: TermsOfUseView()) {
                settingsRow(title: "شروط الاستخدام", subtitle: nil, icon: "doc.text")
            }
            .buttonStyle(.plain)

            SettingsRowDivider()

            NavigationLink(destination: PrivacyPolicyView()) {
                settingsRow(title: "خصوصيتك أولاً", subtitle: nil, icon: "shield.lefthalf.filled")
            }
            .buttonStyle(.plain)
        }
    }

    // MARK: - App Info

    private var appInfoSection: some View {
        VStack(spacing: SabqLayout.space16) {
            SabqBrandLogo(height: 56)

            // Reads CFBundleShortVersionString + CFBundleVersion from the
            // bundle's Info.plist so the displayed version always matches
            // what's actually shipping — no more hard-coded "1.0.0".
            Text(Self.versionLabel)
                .sabqText(SabqType.meta)
                .foregroundStyle(SabqTheme.textTertiary)

            Text("صنع بكل حب في السعودية 🇸🇦")
                .sabqText(SabqType.meta)
                .foregroundStyle(SabqTheme.textSecondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, SabqLayout.space32)
        .padding(.bottom, SabqLayout.space24)
    }

    // MARK: - Helpers

    private func settingLabel(title: String, subtitle: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title)
                .font(V2.font(15, .medium))
                .foregroundStyle(V2.ink)
            Text(subtitle)
                .font(V2.font(12.5))
                .foregroundStyle(V2.inkMuted)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func settingsRow(title: String, subtitle: String?, icon: String, external: Bool = false) -> some View {
        Group {
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: SabqLayout.space8) {
                    settingsRowContent(title: title, subtitle: subtitle, icon: icon, external: external)
                }
            } else {
                HStack(alignment: .center, spacing: 10) {
                    settingsRowContent(title: title, subtitle: subtitle, icon: icon, external: external)
                }
            }
        }
        .padding(.vertical, 12)
        .frame(minHeight: SabqLayout.touchTarget, alignment: .leading)
        .contentShape(Rectangle())
    }

    @ViewBuilder
    private func settingsRowContent(title: String, subtitle: String?, icon: String, external: Bool) -> some View {
        SettingsRowIcon(systemImage: icon, tint: SabqTheme.primary)

        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(V2.font(15, .medium))
                .foregroundStyle(V2.ink)

            if let subtitle {
                Text(subtitle)
                    .font(V2.font(12.5))
                    .foregroundStyle(V2.inkMuted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)

        if external {
            Image(systemName: "arrow.up.forward")
                .font(V2.font(12, .semibold))
                .foregroundStyle(V2.inkSubtle)
                .accessibilityHidden(true)
        } else {
            SettingsChevron()
        }
    }
}

// MARK: - Grouped-row building blocks

/// قسم مفتوح: تسمية رمادية صغيرة، ثم صفوف بخطوط شعرية، وخط تحت القسم كله.
private struct SettingsSection<Content: View>: View {
    var title: String?
    @ViewBuilder var content: Content

    init(title: String? = nil, subtitle: String? = nil, @ViewBuilder content: () -> Content) {
        self.title = title
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let title {
                V2Eyebrow(title: title)
            }
            VStack(alignment: .leading, spacing: 0) {
                content
            }
        }
        .padding(.top, 18)
        .padding(.bottom, 6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .bottom) { V2Rule() }
    }
}

/// خط شعري ناعم بين صفوف القسم.
private struct SettingsRowDivider: View {
    var body: some View {
        V2Rule(soft: true)
    }
}

/// أيقونة خطية بلا مربع ملوّن.
private struct SettingsRowIcon: View {
    let systemImage: String
    let tint: Color

    var body: some View {
        Image(systemName: systemImage)
            .font(V2.font(16, .regular))
            .foregroundStyle(V2.inkSecondary)
            .frame(width: 26, height: 26)
            .accessibilityHidden(true)
    }
}

private struct SettingsChevron: View {
    var body: some View {
        Image(systemName: "chevron.forward")
            .font(V2.font(12, .semibold))
            .foregroundStyle(V2.inkSubtle)
            .frame(height: 24)
            .accessibilityHidden(true)
    }
}
