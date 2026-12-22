import SwiftUI

/// ترتيب محتوى الرئيسية من مخزن الأخبار نفسه بلا تكرار بين الأقسام.
enum MojazHomeFeed {
    static func lead(from store: ArticlesStore) -> [Article] {
        var seen = Set<String>()
        let pool = store.featuredArticles + store.allArticles
        return Array(pool.filter { hasPhoto($0) && $0.slug != nil && seen.insert($0.id).inserted }.prefix(5))
    }

    static func highlights(from store: ArticlesStore, excluding lead: [Article]) -> [Article] {
        var seen = Set(lead.map(\.id))
        let pool = store.trendingArticles + store.allArticles
        return Array(pool.filter { hasPhoto($0) && seen.insert($0.id).inserted }.prefix(3))
    }

    static func hasPhoto(_ article: Article) -> Bool { article.imageURL?.isEmpty == false }
}

struct MojazHomeView: View {
    @Environment(ArticlesStore.self) private var store
    @Environment(AuthStore.self) private var authStore
    @Environment(SabqNavigationState.self) private var navigation
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL

    /// nil = «لك».
    @State private var section: ArticleCategory?
    @State private var sectionArticles: [ArticleCategory: [Article]] = [:]
    @State private var deckIndex = 0
    @State private var headline: APIBreakingHeadline?
    @State private var showLogin = false
    @State private var isLoadingMore = false

    private let brief = MojazBriefStore.shared
    private let loyalty = MojazLoyaltyStore.shared
    private let shell = MojazShellState.shared
    private let sections: [ArticleCategory] = [.sports, .saudi, .world, .business, .stations, .tourism, .life]

    private var deck: [Article] {
        guard let section else { return MojazHomeFeed.lead(from: store) }
        return sectionArticles[section] ?? []
    }

    private var ambientArticle: Article? {
        deck.indices.contains(deckIndex) ? deck[deckIndex] : deck.first
    }

    var body: some View {
        GeometryReader { geo in
            let scale = min(1.14, max(0.9, geo.size.width / 390))
            ScrollViewReader { proxy in
                ScrollView(showsIndicators: false) {
                    LazyVStack(spacing: 0) {
                        top(scale: scale).id("top")
                        feed
                    }
                    .frame(width: geo.size.width)
                    .background(alignment: .top) { ambient(width: geo.size.width) }
                }
                .refreshable { await refresh() }
                .onReceive(NotificationCenter.default.publisher(for: .sabqHomeScrollToTop)) { _ in
                    withAnimation(.spring(response: 0.5, dampingFraction: 0.9)) { proxy.scrollTo("top", anchor: .top) }
                }
                .onChange(of: shell.predictionRequest) { _, _ in
                    withAnimation(.spring(response: 0.5, dampingFraction: 0.9)) { proxy.scrollTo("prediction", anchor: .center) }
                }
            }
        }
        .background(MojazColor.background.ignoresSafeArea())
        .sabqRTL()
        .sabqScreen("Home")
        .sheet(isPresented: $showLogin) { LoginSheet() }
        .task(id: authStore.isLoggedIn) { await loyalty.load(isLoggedIn: authStore.isLoggedIn) }
        .task { await MojazSportsStore.shared.load() }
        .task { await EconomyStore.shared.loadSnapshotIfNeeded(maxAge: 300) }
        .task(id: scenePhase) { await watchForNews() }
        .onChange(of: brief.index) { _, index in
            // البطاقة الظاهرة تتبع الخبر المسموع إن كان الموجز من هذه المجموعة.
            guard brief.isActive, let current = brief.current,
                  let match = deck.firstIndex(where: { $0.id == current.id }) else { return }
            withAnimation(.spring(response: 0.5, dampingFraction: 0.82)) { deckIndex = match }
        }
    }

    // MARK: الرأس

