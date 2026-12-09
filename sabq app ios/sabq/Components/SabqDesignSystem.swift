import SwiftUI
import UIKit

// The single source of truth for Sabq's visual tokens: colour, type, spacing
// and corner radii. Screens read semantic roles from here; raw hex values,
// point sizes and radii do not belong in view code.

// MARK: - Colour

nonisolated enum SabqTheme {
    static func adaptive(_ light: UInt32, _ dark: UInt32,
                         highContrastLight: UInt32? = nil, highContrastDark: UInt32? = nil) -> Color {
        Color(UIColor { traits in
            let isDark = traits.userInterfaceStyle == .dark
            let high = traits.accessibilityContrast == .high
            let hex = isDark ? (high ? highContrastDark ?? dark : dark)
                : (high ? highContrastLight ?? light : light)
            return UIColor(red: CGFloat((hex >> 16) & 255) / 255,
                           green: CGFloat((hex >> 8) & 255) / 255,
                           blue: CGFloat(hex & 255) / 255, alpha: 1)
        })
    }

    // Brand and actions.

    /// سماوي سبق #4CBCFD — للشعار والزخرفة فقط؛ تباينه على الأبيض 2.1 فلا يصلح لنص.
    nonisolated static let brandSky = Color(red: 76 / 255.0, green: 188 / 255.0, blue: 253 / 255.0)
    /// روابط، اسم القسم، وعناصر التنقل النشطة. يتقدم عليه ثيم اليوم الوطني حين يُفعَّل.
    static var primary: Color {
        NationalDayTheme.isActive ? NationalDayTheme.accent : basePrimary
    }
    /// خلفية الأزرار الممتلئة؛ داكنة بما يكفي لنص أبيض في الوضعين.
    static var actionFill: Color {
        NationalDayTheme.isActive ? NationalDayTheme.canvas : baseActionFill
    }
    static let onAction = Color.white
    private static let basePrimary = adaptive(0x096EBD, 0x5CC4FF)
    private static let baseActionFill = adaptive(0x096EBD, 0x1A6FA8)

    // Text.

    static let textPrimary = adaptive(0x1B2B3A, 0xF0F4F8)
    static let textSecondary = adaptive(0x55667A, 0xA6B5C4, highContrastLight: 0x1B2B3A, highContrastDark: 0xF0F4F8)
    static let textTertiary = adaptive(0x617183, 0x8E9EAE, highContrastLight: 0x1B2B3A, highContrastDark: 0xF0F4F8)

    // تجربة هوية «مكتب سبق» (طلب المالك 2026-10-31، فرع feat/ios-desk-palette-trial):
    // صفحة رمادية مزرقّة ناعمة، بطاقات بيضاء بظل خفيف بلا حدّ، وتعبئات هادئة
    // تميل للسماوي. القيم منسوخة من DeskTheme في «sabq desk ios».

    static let background = adaptive(0xF4F7FB, 0x0B121A)
    static let surface = adaptive(0xFFFFFF, 0x141D27)
    /// أشرطة الفصل بين الأقسام والبلوكات الهادئة (الموجز الذكي، الحقول).
    static let surfaceMuted = adaptive(0xEFF6FC, 0x152230)
    static let surfaceStrong = adaptive(0xDFECF7, 0x1F3145)
    /// خلفية البطاقات المميزة بهوية سبق السماوية الهادئة، مثل الموجز الصوتي.
    static let skyTint = adaptive(0xF3F8FD, 0x13202E)
    /// إطار سماوي ناعم للبطاقات التحريرية المميزة.
    static let skyOutline = adaptive(0xDCEAF7, 0x22364A)
    /// حدّ شعري ناعم للبطاقات البيضاء يفصلها بهدوء عن خلفية الصفحة.
    static let cardBorder = adaptive(0xDCEAF7, 0x223244)
    /// خط رفيع بين الأخبار داخل القائمة.
    static let separator = adaptive(0xE2E9F0, 0x24313F)
    /// حدود عناصر التحكم (حقول، أزرار ثانوية).
    static let outline = adaptive(0xCFDCE8, 0x334354)
    /// خلفية الشرائح غير المختارة ومسار المبدّل (chipGrey في المكتب).
    static let chipFill = adaptive(0xEBF0F6, 0x1F2A36)

    // Status.

    /// العاجل وحده.
    static let breaking = adaptive(0xC8102E, 0xFF6B6B)
    static let success = adaptive(0x13734E, 0x73D9A9)
    static let warning = adaptive(0x946000, 0xF2C76D)
    static let danger = adaptive(0xBF3038, 0xFF9297)
    static let teal = adaptive(0x08785F, 0x70DCC0)
    static let disabledFill = adaptive(0xE6EAEE, 0x2A3644)
    static let disabledInk = adaptive(0x55626F, 0xA3B1BF)

    static let shadow = Color(red: 27 / 255.0, green: 43 / 255.0, blue: 58 / 255.0).opacity(0.06)
    /// ظل بطاقة المكتب: يحل محل الحدّ الرفيع حول البطاقات البيضاء.
    static let cardShadowRadius: CGFloat = 10
    static let cardShadowY: CGFloat = 3
    static let deepShadow = Color.black.opacity(0.05)

    // Legacy names kept so existing screens resolve to the system above;
    // new code uses the semantic names.

    static let ink = textPrimary
    static let secondaryInk = textSecondary
    static let tertiaryInk = textTertiary
    static var primaryStart: Color { primary }
    static var primaryEnd: Color { primary }
    static var brandBlue: Color { primary }
    static var sky: Color { primary }
    static let paleFill = surfaceMuted
    static let publicSurface = surfaceMuted
    static let identityCard = surfaceMuted
    static let softFill = surfaceStrong
    static let gold = warning
    static let coral = danger
    static let leaf = success
    static let emerald = success

    static var brandGradient: LinearGradient {
        LinearGradient(colors: [actionFill, actionFill], startPoint: .topLeading, endPoint: .bottomTrailing)
    }

    // Corner radii: three values only.

    nonisolated static let cardRadius: CGFloat = SabqRadius.medium
    nonisolated static let blockRadius: CGFloat = SabqRadius.medium
    nonisolated static let tileRadius: CGFloat = SabqRadius.medium
    nonisolated static let buttonRadius: CGFloat = SabqRadius.medium
    nonisolated static let chipRadius: CGFloat = SabqRadius.small
}

