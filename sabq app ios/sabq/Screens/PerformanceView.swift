import SwiftUI
import Combine

// «أداء أخباري» / «أدائي» (2026-10-31، النموذج المعتمد):
// طلب واحد GET /api/v1/editorial/performance، والصفحة تفتح فورًا بآخر
// أرقام محفوظة ثم تتحدث. بطاقة مشاهدات واحدة كبيرة بخط 30 يومًا، والتفاعل
// في سطر واحد، ثم أكثر الأخبار قراءة، وحالة الأخبار، والنشاط، وتعليق القرّاء.

// MARK: - Model

nonisolated struct ContributorPerformance: Codable {
    struct Day: Codable, Hashable {
        let date: String
        let views: Int
    }
    struct TopArticle: Codable, Identifiable {
        let id: String
        let title: String
        let slug: String?
        let imageUrl: String?
        let views: Int
        let likes: Int
        let comments: Int
    }
    struct StatusCounts: Codable {
        let published: Int
        let pending: Int
        let needsChanges: Int
        let scheduled: Int
        let draft: Int
    }
    struct Activity: Codable {
        let thisWeekCount: Int
        let lastPublishedAt: String?
    }
    struct Comment: Codable {
        let content: String
        let articleTitle: String
    }

    let role: String
    let period: String
    let generatedAt: String
    let views: Int
    let viewsTrendPct: Int?
    let publishedInPeriod: Int
    let series: [Day]
    let peak: Day?
    let likes: Int
    let comments: Int
    let bookmarks: Int
    let newFollowers: Int
    let topArticles: [TopArticle]
    let statusCounts: StatusCounts
    let activity: Activity
    let featuredComment: Comment?
}

enum PerformancePeriod: String, CaseIterable, Identifiable {
    case week = "7"
    case month = "30"
    case all

    var id: String { rawValue }
    var title: String {
        switch self {
        case .week: return "7 أيام"
        case .month: return "30 يومًا"
        case .all: return "كل الوقت"
        }
    }
    var spanText: String {
        switch self {
        case .week: return "خلال 7 أيام"
        case .month: return "خلال 30 يومًا"
        case .all: return "منذ البداية"
        }
    }
}

// MARK: - ViewModel

@MainActor
final class PerformanceViewModel: ObservableObject {
    @Published var period: PerformancePeriod = .month
    @Published var data: ContributorPerformance?
    @Published var refreshing = false
    @Published var error: EditorialError?

    /// «الأحدث يفوز»: رد فترة قديمة أو حساب سابق لا يكتب فوق الحالي.
    private let gate = EditorialRequestGate<PerformancePeriod>()
    private var loadTask: Task<Void, Never>?
    /// الحساب الذي تخصه `data` المعروضة.
    private var dataAccountId: String?

    /// تبديل الفترة: يلغي طلب الفترة السابقة ويبدأ طلبًا جديدًا.
    func select(_ newPeriod: PerformancePeriod) {
        guard newPeriod != period else { return }
        period = newPeriod
        loadTask?.cancel()
        loadTask = Task { await load() }
    }

    /// تغيّر الحساب (خروج/دخول بحساب آخر): لا يبقى شيء من أرقام السابق.
    func accountChanged() {
        loadTask?.cancel()
        data = nil
        error = nil
        dataAccountId = nil
        loadTask = Task { await load() }
    }

    func load() async {
        // هوية الطلب تُثبَّت قبل await: الحساب والفترة والتسلسل.
        let accountId = EditorialAccountScope.currentId
        let requested = period
        let ticket = gate.begin(requested)
        defer { if gate.latestSequence == ticket.sequence { refreshing = false } }

        if dataAccountId != accountId {
            data = nil
            error = nil
        }
        if data == nil || data?.period != requested.rawValue {
            data = accountId.flatMap { PerformanceSnapshotCache.read(accountId: $0, period: requested.rawValue) }
            dataAccountId = accountId
        }
        refreshing = true
        error = nil
        do {
            let fresh = try await EditorialAPI.performance(period: requested.rawValue)
            guard gate.accepts(ticket, currentKey: period) else { return }
            data = fresh
            dataAccountId = accountId
            // يُحفظ تحت الفترة المطلوبة والحساب الذي بدأ الطلب، لا الحاليين بعد await.
            if let accountId {
                PerformanceSnapshotCache.write(fresh, accountId: accountId, period: requested.rawValue)
            }
        } catch {
            guard gate.accepts(ticket, currentKey: period), !Task.isCancelled else { return }
            self.error = (error as? EditorialError) ?? .message("تعذر تحميل الأداء")
        }
    }
}

