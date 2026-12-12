import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «الوكالات» (mockup 4, 2026-12-12): «نبض الوكالات» with the health bar as the
/// filter, «تحتاج قرارك» cards with one action each, then every agency with its
/// credit bar and 14 days of publishing.
struct AgenciesView: View {
    @Binding var path: NavigationPath
    @Environment(PublishersModel.self) private var model

    @State private var agencies: [StaffPublisherAgency]?
    @State private var error: String?
    @State private var query = ""
    @State private var bucket: AgencyBucket?

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space12) {
                    PubHeader(title: "الوكالات")
                    if let agencies {
                        pulseCard(agencies)
                        attentionStrip(agencies)
                        searchField
                        listSection(agencies)
                    } else if let error {
                        PubEmptyState(title: "تعذر التحميل", message: error) { Task { await load() } }
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
                    }
                }
                .padding(.horizontal, DeskLayout.pageMargin)
                .padding(.top, DeskLayout.space8)
                .padding(.bottom, DeskLayout.tabBarClearance)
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
            bucket = .attention
            model.showAttention = false
        }
        .task(id: model.dataVersion) { await load() }
    }

    // MARK: - «نبض الوكالات»

    private func pulseCard(_ list: [StaffPublisherAgency]) -> some View {
        let pulses = list.compactMap(\.pulse)
        let month = pulses.reduce(0) { $0 + $1.publishedThisMonth }
        let previous = pulses.reduce(0) { $0 + $1.publishedPreviousPeriod }
        let needing = list.filter { AgencyBucket($0) == .attention }.count
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    if pulses.isEmpty {
                        // Older server: no «نبض» yet, show the agencies count instead.
                        Text("وكالات «ناشرو سبق»").deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textSecondary)
                        bigNumber(list.count, unit: "وكالة")
                    } else {
                        Text("نشرت الوكالات هذا الشهر").deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textSecondary)
                        bigNumber(month, unit: month > 10 || month == 0 ? "خبرًا" : "أخبار")
                        deltaLine(month - previous)
                    }
                }
                Spacer(minLength: 0)
                PulseBot(bubble: ArabicCount.needYou(needing))
            }
            healthBar(list).padding(.top, 14)
            Text(bucket == nil ? "اضغط لونًا لتصفية القائمة" : "اضغط اللون نفسه لعرض الكل")
                .deskText(DeskType.timestamp)
                .foregroundStyle(DeskTheme.textTertiary)
                .padding(.top, 8)
        }
        .padding(DeskLayout.space16)
        .background(
            LinearGradient(colors: [DeskTheme.heroStart, PubColor.lavender],
                           startPoint: .topTrailing, endPoint: .bottomLeading),
            in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private func bigNumber(_ value: Int, unit: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(verbatim: "\(value)")
                .font(DeskFonts.app(size: 44, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(DeskTheme.textPrimary)
            Text(unit).deskText(DeskType.excerpt).foregroundStyle(DeskTheme.textSecondary)
        }
    }

    @ViewBuilder
    private func deltaLine(_ delta: Int) -> some View {
        let text: String = delta == 0 ? "مثل الفترة نفسها الشهر الماضي"
            : "\(delta > 0 ? "▲" : "▼") \(abs(delta)) عن الفترة نفسها الشهر الماضي"
        Text(text)
            .deskText(DeskType.metaEmphasis)
            .foregroundStyle(delta < 0 ? DeskTheme.danger : delta > 0 ? DeskTheme.success : DeskTheme.textSecondary)
    }

    private func healthBar(_ list: [StaffPublisherAgency]) -> some View {
        let counts = Dictionary(grouping: list, by: AgencyBucket.init).mapValues(\.count)
        let shown = AgencyBucket.allCases.filter { (counts[$0] ?? 0) > 0 }
        return GeometryReader { geo in
            // Each segment's width follows its share of the agencies, never below 58pt.
            let gaps = CGFloat(max(0, shown.count - 1)) * 4
            let floor: CGFloat = 58
            let spare = max(0, geo.size.width - gaps - floor * CGFloat(shown.count))
            let total = CGFloat(max(1, list.count))
            HStack(spacing: 4) {
                ForEach(shown, id: \.self) { item in
                    let count = counts[item] ?? 0
                    segment(item, count: count)
                        .frame(width: floor + spare * CGFloat(count) / total)
                }
            }
        }
        .frame(height: 44)
    }

    private func segment(_ item: AgencyBucket, count: Int) -> some View {
        Button {
            withAnimation(.easeInOut(duration: 0.2)) { bucket = bucket == item ? nil : item }
        } label: {
            VStack(alignment: .leading, spacing: 0) {
                Text(verbatim: "\(count)")
                    .font(DeskFonts.app(size: 15, weight: .bold))
                    .monospacedDigit()
                Text(item.short)
                    .font(DeskFonts.app(size: 10.5, weight: .semibold))
                    .lineLimit(1)
                    .fixedSize()
            }
            .foregroundStyle(.white)
            .padding(.horizontal, 10)
            .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            .background(item.color, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .opacity(bucket == nil || bucket == item ? 1 : 0.38)
            .overlay {
                if bucket == item {
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .stroke(DeskTheme.buttonBlue, lineWidth: 2)
                        .padding(-3)
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(item.listTitle): \(count)")
        .accessibilityAddTraits(bucket == item ? .isSelected : [])
    }

    // MARK: - «تحتاج قرارك»

    @ViewBuilder
    private func attentionStrip(_ list: [StaffPublisherAgency]) -> some View {
        let needing = list.filter { AgencyBucket($0) == .attention }
            .sorted { $0.health.attentionRank < $1.health.attentionRank }
        if !needing.isEmpty {
            let requests = list.reduce(0) { $0 + $1.openRequests }
            HStack(alignment: .firstTextBaseline) {
                Text("تحتاج قرارك").deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textSecondary)
                Spacer()
                if requests > 0 {
                    Button("الطلبات (\(requests))") { model.destination = .request(nil) }
                        .deskText(DeskType.metaEmphasis)
                        .foregroundStyle(DeskTheme.link)
                }
            }
            .padding(.top, 6)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 10) {
                    ForEach(needing) { agency in attentionCard(agency) }
                }
                .padding(.horizontal, DeskLayout.pageMargin)
                .padding(.vertical, 3)
            }
            .padding(.horizontal, -DeskLayout.pageMargin)
        }
    }

    private func attentionCard(_ agency: StaffPublisherAgency) -> some View {
        let severe = agency.health == .creditsOut || agency.health == .packageExpired || agency.health == .windowEnded
        return VStack(alignment: .leading, spacing: 8) {
            Button { path.append(agency.id) } label: {
                HStack(spacing: 8) {
                    AgencyAvatar(name: agency.agencyName, logoURL: agency.logoUrl, size: 32)
                    Text(agency.agencyName)
                        .font(DeskFonts.app(size: 14, weight: .bold))
                        .foregroundStyle(DeskTheme.textPrimary)
                        .lineLimit(1)
                }
            }
            .buttonStyle(.plain)
            Text(reason(agency))
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
                .lineLimit(3)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, minHeight: 50, alignment: .topLeading)
            action(agency)
        }
        .padding(12)
        .frame(width: 214, alignment: .leading)
        .background(DeskTheme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(alignment: .top) {
            UnevenRoundedRectangle(topLeadingRadius: 18, topTrailingRadius: 18)
                .fill(severe ? PulseColor.red : PulseColor.amber)
                .frame(height: 3)
        }
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .shadow(color: DeskTheme.shadow, radius: 5, y: 3)
    }

    @ViewBuilder
    private func action(_ agency: StaffPublisherAgency) -> some View {
        if agency.openRequests > 0 {
            Button("افتح الطلب") { model.destination = .request(nil) }
                .buttonStyle(PillButtonStyle(kind: .soft))
        } else if model.canDecide {
            Button(agency.health == .windowEnded ? "مدّد فترة النشر" : "جدّد الباقة") {
                path.append(agency.id)
                if agency.health != .windowEnded { path.append(AgencyRoute.packages(agencyID: agency.id)) }
            }
            .buttonStyle(PillButtonStyle(kind: .primary))
        } else {
            Button("افتح الملف") { path.append(agency.id) }
                .buttonStyle(PillButtonStyle(kind: .soft))
        }
    }

    private func reason(_ agency: StaffPublisherAgency) -> String {
        let requestNote = agency.openRequests > 0 ? " وطلبت الوكالة ما ينتظرك." : ""
        switch agency.health {
        case .creditsOut:
            return "نفد الرصيد، ولن يُنشر لها خبر حتى تُجدَّد الباقة." + requestNote
        case .packageExpired:
            return "انتهت الباقة، ولن يُنشر لها خبر حتى تُفعَّل باقة جديدة." + requestNote
        case .windowEnded:
            return "انتهت فترة النشر المسموحة لها." + requestNote
        case .expiringSoon:
            var parts: [String] = []
            if let credit = agency.activeCredit, !credit.isUnlimited {
                parts.append("يبقى \(ArabicCount.news(credit.remainingCredits)) من \(credit.totalCredits)")
            }
            if let expiry = agency.activeCredit?.expiryDate {
                parts.append("وتنتهي الباقة \(PubDate.day(expiry))")
            }
            return (parts.isEmpty ? "الباقة قرب الانتهاء" : parts.joined(separator: " ")) + "." + requestNote
        default:
            return agency.health.badge ?? "تحتاج مراجعة."
        }
    }

    // MARK: - The list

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
        .padding(.top, 4)
    }

    @ViewBuilder
    private func listSection(_ all: [StaffPublisherAgency]) -> some View {
        let list = filtered(all)
        HStack(alignment: .firstTextBaseline) {
            Text(bucket?.listTitle ?? "كل الوكالات").deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textSecondary)
            Spacer()
            Text("الأكثر نشرًا أولًا").deskText(DeskType.meta).foregroundStyle(DeskTheme.textTertiary)
        }
        .padding(.top, 6)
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
            .padding(.vertical, 2)
            .background(DeskCardBackground(radius: 22))
        }
    }

    private func filtered(_ list: [StaffPublisherAgency]) -> [StaffPublisherAgency] {
        let needle = query.trimmingCharacters(in: .whitespaces)
        return list
            .filter { bucket == nil || AgencyBucket($0) == bucket }
            .filter { needle.isEmpty || $0.agencyName.localizedCaseInsensitiveContains(needle) }
            .sorted { a, b in
                let sa = AgencyBucket(a) == .stopped, sb = AgencyBucket(b) == .stopped
                if sa != sb { return !sa }
                let pa = a.pulse?.publishedThisMonth ?? 0, pb = b.pulse?.publishedThisMonth ?? 0
                if pa != pb { return pa > pb }
                return a.agencyName.localizedCompare(b.agencyName) == .orderedAscending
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

private extension StaffPublisherHealth {
    /// Most urgent first in «تحتاج قرارك».
    var attentionRank: Int {
        switch self {
        case .creditsOut: return 0
        case .packageExpired: return 1
        case .windowEnded: return 2
        case .expiringSoon: return 3
        default: return 4
        }
    }
}

private struct AgencyRow: View {
    let agency: StaffPublisherAgency

    private var bucket: AgencyBucket { AgencyBucket(agency) }

    var body: some View {
        HStack(spacing: 12) {
            AgencyAvatar(name: agency.agencyName, logoURL: agency.logoUrl, size: 44)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 6) {
                    Circle().fill(bucket.color).frame(width: 8, height: 8)
                    Text(agency.agencyName)
                        .deskText(DeskType.rowTitle)
                        .fontWeight(.semibold)
                        .foregroundStyle(DeskTheme.textPrimary)
                        .lineLimit(1)
                }
                CreditBar(credit: agency.activeCredit, stopped: bucket == .stopped)
                    .padding(.top, 8)
                HStack(spacing: 8) {
                    creditText
                    Spacer(minLength: 4)
                    Text(monthText)
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .lineLimit(1)
                }
                .padding(.top, 5)
            }
            if let days = agency.pulse?.last14Days, days.count > 1 {
                Sparkline(values: days, color: bucket == .stopped ? PulseColor.grey : DeskTheme.buttonBlue)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .opacity(bucket == .stopped ? 0.6 : 1)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var creditText: some View {
        if bucket == .stopped {
            Text("متوقفة").deskText(DeskType.meta).foregroundStyle(DeskTheme.textSecondary)
        } else if let credit = agency.activeCredit {
            if credit.isUnlimited {
                Text("∞ باقة مفتوحة").deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.teal)
            } else if credit.remainingCredits == 0 {
                Text("نفد الرصيد").deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.danger)
            } else {
                (Text(verbatim: "\(credit.remainingCredits)").bold().foregroundStyle(DeskTheme.textPrimary)
                 + Text(" من \(credit.totalCredits) متبقية"))
                    .deskText(DeskType.meta)
                    .monospacedDigit()
                    .foregroundStyle(DeskTheme.textSecondary)
                    .lineLimit(1)
            }
        } else {
            Text(agency.health.badge ?? "بلا باقة").deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.danger)
        }
    }

    private var monthText: String {
        guard let pulse = agency.pulse else {
            return agency.publishedArticles == 0 ? "لم تنشر بعد" : "نشرت \(ArabicCount.news(agency.publishedArticles))"
        }
        return pulse.publishedThisMonth == 0 ? "لم تنشر هذا الشهر" : "\(pulse.publishedThisMonth) هذا الشهر"
    }
}
