import SabqDeskDesign
import SabqDeskKit
import SwiftUI

// Grouped rows and form fields shared by the application detail, agency
// management and their sheets (approved mockup 2026-12-07). Same look as the
// agency file's groups: grey section title, white rounded card, 48pt rows.

/// Section title + white rounded card.
struct PubGroup<Content: View>: View {
    var title: String?
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let title {
                Text(title)
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .padding(.top, 8)
                    .padding(.horizontal, 2)
            }
            VStack(spacing: 0) { content }
                .background(DeskCardBackground(radius: DeskRadius.large))
        }
    }
}

/// Hairline between rows inside a `PubGroup`.
struct PubRowDivider: View {
    var body: some View {
        Divider().overlay(DeskTheme.hairline).padding(.leading, 48)
    }
}

/// Icon · title · value on the far side. `ltr` keeps emails and numbers readable.
struct PubRow: View {
    let symbol: String
    let title: String
    var value: String?
    var ltr = false
    var valueTone: DeskTone?
    var tone: DeskTone?
    /// A trailing chevron (the row opens a screen).
    var opens = false

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: symbol)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(tone?.ink ?? DeskTheme.link)
                .frame(width: 24)
            Text(title)
                .deskText(DeskType.excerpt)
                .fontWeight(tone == nil ? .regular : .semibold)
                .foregroundStyle(tone?.ink ?? DeskTheme.textPrimary)
                .lineLimit(1)
            Spacer(minLength: 8)
            if let value, !value.isEmpty {
                Text(verbatim: value)
                    .deskText(valueTone == nil ? DeskType.meta : DeskType.metaEmphasis)
                    .foregroundStyle(valueTone?.ink ?? DeskTheme.textSecondary)
                    .lineLimit(1)
                    .truncationMode(.middle)
                    .environment(\.layoutDirection, ltr ? .leftToRight : .rightToLeft)
            }
            if opens {
                Image(systemName: "chevron.left")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(DeskTheme.textTertiary)
            }
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// Small label above an editable text (the edit sheets).
struct PubFieldRow: View {
    let label: String
    @Binding var text: String
    var placeholder = "—"
    var ltr = false
    var keyboard: UIKeyboardType = .default
    var secure = false

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label)
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
            Group {
                if secure {
                    SecureField(placeholder, text: $text)
                } else {
                    TextField(placeholder, text: $text)
                }
            }
            .font(DeskFonts.app(size: 16))
            .foregroundStyle(DeskTheme.textPrimary)
            .keyboardType(keyboard)
            .textInputAutocapitalization(ltr ? .never : .sentences)
            .autocorrectionDisabled(ltr)
            .multilineTextAlignment(.leading)
            .environment(\.layoutDirection, ltr ? .leftToRight : .rightToLeft)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 9)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Icon · title · switch.
struct PubToggleRow: View {
    let symbol: String
    let title: String
    @Binding var isOn: Bool

    var body: some View {
        Toggle(isOn: $isOn) {
            HStack(spacing: 10) {
                Image(systemName: symbol)
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(DeskTheme.link)
                    .frame(width: 24)
                Text(title)
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textPrimary)
            }
        }
        .tint(Color(red: 0x34 / 255, green: 0xC7 / 255, blue: 0x59 / 255))
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
    }
}

/// Icon · title · compact date chip.
struct PubDateRow: View {
    let symbol: String
    let title: String
    @Binding var date: Date
    var from: Date?

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: symbol)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(DeskTheme.link)
                .frame(width: 24)
            Text(title)
                .deskText(DeskType.excerpt)
                .foregroundStyle(DeskTheme.textPrimary)
            Spacer(minLength: 8)
            if let from {
                DatePicker("", selection: $date, in: from..., displayedComponents: .date).labelsHidden()
            } else {
                DatePicker("", selection: $date, displayedComponents: .date).labelsHidden()
            }
        }
        .environment(\.locale, Locale(identifier: "en_GB"))
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
    }
}

/// Free text inside a group («ملاحظات للإدارة»).
struct PubNotesField: View {
    let placeholder: String
    @Binding var text: String

    var body: some View {
        TextField(placeholder, text: $text, axis: .vertical)
            .font(DeskFonts.app(size: 15))
            .lineLimit(3...6)
            .padding(.horizontal, 14)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, minHeight: 70, alignment: .topLeading)
    }
}

/// Grey hint line under a group.
struct PubHint: View {
    let text: String

    var body: some View {
        Text(text)
            .deskText(DeskType.meta)
            .foregroundStyle(DeskTheme.textSecondary)
            .padding(.horizontal, 4)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Full-width soft pill («＋ إضافة باقة»، «＋ إضافة موظف»).
struct PubAddButton: View {
    let title: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Label(title, systemImage: "plus")
                .font(DeskFonts.app(size: 15, weight: .semibold))
                .foregroundStyle(DeskTheme.link)
                .frame(maxWidth: .infinity, minHeight: 46)
                .background(DeskTheme.softBlue, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.plain)
    }
}

/// Initial on a soft disc (members and editors).
struct PubInitialAvatar: View {
    let name: String

    var body: some View {
        Text(verbatim: String(name.trimmingCharacters(in: .whitespaces).prefix(1)))
            .font(DeskFonts.app(size: 14, weight: .bold))
            .foregroundStyle(DeskTheme.link)
            .frame(width: 36, height: 36)
            .background(DeskTheme.softBlue, in: Circle())
            .accessibilityHidden(true)
    }
}

/// Day strings the server expects (YYYY-MM-DD, Riyadh calendar day).
enum PubDay {
    private static func formatter() -> DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = RiyadhTime.timeZone
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }

    static func string(_ date: Date) -> String { formatter().string(from: date) }

    static func date(_ string: String?) -> Date? {
        guard let string else { return nil }
        return formatter().date(from: string)
    }

    static func oneYearFromToday() -> Date {
        Calendar(identifier: .gregorian).date(byAdding: .year, value: 1, to: Date()) ?? Date()
    }
}

