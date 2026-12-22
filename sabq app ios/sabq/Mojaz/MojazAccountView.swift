import SwiftUI

struct MojazAccountView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(ArticlesStore.self) private var articlesStore
    @Environment(BookmarksStore.self) private var bookmarks
    @Environment(SabqNavigationState.self) private var navigation
    @AppStorage(MojazDesign.preferenceName) private var usesMojaz = true
    @State private var showLogin = false
    private let loyalty = MojazLoyaltyStore.shared
    private let brief = MojazBriefStore.shared

    private var saved: [Article] { bookmarks.bookmarkedArticles(from: articlesStore.allArticles) }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(showsIndicators: false) {
                VStack(spacing: 0) {
                    Text("حسابي")
                        .mojazFont(34, .heavy)
                        .foregroundStyle(MojazColor.text)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 20)
                        .padding(.top, 10)
                        .accessibilityAddTraits(.isHeader)
                        .id("top")

                    pointsCard.padding(.horizontal, 20).padding(.top, 16)
                    streakCard.padding(.horizontal, 20).padding(.top, 14)
                    if !loyalty.rewards.isEmpty { rewards.padding(.top, 30) }
                    if !saved.isEmpty { savedStrip.padding(.top, 20) }
                    links.padding(.horizontal, 20).padding(.top, 24)
                    Color.clear.frame(height: 180)
                }
            }
            .refreshable { await loyalty.load(isLoggedIn: authStore.isLoggedIn, maxAge: 0) }
            .onReceive(NotificationCenter.default.publisher(for: .sabqHomeScrollToTop)) { _ in
                withAnimation { proxy.scrollTo("top", anchor: .top) }
            }
        }
        .background(MojazColor.background.ignoresSafeArea())
        .sabqRTL()
        .sheet(isPresented: $showLogin) { LoginSheet() }
        .task(id: "\(authStore.isLoggedIn)-\(navigation.selectedTab == .profile)") {
            await loyalty.load(isLoggedIn: authStore.isLoggedIn, maxAge: 20)
        }
    }

    // MARK: النقاط

    @ViewBuilder
    private var pointsCard: some View {
        if authStore.isLoggedIn {
            let progress = loyalty.summary?.progressToNext
            NavigationLink(value: LoyaltyAccountRoute()) {
                gradientCard(ring: progress?.fraction ?? 0) {
                    Text(loyalty.summary?.resolvedTier.nameAr ?? "نقاطك")
                        .mojazFont(16, .bold)
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(loyalty.totalPoints.map(SabqFormatters.groupedLatin) ?? "0")
                            .mojazFont(64, .heavy)
                            .monospacedDigit()
                            .lineLimit(1)
                            .minimumScaleFactor(0.5)
                            .contentTransition(.numericText())
                        Text(MojazCopy.pointsUnit(loyalty.totalPoints ?? 0)).mojazFont(18, .bold)
                    }
                    .redacted(reason: loyalty.summary == nil ? .placeholder : [])
                    if let progress, let next = progress.next {
                        Text(verbatim: "\(MojazCopy.points(progress.pointsToNext)) وتصبح «\(next.nameAr)»")
                            .mojazFont(15, .semibold)
                    }
                }
            }
            .buttonStyle(.mojazPress)
        } else {
            gradientCard(ring: 0.25) {
                Text("القراءة تكافئك").mojazFont(16, .bold)
                Text("سجّل واجمع\nنقاطك")
                    .mojazFont(32, .heavy)
                    .lineSpacing(4)
                Button { showLogin = true } label: {
                    Text("سجّل الدخول")
                        .mojazFont(17, .heavy)
                        .foregroundStyle(MojazColor.link)
                        .padding(.horizontal, 28)
                        .frame(height: 50)
                        .background(Color.white, in: Capsule())
                        .contentShape(Capsule())
                }
                .buttonStyle(.mojazPress)
                .padding(.top, 10)
            }
        }
    }

    private func gradientCard<Content: View>(ring: Double, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 6, content: content)
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 150, alignment: .leading)
            .padding(22)
            .background {
                MojazColor.accountGradient
                    .overlay(alignment: .trailing) {
                        ZStack {
                            Circle().stroke(Color.white.opacity(0.2), lineWidth: 22)
                            Circle()
                                .trim(from: 0, to: ring)
                                .stroke(Color.white.opacity(0.8), style: StrokeStyle(lineWidth: 22, lineCap: .round))
                                .rotationEffect(.degrees(-90))
                        }
                        .frame(width: 190, height: 190)
                        .offset(x: -70)
                        .accessibilityHidden(true)
                    }
                    .clipShape(RoundedRectangle(cornerRadius: 36, style: .continuous))
                    .shadow(color: MojazColor.action.opacity(0.32), radius: 20, y: 16)
            }
    }

    // MARK: الأيام المتتالية

    private var streakCard: some View {
        let streak = authStore.isLoggedIn ? (loyalty.summary?.streakDays ?? 0) : brief.guestStreak
        return VStack(alignment: .leading, spacing: 14) {
            Text(MojazCopy.streakSentence(streak))
                .mojazFont(16, .heavy)
                .foregroundStyle(MojazColor.text)
            MojazWeekStrip(streak: streak, cellHeight: 58, numberSize: 18)
        }
        .padding(18)
        .mojazCard()
    }

    // MARK: المكافآت

    private var rewards: some View {
        VStack(spacing: 14) {
            MojazSectionTitle(title: "استبدل نقاطك").padding(.horizontal, 20)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 12) {
                    ForEach(loyalty.rewards) { reward in
                        NavigationLink(value: LoyaltyAccountRoute()) {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(SabqFormatters.groupedLatin(reward.pointsCost))
                                    .mojazFont(40, .heavy)
                                    .monospacedDigit()
                                    .foregroundStyle(MojazColor.numeral)
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.6)
                                Text(reward.nameAr)
                                    .mojazFont(16, .bold)
                                    .foregroundStyle(MojazColor.text)
                                    .lineLimit(2, reservesSpace: true)
                                    .multilineTextAlignment(.leading)
                                Text(reward.canRedeem ? "استبدل" : (reward.pointsShort > 0
                                    ? "ينقصك \(SabqFormatters.groupedLatin(reward.pointsShort))" : "التفاصيل"))
                                    .mojazFont(15, .heavy)
                                    .foregroundStyle(reward.canRedeem ? Color.white : MojazColor.link)
                                    .frame(maxWidth: .infinity)
                                    .frame(height: 44)
                                    .background(reward.canRedeem ? MojazColor.action : MojazColor.soft, in: Capsule())
                                    .padding(.top, 10)
                            }
                            .padding(18)
                            .frame(width: 176, alignment: .leading)
                            .mojazCard()
                        }
                        .buttonStyle(.mojazPress)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 24)
            }
        }
    }

    // MARK: المحفوظات والروابط

    private var savedStrip: some View {
        VStack(spacing: 14) {
            HStack {
                MojazSectionTitle(title: "محفوظاتي")
                NavigationLink(value: MojazRoute.bookmarks) {
                    Text("الكل")
                        .mojazFont(16, .bold)
                        .foregroundStyle(MojazColor.link)
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 20)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 14) {
                    ForEach(saved.prefix(10)) { article in
                        NavigationLink(value: article) {
                            MojazPhotoCard(article: article, width: 210, height: 220)
                        }
                        .buttonStyle(.mojazPress)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 24)
            }
        }
    }

    private var links: some View {
        VStack(spacing: 0) {
            linkRow("كل الأقسام والخدمات", route: .explore)
            divider
            linkRow("الإعدادات والحساب", route: .settings)
            divider
            Button {
                SabqHaptics.medium()
                brief.close()
                usesMojaz = false
            } label: { rowLabel("ارجع للتصميم القديم") }
                .buttonStyle(.plain)
                .accessibilityHint("يعيد شكل التطبيق السابق، ويمكنك العودة من الإعدادات")
        }
        .mojazCard()
    }

    private var divider: some View {
        Rectangle().fill(Color(mojaz: 0xEEF2F6)).frame(height: 1).padding(.horizontal, 20)
    }

    private func linkRow(_ title: String, route: MojazRoute) -> some View {
        NavigationLink(value: route) { rowLabel(title) }.buttonStyle(.plain)
    }

    private func rowLabel(_ title: String) -> some View {
        Text(title)
            .mojazFont(17, .semibold)
            .foregroundStyle(MojazColor.text)
            .frame(maxWidth: .infinity, minHeight: 58, alignment: .leading)
            .padding(.horizontal, 20)
            .contentShape(Rectangle())
    }
}