    private func ambient(width: CGFloat) -> some View {
        ZStack {
            if let ambientArticle {
                MojazPhoto(article: ambientArticle, pixels: 160)
                    .id(ambientArticle.id)
                    .transition(.opacity)
            }
        }
        .frame(width: width + 120, height: 640)
        .blur(radius: 46)
        .saturation(1.5)
        .overlay(Color(mojaz: 0xEEF7FE, opacity: 0.66))
        .mask {
            LinearGradient(
                stops: [.init(color: .black, location: 0), .init(color: .black, location: 0.55), .init(color: .clear, location: 1)],
                startPoint: .top, endPoint: .bottom
            )
        }
        .frame(width: width)
        .offset(y: -90)
        .animation(.easeInOut(duration: 0.6), value: ambientArticle?.id)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func top(scale: CGFloat) -> some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                SabqBrandLogo(height: 36)
                Spacer(minLength: 8)
                pointsPill
                NavigationLink(value: MojazRoute.search) {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 18, weight: .semibold))
                        .foregroundStyle(MojazColor.text)
                        .frame(width: 46, height: 46)
                        .mojazGlass(Circle())
                        .contentShape(Circle())
                }
                .buttonStyle(.mojazPress)
                .accessibilityLabel("ابحث أو اسأل سبق")
            }
            .padding(.horizontal, 20)
            .padding(.top, 4)

            chips.padding(.vertical, 14)

            if let headline { breakingPill(headline).padding(.bottom, 14) }

            if deck.isEmpty {
                deckPlaceholder(scale: scale)
            } else {
                MojazDeck(articles: deck, index: $deckIndex, scale: scale) { article in
                    shell.zoomedArticleID = article.id
                    navigation.paths[.home, default: NavigationPath()].append(article)
                }
                playButton.padding(.horizontal, 35).padding(.top, 10)
            }
        }
    }

    @ViewBuilder
    private var pointsPill: some View {
        if authStore.isLoggedIn {
            if let points = loyalty.totalPoints {
                Button { navigation.selectedTab = .profile } label: {
                    HStack(spacing: 5) {
                        Text(SabqFormatters.groupedLatin(points))
                            .mojazFont(17, .heavy)
                            .monospacedDigit()
                            .contentTransition(.numericText())
                        Text(MojazCopy.pointsUnit(points))
                            .mojazFont(14)
                            .foregroundStyle(MojazColor.secondary)
                    }
                    .foregroundStyle(MojazColor.text)
                    .padding(.horizontal, 16)
                    .frame(height: 46)
                    .mojazGlass(Capsule())
                }
                .buttonStyle(.mojazPress)
            }
        } else {
            Button { showLogin = true } label: {
                Text("سجّل واكسب نقاطًا")
                    .mojazFont(15, .bold)
                    .foregroundStyle(MojazColor.link)
                    .padding(.horizontal, 16)
                    .frame(height: 46)
                    .mojazGlass(Capsule())
            }
            .buttonStyle(.mojazPress)
        }
    }

    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip("لك", isOn: section == nil) { select(nil) }
                ForEach(sections) { item in
                    chip(item.title, isOn: section == item) { select(item) }
                }
            }
            .padding(.horizontal, 20)
        }
        .scrollClipDisabled()
    }

    private func chip(_ title: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button {
            SabqHaptics.selection()
            action()
        } label: {
            Text(title)
                .mojazFont(16, isOn ? .heavy : .semibold)
                .foregroundStyle(isOn ? Color.white : MojazColor.text)
                .padding(.horizontal, 19)
                .frame(height: 44)
                .background {
                    Capsule()
                        .fill(isOn ? MojazColor.selected : Color.white.opacity(0.78))
                        .shadow(color: isOn ? MojazColor.action.opacity(0.38) : .clear, radius: 10, y: 8)
                }
                .contentShape(Capsule())
        }
        .buttonStyle(.mojazPress)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }

    private func select(_ target: ArticleCategory?) {
        withAnimation(.spring(response: 0.42, dampingFraction: 0.82)) {
            section = target
            deckIndex = 0
        }
        guard let target, sectionArticles[target] == nil else { return }
        Task { await loadSection(target) }
    }

    private func loadSection(_ target: ArticleCategory) async {
        let result = await store.loadCategoryArticles(slug: target.slug)
        let picked = Array(result.articles.filter { MojazHomeFeed.hasPhoto($0) && $0.slug != nil }.prefix(5))
        guard !picked.isEmpty else {
            if section == target { section = nil }
            return
        }
        withAnimation(.easeOut(duration: 0.3)) { sectionArticles[target] = picked }
    }

    private func breakingPill(_ item: APIBreakingHeadline) -> some View {
        Button {
            if let slug = item.linkedArticleSlug, !slug.isEmpty {
                navigation.paths[.home, default: NavigationPath()].append(ArticleSlugRoute(slug: slug))
            } else if let url = item.externalUrl.flatMap(URL.init(string:)) {
                openURL(url)
            }
        } label: {
            HStack(spacing: 10) {
                Text("عاجل").mojazFont(15, .heavy).foregroundStyle(MojazColor.numeral)
                Text(item.headline)
                    .mojazFont(15, .semibold)
                    .foregroundStyle(MojazColor.text)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 12)
            .mojazGlass(RoundedRectangle(cornerRadius: 24, style: .continuous))
        }
        .buttonStyle(.mojazPress)
        .padding(.horizontal, 20)
    }

    private func deckPlaceholder(scale: CGFloat) -> some View {
        Group {
            if store.isLoading || section != nil || store.errorMessage == nil {
                SabqImagePlaceholder()
                    .frame(width: 320 * scale, height: 404 * scale)
                    .clipShape(RoundedRectangle(cornerRadius: 36, style: .continuous))
                    .accessibilityLabel("جارٍ تحميل موجزك")
            } else {
                VStack(spacing: 16) {
                    Text("تعذّر تحميل الأخبار")
                        .mojazFont(20, .heavy)
                        .foregroundStyle(MojazColor.text)
                    Button("حاول مرة أخرى") { Task { await refresh() } }
                        .mojazFont(16, .heavy)
                        .foregroundStyle(.white)
                        .padding(.horizontal, 28)
                        .frame(height: 50)
                        .background(MojazColor.action, in: Capsule())
                }
                .frame(height: 404 * scale)
            }
        }
        .frame(maxWidth: .infinity)
    }

    private var playButton: some View {
        let playable = deck.filter(MojazBriefStore.canPlay)
        return Button {
            SabqHaptics.medium()
            brief.start(deck, at: deckIndex == 0 ? 0 : deckIndex)
        } label: {
            HStack(spacing: 14) {
                Image(systemName: "play.fill")
                    .font(.system(size: 19))
                    .foregroundStyle(MojazColor.numeral)
                    .frame(width: 48, height: 48)
                    .background(Color.white, in: Circle())
                VStack(alignment: .leading, spacing: 1) {
                    Text("شغّل موجزك").mojazFont(18, .heavy)
                    Text(MojazCopy.briefMeta(count: playable.count, seconds: MojazBriefStore.estimatedSeconds(playable)))
                        .mojazFont(14)
                }
                Spacer(minLength: 8)
                MojazWave().padding(.trailing, 16)
            }
            .foregroundStyle(.white)
            .padding(8)
            .frame(minHeight: 64)
            .background {
                Capsule()
                    .fill(MojazColor.playGradient)
                    .shadow(color: MojazColor.action.opacity(0.38), radius: 15, y: 14)
            }
            .contentShape(Capsule())
        }
        .buttonStyle(.mojazPress)
        .disabled(playable.isEmpty)
        .opacity(playable.isEmpty ? 0 : 1)
    }

    // MARK: بقية الصفحة

    @ViewBuilder
    private var feed: some View {
        let lead = MojazHomeFeed.lead(from: store)
        let highlights = MojazHomeFeed.highlights(from: store, excluding: lead)
        let shown = Set((lead + highlights).map(\.id))
        let rest = store.latestArticles(excluding: shown)

        if highlights.count == 3 {
            MojazSectionTitle(title: "يهمك الآن")
                .padding(.horizontal, 20).padding(.top, 30).padding(.bottom, 14)
            MojazBento(articles: highlights).padding(.horizontal, 20)
        }

        MojazPredictionCard()
            .padding(.horizontal, 20).padding(.top, 28)
            .id("prediction")

        MojazEconomyCard()
            .padding(.horizontal, 20).padding(.top, 14)

        if !rest.isEmpty {
            MojazSectionTitle(title: "بقية الأخبار")
                .padding(.horizontal, 20).padding(.top, 30).padding(.bottom, 14)
            ForEach(Array(rest.enumerated()), id: \.element.id) { offset, article in
                NavigationLink(value: article) {
                    if offset % 5 == 0, MojazHomeFeed.hasPhoto(article) {
                        MojazWideCard(article: article)
                    } else {
                        MojazNewsRow(article: article)
                    }
                }
                .buttonStyle(.mojazPress)
                .padding(.horizontal, 20)
                .padding(.bottom, 16)
            }
            if store.hasMoreLatest(excluding: shown) { loadMoreButton(excluding: shown) }
        }

        Color.clear.frame(height: 190)
    }

    private func loadMoreButton(excluding shown: Set<String>) -> some View {
        Button {
            guard !isLoadingMore else { return }
            isLoadingMore = true
            Task {
                await store.loadMore(excluding: shown)
                isLoadingMore = false
            }
        } label: {
            Group {
                if isLoadingMore {
                    ProgressView()
                } else {
                    Text(store.loadMoreFailed ? "تعذّر التحميل، حاول مرة أخرى" : "المزيد من الأخبار")
                        .mojazFont(16, .heavy)
                }
            }
            .foregroundStyle(MojazColor.link)
            .frame(maxWidth: .infinity)
            .frame(height: 54)
            .background(MojazColor.soft, in: Capsule())
        }
        .buttonStyle(.mojazPress)
        .padding(.horizontal, 20)
        .padding(.top, 6)
    }

    // MARK: التحديث

    private func refresh() async {
        async let news: Void = store.loadArticles(ignoreCache: true)
        async let sports: Void = MojazSportsStore.shared.load(force: true)
        async let points: Void = loyalty.load(isLoggedIn: authStore.isLoggedIn, maxAge: 0)
        _ = await (news, sports, points)
        sectionArticles = [:]
        deckIndex = 0
        if let section { await loadSection(section) }
        await loadHeadline()
    }

    private func loadHeadline() async {
        guard let ticker = try? await APIClient.shared.fetchBreakingTicker() else { return }
        withAnimation(.easeOut(duration: 0.3)) {
            headline = ticker?.headlines.first { !$0.headline.isEmpty }
        }
    }

    /// إشارة خفيفة كل 30 ثانية والتطبيق ظاهر، والقائمة تُجلب عند تغيّرها فقط.
    private func watchForNews() async {
        guard scenePhase == .active else { return }
        await loadHeadline()
        var stamp = try? await APIClient.shared.fetchCacheInvalidationCheck().lastUpdate
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(30))
            guard !Task.isCancelled else { return }
            guard let latest = try? await APIClient.shared.fetchCacheInvalidationCheck().lastUpdate else { continue }
            if let stamp, latest > stamp {
                await store.checkForNewArticles()
                // القارئ في أعلى الموجز لا يُسحب المحتوى من تحته أثناء الاستماع.
                if !brief.isActive, navigation.paths[.home]?.isEmpty != false { store.applyPendingArticles() }
                await loadHeadline()
            }
            stamp = latest
        }
    }
}

