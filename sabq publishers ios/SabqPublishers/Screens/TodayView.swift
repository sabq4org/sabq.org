import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «اليوم»: everything waiting for Sabq, oldest first, then «حُسم اليوم» —
/// what agencies published or Sabq decided today (owner, 2026-12-06).
struct TodayView: View {
    @Binding var path: NavigationPath
    @Environment(PublishersModel.self) private var model

    private enum Filter: Hashable { case all, overdue, articles, tweets, requests, published }

    @State private var home: StaffPublishersHome?
    @State private var error: String?
    @State private var filter: Filter = .all
    @State private var confirming: StaffPublisherQueueItem?
    @State private var busyID: String?
    @State private var highlightedID: String?
    @State private var refreshedAt: Date?
    @State private var moreCursor: String?
    @State private var paging = false
    @State private var pageFailure: String?
    @State private var generation = UUID()
    @State private var clock = Date()

    var body: some View {
        NavigationStack(path: $path) {
            ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space12) {
                    HStack(alignment: .bottom) {
                        PubHeader(title: "اليوم", subtitle: greeting)
                        if let refreshedAt {
                            Text("آخر تحديث " + "\u{2066}" + PubDate.time(refreshedAt) + "\u{2069}")
                                .deskText(DeskType.timestamp)
                                .foregroundStyle(DeskTheme.textSecondary)
                                .fixedSize(horizontal: true, vertical: false)
                        }
                    }
                    if let home {
                        if let error {
                            Button { Task { await load() } } label: {
                                PubErrorLine(message: "تعذر التحديث. البيانات سابقة. اضغط للمحاولة. " + error)
                            }
                        }
                        hero(home)
                        brief(home)
                        filters(home)
                        queue(home)
                        decided(home)
                    } else if let error {
                        PubEmptyState(title: "تعذر التحميل", message: error) { Task { await load() } }
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
                    }
                }
                .padding(.horizontal, DeskLayout.pageMargin)
                .padding(.top, DeskLayout.space8)
                .padding(.bottom, 16)
            }
            .background(DeskTheme.background)
            .refreshable { await load() }
            .onChange(of: home) { _, _ in reveal(proxy) }
            .onChange(of: model.focusDecidedID) { _, _ in reveal(proxy) }
            }
            .navigationDestination(for: QueueRoute.self) { route in
                switch route {
                case .article(let id): ArticleReviewView(articleID: id)
                case .tweet(let id): TweetReviewView(postID: id)
                }
            }
            .toolbar(.hidden, for: .navigationBar)
        }
        .task(id: model.dataVersion) { await load() }
        .task {
            while !Task.isCancelled {
                clock = Date()
                do { try await Task.sleep(for: .seconds(60)) } catch { return }
            }
        }
        .confirmationDialog("اعتماد الخبر", isPresented: confirmBinding, titleVisibility: .visible,
                            presenting: confirming) { item in
            Button("اعتمد وانشر") { approve(item) }
            Button("إلغاء", role: .cancel) {}
        } message: { item in
            Text([item.title, item.impact].compactMap { $0 }.joined(separator: "\n"))
        }
    }

    private var greeting: String? {
        guard let name = model.me?.firstName ?? model.me?.name else { return nil }
        return PublisherBrief.greeting(at: clock) + " يا " + name
    }

    // MARK: - Hero

    private func hero(_ home: StaffPublishersHome) -> some View {
        VStack(alignment: .leading, spacing: DeskLayout.space12) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(verbatim: "\(home.summary.waiting)")
                    .font(DeskFonts.app(size: 52, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(DeskTheme.textPrimary)
                Text(home.summary.waiting == 0 ? "لا شيء ينتظرك" : "ينتظر قرار سبق")
                    .deskText(DeskType.rowTitle)
                    .foregroundStyle(DeskTheme.textSecondary)
                Spacer()
                Image("Mascot")
                    .resizable()
                    .scaledToFit()
                    .frame(height: 74)
                    .accessibilityHidden(true)
            }
            if let oldest = home.summary.oldestWaitingSince {
                HStack(spacing: 6) {
                    Text("أقدم عنصر ينتظر منذ")
                    WaitChip(since: oldest)
                }
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
            }
            HStack(spacing: 8) {
                stat("أخبار", home.summary.articles, .articles)
                stat("تغريدات", home.summary.tweets, .tweets)
                stat("طلبات", home.summary.requests + home.summary.applications, .requests)
                if let published = home.summary.publishedToday {
                    stat("نُشر اليوم", published, .published)
                }
            }
            if home.attention.needsAttention > 0 {
                Button {
                    model.destination = .attention
                } label: {
                    HStack {
                        Image(systemName: "exclamationmark.triangle.fill")
                            .foregroundStyle(DeskTheme.warning)
                        Text("\(home.attention.needsAttention) من \(home.attention.agencies) وكالة تحتاج انتباهًا (رصيد أو باقة)")
                            .multilineTextAlignment(.leading)
                        Spacer()
                        Image(systemName: "chevron.left")
                    }
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .padding(12)
                    .background(DeskTheme.surface.opacity(0.75), in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
            }
        }
        .padding(DeskLayout.space16)
        .background(
            LinearGradient(colors: [DeskTheme.heroStart, PubColor.lavender],
                           startPoint: .topTrailing, endPoint: .bottomLeading),
            in: RoundedRectangle(cornerRadius: DeskRadius.large, style: .continuous))
    }

    private func stat(_ title: String, _ value: Int, _ selection: Filter) -> some View {
        Button { filter = selection } label: {
        VStack(spacing: 2) {
            Text(verbatim: "\(value)")
                .font(DeskFonts.app(size: 20, weight: .bold))
                .monospacedDigit()
            Text(title).deskText(DeskType.timestamp)
        }
        .foregroundStyle(DeskTheme.textPrimary)
        .frame(maxWidth: .infinity, minHeight: 54)
        .background(filter == selection ? DeskTheme.softBlue : DeskTheme.surface.opacity(0.75),
                    in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(DeskTheme.link, lineWidth: filter == selection ? 1 : 0))
        .accessibilityElement(children: .combine)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(filter == selection ? .isSelected : [])
    }

    private func brief(_ home: StaffPublishersHome) -> some View {
        Button {
            switch PublisherBrief.priority(home, now: clock) {
            case .overdue: filter = .overdue
            case .renewal:
                if let item = home.queue.first(where: { $0.kind == .renewalAccepted }) {
                    model.destination = .request(item.entityId)
                }
            case .agencies: model.destination = .attention
            case .queue, .clear: filter = .all
            }
        } label: {
            VStack(alignment: .leading, spacing: 3) {
                Label("موجز اليوم", systemImage: "sparkles").deskText(DeskType.metaEmphasis)
                    .foregroundStyle(DeskTheme.link)
                Text(PublisherBrief.recommendation(home, now: clock))
                    .deskText(DeskType.meta).foregroundStyle(DeskTheme.textPrimary)
                    .multilineTextAlignment(.leading)
            }
            .frame(maxWidth: .infinity, alignment: .leading).padding(12)
            .background(DeskTheme.softBlue, in: RoundedRectangle(cornerRadius: 14))
        }.buttonStyle(.plain)
    }

    // MARK: - Queue

    private func filters(_ home: StaffPublishersHome) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                FilterChip(title: "الكل", count: home.summary.waiting, selected: filter == .all) { filter = .all }
                let late = home.queue.filter { PublisherWait.level(since: $0.waitingSince, now: clock) == .late }.count
                if late > 0 || filter == .overdue {
                    FilterChip(title: "متأخر", count: moreCursor == nil ? late : nil, selected: filter == .overdue) { filter = .overdue }
                }
                FilterChip(title: "أخبار", count: home.summary.articles, selected: filter == .articles) { filter = .articles }
                FilterChip(title: "تغريدات", count: home.summary.tweets, selected: filter == .tweets) { filter = .tweets }
                FilterChip(title: "طلبات", count: home.summary.requests + home.summary.applications,
                           selected: filter == .requests) { filter = .requests }
            }
        }
    }

    private func items(_ home: StaffPublishersHome) -> [StaffPublisherQueueItem] {
        home.queue.filter { item in
            switch filter {
            case .all: return true
            case .published: return false
            case .overdue: return PublisherWait.level(since: item.waitingSince, now: clock) == .late
            case .articles: return item.kind == .article
            case .tweets: return item.kind == .tweet
            case .requests: return [.request, .renewalAccepted, .application].contains(item.kind)
            }
        }
    }

    private func decidedItems(_ home: StaffPublishersHome) -> [StaffPublisherDecidedItem] {
        let all = home.decided ?? []
        switch filter {
        case .all: return all
        case .published: return all.filter { $0.outcome == "published" || $0.outcome == "approved" }
        case .overdue: return []
        case .articles: return all.filter { $0.kind == "article" }
        case .tweets: return all.filter { $0.kind == "tweet" }
        case .requests: return []
        }
    }

    private func sectionTitle(_ title: String, _ note: String) -> some View {
        HStack {
            Text(title)
                .deskText(DeskType.rowTitle)
                .fontWeight(.bold)
                .foregroundStyle(DeskTheme.textPrimary)
            Spacer()
            Text(verbatim: note)
                .deskText(DeskType.meta)
                .monospacedDigit()
                .foregroundStyle(DeskTheme.textSecondary)
        }
        .padding(.horizontal, 2)
        .padding(.top, DeskLayout.space4)
    }

    @ViewBuilder
    private func queue(_ home: StaffPublishersHome) -> some View {
        let list = items(home)
        if filter != .published && filter != .all {
            sectionTitle("ينتظرك", "الأقدم أولًا")
        }
        if list.isEmpty && filter != .published && moreCursor == nil && pageFailure == nil {
            PubEmptyState(title: "لا عناصر هنا", message: "لا توجد مهام تنتظر ضمن هذا الاختيار.")
        } else {
            LazyVStack(spacing: DeskLayout.cardGap) {
                ForEach(list) { item in
                    QueueCard(item: item,
                              canDecide: model.canDecide && error == nil,
                              isBusy: busyID == item.id,
                              approve: { confirming = item },
                              openRequests: {
                                  model.destination = PublisherDestination(kind: item.kind.rawValue, entityID: item.entityId)
                              })
                }
            }
        }
        if filter != .published {
            if let pageFailure { PubErrorLine(message: pageFailure) }
            if moreCursor != nil || pageFailure != nil {
                Button(paging ? "جارٍ التحميل…" : (pageFailure == nil ? "عرض المزيد" : "إعادة المحاولة")) {
                    Task { await loadMore() }
                }
                .buttonStyle(PillButtonStyle(kind: .soft))
                .disabled(paging)
            }
        }
    }

    @ViewBuilder
    private func decided(_ home: StaffPublishersHome) -> some View {
        let list = decidedItems(home)
        if filter == .published && list.isEmpty {
            PubEmptyState(title: "لا منشورات اليوم", message: nil)
        } else if !list.isEmpty {
            sectionTitle("حُسم اليوم", "منذ منتصف الليل")
            DecidedSummaryCard(items: list)
            LazyVStack(alignment: .leading, spacing: 10) {
                ForEach(DecidedPeriod.group(list)) { period in
                    DecidedPeriodHeader(title: period.title)
                    ForEach(period.items) { item in
                        NavigationLink(value: item.kind == "tweet" ? QueueRoute.tweet(item.entityId) : QueueRoute.article(item.entityId)) {
                            DecidedTimelineCard(item: item, highlighted: highlightedID == item.id)
                        }
                        .buttonStyle(.plain)
                        .id(item.id)
                    }
                }
            }
        }
    }

    /// After a notification's story closes: scroll to it and outline it briefly.
    private func reveal(_ proxy: ScrollViewProxy) {
        guard let target = model.focusDecidedID, let home else { return }
        guard home.decided?.contains(where: { $0.id == target }) == true else { return }
        model.focusDecidedID = nil
        filter = .all
        withAnimation(.easeInOut(duration: 0.35)) { proxy.scrollTo(target, anchor: .center) }
        highlightedID = target
        Task {
            try? await Task.sleep(for: .seconds(2))
            withAnimation(.easeOut(duration: 0.4)) { highlightedID = nil }
        }
    }

    private var confirmBinding: Binding<Bool> {
        Binding(get: { confirming != nil }, set: { if !$0 { confirming = nil } })
    }

    // MARK: - Data

    private func load() async {
        let id = UUID()
        generation = id
        paging = false
        do {
            let result = try await model.client.publishersHome()
            guard generation == id, !Task.isCancelled else { return }
            refreshedAt = Date()
            clock = Date()
            home = result
            error = nil
            pageFailure = nil
            moreCursor = result.nextCursor
            if moreCursor == nil && result.summary.waiting > result.queue.count { await loadMore() }
        } catch {
            guard generation == id, !Task.isCancelled else { return }
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }

    private func loadMore() async {
        guard !paging, var result = home else { return }
        let id = generation
        let cursor = moreCursor
        paging = true
        defer { if generation == id { paging = false } }
        do {
            let page = try await model.client.publisherQueue(cursor: cursor)
            guard generation == id, !Task.isCancelled else { return }
            let known = Set(result.queue.map(\.id))
            if cursor == nil { result.queue = page.items }
            else { result.queue += page.items.filter { !known.contains($0.id) } }
            home = result
            moreCursor = page.nextCursor
            pageFailure = nil
        } catch {
            guard generation == id, !Task.isCancelled else { return }
            if !model.handle(error) { pageFailure = "تعذر تحميل بقية قائمة الانتظار." }
        }
    }

    private func approve(_ item: StaffPublisherQueueItem) {
        guard busyID == nil else { return }
        busyID = item.id
        Task {
            defer { busyID = nil }
            do {
                _ = try await model.client.approvePublisherArticle(id: item.entityId)
                model.didChange("اعتُمد الخبر ونُشر")
            } catch {
                model.fail(error)
            }
        }
    }
}

