import SabqDeskDesign
import SabqDeskKit
import SwiftUI

// «الأخبار» (approved mockup 2026-12-07, screens 9–10): every agency story,
// newest first, grouped by Riyadh day, with status / agency / period filters,
// title search and paging. The same list opens from an agency file, fixed on
// that agency.

/// The tab: its own navigation stack around the list.
struct NewsView: View {
    @Binding var path: NavigationPath
    var body: some View {
        NavigationStack(path: $path) {
            NewsList(fixedAgency: nil)
                .navigationDestination(for: QueueRoute.self) { route in
                    switch route {
                    case .article(let id): ArticleReviewView(articleID: id)
                    case .tweet(let id): TweetReviewView(postID: id)
                    }
                }
                .toolbar(.hidden, for: .navigationBar)
        }
    }
}

struct NewsAgency: Hashable {
    let id: String
    let name: String
}

struct NewsList: View {
    @Environment(PublishersModel.self) private var model
    /// Set when opened from an agency file: no agency menu, a navigation title.
    let fixedAgency: NewsAgency?

    @State private var items: [StaffPublisherNewsItem] = []
    @State private var total: Int?
    @State private var nextCursor: String?
    @State private var loaded = false
    @State private var displayedKey: Key?
    @State private var requestID = UUID()
    @State private var loadingMore = false
    @State private var error: String?

    @State private var query = ""
    @State private var filter: StaffPublisherNewsFilter = .all
    @State private var period: StaffPublisherNewsPeriod = .all
    @State private var agency: NewsAgency?
    @State private var agencies: [StaffPublisherAgency] = []

    private var selectedAgency: NewsAgency? { fixedAgency ?? agency }

    /// Changing any of these reloads from the first page.
    private struct Key: Equatable {
        let query: String
        let filter: StaffPublisherNewsFilter
        let period: StaffPublisherNewsPeriod
        let agencyID: String?
        let version: Int
    }

