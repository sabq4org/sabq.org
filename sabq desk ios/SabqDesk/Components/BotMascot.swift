import SabqDeskDesign
import SabqDeskKit
import SwiftUI

// The agent studio's characters: one image per stored key, the same files the web uses
// (shared/agentStudio.ts AGENT_MASCOT_IMAGES). Unknown keys fall back to the star's character.

struct BotMascot: View {
    let kind: String
    var size: CGFloat = 46
    var state: StaffBotState = .idle

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            Image(Self.assetName(for: kind))
                .resizable()
                .interpolation(.high)
                .scaledToFit()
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

    /// Stored mascot key → asset catalog image (BotMascot-<name>).
    static let characters: [String: String] = [
        "cloud": "pom", "star": "bea", "ghost": "ash", "drop": "zip", "flame": "scout", "sprout": "sprig",
        "dallah": "atlas", "coral": "pip", "blob": "romy", "mushroom": "zest", "sun": "nugget", "palm": "jojo",
    ]

    static func assetName(for key: String) -> String {
        "BotMascot-\(characters[key] ?? "bea")"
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
}
