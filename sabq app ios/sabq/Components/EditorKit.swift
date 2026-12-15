import SwiftUI

// «محرر بشكل الويب» — التصور المعتمد 12-07
// (https://claude.ai/artifact/XTjzgC2WeGydrw5scYa63w).
// كل شاشات الإدخال في لوحات الأدوار (محرر المدير العام، إضافة خبر المراسل،
// محرر الكاتب، طلب التعديل واستعراضه) تُبنى من هذه القطع فقط حتى يبقى الشكل
// واحدًا: بطاقة رأس، «قبل النشر»، بطاقات بيضاء ناعمة، حبوب، صفوف بعنوان جانبي،
// وشريط سفلي ثابت فيه الفعل الأهم.

enum Ed {
    static let ink = SabqTheme.adaptive(0x1B2B3A, 0xE8EEF4)
    static let body = SabqTheme.adaptive(0x3A4B5C, 0xC9D3DE)
    static let muted = SabqTheme.adaptive(0x55667A, 0xA6B5C4)
    static let faint = SabqTheme.adaptive(0x8A99AA, 0x7D8B9A)
    static let placeholder = SabqTheme.adaptive(0xA6B3C2, 0x5F6D7C)
    static let line = SabqTheme.adaptive(0xE1E8F0, 0x26323F)
    static let card = SabqTheme.adaptive(0xFFFFFF, 0x16202B)
    static let well = SabqTheme.adaptive(0xF4F7FB, 0x0F1720)
    static let warnLine = SabqTheme.adaptive(0xF3E3C2, 0x4A3A1C)
    static let violet = Color(red: 123 / 255, green: 108 / 255, blue: 246 / 255)
    static let gradient = LinearGradient(
        colors: [Dash.blue, violet],
        startPoint: .trailing, endPoint: .leading
    )
}

// MARK: - Card

/// بطاقة بيضاء ناعمة (حافة 20 وظل خفيف) مع عنوان اختياري وسطر صغير بجانبه.
struct EdCard<Content: View>: View {
    var title: String?
    var trailing: String?
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title {
                HStack {
                    Text(title)
                        .font(SabqFonts.app(size: 15, weight: .bold))
                        .foregroundStyle(Ed.ink)
                        .accessibilityAddTraits(.isHeader)
                    Spacer(minLength: 8)
                    if let trailing {
                        Text(trailing)
                            .font(SabqFonts.app(size: 12))
                            .foregroundStyle(Ed.faint)
                    }
                }
            }
            content
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Ed.card))
        .shadow(color: Dash.shadow, radius: 3, y: 1)
    }
}

/// عنوان صغير رمادي فوق الحقل، وعدّاد الأحرف في الطرف الآخر.
struct EdFieldLabel: View {
    let text: String
    var counter: String?

    var body: some View {
        HStack {
            Text(text)
            Spacer(minLength: 8)
            if let counter {
                Text(counter).monospacedDigit()
                    .environment(\.layoutDirection, .leftToRight)
            }
        }
        .font(SabqFonts.app(size: 12))
        .foregroundStyle(Ed.faint)
    }
}

struct EdHairline: View {
    var body: some View {
        Rectangle().fill(Dash.hairline).frame(height: 1)
    }
}

// MARK: - Pills

enum EdPillStyle { case outline, soft, blue }

/// زر حبة (دائري الطرفين). يوضع داخل Button أو PhotosPicker.
struct EdPill: View {
    let title: String
    var systemImage: String?
    var style: EdPillStyle = .outline
    var loading = false

    var body: some View {
        HStack(spacing: 6) {
            if loading {
                ProgressView().controlSize(.mini).tint(fg)
            } else if let systemImage {
                Image(systemName: systemImage).font(SabqFonts.app(size: 12, weight: .semibold))
            }
            Text(title).font(SabqFonts.app(size: 13, weight: .semibold)).lineLimit(1)
        }
        .foregroundStyle(fg)
        .padding(.horizontal, 14)
        .frame(minHeight: 36)
        .background(Capsule().fill(bg))
        .overlay(Capsule().stroke(stroke, lineWidth: 1))
        .padding(.vertical, 4)
        .contentShape(Capsule())
    }

