import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «الأداء» in the agency file (mockup 4, 2026-12-12): the bot's next step, the
/// month in three numbers with their change and a bar per day, the quality of what
/// the agency sends, and the latest activity. It owns its loading/error/empty
/// states so the file stays usable when the additive endpoint is missing.
struct AgencyPerformancePane: View {
    let insights: StaffPublisherInsights?
    let isLoading: Bool
    let error: String?
    /// Published per Riyadh day from the 1st (detail.stats.dailyThisMonth).
    let daily: [Int]?
    let openRequests: Int
    let retry: () -> Void
    let openRequestsAction: () -> Void
    /// The file's own numbers, shown when the server has no insights route.
    var fallbackPublished: Int?
    var fallbackAverageViews: Int?

    @State private var expanded = false

    var body: some View {
        VStack(alignment: .leading, spacing: DeskLayout.space12) {
            if let error {
                PubEmptyState(title: "تعذر تحميل مؤشرات الوكالة", message: error, retry: retry)
            } else if let insights {
                if insights.isEmpty {
                    emptyState
                } else {
                    content(insights)
                }
            } else if isLoading {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 28)
            } else {
                // A server without insights: the month still shows from the file's stats.
                monthGroup(nil)
            }
        }
    }

    private var emptyState: some View {
        VStack(alignment: .leading, spacing: 7) {
            Label("لا توجد بيانات كافية بعد", systemImage: "chart.bar.xaxis")
                .deskText(DeskType.sectionHeading)
                .foregroundStyle(DeskTheme.textPrimary)
            Text("ستظهر المؤشرات بعد أول مواد منشورة أو سجل رصيد لهذه الوكالة.")
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .deskCard(radius: DeskRadius.large, padding: 14)
    }

    private func content(_ insights: StaffPublisherInsights) -> some View {
        VStack(alignment: .leading, spacing: DeskLayout.space12) {
            if let tip = insights.recommendations.first {
                botTip(tip)
            }
            monthGroup(insights)
            if insights.hasInsufficientData {
                Label("العينة الحالية لا تكفي لبعض التوقعات", systemImage: "info.circle")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.warning)
                    .padding(.horizontal, 4)
            }
            qualityGroup(insights.publishing.rework)
            activityGroup(insights.activity)
        }
    }

    // MARK: - The bot's next step

    private func botTip(_ item: StaffPublisherInsights.Recommendation) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image("Mascot")
                .resizable()
                .scaledToFit()
                .frame(width: 40, height: 40)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(item.title)
                    .font(DeskFonts.app(size: 15, weight: .bold))
                    .foregroundStyle(DeskTheme.textPrimary)
                Text(item.body)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
                if openRequests > 0 {
                    Button("افتح الطلبات", action: openRequestsAction)
                        .buttonStyle(PillButtonStyle(kind: .primary))
                        .padding(.top, 4)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(DeskTheme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(alignment: .leading) {
            // The blue edge sits on the reading side (right in Arabic).
            UnevenRoundedRectangle(topLeadingRadius: 18, bottomLeadingRadius: 18)
                .fill(DeskTheme.buttonBlue)
                .frame(width: 3)
        }
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .shadow(color: DeskTheme.shadow, radius: 5, y: 3)
        .padding(.top, 4)
    }

    // MARK: - The month

    private func monthGroup(_ insights: StaffPublisherInsights?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text(monthTitle(insights))
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(DeskTheme.textSecondary)
                Spacer()
                if let previous = previousMonthName(insights) {
                    Text("مقارنة بالفترة نفسها من \(previous)")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textTertiary)
                }
            }
            .padding(.horizontal, 2)
            VStack(spacing: 0) {
                if let insights {
                    kpis(insights.publishing)
                } else if let fallbackPublished {
                    HStack(spacing: 0) {
                        kpi("منشور", value: "\(fallbackPublished)", delta: nil)
                        Divider().overlay(DeskTheme.hairline)
                        kpi("متوسط القراءات (30 يومًا)", value: fallbackAverageViews.map(compact(_:)) ?? "—", delta: nil)
                    }
                    .padding(.vertical, 14)
                }
                if let daily, daily.count > 0 {
                    DailyBars(values: daily)
                        .padding(.horizontal, 14)
                        .padding(.top, insights == nil ? 14 : 4)
                        .padding(.bottom, 12)
                }
            }
            .background(DeskCardBackground(radius: 22))
        }
    }

    private func kpis(_ publishing: StaffPublisherInsights.Publishing) -> some View {
        let current = publishing.current, previous = publishing.previous
        let avgPct: Double? = {
            guard let now = current.avgViews, let before = previous.avgViews, before > 0 else { return nil }
            return (now - before) / before * 100
        }()
        return HStack(spacing: 0) {
            kpi("منشور", value: "\(current.published)",
                delta: publishing.comparison.publishedDelta == 0 ? nil
                    : (publishing.comparison.publishedDelta > 0, ArabicCount.news(abs(publishing.comparison.publishedDelta))))
            Divider().overlay(DeskTheme.hairline)
            kpi("قراءات", value: compact(current.views),
                delta: publishing.comparison.viewsPct.flatMap { $0 == 0 ? nil : ($0 > 0, percent(abs($0))) })
            Divider().overlay(DeskTheme.hairline)
            kpi("لكل خبر", value: current.avgViews.map(compact(_:)) ?? "—",
                delta: avgPct.flatMap { abs($0) < 0.5 ? nil : ($0 > 0, percent(abs($0))) })
        }
        .padding(.vertical, 14)
    }

    private func kpi(_ label: String, value: String, delta: (up: Bool, text: String)?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textSecondary)
            Text(verbatim: value)
                .font(DeskFonts.app(size: 28, weight: .bold))
                .monospacedDigit()
                .minimumScaleFactor(0.7)
                .lineLimit(1)
                .foregroundStyle(DeskTheme.textPrimary)
            if let delta {
                Text(verbatim: "\(delta.up ? "▲" : "▼") \(delta.text)")
                    .font(DeskFonts.app(size: 12, weight: .bold))
                    .foregroundStyle(delta.up ? DeskTheme.success : DeskTheme.danger)
            } else {
                Text(verbatim: "—").font(DeskFonts.app(size: 12, weight: .bold)).foregroundStyle(DeskTheme.textTertiary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12)
        .accessibilityElement(children: .combine)
    }

    // MARK: - Quality

    private func qualityGroup(_ rework: StaffPublisherInsights.Rework) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("جودة ما ترسله")
                .deskText(DeskType.metaEmphasis)
                .foregroundStyle(DeskTheme.textSecondary)
                .padding(.horizontal, 2)
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 12) {
                    ReworkRing(rate: rework.rate)
                    (Text("أُعيدت ") + Text(verbatim: "\(rework.returnedCount)").bold()
                     + Text(" من ") + Text(verbatim: "\(rework.totalSubmitted)").bold()
                     + Text(" مادة للتعديل. المعدل المقبول أقل من 25%."))
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if rework.reasons.isEmpty {
                    Text("لا توجد أسباب مسجلة ضمن الفترة.")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textTertiary)
                } else {
                    let top = max(1, rework.reasons.map(\.count).max() ?? 1)
                    ForEach(rework.reasons) { reason in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text(reason.label).foregroundStyle(DeskTheme.textSecondary)
                                Spacer()
                                Text(verbatim: "\(reason.count)").monospacedDigit().bold().foregroundStyle(DeskTheme.textPrimary)
                            }
                            .deskText(DeskType.meta)
                            GeometryReader { geo in
                                ZStack(alignment: .leading) {
                                    Capsule().fill(DeskTheme.chipGrey)
                                    Capsule().fill(PulseColor.amber)
                                        .frame(width: geo.size.width * CGFloat(reason.count) / CGFloat(top))
                                }
                            }
                            .frame(height: 6)
                        }
                    }
                }
            }
            .padding(14)
            .background(DeskCardBackground(radius: 22))
        }
    }

    // MARK: - Activity

    private func activityGroup(_ activity: StaffPublisherInsights.Activity) -> some View {
        let events = timeline(activity)
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Text("آخر النشاط").deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textSecondary)
                if activity.inactivity.isIdle { PubTag(text: "خمول", tone: .warning) }
                Spacer()
                if events.count > 4 {
                    Button(expanded ? "أقل" : "الكل (\(events.count))") { withAnimation { expanded.toggle() } }
                        .deskText(DeskType.metaEmphasis)
                        .foregroundStyle(DeskTheme.link)
                }
            }
            .padding(.horizontal, 2)
            VStack(alignment: .leading, spacing: 0) {
                if let days = activity.inactivity.daysSinceLastSubmission, activity.inactivity.isIdle {
                    Text("آخر إرسال منذ \(ArabicCount.days(days))")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.warning)
                        .padding(.bottom, 6)
                }
                if events.isEmpty {
                    Text("لا يوجد سجل حديث.")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textTertiary)
                } else {
                    let shown = Array(events.prefix(expanded ? events.count : 4))
                    ForEach(Array(shown.enumerated()), id: \.element.id) { index, item in
                        HStack(alignment: .top, spacing: 10) {
                            ZStack {
                                Circle().fill(item.tone.fill)
                                Image(systemName: item.icon)
                                    .font(.system(size: 12, weight: .bold))
                                    .foregroundStyle(item.tone.ink)
                            }
                            .frame(width: 28, height: 28)
                            .frame(maxHeight: .infinity, alignment: .top)
                            .background(alignment: .top) {
                                if index < shown.count - 1 {
                                    Rectangle().fill(DeskTheme.hairline).frame(width: 2).padding(.top, 30)
                                }
                            }
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.title)
                                    .font(DeskFonts.app(size: 13.5, weight: .semibold))
                                    .foregroundStyle(DeskTheme.textPrimary)
                                    .lineLimit(2)
                                Text(item.date)
                                    .deskText(DeskType.timestamp)
                                    .foregroundStyle(DeskTheme.textTertiary)
                            }
                            .padding(.bottom, 12)
                        }
                        .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
            .padding(.horizontal, 14)
            .padding(.top, 14)
            .padding(.bottom, 2)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(DeskCardBackground(radius: 22))
        }
    }

    private struct Event: Identifiable {
        let id: String, stamp: String, icon: String, title: String, tone: DeskTone
        var date: String {
            guard let date = try? Date(stamp, strategy: .iso8601.time(includingFractionalSeconds: true))
                    ?? Date(stamp, strategy: .iso8601) else {
                return String(stamp.prefix(10))
            }
            return PubDate.day(date) + " · " + PubDate.time(date)
        }
    }

    private func timeline(_ activity: StaffPublisherInsights.Activity) -> [Event] {
        var rows = activity.recentPublishes.map {
            Event(id: "publish-" + $0.id, stamp: $0.publishedAt, icon: "checkmark", title: "نُشر «\($0.title)»", tone: .success)
        }
        rows += activity.creditEvents.map {
            let label = $0.creditsChanged < 0 ? "خصم" : "إضافة"
            return Event(id: "credit-" + $0.id, stamp: $0.createdAt, icon: "circle.grid.2x2",
                         title: "\(label) \(abs($0.creditsChanged)) · الرصيد بعدها \($0.creditsAfter)", tone: .neutral)
        }
        rows += activity.renewals.map {
            Event(id: "renewal-" + $0.id, stamp: $0.handledAt ?? $0.createdAt, icon: "arrow.clockwise",
                  title: "تجديد الباقة · " + requestLabel($0.status), tone: .info)
        }
        for event in activity.decisions where !(event.source == "request" && event.kind == "renewal") {
            let returned = event.status == "needs_changes" || event.status == "rejected"
            let label = event.source == "request" ? requestLabel(event.status) : (returned ? "أُعيد للتعديل" : "قرار تحريري")
            rows.append(Event(id: event.source + "-" + event.id, stamp: event.at,
                              icon: returned ? "arrow.uturn.backward" : "checkmark.circle",
                              title: [label, event.summary ?? event.title].compactMap { $0 }.joined(separator: " · "),
                              tone: returned ? .warning : .info))
        }
        return rows.sorted { $0.stamp > $1.stamp }
    }

    // MARK: - Words and numbers

    private static let monthFormatter: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "ar")
        f.timeZone = TimeZone(identifier: "Asia/Riyadh")
        f.dateFormat = "MMMM"
        return f
    }()

    private func parse(_ stamp: String?) -> Date? {
        guard let stamp else { return nil }
        return (try? Date(stamp, strategy: .iso8601.time(includingFractionalSeconds: true))) ?? (try? Date(stamp, strategy: .iso8601))
    }

    private func monthTitle(_ insights: StaffPublisherInsights?) -> String {
        let start = parse(insights?.period.from).map { $0.addingTimeInterval(3 * 3600) } ?? Date()
        let name = Self.monthFormatter.string(from: start)
        return insights?.period.partial == false ? name : "\(name) حتى الآن"
    }

    private func previousMonthName(_ insights: StaffPublisherInsights?) -> String? {
        guard let from = parse(insights?.period.previousFrom) else { return nil }
        return Self.monthFormatter.string(from: from.addingTimeInterval(3 * 3600))
    }

    private func compact(_ value: Int) -> String {
        if value >= 1_000_000 { return String(format: "%.1fM", Double(value) / 1_000_000) }
        if value >= 1000 { return String(format: "%.1fK", Double(value) / 1000) }
        return "\(value)"
    }

    private func compact(_ value: Double) -> String { compact(Int(value.rounded())) }

    private func percent(_ value: Double) -> String { "\(Int(value.rounded()))%" }

    private func requestLabel(_ status: String) -> String {
        switch status { case "open": return "طلب مفتوح"; case "offered": return "عرض مُرسل"; case "accepted": return "مقبول"; case "rejected": return "مرفوض"; case "closed": return "مغلق"; default: return "تم تحديث الطلب" }
    }
}

