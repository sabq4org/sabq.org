import SwiftUI

/// «بانتظار قرارك» — لوحة المشرف في تطبيق «سبق»: أخبار المراسلين والبريد
/// وطلبات التعديل التي تنتظر قرارًا، بنفس ترتيب الويب و«مكتب سبق».
/// المصدر: GET /api/v1/editorial/news (articles.publish).
struct SupervisorNewsView: View {
    @Environment(AuthStore.self) private var authStore
    private var showsFullDashboard: Bool { authStore.currentUser?.isPlatformAdmin == true }

    @State private var board = EditorialNewsBoard()
    @State private var filter: EditorialNewsFilter
    @State private var error: EditorialError?
    /// الفلتر والحساب اللذان تخصهما `board` المعروضة (nil قبل أول تحميل ناجح).
    @State private var boardFilter: EditorialNewsFilter?
    @State private var boardAccountId: String?
    /// «الأحدث يفوز»: رد فلتر سابق أو حساب سابق لا يبدّل القائمة الحالية.
    @State private var gate = EditorialRequestGate<EditorialNewsFilter>()
    /// المحرر بلا دور مراسل أو كاتب: هذه لوحته الوحيدة، فالإنشاء هنا.
    @State private var showNewChoice = false
    @State private var submissionKind: ArticleSubmissionKind?
    /// مكان إشعار «خبر جديد / طلب تعديل» (12-07): اختيار كل محرر.
    @State private var me: EditorialMe?
    @State private var pushTargetSaving = false
    @State private var pushTargetError: String?
    /// يزيد مع كل تحديث ناجح ليعيد تحميل «أخبار محجوزة» و«المنشور» (المرحلة ٥).
    @State private var refreshTick = 0
    /// تبويبات مدير المحتوى (التصور 12-07): بانتظار قرارك / المنشور / الإشعارات.
    @State private var tab: SupervisorTab = .queue

    private var sectionsKey: String { "\(authStore.currentUser?.id ?? "")|\(refreshTick)" }

