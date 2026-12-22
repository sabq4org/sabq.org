import SwiftUI

/// يقرر أي صفحة خبر تُفتح: الصفحة الجديدة داخل حاوية «موجزك» للأخبار العادية،
/// والصفحة السابقة لكل ما عداها (التصميم السابق، والفيديو، والإنفوجرافيك،
/// وألبومات الصور، والوضع الخفيف) حتى لا يفقد القارئ محتوى لا تعرضه الجديدة.
struct MojazArticleRouter: View {
    let article: Article

    @Environment(\.mojazZoomNamespace) private var zoom
    @Environment(LiteModeManager.self) private var liteMode
    @State private var detail: Article?
    @State private var related: [Article] = []
    @State private var opinion: OpinionArticle?
    @State private var needsClassic = false
    @State private var hasLoaded = false

    /// خارج حاوية «موجزك» لا مساحة تكبير، فيبقى المسار السابق بلا أي طلب إضافي.
    private var usesClassic: Bool {
        zoom == nil || needsClassic || liteMode.isLiteActive || Self.isRich(article)
    }

    var body: some View {
        Group {
            if usesClassic {
                ArticleDetailView(article: article)
                    .duoContentInsets()
                    .toolbar(.visible, for: .navigationBar)
            } else if let opinion {
                OpinionDetailView(opinion: opinion)
                    .toolbar(.visible, for: .navigationBar)
            } else {
                MojazArticleView(article: detail ?? article, related: related, isLoaded: hasLoaded)
                    .task { await load() }
            }
        }
        .mojazZoomDestination(id: article.id, namespace: zoom)
    }

    static func isRich(_ article: Article) -> Bool {
        article.isInfographic
            || article.videoURL?.isEmpty == false
            || article.weeklyPhotos?.isEmpty == false
            || article.mediaAssets?.contains { !$0.url.isEmpty && $0.url != article.imageURL } == true
            || article.whatsappCta != nil
    }

    private func load() async {
        guard !hasLoaded, let slug = article.slug, !slug.isEmpty else { hasLoaded = true; return }
        let cached = ArticleDetailCache.shared.entry(for: slug)
        if let cached { show(cached.article, cached.related) }
        if cached?.isFresh() != true, !needsClassic {
            if let fresh = await NewsService.fetchArticleDetail(slug: slug) {
                show(fresh.article, fresh.related)
            } else if cached == nil {
                // روابط قديمة قد تحمل مقال رأي بمسار خبر.
                if let found = await NewsService.fetchOpinionDetail(slug: slug) {
                    opinion = found
                } else {
                    needsClassic = true
                }
            }
        }
        guard !needsClassic, opinion == nil, !Task.isCancelled else { return }
        hasLoaded = true
        if let id = detail?.id { Task { try? await APIClient.shared.trackView(articleId: id) } }
        if related.isEmpty { related = await NewsService.fetchRelated(slug: slug) }
    }

    private func show(_ loaded: Article, _ others: [Article]) {
        if Self.isRich(loaded) {
            needsClassic = true
        } else {
            detail = loaded
            if !others.isEmpty { related = others }
        }
    }
}

private struct MojazArticleView: View {
    let article: Article
    let related: [Article]
    let isLoaded: Bool

    @Environment(\.dismiss) private var dismiss
    @Environment(AuthStore.self) private var authStore
    @Environment(BookmarksStore.self) private var bookmarks
    @Environment(LikesStore.self) private var likes
    @AppStorage("articleFontSize") private var fontSize = Double(SabqType.articleBody.size)
    @AppStorage("articleLineSpacing") private var lineSpacing = Double(SabqType.articleBody.lineSpacing)
    @AppStorage("articleUseReaderFont") private var useReaderFont = false

    @StateObject private var progress = ArticleScrollProgress()
    @State private var openedAt = Date()
    @State private var blocks: [ArticleBlock] = []
    @State private var parsedHTML = ""
    @State private var comments: CommentsStore?
    @State private var lightbox: IdentifiableURL?
    @State private var showReaderControls = false
    @State private var showLogin = false
    @State private var isLikeBusy = false
    @State private var isVisible = false

    private var summary: String { MojazBriefStore.spokenText(of: article) }
    private var isSaved: Bool { bookmarks.isBookmarked(article.id) }