nonisolated enum SabqRadius {
    /// صور مصغّرة، وسوم، شارات.
    static let small: CGFloat = 8
    /// بطاقات، صور داخل البطاقات، أزرار.
    static let medium: CGFloat = 16
    // الكبسولة: `Capsule()` مباشرة.
}

// MARK: - Spacing

/// Editorial layout primitives on a 4-point grid.
nonisolated enum SabqLayout {
    static let space4: CGFloat = 4
    static let space8: CGFloat = 8
    static let space12: CGFloat = 12
    static let space16: CGFloat = 16
    static let space24: CGFloat = 24
    static let space32: CGFloat = 32
    static let space40: CGFloat = 40
    /// هامش الصفحة الأفقي.
    static let pageMargin: CGFloat = 16
    /// المسافة بين قسمين في الصفحة.
    static let sectionGap: CGFloat = 32
    /// الحشوة الرأسية لصف خبر في قائمة.
    static let rowPadding: CGFloat = 16
    static let pageInset: CGFloat = 20
    static let cardInset: CGFloat = 16
    static let controlHeight: CGFloat = 48
    static let touchTarget: CGFloat = 44
    static let readingWidth: CGFloat = 680
    /// حشوة أسفل كل صفحة تمرير حتى لا يغطي شريط التبويبات العائم آخر صف.
    static let tabBarClearance: CGFloat = 96
}

