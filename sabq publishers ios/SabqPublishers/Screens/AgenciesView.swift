import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «الوكالات»: every agency with its credit ring, health and open requests.
struct AgenciesView: View {
    @Binding var path: NavigationPath
    @Environment(PublishersModel.self) private var model

    private enum Filter: Hashable { case all, attention, stopped }

    @State private var agencies: [StaffPublisherAgency]?
    @State private var error: String?
    @State private var query = ""
    @State private var filter: Filter = .all

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space16) {
                    PubHeader(title: "الوكالات", subtitle: subtitle)
                    searchField
                    chips
                    if let agencies {
                        let list = filtered(agencies)
                        if list.isEmpty {
                            PubEmptyState(title: "لا توجد وكالات هنا", message: query.isEmpty ? nil : "جرّب اسمًا آخر.")
                        } else {
                            LazyVStack(spacing: 0) {
                                ForEach(Array(list.enumerated()), id: \.element.id) { index, agency in
                                    NavigationLink(value: agency.id) {
                                        AgencyRow(agency: agency)
                                    }
                                    .buttonStyle(.plain)
                                    if index < list.count - 1 {
                                        Divider().overlay(DeskTheme.hairline).padding(.leading, 70)
                                    }
                                }
                            }
                            .padding(.vertical, 4)
                            .background(DeskCardBackground(radius: DeskRadius.large))
                        }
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
            .navigationDestination(for: String.self) { id in AgencyDetailView(agencyID: id) }
            .navigationDestination(for: AgencyRoute.self) { route in
                switch route {
                case .packages(let id): AgencyPackagesView(agencyID: id)
                case .members(let id): AgencyMembersView(agencyID: id)
                case .editors(let id): AgencyEditorsView(agencyID: id)
                case .news(let id, let name): NewsList(fixedAgency: NewsAgency(id: id, name: name))
                }
            }
            .navigationDestination(for: QueueRoute.self) { route in
                switch route {
                case .article(let id): ArticleReviewView(articleID: id)
                case .tweet(let id): TweetReviewView(postID: id)
                }
            }
            .toolbar(.hidden, for: .navigationBar)
        }
        .onChange(of: model.showAttention, initial: true) { _, focus in
            guard focus else { return }
            query = ""
            filter = .attention
            model.showAttention = false
        }
        .task(id: model.dataVersion) { await load() }
    }

    private var subtitle: String? {
        guard let agencies else { return nil }
        let active = agencies.filter(\.isActive).count
        return "\(agencies.count) وكالة · \(active) نشطة"
    }

    private var searchField: some View {
        HStack(spacing: 8) {
            Image(systemName: "magnifyingglass").foregroundStyle(DeskTheme.textTertiary)
            TextField("ابحث باسم الوكالة", text: $query)
                .autocorrectionDisabled()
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
        let list = agencies ?? []
        return ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 8) {
            FilterChip(title: "الكل", count: list.count, selected: filter == .all) { filter = .all }
            FilterChip(title: "تحتاج انتباهًا", count: list.filter { $0.isActive && $0.health.needsAttention }.count,
                       selected: filter == .attention) { filter = .attention }
            FilterChip(title: "متوقفة", count: list.filter { !$0.isActive }.count,
                       selected: filter == .stopped) { filter = .stopped }
        } }
    }

    private func filtered(_ list: [StaffPublisherAgency]) -> [StaffPublisherAgency] {
        let needle = query.trimmingCharacters(in: .whitespaces)
        return list.filter { agency in
            switch filter {
            case .all: break
            case .attention: if !agency.isActive || !agency.health.needsAttention { return false }
            case .stopped: if agency.isActive { return false }
            }
            return needle.isEmpty || agency.agencyName.localizedCaseInsensitiveContains(needle)
        }
    }

    private func load() async {
        do {
            agencies = try await model.client.publisherAgencies()
            error = nil
        } catch {
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }
}

private struct AgencyRow: View {
    let agency: StaffPublisherAgency

    var body: some View {
        HStack(spacing: 12) {
            AgencyAvatar(name: agency.agencyName, logoURL: agency.logoUrl, size: 46)
            VStack(alignment: .leading, spacing: 3) {
                Text(agency.agencyName)
                    .deskText(DeskType.rowTitle)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .lineLimit(1)
                HStack(spacing: 6) {
                    if let badge = agency.health.badge {
                        PubTag(text: badge, tone: agency.health.tone)
                    }
                    Text(metaLine)
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .lineLimit(1)
                }
                if let second = secondLine {
                    Text(second)
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textTertiary)
                        .lineLimit(1)
                }
            }
            Spacer(minLength: 8)
            // One number in the ring: what is left (∞ for an open package).
            CreditRing(credit: agency.activeCredit, size: 46)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    /// «15 من 17 متبقية · نشرت خبرين»; the credit part turns red when almost out.
    private var metaLine: AttributedString {
        var credit: AttributedString
        if let c = agency.activeCredit {
            if c.isUnlimited {
                credit = AttributedString("باقة مفتوحة")
            } else {
                credit = AttributedString("\(c.remainingCredits) من \(c.totalCredits) متبقية")
                if c.remainingShare <= 0.1 {
                    credit.foregroundColor = DeskTheme.danger
                    credit.inlinePresentationIntent = .stronglyEmphasized
                }
            }
        } else {
            credit = AttributedString("بلا باقة")
        }
        return credit + AttributedString(" · \(publishedText)")
    }

    private var publishedText: String {
        let n = agency.publishedArticles
        switch n {
        case 0: return "لم تنشر بعد"
        case 1: return "نشرت خبرًا واحدًا"
        case 2: return "نشرت خبرين"
        case 3...10: return "نشرت \(n) أخبار"
        default: return "نشرت \(n) خبرًا"
        }
    }

    private var secondLine: String? {
        var parts: [String] = []
        if let expiry = agency.activeCredit?.expiryDate { parts.append("حتى \(PubDate.day(expiry))") }
        if agency.openRequests > 0 { parts.append("\(agency.openRequests) طلب مفتوح") }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}
