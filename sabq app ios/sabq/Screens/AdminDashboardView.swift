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

/// لوحة المدير العام بشكل «لوحة واحدة، قائمة واحدة» (التصور المعتمد 12-07،
/// https://claude.ai/artifact/WuN3LBWeD8Yz9uWzhH8ZyH): لا شريط سفلي ولا قائمة
/// أقسام ولا صفحات فرعية. «ما يخصك الآن» أرقامها تختار الشريحة، وتحتها قائمة
/// واحدة بنفس البطاقة لكل شيء، ثم «إعدادات اللوحة».
struct AdminDashboardView: View {
    @StateObject private var vm = AdminDashboardViewModel()
    @State private var pendingAction: AdminWorkflowAction?
    @State private var showNewArticleChoice = false
    @State private var pendingPublish: AdminNewsItem?
    /// Drives the push into the editor in "new article" mode ("news"/"opinion").
    @State private var newArticleType: String?
    /// ما ينتظر القرار (/editorial/news). فشله لا يوقف اللوحة.
    @State private var queue: EditorialNewsBoard?
    @State private var summary: EditorialAdminSummary?
    @State private var holdsCount = 0
    @State private var opinionCount = 0
    @State private var me: EditorialMe?
    @State private var selection = "queue"
    @State private var refreshTick = 0