    private var fg: Color {
        switch style {
        case .outline: return Ed.ink
        case .soft: return Dash.link
        case .blue: return .white
        }
    }
    private var bg: Color {
        switch style {
        case .outline: return Ed.card
        case .soft: return Dash.blueSoft
        case .blue: return Dash.blue
        }
    }
    private var stroke: Color {
        switch style {
        case .outline: return Ed.line
        case .soft: return Dash.blueSoft
        case .blue: return Dash.blue
        }
    }
}

/// الزر المتدرج «تحرير وتوليد شامل»: اللمسة الجريئة الوحيدة في الشاشة.
struct EdGradientLabel: View {
    let title: String
    var systemImage = "sparkles"
    var loading = false

    var body: some View {
        HStack(spacing: 8) {
            if loading {
                ProgressView().controlSize(.small).tint(.white)
            } else {
                Image(systemName: systemImage).font(SabqFonts.app(size: 15, weight: .bold))
            }
            Text(title).font(SabqFonts.app(size: 15, weight: .bold))
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, minHeight: 48)
        .background(RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Ed.gradient))
        .contentShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

/// صف حبوب يلتف إلى سطر جديد عند الضيق.
struct EdPillRow<Content: View>: View {
    @ViewBuilder var content: Content
    var body: some View {
        AdminFlowLayout(spacing: 8) { content }
    }
}

// MARK: - Header

/// بطاقة الرأس: رجوع، اسم الشاشة، شارة الحالة، «تم الحفظ»، و⋯.
struct EdHeaderCard<Menu: View>: View {
    let title: String
    var status: String?
    var tone: Dash.Tone = .gray
    var savedText: String?
    /// «chevron.backward» للشاشات المدفوعة، و«xmark» للنوافذ المنبثقة.
    var backIcon = "chevron.backward"
    let onBack: () -> Void
    @ViewBuilder var menu: Menu

    var body: some View {
        HStack(spacing: 10) {
            Button(action: onBack) {
                Image(systemName: backIcon)
                    .font(SabqFonts.app(size: 16, weight: .semibold))
                    .foregroundStyle(Ed.ink)
                    .frame(width: 40, height: 40)
                    .background(Circle().fill(Ed.well))
                    .frame(width: 44, height: 44)
                    .contentShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(backIcon == "xmark" ? "إغلاق" : "رجوع")

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 8) {
                    Text(title)
                        .font(SabqFonts.app(size: 17, weight: .bold))
                        .foregroundStyle(Ed.ink)
                        .lineLimit(1)
                    if let status {
                        Text(status)
                            .font(SabqFonts.app(size: 11.5, weight: .semibold))
                            .foregroundStyle(tone.fg)
                            .padding(.horizontal, 10).padding(.vertical, 2)
                            .background(Capsule().fill(tone.bg))
                    }
                }
                if let savedText {
                    Text(savedText)
                        .font(SabqFonts.app(size: 11.5))
                        .foregroundStyle(Dash.Tone.green.fg)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            if Menu.self != EmptyView.self {
                SwiftUI.Menu {
                    menu
                } label: {
                    Image(systemName: "ellipsis")
                        .font(SabqFonts.app(size: 16, weight: .semibold))
                        .foregroundStyle(Ed.ink)
                        .frame(width: 40, height: 40)
                        .background(Circle().fill(Ed.well))
                        .frame(width: 44, height: 44)
                        .contentShape(Circle())
                }
                .accessibilityLabel("خيارات أخرى")
            }
        }
        .padding(.vertical, 10).padding(.horizontal, 10)
        .frame(maxWidth: .infinity)
        .background(RoundedRectangle(cornerRadius: 20, style: .continuous).fill(Ed.card))
        .shadow(color: Dash.shadow, radius: 3, y: 1)
    }
}

extension EdHeaderCard where Menu == EmptyView {
    init(title: String, status: String? = nil, tone: Dash.Tone = .gray, savedText: String? = nil,
         backIcon: String = "chevron.backward", onBack: @escaping () -> Void) {
        self.init(title: title, status: status, tone: tone, savedText: savedText,
                  backIcon: backIcon, onBack: onBack) { EmptyView() }
    }
}

// MARK: - Readiness («قبل النشر»)

struct EdCheck: Identifiable, Hashable {
    let id: String
    let label: String
    let ok: Bool
}

struct EdReadinessCard: View {
    var title = "قبل النشر"
    let checks: [EdCheck]

