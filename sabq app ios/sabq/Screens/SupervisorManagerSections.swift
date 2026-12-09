import SwiftUI

// أدوات المدير في لوحة المحرر (المرحلة ٥ من لوحات الأدوار، 12-07):
// «أخبار محجوزة» (كلمة محظورة) و«المنشور» مع عاجل / مميز / إخفاء من الرئيسية.
// المصدر: /api/v1/editorial/holds و /api/v1/editorial/published.
// الشكل: بطاقات `DashCard` كما في التصور المعتمد «لوحة واحدة، قائمة واحدة»؛
// اسم القسم في الشريحة فوقه، فلا عنوان هنا.

/// «أخبار محجوزة». يقرر فيه من يملك الاعتماد؛ غيره يرى الخبر وسببه فقط.
struct PublishHoldsSection: View {
    var reloadKey: String = ""
    /// شريحة «محجوزة» مختارة: تظهر حالة الفراغ بدل الاختفاء.
    var showsEmpty: Bool = false
    /// عدد المحجوز للوحة (خانة «محجوزة» في «ما يخصك الآن»).
    var onCount: (Int) -> Void = { _ in }
    @State private var board: EditorialHoldsBoard?
    @State private var busyId: String?
    @State private var actionError: String?
    @State private var returning: EditorialPublishHold?
    @State private var returnNote = ""
    @State private var confirmDelete: EditorialPublishHold?

    var body: some View {
        Group {
            if let board, !board.pending.isEmpty {
                LazyVStack(spacing: 10) {
                    if let actionError {
                        DashNote(text: actionError, tone: .red)
                    }
                    ForEach(board.pending) { hold in
                        card(hold, canApprove: board.canApprove)
                    }
                }
            } else if showsEmpty, board != nil {
                DashEmpty(text: "لا أخبار محجوزة الآن", detail: "أي خبر يُطلب نشره وفيه كلمة محظورة يظهر هنا لقرارك.")
            } else if showsEmpty {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
            }
        }
        .task(id: reloadKey) { await load() }
        .alert("أعده للمحرر", isPresented: Binding(get: { returning != nil }, set: { if !$0 { returning = nil } })) {
            TextField("السبب (اختياري)", text: $returnNote)
            Button("أعده") {
                if let hold = returning { Task { await sendBack(hold) } }
            }
            Button("إلغاء", role: .cancel) { returning = nil }
        } message: {
            Text("يبقى الخبر مسودة، ويصل المحرر تنبيه بالسبب.")
        }
        .confirmationDialog("حذف الخبر؟", isPresented: Binding(get: { confirmDelete != nil }, set: { if !$0 { confirmDelete = nil } }), titleVisibility: .visible) {
            Button("احذفه (ينتقل للمؤرشف)", role: .destructive) {
                if let hold = confirmDelete { Task { await decide(hold, .delete) } }
            }
            Button("إلغاء", role: .cancel) {}
        }
    }

    private func card(_ hold: EditorialPublishHold, canApprove: Bool) -> some View {
        var pills: [(String, Dash.Tone)] = [("كلمة محظورة", .red)]
        if hold.wantsSchedule { pills.append(("طلب جدولته " + EditorialText.dayTime(hold.requestedScheduledAt), .blue)) }
        return DashCard(
            pills: pills,
            title: hold.articleTitle?.isEmpty == false ? hold.articleTitle! : "خبر بلا عنوان",
            meta: [hold.actorName ?? hold.actorLabel, EditorialText.relative(hold.createdAt)]
                .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "),
            extra: { DashNote(text: "الكلمة: " + hold.words.joined(separator: "، "), tone: .red) },
            actions: {
                if !canApprove {
                    Text("ينتظر قرار رئيس التحرير")
                        .font(SabqFonts.app(size: 12))
                        .foregroundStyle(SabqTheme.textSecondary)
                    Spacer(minLength: 0)
                } else if busyId == hold.id {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 44)
                } else if hold.canDecideHere {
                    Button {
                        Task { await decide(hold, hold.wantsSchedule ? .schedule : .publish) }
                    } label: {
                        DashActionLabel(title: hold.wantsSchedule ? "اعتمد الموعد" : "انشر رغم الكلمة")
                    }
                    .buttonStyle(.plain)
                    Spacer(minLength: 0)
                    Menu {
                        if hold.wantsSchedule {
                            Button("انشر الآن") { Task { await decide(hold, .publish) } }
                        }
                        Button("أعده للمحرر") { returnNote = ""; returning = hold }
                        Button("احذف الخبر", role: .destructive) { confirmDelete = hold }
                    } label: { DashMoreLabel() }
                } else {
                    Text(hold.isOpinion == true ? "مقال رأي: انشره من المحرر على الويب." : "قرّر فيه من المحرر على الويب.")
                        .font(SabqFonts.app(size: 12))
                        .foregroundStyle(SabqTheme.textSecondary)
                    Spacer(minLength: 0)
                    Menu {
                        Button("أعده للمحرر") { returnNote = ""; returning = hold }
                    } label: { DashMoreLabel() }
                }
            }
        )
    }

    private func load() async {
        do {
            let fresh = try await EditorialAPI.holds()
            board = fresh
            onCount(fresh.pending.count)
        } catch {
            // القسم اختياري: الفشل يُبقي آخر نسخة ناجحة، ولا يظهر شيء قبلها.
        }
    }

    private func decide(_ hold: EditorialPublishHold, _ decision: EditorialHoldDecision) async {
        busyId = hold.id
        actionError = nil
        defer { busyId = nil }
        do {
            try await EditorialAPI.decideHold(id: hold.id, decision)
            await load()
        } catch {
            actionError = error.localizedDescription
            await load()
        }
    }

    private func sendBack(_ hold: EditorialPublishHold) async {
        returning = nil
        busyId = hold.id
        actionError = nil
        defer { busyId = nil }
        do {
            try await EditorialAPI.returnHold(id: hold.id, note: returnNote)
            await load()
        } catch {
            actionError = error.localizedDescription
        }
    }
}

