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
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 18) {
                decisionHero
                metricsSection
                inboxSection
                contentSection
            }
            .padding(.horizontal, 16)
            .padding(.top, 10)
            .padding(.bottom, SabqLayout.tabBarClearance)
            .frame(maxWidth: SabqLayout.readingWidth, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .sabqNavigationEdge()
        .sabqAutoHideTabBar()
        .background(SabqTheme.background)
        .sabqRTL()
        .navigationTitle("لوحة التحكم")
        .navigationBarTitleDisplayMode(.large)
        .toolbarBackground(SabqTheme.background, for: .navigationBar)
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
            await vm.load()
        }
        .refreshable {
            Task { await loadQueue() }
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

    private var decisionHero: some View {
        let board = queue
        let requests = openRequests.values.flatMap { $0 }
        let urgent = requests.filter(\.urgent).count
        let total = board?.counts.all ?? 0
        let editRequests = board?.counts.editRequests ?? 0
        let reporterItems = max(0, total - editRequests)
        let shape = RoundedRectangle(cornerRadius: 24, style: .continuous)

        return VStack(alignment: .leading, spacing: 12) {
            NavigationLink(value: SupervisorNewsRoute()) {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(alignment: .center, spacing: 10) {
                        Image(systemName: "tray.and.arrow.down.fill")
                            .font(SabqFonts.app(size: 16, weight: .semibold))
                            .foregroundStyle(.white)
                            .frame(width: 38, height: 38)
                            .background(
                                RoundedRectangle(cornerRadius: 12, style: .continuous).fill(
                                    LinearGradient(
                                        colors: [Self.heroBlueBright, SabqTheme.actionFill],
                                        startPoint: .topLeading,
                                        endPoint: .bottomTrailing
                                    )
                                )
                            )
                            .accessibilityHidden(true)

                        VStack(alignment: .leading, spacing: 2) {
                            Text("بانتظار قرارك")
                                .font(SabqFonts.app(size: 16.5, weight: .bold))
                                .foregroundStyle(SabqTheme.textPrimary)
                            Text(board == nil
                                 ? "أخبار المراسلين وطلبات التعديل"
                                 : (total == 0 ? "كل المواد مراجَعة الآن" : "تحتاج مراجعة أو قرار نشر"))
                                .font(SabqFonts.app(size: 12.5, weight: .regular))
                                .foregroundStyle(SabqTheme.textSecondary)
                        }

                        Spacer(minLength: 0)

                        if urgent > 0 {
                            Text("\(urgent) عاجل")
                                .font(SabqFonts.app(size: 12, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(Self.urgentFg)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 4)
                                .background(Capsule(style: .continuous).fill(Self.urgentBg))
                        }
                    }

                    HStack(alignment: .bottom, spacing: 12) {
                        if board != nil {
                            Text("\(total)")
                                .font(SabqFonts.app(size: 46, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(SabqTheme.textPrimary)
                                .contentTransition(.numericText())
                        } else {
                            Text("—")
                                .font(SabqFonts.app(size: 40, weight: .bold))
                                .foregroundStyle(SabqTheme.textTertiary)
                        }

                        if board != nil && total > 0 {
                            VStack(alignment: .leading, spacing: 3) {
                                Text("\(reporterItems) مراسل وبريد · \(editRequests) تعديل")
                                    .font(SabqFonts.app(size: 12, weight: .medium))
                                    .foregroundStyle(SabqTheme.textSecondary)
                                    .lineLimit(1)
                                    .minimumScaleFactor(0.85)
                                if let oldest = board?.oldestAt {
                                    Text("أقدمها \(EditorialText.relative(oldest))")
                                        .font(SabqFonts.app(size: 11.5, weight: .regular))
                                        .foregroundStyle(SabqTheme.textTertiary)
                                }
                            }
                            .padding(.bottom, 6)
                        }

                        Spacer(minLength: 0)

                        HStack(spacing: 4) {
                            Text("افتح القائمة")
                                .font(SabqFonts.app(size: 13, weight: .bold))
                            Image(systemName: "chevron.forward")
                                .font(SabqFonts.app(size: 11, weight: .bold))
                                .accessibilityHidden(true)
                        }
                        .foregroundStyle(SabqTheme.primary)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                        .background(Capsule(style: .continuous).fill(Self.brandBg))
                        .padding(.bottom, 4)
                    }
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            if editRequests > 0 {
                NavigationLink(value: SupervisorNewsRoute(filter: .editRequests)) {
                    EditRequestBadge(outcome: .pending, detail: "", urgent: urgent > 0, count: editRequests, title: "عليها طلب تعديل")
                }
                .buttonStyle(.plain)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            shape.fill(
                LinearGradient(
                    colors: [Self.heroStart, Self.heroEnd],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
            )
        )
        .overlay(shape.stroke(Self.cardBorder, lineWidth: 1))
        .shadow(color: softShadowColor, radius: softShadowRadius, x: 0, y: 1)
    }

    // MARK: Metrics strip (2-column Bento KPIs)

    private var metricsSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            sectionTitle("نظرة عامة")
            HStack(spacing: 10) {
                if let counts = vm.counts {
                    overviewCard(
                        title: "المسودات",
                        value: counts.draft,
                        status: .draft,
                        icon: "doc.text.fill",
                        iconBg: Self.amberBg,
                        iconFg: Self.amberFg
                    )
                    overviewCard(
                        title: "المجدولة",
                        value: counts.scheduled,
                        status: .scheduled,
                        icon: "clock.fill",
                        iconBg: Self.skyBg,
                        iconFg: Self.skyFg
                    )
                } else {
                    SkeletonBox(height: 82, radius: 18)
                    SkeletonBox(height: 82, radius: 18)
                }
            }
        }
    }

    private func overviewCard(
        title: String,
        value: Int,
        status: AdminArticleStatus,
        icon: String,
        iconBg: Color,
        iconFg: Color
    ) -> some View {
        let isActive = vm.selectedStatus == status
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        return Button { Task { await vm.select(status) } } label: {
            HStack(alignment: .center, spacing: 12) {
                Image(systemName: icon)
                    .font(SabqFonts.app(size: 15, weight: .semibold))
                    .foregroundStyle(iconFg)
                    .frame(width: 36, height: 36)
                    .background(RoundedRectangle(cornerRadius: 11, style: .continuous).fill(iconBg))
                    .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 2) {
                    Text("\(value)")
                        .font(SabqFonts.app(size: 24, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(SabqTheme.textPrimary)
                        .contentTransition(.numericText())
                    Text(title)
                        .font(SabqFonts.app(size: 12.5, weight: .semibold))
                        .foregroundStyle(isActive ? SabqTheme.primary : SabqTheme.textSecondary)
                }
                Spacer(minLength: 0)
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(shape.fill(SabqTheme.surface))
            .overlay(
                shape.stroke(
                    isActive ? SabqTheme.primary.opacity(0.65) : Self.cardBorder,
                    lineWidth: isActive ? 1.5 : 1
                )
            )
            .shadow(color: softShadowColor, radius: softShadowRadius, x: 0, y: 1)
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isActive ? [.isSelected] : [])
        .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: isActive)
    }

    // MARK: Admin inbox shortcuts (2-column quick access above the feed)

    private var inboxSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            sectionTitle("صندوق الإدارة")
            HStack(alignment: .top, spacing: 10) {
                NavigationLink(value: AdminContactMessagesRoute()) {
                    inboxBentoTile(
                        title: "رسائل التواصل",
                        subtitle: "الواردة والرد عليها",
                        icon: "envelope.fill",
                        iconBg: Self.skyBg,
                        iconFg: Self.skyFg
                    )
                }
                .buttonStyle(.plain)

                NavigationLink(value: AdminOpinionTicketsRoute()) {
                    inboxBentoTile(
                        title: "استفسارات الكتّاب",
                        subtitle: "محادثات كتّاب الرأي",
                        icon: "text.bubble.fill",
                        iconBg: Self.indigoBg,
                        iconFg: Self.indigoFg
                    )
                }
                .buttonStyle(.plain)
            }
            .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func inboxBentoTile(
        title: String,
        subtitle: String,
        icon: String,
        iconBg: Color,
        iconFg: Color
    ) -> some View {
        let shape = RoundedRectangle(cornerRadius: 18, style: .continuous)
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Image(systemName: icon)
                    .font(SabqFonts.app(size: 14.5, weight: .semibold))
                    .foregroundStyle(iconFg)
                    .frame(width: 32, height: 32)
                    .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(iconBg))
                    .accessibilityHidden(true)
                Spacer(minLength: 0)
                Image(systemName: "chevron.forward")
                    .font(SabqFonts.app(size: 11.5, weight: .semibold))
                    .foregroundStyle(SabqTheme.textTertiary.opacity(0.65))
                    .accessibilityHidden(true)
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
                    .lineLimit(1)
            }
        }
        .padding(13)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(shape.fill(SabqTheme.surface))
        .overlay(shape.stroke(Self.cardBorder, lineWidth: 1))
        .shadow(color: softShadowColor, radius: softShadowRadius, x: 0, y: 1)
        .contentShape(shape)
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
