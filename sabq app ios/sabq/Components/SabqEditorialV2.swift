import SwiftUI

// «الاتجاه الثاني» لشاشتي «حسابي» و«لوحة التحكم» (تجربة 2026-12-05، نموذج Juice
// الذي اختاره المالك): صفحة بيضاء مفتوحة بلا صناديق، أقسام تفصلها خطوط شعرية،
// تسميات صغيرة رمادية فوق كل قسم، والأزرق وحده لونًا. الجرأة من البنية والخط.
// القيم منقولة من نموذج Juice كما هي؛ لا تُستعمل خارج الشاشتين قبل اعتمادها.

nonisolated enum V2 {
    static let canvas = SabqTheme.adaptive(0xFFFFFF, 0x0B121A)
    static let subtle = SabqTheme.adaptive(0xF7F7F7, 0x141D27)
    /// خلفية العنصر المميَّز والتبويب النشط.
    static let tint = SabqTheme.adaptive(0xE8F7FC, 0x13283A)
    static let tintBorder = SabqTheme.adaptive(0xC7E6F8, 0x22415C)
    static let hairline = SabqTheme.adaptive(0xE6E6E6, 0x24313F)
    static let hairlineSoft = SabqTheme.adaptive(0xEFEFEF, 0x1E2933)
    static let ink = SabqTheme.adaptive(0x111111, 0xF0F4F8)
    static let inkSecondary = SabqTheme.adaptive(0x555555, 0xA6B5C4)
    static let inkMuted = SabqTheme.adaptive(0x767676, 0x8E9EAE)
    static let inkSubtle = SabqTheme.adaptive(0xAAAAAA, 0x5E6E7E)
    /// أزرق سبق #1E9BE6 للتعبئات، ونسخة أعمق للنص على الخلفية الفاتحة.
    static let blue = SabqTheme.adaptive(0x1E9BE6, 0x3AA9EE)
    static let blueInk = SabqTheme.adaptive(0x1677B3, 0x5CC4FF)
    static let urgent = SabqTheme.adaptive(0xC8364B, 0xFF8A96)
    static let urgentFill = SabqTheme.adaptive(0xFDE8E8, 0x3A1A1E)

    static func font(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        SabqFonts.app(size: size, weight: weight)
    }
}

/// تسمية القسم الصغيرة الرمادية («عملي في سبق»، «العرض»…).
struct V2Eyebrow: View {
    let title: String
    var trailing: String? = nil

    var body: some View {
        HStack {
            Text(title)
                .font(V2.font(12.5, .semibold))
                .foregroundStyle(V2.inkMuted)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            if let trailing {
                Text(trailing)
                    .font(V2.font(12, .medium))
                    .foregroundStyle(V2.inkMuted)
            }
        }
        .padding(.bottom, 8)
    }
}

/// خط شعري كامل العرض بين الأقسام.
struct V2Rule: View {
    var soft = false
    var body: some View {
        Rectangle()
            .fill(soft ? V2.hairlineSoft : V2.hairline)
            .frame(height: 1)
            .accessibilityHidden(true)
    }
}

/// زر كبسولة بحدّ شعري («تعديل الملف الشخصي»، «كلمة المرور»).
struct V2OutlinePill: View {
    let title: String
    let systemImage: String

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: systemImage)
                .font(V2.font(13, .medium))
                .accessibilityHidden(true)
            Text(title)
                .font(V2.font(14, .medium))
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .foregroundStyle(V2.ink)
        .frame(maxWidth: .infinity, minHeight: 40)
        .background(Capsule(style: .continuous).fill(V2.canvas))
        .overlay(Capsule(style: .continuous).stroke(V2.hairline, lineWidth: 1))
        .contentShape(Capsule())
    }
}

/// شارة كبسولة صغيرة بحدّ أزرق («مدير النظام»، «3 بانتظارك»).
struct V2OutlineBadge: View {
    let text: String

    var body: some View {
        Text(text)
            .font(V2.font(12, .semibold))
            .monospacedDigit()
            .foregroundStyle(V2.blueInk)
            .lineLimit(1)
            .padding(.horizontal, 9)
            .padding(.vertical, 2.5)
            .background(Capsule(style: .continuous).fill(V2.canvas))
            .overlay(Capsule(style: .continuous).stroke(V2.blue.opacity(0.35), lineWidth: 1))
    }
}

/// تبويبات الحالة: كبسولات نصية، النشط بخلفية سماوية ونص أزرق.
struct V2StatusTabs: View {
    let selected: AdminArticleStatus
    let onSelect: (AdminArticleStatus) -> Void

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 6) {
                ForEach(AdminArticleStatus.allCases) { status in
                    let isActive = status == selected
                    Button { onSelect(status) } label: {
                        Text(status.label)
                            .font(V2.font(14, isActive ? .semibold : .medium))
                            .foregroundStyle(isActive ? V2.blueInk : V2.inkMuted)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                            .padding(.horizontal, 12)
                            .frame(minHeight: 36)
                            .background(Capsule(style: .continuous).fill(isActive ? V2.tint : Color.clear))
                            .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(isActive ? [.isSelected] : [])
                }
                Spacer(minLength: 0)
            }
            V2Rule()
        }
        .animation(.snappy(duration: 0.2), value: selected)
    }
}

/// مبدّل صغير بكبسولة رمادية، المختار أبيض بظل خفيف («كلاسيكي / موسّع»).
struct V2Segmented: View {
    let accessibilityTitle: String
    @Binding var selection: String
    let options: [(value: String, label: String)]

    var body: some View {
        HStack(spacing: 0) {
            ForEach(options.indices, id: \.self) { index in
                let option = options[index]
                let isActive = option.value == selection
                Button { selection = option.value } label: {
                    Text(option.label)
                        .font(V2.font(13, isActive ? .semibold : .medium))
                        .foregroundStyle(isActive ? V2.ink : V2.inkMuted)
                        .padding(.horizontal, 12)
                        .frame(minHeight: 30)
                        .background(
                            Capsule(style: .continuous)
                                .fill(isActive ? V2.canvas : Color.clear)
                                .shadow(color: isActive ? Color.black.opacity(0.08) : .clear, radius: 2, y: 1)
                        )
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isActive ? [.isSelected] : [])
            }
        }
        .padding(3)
        .background(Capsule(style: .continuous).fill(V2.subtle))
        .overlay(Capsule(style: .continuous).stroke(V2.hairlineSoft, lineWidth: 1))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(accessibilityTitle)
        .animation(.snappy(duration: 0.18), value: selection)
    }
}

/// زر دائري صغير بحدّ شعري (خطوات حجم الخط).
struct V2StepButton: View {
    let label: String
    let accessibilityTitle: String
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(label)
                .font(V2.font(13, .semibold))
                .foregroundStyle(V2.ink)
                .frame(width: 32, height: 32)
                .background(Circle().fill(V2.canvas))
                .overlay(Circle().stroke(V2.hairline, lineWidth: 1))
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(accessibilityTitle)
    }
}