    private var done: Int { checks.filter(\.ok).count }

    var body: some View {
        EdCard(title: title, trailing: "\(done) من \(checks.count) جاهز") {
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Dash.hairline)
                    Capsule().fill(Dash.blue)
                        .frame(width: checks.isEmpty ? 0 : geo.size.width * CGFloat(done) / CGFloat(checks.count))
                }
            }
            .frame(height: 6)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                ForEach(checks) { check in
                    HStack(spacing: 8) {
                        Image(systemName: check.ok ? "checkmark" : "exclamationmark")
                            .font(SabqFonts.app(size: 10, weight: .bold))
                            .foregroundStyle(check.ok ? .white : Dash.Tone.amber.fg)
                            .frame(width: 20, height: 20)
                            .background(Circle().fill(check.ok ? Dash.Tone.green.fg : Dash.Tone.amber.bg))
                        Text(check.label)
                            .font(SabqFonts.app(size: 13, weight: .semibold))
                            .foregroundStyle(check.ok ? Dash.Tone.green.fg : Dash.Tone.amber.fg)
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                        Spacer(minLength: 0)
                    }
                    .padding(.horizontal, 10).frame(minHeight: 38)
                    .background(
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .fill(check.ok ? Dash.Tone.green.bg : Ed.card)
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 14, style: .continuous)
                            .stroke(check.ok ? Color.clear : Ed.warnLine, lineWidth: 1)
                    )
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel("\(check.label): \(check.ok ? "جاهز" : "ناقص")")
                }
            }
        }
    }
}

// MARK: - Rows

/// صف بعنوان جانبي رمادي ثابت العرض وقيمة عريضة، وفاصل رفيع تحته.
struct EdSideRow<Content: View>: View {
    let label: String
    var divider = true
    @ViewBuilder var content: Content

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 10) {
                Text(label)
                    .font(SabqFonts.app(size: 13.5))
                    .foregroundStyle(Ed.muted)
                    .frame(width: 84, alignment: .leading)
                content
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .frame(minHeight: 48)
            if divider { EdHairline() }
        }
    }
}

/// قيمة صف قابلة للضغط مع سهم اختيار.
struct EdRowValue: View {
    let text: String
    var placeholder = false

    var body: some View {
        HStack {
            Text(text)
                .font(SabqFonts.app(size: 14.5, weight: placeholder ? .regular : .semibold))
                .foregroundStyle(placeholder ? Ed.placeholder : Ed.ink)
                .lineLimit(1)
            Spacer(minLength: 6)
            Image(systemName: "chevron.down")
                .font(SabqFonts.app(size: 12, weight: .semibold))
                .foregroundStyle(Ed.placeholder)
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }
}

/// مفتاح مقسّم بشكل حبة: المحدد أزرق بنص أبيض.
struct EdSegmented<Value: Hashable>: View {
    let options: [(Value, String)]
    @Binding var selection: Value

