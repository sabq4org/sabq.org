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
    @Environment(ArticleRevisionsStore.self) private var revisionsStore
    @Environment(FollowedKeywordsStore.self) private var followedKeywords

    @AppStorage("appAppearance") private var appearanceRaw: String = AppAppearance.system.rawValue
    @AppStorage("articleFontSize") private var textSize: Double = Double(SabqType.articleBody.size)
    @AppStorage(MojazDesign.preferenceName) private var usesMojaz = true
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
    @State private var isClearingData = false
    /// عدد ما ينتظر قرار المشرف، للشارة على مدخل «لوحة التحكم». فشله يخفي الشارة فقط.
    @State private var pendingDecisions: Int?
    /// قدرات الحساب من الخادم (/editorial/me، 12-07): تفتح اللوحة الصحيحة لأدوار
    /// مخصصة لا تعرفها قائمة الأسماء. غيابها (قارئ أو فشل) = أسماء الأدوار وحدها.
    @State private var editorialMe: EditorialMe?

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 20) {
                profileHeroSection

                if authStore.isLoggedIn, let user = authStore.currentUser {
                    editorialAndAdminSection(for: user)
                }

                mySpaceSection
                displayAndReadingSection
                notificationsAndBrowsingSection
                securityAndPrivacySection
                aboutSection

                if authStore.isLoggedIn {
                    accountActionsSection
                }

                appInfoSection
            }
            .padding(.horizontal, 16)
            .padding(.top, 10)
            .padding(.bottom, SabqLayout.tabBarClearance)
            .frame(maxWidth: SabqLayout.readingWidth, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .sabqNavigationEdge()
        .sabqAutoHideTabBar()
        .navigationTitle("حسابي")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            if authStore.isLoggedIn {
                ToolbarItem(placement: .topBarTrailing) {
                    Button { showEditProfile = true } label: {
                        Label("تعديل", systemImage: "square.and.pencil")
                            .font(SabqFonts.app(size: 14, weight: .semibold))
                            .foregroundStyle(SabqTheme.primary)
                    }
                    .accessibilityLabel("تعديل الملف الشخصي")
                }
            }
        }
        .toolbarBackground(SabqTheme.background, for: .navigationBar)
        .background(SabqTheme.background)
        .task(id: authStore.currentUser?.id) { await loadPendingDecisions() }
        .sabqRTL()
        .sabqScreen("More")
        .sheet(isPresented: $showLogin) { LoginSheet() }
        .alert("بيانات الدور المستلمة", isPresented: $showRoleDebug) {
            Button("نسخ") { UIPasteboard.general.string = roleDebugMessage }
            Button("إغلاق", role: .cancel) { }
        } message: {
            Text(roleDebugMessage)
        }
        .sheet(isPresented: $showContact) { ContactSheet() }
        .sheet(isPresented: $showNewsletter) { NewsletterSheet() }
        .sheet(isPresented: $showEditProfile) { EditProfileSheet() }
        .sheet(isPresented: $showInterestsPicker) {
            InterestsPickerSheet(
                allCategories: interestsCategories,
                selectedIds: Set(authStore.currentUser?.interests.map(\.id) ?? [])
            )
            .environment(authStore)
        }
        .task {
            await InterestsCategoryCache.shared.loadIfStale()
            interestsCategories = InterestsCategoryCache.shared.get()
        }
        .sheet(isPresented: $showChangePassword) { ChangePasswordSheet() }
        .sheet(isPresented: $showDeleteAccount) { DeleteAccountSheet() }
        .sheet(isPresented: $showForgotPassword) { ForgotPasswordSheet() }
        .sheet(item: $submissionKind) { kind in ArticleSubmissionView(kind: kind) }
        .alert("مسح البيانات والمحفوظات؟", isPresented: $showClearDataConfirm) {
            Button("مسح", role: .destructive) {
                Task { await clearLocalData() }
            }
            Button("إلغاء", role: .cancel) { }
        } message: {
            Text("سيتم حذف المقالات المحفوظة، عمليات البحث الأخيرة، والكلمات المتابعة بشكل فعلي. لن يتأثر تسجيل دخولك.")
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

    private func clearLocalData() async {
        guard !isClearingData else { return }
        isClearingData = true
        defer { isClearingData = false }

        UserDefaults.standard.removeObject(forKey: "sabq_recent_searches")
        ImageCache.clear()
        URLCache.shared.removeAllCachedResponses()

        await bookmarksStore.clearIncludingServer()
        await followedKeywords.clearIncludingServer()
        didClearData = true
    }

    // MARK: - 1. Profile Hero (Soft Bento)

    private var profileHeroSection: some View {
        Group {
            if authStore.isLoggedIn, let user = authStore.currentUser {
                loggedInHeroCard(user: user)
            } else {
                guestHeroCard
            }
        }
    }

    /// محتوى بطاقة الهوية للمستخدم المسجّل، بنوع مُمحى لمنع عمق شجرة الأنواع في Debug.
    private func loggedInHeroCard(user: APIUser) -> AnyView {
        AnyView(
            AccountHeroSurface {
                VStack(alignment: .leading, spacing: 14) {
                    profileIdentity(user: user)

                    if let bio = user.bio, !bio.isEmpty {
                        Text(bio)
                            .font(SabqFonts.app(size: 13.5, weight: .regular))
                            .foregroundStyle(SabqTheme.textSecondary)
                            .lineLimit(3)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    if user.emailVerified == false {
                        HStack(spacing: 8) {
                            Image(systemName: "exclamationmark.triangle.fill")
                                .font(SabqFonts.app(size: 13, weight: .semibold))
                            Text("لم يتم تأكيد البريد الإلكتروني بعد")
                                .font(SabqFonts.app(size: 12.5, weight: .semibold))
                        }
                        .foregroundStyle(SabqTheme.warning)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .fill(SabqTheme.warning.opacity(0.10))
                        )
                    }

                    profileCompletionNudge(user: user)

                    memberBentoRow
                }
            }
        )
    }

    @ViewBuilder
    private func profileCompletionNudge(user: APIUser) -> some View {
        let needsBasics = !user.hasMinimumBasicProfile
        let needsInterests = !user.hasAtLeastOneInterest
        if needsBasics || needsInterests {
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "sparkles")
                        .font(SabqFonts.app(size: 14, weight: .semibold))
                        .foregroundStyle(SabqTheme.primary)
                        .accessibilityHidden(true)

                    VStack(alignment: .leading, spacing: 2) {
                        Text("أكمل بياناتك")
                            .font(SabqFonts.app(size: 14, weight: .bold))
                            .foregroundStyle(SabqTheme.textPrimary)
                        Text(completionBannerHint(needsBasics: needsBasics, needsInterests: needsInterests))
                            .font(SabqFonts.app(size: 12, weight: .regular))
                            .foregroundStyle(SabqTheme.textSecondary)
                            .lineLimit(2)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }

                HStack(spacing: 8) {
                    if needsBasics {
                        Button { showEditProfile = true } label: {
                            completionButtonLabel(title: "البيانات الشخصية", icon: "person.text.rectangle", filled: true)
                        }
                        .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))
                    }
                    if needsInterests {
                        Button {
                            if interestsCategories.isEmpty {
                                interestsCategories = InterestsCategoryCache.shared.get()
                            }
                            showInterestsPicker = true
                        } label: {
                            completionButtonLabel(title: "اهتماماتك", icon: "slider.horizontal.3", filled: !needsBasics)
                        }
                        .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))
                    }
                }
            }
            .padding(12)
            .background(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .fill(SabqTheme.surface)
                    .overlay(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .stroke(AccountPalette.cardBorder, lineWidth: 1)
                    )
            )
        }
    }

    private var memberBentoRow: some View {
        HStack(alignment: .top, spacing: 10) {
            NavigationLink(value: LoyaltyAccountRoute()) {
                MemberMiniCard(
                    title: "نقاطي والمكافآت",
                    subtitle: "تابع مستواك واستبدل نقاطك",
                    icon: "star.fill",
                    iconBg: AccountPalette.amberBg,
                    iconFg: AccountPalette.amberFg,
                    trailingPill: nil
                )
            }
            .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))

            NavigationLink(value: PressCardRoute()) {
                MemberMiniCard(
                    title: "بطاقتي الصحفية",
                    subtitle: "أضفها إلى Apple Wallet",
                    icon: "creditcard.fill",
                    iconBg: AccountPalette.brandBg,
                    iconFg: SabqTheme.primary,
                    trailingPill: "Wallet"
                )
            }
            .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private var guestHeroCard: some View {
        AccountHeroSurface {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .center, spacing: 14) {
                    Circle()
                        .fill(
                            LinearGradient(
                                colors: [SabqTheme.brandSky, SabqTheme.actionFill],
                                startPoint: .topLeading,
                                endPoint: .bottomTrailing
                            )
                        )
                        .frame(width: 56, height: 56)
                        .overlay {
                            Image(systemName: "person.fill")
                                .font(SabqFonts.app(size: 24, weight: .semibold))
                                .foregroundStyle(.white)
                        }
                        .accessibilityHidden(true)

                    VStack(alignment: .leading, spacing: 4) {
                        Text("أهلاً بك في سبق")
                            .font(SabqFonts.app(size: 19, weight: .bold))
                            .foregroundStyle(SabqTheme.textPrimary)
                        Text("سجّل دخولك لحفظ أخبارك، متابعة اهتماماتك، والاستفادة من نقاطك وبطاقتك الصحفية.")
                            .font(SabqFonts.app(size: 13, weight: .regular))
                            .foregroundStyle(SabqTheme.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }

                Button { showLogin = true } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "arrow.forward.circle.fill")
                            .font(SabqFonts.app(size: 16, weight: .semibold))
                        Text("تسجيل الدخول")
                            .font(SabqFonts.app(size: 15, weight: .bold))
                    }
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: 48)
                    .background(
                        LinearGradient(
                            colors: [AccountPalette.heroBlueBright, SabqTheme.actionFill],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        ),
                        in: RoundedRectangle(cornerRadius: 15, style: .continuous)
                    )
                }
                .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))
                .accessibilityHint("يفتح شاشة تسجيل الدخول")
            }
        }
    }

    @ViewBuilder
    private func profileIdentity(user: APIUser) -> some View {
        let content = Group {
            profileAvatar(user: user, size: 62)
            profileDetails(user: user)
        }
        if dynamicTypeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 12) { content }
        } else {
            HStack(alignment: .center, spacing: 14) { content }
        }
    }

    @ViewBuilder
    private func profileDetails(user: APIUser) -> some View {
        let inNewsroom = user.isWriter || user.isReporter || user.isAdminLike || !(user.department ?? "").isEmpty
        VStack(alignment: .leading, spacing: 5) {
            HStack(alignment: .center, spacing: 6) {
                Text(user.displayName)
                    .font(SabqFonts.app(size: 20, weight: .bold))
                    .foregroundStyle(SabqTheme.textPrimary)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)

                if user.isVerified {
                    Image(systemName: "checkmark.seal.fill")
                        .font(SabqFonts.app(size: 15, weight: .semibold))
                        .foregroundStyle(AccountPalette.heroBlueBright)
                        .accessibilityLabel("حساب موثّق")
                }
            }

            if let email = user.email, !email.isEmpty {
                Text(email)
                    .font(SabqFonts.app(size: 12.5, weight: .regular))
                    .foregroundStyle(SabqTheme.textSecondary)
                    .lineLimit(1)
                    .truncationMode(.middle)
            }

            HStack(spacing: 6) {
                roleBadge(user: user)
                if inNewsroom {
                    Text("هيئة التحرير")
                        .font(SabqFonts.app(size: 11.5, weight: .medium))
                        .foregroundStyle(SabqTheme.textSecondary)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 3)
                        .background(Capsule(style: .continuous).fill(SabqTheme.chipFill))
                }
            }
            .padding(.top, 2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func roleBadge(user: APIUser) -> some View {
        Text(user.localizedRole)
            .font(SabqFonts.app(size: 11.5, weight: .bold))
            .foregroundStyle(SabqTheme.primary)
            .lineLimit(1)
            .padding(.horizontal, 10)
            .padding(.vertical, 3)
            .background(Capsule(style: .continuous).fill(AccountPalette.brandBg))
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
        ZStack {
            Circle()
                .fill(
                    LinearGradient(
                        colors: [SabqTheme.brandSky, SabqTheme.actionFill],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
                .frame(width: size, height: size)

            Group {
                if let avatarURL = user.avatar, let url = URL(string: avatarURL) {
                    CachedAsyncImage(url: url, contentMode: .fill) {
                        profileInitial(user: user, size: size - 5)
                    }
                    .frame(width: size - 5, height: size - 5)
                    .clipShape(Circle())
                } else {
                    profileInitial(user: user, size: size - 5)
                }
            }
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

    private func completionButtonLabel(title: String, icon: String, filled: Bool) -> some View {
        HStack(spacing: 6) {
            Image(systemName: icon)
                .font(SabqFonts.app(size: 13, weight: .semibold))
            Text(title)
                .font(SabqFonts.app(size: 13.5, weight: .semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .foregroundStyle(filled ? Color.white : SabqTheme.primary)
        .frame(maxWidth: .infinity)
        .frame(minHeight: 40)
        .padding(.horizontal, 10)
        .background(
            RoundedRectangle(cornerRadius: 12, style: .continuous)
                .fill(filled ? SabqTheme.actionFill : AccountPalette.brandBg)
        )
        .contentShape(Rectangle())
    }

    // MARK: - 2. Editorial & Admin Section

    @ViewBuilder
    private func editorialAndAdminSection(for user: APIUser) -> some View {
        let me = editorialMe?.userId == user.id ? editorialMe : nil
        let supervisorVisible = user.isPlatformAdmin || user.isAdminLike || me?.canNews == true
        // canReport في /me يشمل المحرر؛ «أخباري» لصاحب الأخبار الذي ليس محررًا.
        let reporterVisible = user.isReporter || (me?.canReport == true && me?.canNews != true)
        let writerVisible = user.isWriter || me?.canWrite == true
        let waiting = revisionsStore.count

        if supervisorVisible || reporterVisible || writerVisible {
            VStack(alignment: .leading, spacing: 10) {
                AccountSectionHeader(title: "عملي في سبق")

                if supervisorVisible {
                    if user.isPlatformAdmin {
                        NavigationLink(value: AdminDashboardRoute()) {
                            WorkGradientBanner(
                                title: "لوحة التحكم",
                                subtitle: "ما ينتظر قرارك، والأخبار، والمؤشرات",
                                pendingCount: pendingDecisions
                            )
                        }
                        .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))
                    } else {
                        NavigationLink(value: SupervisorNewsRoute()) {
                            WorkGradientBanner(
                                title: "لوحة التحكم",
                                subtitle: "أخبار المراسلين وطلبات التعديل بانتظار قرارك",
                                pendingCount: pendingDecisions
                            )
                        }
                        .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))
                    }
                }

                if reporterVisible || writerVisible {
                    AccountGroupCard {
                        if reporterVisible {
                            NavigationLink(value: MyNewsRoute()) {
                                AccountRow(
                                    title: "أخباري",
                                    subtitle: "ما يحتاج تعديلك، وحالة أخبارك، وخبر جديد",
                                    icon: "newspaper.fill",
                                    iconBg: AccountPalette.brandBg,
                                    iconFg: SabqTheme.primary,
                                    badgeText: (writerVisible ? nil : waiting).flatMap { $0 > 0 ? "\($0)" : nil }
                                )
                            }
                            .buttonStyle(.plain)
                        }

                        if reporterVisible && writerVisible {
                            AccountRowDivider()
                        }

                        if writerVisible {
                            NavigationLink(value: ContributorDashboardRoute()) {
                                AccountRow(
                                    title: "لوحة الكاتب",
                                    subtitle: "خطوتك التالية، ومقالاتي، وأدائي",
                                    icon: "square.and.pencil",
                                    iconBg: AccountPalette.indigoBg,
                                    iconFg: AccountPalette.indigoFg,
                                    badgeText: waiting > 0 ? "\(waiting)" : nil
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
        }

        if user.isPlatformAdmin {
            VStack(alignment: .leading, spacing: 10) {
                AccountSectionHeader(title: "معاينات")
                AccountGroupCard {
                    NavigationLink(value: SabqPlusRoute()) {
                        AccountRow(
                            title: "سبق بلس (معاينة)",
                            subtitle: "محاكاة الاستبدال عبر ولاء ون",
                            icon: "plus.diamond.fill",
                            iconBg: AccountPalette.amberBg,
                            iconFg: AccountPalette.amberFg
                        )
                    }
                    .buttonStyle(.plain)
                }
            }
        }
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

    // MARK: - 3. My Space (3-column Soft Bento)

    private var mySpaceSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            AccountSectionHeader(title: "مساحتي")

            HStack(alignment: .top, spacing: 10) {
                if authStore.isLoggedIn {
                    Button {
                        if interestsCategories.isEmpty {
                            interestsCategories = InterestsCategoryCache.shared.get()
                        }
                        showInterestsPicker = true
                    } label: {
                        SpaceBentoTile(
                            title: "اهتماماتي",
                            subtitle: interestsShortSubtitle,
                            icon: "tag.fill",
                            iconBg: AccountPalette.skyBg,
                            iconFg: AccountPalette.skyFg
                        )
                    }
                    .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))
                }

                NavigationLink(value: MyKeywordsRoute()) {
                    SpaceBentoTile(
                        title: "كلماتي",
                        subtitle: followedKeywords.followed.isEmpty
                            ? "تابع كلمة"
                            : "\(followedKeywords.followed.count.formatted()) كلمة",
                        icon: "number",
                        iconBg: AccountPalette.emeraldBg,
                        iconFg: AccountPalette.emeraldFg
                    )
                }
                .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))

                NavigationLink(value: SabqAIRoute()) {
                    SpaceBentoTile(
                        title: "عقل سبق",
                        subtitle: "منظومة الذكاء",
                        icon: "sparkles",
                        iconBg: AccountPalette.purpleBg,
                        iconFg: AccountPalette.purpleFg
                    )
                }
                .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var interestsShortSubtitle: String {
        let count = authStore.currentUser?.interests.count ?? 0
        switch count {
        case 0: return "اختر أقسامك"
        case 1: return "قسم واحد"
        case 2: return "قسمان"
        case 3...10: return "\(count) أقسام"
        default: return "\(count) قسماً"
        }
    }

    private func completionBannerHint(needsBasics: Bool, needsInterests: Bool) -> String {
        switch (needsBasics, needsInterests) {
        case (true, true): return "ساعدنا نقدّم لك تجربة شخصية أذكى"
        case (true, false): return "أكمل بياناتك الشخصية لتجربة أدق"
        case (false, true): return "اختر اهتماماتك لنرشّح لك ما يهمّك"
        case (false, false): return ""
        }
    }

    // MARK: - 4. Display & Reading (with Live Font Preview)

    private var displayAndReadingSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            AccountSectionHeader(title: "العرض والقراءة")

            AccountGroupCard {
                if FoldableDevice.isPhoneIdiom {
                    HStack(spacing: 12) {
                        AccountIconBadge(systemImage: "rectangle.stack.fill", bg: AccountPalette.brandBg, fg: SabqTheme.primary)
                        Toggle("التصميم الجديد «موجزك»", isOn: $usesMojaz)
                            .font(SabqFonts.app(size: 14.5, weight: .semibold))
                            .foregroundStyle(SabqTheme.textPrimary)
                            .tint(SabqTheme.primary)
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 12)

                    AccountRowDivider()
                }

                // المظهر
                HStack(spacing: 12) {
                    AccountIconBadge(systemImage: "sun.max.fill", bg: AccountPalette.amberBg, fg: AccountPalette.amberFg)
                    Text("المظهر")
                        .font(SabqFonts.app(size: 14.5, weight: .semibold))
                        .foregroundStyle(SabqTheme.textPrimary)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    AccountSegmentedControl(
                        accessibilityTitle: "المظهر",
                        selection: $appearanceRaw,
                        options: [
                            (AppAppearance.system.rawValue, "تلقائي"),
                            (AppAppearance.light.rawValue, "فاتح"),
                            (AppAppearance.dark.rawValue, "داكن")
                        ]
                    )
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 12)

                AccountRowDivider()

                // نمط البطاقة
                HStack(spacing: 12) {
                    AccountIconBadge(systemImage: "rectangle.grid.1x2.fill", bg: AccountPalette.brandBg, fg: SabqTheme.primary)
                    Text("نمط البطاقة")
                        .font(SabqFonts.app(size: 14.5, weight: .semibold))
                        .foregroundStyle(SabqTheme.textPrimary)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    AccountSegmentedControl(
                        accessibilityTitle: "نمط البطاقة",
                        selection: $cardStyleRaw,
                        options: [("classic", "كلاسيكي"), ("spacious", "موسّع")]
                    )
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 12)

                AccountRowDivider()

                // حجم الخط مع معاينة فورية
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 12) {
                        AccountIconBadge(systemImage: "textformat.size", bg: AccountPalette.indigoBg, fg: AccountPalette.indigoFg)
                        Text("حجم خط الأخبار")
                            .font(SabqFonts.app(size: 14.5, weight: .semibold))
                            .foregroundStyle(SabqTheme.textPrimary)
                            .lineLimit(1)
                        Spacer(minLength: 8)
                        HStack(spacing: 6) {
                            AccountStepButton(label: "أ-", accessibilityTitle: "تصغير خط المقالات") {
                                textSize = max(14, textSize - 1)
                            }
                            Text("\(Int(textSize))")
                                .font(SabqFonts.app(size: 13.5, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(SabqTheme.primary)
                                .frame(minWidth: 26)
                                .accessibilityLabel("حجم خط المقالات \(Int(textSize)) نقطة")
                            AccountStepButton(label: "أ+", accessibilityTitle: "تكبير خط المقالات") {
                                textSize = min(24, textSize + 1)
                            }
                        }
                    }

                    Text("عاجل: المملكة تطلق مبادرة تقنية جديدة لتعزيز الابتكار الرقمي.")
                        .font(SabqFonts.app(size: CGFloat(min(22, max(13, textSize - 1))), weight: .medium))
                        .foregroundStyle(SabqTheme.textPrimary)
                        .lineSpacing(4)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 10)
                        .background(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .fill(SabqTheme.background)
                        )
                        .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: textSize)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
            }
        }
    }

    // MARK: - 5. Notifications & Browsing Experience

    private var notificationsAndBrowsingSection: some View {
        let lite = LiteModeManager.shared
        return VStack(alignment: .leading, spacing: 10) {
            AccountSectionHeader(title: "التنبيهات والتجربة")

            AccountGroupCard {
                if authStore.isLoggedIn {
                    NavigationLink(value: ReaderNotificationSettingsRoute()) {
                        AccountRow(
                            title: "إعدادات الإشعارات",
                            subtitle: "الملخص اليومي والتوصيات وأوقات الهدوء",
                            icon: "bell.fill",
                            iconBg: AccountPalette.roseBg,
                            iconFg: AccountPalette.roseFg
                        )
                    }
                    .buttonStyle(.plain)

                    AccountRowDivider()

                    NavigationLink(destination: WCMatchEventNotificationsView()) {
                        AccountRow(
                            title: "تنبيهات المباريات",
                            subtitle: "تصلك من تطبيق فارا حتى لا تتكرر",
                            icon: "soccerball",
                            iconBg: AccountPalette.emeraldBg,
                            iconFg: AccountPalette.emeraldFg
                        )
                    }
                    .buttonStyle(.plain)

                    AccountRowDivider()
                }

                Button { showNewsletter = true } label: {
                    AccountRow(
                        title: "النشرة البريدية",
                        subtitle: "اشترك في ملخص الأخبار اليومي",
                        icon: "envelope.fill",
                        iconBg: AccountPalette.skyBg,
                        iconFg: AccountPalette.skyFg
                    )
                }
                .buttonStyle(.plain)

                AccountRowDivider()

                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 12) {
                        AccountIconBadge(systemImage: "slider.horizontal.3", bg: AccountPalette.tealBg, fg: AccountPalette.tealFg)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("وضع التصفح")
                                .font(SabqFonts.app(size: 14.5, weight: .semibold))
                                .foregroundStyle(SabqTheme.textPrimary)
                            Text(lite.browsingMode.arabicSubtitle)
                                .font(SabqFonts.app(size: 12, weight: .regular))
                                .foregroundStyle(SabqTheme.textSecondary)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }

                    SabqSegmentedPicker(
                        "وضع التصفح",
                        selection: Bindable(lite).browsingMode,
                        options: SabqBrowsingMode.allCases.map { ($0, $0.arabicLabel) },
                        onSurface: true
                    )
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
            }
        }
    }

    // MARK: - 6. Security & Privacy

    private var securityAndPrivacySection: some View {
        VStack(alignment: .leading, spacing: 10) {
            AccountSectionHeader(title: "الأمان والخصوصية")

            AccountGroupCard {
                if authStore.isLoggedIn {
                    Button { showChangePassword = true } label: {
                        AccountRow(
                            title: "كلمة المرور",
                            subtitle: "تحديث كلمة المرور الخاصة بحسابك",
                            icon: "lock.fill",
                            iconBg: AccountPalette.indigoBg,
                            iconFg: AccountPalette.indigoFg
                        )
                    }
                    .buttonStyle(.plain)

                    AccountRowDivider()

                    NavigationLink(destination: BlockedUsersView()) {
                        AccountRow(
                            title: "المستخدمون المحظورون",
                            subtitle: "من حظرتهم لا تظهر لك تعليقاتهم",
                            icon: "hand.raised.fill",
                            iconBg: AccountPalette.amberBg,
                            iconFg: AccountPalette.amberFg
                        )
                    }
                    .buttonStyle(.plain)

                    AccountRowDivider()
                }

                HStack(spacing: 12) {
                    AccountIconBadge(systemImage: "shield.lefthalf.filled", bg: AccountPalette.tealBg, fg: AccountPalette.tealFg)
                    Toggle(isOn: Binding(
                        get: { analyticsConsent },
                        set: {
                            analyticsConsent = $0
                            SabqAnalytics.setAnalyticsConsent($0)
                        }
                    )) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("تحليلات الاستخدام")
                                .font(SabqFonts.app(size: 14.5, weight: .semibold))
                                .foregroundStyle(SabqTheme.textPrimary)
                            Text("تساعدنا على تحسين الأخبار، ويمكنك إيقافها في أي وقت.")
                                .font(SabqFonts.app(size: 12, weight: .regular))
                                .foregroundStyle(SabqTheme.textSecondary)
                        }
                    }
                    .tint(SabqTheme.primary)
                }
                .padding(.horizontal, 14)
                .padding(.vertical, 12)
                .frame(minHeight: 56)

                AccountRowDivider()

                Button { showClearDataConfirm = true } label: {
                    AccountRow(
                        title: isClearingData ? "جارٍ مسح البيانات…" : "مسح البيانات المحلية",
                        subtitle: "المحفوظات وعمليات البحث والكلمات وذاكرة الصور",
                        icon: "tray.2.fill",
                        iconBg: AccountPalette.slateBg,
                        iconFg: AccountPalette.slateFg
                    )
                }
                .buttonStyle(.plain)
                .disabled(isClearingData)
            }
        }
    }

    // MARK: - 7. About

    private var aboutSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            AccountSectionHeader(title: "عن سبق")

            AccountGroupCard {
                Button { showContact = true } label: {
                    AccountRow(
                        title: "راسلنا",
                        subtitle: nil,
                        icon: "envelope.open.fill",
                        iconBg: AccountPalette.skyBg,
                        iconFg: AccountPalette.skyFg
                    )
                }
                .buttonStyle(.plain)

                AccountRowDivider()

                Link(destination: URL(string: "https://x.com/sabqorg")!) {
                    AccountRow(
                        title: "تابعنا على إكس",
                        subtitle: "@sabqorg",
                        icon: "at",
                        iconBg: AccountPalette.slateBg,
                        iconFg: AccountPalette.slateFg,
                        external: true
                    )
                }
                .buttonStyle(.plain)

                AccountRowDivider()

                Link(destination: URL(string: URLConstants.webOrigin)!) {
                    AccountRow(
                        title: "اقرأ أكثر على موقعنا",
                        subtitle: "sabq.org",
                        icon: "globe",
                        iconBg: AccountPalette.brandBg,
                        iconFg: SabqTheme.primary,
                        external: true
                    )
                }
                .buttonStyle(.plain)

                AccountRowDivider()

                NavigationLink(destination: TermsOfUseView()) {
                    AccountRow(
                        title: "شروط الاستخدام",
                        subtitle: nil,
                        icon: "doc.text.fill",
                        iconBg: AccountPalette.slateBg,
                        iconFg: AccountPalette.slateFg
                    )
                }
                .buttonStyle(.plain)

                AccountRowDivider()

                NavigationLink(destination: PrivacyPolicyView()) {
                    AccountRow(
                        title: "خصوصيتك أولاً",
                        subtitle: nil,
                        icon: "checkmark.shield.fill",
                        iconBg: AccountPalette.emeraldBg,
                        iconFg: AccountPalette.emeraldFg
                    )
                }
                .buttonStyle(.plain)
            }
        }
    }

    // MARK: - 8. Account Actions

    private var accountActionsSection: some View {
        HStack(spacing: 10) {
            Button { showLogoutConfirm = true } label: {
                HStack(spacing: 7) {
                    Image(systemName: "rectangle.portrait.and.arrow.right")
                        .font(SabqFonts.app(size: 14, weight: .semibold))
                        .accessibilityHidden(true)
                    Text("تسجيل الخروج")
                        .font(SabqFonts.app(size: 14.5, weight: .bold))
                }
                .foregroundStyle(SabqTheme.textPrimary)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .fill(SabqTheme.surface)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(AccountPalette.cardBorder, lineWidth: 1)
                )
                .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))

            Button { showDeleteAccount = true } label: {
                Text("حذف الحساب")
                    .font(SabqFonts.app(size: 13.5, weight: .semibold))
                    .foregroundStyle(AccountPalette.roseFg)
                    .padding(.horizontal, 16)
                    .frame(minHeight: 48)
                    .background(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .fill(AccountPalette.roseBg)
                    )
                    .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            .buttonStyle(AccountTapStyle(reduceMotion: reduceMotion))
            .accessibilityHint("حذف نهائي لحسابك وكل بياناتك من سبق")
        }
        .padding(.top, 4)
    }

    // MARK: - 9. App Info

    private var appInfoSection: some View {
        VStack(spacing: 10) {
            SabqBrandLogo(height: 44)
                .opacity(0.9)

            Text(Self.versionLabel)
                .font(SabqFonts.app(size: 12, weight: .medium))
                .foregroundStyle(SabqTheme.textTertiary)

            Text("صنع بكل حب في السعودية 🇸🇦")
                .font(SabqFonts.app(size: 12, weight: .regular))
                .foregroundStyle(SabqTheme.textSecondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 12)
        .padding(.bottom, 16)
    }
}

