import SabqDeskDesign
import SabqDeskKit
import SwiftUI

// Building blocks of «ناشرو سبق», on the desk's tokens (light, SF Arabic,
// Sabq blue, soft cards). Approved mockup 2026-12-05.

enum PubColor {
    /// Soft lavender end of the hero gradient (Atlas icon family).
    static let lavender = Color(red: 0xEE / 255, green: 0xEC / 255, blue: 0xFF / 255)
    static let ringTrack = Color(red: 0xE6 / 255, green: 0xEE / 255, blue: 0xF6 / 255)
}

/// The page title row used at the top of every tab.
struct PubHeader: View {
    let title: String
    var subtitle: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(verbatim: "SABQ PUBLISHERS")
                .font(DeskFonts.app(size: 11, weight: .semibold))
                .tracking(1.6)
                .foregroundStyle(DeskTheme.link)
            Text(title)
                .deskText(DeskType.pageTitle)
                .foregroundStyle(DeskTheme.textPrimary)
                .accessibilityAddTraits(.isHeader)
            if let subtitle {
                Text(subtitle)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Credit ring: share of the package left, with the number inside.
struct CreditRing: View {
    let credit: StaffPublisherCredit?
    var size: CGFloat = 46

    var body: some View {
        ZStack {
            if credit?.isUnlimited == true {
                // Open package: a calm teal disc with ∞, no ring to read.
                Circle().fill(DeskTheme.teal.opacity(0.12))
                Text(verbatim: "∞")
                    .font(DeskFonts.app(size: size * 0.48, weight: .bold))
                    .foregroundStyle(DeskTheme.teal)
            } else {
                Circle().stroke(PubColor.ringTrack, lineWidth: size * 0.11)
                Circle()
                    .trim(from: 0, to: share)
                    .stroke(tint, style: StrokeStyle(lineWidth: size * 0.11, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                Text(verbatim: label)
                    .font(DeskFonts.app(size: size * 0.32, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(credit != nil && share <= 0.1 ? DeskTheme.danger : DeskTheme.textPrimary)
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
                    .padding(size * 0.14)
            }
        }
        .frame(width: size, height: size)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(accessibility)
    }

    private var share: Double { credit?.remainingShare ?? 0 }

    private var label: String {
        guard let credit else { return "–" }
        return credit.isUnlimited ? "∞" : "\(credit.remainingCredits)"
    }

    private var tint: Color {
        guard let credit else { return DeskTheme.disabledInk }
        if credit.isUnlimited { return DeskTheme.teal }
        if share <= 0.1 { return DeskTheme.danger }
        if share <= 0.25 { return DeskTheme.warning }
        return DeskTheme.buttonBlue
    }

    private var accessibility: String {
        guard let credit else { return "لا توجد باقة نشطة" }
        if credit.isUnlimited { return "باقة مفتوحة" }
        return "يبقى \(credit.remainingCredits) من \(credit.totalCredits)"
    }
}

/// Agency logo, or its first letter on soft blue.
struct AgencyAvatar: View {
    let name: String
    let logoURL: String?
    var size: CGFloat = 44

    var body: some View {
        let radius = size * 0.28
        Group {
            if let url = logoURL.flatMap(URL.init(string:)), url.scheme == "https" {
                AsyncImage(url: url) { phase in
                    if let image = phase.image {
                        // Fit inside a clean white tile so wide marks aren't clipped.
                        image
                            .resizable()
                            .scaledToFit()
                            .padding(max(3, size * 0.1))
                            .frame(width: size, height: size)
                            .background(Color.white)
                    } else {
                        initials
                    }
                }
                .frame(width: size, height: size)
            } else {
                initials
            }
        }
        .frame(width: size, height: size)
        .background(DeskTheme.softBlue, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: radius, style: .continuous)
                .stroke(DeskTheme.hairline, lineWidth: 0.5)
        )
        .accessibilityHidden(true)
    }

    private var initials: some View {
        Text(String(name.trimmingCharacters(in: .whitespaces).prefix(1)))
            .font(DeskFonts.app(size: size * 0.42, weight: .bold))
            .foregroundStyle(DeskTheme.link)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// Wait time chip: calm / warning / late, in Latin digits.
struct WaitChip: View {
    let since: Date

    private func duration(_ date: Date) -> String {
        let minutes = max(0, Int(date.timeIntervalSince(since) / 60))
        if minutes < 60 { return "\(minutes) د" }
        if minutes < 48 * 60 {
            return minutes % 60 == 0 ? "\(minutes / 60) ساعة" : "\(minutes / 60) س و\(minutes % 60) د"
        }
        return "\(minutes / 1440) يوم"
    }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 60)) { context in
        let level = PublisherWait.level(since: since, now: context.date)
        HStack(spacing: 4) {
            Circle().fill(color(level)).frame(width: 6, height: 6)
            Text(verbatim: duration(context.date))
                .font(DeskFonts.app(size: 12, weight: .semibold))
                .monospacedDigit()
        }
        .foregroundStyle(color(level))
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .background(color(level).opacity(0.1), in: Capsule())
        .accessibilityLabel("ينتظر منذ \(duration(context.date))")
        }
    }

    private func color(_ level: PublisherWait.Level) -> Color {
        switch level {
        case .calm: return DeskTheme.success
        case .warning: return DeskTheme.warning
        case .late: return DeskTheme.danger
        }
    }
}

/// Small coloured label («خبر»، «تغريدة»، «متوقفة»...).
struct PubTag: View {
    let text: String
    var tone: DeskTone = .info

    var body: some View {
        Text(text)
            .deskText(DeskType.tag)
            .foregroundStyle(tone.ink)
            .padding(.horizontal, 8)
            .padding(.vertical, 3)
            .background(tone.fill, in: Capsule())
    }
}

extension StaffPublisherQueueKind {
    var tone: DeskTone {
        switch self {
        case .article: return .info
        case .tweet: return .teal
        case .request, .renewalAccepted: return .warning
        case .application: return .success
        case .unknown: return .neutral
        }
    }

    var symbol: String {
        switch self {
        case .article: return "doc.text"
        case .tweet: return "bubble.left"
        case .request: return "envelope"
        case .renewalAccepted: return "checkmark.seal"
        case .application: return "person.badge.plus"
        case .unknown: return "tray"
        }
    }
}

extension StaffPublisherHealth {
    var tone: DeskTone {
        switch self {
        case .suspended, .creditsOut, .packageExpired, .windowEnded: return .danger
        case .expiringSoon, .noPackage: return .warning
        case .healthy, .unknown: return .success
        }
    }
}

/// Small pill button used inside cards (approve / return / open).
struct PillButtonStyle: ButtonStyle {
    enum Kind { case primary, soft, danger }
    var kind: Kind = .primary
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(DeskFonts.app(size: 14, weight: .semibold))
            .padding(.horizontal, 16)
            .frame(minHeight: 38)
            .foregroundStyle(foreground)
            .background(background, in: Capsule())
            .opacity(configuration.isPressed ? 0.8 : 1)
            .contentShape(Capsule())
    }

    private var foreground: Color {
        guard isEnabled else { return DeskTheme.disabledInk }
        switch kind {
        case .primary: return .white
        case .soft: return DeskTheme.link
        case .danger: return DeskTheme.danger
        }
    }

    private var background: Color {
        guard isEnabled else { return DeskTheme.disabledFill }
        switch kind {
        case .primary: return DeskTheme.buttonBlue
        case .soft: return DeskTheme.chipGrey
        case .danger: return DeskTheme.danger.opacity(0.1)
        }
    }
}

/// Selectable chip for filters and segments.
struct FilterChip: View {
    let title: String
    var count: Int?
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Text(title)
                if let count, count > 0 {
                    Text(verbatim: "\(count)")
                        .monospacedDigit()
                        .padding(.horizontal, 7)
                        .padding(.vertical, 1)
                        .frame(minWidth: 22)
                        .background(selected ? Color.white.opacity(0.25) : DeskTheme.surface, in: Capsule())
                }
            }
            .font(DeskFonts.app(size: 14, weight: .semibold))
            .lineLimit(1)
            .fixedSize()
            .padding(.horizontal, 14)
            .frame(minHeight: 36)
            .foregroundStyle(selected ? Color.white : DeskTheme.textPrimary)
            .background(selected ? DeskTheme.selectedFill : DeskTheme.chipGrey, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// Centered empty / error state with the mascot.
struct PubEmptyState: View {
    let title: String
    var message: String?
    var retry: (() -> Void)?

    var body: some View {
        VStack(spacing: DeskLayout.space12) {
            Image("Mascot")
                .resizable()
                .scaledToFit()
                .frame(height: 110)
                .accessibilityHidden(true)
            Text(title)
                .deskText(DeskType.sectionHeading)
                .foregroundStyle(DeskTheme.textPrimary)
                .multilineTextAlignment(.center)
            if let message {
                Text(message)
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .multilineTextAlignment(.center)
            }
            if let retry {
                Button("أعد المحاولة", action: retry)
                    .buttonStyle(PillButtonStyle(kind: .soft))
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, DeskLayout.space32)
        .padding(.horizontal, DeskLayout.space24)
    }
}

/// Red one-line error under a form.
struct PubErrorLine: View {
    let message: String

    var body: some View {
        Label(message, systemImage: "exclamationmark.circle")
            .deskText(DeskType.meta)
            .foregroundStyle(DeskTheme.danger)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// A required or optional note, written in a sheet before a decision.
struct NoteSheet: View {
    let title: String
    let prompt: String
    let actionTitle: String
    var minLength = 0
    var destructive = false
    /// Shortcuts fill the editor; the reviewer can always edit them before
    /// submitting. Kept optional so existing note sheets remain unchanged.
    var suggestions: [String] = []
    /// The action sits in the navigation bar (mockup 2026-12-07) instead of a big button.
    var actionInToolbar = false
    let submit: (String) async -> String?

    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var isBusy = false
    @State private var error: String?
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: DeskLayout.space12) {
                Text(prompt)
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textSecondary)
                if !suggestions.isEmpty {
                    Menu {
                        ForEach(suggestions, id: \.self) { suggestion in
                            Button {
                                text = suggestion
                            } label: {
                                Text(suggestion)
                            }
                        }
                    } label: {
                        Label("مقترحات سريعة", systemImage: "text.badge.plus")
                            .font(DeskFonts.app(size: 14, weight: .semibold))
                    }
                    .tint(DeskTheme.link)
                }
                TextEditor(text: $text)
                    .focused($focused)
                    .font(DeskFonts.app(size: 16))
                    .scrollContentBackground(.hidden)
                    .padding(10)
                    .frame(minHeight: 150)
                    .background(DeskTheme.surface, in: RoundedRectangle(cornerRadius: DeskRadius.medium))
                    .overlay(RoundedRectangle(cornerRadius: DeskRadius.medium).stroke(DeskTheme.outline))
                    .environment(\.layoutDirection, .rightToLeft)
                if minLength > 0 {
                    Text(verbatim: "\(trimmed.count) / \(minLength)+")
                        .deskText(DeskType.timestamp)
                        .foregroundStyle(DeskTheme.textTertiary)
                        .environment(\.layoutDirection, .leftToRight)
                        .frame(maxWidth: .infinity, alignment: .trailing)
                }
                if let error { PubErrorLine(message: error) }
                if !actionInToolbar {
                    Button {
                        send()
                    } label: {
                        HStack {
                            if isBusy { ProgressView().tint(.white) }
                            Text(actionTitle)
                        }
                    }
                    .buttonStyle(DeskPrimaryButtonStyle(destructive: destructive))
                    .disabled(isBusy || trimmed.count < minLength)
                }
                Spacer()
            }
            .padding(DeskLayout.pageMargin)
            .background(DeskTheme.background)
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("إلغاء") { dismiss() }
                }
                if actionInToolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        if isBusy {
                            ProgressView()
                        } else {
                            Button(actionTitle) { send() }
                                .fontWeight(.semibold)
                                .tint(destructive ? DeskTheme.danger : DeskTheme.link)
                                .disabled(trimmed.count < max(minLength, 1))
                        }
                    }
                }
            }
        }
        .onAppear { focused = true }
        .presentationDetents([.medium, .large])
    }

    private var trimmed: String { text.trimmingCharacters(in: .whitespacesAndNewlines) }

    private func send() {
        isBusy = true
        error = nil
        Task {
            let failure = await submit(trimmed)
            isBusy = false
            if let failure {
                error = failure
            } else {
                dismiss()
            }
        }
    }
}

