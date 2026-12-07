import SwiftUI
import Combine

// MARK: - View model

/// Owns the admin dashboard's data + the administrative actions (filter by
/// status, publish, apply edits). Mirrors the observation pattern used by
/// `ContributorDashboardViewModel`. Backed by `AdminServicing`, so the mocked
/// store can be swapped for a live API without touching the view.
@MainActor
final class AdminDashboardViewModel: ObservableObject {
    @Published var counts: AdminCounts?
    @Published var items: [AdminNewsItem] = []
    @Published var selectedStatus: AdminArticleStatus = .draft
    @Published var isLoading = true
    /// Stats load independently of the list (they're heavy) so the news list
    /// shows immediately while the cards fill in.
    @Published var isStatsLoading = true
    @Published var isLoadingMore = false
    @Published var error: String?
    /// Ids currently being published — drives the per-row spinner.
    @Published var publishingIds: Set<String> = []

    /// Total items behind the current tab (for the "load more" affordance).
    @Published private(set) var total = 0
    /// الترقيم مربوط بالحالة وحقبتها: صفحة «المزيد» من حالة سابقة أو من
    /// تحميل أول قديم لا تُلحق بالقائمة الحالية.
    private var cursor = EditorialPageCursor<AdminArticleStatus>(filter: .draft)

    /// True when there are more pages to fetch for the current tab.
    var canLoadMore: Bool { items.count < total }

    private let service: AdminServicing

    init(service: AdminServicing? = nil) {
        self.service = service ?? LiveAdminService()
    }

    /// Initial / pull-to-refresh load. The (slow) stats fetch runs in its own
    /// task so it doesn't block the news list from appearing.
    func load() async {
        isLoading = true
        error = nil
        Task { await refreshStats() }
        // القائمة الحالية تبقى ظاهرة أثناء السحب للتحديث.
        if await reloadFirstPage(failure: "تعذّر تحميل البيانات") {
            isLoading = false
        }
    }

    /// Fetch the lightweight counts (independent of the list).
    private func refreshStats() async {
        let generation = EditorialAccountScope.generation
        isStatsLoading = true
        defer { isStatsLoading = false }
        let fresh = try? await service.fetchCounts()
        // عدّادات حساب سابق لا تظهر للحالي.
        guard generation == EditorialAccountScope.generation else { return }
        counts = fresh ?? counts
    }

    /// Switch the active section and reload its first page.
    func select(_ status: AdminArticleStatus) async {
        guard status != selectedStatus else { return }
        selectedStatus = status
        // صفوف الحالة السابقة (بأزرار نشرها) لا تبقى تحت تبويب آخر.
        items = []
        total = 0
        isLoading = true
        if await reloadFirstPage(failure: "تعذّر تحميل البيانات") {
            isLoading = false
        }
    }

    /// Append the next page of the current tab.
    func loadMore() async {
        guard !isLoadingMore, canLoadMore else { return }
        let ticket = cursor.nextPageTicket()
        let generation = EditorialAccountScope.generation
        isLoadingMore = true
        defer { if cursor.accepts(ticket) { isLoadingMore = false } }
        do {
            let pageResult = try await service.fetchNews(status: ticket.filter, page: ticket.page)
            guard generation == EditorialAccountScope.generation, cursor.commit(ticket) else { return }
            // De-dupe defensively in case rows shifted between pages.
            let existing = Set(items.map(\.id))
            items.append(contentsOf: pageResult.items.filter { !existing.contains($0.id) })
            total = pageResult.total
        } catch {
            guard cursor.accepts(ticket), !Task.isCancelled else { return }
            self.error = "تعذّر جلب المزيد"
        }
    }

    /// Publish an item, then refresh the visible list + metrics so the change
    /// (item leaves a non-published tab, "published today" bumps) is reflected.
    func publish(_ item: AdminNewsItem) async {
        publishingIds.insert(item.id)
        defer { publishingIds.remove(item.id) }
        do {
            _ = try await service.publish(id: item.id)
            await refreshFirstPageAndMetrics()
        } catch {
            self.error = "تعذّر نشر الخبر"
        }
    }

