import SwiftUI

// «لوحة واحدة، قائمة واحدة» — التصور المعتمد 12-07
// (https://claude.ai/artifact/WuN3LBWeD8Yz9uWzhH8ZyH).
// كل لوحات الأدوار (المدير العام، مدير المحتوى، المراسل) تُبنى من هذه القطع
// فقط، حتى يبقى الشكل واحدًا: رأس، بطاقة «ما يخصك الآن» أرقامها هي التنقل،
// شرائح، ثم بطاقات بنود بنفس الشكل، ثم «إعدادات اللوحة».

enum Dash {
    static let canvas = SabqTheme.adaptive(0xF4F7FB, 0x0F1720)
    static let heroStart = SabqTheme.adaptive(0xE2F2FD, 0x162638)
    static let heroEnd = SabqTheme.adaptive(0xEEF1FE, 0x1C2138)
    static let blue = SabqTheme.adaptive(0x1E9BE6, 0x3AA9EE)
    static let blueSoft = SabqTheme.adaptive(0xE6F4FD, 0x152B3F)
    static let link = SabqTheme.adaptive(0x0B6FA8, 0x5CC4FF)
    static let hairline = SabqTheme.adaptive(0xEEF2F6, 0x1F2B38)
    static let shadow = Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.06)

    /// شارة البند: خلفية هادئة ونص أغمق من العائلة نفسها.
    enum Tone {
        case amber, blue, indigo, red, green, gray

        var fg: Color {
            switch self {
            case .amber: return SabqTheme.adaptive(0x946000, 0xFBBF24)
            case .blue: return SabqTheme.adaptive(0x0B6FA8, 0x5CC4FF)
            case .indigo: return SabqTheme.adaptive(0x4F46E5, 0x818CF8)
            case .red: return SabqTheme.adaptive(0xBF3038, 0xFB7185)
            case .green: return SabqTheme.adaptive(0x13734E, 0x4ADE80)
            case .gray: return SabqTheme.adaptive(0x55667A, 0xA6B5C4)
            }
        }

        var bg: Color {
            switch self {
            case .amber: return SabqTheme.adaptive(0xFFF6E5, 0x2F2515)
            case .blue: return SabqTheme.adaptive(0xE6F4FD, 0x152B3F)
            case .indigo: return SabqTheme.adaptive(0xEEF1FE, 0x1C2138)
            case .red: return SabqTheme.adaptive(0xFDECEF, 0x351820)
            case .green: return SabqTheme.adaptive(0xE8F6EF, 0x14291F)
            case .gray: return SabqTheme.adaptive(0xF0F3F7, 0x1A2430)
            }
        }
    }

    /// «الاثنين 7 ديسمبر · المدير العام»: أرقام لاتينية وتقويم ميلادي.
    static func eyebrow(_ role: String) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ar_SA@numbers=latn;calendar=gregorian")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = .autoupdatingCurrent
        f.dateFormat = "EEEE d MMMM"
        return "\(f.string(from: Date())) · \(role)"
    }
}