// MARK: - Type

/// Native system typography (SF Arabic for Arabic), matching Sabq Desk.
/// Semantic roles keep Dynamic Type and reader size controls independent.
nonisolated struct SabqTextRole: Sendable {
    let size: CGFloat
    let weight: Weight
    let style: Font.TextStyle
    let lineSpacing: CGFloat
    /// عناوين الأخبار (عنوان الخبر، البارز، صفوف القوائم) بخط IBM Plex Sans Arabic
    /// عبر `uiFont` الذي يرسم به `SabqRTLText` العناوين؛ تسميات الواجهة بـ`font`
    /// تبقى بخط النظام (تجربة المالك 2026-11-24).
    var isNewsHeadline = false

    enum Weight: Sendable { case regular, medium, semibold, bold }

    var font: Font { font(boldText: false) }

    private func plexName(boldText: Bool) -> String {
        switch weight {
        case .regular: boldText ? SabqFonts.semibold : SabqFonts.regular
        case .medium: boldText ? SabqFonts.semibold : SabqFonts.medium
        case .semibold: boldText ? SabqFonts.bold : SabqFonts.semibold
        case .bold: SabqFonts.bold
        }
    }

    /// يحترم «النص العريض» في إعدادات الإتاحة بدرجة وزن إضافية.
    func font(boldText: Bool) -> Font {
        return SabqFonts.editorial(style, size: size, weight: swiftUIWeight, boldText: boldText)
    }

    /// Base size for `SabqRTLText`, which scales it with `uiTextStyle`.
    var uiFont: UIFont { uiFont(adding: 0) }

    /// يتبع إعداد «حجم الخط» في صفحة الخبر: يزيد أو ينقص بقدر ما غيّره القارئ.
    func uiFont(adding delta: CGFloat) -> UIFont {
        let pointSize = max(12, size + delta)
        if isNewsHeadline, let plex = UIFont(name: plexName(boldText: false), size: pointSize) {
            return plex
        }
        return .systemFont(ofSize: pointSize, weight: uiWeight)
    }

    var uiTextStyle: UIFont.TextStyle {
        switch style {
        case .largeTitle: .largeTitle
        case .title: .title1
        case .title2: .title2
        case .title3: .title3
        case .headline: .headline
        case .subheadline: .subheadline
        case .callout: .callout
        case .footnote: .footnote
        case .caption: .caption1
        case .caption2: .caption2
        default: .body
        }
    }

    private var swiftUIWeight: Font.Weight {
        switch weight {
        case .regular: .regular
        case .medium: .medium
        case .semibold: .semibold
        case .bold: .bold
        }
    }

    private var uiWeight: UIFont.Weight {
        switch weight {
        case .regular: .regular
        case .medium: .medium
        case .semibold: .semibold
        case .bold: .bold
        }
    }
}