    /// Called after the editor saves — refresh the visible list + metrics.
    func refreshAfterEdit() async {
        await refreshFirstPageAndMetrics()
    }

    // MARK: Editorial workflow

    func archive(_ item: AdminNewsItem, reason: String) async -> Bool {
        do {
            try await service.archive(id: item.id, reason: reason)
            await refreshFirstPageAndMetrics()
            return true
        } catch {
            self.error = "تعذّر أرشفة الخبر"
            return false
        }
    }

    func requestRevision(_ item: AdminNewsItem, notes: String) async -> Bool {
        do {
            try await service.requestRevision(id: item.id, notes: notes)
            await refreshFirstPageAndMetrics()
            return true
        } catch {
            self.error = "تعذّر إرسال طلب التعديل"
            return false
        }
    }

    func permanentDelete(_ item: AdminNewsItem, reason: String) async -> Bool {
        do {
            try await service.permanentDelete(id: item.id, reason: reason)
            await refreshFirstPageAndMetrics()
            return true
        } catch {
            self.error = "تعذّر الحذف النهائي"
            return false
        }
    }

    /// يعيد تحميل الصفحة الأولى للحالة الحالية في حقبة جديدة. يعيد true إن
    /// بقي هذا الطلب هو الأحدث (فيحق للمستدعي إطفاء مؤشر التحميل).
    @discardableResult
    private func reloadFirstPage(failure: String) async -> Bool {
        let accepted = await performReloadFirstPage(failure: failure)
        // أحدث طلب مقبول يطفئ مؤشر التحميل دائمًا، أيًّا كان مستدعيه: تحديث بعد
        // نشر أثناء تبديل التبويب يُبطل تذكرة طلب التبويب، فلا يطفئه هو.
        if accepted { isLoading = false }
        return accepted
    }

    private func performReloadFirstPage(failure: String) async -> Bool {
        let ticket = cursor.reset(to: selectedStatus)
        // «المزيد» الجاري لحقبة سابقة لم يعد يخص هذه القائمة.
        isLoadingMore = false
        let generation = EditorialAccountScope.generation
        do {
            let pageResult = try await service.fetchNews(status: ticket.filter, page: 1)
            guard generation == EditorialAccountScope.generation else {
                // تبدّل الحساب أثناء الطلب: لا يبقى شيء من قائمة السابق.
                guard cursor.accepts(ticket) else { return false }
                items = []
                total = 0
                return true
            }
            guard cursor.commit(ticket) else { return false }
            items = pageResult.items
            total = pageResult.total
            error = nil
            return true
        } catch {
            guard cursor.accepts(ticket) else { return false }
            if !Task.isCancelled { self.error = failure }
            return true
        }
    }

    private func refreshFirstPageAndMetrics() async {
        Task { await refreshStats() }
        await reloadFirstPage(failure: "تعذّر تحديث البيانات")
    }
}

// MARK: - Dashboard view

/// Streamlined newsroom dashboard for platform admins. Reachable from the
/// profile screen and pushed onto the shared `NavigationStack`.
struct AdminDashboardView: View {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @StateObject private var vm = AdminDashboardViewModel()
    @State private var pendingAction: AdminWorkflowAction?
    @State private var showNewArticleChoice = false
    @State private var pendingPublish: AdminNewsItem?
    /// Drives the push into the editor in "new article" mode ("news"/"opinion").
    @State private var newArticleType: String?
    /// ما ينتظر القرار (/editorial/news): الملخّص أعلى اللوحة، وملصق طلب
    /// التعديل على صف الخبر كما في «الأخبار والمقالات» على الويب. فشله لا يوقف اللوحة.
    @State private var queue: EditorialNewsBoard?
    @State private var hubTab: AdminHubTab = .home
    @State private var summary: EditorialAdminSummary?
    @State private var holds: EditorialHoldsBoard?