// MARK: - Soft Editorial Bento Palette & Components

private enum AccountPalette {
    static let heroBlueBright = SabqTheme.adaptive(0x1E9BE6, 0x3AA9EE)
    static let heroStart = SabqTheme.adaptive(0xEBF6FF, 0x162638)
    static let heroEnd = SabqTheme.adaptive(0xFFFFFF, 0x141E29)
    static let cardBorder = SabqTheme.adaptive(0xE6EEF6, 0x22303E)
    static let rowDivider = SabqTheme.adaptive(0xEDF2F7, 0x1F2C39)

    static let brandBg = SabqTheme.adaptive(0xE8F4FD, 0x152B3F)
    static let skyBg = SabqTheme.adaptive(0xE6F5FE, 0x122A3B)
    static let skyFg = SabqTheme.adaptive(0x0284C7, 0x38BDF8)
    static let amberBg = SabqTheme.adaptive(0xFEF4E2, 0x2F2515)
    static let amberFg = SabqTheme.adaptive(0xD97706, 0xFBBF24)
    static let emeraldBg = SabqTheme.adaptive(0xE6F7F0, 0x122B24)
    static let emeraldFg = SabqTheme.adaptive(0x059669, 0x34D399)
    static let purpleBg = SabqTheme.adaptive(0xF1ECFE, 0x241D38)
    static let purpleFg = SabqTheme.adaptive(0x7C3AED, 0xA78BFA)
    static let indigoBg = SabqTheme.adaptive(0xECEFFE, 0x1C2138)
    static let indigoFg = SabqTheme.adaptive(0x4F46E5, 0x818CF8)
    static let tealBg = SabqTheme.adaptive(0xE6F7F5, 0x122B2A)
    static let tealFg = SabqTheme.adaptive(0x0D9488, 0x2DD4BF)
    static let roseBg = SabqTheme.adaptive(0xFDECEF, 0x351820)
    static let roseFg = SabqTheme.adaptive(0xE11D48, 0xFB7185)
    static let slateBg = SabqTheme.adaptive(0xEEF2F6, 0x1E2936)
    static let slateFg = SabqTheme.adaptive(0x475569, 0x94A3B8)
    static let walletPillBg = SabqTheme.adaptive(0x142230, 0x0B121A)
}

