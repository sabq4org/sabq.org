import SwiftUI

// أدوات المدير في لوحة المحرر (المرحلة ٥ من لوحات الأدوار، 12-07):
// «أخبار محجوزة» (كلمة محظورة) و«المنشور» مع عاجل / مميز / إخفاء من الرئيسية.
// المصدر: /api/v1/editorial/holds و /api/v1/editorial/published.

/// «أخبار محجوزة»: يظهر فقط حين يوجد خبر محجوز. يقرر فيه من يملك الاعتماد؛
/// غيره يرى الخبر وسببه فقط.
struct PublishHoldsSection: View {
    var reloadKey: String = ""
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
