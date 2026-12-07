import SwiftUI

// MARK: - Admin dashboard components
//
// Reusable building blocks for `AdminDashboardView`. They lean entirely on the
// shared `SabqTheme` palette + radii so they match the rest of the app and
// flip correctly under `.sabqRTL()`.

// MARK: Stat tile

/// Compact KPI block for the 2-column "نظرة عامة" grid: number + title on a
/// white block surface. Tapping filters the list below; the active filter is
/// outlined in the brand colour so the card doubles as a tab indicator.
struct AdminStatGridCard: View {
    let card: AdminStatCard
    var isSelected: Bool = false
    var onTap: (() -> Void)? = nil

    var body: some View {
        Button { onTap?() } label: { cardBody }
            .buttonStyle(.plain)
            .disabled(onTap == nil)
            .accessibilityAddTraits(isSelected ? [.isSelected] : [])
    }

    private var cardBody: some View {
        let shape = RoundedRectangle(cornerRadius: SabqRadius.medium, style: .continuous)
        return HStack(alignment: .center, spacing: SabqLayout.space12) {
            SmallSquareBadge(systemImage: card.icon, tint: card.tint)
            VStack(alignment: .leading, spacing: SabqLayout.space4) {
                Text(card.value)
                    .font(SabqType.articleTitle.font)
                    .monospacedDigit()
                    .foregroundStyle(SabqTheme.textPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                Text(card.title)
                    .sabqText(SabqType.metaEmphasis)
                    .foregroundStyle(SabqTheme.textSecondary)
                    .lineLimit(1)
                if let breakdown = card.breakdown {
                    Text(breakdown)
                        .sabqText(SabqType.tag)
                        .foregroundStyle(SabqTheme.textTertiary)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(SabqLayout.space16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(SabqTheme.surface, in: shape)
        .overlay(
            shape.strokeBorder(isSelected ? SabqTheme.primary : SabqTheme.separator,
                               lineWidth: isSelected ? 1.5 : 0.75)
        )
        .contentShape(shape)
    }
}

// MARK: Status badge

/// Compact borderless capsule that colour-codes an item's editorial state.
struct AdminStatusBadge: View {
    let status: AdminArticleStatus

    var body: some View {
        HStack(spacing: SabqLayout.space4) {
            Image(systemName: status.icon)
                .font(SabqType.timestamp.font.weight(.semibold))
                .accessibilityHidden(true)
            Text(status.badgeLabel)
                .sabqText(SabqType.tag)
        }
        .foregroundStyle(status.tint)
        .padding(.horizontal, SabqLayout.space8)
        .padding(.vertical, SabqLayout.space4)
        .background(
            Capsule(style: .continuous)
                .fill(status.tint.opacity(0.12))
        )
    }
}

// MARK: Segmented control

/// Status switcher used both on the dashboard (section filter) and in the
/// editor (status picker): one white track, the active segment filled.
struct AdminSegmentedControl: View {
    let selected: AdminArticleStatus
    let onSelect: (AdminArticleStatus) -> Void

    var body: some View {
        let track = RoundedRectangle(cornerRadius: SabqRadius.medium, style: .continuous)
        HStack(spacing: SabqLayout.space4) {
            ForEach(AdminArticleStatus.allCases) { status in
                let isActive = status == selected
                Button { onSelect(status) } label: {
                    Text(status.label)
                        .sabqText(SabqType.metaEmphasis)
                        .foregroundStyle(isActive ? SabqTheme.onAction : SabqTheme.textSecondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity, minHeight: SabqLayout.touchTarget - SabqLayout.space4)
                        .background(
                            RoundedRectangle(cornerRadius: SabqRadius.small + 2, style: .continuous)
                                .fill(isActive ? SabqTheme.actionFill : Color.clear)
                        )
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isActive ? [.isSelected] : [])
            }
        }
        .padding(SabqLayout.space4)
        .background(SabqTheme.chipFill, in: track)
        .animation(.snappy(duration: 0.2), value: selected)
    }
}

// MARK: News row

/// One news item with its metadata and the Edit / Publish actions. Unboxed:
/// the parent list separates rows with thin separators.
struct AdminNewsRow: View {
    let item: AdminNewsItem
    let isPublishing: Bool
    let onPublish: () -> Void
    var onRequestRevision: () -> Void = {}
    var onArchive: () -> Void = {}
    var onPermanentDelete: () -> Void = {}

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 6) {
                typeChip
                if item.awaitingRevision {
                    flag("بانتظار تعديل الكاتب")
                }
                Spacer(minLength: 8)
                Text(timeLine)
                    .font(V2.font(12))
                    .monospacedDigit()
                    .foregroundStyle(V2.inkMuted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }
            .padding(.bottom, 8)

            NavigationLink(value: AdminArticleEditorRoute(item: item)) {
                Text(item.title)
                    .font(V2.font(16, .semibold))
                    .lineSpacing(4)
                    .foregroundStyle(V2.ink)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("يفتح تعديل الخبر")

            if let notes = item.reviewNotes, item.awaitingRevision, !notes.isEmpty {
                Text(notes)
                    .font(V2.font(12.5))
                    .foregroundStyle(V2.inkSecondary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .padding(.top, 6)
            }

            if let schedule = item.schedulePresentation() {
                scheduleLine(schedule)
                    .padding(.top, 6)
            }

            HStack(spacing: 8) {
                if item.status != .published && item.status != .archived {
                    Button(action: onPublish) {
                        HStack(spacing: 5) {
                            if isPublishing {
                                ProgressView().controlSize(.small).tint(.white)
                            } else {
                                Image(systemName: "paperplane")
                                    .font(V2.font(13, .semibold))
                                    .accessibilityHidden(true)
                            }
                            Text(isPublishing ? "جارٍ النشر" : "نشر الآن")
                                .font(V2.font(14, .semibold))
                        }
                        .foregroundStyle(Color.white)
                        .padding(.horizontal, 16)
                        .frame(minHeight: 38)
                        .background(Capsule(style: .continuous).fill(V2.blue))
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .disabled(isPublishing)
                }

                if item.status == .archived {
                    Button(action: onPermanentDelete) {
                        outlinePill(title: "حذف نهائي", systemImage: "trash")
                    }
                    .buttonStyle(.plain)
                } else {
                    Button(action: onArchive) {
                        outlinePill(title: "أرشفة", systemImage: "archivebox")
                    }
                    .buttonStyle(.plain)
                }

                Spacer(minLength: 0)

                overflowMenu
            }
            .padding(.top, 12)
        }
        .padding(.top, 14)
        .padding(.bottom, 14)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var typeChip: some View {
        Text(item.isOpinion ? "مقال رأي" : "خبر")
            .font(V2.font(11.5, .semibold))
            .foregroundStyle(item.isOpinion ? V2.inkSecondary : V2.blueInk)
            .padding(.horizontal, 8)
            .padding(.vertical, 2)
            .background(RoundedRectangle(cornerRadius: 6, style: .continuous).fill(item.isOpinion ? V2.subtle : V2.tint))
    }

    private func flag(_ text: String) -> some View {
        Text(text)
            .font(V2.font(11.5, .semibold))
            .foregroundStyle(V2.urgent)
            .lineLimit(1)
            .padding(.horizontal, 8)
            .padding(.vertical, 2)
            .background(RoundedRectangle(cornerRadius: 6, style: .continuous).fill(V2.urgentFill))
    }

    /// «حُفظت منذ 12 د» أو «نُشر …»، مسبوقة باسم الكاتب إن وُجد.
    private var timeLine: String {
        let when = "\(rowTimestampLabel) \(EditorialText.relative(rowTimestampDate))"
        return item.author.isEmpty ? when : "\(item.author) · \(when)"
    }

    /// موعد الجدولة الفعلي منفصلًا عن موعد الكاتب المقترح؛ المتأخر وحده بالأحمر.
    private func scheduleLine(_ schedule: AdminSchedulePresentation) -> some View {
        let tint: Color = schedule.isOverdue ? V2.urgent : V2.blueInk
        return HStack(alignment: .firstTextBaseline, spacing: 5) {
            Image(systemName: schedule.isOverdue ? "exclamationmark.triangle" : "clock")
                .font(V2.font(12, .semibold))
                .accessibilityHidden(true)
            Text(schedule.title).font(V2.font(12.5, .semibold))
            Text(schedule.fullLabel ?? schedule.detail)
                .font(V2.font(12.5))
                .foregroundStyle(V2.inkSecondary)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .foregroundStyle(tint)
    }

    private func outlinePill(title: String, systemImage: String) -> some View {
        HStack(spacing: 5) {
            Image(systemName: systemImage)
                .font(V2.font(13, .medium))
                .accessibilityHidden(true)
            Text(title).font(V2.font(14, .medium))
        }
        .foregroundStyle(V2.inkSecondary)
        .padding(.horizontal, 14)
        .frame(minHeight: 38)
        .background(Capsule(style: .continuous).fill(V2.canvas))
        .overlay(Capsule(style: .continuous).stroke(V2.hairline, lineWidth: 1))
        .contentShape(Capsule())
    }

    /// Overflow (•••) menu with the editorial-workflow actions.
    private var overflowMenu: some View {
        Menu {
            if item.status != .archived {
                Button(action: onRequestRevision) {
                    Label("أعده للمراسل للتعديل", systemImage: "arrow.uturn.backward")
                }
                Button(role: .destructive, action: onArchive) {
                    Label("أرشفة (عدم النشر)", systemImage: "archivebox")
                }
            } else {
                Button(role: .destructive, action: onPermanentDelete) {
                    Label("حذف نهائي", systemImage: "trash")
                }
            }
        } label: {
            Image(systemName: "ellipsis")
                .font(V2.font(16, .semibold))
                .foregroundStyle(V2.inkMuted)
                .frame(width: SabqLayout.touchTarget, height: SabqLayout.touchTarget)
                .contentShape(Rectangle())
        }
        .accessibilityLabel("إجراءات أخرى")
    }

    private var rowTimestampLabel: String {
        item.status == .published && item.publishedAt != nil ? "نُشر" : "حُفظت"
    }

    private var rowTimestampDate: Date {
        item.status == .published ? (item.publishedAt ?? item.updatedAt) : item.updatedAt
    }

}

// MARK: Skeleton

/// Placeholder row shown while the service is loading.
struct AdminNewsRowSkeleton: View {
    var body: some View {
        VStack(alignment: .leading, spacing: SabqLayout.space12) {
            HStack {
                SkeletonBox(width: 72, height: 22, radius: SabqRadius.small)
                Spacer()
                SkeletonBox(width: 60, height: 12)
            }
            SkeletonBox(height: 18)
            SkeletonBox(width: 220, height: 14)
            SkeletonBox(width: 150, height: 12)
        }
        .padding(.vertical, SabqLayout.rowPadding)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Editorial workflow action + reason sheet

/// A pending editorial action awaiting a reason/note before it runs.
enum AdminWorkflowAction: Identifiable {
    case requestRevision(AdminNewsItem)
    case archive(AdminNewsItem)
    case permanentDelete(AdminNewsItem)

    var id: String {
        switch self {
        case .requestRevision(let i): return "rev-\(i.id)"
        case .archive(let i):         return "arc-\(i.id)"
        case .permanentDelete(let i): return "del-\(i.id)"
        }
    }

    var item: AdminNewsItem {
        switch self {
        case .requestRevision(let i), .archive(let i), .permanentDelete(let i): return i
        }
    }

    var title: String {
        switch self {
        case .requestRevision: return "أعده للمراسل للتعديل"
        case .archive:         return "أرشفة (عدم النشر)"
        case .permanentDelete: return "حذف نهائي"
        }
    }

    var explanation: String {
        switch self {
        case .requestRevision:
            return "يُرسل للكاتب/المراسل مع الملاحظات، ويعود المحتوى لمسوداته ليعدّله ثم يُرسله."
        case .archive:
            return "قرار نهائي بعدم النشر — يُرسل للكاتب/المراسل مع السبب (إشعار + إيميل). ليس طلب تعديل."
        case .permanentDelete:
            return "حذف نهائي للمحتوى من قبل فريق التحرير، ويُشعر الكاتب/المراسل بالسبب."
        }
    }

    var fieldLabel: String {
        switch self {
        case .requestRevision: return "الملاحظات"
        default:               return "السبب"
        }
    }

    var confirmTitle: String {
        switch self {
        case .requestRevision: return "إرسال طلب التعديل"
        case .archive:         return "تأكيد الأرشفة"
        case .permanentDelete: return "حذف نهائي"
        }
    }

    var tint: Color {
        switch self {
        case .requestRevision: return SabqTheme.actionFill
        case .archive:         return SabqTheme.danger
        case .permanentDelete: return SabqTheme.danger
        }
    }
}

/// Captures the mandatory reason/note (≥5 chars) for a workflow action.
struct AdminReasonSheet: View {
    let action: AdminWorkflowAction
    /// Returns true on success so the sheet can dismiss.
    let onSubmit: (String) async -> Bool

    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var submitting = false

    private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var isValid: Bool { trimmed.count >= 5 }
    /// Destructive actions read as danger text on a quiet fill: a light danger
    /// fill under white text fails contrast in dark mode.
    private var isDestructive: Bool {
        if case .requestRevision = action { return false }
        return true
    }
    private var confirmInk: Color {
        guard isValid else { return SabqTheme.disabledInk }
        return isDestructive ? SabqTheme.danger : SabqTheme.onAction
    }
    private var confirmFill: Color {
        guard isValid else { return SabqTheme.disabledFill }
        return isDestructive ? SabqTheme.surfaceMuted : SabqTheme.actionFill
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: SabqLayout.space16) {
                    Text(action.explanation)
                        .sabqText(SabqType.excerpt)
                        .foregroundStyle(SabqTheme.textSecondary)
                        .multilineTextAlignment(.leading)

                    VStack(alignment: .leading, spacing: SabqLayout.space8) {
                        Text(action.fieldLabel)
                            .sabqText(SabqType.metaEmphasis)
                            .foregroundStyle(SabqTheme.textSecondary)
                        TextEditor(text: $text)
                            .sabqText(SabqType.excerpt)
                            .foregroundStyle(SabqTheme.textPrimary)
                            .frame(minHeight: 140)
                            .scrollContentBackground(.hidden)
                            .padding(SabqLayout.space8)
                            .background(RoundedRectangle(cornerRadius: SabqRadius.medium, style: .continuous).fill(SabqTheme.surface))
                            .overlay(RoundedRectangle(cornerRadius: SabqRadius.medium, style: .continuous).stroke(SabqTheme.outline, lineWidth: 1))
                        Text("5 أحرف على الأقل")
                            .sabqText(SabqType.tag)
                            .foregroundStyle(!trimmed.isEmpty && !isValid ? SabqTheme.danger : SabqTheme.textTertiary)
                    }

                    Button {
                        Task {
                            submitting = true
                            if await onSubmit(trimmed) { dismiss() } else { submitting = false }
                        }
                    } label: {
                        HStack(spacing: SabqLayout.space8) {
                            if submitting { ProgressView().controlSize(.small).tint(confirmInk) }
                            Text(action.confirmTitle).sabqText(SabqType.button)
                        }
                        .foregroundStyle(confirmInk)
                        .frame(maxWidth: .infinity, minHeight: SabqLayout.controlHeight)
                        .background(
                            RoundedRectangle(cornerRadius: SabqRadius.medium, style: .continuous)
                                .fill(confirmFill)
                        )
                    }
                    .buttonStyle(.plain)
                    .disabled(!isValid || submitting)
                }
                .padding(SabqLayout.pageMargin)
            }
            .background(SabqTheme.background)
            .navigationTitle(action.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("إلغاء") { dismiss() }
                }
            }
            .sabqRTL()
        }
    }
}