/// ظل خفيف وناعم جدًا يحافظ على نقاء البطاقات بدون ثقل بصري.
private struct SoftElevationModifier: ViewModifier {
    @Environment(\.colorScheme) private var scheme

    func body(content: Content) -> some View {
        content.shadow(
            color: scheme == .dark
                ? Color.black.opacity(0.14)
                : Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.025),
            radius: scheme == .dark ? 6 : 4,
            x: 0,
            y: 1
        )
    }
}

private struct AccountHeroSurface<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 24, style: .continuous)
        content
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                shape.fill(
                    LinearGradient(
                        colors: [AccountPalette.heroStart, AccountPalette.heroEnd],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing
                    )
                )
            )
            .overlay(shape.stroke(AccountPalette.cardBorder, lineWidth: 1))
            .modifier(SoftElevationModifier())
    }
}

private struct AccountGroupCard<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        VStack(alignment: .leading, spacing: 0) {
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(shape.fill(SabqTheme.surface))
        .overlay(shape.stroke(AccountPalette.cardBorder, lineWidth: 1))
        .modifier(SoftElevationModifier())
    }
}

private struct AccountSectionHeader: View {
    let title: String

    var body: some View {
        Text(title)
            .font(SabqFonts.app(size: 12.5, weight: .bold))
            .foregroundStyle(SabqTheme.textSecondary)
            .padding(.horizontal, 6)
            .accessibilityAddTraits(.isHeader)
    }
}