/// A bar per day of the month: day 1 on the right, today (hatched) on the left.
struct DailyBars: View {
    let values: [Int]

    var body: some View {
        let top = CGFloat(max(3, values.max() ?? 0))
        VStack(spacing: 5) {
            HStack(alignment: .bottom, spacing: values.count > 20 ? 2 : 5) {
                ForEach(Array(values.enumerated()), id: \.offset) { index, value in
                    let isToday = index == values.count - 1
                    UnevenRoundedRectangle(topLeadingRadius: 4, bottomLeadingRadius: 2, bottomTrailingRadius: 2, topTrailingRadius: 4)
                        .fill(isToday ? AnyShapeStyle(PulseColor.barSoft) : AnyShapeStyle(DeskTheme.buttonBlue))
                        .overlay {
                            if isToday {
                                UnevenRoundedRectangle(topLeadingRadius: 4, bottomLeadingRadius: 2, bottomTrailingRadius: 2, topTrailingRadius: 4)
                                    .stroke(DeskTheme.buttonBlue.opacity(0.5), style: StrokeStyle(lineWidth: 1, dash: [3, 2]))
                            }
                        }
                        .frame(maxWidth: .infinity)
                        .frame(height: max(5, 74 * CGFloat(value) / top))
                }
            }
            .frame(height: 74, alignment: .bottom)
            HStack {
                Text(verbatim: "1")
                Spacer()
                Text("منشور يوميًا")
                Spacer()
                Text(verbatim: "\(values.count)")
            }
            .font(DeskFonts.app(size: 10.5))
            .foregroundStyle(DeskTheme.textTertiary)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("المنشور يوميًا هذا الشهر، اليوم \(values.last ?? 0)")
    }
}

/// The share of submissions sent back, as a small ring.
struct ReworkRing: View {
    let rate: Double?

    var body: some View {
        let share = min(1, max(0, rate ?? 0))
        let tint = share >= 0.25 ? PulseColor.red : share >= 0.15 ? PulseColor.amber : PulseColor.green
        ZStack {
            Circle().stroke(PubColor.ringTrack, lineWidth: 6)
            Circle().trim(from: 0, to: share)
                .stroke(tint, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Text(verbatim: rate.map { "\(Int(($0 * 100).rounded()))%" } ?? "—")
                .font(DeskFonts.app(size: 15, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(DeskTheme.textPrimary)
        }
        .frame(width: 58, height: 58)
        .accessibilityHidden(true)
    }
}