enum QueueRoute: Hashable {
    case article(String)
    case tweet(String)
}

private struct QueueCard: View {
    let item: StaffPublisherQueueItem
    let canDecide: Bool
    let isBusy: Bool
    let approve: () -> Void
    let openRequests: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                AgencyAvatar(name: item.agencyName, logoURL: item.agencyLogoUrl, size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.agencyName)
                        .deskText(DeskType.metaEmphasis)
                        .foregroundStyle(DeskTheme.textPrimary)
                        .lineLimit(1)
                    Label(item.kind.label, systemImage: item.kind.symbol)
                        .deskText(DeskType.tag)
                        .foregroundStyle(item.kind.tone.ink)
                }
                Spacer()
                WaitChip(since: item.waitingSince)
            }
            Text(item.title)
                .deskText(DeskType.rowTitle)
                .foregroundStyle(DeskTheme.textPrimary)
                .lineLimit(3)
                .multilineTextAlignment(.leading)
            if let detail = item.detail, !detail.isEmpty {
                Text(detail)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .lineLimit(2)
            }
            if let impact = item.impact {
                Label(impact, systemImage: "creditcard")
                    .deskText(DeskType.meta)
                    .foregroundStyle(impact.contains("لن يمر") || impact.contains("نفد") ? DeskTheme.danger : DeskTheme.textSecondary)
            }
            actions
        }
        .deskCard()
    }

    @ViewBuilder
    private var actions: some View {
        HStack(spacing: 8) {
            switch item.kind {
            case .article:
                if canDecide && item.impact?.contains("لن يمر") != true {
                    Button(action: approve) {
                        if isBusy { ProgressView().tint(.white) } else { Text("اعتمد") }
                    }
                    .buttonStyle(PillButtonStyle())
                    .disabled(isBusy)
                }
                NavigationLink(value: QueueRoute.article(item.entityId)) { Text("راجع الخبر") }
                    .buttonStyle(PillButtonStyle(kind: .soft))
            case .tweet:
                NavigationLink(value: QueueRoute.tweet(item.entityId)) { Text("راجع التغريدة") }
                    .buttonStyle(PillButtonStyle(kind: .soft))
            case .request, .renewalAccepted, .application:
                Button("افتح في الطلبات", action: openRequests)
                    .buttonStyle(PillButtonStyle(kind: .soft))
            case .unknown:
                EmptyView()
            }
            Spacer()
        }
    }
}