private struct AccountIconBadge: View {
    let systemImage: String
    let bg: Color
    let fg: Color

    var body: some View {
        Image(systemName: systemImage)
            .font(SabqFonts.app(size: 14.5, weight: .semibold))
            .foregroundStyle(fg)
            .frame(width: 32, height: 32)
            .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(bg))
            .accessibilityHidden(true)
    }
}

private struct MemberMiniCard: View {
    let title: String
    let subtitle: String
    let icon: String
    let iconBg: Color
    let iconFg: Color
    let trailingPill: String?

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                AccountIconBadge(systemImage: icon, bg: iconBg, fg: iconFg)
                Spacer(minLength: 0)
                if let trailingPill {
                    Text(trailingPill)
                        .font(SabqFonts.app(size: 10.5, weight: .bold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(Capsule(style: .continuous).fill(AccountPalette.walletPillBg))
                } else {
                    Image(systemName: "chevron.forward")
                        .font(SabqFonts.app(size: 11.5, weight: .semibold))
                        .foregroundStyle(SabqTheme.textTertiary)
                        .accessibilityHidden(true)
                }
            }

            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(SabqFonts.app(size: 14, weight: .bold))
                    .foregroundStyle(SabqTheme.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                Text(subtitle)
                    .font(SabqFonts.app(size: 11.5, weight: .regular))
                    .foregroundStyle(SabqTheme.textSecondary)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(shape.fill(SabqTheme.surface))
        .overlay(shape.stroke(AccountPalette.cardBorder, lineWidth: 1))
        .contentShape(shape)
    }
}

private struct WorkGradientBanner: View {
    let title: String
    let subtitle: String
    let pendingCount: Int?

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: "square.grid.2x2.fill")
                .font(SabqFonts.app(size: 17, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 42, height: 42)
                .background(
                    RoundedRectangle(cornerRadius: 13, style: .continuous)
                        .fill(Color.white.opacity(0.18))
                )
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 8) {
                    Text(title)
                        .font(SabqFonts.app(size: 16, weight: .bold))
                        .foregroundStyle(.white)
                    if let pendingCount, pendingCount > 0 {
                        Text("\(pendingCount) بانتظارك")
                            .font(SabqFonts.app(size: 11, weight: .bold))
                            .monospacedDigit()
                            .foregroundStyle(SabqTheme.actionFill)
                            .padding(.horizontal, 9)
                            .padding(.vertical, 3)
                            .background(Capsule(style: .continuous).fill(.white))
                    }
                }
                Text(subtitle)
                    .font(SabqFonts.app(size: 12, weight: .regular))
                    .foregroundStyle(Color.white.opacity(0.86))
                    .lineLimit(2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Image(systemName: "chevron.forward")
                .font(SabqFonts.app(size: 13, weight: .semibold))
                .foregroundStyle(Color.white.opacity(0.85))
                .accessibilityHidden(true)
        }
        .padding(15)
        .background(
            shape.fill(
                LinearGradient(
                    colors: [Color(red: 11/255, green: 95/255, blue: 165/255), AccountPalette.heroBlueBright],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            )
        )
        .modifier(SoftElevationModifier())
        .contentShape(shape)
    }
}