// MARK: - بطاقات الموجز

/// بطاقات تُقلَّب أفقيًا، والتالية تطلّ من اليسار كما يقرأ العربي.
struct MojazDeck: View {
    let articles: [Article]
    @Binding var index: Int
    let scale: CGFloat
    let onOpen: (Article) -> Void

    @Environment(\.mojazZoomNamespace) private var zoom
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @GestureState(resetTransaction: Transaction(animation: MojazDeck.spring)) private var drag: CGFloat = 0
    private static let spring = Animation.spring(response: 0.5, dampingFraction: 0.8)

    private var step: CGFloat { 294 * scale }

    var body: some View {
        ZStack {
            ForEach(Array(articles.enumerated()), id: \.element.id) { offset, article in
                let distance = CGFloat(offset) - CGFloat(index) - drag / step
                if abs(CGFloat(offset - index)) <= 2 {
                    card(article, distance: distance, isFront: offset == index)
                        .onTapGesture {
                            if offset == index {
                                onOpen(article)
                            } else {
                                SabqHaptics.selection()
                                withAnimation(Self.spring) { index = offset }
                            }
                        }
                }
            }
        }
        // الإزاحة محسوبة من اليسار؛ محتوى كل بطاقة يعود إلى اليمين.
        .environment(\.layoutDirection, .leftToRight)
        .frame(maxWidth: .infinity)
        .frame(height: 414 * scale)
        .contentShape(Rectangle())
        .simultaneousGesture(swipe)
        .accessibilityElement(children: .contain)
    }