// MARK: - View

struct PerformanceView: View {
    /// داخل «لوحة الكاتب» (تبويب «أدائي») تُخفى الترويسة.
    var embedded = false

    @StateObject private var vm = PerformanceViewModel()
    @Environment(AuthStore.self) private var authStore

    private let heroStart = Color(red: 0xE2 / 255, green: 0xF2 / 255, blue: 0xFD / 255)
    private let heroEnd = Color(red: 0xEE / 255, green: 0xF1 / 255, blue: 0xFE / 255)
    private let softBlue = Color(red: 0xE6 / 255, green: 0xF4 / 255, blue: 0xFD / 255)
    private let hairline = Color(red: 0xEE / 255, green: 0xF2 / 255, blue: 0xF6 / 255)
    private let neutralBar = Color(red: 0xC4 / 255, green: 0xCF / 255, blue: 0xDB / 255)

    var body: some View {
        ScrollView(showsIndicators: false) {
            // ترتيب ثابت (طلبه 12-07): الفترة، المشاهدات، التفاعل، حالة المقالات،
            // الأكثر قراءة، النشاط، تعليق القرّاء. سطح واحد بنفس شكل لوحات التحرير.
            VStack(alignment: .leading, spacing: 22) {
                if !embedded { header }
                periodPicker
                if let data = vm.data {
                    hero(data)
                    engagementRow(data)
                    statusSection(data)
                    topArticlesSection(data)
                    activitySection(data)
                    if let comment = data.featuredComment { commentSection(comment) }
                    if !embedded && data.role != "writer" {
                        NavigationLink(value: MyNewsRoute()) {
                            Text("افتح «أخباري»")
                                .sabqText(SabqType.button)
                                .foregroundStyle(SabqTheme.primary)
                                .frame(maxWidth: .infinity, minHeight: 48)
                                .background(Capsule().fill(softBlue))
                        }
                        .buttonStyle(.plain)
                    }
                } else if let error = vm.error {
                    EditorialStatusView(error: error, loading: false) { Task { await vm.load() } }
                } else {
                    skeleton
                }
            }
            .padding(.horizontal, SabqLayout.pageMargin)
            .padding(.top, embedded ? 14 : SabqLayout.space8)
            // الشريط السفلي العائم يغطي آخر بطاقة؛ مسافة إضافية تكفي لظهورها كاملة.
            .padding(.bottom, SabqLayout.tabBarClearance + 32)
        }
        .background(Dash.canvas)
        .sabqRTL()
        .navigationTitle("")
        .navigationBarTitleDisplayMode(.inline)
        .task { await vm.load() }
        .refreshable { await vm.load() }
        .onChange(of: authStore.currentUser?.id) { _, _ in vm.accountChanged() }
    }

    // MARK: Header

