import SabqDeskDesign
import SabqDeskKit
import SwiftUI

// The agent studio's characters (client/src/pages/dashboard/AgentStudio/Mascot.tsx),
// drawn from the same paths on a 100×100 grid so a bot looks the same on the web
// desk and in the app. Unknown keys fall back to the star.

struct BotMascot: View {
    let kind: String
    var size: CGFloat = 46
    var state: StaffBotState = .idle

    var body: some View {
        let spec = MascotSpec.named(kind)
        ZStack(alignment: .bottomLeading) {
            Canvas { context, canvasSize in
                let scale = min(canvasSize.width, canvasSize.height) / 100
                context.scaleBy(x: scale, y: scale)
                spec.draw(in: &context)
            }
            .frame(width: size, height: size)
            .shadow(color: Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.14), radius: 2.5, y: 2)
            .saturation(state == .paused ? 0.15 : 1)
            .opacity(state == .paused ? 0.55 : 1)
            if let badge = state.badgeColor, size >= 30 {
                Circle()
                    .fill(badge)
                    .overlay(Circle().stroke(DeskTheme.background, lineWidth: 2))
                    .frame(width: size * 0.28, height: size * 0.28)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

extension StaffBotState {
    /// The small dot on a character, and the colour of its line on the network.
    var badgeColor: Color? {
        switch self {
        case .running: return BotInk.running
        case .waiting: return BotInk.waiting
        case .error: return BotInk.error
        case .idle, .paused: return nil
        }
    }
}

enum BotInk {
    static let running = Color(red: 30 / 255, green: 155 / 255, blue: 230 / 255)
    static let waiting = Color(red: 245 / 255, green: 165 / 255, blue: 36 / 255)
    static let waitingHalo = Color(red: 1, green: 226 / 255, blue: 176 / 255)
    static let error = Color(red: 229 / 255, green: 72 / 255, blue: 77 / 255)
    static let idleLine = Color(red: 211 / 255, green: 220 / 255, blue: 230 / 255)
    static let orbit = Color(red: 220 / 255, green: 230 / 255, blue: 240 / 255)
    static let hubGlow = Color(red: 205 / 255, green: 233 / 255, blue: 251 / 255)
    static let userBubble = Color(red: 234 / 255, green: 247 / 255, blue: 1)
    static let face = Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255)
}

private struct MascotSpec {
    var c1: Color
    var c2: Color
    var faceY: CGFloat
    var body: Path
    var strokeWidth: CGFloat = 0
    var back: Path?
    var backColor: Color = .clear
    var front: Path?
    var frontColor: Color = .clear

    func draw(in context: inout GraphicsContext) {
        let shading = GraphicsContext.Shading.radialGradient(
            Gradient(colors: [c1, c2]), center: CGPoint(x: 36, y: 30), startRadius: 0, endRadius: 85)
        if let back { context.fill(back, with: .color(backColor)) }
        context.fill(body, with: shading)
        if strokeWidth > 0 {
            context.stroke(body, with: shading, style: StrokeStyle(lineWidth: strokeWidth, lineJoin: .round))
        }
        if let front { context.fill(front, with: .color(frontColor)) }
        // Shine, eyes, smile and cheeks, as on the web.
        let highlightY = max(24, faceY - 24)
        var shine = context
        shine.translateBy(x: 36, y: highlightY)
        shine.rotate(by: .degrees(-25))
        shine.fill(Path(ellipseIn: CGRect(x: -8, y: -4.5, width: 16, height: 9)), with: .color(.white.opacity(0.55)))
        context.fill(Path(ellipseIn: CGRect(x: 41 - 3.3, y: faceY - 3.3, width: 6.6, height: 6.6)), with: .color(BotInk.face))
        context.fill(Path(ellipseIn: CGRect(x: 59 - 3.3, y: faceY - 3.3, width: 6.6, height: 6.6)), with: .color(BotInk.face))
        var smile = Path()
        smile.move(to: CGPoint(x: 44, y: faceY + 6))
        smile.addQuadCurve(to: CGPoint(x: 56, y: faceY + 6), control: CGPoint(x: 50, y: faceY + 11))
        context.stroke(smile, with: .color(BotInk.face), style: StrokeStyle(lineWidth: 2.4, lineCap: .round))
        let cheek = Color(red: 1, green: 122 / 255, blue: 138 / 255).opacity(0.35)
        context.fill(Path(ellipseIn: CGRect(x: 29, y: faceY + 4.6, width: 8, height: 4.8)), with: .color(cheek))
        context.fill(Path(ellipseIn: CGRect(x: 63, y: faceY + 4.6, width: 8, height: 4.8)), with: .color(cheek))
    }

    static func named(_ key: String) -> MascotSpec {
        switch key {
        case "blob":
            var p = ellipse(50, 62, 34, 30)
            p.addPath(ellipse(36, 34, 10, 12))
            p.addPath(ellipse(65, 30, 9, 11))
            return MascotSpec(c1: hex(0xEDE3FF), c2: hex(0xB79CF2), faceY: 62, body: p)
        case "coral":
            return MascotSpec(c1: hex(0xFFD2C8), c2: hex(0xF07F6E), faceY: 64,
                              body: svg("M54 10 C66 22 86 38 82 62 C79 82 64 92 48 92 C30 92 16 80 16 62 C16 42 36 32 54 10Z"))
        case "sprout":
            return MascotSpec(c1: hex(0xDDF5DF), c2: hex(0x8FD39A), faceY: 68,
                              body: svg("M50 30 C68 30 82 50 82 70 C82 86 68 94 50 94 C32 94 18 86 18 70 C18 50 32 30 50 30Z"),
                              front: svg("M50 31 C44 18 34 15 28 19 C34 26 42 31 50 31Z M50 31 C56 18 66 15 72 19 C66 26 58 31 50 31Z"),
                              frontColor: hex(0x6DBF7B))
        case "cloud":
            return MascotSpec(c1: hex(0xE6F2FF), c2: hex(0x9CC8F4), faceY: 62,
                              body: svg("M28 84 C14 84 8 72 12 62 C8 50 18 40 30 44 C32 30 46 22 58 28 C68 20 86 28 84 44 C94 48 96 64 88 72 C86 82 78 86 70 84Z"))
        case "flame":
            return MascotSpec(c1: hex(0xFFE3A6), c2: hex(0xFF9A4A), faceY: 68,
                              body: svg("M50 8 C58 24 74 32 78 52 C82 74 68 92 50 92 C32 92 18 78 22 58 C24 46 32 40 36 32 C38 42 42 46 46 46 C44 34 44 20 50 8Z"))
        case "drop":
            return MascotSpec(c1: hex(0xD8F3FF), c2: hex(0x5BC0F0), faceY: 66,
                              body: svg("M50 10 C60 30 80 46 80 64 C80 82 66 92 50 92 C34 92 20 82 20 64 C20 46 40 30 50 10Z"))
        case "sun":
            var rays = Path()
            for (x, y) in [(90.0, 54.0), (78.3, 82.3), (50, 94), (21.7, 82.3), (10, 54), (21.7, 25.7), (50, 14), (78.3, 25.7)] {
                rays.addPath(ellipse(x, y, 6.5, 6.5))
            }
            return MascotSpec(c1: hex(0xFFF1A8), c2: hex(0xF7C531), faceY: 56, body: ellipse(50, 54, 27, 27),
                              back: rays, backColor: hex(0xFFB547))
        case "ghost":
            return MascotSpec(c1: hex(0xF4F0FF), c2: hex(0xC9BDF5), faceY: 50,
                              body: svg("M22 50 C22 28 34 14 50 14 C66 14 78 28 78 50 L78 86 C72 92 66 82 60 88 C55 94 50 84 45 88 C40 94 34 82 28 88 C24 92 22 88 22 84Z"))
        case "mushroom":
            var dots = ellipse(34, 38, 6, 6)
            dots.addPath(ellipse(60, 30, 7, 7))
            dots.addPath(ellipse(72, 48, 4.5, 4.5))
            return MascotSpec(c1: hex(0xFFB3AE), c2: hex(0xE5534B), faceY: 76,
                              body: svg("M12 54 C12 30 30 16 50 16 C70 16 88 30 88 54 C88 60 84 62 78 62 L22 62 C16 62 12 60 12 54Z"),
                              back: svg("M32 58 L68 58 C70 76 66 94 50 94 C34 94 30 76 32 58Z"), backColor: hex(0xFBEBDD),
                              front: dots, frontColor: .white)
        case "dallah":
            return MascotSpec(c1: hex(0xFFE7A8), c2: hex(0xD9A23A), faceY: 70,
                              body: svg("M30 90 C25 74 29 58 40 50 L40 38 C40 33 60 33 60 38 L60 50 C71 58 75 74 70 90Z"),
                              back: svg("M66 62 C78 54 84 42 90 34 C92 33 95 35 94 38 C88 50 82 64 70 74Z"), backColor: hex(0xE0AE48),
                              front: ellipse(50, 28, 5, 5), frontColor: hex(0xC98E26))
        case "palm":
            return MascotSpec(c1: hex(0xF4D9B0), c2: hex(0xC99560), faceY: 70, body: ellipse(50, 68, 22, 25),
                              back: svg("M50 44 C40 26 22 22 10 30 C24 30 38 36 50 46Z M50 44 C60 26 78 22 90 30 C76 30 62 36 50 46Z M50 44 C44 28 46 14 56 6 C54 20 54 32 50 46Z"),
                              backColor: hex(0x5DB872))
        default:
            return MascotSpec(c1: hex(0xFFF3B0), c2: hex(0xF6CB45), faceY: 58,
                              body: svg("M50 14 L61.8 37.8 L88 41.6 L69 60.2 L73.5 86.4 L50 74 L26.5 86.4 L31 60.2 L12 41.6 L38.2 37.8Z"),
                              strokeWidth: 10)
        }
    }

    private static func hex(_ value: UInt32) -> Color {
        Color(red: Double((value >> 16) & 255) / 255, green: Double((value >> 8) & 255) / 255, blue: Double(value & 255) / 255)
    }

    private static func ellipse(_ cx: CGFloat, _ cy: CGFloat, _ rx: CGFloat, _ ry: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: cx - rx, y: cy - ry, width: rx * 2, height: ry * 2))
    }

