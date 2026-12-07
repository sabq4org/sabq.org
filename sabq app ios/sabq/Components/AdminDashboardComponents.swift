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
/// editor (status picker): soft tinted track with a crisp white active pill.
struct AdminSegmentedControl: View {
    let selected: AdminArticleStatus
    let onSelect: (AdminArticleStatus) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let track = RoundedRectangle(cornerRadius: 16, style: .continuous)
        HStack(spacing: 4) {
            ForEach(AdminArticleStatus.allCases) { status in
                let isActive = status == selected
                Button { onSelect(status) } label: {
                    Text(status.label)
                        .font(SabqFonts.app(size: 13, weight: isActive ? .bold : .medium))
                        .foregroundStyle(isActive ? SabqTheme.textPrimary : SabqTheme.textSecondary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity, minHeight: 38)
                        .background(
                            RoundedRectangle(cornerRadius: 12, style: .continuous)
                                .fill(isActive ? SabqTheme.surface : Color.clear)
                                .shadow(color: isActive ? Color.black.opacity(0.05) : .clear, radius: 2, y: 1)
                        )
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isActive ? [.isSelected] : [])
            }
        }
        .padding(4)
        .background(SabqTheme.chipFill, in: track)
        .animation(reduceMotion ? nil : .snappy(duration: 0.2), value: selected)
    }
}

// MARK: News row

/// One news item rendered as a clean Soft Editorial Bento card with metadata,
/// schedule strip, and Publish / Archive / Overflow actions.
struct AdminNewsRow: View {
    let item: AdminNewsItem
    let isPublishing: Bool
    let onPublish: () -> Void
    var onRequestRevision: () -> Void = {}
    var onArchive: () -> Void = {}
    var onPermanentDelete: () -> Void = {}

    @Environment(\.colorScheme) private var colorScheme

