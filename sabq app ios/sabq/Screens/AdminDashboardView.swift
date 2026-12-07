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
    @StateObject private var vm = AdminDashboardViewModel()
    @State private var pendingAction: AdminWorkflowAction?
    @State private var showNewArticleChoice = false
    @State private var pendingPublish: AdminNewsItem?
    /// Drives the push into the editor in "new article" mode ("news"/"opinion").
    @State private var newArticleType: String?
    /// ما ينتظر القرار (/editorial/news): الملخّص أعلى اللوحة، وملصق طلب
    /// التعديل على صف الخبر كما في «الأخبار والمقالات» على الويب. فشله لا يوقف اللوحة.
    @State private var queue: EditorialNewsBoard?

    var body: some View {
        ScrollView(showsIndicators: false) {
            // «الاتجاه الثاني» (تجربة 2026-12-05): رقم «بانتظار قرارك» كبير تحت
            // خط أسود رفيع، ثم نظرة عامة، فالتبويبات والأخبار بخطوط شعرية.
            VStack(alignment: .leading, spacing: 0) {
                decisionHero
                    .padding(.bottom, 16)
                metricsSection
                    .padding(.bottom, 20)
                V2StatusTabs(selected: vm.selectedStatus) { status in
                    Task { await vm.select(status) }
                }
                listSection
                    .padding(.bottom, 22)
                inboxSection
            }
            .padding(.horizontal, 20)
            .padding(.top, SabqLayout.space8)
            .padding(.bottom, SabqLayout.tabBarClearance)
        }
        .sabqNavigationEdge()
        .sabqAutoHideTabBar()
        .background(V2.canvas)
        .sabqRTL()
        .navigationTitle("لوحة التحكم")
        .navigationBarTitleDisplayMode(.large)
        .toolbarBackground(V2.canvas, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showNewArticleChoice = true } label: {
                    Image(systemName: "plus")
                        .font(SabqFonts.app(size: 17, weight: .semibold))
                }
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

    // MARK: بانتظار قرارك (نفس ملخّص الويب و«مكتب سبق»)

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

    /// الرقم الكبير لما ينتظر القرار. بلا ملخّص (مثل مصادقة ثنائية غير مفعّلة)
    /// يبقى المدخل، وصفحة القائمة تشرح السبب ورابط التفعيل.
    private var decisionHero: some View {
        let board = queue
        let requests = openRequests.values.flatMap { $0 }
        let urgent = requests.filter(\.urgent).count
        let total = board?.counts.all ?? 0
        let editRequests = board?.counts.editRequests ?? 0
        let subtitle: String = {
            guard let board else { return "أخبار المراسلين وطلبات التعديل" }
            if board.counts.all == 0 { return "لا شيء ينتظر قرارك الآن" }
            return "\(board.counts.all - board.counts.editRequests) من المراسلين والبريد، و\(board.counts.editRequests) طلب تعديل"
        }()

        return VStack(alignment: .leading, spacing: 0) {
            Rectangle().fill(V2.ink).frame(height: 2).accessibilityHidden(true)

            NavigationLink(value: SupervisorNewsRoute()) {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .top, spacing: 8) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text("بانتظار قرارك")
                                .font(V2.font(16, .semibold))
                                .foregroundStyle(V2.ink)
                            Text(subtitle)
                                .font(V2.font(13))
                                .foregroundStyle(V2.inkMuted)
                                .multilineTextAlignment(.leading)
                        }
                        Spacer(minLength: 0)
                        if urgent > 0 {
                            Text("\(urgent) عاجل")
                                .font(V2.font(12.5, .semibold))
                                .monospacedDigit()
                                .foregroundStyle(V2.urgent)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 4)
                                .background(Capsule(style: .continuous).fill(V2.urgentFill))
                        }
                    }

                    HStack(alignment: .lastTextBaseline) {
                        if board != nil {
                            Text("\(total)")
                                .font(V2.font(60, .bold))
                                .monospacedDigit()
                                .foregroundStyle(V2.ink)
                                .contentTransition(.numericText())
                        }
                        Spacer(minLength: 0)
                        VStack(alignment: .trailing, spacing: 2) {
                            if let oldest = board?.oldestAt, total > 0 {
                                Text("أقدمها \(EditorialText.relative(oldest))")
                                    .font(V2.font(12))
                                    .foregroundStyle(V2.inkMuted)
                            }
                            HStack(spacing: 4) {
                                Text("افتح القائمة")
                                    .font(V2.font(14, .medium))
                                Image(systemName: "chevron.forward")
                                    .font(V2.font(12, .semibold))
                                    .accessibilityHidden(true)
                            }
                            .foregroundStyle(V2.blueInk)
                        }
                    }
                }
                .padding(.top, 18)
                .padding(.bottom, 18)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            if editRequests > 0 {
                NavigationLink(value: SupervisorNewsRoute(filter: .editRequests)) {
                    EditRequestBadge(outcome: .pending, detail: "", urgent: urgent > 0, count: editRequests, title: "عليها طلب تعديل")
                }
                .buttonStyle(.plain)
                .padding(.bottom, 14)
            }

            V2Rule()
        }
    }

    // MARK: Admin inbox shortcuts

    /// Operational queues deliberately sit above the article workflow: they
    /// are time-sensitive communications, while drafts can wait for the next
    /// editorial session. Both destinations remain protected server-side by
    /// the mobile platform-admin Bearer check.
    private var inboxSection: some View {
        VStack(alignment: .leading, spacing: 0) {
            V2Rule()
            V2Eyebrow(title: "صندوق الإدارة")
                .padding(.top, 16)

            NavigationLink(value: AdminContactMessagesRoute()) {
                adminShortcut(
                    title: "رسائل التواصل",
                    subtitle: "عرض الرسائل الواردة والرد عليها",
                    icon: "envelope"
                )
            }
            .buttonStyle(.plain)

            V2Rule(soft: true)

            NavigationLink(value: AdminOpinionTicketsRoute()) {
                adminShortcut(
                    title: "استفسارات كتّاب الرأي",
                    subtitle: "متابعة المحادثات مع الكتّاب",
                    icon: "text.bubble"
                )
            }
            .buttonStyle(.plain)
        }
    }

    private func adminShortcut(title: String, subtitle: String, icon: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: icon)
                .font(V2.font(16))
                .foregroundStyle(V2.inkSecondary)
                .frame(width: 26, height: 26)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(V2.font(15, .medium))
                    .foregroundStyle(V2.ink)
                    .lineLimit(1)
                Text(subtitle)
                    .font(V2.font(12.5))
                    .foregroundStyle(V2.inkMuted)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.forward")
                .font(V2.font(12, .semibold))
                .foregroundStyle(V2.inkSubtle)
                .accessibilityHidden(true)
        }
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: SabqLayout.touchTarget, alignment: .leading)
        .contentShape(Rectangle())
    }

    // MARK: Metrics strip

    @ViewBuilder
    private var metricsSection: some View {
        VStack(alignment: .leading, spacing: 0) {
            V2Eyebrow(title: "نظرة عامة")
            HStack(spacing: 12) {
                if let counts = vm.counts {
                    overviewCell(title: "المسودات", value: counts.draft, status: .draft)
                    overviewCell(title: "المجدولة", value: counts.scheduled, status: .scheduled)
                } else {
                    SkeletonBox(height: 54, radius: 14)
                    SkeletonBox(height: 54, radius: 14)
                }
            }
        }
    }

    private func overviewCell(title: String, value: Int, status: AdminArticleStatus) -> some View {
        let isActive = vm.selectedStatus == status
        let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
        return Button { Task { await vm.select(status) } } label: {
            HStack(alignment: .firstTextBaseline) {
                Text(title)
                    .font(V2.font(14, .medium))
                    .foregroundStyle(V2.inkSecondary)
                Spacer(minLength: 4)
                Text("\(value)")
                    .font(V2.font(26, .semibold))
                    .monospacedDigit()
                    .foregroundStyle(V2.ink)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity)
            .background(shape.fill(isActive ? V2.tint : V2.subtle))
            .overlay(shape.stroke(isActive ? V2.tintBorder : Color.clear, lineWidth: 1))
            .contentShape(shape)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isActive ? [.isSelected] : [])
    }

    // MARK: News list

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
                .frame(maxWidth: .infinity, minHeight: 240)
        } else if vm.isLoading && vm.items.isEmpty {
            VStack(spacing: 0) {
                ForEach(0..<4, id: \.self) { index in
                    if index > 0 { V2Rule(soft: true) }
                    AdminNewsRowSkeleton()
                }
            }
        } else if vm.items.isEmpty {
            VStack(spacing: 8) {
                Image(systemName: "tray")
                    .font(V2.font(22))
                    .foregroundStyle(V2.inkSubtle)
                    .accessibilityHidden(true)
                Text("لا توجد أخبار")
                    .font(V2.font(15, .semibold))
                    .foregroundStyle(V2.inkSecondary)
                Text("لا شيء في \(vm.selectedStatus.label) حاليًا")
                    .font(V2.font(13))
                    .foregroundStyle(V2.inkMuted)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 36)
            .background(
                RoundedRectangle(cornerRadius: 16, style: .continuous)
                    .strokeBorder(V2.hairline, style: StrokeStyle(lineWidth: 1, dash: [5, 4]))
            )
            .padding(.top, 14)
        } else {
            VStack(spacing: SabqLayout.space12) {
                LazyVStack(spacing: 0) {
                    ForEach(vm.items) { item in
                        if item.id != vm.items.first?.id {
                            V2Rule(soft: true)
                        }
                        VStack(alignment: .leading, spacing: 0) {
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
                                .padding(.bottom, SabqLayout.space12)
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
        Button {
            Task { await vm.loadMore() }
        } label: {
            HStack(spacing: SabqLayout.space8) {
                if vm.isLoadingMore {
                    ProgressView().controlSize(.small)
                } else {
                    Image(systemName: "arrow.down")
                        .font(SabqType.button.font)
                }
                Text(vm.isLoadingMore ? "جارٍ الجلب…" : "جلب المزيد")
                    .sabqText(SabqType.button)
            }
            .foregroundStyle(V2.blueInk)
            .frame(maxWidth: .infinity, minHeight: SabqLayout.controlHeight)
            .overlay(Capsule(style: .continuous).stroke(V2.hairline, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .disabled(vm.isLoadingMore)
    }
}

// MARK: - Routes

/// Pushes the dashboard from the profile screen.
struct AdminDashboardRoute: Hashable {}

/// Pushes the simplified editor for a specific item.
struct AdminArticleEditorRoute: Hashable {
    let item: AdminNewsItem
}
