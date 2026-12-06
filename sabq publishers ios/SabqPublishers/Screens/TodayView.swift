import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «اليوم»: everything waiting for Sabq, oldest first, then «حُسم اليوم» —
/// what agencies published or Sabq decided today (owner, 2026-12-06).
struct TodayView: View {
    @Environment(PublishersModel.self) private var model
    let openTab: (PubTab) -> Void

    private enum Filter: Hashable { case all, articles, tweets, requests }

    @State private var home: StaffPublishersHome?
    @State private var error: String?
    @State private var filter: Filter = .all
    @State private var confirming: StaffPublisherQueueItem?
    @State private var busyID: String?
    @State private var highlightedID: String?

    var body: some View {
        NavigationStack {
            ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space16) {
                    PubHeader(title: "اليوم", subtitle: greeting)
                    if let home {
                        hero(home)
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
                .padding(.bottom, DeskLayout.tabBarClearance + 12)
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
        return "صباح العمل يا \(name)"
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
                stat("أخبار", home.summary.articles)
                stat("تغريدات", home.summary.tweets)
                stat("طلبات", home.summary.requests + home.summary.applications)
                if let published = home.summary.publishedToday {
                    stat("نُشر اليوم", published)
                }
            }
            if home.attention.needsAttention > 0 {
                Button {
                    openTab(.agencies)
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

    private func stat(_ title: String, _ value: Int) -> some View {
        VStack(spacing: 2) {
            Text(verbatim: "\(value)")
                .font(DeskFonts.app(size: 20, weight: .bold))
                .monospacedDigit()
            Text(title).deskText(DeskType.timestamp)
        }
        .foregroundStyle(DeskTheme.textPrimary)
        .frame(maxWidth: .infinity, minHeight: 54)
        .background(DeskTheme.surface.opacity(0.75), in: RoundedRectangle(cornerRadius: 12))
        .accessibilityElement(children: .combine)
    }

    // MARK: - Queue

    private func filters(_ home: StaffPublishersHome) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                FilterChip(title: "الكل", count: home.queue.count, selected: filter == .all) { filter = .all }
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
        if home.decided != nil {
            sectionTitle("ينتظرك", "الأقدم أولًا")
        }
        if list.isEmpty {
            PubEmptyState(title: "الطابور فارغ", message: "لا توجد أخبار أو طلبات تنتظر الآن.")
        } else {
            LazyVStack(spacing: DeskLayout.cardGap) {
                ForEach(list) { item in
                    QueueCard(item: item,
                              canDecide: model.canDecide,
                              isBusy: busyID == item.id,
                              approve: { confirming = item },
                              openRequests: { openTab(.requests) })
                }
            }
        }
    }

    @ViewBuilder
    private func decided(_ home: StaffPublishersHome) -> some View {
        let list = decidedItems(home)
        if !list.isEmpty {
            sectionTitle("حُسم اليوم", "\(list.count)")
            LazyVStack(spacing: DeskLayout.cardGap) {
                ForEach(list) { item in
                    NavigationLink(value: item.kind == "tweet" ? QueueRoute.tweet(item.entityId) : QueueRoute.article(item.entityId)) {
                        DecidedCard(item: item, highlighted: highlightedID == item.id)
                    }
                    .buttonStyle(.plain)
                    .id(item.id)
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
        do {
            home = try await model.client.publishersHome()
            error = nil
        } catch {
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }

    private func approve(_ item: StaffPublisherQueueItem) {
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
                AgencyAvatar(name: item.agencyName, logoURL: nil, size: 36)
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
                if canDecide {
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

/// A calm «حُسم اليوم» row: agency, kind, time, status — no decision buttons.
private struct DecidedCard: View {
    let item: StaffPublisherDecidedItem
    let highlighted: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 10) {
                AgencyAvatar(name: item.agencyName, logoURL: nil, size: 36)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.agencyName)
                        .deskText(DeskType.metaEmphasis)
                        .foregroundStyle(DeskTheme.textPrimary)
                        .lineLimit(1)
                    HStack(spacing: 4) {
                        Label(isTweet ? "تغريدة" : "خبر", systemImage: isTweet ? "bubble.left" : "doc.text")
                            .foregroundStyle(isTweet ? DeskTone.teal.ink : DeskTone.info.ink)
                        Text(verbatim: "·").foregroundStyle(DeskTheme.textSecondary)
                        Text(verbatim: PubDate.time(item.at))
                            .monospacedDigit()
                            .environment(\.layoutDirection, .leftToRight)
                            .foregroundStyle(DeskTheme.textSecondary)
                    }
                    .deskText(DeskType.tag)
                }
                Spacer()
                PubTag(text: item.statusLabel, tone: tone)
            }
            Text(item.title)
                .deskText(DeskType.rowTitle)
                .foregroundStyle(DeskTheme.textPrimary)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .deskCard(padding: 14)
        .overlay(
            RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous)
                .stroke(DeskTheme.buttonBlue, lineWidth: highlighted ? 2 : 0)
        )
        .accessibilityElement(children: .combine)
    }

    private var isTweet: Bool { item.kind == "tweet" }

    private var tone: DeskTone {
        switch item.tone {
        case "success": return .success
        case "danger": return .danger
        case "info": return .info
        default: return .neutral
        }
    }
}
