import SwiftUI

/// لوحة المراسل في تطبيق «سبق» بشكل «لوحة واحدة، قائمة واحدة» (التصور المعتمد
/// 12-07): «يحتاج تعديلك» وأرقامها هي التنقل، ثم الشرائح نفسها التي في الويب
/// (/dashboard/reporter/articles)، ثم بطاقات الأخبار، ثم «إعدادات اللوحة».
/// الكلمات من `EditorialStates` (قاموس الويب). المصدر: GET /api/v1/editorial/my-news.
struct ReporterNewsView: View {
    @Environment(AuthStore.self) private var authStore
    @State private var board = MyNewsBoard()
    @State private var filter: MyNewsFilter = .all
    @State private var error: EditorialError?
    /// الفلتر الذي تخصه `board` المعروضة (nil قبل أول تحميل ناجح).
    @State private var boardFilter: MyNewsFilter?
    /// «الأحدث يفوز»: رد فلتر سابق أو حساب سابق لا يبدّل القائمة الحالية.
    @State private var gate = EditorialRequestGate<MyNewsFilter>()
    @State private var boardAccountId: String?
    @State private var showCompose = false
    @State private var editTarget: MyNewsItem?
    @State private var cancelTarget: MyNewsItem?
    @State private var actionError: String?

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 12) {
                DashHeader(eyebrow: Dash.eyebrow("مراسل"))
                    .padding(.bottom, 2)
                if boardFilter == nil || error?.keepsVisibleContent == false {
                    EditorialStatusView(error: error, loading: error == nil) { Task { await load() } }
                } else {
                    DashHero(
                        label: "يحتاج تعديلك",
                        total: board.counts.needs_changes,
                        unit: board.counts.needs_changes == 1 ? "خبر" : "أخبار",
                        calmText: "لا شيء يحتاج تعديلك الآن",
                        tiles: [
                            DashTile(id: MyNewsFilter.needs_changes.rawValue, count: board.counts.needs_changes, label: "يحتاج تعديلك"),
                            DashTile(id: MyNewsFilter.pending.rawValue, count: board.counts.pending, label: "قيد المراجعة"),
                            DashTile(id: MyNewsFilter.scheduled.rawValue, count: board.counts.scheduled, label: "مجدولة"),
                        ],
                        selected: filter.rawValue,
                        onSelect: select
                    )
                    DashChipRow(
                        chips: MyNewsFilter.allCases.map { DashChip(id: $0.rawValue, title: $0.title, count: board.counts.count(for: $0)) },
                        selected: filter.rawValue,
                        onSelect: select
                    )
                    if let actionError {
                        DashNote(text: actionError, tone: .red)
                    }
                    if boardFilter != filter {
                        // فلتر جديد قيد التحميل: لا نعرض قائمة فلتر آخر تحته.
                        EditorialStatusView(error: error, loading: error == nil) { Task { await load() } }
                    } else {
                        if let error {
                            // فشل التحديث: تبقى القائمة الحالية ومعها السبب.
                            DashNote(text: error.localizedDescription, tone: .red)
                        }
                        if board.items.isEmpty {
                            DashEmpty(text: filter == .all ? "لا توجد أخبار بعد" : "لا شيء هنا الآن",
                                      detail: "أرسل خبرك من زر «خبر جديد» ويصل للمحررين فورًا.")
                        } else {
                            LazyVStack(spacing: 10) {
                                ForEach(board.items) { item in card(item) }
                            }
                        }
                    }
                    DashSettingsGroup {
                        NavigationLink(value: EditorialNotificationsRoute()) {
                            DashSettingsRow(title: "إشعاراتي التحريرية", value: "افتح")
                        }
                        .buttonStyle(.plain)
                        Divider().overlay(Dash.hairline)
                        NavigationLink(value: ContributorDashboardRoute()) {
                            DashSettingsRow(title: "أداء أخباري", value: "المشاهدات والتفاعل")
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 6)
            .padding(.bottom, 40)
            .frame(maxWidth: SabqLayout.readingWidth, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .refreshable { await load() }
        .dashPage()
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { showCompose = true } label: {
                    Text("+ خبر جديد")
                        .font(SabqFonts.app(size: 14, weight: .semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 14)
                        .frame(minHeight: 34)
                        .background(Capsule(style: .continuous).fill(Dash.blue))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("خبر جديد")
            }
        }
        // يُلغى طلب الفلتر (أو الحساب) السابق تلقائيًا عند تبديله.
        .task(id: "\(filter.rawValue)|\(authStore.currentUser?.id ?? "")") { await load() }
        .sheet(isPresented: $showCompose, onDismiss: { Task { await load() } }) {
            ArticleSubmissionView(kind: .news)
        }
        .sheet(item: $editTarget, onDismiss: { Task { await load() } }) { item in
            EditRequestComposeView(articleId: item.id, articleTitle: item.title, stateLabel: item.stateLabel)
        }
        .confirmationDialog("إلغاء طلب التعديل؟", isPresented: Binding(
            get: { cancelTarget != nil }, set: { if !$0 { cancelTarget = nil } }
        ), titleVisibility: .visible) {
            Button(EditorialStates.cancelRequest, role: .destructive) {
                if let item = cancelTarget { Task { await cancel(item) } }
            }
            Button("تراجع", role: .cancel) {}
        } message: {
            Text("يمكنك إرسال طلب جديد بعد الإلغاء.")
        }
    }

    private func select(_ id: String) {
        guard let next = MyNewsFilter(rawValue: id), next != filter else { return }
        withAnimation(.snappy(duration: 0.2)) { filter = next }
    }

    // MARK: - البطاقة

    private func tone(_ state: MyNewsState) -> Dash.Tone {
        switch state {
        case .needs_changes: return .amber
        case .pending: return .blue
        case .scheduled, .published: return .green
        default: return .gray
        }
    }

    private func card(_ item: MyNewsItem) -> some View {
        let hasPending = item.pendingEditRequest != nil
        let returned = item.state == .needs_changes
        return DashCard(
            pills: [(item.stateLabel, tone(item.state))],
            title: item.title,
            meta: metaLine(item),
            extra: {
                if returned, let notes = item.reviewNotes, !notes.isEmpty {
                    DashNote(text: "ملاحظة المحرر: " + notes)
                }
                if let badge = requestBadge(item) {
                    badge
                    if let reason = item.lastEditRequest?.decisionNote, item.lastEditRequest?.outcome == .rejected, !reason.isEmpty {
                        Text("السبب: \(reason)")
                            .font(SabqFonts.app(size: 12))
                            .foregroundStyle(SabqTheme.textSecondary)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            },
            actions: {
                if returned {
                    NavigationLink(value: DraftDeepLinkRoute(articleId: item.id)) {
                        DashActionLabel(title: EditorialStates.resubmit)
                    }
                    .buttonStyle(.plain)
                } else if item.canRequestEdit && !hasPending {
                    Button { editTarget = item } label: { DashActionLabel(title: EditorialStates.requestEdit) }
                        .buttonStyle(.plain)
                }
                if let slug = item.publishedSlug {
                    NavigationLink(value: ArticleSlugRoute(slug: slug)) {
                        DashActionLabel(title: "عرض", soft: true)
                    }
                    .buttonStyle(.plain)
                }
                Spacer(minLength: 0)
                if hasPending {
                    Menu {
                        Button(EditorialStates.cancelRequest, role: .destructive) { cancelTarget = item }
                    } label: { DashMoreLabel() }
                }
            }
        )
    }

    /// الملصق كما في الويب. سيرفر أقدم بلا lastEditRequest: المفتوح فقط.
    private func requestBadge(_ item: MyNewsItem) -> EditRequestBadge? {
        if let last = item.lastEditRequest {
            switch last.outcome {
            case .pending: return EditRequestBadge(outcome: .pending, detail: last.label, urgent: last.urgent)
            case .approved: return EditRequestBadge(outcome: .approved, detail: EditorialText.relative(last.decidedAt))
            case .rejected: return EditRequestBadge(outcome: .rejected, detail: EditorialText.relative(last.decidedAt))
            case .unknown: return nil
            }
        }
        if let pending = item.pendingEditRequest {
            return EditRequestBadge(outcome: .pending, detail: pending.label)
        }
        return nil
    }

    // MARK: - Helpers

    /// التاريخ وما يخص الحالة؛ اسم الحالة في الشارة وحدها.
    private func metaLine(_ item: MyNewsItem) -> String {
        switch item.state {
        case .published:
            let views = item.views > 0 ? " · \(item.views.formatted(.number.locale(Locale(identifier: "en_US")))) مشاهدة" : ""
            return EditorialText.dayTime(item.publishedAt) + views
        case .scheduled:
            return EditorialText.dayTime(item.scheduledAt)
        case .needs_changes:
            return EditorialText.relative(item.reviewedAt ?? item.updatedAt)
        case .pending:
            return EditorialText.dayTime(item.submittedAt ?? item.createdAt)
        default:
            return EditorialText.dayTime(item.updatedAt)
        }
    }

    private func load() async {
        // هوية الطلب قبل await: الحساب والفلتر والتسلسل.
        let ticket = gate.begin(filter)
        error = nil
        if ticket.accountId != boardAccountId {
            // حساب آخر: لا يبقى شيء من قائمة السابق.
            board = MyNewsBoard()
            boardFilter = nil
            boardAccountId = ticket.accountId
        }
        do {
            let fresh = try await EditorialAPI.myNews(filter: ticket.key)
            guard gate.accepts(ticket, currentKey: filter) else { return }
            board = fresh
            boardFilter = ticket.key
            error = nil
        } catch {
            guard gate.accepts(ticket, currentKey: filter), !Task.isCancelled else { return }
            self.error = (error as? EditorialError) ?? .message(error.localizedDescription)
        }
    }

    private func cancel(_ item: MyNewsItem) async {
        guard let id = item.pendingEditRequest?.id else { return }
        do {
            try await EditorialAPI.cancelEditRequest(id: id)
            actionError = nil
            await load()
        } catch {
            actionError = error.localizedDescription
        }
        cancelTarget = nil
    }
}