// MARK: - «حُسم اليوم» (approved mockup v3, 2026-12-06)

/// Colors of the «حُسم اليوم» summary card and its status bar.
private enum DecidedPalette {
    static let mint = Color(red: 0xE3 / 255, green: 0xF6 / 255, blue: 0xEC / 255)
    static let periwinkle = Color(red: 0xE8 / 255, green: 0xEE / 255, blue: 0xFF / 255)
    static let green = Color(red: 0x2B / 255, green: 0xB6 / 255, blue: 0x73 / 255)
    static let blue = Color(red: 0x1E / 255, green: 0x9B / 255, blue: 0xE6 / 255)
    static let red = Color(red: 0xE0 / 255, green: 0x56 / 255, blue: 0x5E / 255)
    static let amber = Color(red: 0xD9 / 255, green: 0x9A / 255, blue: 0x1E / 255)
    static let grey = Color(red: 0xB8 / 255, green: 0xC4 / 255, blue: 0xD0 / 255)
    static let tweetTint = Color(red: 0xF1 / 255, green: 0xFA / 255, blue: 0xF7 / 255)
}

private enum DecidedBucket: CaseIterable {
    case published, scheduled, returned, failed, other

    init(_ outcome: String) {
        switch outcome {
        case "published", "approved": self = .published
        case "scheduled": self = .scheduled
        case "returned", "rejected": self = .returned
        case "failed": self = .failed
        default: self = .other
        }
    }