    init(initialFilter: EditorialNewsFilter = .all) {
        _filter = State(initialValue: initialFilter)
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 14) {
                    if showsFullDashboard {
                        header(EditorialText.todayLine(), "بانتظار قرارك")
                        queueSection
                        opinionSection
                        publishedSection
                    } else {
                        switch tab {
                        case .queue:
                            header(EditorialText.todayLine(), "بانتظار قرارك")
                            queueSection
                            opinionSection
                        case .published:
                            header("اليوم", "المنشور")
                            publishedSection
                        case .notifications:
                            header("مدير المحتوى", "الإشعارات")
                            notificationsSection
                        }
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, SabqLayout.space8)
                .padding(.bottom, showsFullDashboard ? 64 : 110)
            }
            if !showsFullDashboard {
                tabBar
            }
        }
        .toolbar(showsFullDashboard ? .automatic : .hidden, for: .tabBar)
        .background(Self.canvas.ignoresSafeArea())
        .refreshable { await load() }
        .sabqRTL()
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if !showsFullDashboard {
                ToolbarItem(placement: .primaryAction) {
                    Button { showNewChoice = true } label: {
                        Image(systemName: "plus")
                            .font(SabqFonts.app(size: 17, weight: .semibold))
                    }
                    .accessibilityLabel("محتوى جديد")
                }
            }
        }
        .confirmationDialog("نوع المحتوى", isPresented: $showNewChoice, titleVisibility: .visible) {
            Button("خبر") { submissionKind = .news }
            Button("مقال رأي") { submissionKind = .opinion }
            Button("إلغاء", role: .cancel) {}
        }
        .sheet(item: $submissionKind, onDismiss: { Task { await load() } }) { kind in
            ArticleSubmissionView(kind: kind)
        }
        // يُلغى طلب الفلتر (أو الحساب) السابق تلقائيًا عند تبديله.
        .task(id: "\(filter.rawValue)|\(authStore.currentUser?.id ?? "")") { await load() }
        .task(id: authStore.currentUser?.id ?? "") { me = try? await EditorialAPI.me() }
    }

    // MARK: أقسام اللوحة (التصور 12-07)

    private static let canvas = SabqTheme.adaptive(0xF4F7FB, 0x0F1720)
    private static let heroStart = SabqTheme.adaptive(0xE2F2FD, 0x162638)
    private static let lavender = SabqTheme.adaptive(0xEEF1FE, 0x1C2138)
    private static let selectedBlue = SabqTheme.adaptive(0x1E9BE6, 0x3AA9EE)

    private func header(_ eyebrow: String, _ title: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(eyebrow)
                .font(SabqFonts.app(size: 13))
                .foregroundStyle(SabqTheme.textSecondary)
            Text(title)
                .font(SabqFonts.app(size: 28, weight: .bold))
                .foregroundStyle(SabqTheme.textPrimary)
                .accessibilityAddTraits(.isHeader)
        }
    }

    @ViewBuilder
    private var queueSection: some View {
        if me?.canNews == true {
            // ما ينتظر رئيس التحرير أولًا: أخبار طُلب نشرها وفيها كلمة محظورة.
            PublishHoldsSection(reloadKey: sectionsKey)
        }

        if boardFilter == nil || error?.keepsVisibleContent == false {
            EditorialStatusView(error: error, loading: error == nil) { Task { await load() } }
        } else {
            summary
            chips
            if let error, boardFilter == filter {
                // فشل التحديث: تبقى القائمة الحالية ومعها السبب.
                Text(error.localizedDescription)
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.warning)
            }
            if boardFilter != filter {
                // فلتر جديد قيد التحميل: لا نعرض قائمة فلتر آخر تحته.
                EditorialStatusView(error: error, loading: error == nil) { Task { await load() } }
            } else if board.items.isEmpty {
                Text("لا شيء ينتظر قرارك الآن.")
                    .sabqText(SabqType.excerpt)
                    .foregroundStyle(SabqTheme.textSecondary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, SabqLayout.space32)
            } else {
                LazyVStack(spacing: 12) {
                    ForEach(board.items) { item in
                        row(item)
                            .padding(.horizontal, 16)
                            .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(SabqTheme.surface))
                            .shadow(color: Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.06), radius: 3, x: 0, y: 1)
                    }
                }
            }

        }
    }

    @ViewBuilder
    private var opinionSection: some View {
        if let me, me.canOpinion.view {
            // مقالات الرأي بانتظار التحرير (المرحلة ٥ب)، كتبويب «الرأي» في «مكتب سبق».
            OpinionPendingSection(caps: me.canOpinion, reloadKey: sectionsKey)
        }
    }

    @ViewBuilder
    private var publishedSection: some View {
        if let me, me.canNews {
            PublishedNewsSection(reloadKey: sectionsKey)
            if showsFullDashboard { pushTargetRow(me) }
        }
    }

    @ViewBuilder
    private var notificationsSection: some View {
        NavigationLink(value: ReaderInboxRoute()) {
            HStack(spacing: 12) {
                Image(systemName: "bell.fill")
                    .font(SabqFonts.app(size: 14, weight: .bold))
                    .foregroundStyle(Self.selectedBlue)
                    .frame(width: 36, height: 36)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Self.heroStart))
                VStack(alignment: .leading, spacing: 2) {
                    Text("كل إشعاراتك")
                        .font(SabqFonts.app(size: 15, weight: .semibold))
                        .foregroundStyle(SabqTheme.textPrimary)
                    Text("أخبار جديدة، طلبات تعديل، إعادة إرسال")
                        .font(SabqFonts.app(size: 12))
                        .foregroundStyle(SabqTheme.textSecondary)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.forward")
                    .font(SabqFonts.app(size: 12, weight: .semibold))
                    .foregroundStyle(SabqTheme.textTertiary)
            }
            .padding(16)
            .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(SabqTheme.surface))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        if let me, me.canNews {
            pushTargetRow(me)
        }
    }

    private var tabBar: some View {
        HStack(spacing: 4) {
            ForEach(SupervisorTab.allCases, id: \.self) { option in
                let selected = tab == option
                Button {
                    withAnimation(.snappy(duration: 0.2)) { tab = option }
                } label: {
                    Text(option.title)
                        .font(SabqFonts.app(size: 13, weight: .semibold))
                        .foregroundStyle(selected ? Color.white : SabqTheme.textSecondary)
                        .padding(.horizontal, 12)
                        .frame(maxWidth: .infinity, minHeight: 46)
                        .background(Capsule(style: .continuous).fill(selected ? Self.selectedBlue : Color.clear))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selected ? [.isSelected] : [])
            }
        }
        .padding(.horizontal, 8)
        .frame(height: 62)
        .background(Capsule(style: .continuous).fill(SabqTheme.surface))
        .shadow(color: Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.12), radius: 12, x: 0, y: 8)
        .padding(.horizontal, 24)
        .padding(.bottom, 10)
    }

    /// «تصلني إشعارات الأخبار الجديدة على»: تلقائي (مكتب سبق إن كان مثبتًا)، تطبيق سبق، مكتب سبق، الاثنان.
    private func pushTargetRow(_ me: EditorialMe) -> some View {
        let current = me.pushTarget ?? .auto
        return VStack(alignment: .leading, spacing: SabqLayout.space8) {
            Text("إشعارات الأخبار الجديدة وطلبات التعديل")
                .sabqText(SabqType.metaEmphasis)
                .foregroundStyle(SabqTheme.textSecondary)
            Menu {
                Picker("تصلني على", selection: Binding(
                    get: { current },
                    set: { next in Task { await savePushTarget(next) } }
                )) {
                    ForEach(EditorialPushTarget.allCases) { option in
                        Text(option.title).tag(option)
                    }
                }
            } label: {
                HStack {
                    Text("تصلني على")
                        .sabqText(SabqType.rowTitle)
                        .foregroundStyle(SabqTheme.textPrimary)
                    Spacer()
                    if pushTargetSaving {
                        ProgressView()
                    } else {
                        Text(current.title)
                            .sabqText(SabqType.meta)
                            .foregroundStyle(SabqTheme.primary)
                        Image(systemName: "chevron.up.chevron.down")
                            .font(SabqFonts.app(size: 12, weight: .semibold))
                            .foregroundStyle(SabqTheme.primary)
                    }
                }
                .frame(minHeight: 44)
            }
            .disabled(pushTargetSaving)
            Text(me.hasDesk ? "«مكتب سبق» مثبت على جهازك." : "«مكتب سبق» غير مثبت، فتصلك هنا في الوضع التلقائي.")
                .sabqText(SabqType.meta)
                .foregroundStyle(SabqTheme.textSecondary)
            if let pushTargetError {
                Text(pushTargetError)
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.warning)
            }
        }
        .editorialGroup()
    }

    private func savePushTarget(_ target: EditorialPushTarget) async {
        guard me?.pushTarget != target else { return }
        pushTargetSaving = true
        pushTargetError = nil
        defer { pushTargetSaving = false }
        do {
            let saved = try await EditorialAPI.setPushTarget(target)
            me?.pushTarget = saved
        } catch {
            pushTargetError = error.localizedDescription
        }
    }

    private var summary: some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        return HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .lastTextBaseline, spacing: 6) {
                    Text("\(board.counts.all)")
                        .font(SabqFonts.app(size: 34, weight: .bold))
                        .monospacedDigit()
                        .contentTransition(.numericText())
                    Text("تنتظرك")
                        .font(SabqFonts.app(size: 17, weight: .bold))
                }
                .foregroundStyle(SabqTheme.textPrimary)
                if !board.breakdown.isEmpty {
                    Text(board.breakdown)
                        .font(SabqFonts.app(size: 12))
                        .foregroundStyle(SabqTheme.textSecondary)
                }
            }
            Spacer(minLength: 0)
            if let oldest = board.oldestAt {
                VStack(spacing: 2) {
                    Text("أقدمها")
                        .font(SabqFonts.app(size: 11))
                        .foregroundStyle(SabqTheme.textSecondary)
                    Text(EditorialText.relative(oldest).replacingOccurrences(of: "منذ ", with: ""))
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

    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: SabqLayout.space8) {
                ForEach(EditorialNewsFilter.allCases) { option in
                    EditorialChip(title: option.title, count: board.counts.count(for: option), selected: filter == option) {
                        guard filter != option else { return }
                        filter = option
                    }
                }
            }
        }
    }

    private static let amberInk = SabqTheme.adaptive(0x946000, 0xFBBF24)
    private static let amberSoft = SabqTheme.adaptive(0xFFF6E5, 0x2F2515)
    private static let indigoInk = SabqTheme.adaptive(0x4B4FB0, 0x818CF8)
    private static let urgentInk = SabqTheme.adaptive(0xBF3038, 0xFB7185)
    private static let urgentSoft = SabqTheme.adaptive(0xFDECEC, 0x351820)

    private func pill(_ text: String, fg: Color, bg: Color) -> some View {
        Text(text)
            .font(SabqFonts.app(size: 12, weight: .semibold))
            .foregroundStyle(fg)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(Capsule(style: .continuous).fill(bg))
    }

    private func cardButton(_ title: String) -> some View {
        Text(title)
            .font(SabqFonts.app(size: 14, weight: .semibold))
            .foregroundStyle(Color.white)
            .padding(.horizontal, 18)
            .frame(minHeight: 40)
            .background(Capsule(style: .continuous).fill(Self.selectedBlue))
    }

    @ViewBuilder
    private func row(_ item: EditorialNewsItem) -> some View {
        switch item {
        case .draft(let draft):
            NavigationLink(value: SupervisorNewsPreviewRoute(id: draft.id)) {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 6) {
                        pill(draft.channel == .email ? "خبر بالبريد" : "خبر مراسل", fg: Self.amberInk, bg: Self.amberSoft)
                        if draft.isBreaking {
                            pill("عاجل", fg: Self.urgentInk, bg: Self.urgentSoft)
                        }
                        Spacer(minLength: 0)
                        Text(EditorialText.relative(draft.submittedAt))
                            .font(SabqFonts.app(size: 12))
                            .foregroundStyle(SabqTheme.textSecondary)
                    }
                    Text(draft.title)
                        .font(SabqFonts.app(size: 15, weight: .semibold))
                        .foregroundStyle(SabqTheme.textPrimary)
                        .multilineTextAlignment(.leading)
                        .lineSpacing(3)
                        .fixedSize(horizontal: false, vertical: true)
                    Text([draft.reporterName, draft.categoryName, draft.albumCount > 0 ? "\(draft.albumCount + 1) صور" : nil, draft.channel.title]
                        .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(SabqFonts.app(size: 12))
                        .foregroundStyle(SabqTheme.textSecondary)
                    if let lockedBy = draft.lockedBy {
                        Label("مفتوح الآن عند \(lockedBy)", systemImage: "lock")
                            .font(SabqFonts.app(size: 12))
                            .foregroundStyle(SabqTheme.warning)
                    }
                    cardButton("افتح وقرّر")
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 14)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        case .editRequest(let request):
            NavigationLink(value: EditRequestReviewRoute(id: request.id)) {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 6) {
                        pill("طلب تعديل", fg: Self.indigoInk, bg: Self.lavender)
                        if request.urgent {
                            pill("عاجل", fg: Self.urgentInk, bg: Self.urgentSoft)
                        }
                        Spacer(minLength: 0)
                        Text(EditorialText.relative(request.submittedAt))
                            .font(SabqFonts.app(size: 12))
                            .foregroundStyle(SabqTheme.textSecondary)
                    }
                    Text(request.title)
                        .font(SabqFonts.app(size: 15, weight: .semibold))
                        .foregroundStyle(SabqTheme.textPrimary)
                        .multilineTextAlignment(.leading)
                        .lineSpacing(3)
                        .fixedSize(horizontal: false, vertical: true)
                    Text([request.requesterName, request.label ?? request.onWhat]
                        .filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(SabqFonts.app(size: 12))
                        .foregroundStyle(SabqTheme.textSecondary)
                    cardButton(EditorialStates.reviewRequest)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 14)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        case .unknown:
            EmptyView()
        }
    }

    private func load() async {
        // هوية الطلب قبل await: الحساب والفلتر والتسلسل.
        let ticket = gate.begin(filter)
        error = nil
        if ticket.accountId != boardAccountId {
            // حساب آخر: لا يبقى شيء من قائمة السابق.
            board = EditorialNewsBoard()
            boardFilter = nil
            boardAccountId = ticket.accountId
        }
        do {
            let fresh = try await EditorialAPI.newsBoard(filter: ticket.key)
            guard gate.accepts(ticket, currentKey: filter) else { return }
            board = fresh
            boardFilter = ticket.key
            error = nil
            refreshTick += 1
        } catch {
            guard gate.accepts(ticket, currentKey: filter), !Task.isCancelled else { return }
            self.error = (error as? EditorialError) ?? .message(error.localizedDescription)
        }
    }
}

