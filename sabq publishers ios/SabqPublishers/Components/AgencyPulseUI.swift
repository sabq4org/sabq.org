import SabqDeskDesign
import SabqDeskKit
import SwiftUI

// Pieces of «الوكالات» and «ملف الوكالة», approved mockup 4 (2026-12-12):
// https://claude.ai/artifact/3cdo9NXf9d9uJWWyZoro2W

/// The three states the health bar filters by.
enum AgencyBucket: Hashable, CaseIterable {
    case healthy, attention, stopped

    init(_ agency: StaffPublisherAgency) {
        if !agency.isActive { self = .stopped } else if agency.health.needsAttention { self = .attention } else { self = .healthy }
    }

    var color: Color {
        switch self {
        case .healthy: return PulseColor.green
        case .attention: return PulseColor.amber
        case .stopped: return PulseColor.grey
        }
    }

    var short: String {
        switch self {
        case .healthy: return "سليمة"
        case .attention: return "تحتاجك"
        case .stopped: return "متوقفة"
        }
    }

    var listTitle: String {
        switch self {
        case .healthy: return "وكالات سليمة"
        case .attention: return "تحتاج قرارك"
        case .stopped: return "متوقفة"
        }
    }
}

enum PulseColor {
    static let green = Color(red: 0x2B / 255, green: 0xB6 / 255, blue: 0x73 / 255)
    static let amber = Color(red: 0xE8 / 255, green: 0xA3 / 255, blue: 0x17 / 255)
    static let red = Color(red: 0xE0 / 255, green: 0x56 / 255, blue: 0x5E / 255)
    static let grey = Color(red: 0xA9 / 255, green: 0xB6 / 255, blue: 0xC3 / 255)
    static let barSoft = Color(red: 0xCF / 255, green: 0xE8 / 255, blue: 0xF9 / 255)

    /// Credit colour by the share left: green, amber at 30%, red at 10%.
    static func credit(_ credit: StaffPublisherCredit?) -> Color {
        guard let credit else { return grey }
        if credit.isUnlimited { return DeskTheme.teal }
        let share = credit.remainingShare
        if share <= 0.1 { return red }
        if share <= 0.3 { return amber }
        return green
    }
}

/// Arabic counted nouns with Latin digits («خبران»، «3 أخبار»، «14 خبرًا»).
enum ArabicCount {
    static func news(_ n: Int) -> String {
        switch n {
        case 0: return "لا أخبار"
        case 1: return "خبر واحد"
        case 2: return "خبران"
        case 3...10: return "\(n) أخبار"
        default: return "\(n) خبرًا"
        }
    }

    static func days(_ n: Int) -> String {
        switch n {
        case 1: return "يوم واحد"
        case 2: return "يومين"
        case 3...10: return "\(n) أيام"
        default: return "\(n) يومًا"
        }
    }

    /// The bot's bubble on «نبض الوكالات».
    static func needYou(_ n: Int) -> String {
        switch n {
        case 0: return "كل الوكالات بخير"
        case 1: return "وكالة تحتاجك"
        case 2: return "وكالتان تحتاجانك"
        case 3...10: return "\(n) وكالات تحتاجك"
        default: return "\(n) وكالة تحتاجك"
        }
    }
}

/// Fourteen days of publishing: oldest on the right, today on the left (reading direction).
struct Sparkline: View {
    let values: [Int]
    var color: Color = DeskTheme.buttonBlue

    var body: some View {
        Canvas { context, size in
            guard values.count > 1 else { return }
            let top = CGFloat(max(1, values.max() ?? 1))
            let step = size.width / CGFloat(values.count - 1)
            var path = Path()
            for (i, v) in values.enumerated() {
                let point = CGPoint(x: size.width - CGFloat(i) * step,
                                    y: size.height - 3 - CGFloat(v) / top * (size.height - 8))
                if i == 0 { path.move(to: point) } else { path.addLine(to: point) }
            }
            context.stroke(path, with: .color(color), style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
        }
        .environment(\.layoutDirection, .leftToRight)
        .frame(width: 54, height: 28)
        .accessibilityHidden(true)
    }
}

/// Thin credit bar, filled from the leading edge with the share left.
struct CreditBar: View {
    let credit: StaffPublisherCredit?
    var stopped = false

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(DeskTheme.chipGrey)
                if credit?.isUnlimited == true {
                    Capsule().fill(DeskTheme.teal.opacity(0.85))
                } else if !stopped, let credit {
                    Capsule()
                        .fill(PulseColor.credit(credit))
                        .frame(width: max(geo.size.width * credit.remainingShare, credit.remainingCredits > 0 ? 6 : 0))
                }
            }
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }
}

/// Ring with the number left and a small caption under it (agency file hero).
struct HeroCreditRing: View {
    let credit: StaffPublisherCredit?
    var size: CGFloat = 76

    var body: some View {
        if credit == nil || credit?.isUnlimited == true {
            CreditRing(credit: credit, size: size)
        } else if let credit {
            ZStack {
                Circle().stroke(PubColor.ringTrack, lineWidth: 8)
                Circle()
                    .trim(from: 0, to: credit.remainingShare)
                    .stroke(PulseColor.credit(credit), style: StrokeStyle(lineWidth: 8, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                VStack(spacing: 1) {
                    Text(verbatim: "\(credit.remainingCredits)")
                        .font(DeskFonts.app(size: 24, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(credit.remainingShare <= 0.1 ? DeskTheme.danger : DeskTheme.textPrimary)
                    Text("متبقية")
                        .font(DeskFonts.app(size: 10, weight: .semibold))
                        .foregroundStyle(DeskTheme.textSecondary)
                }
            }
            .frame(width: size, height: size)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("يبقى \(credit.remainingCredits) من \(credit.totalCredits)")
        }
    }
}

/// The app's bot with its speech bubble, bobbing gently (one bot per screen).
struct PulseBot: View {
    let bubble: String
    @State private var up = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            Text(bubble)
                .font(DeskFonts.app(size: 11, weight: .semibold))
                .foregroundStyle(.white)
                .lineLimit(1)
                .fixedSize()
                .padding(.horizontal, 9)
                .padding(.vertical, 4)
                .background(DeskTheme.buttonBlue, in: UnevenRoundedRectangle(
                    topLeadingRadius: 12, bottomLeadingRadius: 12, bottomTrailingRadius: 3, topTrailingRadius: 12))
                .offset(y: up ? -3 : 0)
            Image("Mascot")
                .resizable()
                .scaledToFit()
                .frame(width: 72, height: 72)
                .rotationEffect(.degrees(up ? 3 : -3))
                .offset(y: up ? -6 : 0)
                .shadow(color: DeskTheme.shadow.opacity(2), radius: 6, y: 5)
        }
        .accessibilityHidden(true)
        .onAppear {
            guard !reduceMotion else { return }
            withAnimation(.easeInOut(duration: 1.3).repeatForever(autoreverses: true)) { up = true }
        }
    }
}