private struct SpaceBentoTile: View {
    let title: String
    let subtitle: String
    let icon: String
    let iconBg: Color
    let iconFg: Color

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        VStack(alignment: .leading, spacing: 8) {
            AccountIconBadge(systemImage: icon, bg: iconBg, fg: iconFg)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(SabqFonts.app(size: 13.5, weight: .bold))
                    .foregroundStyle(SabqTheme.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
                Text(subtitle)
                    .font(SabqFonts.app(size: 11.5, weight: .regular))
                    .foregroundStyle(SabqTheme.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(shape.fill(SabqTheme.surface))
        .overlay(shape.stroke(AccountPalette.cardBorder, lineWidth: 1))
        .modifier(SoftElevationModifier())
        .contentShape(shape)
    }
}

private struct AccountRow: View {
    let title: String
    let subtitle: String?
    let icon: String
    let iconBg: Color
    let iconFg: Color
    var badgeText: String? = nil
    var external: Bool = false

    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            AccountIconBadge(systemImage: icon, bg: iconBg, fg: iconFg)

            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(title)
                        .font(SabqFonts.app(size: 14.5, weight: .semibold))
                        .foregroundStyle(SabqTheme.textPrimary)
                    if let badgeText {
                        Text(badgeText)
                            .font(SabqFonts.app(size: 11, weight: .bold))
                            .monospacedDigit()
                            .foregroundStyle(SabqTheme.primary)
                            .padding(.horizontal, 8)
                            .padding(.vertical, 2)
                            .background(Capsule(style: .continuous).fill(AccountPalette.brandBg))
                    }
                }
                if let subtitle {
                    Text(subtitle)
                        .font(SabqFonts.app(size: 12, weight: .regular))
                        .foregroundStyle(SabqTheme.textSecondary)
                        .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 2)
                        .multilineTextAlignment(.leading)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Image(systemName: external ? "arrow.up.forward" : "chevron.forward")
                .font(SabqFonts.app(size: 12, weight: .semibold))
                .foregroundStyle(SabqTheme.textTertiary.opacity(0.65))
                .accessibilityHidden(true)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .frame(minHeight: 54, alignment: .leading)
        .contentShape(Rectangle())
    }
}