/// Plain-text paragraphs from article HTML (no web view needed for review).
enum PubHTML {
    static func paragraphs(_ html: String) -> [String] {
        var text = html
        for tag in ["</p>", "<br>", "<br/>", "<br />", "</h2>", "</h3>", "</li>", "</blockquote>"] {
            text = text.replacingOccurrences(of: tag, with: "\n", options: .caseInsensitive)
        }
        text = text.replacingOccurrences(of: "<[^>]+>", with: "", options: .regularExpression)
        let entities = ["&nbsp;": " ", "&amp;": "&", "&quot;": "\"", "&#39;": "'", "&lt;": "<", "&gt;": ">"]
        for (key, value) in entities {
            text = text.replacingOccurrences(of: key, with: value)
        }
        return text.components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
    }
}

enum PubDate {
    static func day(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = RiyadhTime.locale
        formatter.timeZone = RiyadhTime.timeZone
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.dateFormat = "d MMMM yyyy"
        return formatter.string(from: date)
    }

    /// Riyadh clock time in Latin digits, e.g. «9:42 PM».
    static func time(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = RiyadhTime.timeZone
        formatter.dateFormat = "h:mm a"
        return formatter.string(from: date)
    }
}

/// Bottom confirmation toast driven by `PublishersModel.toast`.
struct ToastOverlay: ViewModifier {
    @Environment(PublishersModel.self) private var model