/// رأس واحد لكل لوحة: سطر صغير بالدور والتاريخ، ثم «لوحة التحكم».
struct DashHeader: View {
    let eyebrow: String
    var title: String = "لوحة التحكم"

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(eyebrow)
                .font(SabqFonts.app(size: 13))
                .foregroundStyle(SabqTheme.textSecondary)
            Text(title)
                .font(SabqFonts.app(size: 28, weight: .bold))
                .foregroundStyle(SabqTheme.textPrimary)
                .accessibilityAddTraits(.isHeader)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct DashTile: Identifiable {
    let id: String
    let count: Int
    let label: String
}

/// «ما يخصك الآن»: الرقم الكبير، وتحته ثلاث خانات هي نفسها التنقل
/// (لمس خانة يختار شريحتها). لا شيء ينتظر؟ سطر هادئ بدل «0».
struct DashHero: View {
    var label: String = "ما يخصك الآن"
    let total: Int
    let unit: String
    var note: String? = nil
    var calmText: String? = "لا شيء ينتظر قرارك الآن"
    let tiles: [DashTile]
    let selected: String?
    var footer: [(String, String)] = []
    let onSelect: (String) -> Void

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 22, style: .continuous)
        VStack(alignment: .leading, spacing: 12) {
            if total == 0, let calmText {
                Label {
                    Text(calmText)
                } icon: {
                    Image(systemName: "checkmark.circle.fill").foregroundStyle(Dash.blue)
                }
                .font(SabqFonts.app(size: 15, weight: .semibold))
                .foregroundStyle(SabqTheme.textPrimary)
            } else {
                VStack(alignment: .leading, spacing: 2) {
                    Text(label)
                        .font(SabqFonts.app(size: 13))
                        .foregroundStyle(SabqTheme.textSecondary)
                    HStack(alignment: .lastTextBaseline, spacing: 6) {
                        Text("\(total)")
                            .font(SabqFonts.app(size: 34, weight: .bold))
                            .monospacedDigit()
                            .contentTransition(.numericText())
                        Text(unit)
                            .font(SabqFonts.app(size: 16, weight: .bold))
                        Spacer(minLength: 0)
                        if let note {
                            Text(note)
                                .font(SabqFonts.app(size: 12))
                                .foregroundStyle(SabqTheme.textSecondary)
                        }
                    }
                    .foregroundStyle(SabqTheme.textPrimary)
                }
            }
            HStack(spacing: 8) {
                ForEach(tiles.activeFirst) { tile in
                    let on = selected == tile.id
                    Button { onSelect(tile.id) } label: {
                        VStack(alignment: .leading, spacing: 0) {
                            Text("\(tile.count)")
                                .font(SabqFonts.app(size: 22, weight: .bold))
                                .monospacedDigit()
                                .foregroundStyle(tile.count == 0 ? SabqTheme.textTertiary : SabqTheme.textPrimary)
                            Text(tile.label)
                                .font(SabqFonts.app(size: 12))
                                .foregroundStyle(SabqTheme.textSecondary)
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                        .padding(.horizontal, 10)
                        .padding(.vertical, 9)
                        .frame(maxWidth: .infinity, minHeight: 58, alignment: .leading)
                        .background(RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .fill(SabqTheme.surface.opacity(on ? 1 : 0.85)))
                        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .stroke(on ? Dash.blue : .clear, lineWidth: 2))
                        .shadow(color: on ? Dash.blue.opacity(0.18) : .clear, radius: 7, y: 3)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(tile.count) \(tile.label)")
                    .accessibilityAddTraits(on ? [.isSelected] : [])
                }
            }
            if !footer.isEmpty {
                HStack(spacing: 14) {
                    ForEach(footer.indices, id: \.self) { index in
                        (Text(footer[index].0 + " ") + Text(footer[index].1).bold().foregroundColor(SabqTheme.textPrimary))
                            .font(SabqFonts.app(size: 12))
                            .foregroundStyle(SabqTheme.textSecondary)
                            .monospacedDigit()
                    }
                    Spacer(minLength: 0)
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(shape.fill(LinearGradient(colors: [Dash.heroStart, Dash.heroEnd], startPoint: .topLeading, endPoint: .bottomTrailing)))
        .overlay(shape.stroke(Color.white.opacity(0.9), lineWidth: 1))
    }
}

struct DashChip: Identifiable {
    let id: String
    let title: String
    let count: Int?
}

// الترتيب حسب النشاط (طلبه 12-07): ما فيه عدد أولًا، ثم الباقي بترتيبه.
extension Array where Element == DashTile {
    var activeFirst: [DashTile] { filter { $0.count > 0 } + filter { $0.count <= 0 } }
}

extension Array where Element == DashChip {
    var activeFirst: [DashChip] { filter { ($0.count ?? 0) > 0 } + filter { ($0.count ?? 0) <= 0 } }
}

/// صف الشرائح الوحيد في اللوحة.
struct DashChipRow: View {
    let chips: [DashChip]
    let selected: String
    let onSelect: (String) -> Void

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(chips.activeFirst) { chip in
                        EditorialChip(title: chip.title, count: chip.count, selected: selected == chip.id) {
                            guard selected != chip.id else { return }
                            onSelect(chip.id)
                        }
                        .id(chip.id)
                    }
                }
                .padding(.vertical, 6)
                .padding(.horizontal, 2)
            }
            .onChange(of: selected) { _, id in
                withAnimation(.snappy(duration: 0.25)) { proxy.scrollTo(id, anchor: .center) }
            }
        }
    }
}

struct DashPill: View {
    let text: String
    let tone: Dash.Tone

    init(_ text: String, _ tone: Dash.Tone) {
        self.text = text
        self.tone = tone
    }

    var body: some View {
        Text(text)
            .font(SabqFonts.app(size: 12, weight: .semibold))
            .monospacedDigit()
            .foregroundStyle(tone.fg)
            .padding(.horizontal, 10)
            .padding(.vertical, 3)
            .background(Capsule(style: .continuous).fill(tone.bg))
    }
}

/// زر الفعل الأهم في البطاقة (شكله فقط؛ يُلف بزر أو رابط).
struct DashActionLabel: View {
    let title: String
    var soft = false

    var body: some View {
        Text(title)
            .font(SabqFonts.app(size: 13, weight: .semibold))
            .foregroundStyle(soft ? Dash.link : Color.white)
            .padding(.horizontal, 18)
            .frame(minHeight: 40)
            .background(Capsule(style: .continuous).fill(soft ? Dash.blueSoft : Dash.blue))
            .contentShape(Capsule())
    }
}