/// «منشورة»: آخر 48 ساعة، مع مفاتيح المدير لكل خبر حسب صلاحيته تحت ⋯.
struct PublishedNewsSection: View {
    var reloadKey: String = ""
    @State private var board: EditorialPublishedBoard?
    @State private var items: [EditorialPublishedItem] = []
    @State private var expanded = false
    @State private var busyId: String?
    @State private var actionError: String?
    @State private var loadError: String?

    private let collapsedCount = 10

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let loadError, board == nil {
                Button(loadError + " · أعد المحاولة") { Task { await load() } }
                    .font(SabqFonts.app(size: 13))
                    .foregroundStyle(SabqTheme.warning)
                    .frame(minHeight: 44)
            } else if board == nil {
                ProgressView().frame(maxWidth: .infinity, minHeight: 80)
            } else if items.isEmpty {
                DashEmpty(text: "لا أخبار منشورة في آخر 48 ساعة")
            } else {
                if let actionError {
                    DashNote(text: actionError, tone: .red)
                }
                let visible = expanded ? items : Array(items.prefix(collapsedCount))
                LazyVStack(spacing: 10) {
                    ForEach(visible) { item in card(item) }
                }
                if items.count > collapsedCount {
                    Button {
                        withAnimation(.easeOut(duration: 0.2)) { expanded.toggle() }
                    } label: {
                        DashActionLabel(title: expanded ? "أقل" : "عرض الكل (\(items.count))", soft: true)
                    }
                    .buttonStyle(.plain)
                    .frame(maxWidth: .infinity)
                }
            }
        }
        .task(id: reloadKey) { await load() }
    }

    private func card(_ item: EditorialPublishedItem) -> some View {
        let actions = board?.actions ?? []
        var pills: [(String, Dash.Tone)] = [("منشور", .green)]
        if item.isBreaking { pills.append(("عاجل", .red)) }
        if item.isFeatured { pills.append(("مميز", .blue)) }
        if item.hideFromHomepage { pills.append(("مخفي من الرئيسية", .gray)) }
        return DashCard(
            pills: pills,
            title: item.title,
            meta: [EditorialText.relative(item.publishedAt), item.categoryName, item.byline]
                .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        ) {
            NavigationLink(value: ArticleSlugRoute(slug: item.slug)) {
                DashActionLabel(title: "عرض", soft: true)
            }
            .buttonStyle(.plain)
            Spacer(minLength: 0)
            if busyId == item.id {
                ProgressView().frame(width: 44, height: 44)
            } else if !actions.isEmpty {
                Menu {
                    if actions.contains(.toggleBreaking) {
                        Button(item.isBreaking ? "ألغِ العاجل" : "اجعله العاجل") { Task { await toggle(item, .toggleBreaking) } }
                    }
                    if actions.contains(.toggleFeatured) {
                        Button(item.isFeatured ? "ألغِ التمييز" : "ميّزه في الرئيسية") { Task { await toggle(item, .toggleFeatured) } }
                    }
                    if actions.contains(.toggleHidden) {
                        Button(item.hideFromHomepage ? "أظهره في الرئيسية" : "أخفه من الرئيسية") { Task { await toggle(item, .toggleHidden) } }
                    }
                } label: { DashMoreLabel() }
            }
        }
    }

    private func load() async {
        do {
            let fresh = try await EditorialAPI.published()
            board = fresh
            items = fresh.items
            loadError = nil
        } catch {
            loadError = error.localizedDescription
        }
    }

    private func toggle(_ item: EditorialPublishedItem, _ action: EditorialPublishedAction) async {
        busyId = item.id
        actionError = nil
        defer { busyId = nil }
        do {
            let result = try await EditorialAPI.togglePublished(id: item.id, action)
            if action == .toggleBreaking && result.isBreaking {
                // عاجل واحد: الخادم أطفأ العاجل السابق.
                for index in items.indices { items[index].isBreaking = false }
            }
            if let index = items.firstIndex(where: { $0.id == item.id }) {
                items[index].isBreaking = result.isBreaking
                items[index].isFeatured = result.isFeatured
                items[index].hideFromHomepage = result.hideFromHomepage
            }
        } catch {
            actionError = error.localizedDescription
        }
    }
}