    func body(content: Content) -> some View {
        content.overlay(alignment: .bottom) {
            if let toast = model.toast {
                Label {
                    Text(toast).foregroundStyle(DeskTheme.textPrimary)
                } icon: {
                    Image(systemName: model.toastIsError ? "exclamationmark.circle.fill" : "checkmark.circle.fill")
                        .foregroundStyle(model.toastIsError ? DeskTheme.danger : DeskTheme.success)
                }
                    .font(DeskFonts.app(size: 15, weight: .semibold))
                    .multilineTextAlignment(.leading)
                    .padding(.horizontal, 18)
                    .padding(.vertical, 12)
                    .background(DeskTheme.surface, in: Capsule())
                    .shadow(color: DeskShadow.card.color.opacity(2), radius: 14, y: 4)
                    .padding(.horizontal, 20)
                    .padding(.bottom, DeskLayout.tabBarClearance)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
                    .task(id: toast) {
                        try? await Task.sleep(for: .seconds(2.4))
                        withAnimation { model.toast = nil }
                    }
            }
        }
        .animation(.spring(duration: 0.35), value: model.toast)
    }
}

/// «أدخله: خالد»: who entered a story or tweet, on the far side of the status row.
struct EnteredByLabel: View {
    let name: String

    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: "person.fill")
                .font(.system(size: 10, weight: .semibold))
            Text(name)
                .lineLimit(1)
        }
        .font(DeskFonts.app(size: 12, weight: .medium))
        .foregroundStyle(DeskTheme.textSecondary)
        .accessibilityLabel("أدخله \(name)")
    }
}