    private var key: Key {
        Key(query: query.trimmingCharacters(in: .whitespaces), filter: filter, period: period,
            agencyID: selectedAgency?.id, version: model.dataVersion)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DeskLayout.space12) {
                if fixedAgency == nil {
                    PubHeader(title: "الأخبار", subtitle: "كل ما نشرته الوكالات أو أرسلته، من الأحدث")
                }
                searchField
                chips
                filterRow
                list
            }
            .padding(.horizontal, DeskLayout.pageMargin)
            .padding(.top, DeskLayout.space8)
            .padding(.bottom, 16)
        }
        .background(DeskTheme.background)
        .refreshable { await reload() }
        .modifier(FixedAgencyTitle(name: fixedAgency?.name))
        .task(id: key) {
            // Let typing settle before searching; other changes load at once.
            if !key.query.isEmpty { try? await Task.sleep(for: .milliseconds(350)) }
            guard !Task.isCancelled else { return }
            await reload()
        }
        .task {
            guard fixedAgency == nil, agencies.isEmpty else { return }
            agencies = (try? await model.client.publisherAgencies()) ?? []
        }
    }

    // MARK: Controls

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(DeskTheme.textTertiary)
            TextField("ابحث في العناوين", text: $query)
                .autocorrectionDisabled()
                .submitLabel(.search)
            if !query.isEmpty {
                Button { query = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(DeskTheme.textTertiary)
                }
                .accessibilityLabel("مسح البحث")
            }
        }
        .font(DeskFonts.app(size: 16))
        .padding(.horizontal, 14)
        .frame(minHeight: 44)
        .background(DeskTheme.chipGrey, in: Capsule())
    }

    private var chips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(StaffPublisherNewsFilter.allCases, id: \.self) { item in
                    FilterChip(title: Self.title(item), selected: filter == item) { filter = item }
                }
            }
        }
    }

    private var filterRow: some View {
        HStack(spacing: 8) {
            if fixedAgency == nil {
                Menu {
                    Button("كل الوكالات") { agency = nil }
                    ForEach(agencies, id: \.id) { item in
                        Button(item.agencyName) { agency = NewsAgency(id: item.id, name: item.agencyName) }
                    }
                } label: {
                    SoftMenuChip(title: agency?.name ?? "كل الوكالات", active: agency != nil)
                }
            }
            Menu {
                ForEach(StaffPublisherNewsPeriod.allCases, id: \.self) { item in
                    Button(Self.title(item)) { period = item }
                }
            } label: {
                SoftMenuChip(title: Self.title(period), active: period != .all)
            }
            Spacer(minLength: 4)
            if displayedKey == key, let total {
                (Text(verbatim: total.formatted(.number.locale(Locale(identifier: "en_US"))))
                    .monospacedDigit()
                 + Text(" خبر"))
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .lineLimit(1)
            }
        }
    }

    // MARK: List

    @ViewBuilder
    private var list: some View {
        if !loaded || displayedKey != key {
            if displayedKey == key, let error {
                PubEmptyState(title: "تعذر التحميل", message: error) { Task { await reload() } }
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
            }
        } else if items.isEmpty {
            PubEmptyState(title: "لا توجد أخبار هنا",
                          message: key.query.isEmpty ? "جرّب حالة أو فترة أخرى." : "جرّب كلمة أخرى.")
        } else {
            LazyVStack(alignment: .leading, spacing: 10) {
                ForEach(groups, id: \.title) { group in
                    Text(group.title)
                        .deskText(DeskType.metaEmphasis)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .padding(.top, 6)
                        .accessibilityAddTraits(.isHeader)
                    ForEach(group.items) { item in
                        NavigationLink(value: QueueRoute.article(item.id)) {
                            NewsCard(item: item, showAgency: fixedAgency == nil)
                        }
                        .buttonStyle(.plain)
                        .onAppear { if item.id == items.last?.id { Task { await loadMore() } } }
                    }
                }
                if loadingMore {
                    ProgressView().frame(maxWidth: .infinity).padding(.vertical, 12)
                } else if let error, nextCursor != nil {
                    Button("تعذر تحميل المزيد، أعد المحاولة") { Task { await loadMore() } }
                        .buttonStyle(PillButtonStyle(kind: .soft))
                        .frame(maxWidth: .infinity)
                        .accessibilityHint(error)
                }
            }
        }
    }

    private struct DayGroup {
        let title: String
        let items: [StaffPublisherNewsItem]
    }

    /// اليوم / أمس / «5 ديسمبر» (Riyadh days), in the server's order.
    private var groups: [DayGroup] {
        var result: [DayGroup] = []
        for item in items {
            let title = Self.dayTitle(item.at)
            if let last = result.last, last.title == title {
                result[result.count - 1] = DayGroup(title: title, items: last.items + [item])
            } else {
                result.append(DayGroup(title: title, items: [item]))
            }
        }
        return result
    }

    static func dayTitle(_ date: Date, now: Date = Date()) -> String {
        let calendar = RiyadhTime.calendar
        if calendar.isDate(date, inSameDayAs: now) { return "اليوم" }
        if let yesterday = calendar.date(byAdding: .day, value: -1, to: now),
           calendar.isDate(date, inSameDayAs: yesterday) { return "أمس" }
        let formatter = DateFormatter()
        formatter.locale = RiyadhTime.locale
        formatter.timeZone = RiyadhTime.timeZone
        formatter.calendar = Calendar(identifier: .gregorian)
        let sameYear = calendar.component(.year, from: date) == calendar.component(.year, from: now)
        formatter.dateFormat = sameYear ? "d MMMM" : "d MMMM yyyy"
        return formatter.string(from: date)
    }

    static func title(_ filter: StaffPublisherNewsFilter) -> String {
        switch filter {
        case .all: return "الكل"
        case .published: return "نُشر"
        case .scheduled: return "مجدول"
        case .pending: return "بانتظارك"
        case .returned: return "أُعيد"
        case .deleted: return "محذوف"
        }
    }

    static func title(_ period: StaffPublisherNewsPeriod) -> String {
        switch period {
        case .all: return "كل الفترات"
        case .today: return "اليوم"
        case .week: return "آخر 7 أيام"
        case .month: return "آخر 30 يومًا"
        }
    }

    // MARK: Loading

    private func reload() async {
        let current = key
        let attempt = UUID()
        requestID = attempt
        loadingMore = false
        loaded = false
        error = nil
        nextCursor = nil
        total = nil
        displayedKey = current
        do {
            let page = try await model.client.publisherNews(filter: current.filter, period: current.period,
                                                            publisherID: current.agencyID, search: current.query)
            guard current == key, requestID == attempt, !Task.isCancelled else { return }
            items = page.items
            total = page.total
            nextCursor = page.nextCursor
            error = nil
            loaded = true
        } catch is CancellationError {
            return
        } catch {
            guard current == key, requestID == attempt, !Task.isCancelled else { return }
            items = []
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }

    private func loadMore() async {
        guard displayedKey == key, loaded, let cursor = nextCursor, !loadingMore else { return }
        let current = key
        let attempt = requestID
        loadingMore = true
        defer { if requestID == attempt { loadingMore = false } }
        do {
            let page = try await model.client.publisherNews(filter: current.filter, period: current.period,
                                                            publisherID: current.agencyID, search: current.query,
                                                            cursor: cursor)
            guard current == key, requestID == attempt, !Task.isCancelled else { return }
            let known = Set(items.map(\.id))
            items += page.items.filter { !known.contains($0.id) }
            nextCursor = page.nextCursor
            error = nil
        } catch {
            guard current == key, requestID == attempt, !Task.isCancelled else { return }
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }
}

/// Inline title + back button only when pushed from an agency file.
private struct FixedAgencyTitle: ViewModifier {
    let name: String?

    func body(content: Content) -> some View {
        if let name {
            content
                .navigationTitle(name)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar(.visible, for: .navigationBar)
        } else {
            content
        }
    }
}

/// «كل الوكالات ▾» / «كل الفترات ▾».
private struct SoftMenuChip: View {
    let title: String
    let active: Bool

    var body: some View {
        HStack(spacing: 4) {
            Text(title).lineLimit(1)
            Image(systemName: "chevron.down").font(.system(size: 10, weight: .bold))
        }
        .font(DeskFonts.app(size: 13, weight: .semibold))
        .foregroundStyle(active ? DeskTheme.link : DeskTheme.textPrimary)
        .padding(.horizontal, 12)
        .frame(minHeight: 32)
        .background(active ? DeskTheme.softBlue : DeskTheme.surface, in: Capsule())
        .overlay(Capsule().stroke(DeskTheme.hairline, lineWidth: active ? 0 : 1))
        .contentShape(Capsule())
    }
}

/// One story: small logo + agency + time, title, then status and views.
private struct NewsCard: View {
    let item: StaffPublisherNewsItem
    let showAgency: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 8) {
                if showAgency {
                    AgencyAvatar(name: item.agencyName, logoURL: item.agencyLogoUrl, size: 22)
                    Text(item.agencyName)
                        .deskText(DeskType.tag)
                        .foregroundStyle(DeskTheme.textPrimary)
                        .lineLimit(1)
                }
                Spacer(minLength: 6)
                Text(verbatim: PubDate.time(item.at))
                    .font(DeskFonts.app(size: 11.5, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(DeskTheme.textTertiary)
                    .environment(\.layoutDirection, .leftToRight)
                    .fixedSize()
            }
            Text(item.title)
                .deskText(DeskType.rowTitle)
                .fontWeight(.semibold)
                .foregroundStyle(DeskTheme.textPrimary)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 8) {
                PubTag(text: statusText, tone: tone)
                if item.views > 0 {
                    Label(compact(item.views), systemImage: "eye")
                        .deskText(DeskType.timestamp)
                        .monospacedDigit()
                        .foregroundStyle(DeskTheme.textTertiary)
                }
                Spacer(minLength: 6)
                if let who = item.enteredBy, !who.isEmpty {
                    EnteredByLabel(name: who)
                }
            }
            .padding(.top, 2)
        }
        .padding(12)
        .background(
            RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous)
                .fill(DeskTheme.surface)
                .shadow(color: DeskTheme.textPrimary.opacity(0.06), radius: 5, y: 3)
        )
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(item.agencyName)، \(item.title)، \(statusText)، \(PubDate.time(item.at))"
                            + (item.enteredBy.map { "، أدخله \($0)" } ?? ""))
    }

    /// «مجدول 6:00 PM» for scheduled stories; the server's label otherwise.
    private var statusText: String {
        item.bucket == "scheduled" ? "\(item.statusLabel) \(PubDate.time(item.at))" : item.statusLabel
    }

    private var tone: DeskTone {
        switch item.tone {
        case "success": return .success
        case "info": return .info
        case "warning": return .warning
        case "danger": return .danger
        default: return .neutral
        }
    }

    private func compact(_ value: Int) -> String {
        if value >= 1_000_000 { return String(format: "%.1fM", Double(value) / 1_000_000) }
        if value >= 1000 { return String(format: "%.1fK", Double(value) / 1000) }
        return "\(value)"
    }
}