    private var header: some View {
        HStack(alignment: .bottom) {
            VStack(alignment: .leading, spacing: 4) {
                Text(vm.data?.role == "writer" ? "لوحة الكاتب" : "لوحة المراسل")
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.textTertiary)
                Text(vm.data?.role == "writer" ? "أدائي" : "أداء أخباري")
                    .font(SabqFonts.app(size: 28, weight: .bold))
                    .foregroundStyle(SabqTheme.textPrimary)
                    .accessibilityAddTraits(.isHeader)
            }
            Spacer(minLength: 0)
            freshness
        }
    }

    @ViewBuilder
    private var freshness: some View {
        if vm.refreshing && vm.data != nil {
            Text("يحدّث الأرقام…")
                .sabqText(SabqType.tag)
                .foregroundStyle(SabqTheme.primary)
                .padding(.horizontal, SabqLayout.space12)
                .padding(.vertical, 6)
                .background(Capsule().fill(softBlue))
        } else if vm.error != nil && vm.data != nil {
            Text("آخر أرقام محفوظة")
                .sabqText(SabqType.tag)
                .foregroundStyle(SabqTheme.warning)
        }
    }

    /// مقطع واحد بثلاث خانات متساوية داخل كبسولة بيضاء (بلا ظلال تُقصّ تحت الشريط).
    private var periodPicker: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 4) {
                ForEach(PerformancePeriod.allCases) { period in
                    let selected = vm.period == period
                    Button {
                        guard !selected else { return }
                        vm.select(period)
                    } label: {
                        Text(period.title)
                            .font(SabqFonts.app(size: 13, weight: selected ? .semibold : .regular))
                            .foregroundStyle(selected ? Color.white : SabqTheme.textPrimary)
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                            .frame(maxWidth: .infinity, minHeight: 38)
                            .background(Capsule(style: .continuous).fill(selected ? Dash.blue : Color.clear))
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            .padding(4)
            .background(Capsule(style: .continuous).fill(SabqTheme.surface))
            .shadow(color: Dash.shadow, radius: 4, x: 0, y: 1)
            if embedded { freshness }
        }
    }

    // MARK: Hero

    private func hero(_ data: ContributorPerformance) -> some View {
        VStack(alignment: .leading, spacing: SabqLayout.space12) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(data.role == "writer" ? "مشاهدات مقالاتي" : "مشاهدات أخباري")
                        .sabqText(SabqType.meta)
                        .foregroundStyle(SabqTheme.textSecondary)
                    Text(data.views.formatted(.number.locale(Locale(identifier: "en_US"))))
                        .font(SabqFonts.app(size: 40, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(SabqTheme.textPrimary)
                    Text(publishedLine(data))
                        .sabqText(SabqType.meta)
                        .foregroundStyle(SabqTheme.textSecondary)
                }
                Spacer(minLength: SabqLayout.space8)
                if let trend = data.viewsTrendPct {
                    Text(trend >= 0 ? "+\(trend)% عن الفترة السابقة" : "\(trend)% عن الفترة السابقة")
                        .sabqText(SabqType.tag)
                        .foregroundStyle(trend >= 0 ? SabqTheme.success : SabqTheme.warning)
                        .padding(.horizontal, SabqLayout.space12)
                        .padding(.vertical, 6)
                        .background(Capsule().fill(SabqTheme.surface.opacity(0.85)))
                }
            }
            PerformanceSparkline(values: data.series.map(\.views), peakIndex: peakIndex(data))
                .frame(height: 70)
                .accessibilityLabel("المشاهدات اليومية")
            HStack {
                Text(dayLabel(data.series.first?.date))
                Spacer()
                if let peak = data.peak {
                    Text("الذروة: \(peak.views) يوم \(dayLabel(peak.date))")
                        .foregroundStyle(SabqTheme.primary)
                        .fontWeight(.semibold)
                }
                Spacer()
                Text("اليوم")
            }
            .sabqText(SabqType.tag)
            .foregroundStyle(SabqTheme.textTertiary)
        }
        .padding(20)
        .background(
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .fill(LinearGradient(colors: [Dash.heroStart, Dash.heroEnd], startPoint: .topLeading, endPoint: .bottomTrailing))
        )
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Color.white.opacity(0.9), lineWidth: 1))
    }

    private func publishedLine(_ data: ContributorPerformance) -> String {
        let noun = data.role == "writer" ? "مقال" : "خبر"
        let count = data.publishedInPeriod
        let counted = count == 1 ? "\(noun) واحد منشور" : count == 2 ? (data.role == "writer" ? "مقالين منشورين" : "خبرين منشورين") : "\(count) \(noun) منشور"
        return "من \(counted) \(vm.period.spanText)"
    }

    private func peakIndex(_ data: ContributorPerformance) -> Int? {
        guard let peak = data.peak else { return nil }
        return data.series.firstIndex(of: peak)
    }

    // MARK: Engagement

    /// أربع خانات (2×2): أيقونة بلون هادئ، الرقم، ثم اسمه.
    private func engagementRow(_ data: ContributorPerformance) -> some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible())], spacing: 10) {
            engagementCell(data.likes, "إعجاب", icon: "heart.fill", tone: .red)
            engagementCell(data.comments, "تعليق", icon: "text.bubble.fill", tone: .blue)
            engagementCell(data.bookmarks, "حفظ", icon: "bookmark.fill", tone: .amber)
            engagementCell(data.newFollowers, vm.period == .all ? "متابع" : "متابع جديد", icon: "person.fill.badge.plus", tone: .green)
        }
    }

    private func engagementCell(_ value: Int, _ label: String, icon: String, tone: Dash.Tone) -> some View {
        HStack(spacing: 10) {
            Image(systemName: icon)
                .font(SabqFonts.app(size: 14, weight: .semibold))
                .foregroundStyle(tone.fg)
                .frame(width: 36, height: 36)
                .background(Circle().fill(tone.bg))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                Text(value.formatted(.number.locale(Locale(identifier: "en_US"))))
                    .font(SabqFonts.app(size: 20, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(value == 0 ? SabqTheme.textTertiary : SabqTheme.textPrimary)
                Text(label)
                    .font(SabqFonts.app(size: 12))
                    .foregroundStyle(SabqTheme.textSecondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .dashSurface()
        .accessibilityElement(children: .combine)
    }

    // MARK: Top articles

    @ViewBuilder
    private func topArticlesSection(_ data: ContributorPerformance) -> some View {
        if !data.topArticles.isEmpty {
            VStack(alignment: .leading, spacing: 10) {
                sectionTitle(data.role == "writer" ? "أكثر مقالاتي قراءة" : "أكثر أخباري قراءة")
                VStack(spacing: 0) {
                    let top = max(data.topArticles.first?.views ?? 1, 1)
                    ForEach(Array(data.topArticles.enumerated()), id: \.element.id) { index, article in
                        topRow(article, index: index, maxViews: top, isWriter: data.role == "writer")
                        if index < data.topArticles.count - 1 {
                            Rectangle().fill(hairline).frame(height: 1)
                        }
                    }
                }
                .background(surface)
            }
        }
    }

    @ViewBuilder
    private func topRow(_ article: ContributorPerformance.TopArticle, index: Int, maxViews: Int, isWriter: Bool) -> some View {
        let content = HStack(alignment: .top, spacing: SabqLayout.space12) {
            Text("\(index + 1)")
                .font(SabqFonts.app(size: 13, weight: .bold))
                .foregroundStyle(index == 0 ? SabqTheme.onAction : SabqTheme.primary)
                .frame(width: 26, height: 26)
                .background(Circle().fill(index == 0 ? SabqTheme.actionFill : softBlue))
            VStack(alignment: .leading, spacing: 6) {
                Text(article.title)
                    .sabqText(SabqType.rowTitle)
                    .foregroundStyle(SabqTheme.textPrimary)
                    .multilineTextAlignment(.leading)
                    .lineLimit(2)
                GeometryReader { proxy in
                    ZStack(alignment: .leading) {
                        Capsule().fill(softBlue)
                        Capsule()
                            .fill(index == 0 ? SabqTheme.actionFill : SabqTheme.primary.opacity(0.55))
                            .frame(width: max(6, proxy.size.width * CGFloat(article.views) / CGFloat(maxViews)))
                    }
                }
                .frame(height: 6)
                .accessibilityHidden(true)
                Text("\(article.views) مشاهدة · \(article.likes) إعجاب · \(article.comments) تعليق")
                    .sabqText(SabqType.tag)
                    .foregroundStyle(SabqTheme.textTertiary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(14)
        .contentShape(Rectangle())

        if let slug = article.slug, !slug.isEmpty {
            if isWriter {
                NavigationLink(value: OpinionSlugRoute(slug: slug)) { content }.buttonStyle(.plain)
            } else {
                NavigationLink(value: ArticleSlugRoute(slug: slug)) { content }.buttonStyle(.plain)
            }
        } else {
            content
        }
    }

    // MARK: Status

    /// شريط مكدس واحد، ثم صف لكل حالة (ما فيه عدد أولًا، والصفر باهت).
    private func statusSection(_ data: ContributorPerformance) -> some View {
        let c = data.statusCounts
        let all: [StatusPart] = [
            StatusPart(title: EditorialStates.filterPublished, count: c.published, color: SabqTheme.success),
            StatusPart(title: EditorialStates.filterPending, count: c.pending, color: SabqTheme.primary),
            StatusPart(title: EditorialStates.filterNeedsChanges, count: c.needsChanges, color: SabqTheme.warning),
            StatusPart(title: EditorialStates.filterScheduled, count: c.scheduled, color: SabqTheme.teal),
            StatusPart(title: EditorialStates.filterDraft, count: c.draft, color: neutralBar),
        ]
        let parts = all.filter { $0.count > 0 } + all.filter { $0.count == 0 }
        let sum = all.reduce(0) { $0 + $1.count }
        let total = max(sum, 1)
        return VStack(alignment: .leading, spacing: 10) {
            sectionTitle(data.role == "writer" ? "مقالاتي الآن" : "أخباري الآن", trailing: "\(sum) إجمالًا")
            VStack(spacing: 0) {
                GeometryReader { proxy in
                    HStack(spacing: 3) {
                        ForEach(parts.filter { $0.count > 0 }) { part in
                            Capsule()
                                .fill(part.color)
                                .frame(width: max(8, (proxy.size.width - 12) * CGFloat(part.count) / CGFloat(total)))
                        }
                        if sum == 0 { Capsule().fill(hairline) }
                    }
                }
                .frame(height: 10)
                .padding(.horizontal, 14)
                .padding(.top, 14)
                .padding(.bottom, 6)
                .accessibilityHidden(true)
                ForEach(parts) { part in
                    HStack(spacing: 10) {
                        Circle().fill(part.count == 0 ? hairline : part.color).frame(width: 10, height: 10)
                        Text(part.title)
                            .font(SabqFonts.app(size: 14))
                            .foregroundStyle(part.count == 0 ? SabqTheme.textTertiary : SabqTheme.textPrimary)
                        Spacer(minLength: 4)
                        Text("\(part.count)")
                            .font(SabqFonts.app(size: 15, weight: .bold))
                            .monospacedDigit()
                            .foregroundStyle(part.count == 0 ? SabqTheme.textTertiary : SabqTheme.textPrimary)
                    }
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .overlay(alignment: .top) {
                        if part.id != parts.first?.id { Rectangle().fill(hairline).frame(height: 1).padding(.horizontal, 14) }
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            .padding(.bottom, 4)
            .dashSurface()
        }
    }

    // MARK: Activity

    private func activitySection(_ data: ContributorPerformance) -> some View {
        let noun = data.role == "writer" ? "مقال" : "خبر"
        let week = data.activity.thisWeekCount
        return VStack(alignment: .leading, spacing: 10) {
            sectionTitle("نشاطي")
            VStack(spacing: 0) {
                activityRow(icon: "calendar", tint: SabqTheme.primary, title: "نشرت هذا الأسبوع",
                            value: week == 0 ? "لا شيء بعد" : week == 1 ? "\(noun) واحد" : "\(week)")
                Rectangle().fill(hairline).frame(height: 1)
                activityRow(icon: "clock", tint: SabqTheme.success, title: data.role == "writer" ? "آخر مقال نُشر" : "آخر خبر نُشر",
                            value: lastPublished(data.activity.lastPublishedAt))
            }
            .background(surface)
        }
    }

    private func activityRow(icon: String, tint: Color, title: String, subtitle: String? = nil, value: String) -> some View {
        HStack(spacing: SabqLayout.space12) {
            Image(systemName: icon)
                .font(SabqFonts.app(size: 16, weight: .semibold))
                .foregroundStyle(tint)
                .frame(width: 36, height: 36)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(tint.opacity(0.12)))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .sabqText(SabqType.rowTitle)
                    .foregroundStyle(SabqTheme.textPrimary)
                if let subtitle {
                    Text(subtitle)
                        .sabqText(SabqType.tag)
                        .foregroundStyle(SabqTheme.textTertiary)
                }
            }
            Spacer(minLength: 8)
            Text(value)
                .sabqText(SabqType.metaEmphasis)
                .foregroundStyle(SabqTheme.textPrimary)
        }
        .padding(14)
        .accessibilityElement(children: .combine)
    }

    private func commentSection(_ comment: ContributorPerformance.Comment) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            sectionTitle("من القرّاء")
            VStack(alignment: .leading, spacing: 8) {
                Text("«\(comment.content)»")
                    .sabqText(SabqType.excerpt)
                    .foregroundStyle(SabqTheme.textPrimary)
                    .fixedSize(horizontal: false, vertical: true)
                Text("على: \(comment.articleTitle)")
                    .sabqText(SabqType.tag)
                    .foregroundStyle(SabqTheme.textTertiary)
                    .lineLimit(1)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(surface)
        }
    }

    // MARK: Skeleton

    private var skeleton: some View {
        VStack(spacing: SabqLayout.space16) {
            RoundedRectangle(cornerRadius: 22, style: .continuous)
                .fill(LinearGradient(colors: [heroStart, heroEnd], startPoint: .topTrailing, endPoint: .bottomLeading))
                .frame(height: 200)
            ForEach(0..<2, id: \.self) { _ in
                VStack(alignment: .leading, spacing: 14) {
                    Capsule().fill(hairline).frame(width: 180, height: 14)
                    Capsule().fill(hairline).frame(height: 14)
                    Capsule().fill(hairline).frame(width: 120, height: 14)
                }
                .padding(16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(surface)
            }
        }
        .redacted(reason: .placeholder)
        .accessibilityLabel("نجلب الأرقام")
    }

    // MARK: Helpers

    private var surface: some View {
        RoundedRectangle(cornerRadius: 18, style: .continuous)
            .fill(SabqTheme.surface)
            .shadow(color: Dash.shadow, radius: 5, x: 0, y: 2)
    }

    /// عنوان القسم: 16 عريض، ومعلومة صغيرة رمادية على الطرف الآخر إن وُجدت.
    private func sectionTitle(_ text: String, trailing: String? = nil) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(text)
                .font(SabqFonts.app(size: 16, weight: .bold))
                .foregroundStyle(SabqTheme.textPrimary)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            if let trailing {
                Text(trailing)
                    .font(SabqFonts.app(size: 12))
                    .monospacedDigit()
                    .foregroundStyle(SabqTheme.textSecondary)
            }
        }
        .padding(.horizontal, 4)
    }

    private static let dayParser: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()

    private static let dayPrinter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ar")
        f.calendar = Calendar(identifier: .gregorian)
        f.dateFormat = "d MMMM"
        return f
    }()

    private func dayLabel(_ raw: String?) -> String {
        guard let raw, let date = Self.dayParser.date(from: raw) else { return "" }
        return Self.latinDigits(Self.dayPrinter.string(from: date))
    }

    private func lastPublished(_ raw: String?) -> String {
        guard let raw else { return "لا شيء بعد" }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let date = iso.date(from: raw) ?? ISO8601DateFormatter().date(from: raw) else { return "" }
        let f = DateFormatter()
        f.locale = Locale(identifier: "ar")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = .autoupdatingCurrent
        f.dateFormat = Calendar.current.isDateInToday(date) ? "'اليوم' h:mm" : "d MMMM"
        return Self.latinDigits(f.string(from: date))
    }

    private static func latinDigits(_ text: String) -> String {
        let map: [Character: Character] = ["٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9"]
        return String(text.map { map[$0] ?? $0 })
    }
}

private struct StatusPart: Identifiable {
    let title: String
    let count: Int
    let color: Color
    var id: String { title }
}

/// خط المشاهدات اليومي مع تعبئة ناعمة ونقطة الذروة.
private struct PerformanceSparkline: View {
    let values: [Int]
    let peakIndex: Int?

    var body: some View {
        GeometryReader { proxy in
            let points = coordinates(in: proxy.size)
            ZStack {
                if points.count > 1 {
                    Path { path in
                        path.move(to: CGPoint(x: points[0].x, y: proxy.size.height))
                        points.forEach { path.addLine(to: $0) }
                        path.addLine(to: CGPoint(x: points[points.count - 1].x, y: proxy.size.height))
                        path.closeSubpath()
                    }
                    .fill(LinearGradient(colors: [SabqTheme.primary.opacity(0.22), SabqTheme.primary.opacity(0)],
                                         startPoint: .top, endPoint: .bottom))
                    Path { path in
                        path.move(to: points[0])
                        points.dropFirst().forEach { path.addLine(to: $0) }
                    }
                    .stroke(SabqTheme.primary, style: StrokeStyle(lineWidth: 2.5, lineCap: .round, lineJoin: .round))
                    if let peakIndex, points.indices.contains(peakIndex) {
                        Circle()
                            .fill(Color.white)
                            .overlay(Circle().stroke(SabqTheme.primary, lineWidth: 2.5))
                            .frame(width: 10, height: 10)
                            .position(points[peakIndex])
                    }
                }
            }
        }
        // الزمن يتقدم من اليسار لليمين كما في الرسوم المعتادة.
        .environment(\.layoutDirection, .leftToRight)
    }

    private func coordinates(in size: CGSize) -> [CGPoint] {
        guard values.count > 1 else { return [] }
        let top = max(values.max() ?? 1, 1)
        let stepX = size.width / CGFloat(values.count - 1)
        return values.enumerated().map { index, value in
            CGPoint(x: CGFloat(index) * stepX,
                    y: size.height - 6 - (size.height - 12) * CGFloat(value) / CGFloat(top))
        }
    }
}