    private var swipe: some Gesture {
        DragGesture(minimumDistance: 16)
            .updating($drag) { value, state, _ in
                guard abs(value.translation.width) > abs(value.translation.height) else { return }
                let atEdge = (index == 0 && value.translation.width < 0)
                    || (index == articles.count - 1 && value.translation.width > 0)
                state = value.translation.width * (atEdge ? 0.3 : 1)
            }
            .onEnded { value in
                guard abs(value.translation.width) > abs(value.translation.height) else { return }
                let throwDistance = value.predictedEndTranslation.width
                var target = index
                if throwDistance > step * 0.4 { target += 1 }
                if throwDistance < -step * 0.4 { target -= 1 }
                target = min(max(0, target), max(0, articles.count - 1))
                if target != index { SabqHaptics.selection() }
                withAnimation(Self.spring) { index = target }
            }
    }

    private func card(_ article: Article, distance: CGFloat, isFront: Bool) -> some View {
        let depth = min(2, abs(distance))
        let turn = max(-1, min(1, distance)) * 16
        return MojazDeckCard(article: article)
            .frame(width: 320 * scale, height: 404 * scale)
            .environment(\.layoutDirection, .rightToLeft)
            .mojazZoomSource(id: article.id, namespace: zoom)
            .shadow(color: Color(mojaz: 0x144673).opacity(0.24), radius: 22, y: 18)
            .rotation3DEffect(.degrees(reduceMotion ? 0 : turn), axis: (x: 0, y: 1, z: 0), perspective: 0.35)
            .scaleEffect(1 - depth * 0.06)
            .offset(x: -distance * step)
            .zIndex(Double(10 - depth * 3))
            .accessibilityHidden(!isFront)
            .accessibilityAddTraits(.isButton)
            .accessibilityAdjustableAction { direction in
                switch direction {
                case .increment: index = min(index + 1, articles.count - 1)
                case .decrement: index = max(index - 1, 0)
                @unknown default: break
                }
            }
    }
}