/// زر ⋯ (شكله فقط؛ يُلف بقائمة).
struct DashMoreLabel: View {
    var body: some View {
        Image(systemName: "ellipsis")
            .font(SabqFonts.app(size: 15, weight: .semibold))
            .foregroundStyle(SabqTheme.textSecondary)
            .frame(width: 40, height: 40)
            .background(Circle().fill(Dash.canvas))
            .frame(width: 44, height: 44)
            .contentShape(Rectangle())
            .accessibilityLabel("إجراءات")
    }
}

/// بطاقة البند الواحدة لكل اللوحات: شارات، العنوان، من ومتى، ثم ما يمرَّر
/// في `actions` (زر أزرق واحد، والباقي تحت ⋯).
struct DashCard<Extra: View, Actions: View>: View {
    let pills: [(String, Dash.Tone)]
    let title: String
    let meta: String
    @ViewBuilder var extra: () -> Extra
    @ViewBuilder var actions: () -> Actions

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if !pills.isEmpty {
                HStack(spacing: 6) {
                    ForEach(pills.indices, id: \.self) { index in
                        DashPill(pills[index].0, pills[index].1)
                    }
                }
            }
            Text(title)
                .font(SabqFonts.app(size: 15, weight: .semibold))
                .foregroundStyle(SabqTheme.textPrimary)
                .lineSpacing(3)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 2)
            if !meta.isEmpty {
                Text(meta)
                    .font(SabqFonts.app(size: 12))
                    .foregroundStyle(SabqTheme.textSecondary)
                    .lineLimit(2)
            }
            extra()
            HStack(spacing: 8) {
                actions()
            }
            .padding(.top, 4)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .dashSurface()
    }
}

extension DashCard where Extra == EmptyView {
    init(pills: [(String, Dash.Tone)], title: String, meta: String, @ViewBuilder actions: @escaping () -> Actions) {
        self.init(pills: pills, title: title, meta: meta, extra: { EmptyView() }, actions: actions)
    }
}

/// ملاحظة داخل البطاقة (ملاحظة المحرر، سبب الحجز…).
struct DashNote: View {
    let text: String
    var tone: Dash.Tone = .amber

    var body: some View {
        Text(text)
            .font(SabqFonts.app(size: 12))
            .foregroundStyle(tone.fg)
            .lineSpacing(2)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(tone.bg))
            .padding(.top, 4)
    }
}

/// «لا شيء هنا الآن» لشريحة فارغة.
struct DashEmpty: View {
    var text: String = "لا شيء هنا الآن"
    var detail: String? = nil

    var body: some View {
        VStack(spacing: 8) {
            Image(systemName: "checkmark")
                .font(SabqFonts.app(size: 18, weight: .bold))
                .foregroundStyle(Dash.blue)
                .frame(width: 40, height: 40)
                .background(Circle().fill(Dash.blueSoft))
                .accessibilityHidden(true)
            Text(text)
                .font(SabqFonts.app(size: 14))
                .foregroundStyle(SabqTheme.textSecondary)
            if let detail {
                Text(detail)
                    .font(SabqFonts.app(size: 12))
                    .foregroundStyle(SabqTheme.textTertiary)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 30)
    }
}

/// «إعدادات اللوحة»: صفوف داخل مجموعة بيضاء واحدة آخر الصفحة.
struct DashSettingsGroup<Content: View>: View {
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("إعدادات اللوحة")
                .font(SabqFonts.app(size: 13))
                .foregroundStyle(SabqTheme.textSecondary)
                .padding(.horizontal, 4)
            VStack(spacing: 0) {
                content()
            }
            .dashSurface()
        }
        .padding(.top, 12)
    }
}

/// صف داخل «إعدادات اللوحة».
struct DashSettingsRow: View {
    let title: String
    let value: String
    var busy = false

    var body: some View {
        HStack {
            Text(title)
                .font(SabqFonts.app(size: 14))
                .foregroundStyle(SabqTheme.textPrimary)
            Spacer(minLength: 8)
            if busy {
                ProgressView().controlSize(.small)
            } else {
                Text(value)
                    .font(SabqFonts.app(size: 13, weight: .semibold))
                    .foregroundStyle(Dash.link)
                Image(systemName: "chevron.left")
                    .font(SabqFonts.app(size: 11, weight: .semibold))
                    .foregroundStyle(SabqTheme.textTertiary)
            }
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
        .contentShape(Rectangle())
    }
}

extension View {
    /// سطح البطاقة: أبيض، حواف 18، ظل خفيف جدًا.
    func dashSurface() -> some View {
        background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(SabqTheme.surface))
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .shadow(color: Dash.shadow, radius: 5, x: 0, y: 2)
    }

    /// إطار اللوحة: خلفية واحدة، بلا شريط التطبيق السفلي.
    func dashPage() -> some View {
        toolbar(.hidden, for: .tabBar)
            .background(Dash.canvas.ignoresSafeArea())
            .sabqRTL()
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(Dash.canvas, for: .navigationBar)
    }
}
