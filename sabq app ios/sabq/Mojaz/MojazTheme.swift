import SwiftUI

/// تصميم «موجزك» (اعتمده المالك 2026-12-22). التصميم السابق باقٍ في التطبيق
/// نفسه، والتبديل بينهما من «حسابي» بلا نسخة جديدة.
///
/// الآيفون العادي فقط: iPhone Duo وiPad يبقيان على حاوياتهما المخصصة.
enum MojazDesign {
    static let preferenceName = "mojaz_design_enabled"

    static func isActive(enabled: Bool, foldableObserved: Bool) -> Bool {
        enabled && FoldableDevice.isPhoneIdiom && !FoldableDevice.isFoldable(observed: foldableObserved)
    }
}

/// حالة مشتركة بين الحاوية وشاشاتها لا مكان لها في مكدّس التنقل.
@Observable
final class MojazShellState {
    static let shared = MojazShellState()
    private init() {}

    /// شاشة البحث ظاهرة: شريط التبويبات يبقى معها بلا تبويب محدد.
    var isSearchVisible = false
    /// يزداد كلما طُلب الانتقال إلى بطاقة التوقع في الرئيسية.
    var predictionRequest = 0
    /// آخر خبر فُتح من بطاقات الموجز: وحده يُفتح بحركة التكبير من البطاقة.
    var zoomedArticleID: String?
}

extension EnvironmentValues {
    @Entry var mojazZoomNamespace: Namespace.ID?
}

// MARK: - الألوان

extension Color {
    init(mojaz hex: UInt32, opacity: Double = 1) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: opacity
        )
    }
}

enum MojazColor {
    static let background = Color(mojaz: 0xF4F7FB)
    static let text = Color(mojaz: 0x1B2B3A)
    static let secondary = Color(mojaz: 0x55667A)
    static let link = Color(mojaz: 0x0B6FA8)
    static let numeral = Color(mojaz: 0x0B7BC1)
    static let action = Color(mojaz: 0x1E9BE6)
    static let selected = Color(mojaz: 0x0B84CC)
    static let soft = Color(mojaz: 0xE6F4FD)
    static let pale = Color(mojaz: 0xD3EAF9)
    static let shadow = Color(mojaz: 0x1C5A8C)

    static let playGradient = LinearGradient(
        colors: [Color(mojaz: 0x0A72B4), Color(mojaz: 0x1489D2)],
        startPoint: .leading, endPoint: .trailing
    )
    static let buttonGradient = LinearGradient(
        colors: [Color(mojaz: 0x0B7BC1), Color(mojaz: 0x1E9BE6)],
        startPoint: .topLeading, endPoint: .bottomTrailing
    )
    static let predictionGradient = LinearGradient(
        stops: [
            .init(color: Color(mojaz: 0x0A72B4), location: 0),
            .init(color: Color(mojaz: 0x0F84CB), location: 0.6),
            .init(color: Color(mojaz: 0x1E93DB), location: 1),
        ],
        startPoint: .topLeading, endPoint: .bottomTrailing
    )
    static let accountGradient = LinearGradient(
        stops: [
            .init(color: Color(mojaz: 0x0A72B4), location: 0),
            .init(color: Color(mojaz: 0x0F84CB), location: 0.5),
            .init(color: Color(mojaz: 0x3AA9EA), location: 1),
        ],
        startPoint: .topTrailing, endPoint: .bottomLeading
    )
}

// MARK: - الخط والأسطح

private struct MojazFont: ViewModifier {
    @ScaledMetric private var size: CGFloat
    private let weight: Font.Weight

    init(size: CGFloat, weight: Font.Weight) {
        _size = ScaledMetric(wrappedValue: size, relativeTo: .body)
        self.weight = weight
    }

    func body(content: Content) -> some View {
        content.font(.system(size: size, weight: weight))
    }
}

/// السطح الزجاجي الفاتح: الشريط السفلي والأزرار العائمة ولوحات العناوين.
private struct MojazGlass<S: InsettableShape>: ViewModifier {
    let shape: S
    let floats: Bool

    func body(content: Content) -> some View {
        content.background {
            shape
                .fill(.ultraThinMaterial)
                .overlay { shape.fill(Color.white.opacity(0.74)) }
                .overlay { shape.strokeBorder(Color.white.opacity(0.75), lineWidth: 1) }
                .shadow(
                    color: floats ? MojazColor.shadow.opacity(0.16) : .clear,
                    radius: floats ? 16 : 0, y: floats ? 10 : 0
                )
        }
    }
}