    var body: some View {
        HStack(spacing: 4) {
            ForEach(options.indices, id: \.self) { index in
                let option = options[index]
                let on = option.0 == selection
                Button {
                    withAnimation(.snappy(duration: 0.2)) { selection = option.0 }
                } label: {
                    Text(option.1)
                        .font(SabqFonts.app(size: 13, weight: .semibold))
                        .foregroundStyle(on ? .white : Ed.muted)
                        .frame(maxWidth: .infinity, minHeight: 34)
                        .background(Capsule().fill(on ? Dash.blue : Color.clear))
                        .shadow(color: on ? Dash.blue.opacity(0.3) : .clear, radius: 5, y: 3)
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(4)
        .background(Capsule().fill(Ed.well))
        .frame(minHeight: 44)
    }
}

struct EdToggleRow: View {
    let title: String
    @Binding var isOn: Bool
    var divider = true

    var body: some View {
        VStack(spacing: 0) {
            Toggle(isOn: $isOn) {
                Text(title)
                    .font(SabqFonts.app(size: 14.5, weight: .semibold))
                    .foregroundStyle(Ed.ink)
            }
            .tint(Dash.blue)
            .frame(minHeight: 48)
            if divider { EdHairline() }
        }
    }
}

/// حقل نص بلا إطار داخل بطاقة (العنوان الكبير، الوصف، الموجز).
struct EdTextArea: View {
    let placeholder: String
    @Binding var text: String
    var size: CGFloat = 14.5
    var weight: Font.Weight = .regular
    var color: Color = Ed.body
    var lines: ClosedRange<Int> = 1...8

    var body: some View {
        TextField("", text: $text, prompt: Text(placeholder).foregroundStyle(Ed.placeholder), axis: .vertical)
            .font(SabqFonts.app(size: size, weight: weight))
            .foregroundStyle(color)
            .lineSpacing(size * 0.35)
            .lineLimit(lines)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// حقل نص في بئر رمادي خفيف (SEO، رابط الصورة).
struct EdWellField: View {
    let placeholder: String
    @Binding var text: String
    var lines: ClosedRange<Int> = 1...3
    var ltr = false

    var body: some View {
        TextField("", text: $text, prompt: Text(placeholder).foregroundStyle(Ed.placeholder), axis: .vertical)
            .font(SabqFonts.app(size: 14))
            .foregroundStyle(Ed.ink)
            .lineLimit(lines)
            .textInputAutocapitalization(ltr ? .never : .sentences)
            .environment(\.layoutDirection, ltr ? .leftToRight : .rightToLeft)
            .padding(.horizontal, 12).padding(.vertical, 10)
            .frame(minHeight: 44)
            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Ed.well))
    }
}

// MARK: - Bottom bar

/// الشريط السفلي الثابت: الجاهزية، عدد الكلمات/حالة الحفظ، ثم «مسودة» و«نشر».
struct EdBottomBar: View {
    var ready: String?
    var meta: String?
    var secondaryTitle: String?
    var secondaryLoading = false
    var onSecondary: (() -> Void)?
    let primaryTitle: String
    var primaryLoading = false
    var primaryDisabled = false
    let onPrimary: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            if let ready {
                Text(ready)
                    .font(SabqFonts.app(size: 12, weight: .bold))
                    .foregroundStyle(Dash.link)
                    .padding(.horizontal, 10).padding(.vertical, 5)
                    .background(Capsule().fill(Dash.blueSoft))
            }
            Text(meta ?? "")
                .font(SabqFonts.app(size: 11.5))
                .foregroundStyle(Ed.faint)
                .lineLimit(2)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let secondaryTitle, let onSecondary {
                Button(action: onSecondary) {
                    HStack(spacing: 6) {
                        if secondaryLoading { ProgressView().controlSize(.mini) }
                        Text(secondaryTitle)
                    }
                    .font(SabqFonts.app(size: 14, weight: .bold))
                    .foregroundStyle(Ed.ink)
                    .padding(.horizontal, 16).frame(minHeight: 44)
                    .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Ed.card))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Ed.line, lineWidth: 1))
                    .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .buttonStyle(.plain)
                .disabled(primaryLoading || secondaryLoading)
            }
            Button(action: onPrimary) {
                Group {
                    if primaryLoading {
                        ProgressView().tint(.white)
                    } else {
                        Text(primaryTitle)
                    }
                }
                .font(SabqFonts.app(size: 14, weight: .bold))
                .foregroundStyle(.white)
                .padding(.horizontal, 16).frame(minWidth: 96, minHeight: 44)
                .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Dash.blue))
                .contentShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
            .buttonStyle(.plain)
            .disabled(primaryDisabled || primaryLoading || secondaryLoading)
            .opacity(primaryDisabled ? 0.5 : 1)
        }
        .padding(.horizontal, 14).padding(.top, 10).padding(.bottom, 8)
        .background(
            Ed.card.opacity(0.96)
                .background(.ultraThinMaterial)
                .overlay(alignment: .top) { EdHairline() }
                .ignoresSafeArea(edges: .bottom)
        )
    }
}

