import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «ملف وكالة» (mockup v4, approved 2026-12-12): one hero (identity, credit
/// ring, when the credit runs out), then three tabs: الأداء · الأخبار · الإدارة.
struct AgencyDetailView: View {
    @Environment(PublishersModel.self) private var model
    let agencyID: String

    enum Tab: Hashable { case performance, news, admin }
    enum NewsFilter: Hashable { case all, waiting, published, returned }

    @State private var tab: Tab = .performance
    @State private var newsFilter: NewsFilter = .all
    @State private var detail: StaffPublisherDetail?
    @State private var error: String?
    /// Optional intelligence; a 404 on an older server never blocks the file.
    @State private var insights: StaffPublisherInsights?
    @State private var insightsError: String?
    @State private var insightsLoading = false
    /// Admins only: what «الإدارة» and «تعديل» need.
    @State private var manage: StaffPublisherManage?
    @State private var editing = false

    var body: some View {
        ScrollView {
            if let detail {
                content(detail)
            } else if let error {
                PubEmptyState(title: "تعذر فتح الملف", message: error) { Task { await load() } }
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 80)
            }
        }
        .background(DeskTheme.background)
        .refreshable { await load() }
        .navigationTitle(detail?.agency.agencyName ?? "ملف وكالة")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .toolbar {
            if model.canDecide, manage != nil {
                ToolbarItem(placement: .primaryAction) {
                    Button("تعديل") { editing = true }
                }
            }
        }
        .sheet(isPresented: $editing) {
            if let manage {
                AgencyEditSheet(agencyID: agencyID, profile: manage.profile)
                    .environment(model)
            }
        }
        .task(id: model.dataVersion) { await load() }
    }

    private func content(_ detail: StaffPublisherDetail) -> some View {
        LazyVStack(alignment: .leading, spacing: DeskLayout.space12, pinnedViews: [.sectionHeaders]) {
            hero(detail.agency)
            Section {
                switch tab {
                case .performance:
                    AgencyPerformancePane(insights: insights, isLoading: insightsLoading, error: insightsError,
                                          daily: detail.stats.dailyThisMonth,
                                          openRequests: detail.agency.openRequests,
                                          retry: { Task { await loadInsights() } },
                                          openRequestsAction: { model.destination = .request(nil) },
                                          fallbackPublished: detail.stats.publishedThisMonth,
                                          fallbackAverageViews: detail.stats.averageViews30d)
                        .transition(.opacity)
                case .news:
                    newsPane(detail)
                        .transition(.opacity)
                case .admin:
                    AgencyAdminPane(agencyID: agencyID, detail: detail, manage: manage) { editing = true }
                        .transition(.opacity)
                }
            } header: {
                segments(newsCount: detail.stats.totalArticles ?? detail.recentArticles.count)
            }
        }
        .padding(.horizontal, DeskLayout.pageMargin)
        .padding(.top, 6)
        .padding(.bottom, DeskLayout.tabBarClearance)
    }

    // MARK: Hero

    private func hero(_ agency: StaffPublisherDetail.Agency) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                AgencyAvatar(name: agency.agencyName, logoURL: agency.logoUrl, size: 58)
                    .padding(3)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 58 * 0.28 + 3, style: .continuous))
                VStack(alignment: .leading, spacing: 5) {
                    Text(agency.agencyName)
                        .font(DeskFonts.app(size: 21, weight: .bold))
                        .foregroundStyle(DeskTheme.textPrimary)
                        .lineLimit(2)
                    HStack(spacing: 6) {
                        PubTag(text: agency.isActive ? "نشطة" : "متوقفة", tone: agency.isActive ? .success : .danger)
                        if let auto = agency.autoPublish {
                            PubTag(text: auto ? "نشر فوري" : "بمراجعة سبق", tone: .info)
                        }
                        if let created = agency.createdAt {
                            PubTag(text: "منذ \(Self.monthYear.string(from: created))", tone: .neutral)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            creditBox(agency)
        }
        .padding(16)
        .background(
            LinearGradient(colors: [DeskTheme.heroStart, PubColor.lavender],
                           startPoint: .topTrailing, endPoint: .bottomLeading),
            in: RoundedRectangle(cornerRadius: 26, style: .continuous))
    }

    private func creditBox(_ agency: StaffPublisherDetail.Agency) -> some View {
        HStack(spacing: 14) {
            HeroCreditRing(credit: agency.activeCredit, size: 76)
            VStack(alignment: .leading, spacing: 3) {
                if let credit = agency.activeCredit {
                    Text(credit.packageName ?? (credit.isUnlimited ? "باقة مفتوحة" : "باقة محددة"))
                        .font(DeskFonts.app(size: 15, weight: .bold))
                        .foregroundStyle(DeskTheme.textPrimary)
                    Text(creditLine(credit))
                        .font(DeskFonts.app(size: 12.5))
                        .foregroundStyle(DeskTheme.textSecondary)
                        .monospacedDigit()
                    if let runway = runwayText(credit) {
                        Text(runway.text)
                            .font(DeskFonts.app(size: 12, weight: .semibold))
                            .foregroundStyle(runway.tone.ink)
                            .padding(.horizontal, 9)
                            .padding(.vertical, 5)
                            .background(runway.tone.fill, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            .padding(.top, 5)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                } else {
                    Text("لا توجد باقة نشطة")
                        .font(DeskFonts.app(size: 15, weight: .bold))
                        .foregroundStyle(DeskTheme.danger)
                    Text("لن يمر تعميد أي خبر حتى تُفعّل باقة.")
                        .font(DeskFonts.app(size: 12.5))
                        .foregroundStyle(DeskTheme.textSecondary)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(Color.white.opacity(0.72), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    private func creditLine(_ credit: StaffPublisherCredit) -> String {
        var parts: [String] = []
        if credit.isUnlimited {
            parts.append("لا حدّ لعدد الأخبار")
        } else {
            parts.append("استُخدم \(max(0, credit.totalCredits - credit.remainingCredits)) من \(credit.totalCredits)")
        }
        if let expiry = credit.expiryDate {
            parts.append("تنتهي \(Self.dayMonth.string(from: expiry))")
        }
        return parts.joined(separator: " · ")
    }

    /// «بهذا المعدل ينفد الرصيد بعد 9 أيام، قبل انتهاء الباقة» from insights.
    private func runwayText(_ credit: StaffPublisherCredit) -> (text: String, tone: DeskTone)? {
        guard !credit.isUnlimited, let runway = insights?.credit.runway else { return nil }
        switch runway.status {
        case .exhausted:
            return ("نفد الرصيد", .danger)
        case .days:
            guard let days = runway.estimatedDays else { return nil }
            let expiry = insights?.credit.renewal.daysUntilExpiry
            if let expiry, days < expiry {
                return ("بهذا المعدل ينفد الرصيد بعد \(ArabicCount.days(max(1, days)))، قبل انتهاء الباقة", .warning)
            }
            if days <= 7 {
                return ("بهذا المعدل ينفد الرصيد بعد \(ArabicCount.days(max(1, days)))", .warning)
            }
            return nil
        default:
            return nil
        }
    }

    // MARK: Tabs

    private func segments(newsCount: Int) -> some View {
        HStack(spacing: 0) {
            segment(.performance) { Text("الأداء") }
            segment(.news) {
                HStack(spacing: 4) {
                    Text("الأخبار")
                    Text(verbatim: "\(newsCount)")
                        .fontWeight(.medium)
                        .foregroundStyle(DeskTheme.textTertiary)
                        .monospacedDigit()
                }
            }
            segment(.admin) { Text("الإدارة") }
        }
        .padding(3)
        .background(DeskTheme.chipGrey, in: Capsule())
        .padding(.vertical, 2)
        .background(DeskTheme.background)
    }

    private func segment<Title: View>(_ value: Tab, @ViewBuilder title: () -> Title) -> some View {
        let on = tab == value
        return Button {
            withAnimation(.easeOut(duration: 0.2)) { tab = value }
        } label: {
            title()
                .font(DeskFonts.app(size: 14, weight: .semibold))
                .foregroundStyle(on ? DeskTheme.textPrimary : DeskTheme.textSecondary)
                .frame(maxWidth: .infinity)
                .frame(height: 36)
                .background {
                    if on {
                        Capsule().fill(Color.white).shadow(color: .black.opacity(0.08), radius: 3, y: 2)
                    }
                }
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    // MARK: News

    private func newsPane(_ detail: StaffPublisherDetail) -> some View {
        let articles = detail.recentArticles
        let waiting = articles.filter(isWaiting).count
        let shown = articles.filter { matches($0, newsFilter) }
        return VStack(alignment: .leading, spacing: DeskLayout.space12) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    FilterChip(title: "الكل", selected: newsFilter == .all) { newsFilter = .all }
                    FilterChip(title: "بانتظارك", count: waiting, selected: newsFilter == .waiting) { newsFilter = .waiting }
                    FilterChip(title: "منشور", selected: newsFilter == .published) { newsFilter = .published }
                    FilterChip(title: "أُعيد", selected: newsFilter == .returned) { newsFilter = .returned }
                }
            }
            VStack(spacing: 0) {
                if shown.isEmpty {
                    Text(articles.isEmpty ? "لا توجد أخبار بعد." : "لا أخبار بهذه الحالة بين الأحدث.")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(14)
                } else {
                    ForEach(Array(shown.enumerated()), id: \.element.id) { index, article in
                        if index > 0 { Divider().overlay(DeskTheme.hairline) }
                        articleRow(article)
                    }
                }
                Divider().overlay(DeskTheme.hairline)
                NavigationLink(value: AgencyRoute.news(agencyID: agencyID, agencyName: detail.agency.agencyName)) {
                    HStack(spacing: 10) {
                        Text("كل أخبار الوكالة")
                            .deskText(DeskType.excerpt)
                            .fontWeight(.semibold)
                            .foregroundStyle(DeskTheme.link)
                        Spacer()
                        if let total = detail.stats.totalArticles {
                            Text(verbatim: "\(total)")
                                .deskText(DeskType.meta)
                                .monospacedDigit()
                                .foregroundStyle(DeskTheme.textSecondary)
                        }
                        Image(systemName: "chevron.left").foregroundStyle(DeskTheme.textTertiary)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 48)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .background(DeskCardBackground(radius: DeskRadius.large))
        }
    }

    private func isWaiting(_ a: StaffPublisherDetail.Article) -> Bool {
        a.status == "draft" && a.publisherStatus == "pending"
    }

    private func matches(_ a: StaffPublisherDetail.Article, _ filter: NewsFilter) -> Bool {
        switch filter {
        case .all: return true
        case .waiting: return isWaiting(a)
        case .published: return a.status == "published"
        case .returned: return a.publisherStatus == "needs_changes" || a.publisherStatus == "rejected"
        }
    }

    @ViewBuilder
    private func articleRow(_ article: StaffPublisherDetail.Article) -> some View {
        let pending = isWaiting(article)
        let row = HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 5) {
                Text(article.title)
                    .font(DeskFonts.app(size: 14.5, weight: .semibold))
                    .foregroundStyle(DeskTheme.textPrimary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                HStack(spacing: 8) {
                    PubTag(text: statusLabel(article), tone: statusTone(article))
                    if let date = article.publishedAt {
                        Text(PubDate.day(date)).deskText(DeskType.timestamp).foregroundStyle(DeskTheme.textTertiary)
                    }
                    if article.views > 0 {
                        Label(compact(article.views), systemImage: "eye")
                            .deskText(DeskType.timestamp)
                            .foregroundStyle(DeskTheme.textTertiary)
                    }
                    Spacer(minLength: 4)
                    if let who = article.enteredBy, !who.isEmpty {
                        HStack(spacing: 4) {
                            Text(String(who.prefix(1)))
                                .font(DeskFonts.app(size: 10, weight: .bold))
                                .foregroundStyle(DeskTheme.link)
                                .frame(width: 18, height: 18)
                                .background(DeskTheme.heroStart, in: Circle())
                            Text(firstName(who))
                                .deskText(DeskType.timestamp)
                                .foregroundStyle(DeskTheme.textSecondary)
                                .lineLimit(1)
                        }
                        .accessibilityLabel("أدخله \(who)")
                    }
                }
            }
            if pending {
                Image(systemName: "chevron.left").foregroundStyle(DeskTheme.textTertiary)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .contentShape(Rectangle())

        if pending {
            NavigationLink(value: QueueRoute.article(article.id)) { row }
                .buttonStyle(.plain)
        } else {
            row
        }
    }

    private func firstName(_ name: String) -> String {
        name.split(separator: " ").first.map(String.init) ?? name
    }

    private func statusLabel(_ article: StaffPublisherDetail.Article) -> String {
        if article.status == "published" { return "منشور" }
        if article.status == "scheduled" { return "مجدول" }
        if article.status == "archived" { return "محذوف" }
        switch article.publisherStatus {
        case "pending": return "بانتظارك"
        case "needs_changes": return "أُعيد"
        case "rejected": return "مرفوض"
        case "approved": return "معتمد"
        default: return "مسودة"
        }
    }

    private func statusTone(_ article: StaffPublisherDetail.Article) -> DeskTone {
        if article.status == "published" { return .success }
        if article.status == "scheduled" { return .info }
        if article.status == "archived" { return .neutral }
        switch article.publisherStatus {
        case "pending": return .warning
        case "needs_changes", "rejected": return .danger
        default: return .neutral
        }
    }

    private func compact(_ value: Int) -> String {
        if value >= 1_000_000 { return String(format: "%.1fM", Double(value) / 1_000_000) }
        if value >= 1000 { return String(format: "%.1fK", Double(value) / 1000) }
        return "\(value)"
    }

    private static let monthYear: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = RiyadhTime.timeZone
        f.dateFormat = "MM/yyyy"
        return f
    }()

    private static let dayMonth: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = RiyadhTime.timeZone
        f.dateFormat = "dd/MM"
        return f
    }()

    // MARK: Loading

    /// The file, its insights and (for admins) the management data load side
    /// by side; before, they waited on each other one after another.
    private func load() async {
        async let fileTask: Void = loadFile()
        async let insightsTask: Void = loadInsights()
        async let manageTask: Void = loadManage()
        _ = await (fileTask, insightsTask, manageTask)
    }

    private func loadFile() async {
        do {
            detail = try await model.client.publisherAgency(id: agencyID)
            error = nil
        } catch {
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }

    private func loadManage() async {
        guard model.canDecide else { return }
        // The file still opens if this fails; the admin rows stay read-only.
        if let fresh = try? await model.client.publisherManage(id: agencyID) { manage = fresh }
    }

    private func loadInsights() async {
        insightsLoading = true
        defer { insightsLoading = false }
        do {
            insights = try await model.client.publisherAgencyInsights(id: agencyID)
            insightsError = nil
        } catch let apiError as StaffAPIError {
            // This route is additive. A pre-insights server is still a valid
            // publisher server: the pane falls back to the file's own numbers.
            if case .notFound = apiError {
                insights = nil
                insightsError = nil
            } else if !model.handle(apiError) {
                insightsError = PublishersModel.message(for: apiError)
            }
        } catch {
            insightsError = PublishersModel.message(for: error)
        }
    }
}
