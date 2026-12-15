import SwiftUI

/// لوحة مدير المحتوى في تطبيق «سبق» بشكل «لوحة واحدة، قائمة واحدة» (التصور
/// المعتمد 12-07): «ما يخصك الآن» أرقامها هي التنقل، ثم شرائح وقائمة واحدة،
/// ثم «إعدادات اللوحة». المصدر: GET /api/v1/editorial/news (articles.publish)
/// ومعها /holds و/opinion/pending و/published حسب الصلاحية.
struct SupervisorNewsView: View {
    @Environment(AuthStore.self) private var authStore
    private var isPlatformAdmin: Bool { authStore.currentUser?.isPlatformAdmin == true }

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
    @State private var me: EditorialMe?
    /// يزيد مع كل تحديث ناجح ليعيد تحميل الأقسام.
    @State private var refreshTick = 0
    /// الشريحة المختارة: news.<فلتر> أو opinion أو holds أو published.
    @State private var selection: String
    @State private var holdsCount = 0
    @State private var opinionCount = 0

    private var sectionsKey: String { "\(authStore.currentUser?.id ?? "")|\(refreshTick)" }

    init(initialFilter: EditorialNewsFilter = .all) {
        _filter = State(initialValue: initialFilter)
        _selection = State(initialValue: "news.\(initialFilter.rawValue)")
    }

    private var canNews: Bool { me?.canNews == true }
    private var canOpinion: Bool { me?.canOpinion.view == true }

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 12) {
                DashHeader(eyebrow: Dash.eyebrow(isPlatformAdmin ? "المدير العام" : "مدير المحتوى"))
                    .padding(.bottom, 2)
                DashHero(
                    total: board.counts.all + opinionCount + holdsCount,
                    unit: board.counts.all + opinionCount + holdsCount == 1 ? "قرار" : "قرارات",
                    note: board.oldestAt.map { "أقدمها " + EditorialText.relative($0) },
                    tiles: tiles,
                    selected: selection,
                    onSelect: select
                )
                DashChipRow(chips: chips, selected: selection, onSelect: select)
                list
                DashSettingsGroup {
                    if canNews {
                        DashPushTargetRow(me: $me)
                        Divider().overlay(Dash.hairline)
                    }
                    NavigationLink(value: ReaderInboxRoute()) {
                        DashSettingsRow(title: "كل إشعاراتك", value: "افتح")
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 6)
            .padding(.bottom, 40)
            .frame(maxWidth: SabqLayout.readingWidth, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
        .dashPage()
        .refreshable { await reloadAll() }
        .toolbar {
            if !isPlatformAdmin {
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
        .task(id: authStore.currentUser?.id ?? "") {
            me = try? await EditorialAPI.me()
            await loadSideCounts()
        }
    }

    // MARK: الخانات والشرائح

    private var tiles: [DashTile] {
        var out = [DashTile(id: "news.all", count: board.counts.all, label: "أخبار وطلبات")]
        if canOpinion { out.append(DashTile(id: "opinion", count: opinionCount, label: "الرأي")) }
        if canNews { out.append(DashTile(id: "holds", count: holdsCount, label: "محجوزة")) }
        return out
    }

    private var chips: [DashChip] {
        var out = [
            DashChip(id: "news.all", title: "بانتظار قرارك", count: board.counts.all),
            DashChip(id: "news.reporters", title: "مراسلون", count: board.counts.reporters),
            DashChip(id: "news.edit_requests", title: "طلبات تعديل", count: board.counts.editRequests),
        ]
        if board.counts.email > 0 || filter == .email {
            out.append(DashChip(id: "news.email", title: "البريد", count: board.counts.email))
        }
        if canOpinion { out.append(DashChip(id: "opinion", title: "الرأي", count: opinionCount)) }
        if canNews {
            out.append(DashChip(id: "holds", title: "محجوزة", count: holdsCount))
            out.append(DashChip(id: "published", title: "منشورة", count: nil))
        }
        return out
    }

    private func select(_ id: String) {
        withAnimation(.snappy(duration: 0.2)) { selection = id }
        if id.hasPrefix("news."), let next = EditorialNewsFilter(rawValue: String(id.dropFirst(5))), next != filter {
            filter = next
        }
    }

    // MARK: القائمة

    @ViewBuilder
    private var list: some View {
        switch selection {
        case "opinion":
            if let me { OpinionPendingSection(caps: me.canOpinion, reloadKey: sectionsKey, showsEmpty: true) { opinionCount = $0 } }
        case "holds":
            PublishHoldsSection(reloadKey: sectionsKey, showsEmpty: true) { holdsCount = $0 }
        case "published":
            PublishedNewsSection(reloadKey: sectionsKey)
        default:
            newsList
        }
    }

    @ViewBuilder
    private var newsList: some View {
        if boardFilter == nil || error?.keepsVisibleContent == false || boardFilter != filter {
            EditorialStatusView(error: error, loading: error == nil) { Task { await load() } }
        } else {
            if let error {
                // فشل التحديث: تبقى القائمة الحالية ومعها السبب.
                DashNote(text: error.localizedDescription, tone: .red)
            }
            if board.items.isEmpty {
                DashEmpty(text: "لا شيء ينتظر قرارك الآن")
            } else {
                LazyVStack(spacing: 10) {
                    ForEach(board.items) { item in
                        EditorialQueueCard(item: item)
                    }
                }
            }
        }
    }

    // MARK: التحميل

    private func reloadAll() async {
        await load()
        await loadSideCounts()
    }

    /// عدد «محجوزة» و«الرأي» للخانات، ولو لم تُختر شريحتهما.
    private func loadSideCounts() async {
        let generation = EditorialAccountScope.generation
        let h = canNews ? (try? await EditorialAPI.holds()) : nil
        let o = canOpinion ? (try? await EditorialAPI.opinionPending()) : nil
        guard generation == EditorialAccountScope.generation else { return }
        if let h { holdsCount = h.pending.count }
        if let o { opinionCount = o.count }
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