    private static let cardBorder = SabqTheme.adaptive(0xE6EEF6, 0x22303E)
    private static let dividerColor = SabqTheme.adaptive(0xEDF2F7, 0x1F2C39)
    private static let newsChipBg = SabqTheme.adaptive(0xE8F4FD, 0x152B3F)
    private static let opinionChipBg = SabqTheme.adaptive(0xECEFFE, 0x1C2138)
    private static let opinionChipFg = SabqTheme.adaptive(0x4F46E5, 0x818CF8)
    private static let urgentBg = SabqTheme.adaptive(0xFDECEF, 0x351820)
    private static let urgentFg = SabqTheme.adaptive(0xE11D48, 0xFB7185)
    private static let heroBlueBright = SabqTheme.adaptive(0x1E9BE6, 0x3AA9EE)

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 6) {
                typeChip
                if item.awaitingRevision {
                    flag("بانتظار تعديل الكاتب")
                }
                Spacer(minLength: 8)
                Text(timeLine)
                    .font(SabqFonts.app(size: 11.5, weight: .regular))
                    .monospacedDigit()
                    .foregroundStyle(SabqTheme.textTertiary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.85)
            }
            .padding(.bottom, 10)

            NavigationLink(value: AdminArticleEditorRoute(item: item)) {
                Text(item.title)
                    .font(SabqFonts.app(size: 16, weight: .bold))
                    .lineSpacing(4)
                    .foregroundStyle(SabqTheme.textPrimary)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("يفتح تعديل الخبر")

            if let notes = item.reviewNotes, item.awaitingRevision, !notes.isEmpty {
                Text(notes)
                    .font(SabqFonts.app(size: 12.5, weight: .regular))
                    .foregroundStyle(SabqTheme.textSecondary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .padding(.top, 8)
            }

            if let schedule = item.schedulePresentation() {
                scheduleLine(schedule)
                    .padding(.top, 10)
            }

            Rectangle()
                .fill(Self.dividerColor)
                .frame(height: 1)
                .padding(.top, 12)
                .accessibilityHidden(true)

            HStack(spacing: 8) {
                if item.status != .published && item.status != .archived {
                    Button(action: onPublish) {
                        HStack(spacing: 6) {
                            if isPublishing {
                                ProgressView().controlSize(.small).tint(.white)
                            } else {
                                Image(systemName: "paperplane.fill")
                                    .font(SabqFonts.app(size: 12, weight: .semibold))
                                    .accessibilityHidden(true)
                            }
                            Text(isPublishing ? "جارٍ النشر" : "نشر الآن")
                                .font(SabqFonts.app(size: 13.5, weight: .bold))
                        }
                        .foregroundStyle(Color.white)
                        .padding(.horizontal, 16)
                        .frame(minHeight: 38)
                        .background(
                            Capsule(style: .continuous).fill(
                                LinearGradient(
                                    colors: [Self.heroBlueBright, SabqTheme.actionFill],
                                    startPoint: .topLeading,
                                    endPoint: .bottomTrailing
                                )
                            )
                        )
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .disabled(isPublishing)
                }

                if item.status == .archived {
                    Button(action: onPermanentDelete) {
                        outlinePill(title: "حذف نهائي", systemImage: "trash", destructive: true)
                    }
                    .buttonStyle(.plain)
                } else {
                    Button(action: onArchive) {
                        outlinePill(title: "أرشفة", systemImage: "archivebox", destructive: false)
                    }
                    .buttonStyle(.plain)
                }

                Spacer(minLength: 0)

                overflowMenu
            }
            .padding(.top, 10)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(shape.fill(SabqTheme.surface))
        .overlay(shape.stroke(Self.cardBorder, lineWidth: 1))
        .shadow(
            color: colorScheme == .dark
                ? Color.black.opacity(0.14)
                : Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.025),
            radius: colorScheme == .dark ? 6 : 4,
            x: 0,
            y: 1
        )
    }

    private var typeChip: some View {
        Text(item.isOpinion ? "مقال رأي" : "خبر")
            .font(SabqFonts.app(size: 11.5, weight: .bold))
            .foregroundStyle(item.isOpinion ? Self.opinionChipFg : SabqTheme.primary)
            .padding(.horizontal, 9)
            .padding(.vertical, 3)
            .background(
                Capsule(style: .continuous)
                    .fill(item.isOpinion ? Self.opinionChipBg : Self.newsChipBg)
            )
    }

    private func flag(_ text: String) -> some View {
        Text(text)
            .font(SabqFonts.app(size: 11.5, weight: .bold))
            .foregroundStyle(Self.urgentFg)
            .lineLimit(1)
            .padding(.horizontal, 9)
            .padding(.vertical, 3)
            .background(Capsule(style: .continuous).fill(Self.urgentBg))
    }

    /// «حُفظت منذ 12 د» أو «نُشر …»، مسبوقة باسم الكاتب إن وُجد.
    private var timeLine: String {
        let when = "\(rowTimestampLabel) \(EditorialText.relative(rowTimestampDate))"
        return item.author.isEmpty ? when : "\(item.author) · \(when)"
    }

    /// موعد الجدولة الفعلي منفصلًا عن موعد الكاتب المقترح؛ المتأخر وحده بالأحمر.
    private func scheduleLine(_ schedule: AdminSchedulePresentation) -> some View {
        let tint: Color = schedule.isOverdue ? Self.urgentFg : SabqTheme.primary
        let fill: Color = schedule.isOverdue ? Self.urgentBg : Self.newsChipBg
        return HStack(alignment: .center, spacing: 6) {
            Image(systemName: schedule.isOverdue ? "exclamationmark.triangle.fill" : "clock.fill")
                .font(SabqFonts.app(size: 11.5, weight: .semibold))
                .accessibilityHidden(true)
            Text(schedule.title)
                .font(SabqFonts.app(size: 12, weight: .bold))
            Text(schedule.fullLabel ?? schedule.detail)
                .font(SabqFonts.app(size: 12, weight: .medium))
                .foregroundStyle(SabqTheme.textSecondary)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
            Spacer(minLength: 0)
        }
        .foregroundStyle(tint)
        .padding(.horizontal, 10)
        .padding(.vertical, 7)
        .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(fill))
    }

    private func outlinePill(title: String, systemImage: String, destructive: Bool) -> some View {
        HStack(spacing: 5) {
            Image(systemName: systemImage)
                .font(SabqFonts.app(size: 12.5, weight: .semibold))
                .accessibilityHidden(true)
            Text(title)
                .font(SabqFonts.app(size: 13.5, weight: .semibold))
        }
        .foregroundStyle(destructive ? Self.urgentFg : SabqTheme.textSecondary)
        .padding(.horizontal, 14)
        .frame(minHeight: 38)
        .background(
            Capsule(style: .continuous)
                .fill(destructive ? Self.urgentBg : SabqTheme.background)
        )
        .overlay(
            Capsule(style: .continuous)
                .stroke(destructive ? Color.clear : Self.cardBorder, lineWidth: 1)
        )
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
                .font(SabqFonts.app(size: 15, weight: .semibold))
                .foregroundStyle(SabqTheme.textSecondary)
                .frame(width: 36, height: 36)
                .background(Circle().fill(SabqTheme.background))
                .overlay(Circle().stroke(Self.cardBorder, lineWidth: 1))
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

/// Placeholder card shown while the service is loading.
struct AdminNewsRowSkeleton: View {
    private static let cardBorder = SabqTheme.adaptive(0xE6EEF6, 0x22303E)

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 20, style: .continuous)
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                SkeletonBox(width: 64, height: 22, radius: 11)
                Spacer()
                SkeletonBox(width: 84, height: 12)
            }
            SkeletonBox(height: 18)
            SkeletonBox(width: 220, height: 14)
            HStack(spacing: 8) {
                SkeletonBox(width: 96, height: 36, radius: 18)
                SkeletonBox(width: 78, height: 36, radius: 18)
                Spacer()
            }
            .padding(.top, 4)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(shape.fill(SabqTheme.surface))
        .overlay(shape.stroke(Self.cardBorder, lineWidth: 1))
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