// MARK: - مقالات الرأي (المرحلة ٥ب)

/// مقالات الرأي بانتظار التحرير، كتبويب «الرأي» في «مكتب سبق».
struct OpinionPendingSection: View {
    let caps: EditorialOpinionCaps
    var reloadKey: String = ""
    var showsEmpty: Bool = false
    var onCount: (Int) -> Void = { _ in }
    @State private var items: [EditorialOpinionPending]?
    @State private var selected: EditorialOpinionPending?

    var body: some View {
        Group {
            if let items, !items.isEmpty {
                LazyVStack(spacing: 10) {
                    ForEach(items) { item in card(item) }
                }
            } else if showsEmpty, items != nil {
                DashEmpty(text: "لا مقالات رأي تنتظرك الآن")
            } else if showsEmpty {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
            }
        }
        .task(id: reloadKey) { await load() }
        .sheet(item: $selected, onDismiss: { Task { await load() } }) { item in
            NavigationStack { OpinionReviewView(item: item, caps: caps) }
        }
    }

    private func card(_ item: EditorialOpinionPending) -> some View {
        var pills: [(String, Dash.Tone)] = [("مقال رأي", .indigo)]
        if item.isApproved { pills.append(("معتمد، لم يُجدول", .green)) }
        return DashCard(
            pills: pills,
            title: item.article.title,
            meta: [item.writer.name,
                   item.slotAt.map { "موعده " + EditorialText.dayTime($0) },
                   EditorialText.relative(item.article.submittedAt)]
                .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        ) {
            Button { selected = item } label: { DashActionLabel(title: "افتح وقرّر") }
                .buttonStyle(.plain)
            Spacer(minLength: 0)
        }
    }

    private func load() async {
        guard caps.view else { items = []; onCount(0); return }
        if let fresh = try? await EditorialAPI.opinionPending() {
            items = fresh
            onCount(fresh.count)
        }
    }
}

/// استعراض مقال الرأي: انشر الآن، جدول في موعد الكاتب أو وقت آخر، أو أعده للكاتب.
struct OpinionReviewView: View {
    let item: EditorialOpinionPending
    let caps: EditorialOpinionCaps

