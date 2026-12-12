import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «ملف وكالة»: the agency at a glance (Soft Bento): package, month, campaigns,
/// editors and the latest stories.
struct AgencyDetailView: View {
    @Environment(PublishersModel.self) private var model
    let agencyID: String

    @State private var detail: StaffPublisherDetail?
    @State private var error: String?
    /// Optional intelligence; a 404 on an older server never blocks the file.
    @State private var insights: StaffPublisherInsights?
    @State private var insightsError: String?
    @State private var insightsLoading = false
    @State private var insightsUnsupported = false
    /// Admins only: what «إدارة الوكالة» and «تعديل» need.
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
        let agency = detail.agency
        return VStack(alignment: .leading, spacing: DeskLayout.space12) {
            HStack(spacing: 12) {
                AgencyAvatar(name: agency.agencyName, logoURL: agency.logoUrl, size: 60)
                VStack(alignment: .leading, spacing: 4) {
                    Text(agency.agencyName)
                        .deskText(DeskType.pageTitle)
                        .foregroundStyle(DeskTheme.textPrimary)
                    HStack(spacing: 6) {
                        PubTag(text: agency.isActive ? "نشطة" : "متوقفة", tone: agency.isActive ? .success : .danger)
                        if let badge = agency.health.badge, agency.isActive {
                            PubTag(text: badge, tone: agency.health.tone)
                        }
                    }
                }
                Spacer()
            }
            .padding(.bottom, 4)

            packageTile(agency)

            if !insightsUnsupported {
                AgencyInsightsSection(insights: insights, isLoading: insightsLoading,
                                      error: insightsError) { Task { await loadInsights() } }
            }

            HStack(spacing: DeskLayout.space12) {
                statTile(value: "\(detail.stats.publishedThisMonth)", title: "خبر هذا الشهر", symbol: "calendar")
                statTile(value: detail.stats.averageViews30d.map { compact($0) } ?? "–",
                         title: "متوسط القراءات (30 يومًا)", symbol: "eye")
            }
            HStack(spacing: DeskLayout.space12) {
                statTile(value: "\(agency.publishedArticles)", title: "إجمالي المنشور", symbol: "newspaper")
                statTile(value: "\(agency.openRequests)", title: "طلبات مفتوحة", symbol: "envelope",
                         tone: agency.openRequests > 0 ? .warning : .neutral)
            }

            if model.canDecide, let manage {
                AgencyManageSection(agencyID: agencyID, manage: manage) { editing = true }
            }

            infoGroup(agency)

            if !detail.campaigns.isEmpty {
                group(title: "الحملات الجارية") {
                    ForEach(detail.campaigns) { campaign in
                        row(title: campaign.name, trailing: "\(campaign.articleCount) خبر", symbol: "megaphone")
                    }
                }
            }
            if !detail.editors.isEmpty {
                group(title: "محررو سبق للوكالة") {
                    ForEach(detail.editors) { editor in
                        row(title: editor.name, trailing: nil, symbol: "person")
                    }
                }
            }
            group(title: "آخر الأخبار") {
                if detail.recentArticles.isEmpty {
                    Text("لا توجد أخبار بعد.")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .padding(14)
                } else {
                    ForEach(detail.recentArticles) { article in
                        articleRow(article)
                    }
                }
                Divider().overlay(DeskTheme.hairline)
                NavigationLink(value: AgencyRoute.news(agencyID: agencyID, agencyName: agency.agencyName)) {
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
        }
        .padding(DeskLayout.pageMargin)
        .padding(.bottom, DeskLayout.tabBarClearance)
    }

    private func packageTile(_ agency: StaffPublisherDetail.Agency) -> some View {
        HStack(spacing: DeskLayout.space16) {
            CreditRing(credit: agency.activeCredit, size: 84)
            VStack(alignment: .leading, spacing: 4) {
                Text("الباقة").deskText(DeskType.tag).foregroundStyle(DeskTheme.textSecondary)
                if let credit = agency.activeCredit {
                    Text(credit.packageName ?? (credit.isUnlimited ? "باقة مفتوحة" : "باقة محددة"))
                        .deskText(DeskType.sectionHeading)
                        .foregroundStyle(DeskTheme.textPrimary)
                    Text(credit.isUnlimited ? "لا حدّ لعدد الأخبار"
                         : "يبقى \(credit.remainingCredits) من \(credit.totalCredits) خبر")
                        .deskText(DeskType.excerpt)
                        .foregroundStyle(DeskTheme.textSecondary)
                    if let expiry = credit.expiryDate {
                        Text("تنتهي \(PubDate.day(expiry))")
                            .deskText(DeskType.meta)
                            .foregroundStyle(DeskTheme.textTertiary)
                    }
                } else {
                    Text("لا توجد باقة نشطة")
                        .deskText(DeskType.sectionHeading)
                        .foregroundStyle(DeskTheme.danger)
                    Text("لن يمر تعميد أي خبر حتى تُفعّل باقة.")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(DeskLayout.space16)
        .background(
            LinearGradient(colors: [DeskTheme.heroStart, PubColor.lavender],
                           startPoint: .topTrailing, endPoint: .bottomLeading),
            in: RoundedRectangle(cornerRadius: DeskRadius.large, style: .continuous))
    }

    private func statTile(value: String, title: String, symbol: String, tone: DeskTone = .info) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Image(systemName: symbol)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(tone.ink)
                .frame(width: 30, height: 30)
                .background(tone.tileFill, in: RoundedRectangle(cornerRadius: 9))
            Text(verbatim: value)
                .deskText(DeskType.statValue)
                .monospacedDigit()
                .foregroundStyle(DeskTheme.textPrimary)
            Text(title)
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
                .lineLimit(2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .deskCard(radius: DeskRadius.large, padding: 14)
        .accessibilityElement(children: .combine)
    }

    private func infoGroup(_ agency: StaffPublisherDetail.Agency) -> some View {
        group(title: "بيانات الوكالة") {
            if let contact = agency.contactPerson, !contact.isEmpty {
                row(title: "مسؤول التواصل", trailing: contact, symbol: "person.text.rectangle")
            }
            if let auto = agency.autoPublish {
                row(title: "نشر الأخبار", trailing: auto ? "فوري" : "بمراجعة سبق", symbol: "checkmark.seal")
            }
            if let ends = agency.publishingEndsAt {
                row(title: "نهاية فترة النشر", trailing: PubDate.day(ends), symbol: "calendar.badge.clock")
            }
            row(title: "نشر التغريدات", trailing: socialMode(agency.socialPublishMode), symbol: "bubble.left")
            if let created = agency.createdAt {
                row(title: "انضمت", trailing: PubDate.day(created), symbol: "clock")
            }
        }
    }

    private func socialMode(_ mode: String?) -> String {
        switch mode {
        case "direct": return "مباشر"
        case "approval": return "بعد موافقة سبق"
        case "off", nil: return "غير مفعّل"
        default: return mode ?? "—"
        }
    }

    private func group<Content: View>(title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title)
                .deskText(DeskType.metaEmphasis)
                .foregroundStyle(DeskTheme.textSecondary)
                .padding(.top, 8)
            VStack(spacing: 0) { content() }
                .background(DeskCardBackground(radius: DeskRadius.large))
        }
    }

    private func row(title: String, trailing: String?, symbol: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: symbol)
                .foregroundStyle(DeskTheme.link)
                .frame(width: 24)
            Text(title)
                .deskText(DeskType.excerpt)
                .foregroundStyle(DeskTheme.textPrimary)
            Spacer()
            if let trailing {
                Text(trailing)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .lineLimit(1)
            }
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func articleRow(_ article: StaffPublisherDetail.Article) -> some View {
        let pending = article.status == "draft" && article.publisherStatus == "pending"
        let body = HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text(article.title)
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                HStack(spacing: 6) {
                    PubTag(text: statusLabel(article), tone: statusTone(article))
                    if let date = article.publishedAt {
                        Text(PubDate.day(date)).deskText(DeskType.timestamp).foregroundStyle(DeskTheme.textTertiary)
                    }
                    if article.views > 0 {
                        Label(compact(article.views), systemImage: "eye")
                            .deskText(DeskType.timestamp)
                            .foregroundStyle(DeskTheme.textTertiary)
                    }
                }
            }
            Spacer()
            if pending {
                Image(systemName: "chevron.left").foregroundStyle(DeskTheme.textTertiary)
            }
        }
        .padding(14)
        .contentShape(Rectangle())

        if pending {
            NavigationLink(value: QueueRoute.article(article.id)) { body }
                .buttonStyle(.plain)
        } else {
            body
        }
    }