// MARK: Compact row (التصور 12-07)

/// صف مقال في بطاقة «المقالات» البيضاء: العنوان، سطر واحد للنوع والكاتب والوقت،
/// والأوامر كلها داخل «⋯» (نشر الآن، أعده، أرشفة، حذف). اللمس يفتح المحرر.
struct AdminCompactRow: View {
    let item: AdminNewsItem
    let isPublishing: Bool
    let onPublish: () -> Void
    var onRequestRevision: () -> Void = {}
    var onArchive: () -> Void = {}
    var onPermanentDelete: () -> Void = {}

    private static let opinionFg = SabqTheme.adaptive(0x4B4FB0, 0x818CF8)
    private static let urgentFg = SabqTheme.adaptive(0xBF3038, 0xFB7185)

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            NavigationLink(value: AdminArticleEditorRoute(item: item)) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(item.title)
                        .font(SabqFonts.app(size: 15, weight: .semibold))
                        .foregroundStyle(SabqTheme.textPrimary)
                        .lineSpacing(3)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                    HStack(spacing: 4) {
                        Text(item.isOpinion ? "رأي" : "خبر")
                            .foregroundStyle(item.isOpinion ? Self.opinionFg : SabqTheme.primary)
                            .fontWeight(.semibold)
                        Text("· \(metaLine)")
                            .foregroundStyle(SabqTheme.textSecondary)
                            .lineLimit(1)
                    }
                    .font(SabqFonts.app(size: 12))
                    if item.awaitingRevision {
                        Text("بانتظار تعديل الكاتب")
                            .font(SabqFonts.app(size: 12, weight: .semibold))
                            .foregroundStyle(Self.urgentFg)
                    } else if let schedule = item.schedulePresentation(), item.status == .scheduled || schedule.isOverdue {
                        Text("\(schedule.title) \(schedule.fullLabel ?? schedule.detail)")
                            .font(SabqFonts.app(size: 12, weight: .semibold))
                            .foregroundStyle(schedule.isOverdue ? Self.urgentFg : SabqTheme.primary)
                            .lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint("يفتح المحرر الكامل")

            if isPublishing {
                ProgressView().controlSize(.small)
                    .frame(width: SabqLayout.touchTarget, height: SabqLayout.touchTarget)
            } else {
                Menu {
                    if item.status != .published && item.status != .archived {
                        Button(action: onPublish) { Label("نشر الآن", systemImage: "paperplane") }
                    }
                    if item.status != .archived {
                        Button(action: onRequestRevision) { Label("أعده للمراسل للتعديل", systemImage: "arrow.uturn.backward") }
                        Button(role: .destructive, action: onArchive) { Label("أرشفة", systemImage: "archivebox") }
                    } else {
                        Button(role: .destructive, action: onPermanentDelete) { Label("حذف نهائي", systemImage: "trash") }
                    }
                } label: {
                    Image(systemName: "ellipsis")
                        .font(SabqFonts.app(size: 15, weight: .semibold))
                        .foregroundStyle(SabqTheme.textSecondary)
                        .frame(width: 34, height: 34)
                        .background(Circle().fill(SabqTheme.background))
                        .frame(width: SabqLayout.touchTarget, height: SabqLayout.touchTarget)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("إجراءات")
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
    }

    private var metaLine: String {
        let label = item.status == .published && item.publishedAt != nil ? "نُشر" : "حُفظت"
        let date = item.status == .published ? (item.publishedAt ?? item.updatedAt) : item.updatedAt
        let when = "\(label) \(EditorialText.relative(date))"
        return item.author.isEmpty ? when : "\(item.author) · \(when)"
    }
}