extension View {
    func mojazFont(_ size: CGFloat, _ weight: Font.Weight = .regular) -> some View {
        modifier(MojazFont(size: size, weight: weight))
    }

    func mojazGlass<S: InsettableShape>(_ shape: S, floats: Bool = true) -> some View {
        modifier(MojazGlass(shape: shape, floats: floats))
    }

    /// بطاقة بيضاء بظل خفيف.
    func mojazCard(radius: CGFloat = 30) -> some View {
        background {
            RoundedRectangle(cornerRadius: radius, style: .continuous)
                .fill(Color.white)
                .shadow(color: MojazColor.shadow.opacity(0.09), radius: 15, y: 10)
        }
    }

    /// مصدر حركة التكبير إلى صفحة الخبر (iOS 18 فأحدث).
    @ViewBuilder
    func mojazZoomSource(id: String, namespace: Namespace.ID?) -> some View {
        if #available(iOS 18.0, *), let namespace {
            matchedTransitionSource(id: id, in: namespace)
        } else {
            self
        }
    }

    @ViewBuilder
    func mojazZoomDestination(id: String, namespace: Namespace.ID?) -> some View {
        if #available(iOS 18.0, *), let namespace, MojazShellState.shared.zoomedArticleID == id {
            navigationTransition(.zoom(sourceID: id, in: namespace))
        } else {
            self
        }
    }
}

/// ضغطة هادئة: انكماش خفيف بلا تغيير لون.
struct MojazPressStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .opacity(configuration.isPressed ? 0.92 : 1)
            .animation(.spring(response: 0.28, dampingFraction: 0.7), value: configuration.isPressed)
    }
}

extension ButtonStyle where Self == MojazPressStyle {
    static var mojazPress: MojazPressStyle { MojazPressStyle() }
}

// MARK: - مكوّنات صغيرة مشتركة

struct MojazPhoto: View {
    let article: Article
    var pixels: CGFloat = 900

    var body: some View {
        FocalCachedAsyncImage(
            url: article.imageURL.flatMap { $0.isEmpty ? nil : URL(string: $0) },
            focalPoint: article.imageFocalPoint,
            maxPixelSize: pixels
        ) {
            SabqImagePlaceholder()
        }
        .accessibilityHidden(true)
    }
}

struct MojazSectionTitle: View {
    let title: String

    var body: some View {
        Text(title)
            .mojazFont(24, .heavy)
            .foregroundStyle(MojazColor.text)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityAddTraits(.isHeader)
    }
}

/// بطاقة صورة بعنوان زجاجي أسفلها: «أكمل مع»، «يبحثون عنه الآن»، «محفوظاتي».
struct MojazPhotoCard: View {
    let article: Article
    let width: CGFloat
    let height: CGFloat
    var radius: CGFloat = 30

    var body: some View {
        MojazPhoto(article: article)
            .frame(width: width, height: height)
            .overlay(alignment: .bottom) {
                Text(article.title)
                    .mojazFont(16, .bold)
                    .lineSpacing(3)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                    .foregroundStyle(MojazColor.text)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 12)
                    .mojazGlass(RoundedRectangle(cornerRadius: radius - 7, style: .continuous), floats: false)
                    .padding(8)
            }
            .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            .aiImageBadgeOverlay(
                isVisible: article.isAiGeneratedImage, model: article.aiImageModel,
                inset: 10, sizeScale: 0.85, corner: .topLeading
            )
            .shadow(color: MojazColor.shadow.opacity(0.10), radius: 14, y: 10)
            .accessibilityElement(children: .combine)
    }
}

/// صف خبر: مصغّرة وعنوان وسطر «القسم، الوقت».
struct MojazNewsRow: View {
    let article: Article