private struct MojazDeckCard: View {
    let article: Article

    private var titleSize: CGFloat {
        article.title.count > 74 ? 18 : (article.title.count > 56 ? 20 : 22)
    }

    var body: some View {
        MojazPhoto(article: article, pixels: 1200)
            .overlay(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 5) {
                    HStack {
                        Text(article.categoryTitle)
                            .mojazFont(14, .bold)
                            .foregroundStyle(MojazColor.link)
                        Spacer(minLength: 8)
                        if article.viewsCount > 0 {
                            Text(MojazCopy.reads(article.viewsCount))
                                .mojazFont(14)
                                .foregroundStyle(MojazColor.secondary)
                        }
                    }
                    Text(article.title)
                        .mojazFont(titleSize, .heavy)
                        .lineSpacing(4)
                        .lineLimit(4)
                        .minimumScaleFactor(0.85)
                        .multilineTextAlignment(.leading)
                        .foregroundStyle(MojazColor.text)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(.top, 14)
                .padding(.horizontal, 18)
                .padding(.bottom, 17)
                .mojazGlass(RoundedRectangle(cornerRadius: 28, style: .continuous), floats: false)
                .padding(10)
            }
            .clipShape(RoundedRectangle(cornerRadius: 36, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: 36, style: .continuous))
            .aiImageBadgeOverlay(
                isVisible: article.isAiGeneratedImage, model: article.aiImageModel,
                inset: 16, corner: .topLeading
            )
            .accessibilityElement(children: .combine)
    }
}

private struct MojazWave: View {
    private let heights: [CGFloat] = [8, 16, 24, 14, 28, 18, 10, 20, 12]

    var body: some View {
        HStack(spacing: 3) {
            ForEach(heights.indices, id: \.self) { i in
                Capsule().fill(Color.white.opacity(0.8)).frame(width: 3, height: heights[i])
            }
        }
        .accessibilityHidden(true)
    }
}