/// Desk type scale: medium list headlines, bold display titles, regular body.
/// Article body remains 18pt for long-form reading; timestamp remains 11pt.
nonisolated enum SabqType {
    static let articleTitle = SabqTextRole(size: 23, weight: .bold, style: .title, lineSpacing: 3, isNewsHeadline: true)
    static let leadTitle = SabqTextRole(size: 21, weight: .bold, style: .title2, lineSpacing: 2, isNewsHeadline: true)
    static let sectionHeading = SabqTextRole(size: 20, weight: .bold, style: .title3, lineSpacing: 0)
    static let rowTitle = SabqTextRole(size: 16, weight: .medium, style: .headline, lineSpacing: 2, isNewsHeadline: true)
    static let openedRowTitle = SabqTextRole(size: 16, weight: .regular, style: .headline, lineSpacing: 2, isNewsHeadline: true)
    static let articleBody = SabqTextRole(size: 18, weight: .regular, style: .body, lineSpacing: 5)
    static let excerpt = SabqTextRole(size: 15, weight: .regular, style: .subheadline, lineSpacing: 1)
    static let meta = SabqTextRole(size: 13, weight: .regular, style: .footnote, lineSpacing: 0)
    /// اسم القسم داخل سطر البيانات.
    static let metaEmphasis = SabqTextRole(size: 13, weight: .semibold, style: .footnote, lineSpacing: 0)
    static let tag = SabqTextRole(size: 12, weight: .semibold, style: .caption, lineSpacing: 0)
    /// توقيت النشر في كل التطبيق: أصغر من سطر البيانات (قرار المالك 2026-10-19).
    static let timestamp = SabqTextRole(size: 11, weight: .regular, style: .caption2, lineSpacing: 0)
    static let button = SabqTextRole(size: 16, weight: .semibold, style: .callout, lineSpacing: 0)

    // Roles used by the account, discovery and form screens before the scale above.
    static var pageTitle: Font { SabqFonts.editorial(.title, size: 26, weight: .semibold) }
    static var sectionTitle: Font { SabqFonts.editorial(.title3, size: 20, weight: .semibold) }
    static var headline: Font { SabqFonts.editorial(.headline, size: 18, weight: .semibold) }
    static var body: Font { SabqFonts.editorial(.body, size: 17) }
    static var label: Font { SabqFonts.editorial(.subheadline, size: 15, weight: .semibold) }
    static var caption: Font { SabqFonts.editorial(.caption, size: 13) }
}

extension SabqTextRole {
    /// سلّم مضغوط لعمود الأقسام في رئيسية Duo (ثلث العرض): كل درجة أصغر
    /// بنسبة واحدة فتبقى المراتب متناسقة. على غير ذلك يعيد الدرجة كما هي.
    func scaled(_ compact: Bool) -> SabqTextRole {
        guard compact else { return self }
        let target: CGFloat
        switch size {
        case 20...: target = (size * 0.8).rounded()
        case 15...: target = size - 2
        default: target = max(11, size - 1)
        }
        return SabqTextRole(size: target, weight: weight, style: style, lineSpacing: max(0, lineSpacing - 1),
                            isNewsHeadline: isNewsHeadline)
    }
}

extension View {
    /// One quiet surface per editorial group; rows share it without nested cards.
    func sabqNewsSurface() -> some View {
        modifier(SabqNewsSurfaceModifier())
    }

    func sabqText(_ role: SabqTextRole) -> some View {
        font(role.font).lineSpacing(role.lineSpacing)
    }
}

/// Consistent text-field surface; focus and error remain explicit at the call site.
struct SabqInputSurface: ViewModifier {
    func body(content: Content) -> some View {
        content
            .padding(.horizontal, SabqLayout.space16)
            .padding(.vertical, SabqLayout.space12)
            .frame(minHeight: SabqLayout.controlHeight)
            .background(SabqTheme.surface, in: RoundedRectangle(cornerRadius: SabqTheme.buttonRadius))
            .overlay(RoundedRectangle(cornerRadius: SabqTheme.buttonRadius)
                .stroke(SabqTheme.outline, lineWidth: 1))
    }
}

/// السطح التحريري الأبيض؛ داخل سطح جامع (`sabqFlatSurface`) يُرسم المحتوى بلا إطار.
struct SabqNewsSurfaceModifier: ViewModifier {
    @Environment(\.sabqFlatSurface) private var flat

    func body(content: Content) -> some View {
        let shape = RoundedRectangle(cornerRadius: SabqRadius.medium, style: .continuous)
        if flat {
            content
        } else {
            content
                .background(
                    shape.fill(SabqTheme.surface)
                        .shadow(color: SabqTheme.shadow, radius: SabqTheme.cardShadowRadius, y: SabqTheme.cardShadowY)
                )
                .overlay(shape.strokeBorder(SabqTheme.cardBorder, lineWidth: 0.75))
        }
    }
}