private struct AccountRowDivider: View {
    var body: some View {
        Rectangle()
            .fill(AccountPalette.rowDivider)
            .frame(height: 1)
            .padding(.leading, 58)
            .padding(.trailing, 14)
            .accessibilityHidden(true)
    }
}

private struct AccountSegmentedControl: View {
    let accessibilityTitle: String
    @Binding var selection: String
    let options: [(value: String, label: String)]

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 2) {
            ForEach(options.indices, id: \.self) { index in
                let option = options[index]
                let isActive = option.value == selection
                Button { selection = option.value } label: {
                    Text(option.label)
                        .font(SabqFonts.app(size: 12, weight: isActive ? .bold : .medium))
                        .foregroundStyle(isActive ? SabqTheme.textPrimary : SabqTheme.textSecondary)
                        .padding(.horizontal, 10)
                        .frame(minHeight: 30)
                        .background(
                            Capsule(style: .continuous)
                                .fill(isActive ? SabqTheme.surface : Color.clear)
                                .shadow(color: isActive ? Color.black.opacity(0.05) : .clear, radius: 2, y: 1)
                        )
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isActive ? [.isSelected] : [])
            }
        }
        .padding(3)
        .background(Capsule(style: .continuous).fill(SabqTheme.background))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(accessibilityTitle)
        .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: selection)
    }
}

private struct AccountStepButton: View {
    let label: String
    let accessibilityTitle: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(label)
                .font(SabqFonts.app(size: 13, weight: .bold))
                .foregroundStyle(SabqTheme.textPrimary)
                .frame(width: 34, height: 34)
                .background(Circle().fill(SabqTheme.background))
                .overlay(Circle().stroke(AccountPalette.cardBorder, lineWidth: 1))
                .frame(width: 40, height: 40)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(accessibilityTitle)
    }
}

private struct AccountTapStyle: ButtonStyle {
    let reduceMotion: Bool

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.985 : 1.0)
            .opacity(configuration.isPressed ? 0.90 : 1.0)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.14), value: configuration.isPressed)
    }
}