    var body: some View {
        ZStack(alignment: .bottom) {
            GeometryReader { geo in
                ScrollView(showsIndicators: false) {
                    VStack(spacing: 0) {
                        hero(width: geo.size.width)
                        sheet.padding(.top, -60)
                    }
                    .frame(width: geo.size.width)
                }
                .sabqScrollProgressTracker { value in
                    progress.value = value
                    BehaviorTracker.shared.updateScroll(percent: Double(value))
                }
                .analyticsReadingProgress { value in
                    SabqAnalytics.updateReading(articleId: article.id, percent: Int(value * 100))
                }
            }
            .ignoresSafeArea(edges: .top)

            topButtons
            MojazReadingBar(
                progress: progress, openedAt: openedAt, isLoggedIn: authStore.isLoggedIn, isSaved: isSaved,
                onLogin: { showLogin = true }, onSave: toggleSave
            )
            .padding(.horizontal, 22)
            .padding(.bottom, 4)
        }
        .background(Color.white.ignoresSafeArea())
        .toolbar(.hidden, for: .navigationBar)
        .environment(\.sabqJustifiesBody, false)
        .sabqRTL()
        .sabqScreen("ArticleDetail")
        .sheet(isPresented: $showLogin) { LoginSheet() }
        .sheet(isPresented: $showReaderControls) {
            ReaderControlsSheet(fontSize: $fontSize, lineSpacing: $lineSpacing, useReaderFont: $useReaderFont)
                .presentationDetents([.medium])
        }
        .fullScreenCover(item: $lightbox) { holder in
            ImageLightbox(url: holder.url, placeholderImage: ImageCache.cachedAny(holder.url))
        }
        .task(id: article.bodyHTML) { await parseBody() }
        .task(id: isLoaded) { await beginSession() }
        .onDisappear(perform: endSession)
        .onReceive(NotificationCenter.default.publisher(for: SabqAnalytics.collectionDidChange)) { _ in
            guard isVisible, SabqAnalytics.analyticsCollectionEnabled else { return }
            SabqAnalytics.beginReading(articleId: article.id)
        }
    }

    // MARK: الصورة والأزرار

    private func hero(width: CGFloat) -> some View {
        MojazPhoto(article: article, pixels: 1600)
            .frame(width: width, height: 430)
            // الشارة تحت الأزرار العائمة وفوق حافة الورقة.
            .overlay(alignment: .bottom) {
                Color.clear
                    .frame(height: 300)
                    .aiImageBadgeOverlay(
                        isVisible: article.isAiGeneratedImage, model: article.aiImageModel,
                        inset: 18, corner: .topTrailing
                    )
            }
            // السحب للأسفل يمد الصورة بدل كشف فراغ فوقها.
            .visualEffect { content, proxy in
                let pull = max(0, proxy.frame(in: .scrollView).minY)
                return content
                    .scaleEffect(1 + pull / 430, anchor: .bottom)
            }
            .contentShape(Rectangle())
            .onTapGesture {
                if let url = article.imageURL.flatMap(URL.init(string:)) { lightbox = IdentifiableURL(url) }
            }
    }

    private var topButtons: some View {
        HStack {
            circleButton("chevron.down", label: "إغلاق الخبر") { dismiss() }
            Spacer()
            circleButton("square.and.arrow.up", label: "مشاركة", action: share)
        }
        .padding(.horizontal, 18)
        .padding(.top, 4)
        .frame(maxHeight: .infinity, alignment: .top)
    }

    private func circleButton(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button {
            SabqHaptics.light()
            action()
        } label: {
            Image(systemName: symbol)
                .font(.system(size: 18, weight: .bold))
                .foregroundStyle(MojazColor.text)
                .frame(width: 48, height: 48)
                .mojazGlass(Circle())
                .contentShape(Circle())
        }
        .buttonStyle(.mojazPress)
        .accessibilityLabel(label)
    }

    // MARK: الورقة

