import SwiftUI

// أدوات المدير في لوحة المحرر (المرحلة ٥ من لوحات الأدوار، 12-07):
// «أخبار محجوزة» (كلمة محظورة) و«المنشور» مع عاجل / مميز / إخفاء من الرئيسية.
// المصدر: /api/v1/editorial/holds و /api/v1/editorial/published.

/// «أخبار محجوزة»: يظهر فقط حين يوجد خبر محجوز. يقرر فيه من يملك الاعتماد؛
/// غيره يرى الخبر وسببه فقط.
struct PublishHoldsSection: View {
    var reloadKey: String = ""
    /// في شاشة «أخبار محجوزة» المستقلة تظهر حالة الفراغ بدل الاختفاء.
    var showsEmpty: Bool = false
    @State private var board: EditorialHoldsBoard?
    @State private var busyId: String?
    @State private var actionError: String?
    @State private var returning: EditorialPublishHold?
    @State private var returnNote = ""
    @State private var confirmDelete: EditorialPublishHold?

    var body: some View {
        Group {
            if let board, !board.pending.isEmpty {
                VStack(alignment: .leading, spacing: SabqLayout.space8) {
                    HStack {
                        Text("أخبار محجوزة")
                            .sabqText(SabqType.leadTitle)
                            .foregroundStyle(SabqTheme.textPrimary)
                        Text("\(board.pending.count)")
                            .sabqText(SabqType.tag)
                            .foregroundStyle(SabqTheme.warning)
                    }
                    Text(board.canApprove
                         ? "طُلب نشرها وفيها كلمة محظورة، فتنتظر قرارك."
                         : "طُلب نشرها وفيها كلمة محظورة، وتنتظر قرار رئيس التحرير.")
                        .sabqText(SabqType.meta)
                        .foregroundStyle(SabqTheme.textSecondary)
                    if let actionError {
                        Text(actionError)
                            .sabqText(SabqType.meta)
                            .foregroundStyle(SabqTheme.warning)
                    }
                    VStack(spacing: 0) {
                        ForEach(board.pending) { hold in
                            if hold.id != board.pending.first?.id {
                                Divider().overlay(SabqTheme.separator)
                            }
                            row(hold, canApprove: board.canApprove)
                        }
                    }
                }
                .editorialGroup()
            } else if showsEmpty, board != nil {
                VStack(spacing: SabqLayout.space8) {
                    Image(systemName: "checkmark.seal")
                        .font(.system(size: 28, weight: .regular))
                        .foregroundStyle(SabqTheme.primary)
                    Text("لا أخبار محجوزة الآن")
                        .sabqText(SabqType.leadTitle)
                        .foregroundStyle(SabqTheme.textPrimary)
                    Text("أي خبر يُطلب نشره وفيه كلمة محظورة يظهر هنا لقرارك.")
                        .sabqText(SabqType.meta)
                        .foregroundStyle(SabqTheme.textSecondary)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 40)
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

    private func row(_ hold: EditorialPublishHold, canApprove: Bool) -> some View {
        VStack(alignment: .leading, spacing: SabqLayout.space4) {
            Text(hold.articleTitle?.isEmpty == false ? hold.articleTitle! : "خبر بلا عنوان")
                .sabqText(SabqType.rowTitle)
                .foregroundStyle(SabqTheme.textPrimary)
                .lineLimit(3)
            Text("الكلمة: " + hold.words.joined(separator: "، "))
                .sabqText(SabqType.metaEmphasis)
                .foregroundStyle(SabqTheme.warning)
            Text([hold.actorName ?? hold.actorLabel,
                  hold.wantsSchedule ? "طلب جدولته " + EditorialText.dayTime(hold.requestedScheduledAt) : "طلب نشره",
                  EditorialText.relative(hold.createdAt)]
                .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                .sabqText(SabqType.meta)
                .foregroundStyle(SabqTheme.textSecondary)
            if canApprove {
                if busyId == hold.id {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 44)
                } else if hold.canDecideHere {
                    HStack(spacing: SabqLayout.space8) {
                        Button(hold.wantsSchedule ? "اعتمد الموعد" : "انشر الآن") {
                            Task { await decide(hold, hold.wantsSchedule ? .schedule : .publish) }
                        }
                        .buttonStyle(.borderedProminent)
                        Menu {
                            if hold.wantsSchedule {
                                Button("انشر الآن") { Task { await decide(hold, .publish) } }
                            }
                            Button("أعده للمحرر") { returnNote = ""; returning = hold }
                            Button("احذف الخبر", role: .destructive) { confirmDelete = hold }
                        } label: {
                            Label("قرار آخر", systemImage: "ellipsis.circle")
                                .frame(minHeight: 44)
                        }
                    }
                    .font(SabqFonts.app(size: 15, weight: .semibold))
                } else {
                    HStack {
                        Text(hold.isOpinion == true ? "مقال رأي: انشره من المحرر على الويب." : "افتحه في المحرر على الويب لتقرر فيه.")
                            .sabqText(SabqType.meta)
                            .foregroundStyle(SabqTheme.textSecondary)
                        Spacer()
                        Button("أعده") { returnNote = ""; returning = hold }
                            .frame(minHeight: 44)
                    }
                }
            }
        }
        .padding(.vertical, SabqLayout.space8)
    }

    private func load() async {
        do {
            board = try await EditorialAPI.holds()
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

/// «المنشور»: آخر ٤٨ ساعة، مع مفاتيح المدير لكل خبر حسب صلاحيته.
struct PublishedNewsSection: View {
    var reloadKey: String = ""
    @State private var board: EditorialPublishedBoard?
    @State private var items: [EditorialPublishedItem] = []
    @State private var expanded = false
    @State private var busyId: String?
    @State private var actionError: String?
    @State private var loadError: String?

    private let collapsedCount = 6

    var body: some View {
        VStack(alignment: .leading, spacing: SabqLayout.space8) {
            Text("المنشور خلال ٤٨ ساعة")
                .sabqText(SabqType.leadTitle)
                .foregroundStyle(SabqTheme.textPrimary)
            if let loadError, board == nil {
                Button(loadError + " · أعد المحاولة") { Task { await load() } }
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.warning)
            } else if board == nil {
                ProgressView().frame(maxWidth: .infinity, minHeight: 44)
            } else if items.isEmpty {
                Text("لا أخبار منشورة في آخر ٤٨ ساعة.")
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.textSecondary)
            } else {
                if let actionError {
                    Text(actionError)
                        .sabqText(SabqType.meta)
                        .foregroundStyle(SabqTheme.warning)
                }
                let visible = expanded ? items : Array(items.prefix(collapsedCount))
                VStack(spacing: 0) {
                    ForEach(visible) { item in
                        if item.id != visible.first?.id {
                            Divider().overlay(SabqTheme.separator)
                        }
                        row(item)
                    }
                }
                if items.count > collapsedCount {
                    Button(expanded ? "أقل" : "عرض الكل (\(items.count))") {
                        withAnimation(.easeOut(duration: 0.2)) { expanded.toggle() }
                    }
                    .sabqText(SabqType.button)
                    .foregroundStyle(SabqTheme.primary)
                    .frame(minHeight: 44)
                }
            }
        }
        .editorialGroup()
        .task(id: reloadKey) { await load() }
    }

    private func row(_ item: EditorialPublishedItem) -> some View {
        let actions = board?.actions ?? []
        return HStack(alignment: .top, spacing: SabqLayout.space8) {
            VStack(alignment: .leading, spacing: SabqLayout.space4) {
                HStack(spacing: SabqLayout.space4) {
                    if item.isBreaking { badge("عاجل", SabqTheme.breaking) }
                    if item.isFeatured { badge("مميز", SabqTheme.primary) }
                    if item.hideFromHomepage { badge("مخفي من الرئيسية", SabqTheme.textSecondary) }
                }
                Text(item.title)
                    .sabqText(SabqType.rowTitle)
                    .foregroundStyle(SabqTheme.textPrimary)
                    .lineLimit(3)
                Text([EditorialText.relative(item.publishedAt), item.categoryName, item.byline]
                    .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.textSecondary)
            }
            Spacer(minLength: 0)
            if busyId == item.id {
                ProgressView().frame(width: 44, height: 44)
            } else if !actions.isEmpty {
                Menu {
                    if actions.contains(.toggleBreaking) {
                        Button(item.isBreaking ? "ألغِ العاجل" : "اجعله العاجل") { Task { await toggle(item, .toggleBreaking) } }
                    }
                    if actions.contains(.toggleFeatured) {
                        Button(item.isFeatured ? "ألغِ التمييز" : "ميّزه") { Task { await toggle(item, .toggleFeatured) } }
                    }
                    if actions.contains(.toggleHidden) {
                        Button(item.hideFromHomepage ? "أظهره في الرئيسية" : "أخفه من الرئيسية") { Task { await toggle(item, .toggleHidden) } }
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .font(SabqFonts.app(size: 20, weight: .regular))
                        .foregroundStyle(SabqTheme.primary)
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel("إجراءات الخبر")
            }
        }
        .padding(.vertical, SabqLayout.space8)
    }

    private func badge(_ text: String, _ color: Color) -> some View {
        Text(text)
            .sabqText(SabqType.tag)
            .foregroundStyle(color)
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

/// «مقالات رأي بانتظارك»: نفس تبويب «الرأي» في «مكتب سبق»، لما ينتظر التحرير فقط.
struct OpinionPendingSection: View {
    let caps: EditorialOpinionCaps
    var reloadKey: String = ""
    @State private var items: [EditorialOpinionPending]?
    @State private var selected: EditorialOpinionPending?

    var body: some View {
        Group {
            if let items, !items.isEmpty {
                VStack(alignment: .leading, spacing: SabqLayout.space8) {
                    HStack {
                        Text("مقالات رأي بانتظارك")
                            .sabqText(SabqType.leadTitle)
                            .foregroundStyle(SabqTheme.textPrimary)
                        Text("\(items.count)")
                            .sabqText(SabqType.tag)
                            .foregroundStyle(SabqTheme.primary)
                    }
                    VStack(spacing: 0) {
                        ForEach(items) { item in
                            if item.id != items.first?.id {
                                Divider().overlay(SabqTheme.separator)
                            }
                            Button { selected = item } label: { row(item) }
                                .buttonStyle(.plain)
                        }
                    }
                }
                .editorialGroup()
            }
        }
        .task(id: reloadKey) { await load() }
        .sheet(item: $selected, onDismiss: { Task { await load() } }) { item in
            NavigationStack { OpinionReviewView(item: item, caps: caps) }
        }
    }

    private func row(_ item: EditorialOpinionPending) -> some View {
        HStack(alignment: .top, spacing: SabqLayout.space8) {
            VStack(alignment: .leading, spacing: SabqLayout.space4) {
                Text(item.isApproved ? "معتمد، لم يُجدول" : "مسودة جديدة")
                    .sabqText(SabqType.tag)
                    .foregroundStyle(item.isApproved ? SabqTheme.success : SabqTheme.primary)
                Text(item.article.title)
                    .sabqText(SabqType.rowTitle)
                    .foregroundStyle(SabqTheme.textPrimary)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                Text([item.writer.name,
                      item.slotAt.map { "موعده " + EditorialText.dayTime($0) },
                      EditorialText.relative(item.article.submittedAt)]
                    .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.textSecondary)
            }
            Spacer(minLength: 0)
            Image(systemName: "chevron.left")
                .font(SabqFonts.app(size: 13, weight: .semibold))
                .foregroundStyle(SabqTheme.textTertiary)
                .padding(.top, SabqLayout.space8)
        }
        .padding(.vertical, SabqLayout.space8)
        .contentShape(Rectangle())
    }

    private func load() async {
        guard caps.view else { items = []; return }
        if let fresh = try? await EditorialAPI.opinionPending() { items = fresh }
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
