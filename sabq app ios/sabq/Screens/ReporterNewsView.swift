import SwiftUI

/// «أخباري» — لوحة المراسل في تطبيق «سبق»، نسخة من صفحة الويب
/// (/dashboard/reporter/articles): ملخّص «يحتاج تعديلك» أعلى، ثم الشرائح
/// نفسها، ثم قائمة واحدة فيها ملاحظة المحرر وملصق طلب التعديل على صف الخبر،
/// والأداء مطوي في الأسفل. الكلمات من `EditorialStates` (قاموس الويب).
/// المصدر: GET /api/v1/editorial/my-news.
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
        ZStack(alignment: .bottomLeading) {
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 14) {
                    header
                    if boardFilter == nil || error?.keepsVisibleContent == false {
                        EditorialStatusView(error: error, loading: error == nil) { Task { await load() } }
                    } else {
                        summary
                        chips
                        if let actionError {
                            Text(actionError)
                                .sabqText(SabqType.meta)
                                .foregroundStyle(SabqTheme.danger)
                        }
                        if boardFilter != filter {
                            // فلتر جديد قيد التحميل: لا نعرض قائمة فلتر آخر تحته.
                            EditorialStatusView(error: error, loading: error == nil) { Task { await load() } }
                        } else {
                            if let error {
                                // فشل التحديث: تبقى القائمة الحالية ومعها السبب.
                                Text(error.localizedDescription)
                                    .sabqText(SabqType.meta)
                                    .foregroundStyle(SabqTheme.warning)
                            }
                            if board.items.isEmpty {
                                emptyState
                            } else {
                                LazyVStack(spacing: 12) {
                                    ForEach(board.items) { item in
                                        newsRow(item)
                                            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(SabqTheme.surface))
                                            .shadow(color: Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.06), radius: 3, x: 0, y: 1)
                                    }
                                }
                            }
                        }
                        performanceLink
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, SabqLayout.space8)
                .padding(.bottom, 120)
            }
            .refreshable { await load() }

            if error == nil {
                Button { showCompose = true } label: {
                    Label("خبر جديد", systemImage: "plus")
                        .sabqText(SabqType.button)
                        .foregroundStyle(SabqTheme.onAction)
                        .padding(.horizontal, SabqLayout.space24)
                        .frame(minHeight: 52)
                        .background(Capsule().fill(SabqTheme.actionFill))
                        .shadow(color: SabqTheme.shadow, radius: 12, y: 4)
                }
                .buttonStyle(.plain)
                .padding(.leading, SabqLayout.pageMargin)
                .padding(.bottom, SabqLayout.space24)
            }
        }
        .background(Self.canvas.ignoresSafeArea())
        .sabqRTL()
        .navigationBarTitleDisplayMode(.inline)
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

    // MARK: - Sections

    private var header: some View {
        HStack(spacing: SabqLayout.space8) {
            VStack(alignment: .leading, spacing: 2) {
                Text("عملي في سبق · مراسل")
                    .font(SabqFonts.app(size: 13))
                    .foregroundStyle(SabqTheme.textSecondary)
                Text("أخباري")
                    .font(SabqFonts.app(size: 28, weight: .bold))
                    .foregroundStyle(SabqTheme.textPrimary)
                    .accessibilityAddTraits(.isHeader)
            }
            Spacer(minLength: 0)
            NavigationLink(value: EditorialNotificationsRoute()) {
                Image(systemName: "bell")
                    .font(SabqFonts.app(size: 17, weight: .semibold))
                    .foregroundStyle(SabqTheme.textPrimary)
                    .frame(width: 44, height: 44)
                    .background(Circle().fill(SabqTheme.surface))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("إشعاراتي التحريرية")
        }
    }

    private static let canvas = SabqTheme.adaptive(0xF4F7FB, 0x0F1720)
    private static let heroStart = SabqTheme.adaptive(0xE2F2FD, 0x162638)
    private static let lavender = SabqTheme.adaptive(0xEEF1FE, 0x1C2138)
    private static let noteBg = SabqTheme.adaptive(0xFFF6E5, 0x2F2515)
    private static let noteInk = SabqTheme.adaptive(0x6B4600, 0xFBBF24)

    /// آخر قرار للمحرر على أخبارك (إعادة أو اعتماد طلب)، لخانة «آخر قرار».
    private var lastDecisionAt: Date? {
        board.items.compactMap { item -> Date? in
            if item.state == .needs_changes { return item.reviewedAt ?? item.updatedAt }
            return item.lastEditRequest?.decidedAt
        }.max()
    }

    /// نفس ملخّص الويب والتصور: ما يحتاج تعديلك أولًا، ويفتح شريحته عند اللمس.
    private var summary: some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        return Button {
            guard filter != .needs_changes else { return }
            filter = .needs_changes
        } label: {
            HStack(spacing: SabqLayout.space12) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("ما يخصك الآن")
                        .font(SabqFonts.app(size: 13))
                        .foregroundStyle(SabqTheme.textSecondary)
                    HStack(alignment: .lastTextBaseline, spacing: 6) {
                        Text("\(board.counts.needs_changes)")
                            .font(SabqFonts.app(size: 34, weight: .bold))
                            .monospacedDigit()
                        Text("خبر يحتاج تعديلك")
                            .font(SabqFonts.app(size: 17, weight: .bold))
                    }
                    .foregroundStyle(SabqTheme.textPrimary)
                    Text("و\(board.counts.pending) قيد المراجعة · \(board.counts.scheduled) مجدول")
                        .font(SabqFonts.app(size: 12))
                        .foregroundStyle(SabqTheme.textSecondary)
                }
                Spacer(minLength: 0)
                if let last = lastDecisionAt {
                    VStack(spacing: 2) {
                        Text("آخر قرار")
                            .font(SabqFonts.app(size: 11))
                            .foregroundStyle(SabqTheme.textSecondary)
                        Text(EditorialText.relative(last))
                            .font(SabqFonts.app(size: 15, weight: .bold))
                            .foregroundStyle(SabqTheme.textPrimary)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(SabqTheme.surface.opacity(0.7)))
                }
            }
            .padding(18)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(shape.fill(LinearGradient(colors: [Self.heroStart, Self.lavender], startPoint: .topLeading, endPoint: .bottomTrailing)))
            .overlay(shape.stroke(Color.white.opacity(0.9), lineWidth: 1))
        }
        .buttonStyle(.plain)
    }

    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: SabqLayout.space8) {
                ForEach(MyNewsFilter.allCases) { option in
                    EditorialChip(title: option.title, count: board.counts.count(for: option), selected: filter == option) {
                        guard filter != option else { return }
                        filter = option
                    }
                }
            }
        }
    }

    private func newsRow(_ item: MyNewsItem) -> some View {
        let returned = item.state == .needs_changes
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: SabqLayout.space8) {
                EditorialStatePill(item.stateLabel)
                Spacer(minLength: 0)
                Text(metaLine(item))
                    .font(SabqFonts.app(size: 12))
                    .foregroundStyle(SabqTheme.textSecondary)
                    .lineLimit(1)
            }
            Text(item.title)
                .font(SabqFonts.app(size: 15, weight: .semibold))
                .foregroundStyle(SabqTheme.textPrimary)
                .lineSpacing(3)
                .fixedSize(horizontal: false, vertical: true)

            if returned, let notes = item.reviewNotes, !notes.isEmpty {
                (Text("ملاحظة المحرر: ").bold() + Text(notes))
                    .font(SabqFonts.app(size: 13))
                    .foregroundStyle(Self.noteInk)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Self.noteBg))
            }

            if let badge = requestBadge(item) {
                badge
                if let reason = item.lastEditRequest?.decisionNote, item.lastEditRequest?.outcome == .rejected, !reason.isEmpty {
                    Text("السبب: \(reason)")
                        .sabqText(SabqType.meta)
                        .foregroundStyle(SabqTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }

            actions(item)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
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

    @ViewBuilder
    private func actions(_ item: MyNewsItem) -> some View {
        let hasPending = item.pendingEditRequest != nil
        if item.state == .needs_changes || item.canRequestEdit || item.publishedSlug != nil || hasPending {
            HStack(spacing: SabqLayout.space8) {
                if item.state == .needs_changes {
                    NavigationLink(value: DraftDeepLinkRoute(articleId: item.id)) {
                        Text(EditorialStates.resubmit)
                            .sabqText(SabqType.button)
                            .foregroundStyle(SabqTheme.onAction)
                            .padding(.horizontal, SabqLayout.space16)
                            .frame(minHeight: 40)
                            .background(Capsule().fill(SabqTheme.actionFill))
                    }
                    .buttonStyle(.plain)
                }
                if item.canRequestEdit && !hasPending {
                    Button { editTarget = item } label: {
                        EditorialPillButtonLabel(title: EditorialStates.requestEdit, systemImage: "pencil", emphasized: true)
                    }
                    .buttonStyle(.plain)
                }
                if let slug = item.publishedSlug {
                    NavigationLink(value: ArticleSlugRoute(slug: slug)) {
                        EditorialPillButtonLabel(title: EditorialStates.openArticle)
                    }
                    .buttonStyle(.plain)
                }
                if hasPending {
                    Button(EditorialStates.cancelRequest) { cancelTarget = item }
                        .sabqText(SabqType.metaEmphasis)
                        .foregroundStyle(SabqTheme.danger)
                        .frame(minHeight: 36)
                }
            }
        }
    }

    /// الأداء مطوي كما في الويب: المشاهدات والتفاعل في شاشة مستقلة.
    private var performanceLink: some View {
        NavigationLink(value: ContributorDashboardRoute()) {
            HStack(spacing: SabqLayout.space8) {
                Text("أداء أخباري")
                    .sabqText(SabqType.rowTitle)
                    .foregroundStyle(SabqTheme.textPrimary)
                Text("المشاهدات والتفاعل والجمهور")
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.textSecondary)
                Spacer(minLength: 0)
                Text("عرض")
                    .sabqText(SabqType.metaEmphasis)
                    .foregroundStyle(SabqTheme.primary)
            }
            .padding(SabqLayout.cardInset)
            .frame(minHeight: 56)
            .sabqNewsSurface()
        }
        .buttonStyle(.plain)
    }

    private var emptyState: some View {
        VStack(spacing: SabqLayout.space8) {
            Image(systemName: "newspaper")
                .font(SabqFonts.app(size: 28, weight: .semibold))
                .foregroundStyle(SabqTheme.primary)
                .accessibilityHidden(true)
            Text(filter == .all ? "لا توجد أخبار بعد" : "لا توجد أخبار هنا")
                .sabqText(SabqType.rowTitle)
                .foregroundStyle(SabqTheme.textPrimary)
            Text("أرسل خبرك من زر «خبر جديد» ويصل للمحررين فورًا.")
                .sabqText(SabqType.meta)
                .foregroundStyle(SabqTheme.textSecondary)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, SabqLayout.space32)
        .sabqNewsSurface()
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