    var body: some View {
        HStack(spacing: 14) {
            MojazPhoto(article: article, pixels: 340)
                .frame(width: 104, height: 92)
                .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
            VStack(alignment: .leading, spacing: 6) {
                Text(article.title)
                    .mojazFont(16, .bold)
                    .lineSpacing(3)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                    .foregroundStyle(MojazColor.text)
                Text(verbatim: "\(article.categoryTitle)، \(article.relativeDate)")
                    .mojazFont(14)
                    .foregroundStyle(MojazColor.secondary)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// أيام الأسبوع حول اليوم: خمسة سابقة، اليوم، وغدًا.
struct MojazWeekStrip: View {
    let streak: Int
    var cellHeight: CGFloat = 62
    var numberSize: CGFloat = 19

    var body: some View {
        HStack(alignment: .top, spacing: 6) {
            ForEach(-5...1, id: \.self) { offset in
                cell(offset)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(MojazCopy.streakSentence(streak))
    }

    private func cell(_ offset: Int) -> some View {
        let calendar = SabqFormatters.riyadhCalendar
        let date = calendar.date(byAdding: .day, value: offset, to: Date()) ?? Date()
        let isToday = offset == 0
        let isDone = offset < 0 && -offset < streak
        let fill: Color = isToday ? MojazColor.selected : (isDone ? Color(mojaz: 0xD9EEFB) : Color(mojaz: 0xEEF3F8))
        let ink: Color = isToday ? .white : (isDone ? MojazColor.link : Color(mojaz: 0x617183))
        return VStack(spacing: 8) {
            Text(verbatim: "\(calendar.component(.day, from: date))")
                .mojazFont(numberSize, .heavy)
                .monospacedDigit()
                .foregroundStyle(ink)
                .frame(maxWidth: 44)
                .frame(height: cellHeight)
                .background {
                    RoundedRectangle(cornerRadius: 21, style: .continuous)
                        .fill(fill)
                        .shadow(color: isToday ? MojazColor.action.opacity(0.38) : .clear, radius: 10, y: 8)
                }
            Text(MojazCopy.weekday(calendar.component(.weekday, from: date)))
                .mojazFont(12)
                .foregroundStyle(MojazColor.secondary)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        }
        .frame(maxWidth: .infinity)
    }
}

// MARK: - الصياغة العربية

enum MojazCopy {
    /// العدد مع تمييزه: 1، 2، ثم 3–10 جمع، ثم 11–99 مفرد، والمئات بحسب آخر رقمين.
    static func count(_ n: Int, one: String, two: String, few: String, many: String, hundred: String) -> String {
        if n == 1 { return one }
        if n == 2 { return two }
        let digits = SabqFormatters.groupedLatin(n)
        switch n % 100 {
        case 3...10: return "\(digits) \(few)"
        case 11...99: return "\(digits) \(many)"
        default: return "\(digits) \(hundred)"
        }
    }

    static func news(_ n: Int) -> String {
        count(n, one: "خبر واحد", two: "خبران", few: "أخبار", many: "خبرًا", hundred: "خبر")
    }

    static func reads(_ n: Int) -> String {
        count(n, one: "قراءة واحدة", two: "قراءتان", few: "قراءات", many: "قراءة", hundred: "قراءة")
    }

    static func points(_ n: Int) -> String {
        count(n, one: "نقطة واحدة", two: "نقطتان", few: "نقاط", many: "نقطة", hundred: "نقطة")
    }

    /// الكلمة وحدها بجانب رقم مكتوب بحجم آخر.
    static func pointsUnit(_ n: Int) -> String {
        (3...10).contains(n % 100) ? "نقاط" : "نقطة"
    }

    static func minutes(_ n: Int) -> String {
        if n <= 1 { return "دقيقة" }
        if n == 2 { return "دقيقتين" }
        return (3...10).contains(n % 100) ? "\(n) دقائق" : "\(n) دقيقة"
    }

    static func briefMeta(count: Int, seconds: Double) -> String {
        "\(news(count)) في \(minutes(max(1, Int((seconds / 60).rounded()))))"
    }

    /// ما يُكتب تحت رقم الأيام الكبير.
    static func streakUnit(_ n: Int) -> String {
        switch n {
        case ...1: return "يوم، والبداية اليوم"
        case 2: return "يومان متتاليان"
        default:
            return (3...10).contains(n % 100) ? "أيام متتالية" : "يومًا متتاليًا"
        }
    }

    static func streakSentence(_ n: Int) -> String {
        switch n {
        case ...0: return "ابدأ سلسلتك اليوم"
        case 1: return "يوم واحد، والبداية اليوم"
        case 2: return "يومان متتاليان"
        default: return "\(n) \(streakUnit(n))"
        }
    }

    static func results(_ n: Int) -> String {
        count(n, one: "نتيجة واحدة", two: "نتيجتان", few: "نتائج", many: "نتيجة", hundred: "نتيجة")
    }

    static func weekday(_ component: Int) -> String {
        let names = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]
        return names.indices.contains(component - 1) ? names[component - 1] : ""
    }
}