// MARK: - «حِبر»

/// بوت المحرر «حِبر»: يطفو فوق الشريط السفلي، عليه عدد الملاحظات، وبضغطة
/// يفتح فقاعة فيها أول ملاحظة وفعلها. لا يمنع الحفظ أو النشر أبدًا.
struct EdBot: View {
    struct Tip {
        let text: String
        var actionTitle: String?
        var action: (() -> Void)?
    }

    let count: Int
    let tip: Tip?
    @State private var open = false
    @State private var bob = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        // في الواجهة العربية «trailing» هو اليسار: البوت وفقاعته في الزاوية اليسرى.
        VStack(alignment: .trailing, spacing: 8) {
            if open, let tip {
                VStack(alignment: .leading, spacing: 6) {
                    Text("حِبر")
                        .font(SabqFonts.app(size: 12, weight: .bold))
                        .foregroundStyle(Dash.blue)
                    Text(tip.text)
                        .font(SabqFonts.app(size: 13.5))
                        .foregroundStyle(Ed.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: 8) {
                        if let title = tip.actionTitle, let action = tip.action {
                            Button {
                                open = false
                                action()
                            } label: { EdPill(title: title, style: .blue) }
                            .buttonStyle(.plain)
                        }
                        Button { open = false } label: { EdPill(title: "لاحقًا") }
                            .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 14).padding(.vertical, 12)
                .frame(maxWidth: 290, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 18, style: .continuous).fill(Ed.card))
                .shadow(color: Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.16), radius: 15, y: 10)
                .transition(.scale(scale: 0.9, anchor: .bottomTrailing).combined(with: .opacity))
            }
            Button {
                guard tip != nil else { return }
                withAnimation(.snappy(duration: 0.25)) { open.toggle() }
            } label: {
                Image("EditorBotZip")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 58, height: 62)
                    .shadow(color: Color(red: 30 / 255, green: 60 / 255, blue: 120 / 255).opacity(0.25), radius: 4, y: 6)
                    .offset(y: bob ? -5 : 0)
                    .overlay(alignment: .topTrailing) {
                        if count > 0 {
                            Text("\(count)")
                                .font(SabqFonts.app(size: 11, weight: .bold))
                                .foregroundStyle(.white)
                                .frame(minWidth: 20, minHeight: 20)
                                .background(Circle().fill(Dash.blue))
                                .overlay(Circle().stroke(.white, lineWidth: 2))
                                .offset(x: 4, y: -4)
                        }
                    }
                    .frame(width: 64, height: 68)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(count > 0 ? "حِبر: \(count) ملاحظات" : "حِبر")
        }
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 1.5).repeatForever(autoreverses: true)) { bob = true }
        }
    }
}

// MARK: - Format bar

/// شريط تنسيق النص (نفس أدوات محرر الويب الأساسية): يلتف على سطرين بدل
/// التمرير الأفقي حتى تظهر كل الأدوات، ويُضيء الزر النشط عند المؤشر.
struct EdFormatBar: View {
    @ObservedObject var controller: SabqHTMLEditorController
    let onLink: () -> Void
    /// صورة داخل النص (للمدير فقط).
    var onImage: (() -> Void)?