    var color: Color {
        switch self {
        case .published: return DecidedPalette.green
        case .scheduled: return DecidedPalette.blue
        case .returned: return DecidedPalette.red
        case .failed: return DecidedPalette.amber
        case .other: return DecidedPalette.grey
        }
    }

    var label: String {
        switch self {
        case .published: return "نُشر"
        case .scheduled: return "مجدول"
        case .returned: return "أُعيد أو رُفض"
        case .failed: return "تعثّر النشر"
        case .other: return "سُحب"
        }
    }
}

/// Summary card (the bot lives in the hero above): the day's count, stacked agency logos and a status bar.
private struct DecidedSummaryCard: View {
    let items: [StaffPublisherDecidedItem]
    private struct Agency: Identifiable { let id: String; let name: String; let logo: String? }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 8) {
                Text(verbatim: "\(items.count)")
                    .font(DeskFonts.app(size: 44, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(DeskTheme.textPrimary)
                VStack(alignment: .leading, spacing: 1) {
                    Text("حُسمت اليوم")
                        .deskText(DeskType.rowTitle)
                        .fontWeight(.bold)
                        .foregroundStyle(DeskTheme.textPrimary)
                    Text(kindsLine)
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                }
                Spacer(minLength: 8)
                logoStack
            }
            statusBar
            legend
        }
        .padding(DeskLayout.space16)
        .background(
            LinearGradient(colors: [DecidedPalette.mint, DecidedPalette.periwinkle],
                           startPoint: .topTrailing, endPoint: .bottomLeading),
            in: RoundedRectangle(cornerRadius: DeskRadius.large, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    private var kindsLine: String {
        let tweets = items.filter { $0.kind == "tweet" }.count
        let news = items.count - tweets
        if tweets == 0 { return "أخبار" }
        if news == 0 { return "تغريدات" }
        return "أخبار وتغريدات"
    }

    private var agencies: [Agency] {
        var seen = Set<String>()
        var out: [Agency] = []
        for item in items {
            let key = item.publisherId ?? item.agencyName
            guard !seen.contains(key) else { continue }
            seen.insert(key)
            let logo = items.first(where: { ($0.publisherId ?? $0.agencyName) == key && !($0.agencyLogoUrl ?? "").isEmpty })?.agencyLogoUrl
            out.append(Agency(id: key, name: item.agencyName, logo: logo))
        }
        return out
    }

    private var logoStack: some View {
        let all = agencies
        let shown = Array(all.prefix(4))
        let extra = all.count - shown.count
        return VStack(alignment: .trailing, spacing: 6) {
            HStack(spacing: -9) {
                ForEach(Array(shown.enumerated()), id: \.element.id) { index, agency in
                    AgencyAvatar(name: agency.name, logoURL: agency.logo, size: 32)
                        .overlay(RoundedRectangle(cornerRadius: 9, style: .continuous).stroke(.white, lineWidth: 2.5))
                        .shadow(color: DeskTheme.textPrimary.opacity(0.10), radius: 3, y: 2)
                        .zIndex(Double(shown.count - index))
                }
                if extra > 0 {
                    Text(verbatim: "+\(extra)")
                        .font(DeskFonts.app(size: 12, weight: .bold))
                        .foregroundStyle(DeskTheme.link)
                        .frame(width: 32, height: 32)
                        .background(.white, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                        .shadow(color: DeskTheme.textPrimary.opacity(0.10), radius: 3, y: 2)
                }
            }
            Text(agencyCount(all.count))
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
                .lineLimit(1)
        }
    }

    private func agencyCount(_ n: Int) -> String {
        switch n {
        case 1: return "من وكالة واحدة"
        case 2: return "من وكالتين"
        case 3...10: return "من \(n) وكالات"
        default: return "من \(n) وكالة"
        }
    }

    private func count(_ bucket: DecidedBucket) -> Int {
        items.filter { DecidedBucket($0.outcome) == bucket }.count
    }

    private var statusBar: some View {
        GeometryReader { geo in
            let present = DecidedBucket.allCases.filter { count($0) > 0 }
            let gaps = CGFloat(max(0, present.count - 1)) * 3
            HStack(spacing: 3) {
                ForEach(present, id: \.self) { bucket in
                    Capsule()
                        .fill(bucket.color)
                        .frame(width: max(8, (geo.size.width - gaps) * CGFloat(count(bucket)) / CGFloat(max(1, items.count))))
                }
            }
        }
        .frame(height: 10)
        .accessibilityHidden(true)
    }

    private var legend: some View {
        HStack(spacing: 12) {
            ForEach(DecidedBucket.allCases.filter { count($0) > 0 }, id: \.self) { bucket in
                HStack(spacing: 5) {
                    Circle().fill(bucket.color).frame(width: 8, height: 8)
                    Text(bucket.label).foregroundStyle(DeskTheme.textSecondary)
                    Text(verbatim: "\(count(bucket))").fontWeight(.bold).monospacedDigit()
                        .foregroundStyle(DeskTheme.textPrimary)
                }
            }
            Spacer(minLength: 0)
            let tweets = items.filter { $0.kind == "tweet" }.count
            if tweets > 0 {
                HStack(spacing: 4) {
                    Text("تغريدات").foregroundStyle(DeskTheme.textSecondary)
                    Text(verbatim: "\(tweets)").fontWeight(.bold).monospacedDigit()
                        .foregroundStyle(DeskTheme.textPrimary)
                }
            }
        }
        .deskText(DeskType.tag)
        .lineLimit(1)
        .minimumScaleFactor(0.85)
    }
}

/// Part of the Riyadh day an item was decided in (الصباح، الظهر، العصر، المساء).
private struct DecidedPeriod: Identifiable {
    let id: String
    let title: String
    var items: [StaffPublisherDecidedItem]

    static func title(for date: Date) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = RiyadhTime.timeZone
        switch calendar.component(.hour, from: date) {
        case ..<12: return "الصباح"
        case 12..<15: return "الظهر"
        case 15..<18: return "العصر"
        default: return "المساء"
        }
    }

    /// Consecutive items sharing a period form one group (the list is newest first).
    static func group(_ items: [StaffPublisherDecidedItem]) -> [DecidedPeriod] {
        var out: [DecidedPeriod] = []
        for item in items {
            let title = title(for: item.at)
            if out.last?.title == title {
                out[out.count - 1].items.append(item)
            } else {
                out.append(DecidedPeriod(id: "\(title)-\(item.id)", title: title, items: [item]))
            }
        }
        return out
    }
}

private struct DecidedPeriodHeader: View {
    let title: String

    var body: some View {
        HStack(spacing: 8) {
            Text(title)
                .font(DeskFonts.app(size: 12, weight: .bold))
                .foregroundStyle(DeskTheme.textTertiary)
            Rectangle().fill(DeskTheme.hairline).frame(height: 1)
        }
        .padding(.top, 6)
        .padding(.horizontal, 4)
        .accessibilityAddTraits(.isHeader)
    }
}

/// One decided story or tweet: agency + time, title, then its status.
private struct DecidedTimelineCard: View {
    let item: StaffPublisherDecidedItem
    let highlighted: Bool

    private var isTweet: Bool { item.kind == "tweet" }

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            AgencyAvatar(name: item.agencyName, logoURL: item.agencyLogoUrl, size: 40)
                .overlay(alignment: .bottomTrailing) {
                    Image(systemName: isTweet ? "bubble.left.fill" : "doc.text.fill")
                        .font(.system(size: 9, weight: .semibold))
                        .foregroundStyle(isTweet ? DeskTheme.teal : DeskTheme.link)
                        .frame(width: 18, height: 18)
                        .background(.white, in: RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .shadow(color: .black.opacity(0.15), radius: 1.5, y: 1)
                        .offset(x: 5, y: 5)
                }

            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 8) {
                    Text(item.agencyName)
                        .deskText(DeskType.tag)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .lineLimit(1)
                    Spacer(minLength: 6)
                    Text(verbatim: PubDate.time(item.at))
                        .font(DeskFonts.app(size: 11.5, weight: .semibold))
                        .monospacedDigit()
                        .foregroundStyle(DeskTheme.textTertiary)
                        .environment(\.layoutDirection, .leftToRight)
                        .fixedSize()
                }
                Text(titleText)
                    .deskText(DeskType.rowTitle)
                    .fontWeight(isTweet ? .regular : .semibold)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 8) {
                    PubTag(text: statusText, tone: tone)
                    Spacer(minLength: 6)
                    if let who = item.enteredBy, !who.isEmpty {
                        EnteredByLabel(name: who)
                    }
                }
                .padding(.top, 4)
            }
        }
        .padding(12)
        .background(
            RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous)
                .fill(isTweet
                      ? AnyShapeStyle(LinearGradient(colors: [DeskTheme.surface, DecidedPalette.tweetTint],
                                                     startPoint: .topTrailing, endPoint: .bottomLeading))
                      : AnyShapeStyle(DeskTheme.surface))
                .shadow(color: DeskTheme.textPrimary.opacity(0.06), radius: 5, y: 3)
        )
        .overlay(
            RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous)
                .stroke(DeskTheme.buttonBlue, lineWidth: highlighted ? 2 : 0)
        )
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(item.agencyName)، \(item.title)، \(statusText)، \(PubDate.time(item.at))"
                            + (item.enteredBy.map { "، أدخله \($0)" } ?? ""))
    }

    /// Tweets open with a teal quote mark.
    private var titleText: AttributedString {
        guard isTweet else { return AttributedString(item.title) }
        var mark = AttributedString("“ ")
        mark.foregroundColor = DeskTheme.teal
        return mark + AttributedString(item.title)
    }

    /// Plain «نُشر» for the usual agency publish; the server's label otherwise.
    private var statusText: String {
        switch item.outcome {
        case "published": return "نُشر"
        case "approved": return "بموافقة سبق"
        default: return item.statusLabel
        }
    }

    private var tone: DeskTone {
        switch item.tone {
        case "success": return .success
        case "danger": return .danger
        case "info": return .info
        default: return .neutral
        }
    }
}
