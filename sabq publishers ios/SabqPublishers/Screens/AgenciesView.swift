import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «الوكالات»: every agency with its credit ring, health and open requests.
struct AgenciesView: View {
    @Environment(PublishersModel.self) private var model

    private enum Filter: Hashable { case all, attention, stopped }

    @State private var agencies: [StaffPublisherAgency]?
    @State private var error: String?
    @State private var query = ""
    @State private var filter: Filter = .all

    var body: some View {
        NavigationStack {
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
                .padding(.bottom, DeskLayout.tabBarClearance + 12)
            }
            .background(DeskTheme.background)
            .refreshable { await load() }
            .navigationDestination(for: String.self) { id in AgencyDetailView(agencyID: id) }
            .navigationDestination(for: QueueRoute.self) { route in
                switch route {
                case .article(let id): ArticleReviewView(articleID: id)
                case .tweet(let id): TweetReviewView(postID: id)
                }
            }
            .toolbar(.hidden, for: .navigationBar)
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
            FilterChip(title: "تحتاج انتباهًا", count: list.filter { $0.health.needsAttention }.count,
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
            case .attention: if !agency.health.needsAttention { return false }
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
            VStack(alignment: .leading, spacing: 4) {
                Text(agency.agencyName)
                    .deskText(DeskType.rowTitle)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .lineLimit(1)
                HStack(spacing: 6) {
                    if let badge = agency.health.badge {
                        PubTag(text: badge, tone: agency.health.tone)
                    }
                    Text(line)
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .lineLimit(1)
                }
            }
            Spacer(minLength: 8)
            HStack(spacing: 8) {
                AgencyCreditBadge(credit: agency.activeCredit)
                Image(systemName: "chevron.left")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(DeskTheme.textTertiary)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private var line: String {
        var parts: [String] = ["\(agency.publishedArticles) خبر"]
        if agency.openRequests > 0 { parts.append("\(agency.openRequests) طلب") }
        if let expiry = agency.activeCredit?.expiryDate { parts.append("حتى \(PubDate.day(expiry))") }
        return parts.joined(separator: " · ")
    }
}

/// Calm package indicator for agency rows: a quiet «مفتوحة» capsule for open
/// packages, and a compact remaining bar for capped packages (so finite quotas stand out).
private struct AgencyCreditBadge: View {
    let credit: StaffPublisherCredit?

    var body: some View {
        if let credit {
            if credit.isUnlimited {
                Text("مفتوحة")
                    .font(DeskFonts.app(size: 12, weight: .semibold))
                    .foregroundStyle(DeskTheme.textSecondary)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 4)
                    .background(DeskTheme.chipGrey, in: Capsule())
                    .accessibilityLabel("باقة مفتوحة")
            } else {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 3) {
                        Text(verbatim: "\(credit.remainingCredits)")
                            .font(DeskFonts.app(size: 12, weight: .bold))
                            .monospacedDigit()
                            .foregroundStyle(tint)
                        Text("من \(credit.totalCredits)")
                            .font(DeskFonts.app(size: 11, weight: .medium))
                            .monospacedDigit()
                            .foregroundStyle(tint.opacity(0.8))
                    }
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(tint.opacity(0.16))
                            Capsule()
                                .fill(tint)
                                .frame(width: geo.size.width * credit.remainingShare)
                        }
                    }
                    .frame(width: 56, height: 4)
                }
                .padding(.horizontal, 9)
                .padding(.vertical, 6)
                .background(tint.opacity(0.1), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("يبقى \(credit.remainingCredits) من \(credit.totalCredits)")
            }
        }
    }

    private var tint: Color {
        guard let credit else { return DeskTheme.disabledInk }
        if credit.remainingShare <= 0.1 { return DeskTheme.danger }
        if credit.remainingShare <= 0.25 { return DeskTheme.warning }
        return DeskTheme.buttonBlue
    }
}