// MARK: - استعراض الخبر

/// استعراض خبر ينتظر القرار: انشر الآن، جدول، أو أعده للمراسل، مع اختيار القسم.
struct SupervisorNewsPreviewView: View {
    let id: String

    @Environment(\.dismiss) private var dismiss
    @State private var article: EditorialNewsPreview?
    @State private var categories: [EditorialCategory] = []
    @State private var categoryId: String?
    @State private var error: EditorialError?
    @State private var busy = false
    @State private var actionError: String?
    @State private var confirmPublish = false
    @State private var showSchedule = false
    @State private var scheduleAt = Date().addingTimeInterval(3600)
    @State private var showReturn = false
    @State private var returnNote = ""
    @State private var doneMessage: String?
    @State private var showQuickEdit = false
    @State private var editTitle = ""
    @State private var editSubtitle = ""
    @State private var editBreaking = false
    @State private var editFeatured = false
    @State private var editHidden = false
    @State private var quickError: String?

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: SabqLayout.space16) {
                if let article {
                    content(article)
                } else {
                    EditorialStatusView(error: error, loading: error == nil) { Task { await load() } }
                }
            }
            .padding(.horizontal, SabqLayout.pageMargin)
            .padding(.top, SabqLayout.space8)
            .padding(.bottom, 200)
        }
        .background(SabqTheme.background)
        .safeAreaInset(edge: .bottom) {
            if let article { actionBar(article) }
        }
        .sabqRTL()
        .navigationTitle("استعراض الخبر")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .confirmationDialog("نشر الخبر الآن؟", isPresented: $confirmPublish, titleVisibility: .visible) {
            Button("انشر الآن") { Task { await publish() } }
            Button("تراجع", role: .cancel) {}
        } message: {
            Text("يظهر للقراء فورًا على الموقع والتطبيقات.")
        }
        .sheet(isPresented: $showSchedule) { scheduleSheet }
        .sheet(isPresented: $showReturn) { returnSheet }
        .sheet(isPresented: $showQuickEdit) { quickEditSheet }
    }

    @ViewBuilder
    private func content(_ article: EditorialNewsPreview) -> some View {
        if let hero = article.heroURL {
            CachedAsyncImage(url: hero, contentMode: .fill, maxPixelSize: 1400) {
                Rectangle().fill(SabqTheme.surfaceStrong)
            }
            .frame(height: 220)
            .frame(maxWidth: .infinity)
            .clipShape(RoundedRectangle(cornerRadius: SabqRadius.medium, style: .continuous))
            .accessibilityLabel("الصورة البارزة")
        }
        if !article.albumURLs.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: SabqLayout.space8) {
                    ForEach(article.albumURLs, id: \.self) { url in
                        EditorialThumbnail(url: url, size: 64)
                    }
                }
            }
        }

        HStack(spacing: SabqLayout.space8) {
            if !categories.isEmpty && article.isDecidable {
                Menu {
                    ForEach(categories) { category in
                        Button(category.name) { categoryId = category.id }
                    }
                } label: {
                    HStack(spacing: SabqLayout.space4) {
                        Text(categoryName(article))
                        Image(systemName: "chevron.down").font(SabqFonts.app(size: 11, weight: .semibold))
                    }
                    .sabqText(SabqType.metaEmphasis)
                    .foregroundStyle(SabqTheme.primary)
                    .padding(.horizontal, SabqLayout.space12)
                    .frame(minHeight: 34)
                    .background(Capsule().fill(SabqTheme.surfaceMuted))
                }
            } else if let name = article.category?.name {
                Text(name).sabqText(SabqType.metaEmphasis).foregroundStyle(SabqTheme.primary)
            }
            if article.isBreaking {
                Text("المراسل يراه عاجلًا")
                    .sabqText(SabqType.tag)
                    .foregroundStyle(SabqTheme.breaking)
            }
        }

        Text(article.title)
            .sabqText(SabqType.articleTitle)
            .foregroundStyle(SabqTheme.textPrimary)
            .fixedSize(horizontal: false, vertical: true)

        if let subtitle = article.subtitle, !subtitle.isEmpty {
            Text(subtitle)
                .sabqText(SabqType.excerpt)
                .foregroundStyle(SabqTheme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }

        if article.isDecidable {
            // تعديل سريع قبل القرار: العنوان والفرعي والشارات، بلا فتح الويب.
            Button {
                editTitle = article.title
                editSubtitle = article.subtitle ?? ""
                editBreaking = article.isBreaking
                editFeatured = article.isFeatured
                editHidden = article.hideFromHomepage
                quickError = nil
                showQuickEdit = true
            } label: {
                HStack(spacing: SabqLayout.space8) {
                    Label("✎ عدّل العنوان والشارات", systemImage: "pencil")
                        .labelStyle(.titleOnly)
                    Spacer(minLength: 0)
                    Text(quickFlagsLine(article))
                        .foregroundStyle(SabqTheme.textSecondary)
                }
                .sabqText(SabqType.metaEmphasis)
                .foregroundStyle(SabqTheme.primary)
                .padding(.horizontal, SabqLayout.space12)
                .frame(minHeight: 40)
                .background(RoundedRectangle(cornerRadius: SabqRadius.small, style: .continuous)
                    .strokeBorder(SabqTheme.primary.opacity(0.4), style: StrokeStyle(lineWidth: 1, dash: [4, 3])))
            }
            .buttonStyle(.plain)
        }

        Text([article.reporterName, article.submittedAt.map { "وصل \(EditorialText.dayTime($0))" }, article.readinessLine]
            .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
            .sabqText(SabqType.meta)
            .foregroundStyle(SabqTheme.textSecondary)

        if let lockedBy = article.lockedBy {
            Label("مفتوح الآن عند \(lockedBy) على الويب", systemImage: "lock")
                .sabqText(SabqType.meta)
                .foregroundStyle(SabqTheme.warning)
        }

        VStack(alignment: .leading, spacing: SabqLayout.space12) {
            ForEach(Array(article.paragraphs.enumerated()), id: \.offset) { _, paragraph in
                Text(paragraph)
                    .sabqText(SabqType.articleBody)
                    .foregroundStyle(SabqTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    @ViewBuilder
    private func actionBar(_ article: EditorialNewsPreview) -> some View {
        VStack(spacing: SabqLayout.space8) {
            if let doneMessage {
                Label(doneMessage, systemImage: "checkmark.circle.fill")
                    .sabqText(SabqType.rowTitle)
                    .foregroundStyle(SabqTheme.success)
                    .frame(maxWidth: .infinity, minHeight: SabqLayout.controlHeight)
            } else if article.isDecidable {
                if let actionError {
                    Text(actionError)
                        .sabqText(SabqType.meta)
                        .foregroundStyle(SabqTheme.danger)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                EditorialActionButton(title: "انشر الآن", busy: busy) { confirmPublish = true }
                HStack(spacing: SabqLayout.space8) {
                    EditorialActionButton(title: "جدول", style: .secondary, enabled: !busy) { showSchedule = true }
                    EditorialActionButton(title: "أعده للمراسل", style: .secondary, enabled: !busy) { showReturn = true }
                }
                Text("نفس القرار يظهر فورًا على الويب و«مكتب سبق»")
                    .sabqText(SabqType.timestamp)
                    .foregroundStyle(SabqTheme.textSecondary)
            } else {
                Text("هذا الخبر لم يعد ينتظر قرارًا (\(EditorialStates.label(status: article.status, reviewStatus: nil))).")
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.textSecondary)
                    .frame(maxWidth: .infinity, minHeight: SabqLayout.controlHeight)
            }
        }
        .padding(.horizontal, SabqLayout.pageMargin)
        .padding(.top, SabqLayout.space12)
        .padding(.bottom, SabqLayout.space8)
        .background(SabqTheme.surface.shadow(color: SabqTheme.shadow, radius: 12, y: -4))
    }

    private var scheduleSheet: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: SabqLayout.space16) {
                DatePicker("وقت النشر (بتوقيت الرياض)", selection: $scheduleAt, in: Date()..., displayedComponents: [.date, .hourAndMinute])
                    .datePickerStyle(.graphical)
                    .environment(\.calendar, Calendar(identifier: .gregorian))
                    .environment(\.locale, Locale(identifier: "ar_SA@numbers=latn;calendar=gregorian"))
                    .environment(\.timeZone, TimeZone(identifier: "Asia/Riyadh") ?? .current)
                EditorialActionButton(title: "جدول النشر", busy: busy) {
                    Task { await schedule() }
                }
                Spacer()
            }
            .padding(SabqLayout.pageMargin)
            .navigationTitle("جدولة الخبر")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { showSchedule = false } } }
            .sabqRTL()
        }
        .presentationDetents([.large])
    }

    private func quickFlagsLine(_ article: EditorialNewsPreview) -> String {
        var parts: [String] = []
        if article.isBreaking { parts.append("عاجل") }
        if article.isFeatured { parts.append("مميز") }
        if article.hideFromHomepage { parts.append("مخفي من الرئيسية") }
        return parts.joined(separator: " · ")
    }

    private var quickEditSheet: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: SabqLayout.space16) {
                    VStack(alignment: .leading, spacing: SabqLayout.space8) {
                        Text("العنوان").sabqText(SabqType.metaEmphasis).foregroundStyle(SabqTheme.textSecondary)
                        TextField("العنوان", text: $editTitle, axis: .vertical)
                            .lineLimit(1...4)
                            .sabqText(SabqType.rowTitle)
                            .modifier(SabqInputSurface())
                    }
                    VStack(alignment: .leading, spacing: SabqLayout.space8) {
                        Text("العنوان الفرعي").sabqText(SabqType.metaEmphasis).foregroundStyle(SabqTheme.textSecondary)
                        TextField("اختياري", text: $editSubtitle, axis: .vertical)
                            .lineLimit(1...3)
                            .sabqText(SabqType.excerpt)
                            .modifier(SabqInputSurface())
                    }
                    VStack(spacing: 0) {
                        Toggle("عاجل", isOn: $editBreaking).frame(minHeight: 48)
                        Divider().overlay(SabqTheme.separator)
                        Toggle("مميز", isOn: $editFeatured).frame(minHeight: 48)
                        Divider().overlay(SabqTheme.separator)
                        Toggle("إخفاء من الرئيسية", isOn: $editHidden).frame(minHeight: 48)
                    }
                    .sabqText(SabqType.rowTitle)
                    .tint(SabqTheme.actionFill)
                    .padding(.horizontal, SabqLayout.cardInset)
                    .sabqNewsSurface()
                    if let quickError {
                        Text(quickError).sabqText(SabqType.meta).foregroundStyle(SabqTheme.danger)
                    }
                    EditorialActionButton(title: "احفظ التعديل", busy: busy,
                                          enabled: editTitle.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3) {
                        Task { await saveQuickEdit() }
                    }
                    Text("يُحفظ قبل النشر ويظهر فورًا على الويب و«مكتب سبق». لتعديل النص كاملًا افتح الخبر على الويب.")
                        .sabqText(SabqType.timestamp)
                        .foregroundStyle(SabqTheme.textSecondary)
                }
                .padding(SabqLayout.pageMargin)
            }
            .navigationTitle("تعديل سريع")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { showQuickEdit = false } } }
            .sabqRTL()
        }
        .presentationDetents([.large])
    }

    private func saveQuickEdit() async {
        guard let article, let version = article.updatedAt else {
            quickError = "حدّث الشاشة ثم أعد المحاولة"
            return
        }
        let title = editTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        let subtitle = editSubtitle.trimmingCharacters(in: .whitespacesAndNewlines)
        var body = EditorialAPI.QuickEditBody(expectedUpdatedAt: version)
        if title != article.title { body.title = title }
        if subtitle != (article.subtitle ?? "") { body.subtitle = subtitle }
        if editBreaking != article.isBreaking { body.isBreaking = editBreaking }
        if editFeatured != article.isFeatured { body.isFeatured = editFeatured }
        if editHidden != article.hideFromHomepage { body.hideFromHomepage = editHidden }
        if body.title == nil && body.subtitle == nil && body.isBreaking == nil && body.isFeatured == nil && body.hideFromHomepage == nil {
            showQuickEdit = false
            return
        }
        busy = true
        defer { busy = false }
        do {
            try await EditorialAPI.quickEdit(id: id, body)
            showQuickEdit = false
            await load()
        } catch {
            quickError = error.localizedDescription
        }
    }

    private var returnSheet: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: SabqLayout.space16) {
                Text("ملاحظتك تصل للمراسل مع الإشعار.")
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.textSecondary)
                TextField("مثال: أضف موعد الافتتاح ومكانه", text: $returnNote, axis: .vertical)
                    .lineLimit(3...8)
                    .sabqText(SabqType.excerpt)
                    .modifier(SabqInputSurface())
                EditorialActionButton(title: "أعده للمراسل", busy: busy,
                                      enabled: returnNote.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3) {
                    Task { await returnToReporter() }
                }
                Spacer()
            }
            .padding(SabqLayout.pageMargin)
            .navigationTitle("إعادة للمراسل")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { showReturn = false } } }
            .sabqRTL()
        }
        .presentationDetents([.medium, .large])
    }

    private func categoryName(_ article: EditorialNewsPreview) -> String {
        if let categoryId, let match = categories.first(where: { $0.id == categoryId }) { return match.name }
        return article.category?.name ?? "اختر القسم"
    }

    private var chosenCategory: String? {
        guard let categoryId, categoryId != article?.category?.id else { return nil }
        return categoryId
    }

    private func load() async {
        do {
            async let a = EditorialAPI.preview(id: id)
            async let c = EditorialAPI.categories()
            article = try await a
            categories = (try? await c) ?? []
            error = nil
        } catch let e as EditorialError {
            error = e
        } catch {
            self.error = .message(error.localizedDescription)
        }
    }

    private func publish() async {
        guard let article else { return }
        busy = true
        defer { busy = false }
        do {
            _ = try await EditorialAPI.publish(id: id, expectedUpdatedAt: article.updatedAt, categoryId: chosenCategory)
            actionError = nil
            doneMessage = "نُشر الخبر"
        } catch {
            actionError = error.localizedDescription
        }
    }

    private func schedule() async {
        guard let article else { return }
        busy = true
        defer { busy = false }
        do {
            _ = try await EditorialAPI.schedule(id: id, at: scheduleAt, expectedUpdatedAt: article.updatedAt, categoryId: chosenCategory)
            actionError = nil
            showSchedule = false
            doneMessage = "جُدول للنشر \(EditorialText.dayTime(scheduleAt, timeZone: TimeZone(identifier: "Asia/Riyadh") ?? .current)) بتوقيت الرياض"
        } catch {
            actionError = error.localizedDescription
            showSchedule = false
        }
    }

    private func returnToReporter() async {
        busy = true
        defer { busy = false }
        do {
            try await EditorialAPI.returnToReporter(id: id, note: returnNote.trimmingCharacters(in: .whitespacesAndNewlines))
            actionError = nil
            showReturn = false
            doneMessage = "أُعيد للمراسل"
        } catch {
            actionError = error.localizedDescription
            showReturn = false
        }
    }
}

/// تبويبات مدير المحتوى في لوحته (التصور 12-07).
enum SupervisorTab: CaseIterable, Hashable {
    case queue, published, notifications

    var title: String {
        switch self {
        case .queue: return "بانتظار قرارك"
        case .published: return "المنشور"
        case .notifications: return "الإشعارات"
        }
    }
}
