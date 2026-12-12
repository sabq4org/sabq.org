import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// The optional intelligence section of an agency file. It deliberately owns
/// its loading/error/empty states so the existing agency file remains usable
/// when the additive endpoint is unavailable on an older server.
struct AgencyInsightsSection: View {
    let insights: StaffPublisherInsights?
    let isLoading: Bool
    let error: String?
    let retry: () -> Void
    @State private var expanded = false

    var body: some View {
        VStack(alignment: .leading, spacing: DeskLayout.space12) {
            sectionTitle
            if let error {
                PubEmptyState(title: "تعذر تحميل مؤشرات الوكالة", message: error, retry: retry)
            } else if let insights {
                if insights.isEmpty {
                    emptyState
                } else {
                    insightContent(insights)
                }
            } else if isLoading {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 28)
            }
        }
    }

    private var sectionTitle: some View {
        HStack(alignment: .firstTextBaseline) {
            Text("أداء الوكالة")
                .deskText(DeskType.metaEmphasis)
                .foregroundStyle(DeskTheme.textSecondary)
            Spacer()
            Text("بتوقيت الرياض")
                .deskText(DeskType.timestamp)
                .foregroundStyle(DeskTheme.textTertiary)
        }
        .padding(.top, 8)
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

    private func insightContent(_ insights: StaffPublisherInsights) -> some View {
        VStack(alignment: .leading, spacing: DeskLayout.space12) {
            monthlyCard(insights)
            if insights.hasInsufficientData {
                Label("العينة الحالية لا تكفي لبعض التوقعات", systemImage: "info.circle")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.warning)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 14)
            }
            creditCard(insights)
            if let recommendation = insights.recommendations.first {
                recommendationCard(recommendation)
            }
            reworkCard(insights.publishing.rework)
            activityCard(insights.activity)
        }
    }

    private func monthlyCard(_ insights: StaffPublisherInsights) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("أداء الشهر")
                    .deskText(DeskType.sectionHeading)
                    .foregroundStyle(DeskTheme.textPrimary)
                Spacer()
                if insights.period.partial {
                    PubTag(text: "حتى الآن", tone: .info)
                }
            }
            HStack(spacing: 10) {
                metricTile(value: "\(insights.publishing.current.published)", label: "خبرًا منشورًا", symbol: "newspaper", tone: .info)
                metricTile(value: compact(insights.publishing.current.views), label: "قراءة", symbol: "eye", tone: .teal)
            }
            HStack(spacing: 6) {
                Text("الفترة المماثلة الشهر الماضي")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                Spacer()
                Text(verbatim: "\(insights.publishing.previous.published) خبر")
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(deltaColor(insights.publishing.comparison.publishedDelta))
                Text("·")
                    .foregroundStyle(DeskTheme.textTertiary)
                Text(verbatim: "\(compact(insights.publishing.previous.views)) قراءة")
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(deltaColor(insights.publishing.comparison.viewsPct))
            }
            Divider().overlay(DeskTheme.hairline)
            HStack {
                Text("المتوسط")
                Spacer()
                Text(insights.publishing.current.avgViews.map(compact(_:)) ?? "—")
                Text("قراءة/خبر")
            }
            .deskText(DeskType.meta)
            .foregroundStyle(DeskTheme.textSecondary)
        }
        .deskCard(radius: DeskRadius.large, padding: 14)
    }

    private func creditCard(_ insights: StaffPublisherInsights) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("الرصيد والتجديد")
                    .deskText(DeskType.sectionHeading)
                    .foregroundStyle(DeskTheme.textPrimary)
                Spacer()
                PubTag(text: runwayTitle(insights.credit.runway.status), tone: runwayTone(insights.credit.runway.status))
            }
            HStack(spacing: 10) {
                metricTile(value: "\(insights.credit.consumption.netUsed)", label: "صافي الخصم", symbol: "arrow.down.circle", tone: .warning)
                metricTile(value: insights.credit.runway.estimatedDays.map { "\($0)" } ?? "—", label: "يومًا لنفاد الرصيد", symbol: "calendar", tone: .info)
            }
            if let expiry = insights.credit.renewal.daysUntilExpiry {
                HStack(spacing: 6) {
                    Image(systemName: "arrow.clockwise.circle").foregroundStyle(DeskTheme.link)
                    Text(insights.credit.renewal.due ? "حان وقت التجديد" : "تنتهي الباقة بعد \(expiry) يومًا")
                    Spacer()
                    if let request = insights.credit.renewal.request {
                        Text(requestLabel(request.status))
                    }
                }
                .deskText(DeskType.meta)
                .foregroundStyle(insights.credit.renewal.due ? DeskTheme.warning : DeskTheme.textSecondary)
            }
            if let days = insights.credit.runway.estimatedDays,
               let expiry = insights.credit.renewal.daysUntilExpiry, days > expiry {
                Label("تنتهي الباقة قبل نفاد الرصيد المتوقع. التقدير مبني على الاستهلاك خلال آخر 30 يومًا أو منذ بدء الباقة إن كانت أحدث.", systemImage: "info.circle")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.warning)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let package = insights.credit.packages.first(where: { $0.status == .active }) {
                Text(package.isUnlimited ? "باقة مفتوحة" : "يبقى \(package.remainingCredits) من \(package.totalCredits) خبر")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            }
        }
        .deskCard(radius: DeskRadius.large, padding: 14)
    }

    private func recommendationCard(_ item: StaffPublisherInsights.Recommendation) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 7) {
                Image(systemName: "sparkles").foregroundStyle(DeskTheme.link)
                Text("الخطوة المقترحة")
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(DeskTheme.link)
            }
            Text(item.title)
                .deskText(DeskType.sectionHeading)
                .foregroundStyle(DeskTheme.textPrimary)
            Text(item.body)
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .background(DeskTheme.heroStart, in: RoundedRectangle(cornerRadius: DeskRadius.large, style: .continuous))
    }

    private func reworkCard(_ rework: StaffPublisherInsights.Rework) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("الإعادات وأسبابها")
                    .deskText(DeskType.sectionHeading)
                    .foregroundStyle(DeskTheme.textPrimary)
                Spacer()
                Text(rework.rate.map { percent($0 * 100) } ?? "—")
                    .deskText(DeskType.statValue)
                    .monospacedDigit()
                    .foregroundStyle(rework.rate ?? 0 >= 0.25 ? DeskTheme.warning : DeskTheme.success)
            }
            Text("أُعيدت \(rework.returnedCount) من \(rework.totalSubmitted) مادة مرسلة")
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
            if rework.reasons.isEmpty {
                Text("لا توجد أسباب مسجلة ضمن الفترة.")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textTertiary)
            } else {
                ForEach(rework.reasons) { reason in
                    HStack(spacing: 8) {
                        Text(reason.label)
                        Spacer()
                        Text("\(reason.count)")
                            .monospacedDigit()
                            .fontWeight(.semibold)
                    }
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                }
            }
        }
        .deskCard(radius: DeskRadius.large, padding: 14)
    }

    private func activityCard(_ activity: StaffPublisherInsights.Activity) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("السجل والنشاط")
                    .deskText(DeskType.sectionHeading)
                    .foregroundStyle(DeskTheme.textPrimary)
                Spacer()
                if activity.inactivity.isIdle {
                    PubTag(text: "خمول", tone: .warning)
                }
            }
            if let days = activity.inactivity.daysSinceLastSubmission {
                Text("آخر إرسال منذ \(days) يومًا")
                    .deskText(DeskType.meta)
                    .foregroundStyle(activity.inactivity.isIdle ? DeskTheme.warning : DeskTheme.textSecondary)
            }
            if activity.recentPublishes.isEmpty && activity.creditEvents.isEmpty && activity.decisions.isEmpty && activity.renewals.isEmpty {
                Text("لا يوجد سجل حديث.")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textTertiary)
            } else {
                let events = timeline(activity)
                ForEach(events.prefix(expanded ? events.count : 5)) { item in
                    HStack(alignment: .top, spacing: 10) {
                        Image(systemName: item.icon).foregroundStyle(DeskTheme.link).frame(width: 18)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(item.title).deskText(DeskType.metaEmphasis).lineLimit(2)
                            Text(item.date).deskText(DeskType.timestamp).foregroundStyle(DeskTheme.textTertiary)
                        }
                    }
                    .foregroundStyle(DeskTheme.textSecondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                if events.count > 5 {
                    Button(expanded ? "عرض أقل" : "عرض بقية النشاط (\(events.count))") { expanded.toggle() }
                        .deskText(DeskType.metaEmphasis).frame(minHeight: 44)
                }
            }
        }
        .deskCard(radius: DeskRadius.large, padding: 14)
    }

    private struct Event: Identifiable {
        let id: String, stamp: String, icon: String, title: String
        var date: String {
            guard let date = try? Date(stamp, strategy: .iso8601.time(includingFractionalSeconds: true)) else {
                return String(stamp.prefix(10))
            }
            return PubDate.day(date) + " · " + PubDate.time(date)
        }
    }

    private func timeline(_ activity: StaffPublisherInsights.Activity) -> [Event] {
        var rows = activity.recentPublishes.map {
            Event(id: "publish-" + $0.id, stamp: $0.publishedAt, icon: "newspaper", title: "نُشر «\($0.title)»")
        }
        rows += activity.creditEvents.map {
            let label = $0.creditsChanged < 0 ? "خصم" : "إضافة"
            return Event(id: "credit-" + $0.id, stamp: $0.createdAt, icon: "circle.grid.2x2",
                         title: "\(label) \(abs($0.creditsChanged)) · الرصيد بعدها \($0.creditsAfter)")
        }
        rows += activity.renewals.map {
            Event(id: "renewal-" + $0.id, stamp: $0.handledAt ?? $0.createdAt, icon: "arrow.clockwise",
                  title: "تجديد الباقة · " + requestLabel($0.status))
        }
        for event in activity.decisions where !(event.source == "request" && event.kind == "renewal") {
            let label = event.source == "request" ? requestLabel(event.status) : "قرار تحريري"
            rows.append(Event(id: event.source + "-" + event.id, stamp: event.at, icon: "checkmark.circle",
                              title: [label, event.summary ?? event.title].compactMap { $0 }.joined(separator: " · ")))
        }
        return rows.sorted { $0.stamp > $1.stamp }
    }

    private func metricTile(value: String, label: String, symbol: String, tone: DeskTone) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Image(systemName: symbol)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(tone.ink)
                .frame(width: 28, height: 28)
                .background(tone.tileFill, in: RoundedRectangle(cornerRadius: 8))
            Text(verbatim: value)
                .deskText(DeskType.statValue)
                .monospacedDigit()
                .foregroundStyle(DeskTheme.textPrimary)
            Text(label)
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(DeskTheme.surfaceMuted, in: RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous))
    }

    private func compact(_ value: Int) -> String {
        if value >= 1_000_000 { return String(format: "%.1fM", Double(value) / 1_000_000) }
        if value >= 1000 { return String(format: "%.1fK", Double(value) / 1000) }
        return "\(value)"
    }

    private func compact(_ value: Double) -> String { compact(Int(value.rounded())) }

    private func percent(_ value: Double) -> String { "\(String(format: "%.1f", value))%" }

    private func deltaColor(_ value: Int) -> Color { value < 0 ? DeskTheme.warning : DeskTheme.success }
    private func deltaColor(_ value: Double?) -> Color { (value ?? 0) < 0 ? DeskTheme.warning : DeskTheme.success }

    private func runwayTitle(_ status: StaffPublisherInsights.RunwayStatus) -> String {
        switch status {
        case .unlimited: return "باقة مفتوحة"
        case .days: return "توقع متاح"
        case .insufficientSample: return "عينة غير كافية"
        case .exhausted: return "الرصيد نفد"
        case .noPackage: return "بلا باقة"
        }
    }

    private func runwayTone(_ status: StaffPublisherInsights.RunwayStatus) -> DeskTone {
        switch status {
        case .unlimited, .days: return .success
        case .insufficientSample: return .warning
        case .exhausted, .noPackage: return .danger
        }
    }

    private func requestLabel(_ status: String) -> String {
        switch status { case "open": return "طلب مفتوح"; case "offered": return "عرض مُرسل"; case "accepted": return "مقبول"; case "rejected": return "مرفوض"; case "closed": return "مغلق"; default: return "تم تحديث الطلب" }
    }
}