    private func statusLabel(_ article: StaffPublisherDetail.Article) -> String {
        if article.status == "published" { return "منشور" }
        if article.status == "scheduled" { return "مجدول" }
        if article.status == "archived" { return "محذوف" }
        switch article.publisherStatus {
        case "pending": return "بانتظار المراجعة"
        case "needs_changes": return "أُعيد للوكالة"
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

    private func load() async {
        do {
            detail = try await model.client.publisherAgency(id: agencyID)
            error = nil
        } catch {
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
        await loadInsights()
        guard model.canDecide else { return }
        // The file still opens if this fails; the section simply stays hidden.
        if let fresh = try? await model.client.publisherManage(id: agencyID) { manage = fresh }
    }

    private func loadInsights() async {
        insightsLoading = true
        defer { insightsLoading = false }
        do {
            insights = try await model.client.publisherAgencyInsights(id: agencyID)
            insightsError = nil
            insightsUnsupported = false
        } catch let apiError as StaffAPIError {
            // This route is additive. A pre-insights server is still a valid
            // publisher server, so omit only this optional section on 404.
            if case .notFound = apiError {
                insights = nil
                insightsError = nil
                insightsUnsupported = true
            } else if !model.handle(apiError) {
                insightsError = PublishersModel.message(for: apiError)
            }
        } catch {
            insightsError = PublishersModel.message(for: error)
        }
    }
}