    /// The absolute M/L/C/Q/Z subset the mascots use.
    private static func svg(_ d: String) -> Path {
        var tokens: [String] = []
        var number = ""
        func flush() {
            if !number.isEmpty { tokens.append(number); number = "" }
        }
        for ch in d {
            if "MLCQZ".contains(ch) {
                flush()
                tokens.append(String(ch))
            } else if ch == " " || ch == "," {
                flush()
            } else if ch == "-", !number.isEmpty {
                flush()
                number = "-"
            } else {
                number.append(ch)
            }
        }
        flush()

        var path = Path()
        var index = 0
        var command = "M"
        func next() -> CGFloat {
            defer { index += 1 }
            return index < tokens.count ? CGFloat(Double(tokens[index]) ?? 0) : 0
        }
        func point() -> CGPoint { CGPoint(x: next(), y: next()) }
        while index < tokens.count {
            if let first = tokens[index].first, first.isLetter {
                command = tokens[index]
                index += 1
                if command == "Z" { path.closeSubpath(); continue }
            }
            switch command {
            case "M":
                path.move(to: point())
                command = "L"
            case "L":
                path.addLine(to: point())
            case "C":
                let c1 = point(), c2 = point(), end = point()
                path.addCurve(to: end, control1: c1, control2: c2)
            case "Q":
                let control = point(), end = point()
                path.addQuadCurve(to: end, control: control)
            default:
                index += 1
            }
        }
        return path
    }
}