    var body: some View {
        AdminFlowLayout(spacing: 4) {
            tool("arrow.uturn.backward", "تراجع") { controller.undo() }
            tool("arrow.uturn.forward", "إعادة") { controller.redo() }
            sep
            tool("bold", "عريض", on: "bold") { controller.exec("bold") }
            tool("italic", "مائل", on: "italic") { controller.exec("italic") }
            tool("underline", "تسطير", on: "underline") { controller.exec("underline") }
            tool("strikethrough", "شطب", on: "strikeThrough") { controller.exec("strikeThrough") }
            sep
            text("H2", "عنوان فرعي", on: "block:h2") { controller.formatBlock("H2") }
            text("H3", "عنوان صغير", on: "block:h3") { controller.formatBlock("H3") }
            text("ف", "فقرة عادية", on: "block:p") { controller.formatBlock("P") }
            sep
            tool("list.bullet", "قائمة نقطية", on: "insertUnorderedList") { controller.exec("insertUnorderedList") }
            tool("list.number", "قائمة مرقمة", on: "insertOrderedList") { controller.exec("insertOrderedList") }
            tool("text.quote", "اقتباس", on: "block:blockquote") { controller.formatBlock("BLOCKQUOTE") }
            sep
            // على رابط قائم: اللمسة تزيله، وإلا تفتح إدخال الرابط.
            tool("link", "رابط", on: "link") {
                if controller.active.contains("link") { controller.exec("unlink") } else { onLink() }
            }
            tool("text.aligncenter", "توسيط", on: "justifyCenter") {
                controller.exec(controller.active.contains("justifyCenter") ? "justifyRight" : "justifyCenter")
            }
            tool("minus", "فاصل") { controller.exec("insertHorizontalRule") }
            if let onImage {
                tool("photo.badge.plus", "صورة داخل النص", action: onImage)
            }
            tool("textformat", "مسح التنسيق") { controller.exec("removeFormat"); controller.formatBlock("P") }
        }
        .padding(6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Ed.well))
    }

    private var sep: some View {
        Rectangle().fill(Ed.line).frame(width: 1, height: 22).padding(.vertical, 9)
    }

    private func tool(_ icon: String, _ label: String, on key: String? = nil, action: @escaping () -> Void) -> some View {
        let isOn = key.map { controller.active.contains($0) } ?? false
        return Button(action: action) {
            Image(systemName: icon)
                .font(SabqFonts.app(size: 15, weight: .semibold))
                .foregroundStyle(isOn ? Color.white : Ed.ink)
                .frame(width: 40, height: 40)
                .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(isOn ? Dash.blue : Color.clear))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    private func text(_ title: String, _ label: String, on key: String, action: @escaping () -> Void) -> some View {
        let isOn = controller.active.contains(key)
        return Button(action: action) {
            Text(title)
                .font(SabqFonts.app(size: 15, weight: .bold))
                .foregroundStyle(isOn ? Color.white : Ed.ink)
                .frame(width: 40, height: 40)
                .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(isOn ? Dash.blue : Color.clear))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

/// يحوّل نصًا عاديًا (فقرات بسطر فارغ) إلى HTML للمحرر المنسّق.
enum EdHTML {
    static func fromPlain(_ text: String) -> String {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return "" }
        if trimmed.range(of: "<(p|h[1-6]|ul|ol|blockquote|div)\\b", options: [.regularExpression, .caseInsensitive]) != nil {
            return trimmed
        }
        func esc(_ s: String) -> String {
            s.replacingOccurrences(of: "&", with: "&amp;")
                .replacingOccurrences(of: "<", with: "&lt;")
                .replacingOccurrences(of: ">", with: "&gt;")
        }
        return trimmed.components(separatedBy: "\n\n")
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
            .map { "<p>\(esc($0).replacingOccurrences(of: "\n", with: "<br>"))</p>" }
            .joined()
    }

    /// النص بلا وسوم (للعدّ والتحقق من الطول).
    static func plain(_ html: String) -> String {
        html.replacingOccurrences(of: "<[^>]+>", with: " ", options: .regularExpression)
            .replacingOccurrences(of: "&nbsp;", with: " ")
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// ما يُرسل للخادم: يُغلَّف بفقرة إن كان سطرًا واحدًا بلا وسم كتلة،
    /// حتى لا يُهرَّب الخادم وسوم العريض والرابط كنص.
    static func forSubmit(_ html: String) -> String {
        let t = html.trimmingCharacters(in: .whitespacesAndNewlines)
        if t.isEmpty { return "" }
        if t.range(of: "<(p|h[1-6]|ul|ol|blockquote|div)\\b", options: [.regularExpression, .caseInsensitive]) != nil {
            return t
        }
        return "<p>\(t)</p>"
    }
}