    private static let heroStart = SabqTheme.adaptive(0xEBF6FF, 0x162638)
    private static let heroEnd = SabqTheme.adaptive(0xFFFFFF, 0x141E29)
    private static let cardBorder = SabqTheme.adaptive(0xE6EEF6, 0x22303E)
    private static let brandBg = SabqTheme.adaptive(0xE8F4FD, 0x152B3F)
    private static let amberBg = SabqTheme.adaptive(0xFEF4E2, 0x2F2515)
    private static let amberFg = SabqTheme.adaptive(0xD97706, 0xFBBF24)
    private static let skyBg = SabqTheme.adaptive(0xE6F5FE, 0x122A3B)
    private static let skyFg = SabqTheme.adaptive(0x0284C7, 0x38BDF8)
    private static let indigoBg = SabqTheme.adaptive(0xECEFFE, 0x1C2138)
    private static let indigoFg = SabqTheme.adaptive(0x4F46E5, 0x818CF8)
    private static let urgentBg = SabqTheme.adaptive(0xFDECEF, 0x351820)
    private static let urgentFg = SabqTheme.adaptive(0xE11D48, 0xFB7185)
    private static let heroBlueBright = SabqTheme.adaptive(0x1E9BE6, 0x3AA9EE)

    private var softShadowColor: Color {
        colorScheme == .dark
            ? Color.black.opacity(0.14)
            : Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.025)
    }

    private var softShadowRadius: CGFloat { colorScheme == .dark ? 6 : 4 }

    var body: some View {
        ZStack(alignment: .bottom) {
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 14) {
                    switch hubTab {
                    case .home: hubHome
                    case .articles: hubArticles
                    case .inbox: hubInbox
                    }
                }
                .padding(.horizontal, 18)
                .padding(.top, 6)
                .padding(.bottom, 110)
                .frame(maxWidth: SabqLayout.readingWidth, alignment: .leading)
                .frame(maxWidth: .infinity)
            }
            hubTabBar
        }
        .sabqNavigationEdge()
        .toolbar(.hidden, for: .tabBar)
        .background(Self.canvas.ignoresSafeArea())
        .sabqRTL()
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(Self.canvas, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showNewArticleChoice = true } label: {
                    Label("جديد", systemImage: "plus")
                        .font(SabqFonts.app(size: 14, weight: .semibold))
                        .foregroundStyle(SabqTheme.primary)
                }
                .accessibilityLabel("إضافة خبر أو مقال جديد")
            }
        }
        .confirmationDialog("نوع المحتوى", isPresented: $showNewArticleChoice, titleVisibility: .visible) {
            Button("خبر") { newArticleType = "news" }
            Button("مقال رأي") { newArticleType = "opinion" }
            Button("إلغاء", role: .cancel) {}
        }
        .alert("تأكيد النشر الآن", isPresented: Binding(
            get: { pendingPublish != nil },
            set: { if !$0 { pendingPublish = nil } }
        ), presenting: pendingPublish) { item in
            Button("نشر الآن") { Task { await vm.publish(item) } }
            Button("إلغاء", role: .cancel) {}
        } message: { item in
            let noun = item.articleType == "opinion" ? "المقال" : "الخبر"
            if let schedule = item.schedulePresentation(), let when = schedule.fullLabel {
                Text("سيُنشر \(noun) فورًا. موعده المعروض: \(when). للجدولة في موعد آخر، افتح تعديل \(noun).")
            } else {
                Text("سيُنشر \(noun) فورًا. للجدولة في موعد لاحق، افتح تعديل \(noun).")
            }
        }
        // Registered here (not in ContentView) so the editor's save callback
        // can reach this screen's view model directly.
        .navigationDestination(for: AdminArticleEditorRoute.self) { route in
            AdminArticleEditorView(articleId: route.item.id, title: route.item.title) {
                Task { await vm.refreshAfterEdit() }
            }
        }
        .navigationDestination(for: AdminHoldsRoute.self) { _ in AdminHoldsScreen() }
        .navigationDestination(item: $newArticleType) { type in
            AdminArticleEditorView(articleId: nil, articleType: type, title: "") {
                Task { await vm.refreshAfterEdit() }
            }
        }
        .sheet(item: $pendingAction) { action in
            AdminReasonSheet(action: action) { reason in
                switch action {
                case .requestRevision(let item): return await vm.requestRevision(item, notes: reason)
                case .archive(let item):         return await vm.archive(item, reason: reason)
                case .permanentDelete(let item): return await vm.permanentDelete(item, reason: reason)
                }
            }
        }
        .task {
            Task { await loadQueue() }
            Task { await loadHubNumbers() }
            await vm.load()
        }
        .refreshable {
            Task { await loadQueue() }
            Task { await loadHubNumbers() }
            await vm.load()
        }
        .sabqScreen("AdminDashboard")
    }

    // MARK: بانتظار قرارك (Soft Editorial Bento Hero)

    /// طلبات التعديل المفتوحة لكل خبر، للملصق النابض على صفه.
    private var openRequests: [String: [EditorialNewsEditRequest]] {
        var map: [String: [EditorialNewsEditRequest]] = [:]
        for item in queue?.items ?? [] {
            if case .editRequest(let request) = item { map[request.articleId, default: []].append(request) }
        }
        return map
    }

    private func loadQueue() async {
        // بلا مصادقة ثنائية أو صلاحية: تبقى اللوحة كما كانت دون الملخّص.
        let generation = EditorialAccountScope.generation
        let fresh = try? await EditorialAPI.newsBoard(filter: .all)
        // ملخّص حساب سابق لا يظهر للحالي.
        guard generation == EditorialAccountScope.generation else { return }
        queue = fresh
    }

    // MARK: Hub (تصوّر لوحات الأدوار 12-07، بألوان Soft Bento)

    private static let canvas = SabqTheme.adaptive(0xF4F7FB, 0x0E1620)
    private static let lavender = SabqTheme.adaptive(0xEEF1FE, 0x1A2033)
    private static let rowRule = SabqTheme.adaptive(0xEEF2F6, 0x1F2B38)
    private static let holdFg = SabqTheme.adaptive(0xBF3038, 0xFB7185)
    private static let holdBg = SabqTheme.adaptive(0xFDECEC, 0x351820)
    private static let amberInk = SabqTheme.adaptive(0x946000, 0xFBBF24)
    private static let amberSoft = SabqTheme.adaptive(0xFFF6E5, 0x2F2515)
    private static let blueInk = SabqTheme.adaptive(0x0B6FA8, 0x5CC4FF)
    private static let blueSoft = SabqTheme.adaptive(0xE6F4FD, 0x152B3F)
    private static let indigoInk = SabqTheme.adaptive(0x4B4FB0, 0x818CF8)

    private func loadHubNumbers() async {
        let generation = EditorialAccountScope.generation
        async let freshSummary = try? EditorialAPI.summary()
        async let freshHolds = try? EditorialAPI.holds()
        let (s, h) = await (freshSummary, freshHolds)
        guard generation == EditorialAccountScope.generation else { return }
        summary = s ?? summary
        holds = h ?? holds
    }

    private var queueCount: Int { queue?.counts.all ?? 0 }
    private var holdsCount: Int { holds?.pending.count ?? 0 }
    private var inboxCount: Int {
        guard let inbox = summary?.inbox else { return 0 }
        return inbox.contactPending + inbox.ticketsOpen
    }

    private var todayLine: String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ar_SA@numbers=latn;calendar=gregorian")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = .autoupdatingCurrent
        f.dateFormat = "EEEE d MMMM · h:mm a"
        f.amSymbol = "ص"
        f.pmSymbol = "م"
        return f.string(from: Date())
    }

    private func hubHeader(eyebrow: String, title: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(eyebrow)
                .font(SabqFonts.app(size: 13))
                .foregroundStyle(SabqTheme.textSecondary)
            Text(title)
                .font(SabqFonts.app(size: 28, weight: .bold))
                .foregroundStyle(SabqTheme.textPrimary)
                .accessibilityAddTraits(.isHeader)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func hubLabel(_ text: String) -> some View {
        Text(text)
            .font(SabqFonts.app(size: 13))
            .foregroundStyle(SabqTheme.textSecondary)
            .padding(.top, 4)
    }

    private func whiteCard<Content: View>(@ViewBuilder _ content: () -> Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        return content()
            .background(shape.fill(SabqTheme.surface))
            .clipShape(shape)
            .shadow(color: Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.06), radius: 3, x: 0, y: 1)
    }

    // MARK: اللوحة

    @ViewBuilder
    private var hubHome: some View {
        hubHeader(eyebrow: todayLine, title: "لوحة التحكم")
        decisionsCard
        hubLabel("اليوم")
        todayCard
        hubLabel("الأقسام")
        sectionsCard
    }

    private var decisionsCard: some View {
        let total = queueCount + holdsCount + inboxCount
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        return VStack(alignment: .leading, spacing: 12) {
            Text("ما يخصك الآن")
                .font(SabqFonts.app(size: 13))
                .foregroundStyle(SabqTheme.textSecondary)
            HStack(alignment: .lastTextBaseline) {
                HStack(alignment: .lastTextBaseline, spacing: 6) {
                    Text("\(total)")
                        .font(SabqFonts.app(size: 34, weight: .bold))
                        .monospacedDigit()
                        .contentTransition(.numericText())
                    Text(total == 1 ? "قرار" : "قرارات")
                        .font(SabqFonts.app(size: 17, weight: .bold))
                }
                .foregroundStyle(SabqTheme.textPrimary)
                Spacer(minLength: 0)
                if let oldest = queue?.oldestAt, queueCount > 0 {
                    Text("أقدمها \(EditorialText.relative(oldest))")
                        .font(SabqFonts.app(size: 12))
                        .foregroundStyle(SabqTheme.textSecondary)
                }
            }
            if total == 0 {
                Text("لا شيء ينتظرك الآن.")
                    .font(SabqFonts.app(size: 13))
                    .foregroundStyle(SabqTheme.textSecondary)
            } else {
                HStack(spacing: 8) {
                    if queueCount > 0 {
                        NavigationLink(value: SupervisorNewsRoute()) {
                            decisionChip("\(queueCount) بانتظار قرارك", tint: SabqTheme.textPrimary)
                        }
                        .buttonStyle(.plain)
                    }
                    if holdsCount > 0 {
                        NavigationLink(value: AdminHoldsRoute()) {
                            decisionChip("\(holdsCount) محجوز", tint: Self.holdFg)
                        }
                        .buttonStyle(.plain)
                    }
                    if inboxCount > 0 {
                        Button { withAnimation(.snappy(duration: 0.2)) { hubTab = .inbox } } label: {
                            decisionChip("\(inboxCount) \(inboxCount == 1 ? "رسالة" : "رسائل")", tint: SabqTheme.textPrimary)
                        }
                        .buttonStyle(.plain)
                    }
                    Spacer(minLength: 0)
                }
            }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(shape.fill(LinearGradient(colors: [Self.heroStart, Self.lavender], startPoint: .topLeading, endPoint: .bottomTrailing)))
        .overlay(shape.stroke(Color.white.opacity(colorScheme == .dark ? 0.06 : 1), lineWidth: 1))
    }

    private func decisionChip(_ text: String, tint: Color) -> some View {
        Text(text)
            .font(SabqFonts.app(size: 13, weight: .semibold))
            .monospacedDigit()
            .foregroundStyle(tint)
            .padding(.horizontal, 14)
            .frame(minHeight: 38)
            .background(Capsule(style: .continuous).fill(SabqTheme.surface))
    }

    private var todayCard: some View {
        let today = summary?.today
        let cells: [(String, String)] = [
            (today.map { "\($0.published)" } ?? "—", "نُشر"),
            (today.map { "\($0.scheduled)" } ?? (vm.counts.map { "\($0.scheduled)" } ?? "—"), "مجدول"),
            (today.map { "\($0.drafts)" } ?? (vm.counts.map { "\($0.draft)" } ?? "—"), "مسودة"),
            (today.map { "\($0.editRequests)" } ?? "\(queue?.counts.editRequests ?? 0)", "طلبات تعديل"),
        ]
        return whiteCard {
            HStack(spacing: 0) {
                ForEach(cells.indices, id: \.self) { index in
                    let cell = cells[index]
                    VStack(spacing: 2) {
                        Text(cell.0)
                            .font(SabqFonts.app(size: 20, weight: .bold))
                            .monospacedDigit()
                            .foregroundStyle(SabqTheme.textPrimary)
                            .contentTransition(.numericText())
                        Text(cell.1)
                            .font(SabqFonts.app(size: 11))
                            .foregroundStyle(SabqTheme.textSecondary)
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(.vertical, 14)
            .padding(.horizontal, 6)
        }
    }

    private var sectionsCard: some View {
        whiteCard {
            VStack(spacing: 0) {
                NavigationLink(value: SupervisorNewsRoute()) {
                    sectionRow(icon: "circle.lefthalf.filled", title: "بانتظار قرارك", detail: "أخبار المراسلين، طلبات التعديل، الرأي",
                               badge: queueCount, fg: Self.amberInk, bg: Self.amberSoft)
                }
                .buttonStyle(.plain)
                Divider().overlay(Self.rowRule)
                NavigationLink(value: AdminHoldsRoute()) {
                    sectionRow(icon: "pause.fill", title: "أخبار محجوزة", detail: "كلمة محظورة · قرار رئيس التحرير",
                               badge: holdsCount, fg: Self.holdFg, bg: Self.holdBg)
                }
                .buttonStyle(.plain)
                Divider().overlay(Self.rowRule)
                Button { withAnimation(.snappy(duration: 0.2)) { hubTab = .articles } } label: {
                    sectionRow(icon: "line.3.horizontal", title: "كل المقالات", detail: "مسودات، مجدولة، منشورة، مؤرشفة",
                               badge: 0, fg: Self.blueInk, bg: Self.blueSoft)
                }
                .buttonStyle(.plain)
                Divider().overlay(Self.rowRule)
                Button { withAnimation(.snappy(duration: 0.2)) { hubTab = .inbox } } label: {
                    sectionRow(icon: "envelope.fill", title: "صندوق الإدارة", detail: "رسائل التواصل واستفسارات الكتّاب",
                               badge: inboxCount, fg: Self.indigoInk, bg: Self.lavender)
                }
                .buttonStyle(.plain)
            }
        }
    }

    private func sectionRow(icon: String, title: String, detail: String, badge: Int, fg: Color, bg: Color) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(SabqFonts.app(size: 14, weight: .bold))
                .foregroundStyle(fg)
                .frame(width: 36, height: 36)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(bg))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(SabqFonts.app(size: 15, weight: .semibold))
                    .foregroundStyle(SabqTheme.textPrimary)
                Text(detail)
                    .font(SabqFonts.app(size: 12))
                    .foregroundStyle(SabqTheme.textSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }
            Spacer(minLength: 0)
            if badge > 0 {
                Text("\(badge)")
                    .font(SabqFonts.app(size: 12, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(fg)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 3)
                    .background(Capsule(style: .continuous).fill(bg))
            }
            Image(systemName: "chevron.forward")
                .font(SabqFonts.app(size: 12, weight: .semibold))
                .foregroundStyle(SabqTheme.textTertiary)
                .accessibilityHidden(true)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .contentShape(Rectangle())
    }

    // MARK: المقالات

    @ViewBuilder
    private var hubArticles: some View {
        HStack(alignment: .bottom) {
            hubHeader(eyebrow: "كل الأقسام", title: "المقالات")
            Button { showNewArticleChoice = true } label: {
                Text("+ خبر أو رأي")
                    .font(SabqFonts.app(size: 14, weight: .semibold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 16)
                    .frame(minHeight: 40)
                    .background(Capsule(style: .continuous).fill(Self.heroBlueBright))
            }
            .buttonStyle(.plain)
            .fixedSize()
        }
        contentSection
        Text("المس أي مقال لفتحه في المحرر الكامل.")
            .font(SabqFonts.app(size: 12))
            .foregroundStyle(SabqTheme.textSecondary)
            .frame(maxWidth: .infinity)
    }

    // MARK: الصندوق

    @ViewBuilder
    private var hubInbox: some View {
        hubHeader(eyebrow: "رسائل القراء والكتّاب", title: "صندوق الإدارة")
        whiteCard {
            VStack(spacing: 0) {
                NavigationLink(value: AdminContactMessagesRoute()) {
                    sectionRow(icon: "envelope.fill", title: "رسائل التواصل",
                               detail: (summary?.inbox?.contactPending ?? 0) > 0 ? "\(summary?.inbox?.contactPending ?? 0) لم تُقرأ بعد" : "الواردة والرد عليها",
                               badge: summary?.inbox?.contactPending ?? 0, fg: Self.blueInk, bg: Self.blueSoft)
                }
                .buttonStyle(.plain)
                Divider().overlay(Self.rowRule)
                NavigationLink(value: AdminOpinionTicketsRoute()) {
                    sectionRow(icon: "text.bubble.fill", title: "استفسارات كتّاب الرأي",
                               detail: (summary?.inbox?.ticketsOpen ?? 0) > 0 ? "\(summary?.inbox?.ticketsOpen ?? 0) بانتظار ردك" : "محادثات كتّاب الرأي",
                               badge: summary?.inbox?.ticketsOpen ?? 0, fg: Self.indigoInk, bg: Self.lavender)
                }
                .buttonStyle(.plain)
            }
        }
    }

    // MARK: شريط التبويبات العائم

    private var hubTabBar: some View {
        HStack(spacing: 4) {
            hubTabButton(.home, "اللوحة")
            hubTabButton(.articles, "المقالات")
            hubTabButton(.inbox, "الصندوق")
        }
        .padding(.horizontal, 8)
        .frame(height: 62)
        .frame(maxWidth: .infinity)
        .background(Capsule(style: .continuous).fill(SabqTheme.surface))
        .shadow(color: Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.12), radius: 12, x: 0, y: 8)
        .padding(.horizontal, 24)
        .padding(.bottom, 10)
    }

    private func hubTabButton(_ tab: AdminHubTab, _ label: String) -> some View {
        let selected = hubTab == tab
        return Button {
            withAnimation(reduceMotion ? nil : .snappy(duration: 0.2)) { hubTab = tab }
        } label: {
            Text(label)
                .font(SabqFonts.app(size: 14, weight: .semibold))
                .foregroundStyle(selected ? Color.white : SabqTheme.textSecondary)
                .padding(.horizontal, 18)
                .frame(maxWidth: .infinity, minHeight: 46)
                .background(Capsule(style: .continuous).fill(selected ? Self.heroBlueBright : Color.clear))
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }

    // MARK: Content Tabs & List

    private var contentSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                sectionTitle("إدارة المحتوى")
                Spacer(minLength: 0)
                if vm.total > 0 {
                    Text("\(vm.total) مادة")
                        .font(SabqFonts.app(size: 12, weight: .medium))
                        .monospacedDigit()
                        .foregroundStyle(SabqTheme.textTertiary)
                        .padding(.horizontal, 6)
                }
            }

            AdminSegmentedControl(selected: vm.selectedStatus) { status in
                Task { await vm.select(status) }
            }

            listSection
        }
    }

    @ViewBuilder
    private var listSection: some View {
        // خطأ إجراء (نشر، أرشفة، إعادة للمراسل…) والقائمة ظاهرة: كان يُبتلع بصمت.
        if let error = vm.error, !vm.items.isEmpty {
            HStack(spacing: 8) {
                Image(systemName: "exclamationmark.triangle.fill")
                    .foregroundStyle(SabqTheme.danger)
                    .accessibilityHidden(true)
                Text(error)
                    .font(V2.font(14, .semibold))
                    .foregroundStyle(SabqTheme.danger)
                Spacer(minLength: 0)
                Button("إغلاق") { vm.error = nil }
                    .font(V2.font(13, .semibold))
            }
            .padding(12)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(SabqTheme.danger.opacity(0.08)))
            .padding(.bottom, 8)
        }
        if let error = vm.error, vm.items.isEmpty {
            ErrorStateView(message: error) { Task { await vm.load() } }
                .frame(maxWidth: .infinity, minHeight: 220)
        } else if vm.isLoading && vm.items.isEmpty {
            VStack(spacing: 10) {
                ForEach(0..<4, id: \.self) { _ in
                    AdminNewsRowSkeleton()
                }
            }
        } else if vm.items.isEmpty {
            let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
            VStack(spacing: 8) {
                Image(systemName: "tray")
                    .font(SabqFonts.app(size: 24, weight: .regular))
                    .foregroundStyle(SabqTheme.textTertiary)
                    .accessibilityHidden(true)
                Text("لا توجد أخبار")
                    .font(SabqFonts.app(size: 15, weight: .bold))
                    .foregroundStyle(SabqTheme.textPrimary)
                Text("لا شيء في \(vm.selectedStatus.label) حاليًا")
                    .font(SabqFonts.app(size: 13, weight: .regular))
                    .foregroundStyle(SabqTheme.textSecondary)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 40)
            .background(shape.fill(SabqTheme.surface))
            .overlay(shape.stroke(Self.cardBorder, lineWidth: 1))
        } else {
            VStack(spacing: 12) {
                LazyVStack(spacing: 10) {
                    ForEach(vm.items) { item in
                        VStack(alignment: .leading, spacing: 8) {
                            AdminNewsRow(
                                item: item,
                                isPublishing: vm.publishingIds.contains(item.id),
                                onPublish: { pendingPublish = item },
                                onRequestRevision: { pendingAction = .requestRevision(item) },
                                onArchive: { pendingAction = .archive(item) },
                                onPermanentDelete: { pendingAction = .permanentDelete(item) }
                            )
                            if let requests = openRequests[item.id], let first = requests.first(where: \.urgent) ?? requests.first {
                                NavigationLink(value: EditRequestReviewRoute(id: first.id)) {
                                    EditRequestBadge(outcome: .pending, detail: first.label ?? "", urgent: first.urgent, count: requests.count)
                                }
                                .buttonStyle(.plain)
                                .padding(.horizontal, 4)
                            }
                        }
                    }
                }

                if vm.canLoadMore {
                    loadMoreButton
                }
            }
        }
    }

    private var loadMoreButton: some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        return Button {
            Task { await vm.loadMore() }
        } label: {
            HStack(spacing: 8) {
                if vm.isLoadingMore {
                    ProgressView().controlSize(.small)
                } else {
                    Image(systemName: "arrow.down.circle.fill")
                        .font(SabqFonts.app(size: 15, weight: .semibold))
                }
                Text(vm.isLoadingMore ? "جارٍ الجلب…" : "جلب المزيد")
                    .font(SabqFonts.app(size: 14, weight: .bold))
            }
            .foregroundStyle(SabqTheme.primary)
            .frame(maxWidth: .infinity, minHeight: 48)
            .background(shape.fill(SabqTheme.surface))
            .overlay(shape.stroke(Self.cardBorder, lineWidth: 1))
            .shadow(color: softShadowColor, radius: softShadowRadius, x: 0, y: 1)
        }
        .buttonStyle(.plain)
        .disabled(vm.isLoadingMore)
    }

    private func sectionTitle(_ title: String) -> some View {
        Text(title)
            .font(SabqFonts.app(size: 12.5, weight: .bold))
            .foregroundStyle(SabqTheme.textSecondary)
            .padding(.horizontal, 6)
            .accessibilityAddTraits(.isHeader)
    }
}

// MARK: - Routes

/// Pushes the dashboard from the profile screen.
struct AdminDashboardRoute: Hashable {}

/// Pushes the simplified editor for a specific item.
struct AdminArticleEditorRoute: Hashable {
    let item: AdminNewsItem
}

/// شاشة «أخبار محجوزة» من بطاقة القرارات وصفّ الأقسام.
struct AdminHoldsRoute: Hashable {}

enum AdminHubTab: Hashable { case home, articles, inbox }

struct AdminHoldsScreen: View {
    var body: some View {
        ScrollView(showsIndicators: false) {
            PublishHoldsSection(showsEmpty: true)
                .padding(.horizontal, 16)
                .padding(.top, 10)
                .padding(.bottom, SabqLayout.tabBarClearance)
                .frame(maxWidth: SabqLayout.readingWidth, alignment: .leading)
                .frame(maxWidth: .infinity)
        }
        .background(SabqTheme.background)
        .sabqRTL()
        .navigationTitle("أخبار محجوزة")
        .navigationBarTitleDisplayMode(.inline)
        .sabqScreen("AdminHolds")
    }
}