    @Environment(\.dismiss) private var dismiss
    @State private var content: EditorialOpinionContent?
    @State private var loadError: String?
    @State private var busy = false
    @State private var actionError: String?
    @State private var confirmPublish = false
    @State private var showCustomTime = false
    @State private var customAt = Date().addingTimeInterval(3600)
    @State private var showReturn = false
    @State private var returnNote = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: SabqLayout.space16) {
                if let content {
                    VStack(alignment: .leading, spacing: SabqLayout.space8) {
                        Text(item.writer.name)
                            .sabqText(SabqType.metaEmphasis)
                            .foregroundStyle(SabqTheme.primary)
                        Text(content.title)
                            .font(SabqType.pageTitle)
                            .foregroundStyle(SabqTheme.textPrimary)
                        if let subtitle = content.subtitle, !subtitle.isEmpty {
                            Text(subtitle)
                                .sabqText(SabqType.excerpt)
                                .foregroundStyle(SabqTheme.textSecondary)
                        }
                    }
                    if let url = EditorialURL.https(content.imageUrl) {
                        AsyncImage(url: url) { image in
                            image.resizable().scaledToFill()
                        } placeholder: {
                            SabqTheme.surfaceMuted
                        }
                        .frame(maxWidth: .infinity)
                        .frame(height: 200)
                        .clipShape(RoundedRectangle(cornerRadius: SabqRadius.small))
                    }
                    ForEach(Array(EditorialText.paragraphs(fromHTML: content.content).enumerated()), id: \.offset) { _, paragraph in
                        Text(paragraph)
                            .sabqText(SabqType.excerpt)
                            .foregroundStyle(SabqTheme.textPrimary)
                    }
                } else if let loadError {
                    Button(loadError + " · أعد المحاولة") { Task { await load() } }
                        .foregroundStyle(SabqTheme.warning)
                } else {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 120)
                }
            }
            .padding(SabqLayout.pageMargin)
            .padding(.bottom, 120)
        }
        .background(SabqTheme.background)
        .safeAreaInset(edge: .bottom) { actionBar }
        .sabqRTL()
        .navigationTitle("مقال رأي")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("إغلاق") { dismiss() } }
        }
        .task { await load() }
        .confirmationDialog("نشر المقال الآن؟", isPresented: $confirmPublish, titleVisibility: .visible) {
            Button("انشر الآن") { Task { await run { try await EditorialAPI.publishOpinion(id: item.id) } } }
            Button("إلغاء", role: .cancel) {}
        }
        .sheet(isPresented: $showCustomTime) {
            NavigationStack {
                Form {
                    DatePicker("موعد النشر", selection: $customAt, in: Date().addingTimeInterval(300)...)
                        .datePickerStyle(.graphical)
                }
                .navigationTitle("جدولة في وقت آخر")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { showCustomTime = false } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("جدول") {
                            showCustomTime = false
                            let at = customAt
                            Task { await run { try await EditorialAPI.scheduleOpinion(id: item.id, at: at) } }
                        }
                    }
                }
                .sabqRTL()
            }
            .presentationDetents([.large])
        }
        .alert("أعده للكاتب", isPresented: $showReturn) {
            TextField("ملاحظتك للكاتب", text: $returnNote)
            Button("أعده") {
                let note = returnNote
                Task { await run { try await EditorialAPI.returnOpinion(id: item.id, note: note) } }
            }
            .disabled(returnNote.trimmingCharacters(in: .whitespacesAndNewlines).count < 3)
            Button("إلغاء", role: .cancel) {}
        } message: {
            Text("تصل الملاحظة للكاتب، ويعدّل ثم يعيد الإرسال.")
        }
    }

    @ViewBuilder
    private var actionBar: some View {
        if content != nil {
            VStack(spacing: SabqLayout.space8) {
                if let actionError {
                    Text(actionError)
                        .sabqText(SabqType.meta)
                        .foregroundStyle(SabqTheme.warning)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                if busy {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 44)
                } else {
                    HStack(spacing: SabqLayout.space8) {
                        if caps.schedule {
                            Button(item.slotAt != nil ? "جدول في موعد الكاتب" : "جدول") {
                                if item.slotAt != nil {
                                    Task { await run { try await EditorialAPI.scheduleOpinion(id: item.id, at: nil) } }
                                } else {
                                    showCustomTime = true
                                }
                            }
                            .buttonStyle(.borderedProminent)
                            .frame(minHeight: 44)
                        }
                        Menu {
                            if caps.schedule && item.slotAt != nil {
                                Button("جدول في وقت آخر") { showCustomTime = true }
                            }
                            if caps.publish {
                                Button("انشر الآن") { confirmPublish = true }
                            }
                            if caps.returnToWriter {
                                Button("أعده للكاتب") { returnNote = ""; showReturn = true }
                            }
                        } label: {
                            Label("قرار آخر", systemImage: "ellipsis.circle")
                                .frame(minHeight: 44)
                        }
                    }
                    .font(SabqFonts.app(size: 15, weight: .semibold))
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .padding(.horizontal, SabqLayout.pageMargin)
            .padding(.vertical, SabqLayout.space8)
            .background(SabqTheme.surface)
        }
    }

    private func load() async {
        do {
            content = try await EditorialAPI.opinionContent(id: item.id)
            loadError = nil
        } catch {
            loadError = error.localizedDescription
        }
    }

    private func run(_ action: @escaping () async throws -> Void) async {
        busy = true
        actionError = nil
        defer { busy = false }
        do {
            try await action()
            dismiss()
        } catch {
            actionError = error.localizedDescription
        }
    }
}