    private var queueCount: Int { (queue?.counts.all ?? 0) + opinionCount }
    private var inboxCount: Int {
        guard let inbox = summary?.inbox else { return 0 }
        return inbox.contactPending + inbox.ticketsOpen
    }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 12) {
                DashHeader(eyebrow: Dash.eyebrow("المدير العام"))
                    .padding(.bottom, 2)
                DashHero(
                    total: queueCount + holdsCount + inboxCount,
                    unit: queueCount + holdsCount + inboxCount == 1 ? "قرار" : "قرارات",
                    note: queue?.oldestAt.map { "أقدمها " + EditorialText.relative($0) },
                    tiles: [
                        DashTile(id: "queue", count: queueCount, label: "بانتظار قرارك"),
                        DashTile(id: "holds", count: holdsCount, label: "محجوزة"),
                        DashTile(id: "inbox", count: inboxCount, label: "الصندوق"),
                    ],
                    selected: selection,
                    footer: todayFooter,
                    onSelect: select
                )
                DashChipRow(chips: chips, selected: selection, onSelect: select)
                list
                if me?.canNews == true {
                    DashSettingsGroup {
                        DashPushTargetRow(me: $me)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 6)
            .padding(.bottom, 40)
            .frame(maxWidth: SabqLayout.readingWidth, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .sabqNavigationEdge()
        .dashPage()
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showNewArticleChoice = true } label: {
                    Image(systemName: "plus")
                        .font(SabqFonts.app(size: 17, weight: .semibold))
                }
                .accessibilityLabel("إضافة خبر أو مقال رأي")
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
            me = try? await EditorialAPI.me()
            Task { await loadQueue() }
            Task { await loadHubNumbers() }
            await vm.load()
        }
        .refreshable {
            refreshTick += 1
            Task { await loadQueue() }
            Task { await loadHubNumbers() }
            await vm.load()
        }
        .sabqScreen("AdminDashboard")
    }

    // MARK: الشرائح

    private var chips: [DashChip] {
        [
            DashChip(id: "queue", title: "بانتظار قرارك", count: queueCount),
            DashChip(id: "holds", title: "محجوزة", count: holdsCount),
            DashChip(id: "inbox", title: "الصندوق", count: inboxCount),
            DashChip(id: AdminArticleStatus.draft.rawValue, title: "مسودات", count: vm.counts?.draft),
            DashChip(id: AdminArticleStatus.scheduled.rawValue, title: "مجدولة", count: vm.counts?.scheduled),
            DashChip(id: "published", title: "منشورة", count: nil),
            DashChip(id: AdminArticleStatus.archived.rawValue, title: "مؤرشفة", count: nil),
        ]
    }

    private var todayFooter: [(String, String)] {
        let today = summary?.today
        return [
            ("نُشر اليوم", today.map { "\($0.published)" } ?? "—"),
            ("مجدول", today.map { "\($0.scheduled)" } ?? vm.counts.map { "\($0.scheduled)" } ?? "—"),
            ("مسودة", today.map { "\($0.drafts)" } ?? vm.counts.map { "\($0.draft)" } ?? "—"),
        ]
    }

    private func select(_ id: String) {
        withAnimation(.snappy(duration: 0.2)) { selection = id }
        if let status = AdminArticleStatus(rawValue: id), status != vm.selectedStatus {
            Task { await vm.select(status) }
        }
    }

    // MARK: القائمة

    private var sectionsKey: String { "admin|\(refreshTick)" }

    @ViewBuilder
    private var list: some View {
        switch selection {
        case "queue":
            queueList
        case "holds":
            PublishHoldsSection(reloadKey: sectionsKey, showsEmpty: true) { holdsCount = $0 }
        case "inbox":
            inboxList
        case "published":
            PublishedNewsSection(reloadKey: sectionsKey)
        default:
            articlesList
        }
    }

    @ViewBuilder
    private var queueList: some View {
        let items = queue?.items ?? []
        if queue == nil {
            ProgressView().frame(maxWidth: .infinity, minHeight: 120)
        } else {
            if !items.isEmpty {
                LazyVStack(spacing: 10) {
                    ForEach(items) { item in EditorialQueueCard(item: item) }
                }
            }
            if let me, me.canOpinion.view {
                OpinionPendingSection(caps: me.canOpinion, reloadKey: sectionsKey) { opinionCount = $0 }
            }
            if items.isEmpty && opinionCount == 0 {
                DashEmpty(text: "لا شيء ينتظر قرارك الآن")
            }
        }
    }

    @ViewBuilder
    private var inboxList: some View {
        let contact = summary?.inbox?.contactPending ?? 0
        let tickets = summary?.inbox?.ticketsOpen ?? 0
        LazyVStack(spacing: 10) {
            DashCard(
                pills: Self.inboxPills("رسائل القراء", .blue, contact > 0 ? "\(contact) لم تُقرأ" : nil),
                title: "رسائل التواصل",
                meta: contact > 0 ? "\(contact) بانتظار القراءة والرد" : "لا رسائل جديدة"
            ) {
                NavigationLink(value: AdminContactMessagesRoute()) {
                    DashActionLabel(title: "افتح الرسائل", soft: contact == 0)
                }
                .buttonStyle(.plain)
                Spacer(minLength: 0)
            }
            DashCard(
                pills: Self.inboxPills("كتّاب الرأي", .indigo, tickets > 0 ? "\(tickets) مفتوحة" : nil),
                title: "استفسارات كتّاب الرأي",
                meta: tickets > 0 ? "\(tickets) بانتظار ردك" : "لا استفسارات مفتوحة"
            ) {
                NavigationLink(value: AdminOpinionTicketsRoute()) {
                    DashActionLabel(title: "افتح الاستفسارات", soft: tickets == 0)
                }
                .buttonStyle(.plain)
                Spacer(minLength: 0)
            }
        }
    }

    private static func inboxPills(_ kind: String, _ tone: Dash.Tone, _ waiting: String?) -> [(String, Dash.Tone)] {
        var out: [(String, Dash.Tone)] = [(kind, tone)]
        if let waiting { out.append((waiting, .amber)) }
        return out
    }

    /// طلبات التعديل المفتوحة لكل خبر، لملاحظتها في بطاقته.
    private var openRequests: [String: [EditorialNewsEditRequest]] {
        var map: [String: [EditorialNewsEditRequest]] = [:]
        for item in queue?.items ?? [] {
            if case .editRequest(let request) = item { map[request.articleId, default: []].append(request) }
        }
        return map
    }

    @ViewBuilder
    private var articlesList: some View {
        // خطأ إجراء (نشر، أرشفة، إعادة…) والقائمة ظاهرة: كان يُبتلع بصمت.
        if let error = vm.error, !vm.items.isEmpty {
            Button { vm.error = nil } label: { DashNote(text: error + " · إغلاق", tone: .red) }
                .buttonStyle(.plain)
        }
        if let error = vm.error, vm.items.isEmpty {
            ErrorStateView(message: error) { Task { await vm.load() } }
                .frame(maxWidth: .infinity, minHeight: 220)
        } else if vm.isLoading && vm.items.isEmpty {
            ProgressView().frame(maxWidth: .infinity, minHeight: 120)
        } else if vm.items.isEmpty {
            DashEmpty(text: "لا شيء في \(vm.selectedStatus.label) الآن")
        } else {
            LazyVStack(spacing: 10) {
                ForEach(vm.items) { item in
                    let requests = openRequests[item.id] ?? []
                    AdminItemCard(
                        item: item,
                        isPublishing: vm.publishingIds.contains(item.id),
                        onPublish: { pendingPublish = item },
                        onRequestRevision: { pendingAction = .requestRevision(item) },
                        onArchive: { pendingAction = .archive(item) },
                        onPermanentDelete: { pendingAction = .permanentDelete(item) },
                        openRequest: requests.first(where: \.urgent) ?? requests.first,
                        openRequestCount: requests.count
                    )
                }
            }
            if vm.canLoadMore {
                Button { Task { await vm.loadMore() } } label: {
                    DashActionLabel(title: vm.isLoadingMore ? "جارٍ الجلب…" : "جلب المزيد", soft: true)
                }
                .buttonStyle(.plain)
                .disabled(vm.isLoadingMore)
                .frame(maxWidth: .infinity)
            }
        }
    }

    // MARK: التحميل

    private func loadQueue() async {
        // بلا مصادقة ثنائية أو صلاحية: تبقى اللوحة كما كانت دون الملخّص.
        let generation = EditorialAccountScope.generation
        let fresh = try? await EditorialAPI.newsBoard(filter: .all)
        // ملخّص حساب سابق لا يظهر للحالي.
        guard generation == EditorialAccountScope.generation else { return }
        queue = fresh ?? queue ?? EditorialNewsBoard()
    }

    private func loadHubNumbers() async {
        let generation = EditorialAccountScope.generation
        async let freshSummary = try? EditorialAPI.summary()
        async let freshHolds = try? EditorialAPI.holds()
        async let freshOpinions = try? EditorialAPI.opinionPending()
        let (s, h, o) = await (freshSummary, freshHolds, freshOpinions)
        guard generation == EditorialAccountScope.generation else { return }
        summary = s ?? summary
        if let h { holdsCount = h.pending.count }
        if let o { opinionCount = o.count }
    }
}

// MARK: - Routes

/// Pushes the dashboard from the profile screen.
struct AdminDashboardRoute: Hashable {}

/// Pushes the simplified editor for a specific item.
struct AdminArticleEditorRoute: Hashable {
    let item: AdminNewsItem
}