    private var sheet: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(article.categoryTitle)
                    .mojazFont(15, .bold)
                    .foregroundStyle(MojazColor.link)
                Spacer(minLength: 8)
                if article.viewsCount > 0 {
                    Text(MojazCopy.reads(article.viewsCount))
                        .mojazFont(15)
                        .foregroundStyle(MojazColor.secondary)
                }
            }
            .opacity(article.title.isEmpty ? 0 : 1)

            Text(article.title)
                .mojazFont(28, .heavy)
                .lineSpacing(6)
                .foregroundStyle(MojazColor.text)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
                .accessibilityAddTraits(.isHeader)

            if let subtitle = article.subtitle, !subtitle.isEmpty {
                Text(subtitle)
                    .mojazFont(18, .medium)
                    .lineSpacing(6)
                    .foregroundStyle(MojazColor.secondary)
                    .padding(.top, 10)
            }

            byline.padding(.top, 14)
            if !summary.isEmpty { summaryCard.padding(.top, 20) }
            articleBody.padding(.top, 22).analyticsReadingBody()
            updates
            actions.padding(.top, 26)
            if !related.isEmpty { more.padding(.top, 36) }
            if let comments {
                ArticleCommentsSection(store: comments).padding(.top, 36)
            }
            Color.clear.frame(height: 120)
        }
        .padding(.horizontal, 22)
        .padding(.top, 24)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white, in: UnevenRoundedRectangle(
            topLeadingRadius: 38, topTrailingRadius: 38, style: .continuous
        ))
    }

    @ViewBuilder
    private var byline: some View {
        if !article.title.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                if !article.author.isEmpty {
                    NavigationLink(value: AuthorRoute(
                        name: article.author, avatarURL: article.authorImageURL, role: article.authorRole
                    )) {
                        Text(article.author)
                            .mojazFont(15, .bold)
                            .foregroundStyle(MojazColor.text)
                            .frame(minHeight: 32)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                Text(verbatim: "\(article.publicationDate)، \(article.publicationClock)")
                    .mojazFont(14)
                    .foregroundStyle(MojazColor.secondary)
                if let updated = article.lastUpdatedLabel {
                    Text(verbatim: "آخر تحديث: \(updated)")
                        .mojazFont(14)
                        .foregroundStyle(MojazColor.secondary)
                }
            }
        }
    }

    private var summaryCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("الخلاصة")
                    .mojazFont(18, .heavy)
                    .foregroundStyle(MojazColor.text)
                Spacer(minLength: 8)
                if MojazBriefStore.canPlay(article) {
                    Button {
                        SabqHaptics.medium()
                        MojazBriefStore.shared.start([article], single: true)
                    } label: {
                        HStack(spacing: 8) {
                            Image(systemName: "play.fill").font(.system(size: 14))
                            Text("استمع").mojazFont(16, .heavy)
                        }
                        .foregroundStyle(.white)
                        .padding(.horizontal, 20)
                        .frame(height: 46)
                        .background(MojazColor.action, in: Capsule())
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.mojazPress)
                }
            }
            Text(summary)
                .mojazFont(18, .medium)
                .lineSpacing(9)
                .foregroundStyle(MojazColor.text)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(18)
        .background(MojazColor.soft, in: RoundedRectangle(cornerRadius: 30, style: .continuous))
    }

    private static func isHTML(_ text: String) -> Bool {
        let lower = text.lowercased()
        return ["<p", "<h1", "<h2", "<h3", "<h4", "<ul", "<ol", "<blockquote", "<img", "<div", "<a "]
            .contains { lower.contains($0) }
    }

    @ViewBuilder
    private var articleBody: some View {
        if Self.isHTML(article.bodyHTML) {
            if parsedHTML == article.bodyHTML {
                ArticleContentView(
                    blocks: blocks, fontSize: fontSize, lineSpacing: lineSpacing,
                    useReaderFont: useReaderFont, onImageTap: { lightbox = IdentifiableURL($0) }
                )
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 28)
            }
        } else if !isLoaded {
            ProgressView().frame(maxWidth: .infinity).padding(.vertical, 28)
        } else {
            VStack(alignment: .leading, spacing: 18) {
                ForEach(Array(Article.displayParagraphs(for: article.body).enumerated()), id: \.offset) { _, paragraph in
                    JustifiedText(
                        text: paragraph, fontSize: CGFloat(fontSize), weight: .regular,
                        useSerifReader: useReaderFont, lineSpacing: CGFloat(lineSpacing) + 3,
                        textColor: UIColor(MojazColor.text)
                    )
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
    }

    private func parseBody() async {
        let html = article.bodyHTML
        guard Self.isHTML(html), html != parsedHTML else { return }
        let parsed = await Task.detached(priority: .userInitiated) { ArticleHtmlParser.parse(html) }.value
        guard !Task.isCancelled else { return }
        blocks = parsed
        parsedHTML = html
    }

    @ViewBuilder
    private var updates: some View {
        if let lines = article.updateLines, !lines.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                ForEach(lines, id: \.id) { line in
                    Text(line.text)
                        .mojazFont(16, .semibold)
                        .lineSpacing(5)
                        .foregroundStyle(MojazColor.text)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(18)
            .background(MojazColor.background, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            .padding(.top, 22)
        }
    }

    private var actions: some View {
        let isLiked = likes.isLiked(article.id)
        return HStack(spacing: 10) {
            pill(isLiked ? "أعجبك" : "أعجبني", isOn: isLiked, action: toggleLike)
                .disabled(isLikeBusy || !isLoaded)
            pill("حجم الخط", isOn: false) { showReaderControls = true }
        }
    }

    private func pill(_ title: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button {
            SabqHaptics.light()
            action()
        } label: {
            Text(title)
                .mojazFont(16, .heavy)
                .foregroundStyle(isOn ? Color.white : MojazColor.link)
                .frame(maxWidth: .infinity)
                .frame(height: 50)
                .background(isOn ? MojazColor.selected : MojazColor.soft, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.mojazPress)
    }

    private var more: some View {
        VStack(alignment: .leading, spacing: 14) {
            MojazSectionTitle(title: "أكمل مع")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 14) {
                    ForEach(related.filter(MojazHomeFeed.hasPhoto).prefix(6)) { item in
                        NavigationLink(value: item) {
                            MojazPhotoCard(article: item, width: 240, height: 270, radius: 32)
                        }
                        .buttonStyle(.mojazPress)
                    }
                }
                .padding(.horizontal, 22)
                .padding(.bottom, 24)
            }
            .padding(.horizontal, -22)
        }
    }

    // MARK: الأفعال والقياس

    private func toggleSave() {
        SabqHaptics.medium()
        bookmarks.toggle(article.id, article: article)
        SabqAnalytics.bookmarkToggle(id: article.id, isBookmarked: bookmarks.isBookmarked(article.id))
    }

    private func toggleLike() {
        guard !isLikeBusy else { return }
        isLikeBusy = true
        let id = article.id
        Task {
            if let result = await likes.toggle(id) {
                SabqAnalytics.articleLike(id: id, liked: result.liked)
            }
            isLikeBusy = false
        }
    }

    private func share() {
        guard let url = article.articleURL.flatMap(URL.init(string:)) ?? URL(string: URLConstants.webOrigin) else { return }
        let id = article.id
        SabqAnalytics.shareIntent(articleId: id)
        SabqShareHelper.presentShareSheet(with: url) { completed in
            if completed { SabqAnalytics.shareCompleted(articleId: id, stage: "ios_completion") }
        }
    }

    /// بعد وصول الحمولة فقط: خبر الرابط العميق معرّفه المؤقت ليس معرّفًا حقيقيًا.
    private func beginSession() async {
        guard isLoaded, article.id != article.slug else { return }
        isVisible = true
        openedAt = Date()
        OpenedArticlesStore.shared.record(article)
        SabqAnalytics.articleView(id: article.id, title: article.title, category: article.categoryTitle)
        BehaviorTracker.shared.startSession(articleId: article.id)
        SabqAnalytics.beginReading(articleId: article.id)
        if comments == nil, let slug = article.slug {
            let store = CommentsStore(slug: slug)
            comments = store
            Task { await store.load() }
        }
        await likes.reconcile(article.id)
    }

    private func endSession() {
        guard isVisible else { return }
        isVisible = false
        BehaviorTracker.shared.endSession()
        SabqAnalytics.endReading(articleId: article.id)
    }
}

/// شريط القراءة: الحلقة تكتمل بإتمام النص ودقيقة قراءة معًا، وهو شرط الخادم
/// لاحتساب نقاط القراءة.
private struct MojazReadingBar: View {
    @ObservedObject var progress: ArticleScrollProgress
    let openedAt: Date
    let isLoggedIn: Bool
    let isSaved: Bool
    let onLogin: () -> Void
    let onSave: () -> Void
    @State private var furthest: Double = 0

    var body: some View {
        TimelineView(.periodic(from: openedAt, by: 1)) { context in
            let share = min(furthest, max(0, context.date.timeIntervalSince(openedAt)) / 60)
            HStack(spacing: 12) {
                ZStack {
                    Circle().stroke(Color(mojaz: 0xD3E3EF), lineWidth: 5)
                    Circle()
                        .trim(from: 0, to: share)
                        .stroke(MojazColor.action, style: StrokeStyle(lineWidth: 5, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                        .animation(.linear(duration: 0.4), value: share)
                    Text(verbatim: "+3")
                        .mojazFont(15, .heavy)
                        .foregroundStyle(MojazColor.text)
                        .environment(\.layoutDirection, .leftToRight)
                }
                .padding(2.5)
                .frame(width: 52, height: 52)
                .accessibilityHidden(true)

                if isLoggedIn {
                    label(share >= 0.98 ? "أكملت القراءة، تُحتسب عند خروجك" : "أكمل القراءة واكسب")
                } else {
                    Button(action: onLogin) { label("سجّل واكسب من قراءتك").contentShape(Rectangle()) }
                        .buttonStyle(.plain)
                }

                Button(action: onSave) {
                    Image(systemName: isSaved ? "bookmark.fill" : "bookmark")
                        .font(.system(size: 20, weight: .semibold))
                        .foregroundStyle(isSaved ? Color.white : MojazColor.link)
                        .frame(width: 52, height: 52)
                        .background(isSaved ? MojazColor.selected : MojazColor.soft, in: Circle())
                        .contentShape(Circle())
                }
                .buttonStyle(.mojazPress)
                .accessibilityLabel(isSaved ? "إزالة من المحفوظات" : "حفظ الخبر")
            }
            .padding(8)
            .mojazGlass(Capsule())
        }
        .onChange(of: progress.value) { _, value in furthest = max(furthest, Double(value)) }
    }

    private func label(_ text: String) -> some View {
        Text(text)
            .mojazFont(16, .bold)
            .foregroundStyle(MojazColor.text)
            .lineLimit(2)
            .minimumScaleFactor(0.8)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}
