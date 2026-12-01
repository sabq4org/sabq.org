import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «البوتات» — the live bots network, the first tab for members with
/// `agent_studio.view` (approved mockup 2026-12-01,
/// https://claude.ai/artifact/FM3FhwtHNzv6YREv3PmWsJ).
///
/// «طاولتك» sits in the middle with everything waiting for a decision; the
/// studio's bots circle it on the inner orbit and Sabq's automated agents on
/// the outer one. Both orbits turn slowly in opposite directions, a working
/// bot's line flows blue, a bot waiting for you glows orange. Reduce Motion
/// stops every movement. Tapping a bot opens its chat.
struct BotsNetworkView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    var picker: SystemSectionPicker?
    /// Switches the tab bar (the hub and the «ينتظر قرارك» rows).
    var openTab: (MainTabView.Tab) -> Void
    /// The header avatar when «حسابي» lives there (five work tabs).
    var openAccount: () -> Void = {}

    @State private var home: StaffAgentStudioHome?
    @State private var loadError: String?
    @State private var openBot: StaffStudioBot?
    @State private var roomAgent: StaffDeskAgent?
    @State private var isVisible = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DeskLayout.space16) {
                VStack(alignment: .leading, spacing: DeskLayout.space16) {
                    DeskScreenHeader(title: "البوتات", subtitle: subtitle) {
                        HStack(spacing: 10) {
                            if !app.capabilities.canSocial.view { DeskBellButton() }
                            if app.capabilities.accountInHeader, let me = app.me {
                                Button(action: openAccount) {
                                    AccountAvatar(name: me.displayName, imageURL: me.profileImageUrl, size: 44)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("حسابي")
                            }
                        }
                    }
                    if let picker { picker }
                }
                if let loadError {
                    ErrorLine(message: loadError)
                }
                if let home {
                    if home.studio.paused {
                        studioPausedLine
                    }
                    network(home)
                        .padding(.horizontal, -(DeskLayout.pageMargin + 4))
                    legend
                    waitingSection(home)
                    botsSection(home)
                } else if loadError == nil {
                    HStack { Spacer(); ProgressView(); Spacer() }
                        .padding(.vertical, DeskLayout.space32)
                }
            }
            .padding(.horizontal, DeskLayout.pageMargin + 4)
            .padding(.top, DeskLayout.space8)
        }
        .contentMargins(.bottom, DeskLayout.tabBarClearance, for: .scrollContent)
        .background(DeskTheme.background)
        .refreshable { await load() }
        .onAppear { isVisible = true }
        .onDisappear { isVisible = false }
        .task(id: isVisible) {
            guard isVisible else { return }
            // Poll while on screen: 5 s while a bot runs, 30 s otherwise.
            while !Task.isCancelled {
                await load()
                let busy = (home?.studio.counts.running ?? 0) > 0
                try? await Task.sleep(for: .seconds(busy ? 5 : 30))
            }
        }
        .navigationDestination(item: $openBot) { bot in
            BotChatView(bot: bot, home: home ?? StaffAgentStudioHome()) {
                Task { await load() }
            }
        }
        .sheet(item: $roomAgent) { agent in
            RoomAgentSheet(agent: agent)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
        }
    }

    private var subtitle: String {
        guard let home else { return "جارٍ التحميل…" }
        let running = home.studio.counts.running + (home.room?.agents.filter { $0.state == "working" }.count ?? 0)
        let cost = "اليوم \(Self.usd(home.studio.costTodayUsd))"
        return running > 0 ? "\(running) يعمل الآن · \(cost)" : cost
    }

    /// Everything waiting for this member: X proposals, news, opinion, and bots.
    private var pendingTotal: Int {
        let desk = (app.capabilities.canSocial.view ? app.unread.social : 0)
            + (app.capabilities.canNews ? app.newsPending : 0)
            + (app.capabilities.canOpinion.view ? app.opinionPending : 0)
        return desk + (home?.studio.counts.waiting ?? 0)
    }

    // MARK: - Network

    private func network(_ home: StaffAgentStudioHome) -> some View {
        let bots = Array(Self.prioritised(home.studio.agents).prefix(8))
        let agents = Array((home.room?.agents ?? []).prefix(8))
        return GeometryReader { geo in
            let side = min(geo.size.width, 400)
            TimelineView(.animation(minimumInterval: 1 / 30, paused: reduceMotion || !isVisible)) { timeline in
                let t = reduceMotion ? 0 : timeline.date.timeIntervalSinceReferenceDate
                let layout = NetworkLayout(side: side, time: t, bots: bots, agents: agents)
                ZStack {
                    Canvas { context, _ in layout.drawLines(in: &context) }
                        .accessibilityHidden(true)
                    ForEach(Array(agents.enumerated()), id: \.element.id) { index, agent in
                        let node = layout.outerNode(index)
                        Button { roomAgent = agent } label: {
                            NodeLabel(kind: agent.mascot, name: agent.name, state: agent.botState,
                                      size: layout.outerSize, small: true, halo: nil)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(agent.name)، \(agent.now)")
                        .position(x: node.x, y: node.y + layout.float(index + 3))
                    }
                    ForEach(Array(bots.enumerated()), id: \.element.id) { index, bot in
                        let node = layout.innerNode(index)
                        Button { openBot = bot } label: {
                            NodeLabel(kind: bot.avatarKey, name: bot.name, state: bot.state,
                                      size: layout.innerSize, small: false,
                                      halo: bot.state == .waiting ? layout.haloScale : nil)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(bot.name)، \(bot.state.label)")
                        .accessibilityHint("يفتح المحادثة")
                        .position(x: node.x, y: node.y + layout.float(index))
                    }
                    hub(layout)
                }
                .frame(width: side, height: side)
                .frame(maxWidth: .infinity)
            }
        }
        .frame(height: min(UIScreen.main.bounds.width, 400))
    }

    private func hub(_ layout: NetworkLayout) -> some View {
        let size = layout.hubSize
        return ZStack {
            ForEach(0..<2, id: \.self) { ring in
                Circle()
                    .fill(BotInk.hubGlow)
                    .scaleEffect(layout.hubPulse(ring))
                    .opacity(layout.hubPulseOpacity(ring))
                    .frame(width: size, height: size)
            }
            Button(action: openPending) {
                VStack(spacing: 1) {
                    Text(verbatim: "\(pendingTotal)")
                        .deskText(DeskType.statValue)
                        .monospacedDigit()
                        .foregroundStyle(DeskInk.link)
                    Text("طاولتك")
                        .deskText(DeskType.metaEmphasis)
                        .foregroundStyle(DeskTheme.textPrimary)
                    Text(pendingTotal > 0 ? "ينتظر قرارك" : "لا شيء ينتظرك")
                        .deskText(DeskType.meta)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                        .foregroundStyle(DeskTheme.textSecondary)
                }
                .frame(width: size, height: size)
                .background(DeskTheme.surface, in: Circle())
                .shadow(color: DeskTheme.shadow.opacity(1.6), radius: 10, y: 4)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("طاولتك، \(pendingTotal) ينتظر قرارك")
        }
        .position(x: layout.center.x, y: layout.center.y)
    }

    /// The hub opens the oldest kind of waiting work: a bot's card, then X, news, opinion.
    private func openPending() {
        if let bot = home?.studio.agents.first(where: { $0.state == .waiting }) {
            openBot = bot
        } else if app.capabilities.canSocial.view, app.unread.social > 0 {
            openTab(.desk)
        } else if app.capabilities.canNews, app.newsPending > 0 {
            openTab(.news)
        } else if app.capabilities.canOpinion.view, app.opinionPending > 0 {
            openTab(.opinion)
        }
    }

    private var legend: some View {
        HStack(spacing: DeskLayout.space16) {
            legendItem("يعمل الآن", BotInk.running)
            legendItem("ينتظر قرارك", BotInk.waiting)
            legendItem("هادئ", BotInk.idleLine)
        }
        .frame(maxWidth: .infinity)
        .accessibilityHidden(true)
    }

    private func legendItem(_ title: String, _ color: Color) -> some View {
        HStack(spacing: 5) {
            Capsule().fill(color).frame(width: 14, height: 2)
            Text(title).deskText(DeskType.meta).foregroundStyle(DeskTheme.textSecondary)
        }
    }

    private var studioPausedLine: some View {
        Label("التشغيلات المجدولة موقوفة من لوحة التحكم. المحادثة و«شغّل الآن» تعمل.", systemImage: "pause.circle")
            .deskText(DeskType.meta)
            .foregroundStyle(DeskTheme.textSecondary)
            .padding(DeskLayout.space12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .modifier(DeskOutlinedGroup())
    }

    // MARK: - Lists under the network

    @ViewBuilder
    private func waitingSection(_ home: StaffAgentStudioHome) -> some View {
        let bots = home.studio.agents.filter { $0.state == .waiting || $0.state == .error }
        let desk: [(String, Int, MainTabView.Tab)] = [
            ("مقترحات تغريدات", app.capabilities.canSocial.view ? app.unread.social : 0, .desk),
            ("أخبار تنتظر", app.capabilities.canNews ? app.newsPending : 0, .news),
            ("مقالات رأي تنتظر", app.capabilities.canOpinion.view ? app.opinionPending : 0, .opinion),
        ].filter { $0.1 > 0 }
        if !bots.isEmpty || !desk.isEmpty {
            VStack(alignment: .leading, spacing: DeskLayout.space8) {
                DeskSectionHeader(title: "ينتظر قرارك")
                VStack(spacing: 0) {
                    ForEach(Array(bots.enumerated()), id: \.element.id) { index, bot in
                        if index > 0 { rowDivider }
                        pendingRow(dot: bot.state.badgeColor ?? BotInk.waiting, title: bot.name,
                                   detail: bot.lastMessage ?? bot.stateDetail) { openBot = bot }
                    }
                    ForEach(Array(desk.enumerated()), id: \.offset) { index, item in
                        if index > 0 || !bots.isEmpty { rowDivider }
                        pendingRow(dot: BotInk.running, title: item.0, detail: "\(item.1)") { openTab(item.2) }
                    }
                }
                .modifier(DeskOutlinedGroup())
            }
        }
    }

    @ViewBuilder
    private func botsSection(_ home: StaffAgentStudioHome) -> some View {
        VStack(alignment: .leading, spacing: DeskLayout.space8) {
            DeskSectionHeader(title: "بوتات الاستوديو")
            if home.studio.agents.isEmpty {
                Text("لم يُنشأ أي بوت بعد. أنشئ البوتات من «استوديو البوتات» في لوحة التحكم، وستظهر هنا لتحادثها وتشغّلها.")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .padding(DeskLayout.space16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .modifier(DeskOutlinedGroup())
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(home.studio.agents.enumerated()), id: \.element.id) { index, bot in
                        if index > 0 { rowDivider }
                        Button { openBot = bot } label: { botRow(bot) }
                            .buttonStyle(.plain)
                    }
                }
                .modifier(DeskOutlinedGroup())
            }
            Text("إنشاء البوتات وتعديل مهامها وميزانياتها من لوحة التحكم على الويب.")
                .deskText(DeskType.meta)
                .multilineTextAlignment(.center)
                .foregroundStyle(DeskTheme.textTertiary)
                .frame(maxWidth: .infinity)
        }
    }

    private func botRow(_ bot: StaffStudioBot) -> some View {
        HStack(spacing: DeskLayout.space12) {
            BotMascot(kind: bot.avatarKey, size: 40, state: bot.state)
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: DeskLayout.space8) {
                    Text(bot.name)
                        .deskText(DeskRowType.name)
                        .foregroundStyle(DeskTheme.textPrimary)
                        .lineLimit(1)
                    BotStateChip(state: bot.state)
                    Spacer(minLength: 0)
                }
                Text(bot.lastMessage ?? (bot.stateDetail.isEmpty ? bot.roleDescription : bot.stateDetail))
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .lineLimit(1)
            }
        }
        .padding(.horizontal, DeskLayout.space16)
        .padding(.vertical, DeskLayout.space12)
        .contentShape(Rectangle())
    }

    private func pendingRow(dot: Color, title: String, detail: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: DeskLayout.space12) {
                Circle().fill(dot).frame(width: 8, height: 8)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).deskText(DeskRowType.name).foregroundStyle(DeskTheme.textPrimary)
                    if !detail.isEmpty {
                        Text(detail).deskText(DeskType.excerpt).foregroundStyle(DeskTheme.textSecondary).lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
                Text("افتح").deskText(DeskType.metaEmphasis).foregroundStyle(DeskInk.link)
            }
            .padding(.horizontal, DeskLayout.space16)
            .frame(minHeight: 56)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var rowDivider: some View {
        Rectangle().fill(DeskInk.hairline).frame(height: 1).padding(.leading, DeskLayout.space16)
    }

    // MARK: - Data

    private func load() async {
        do {
            let result = try await app.client.agentStudio()
            home = result
            loadError = nil
        } catch {
            guard !Task.isCancelled else { return }
            if !app.handle(error) {
                loadError = (error as? StaffAPIError)?.userMessage ?? error.localizedDescription
            }
        }
    }

    /// Waiting first, then running, error, idle, paused — so the network shows what matters.
    static func prioritised(_ bots: [StaffStudioBot]) -> [StaffStudioBot] {
        let rank: [StaffBotState: Int] = [.waiting: 0, .running: 1, .error: 2, .idle: 3, .paused: 4]
        return bots.enumerated()
            .sorted { (rank[$0.element.state] ?? 9, $0.offset) < (rank[$1.element.state] ?? 9, $1.offset) }
            .map(\.element)
    }

    static func usd(_ value: Double) -> String {
        String(format: "%.2f$", (value * 100).rounded() / 100)
    }
}

// MARK: - Geometry and motion

/// Positions and animation phases for one frame of the network.
private struct NetworkLayout {
    let side: CGFloat
    let time: TimeInterval
    let bots: [StaffStudioBot]
    let agents: [StaffDeskAgent]

    var center: CGPoint { CGPoint(x: side / 2, y: side / 2) }
    var outerRadius: CGFloat { side * 0.385 }
    var innerRadius: CGFloat { side * 0.255 }
    var hubSize: CGFloat { side * 0.25 }
    var outerSize: CGFloat { side * 0.092 }
    var innerSize: CGFloat { side * 0.118 }

    /// One turn every 150 s (outer) / 110 s the other way (inner).
    private var outerAngle: Double { time / 150 * 2 * .pi }
    private var innerAngle: Double { -time / 110 * 2 * .pi }

    private func point(radius: CGFloat, angle: Double) -> CGPoint {
        CGPoint(x: center.x + radius * CGFloat(sin(angle)), y: center.y - radius * CGFloat(cos(angle)))
    }

    private func outerAngle(_ index: Int) -> Double {
        outerAngle + (Double.pi / 8) + Double(index) * 2 * .pi / Double(max(agents.count, 1))
    }

    private func innerAngle(_ index: Int) -> Double {
        innerAngle + Double(index) * 2 * .pi / Double(max(bots.count, 1))
    }

    func outerNode(_ index: Int) -> CGPoint { point(radius: outerRadius, angle: outerAngle(index)) }
    func innerNode(_ index: Int) -> CGPoint { point(radius: innerRadius, angle: innerAngle(index)) }

    /// A gentle bob, out of step from one character to the next.
    func float(_ index: Int) -> CGFloat {
        CGFloat(sin(time * 1.75 + Double(index) * 0.9)) * 3
    }

    var haloScale: CGFloat {
        CGFloat(0.85 + (time.truncatingRemainder(dividingBy: 1.8) / 1.8) * 0.75)
    }

    func hubPulse(_ ring: Int) -> CGFloat {
        let phase = ((time + Double(ring) * 1.3).truncatingRemainder(dividingBy: 2.6)) / 2.6
        return CGFloat(1 + phase * 0.45)
    }

    func hubPulseOpacity(_ ring: Int) -> Double {
        let phase = ((time + Double(ring) * 1.3).truncatingRemainder(dividingBy: 2.6)) / 2.6
        return 0.5 * (1 - phase)
    }

    func drawLines(in context: inout GraphicsContext) {
        let dashed = StrokeStyle(lineWidth: 1, dash: [2, 6])
        for radius in [outerRadius, innerRadius] {
            let ring = Path(ellipseIn: CGRect(x: center.x - radius, y: center.y - radius, width: radius * 2, height: radius * 2))
            context.stroke(ring, with: .color(BotInk.orbit), style: dashed)
        }
        let flow = CGFloat(-(time * 22).truncatingRemainder(dividingBy: 12))
        let hubEdge = hubSize / 2 + 4
        func spoke(_ angle: Double, _ radius: CGFloat, _ nodeSize: CGFloat, _ state: StaffBotState) {
            var path = Path()
            path.move(to: point(radius: hubEdge, angle: angle))
            path.addLine(to: point(radius: radius - nodeSize / 2 - 5, angle: angle))
            switch state {
            case .running:
                context.stroke(path, with: .color(BotInk.running),
                               style: StrokeStyle(lineWidth: 1.8, lineCap: .round, dash: [4, 8], dashPhase: flow))
            case .waiting:
                context.stroke(path, with: .color(BotInk.waiting),
                               style: StrokeStyle(lineWidth: 1.8, lineCap: .round, dash: [4, 8], dashPhase: flow))
            case .error:
                context.stroke(path, with: .color(BotInk.error.opacity(0.7)), style: StrokeStyle(lineWidth: 1.4, dash: [3, 5]))
            case .idle, .paused:
                context.stroke(path, with: .color(BotInk.idleLine), lineWidth: 1.2)
            }
        }
        for index in agents.indices {
            spoke(outerAngle(index), outerRadius, outerSize, agents[index].botState)
        }
        for index in bots.indices {
            spoke(innerAngle(index), innerRadius, innerSize, bots[index].state)
        }
    }
}

/// A character with its name under it.
private struct NodeLabel: View {
    let kind: String
    let name: String
    let state: StaffBotState
    let size: CGFloat
    let small: Bool
    /// Scale of the orange halo behind a bot waiting for a decision.
    let halo: CGFloat?

    var body: some View {
        VStack(spacing: 2) {
            ZStack {
                if let halo {
                    Circle()
                        .fill(BotInk.waitingHalo)
                        .frame(width: size + 10, height: size + 10)
                        .scaleEffect(halo)
                        .opacity(Double(max(0, 1.6 - halo)) * 0.9)
                }
                BotMascot(kind: kind, size: size, state: state)
            }
            Text(name)
                .font(.system(size: small ? 11 : 12, weight: small ? .medium : .semibold))
                .foregroundStyle(small ? DeskTheme.textSecondary : DeskTheme.textPrimary)
                .lineLimit(1)
                .fixedSize()
        }
        .frame(minWidth: DeskLayout.touchTarget, minHeight: DeskLayout.touchTarget)
        .contentShape(Rectangle())
    }
}

struct BotStateChip: View {
    let state: StaffBotState

    var body: some View {
        Text(state.label)
            .deskText(DeskType.tag)
            .fontWeight(.semibold)
            .padding(.horizontal, 8)
            .padding(.vertical, 2)
            .foregroundStyle(colors.fg)
            .background(colors.bg, in: Capsule())
            .fixedSize()
    }

    private var colors: (fg: Color, bg: Color) {
        switch state {
        case .waiting: return (Color(red: 138 / 255, green: 90 / 255, blue: 0), Color(red: 1, green: 244 / 255, blue: 224 / 255))
        case .running: return (Color(red: 11 / 255, green: 111 / 255, blue: 168 / 255), Color(red: 230 / 255, green: 244 / 255, blue: 253 / 255))
        case .error: return (Color(red: 191 / 255, green: 48 / 255, blue: 56 / 255), Color(red: 253 / 255, green: 236 / 255, blue: 236 / 255))
        case .idle: return (Color(red: 19 / 255, green: 115 / 255, blue: 78 / 255), Color(red: 232 / 255, green: 247 / 255, blue: 239 / 255))
        case .paused: return (DeskTheme.textSecondary, Color(red: 240 / 255, green: 243 / 255, blue: 246 / 255))
        }
    }
}

/// One of Sabq's automated agents: what it did today, row by row (approved
/// mockup 2026-12-01): the publisher's news and who sent each through «نشر سبق»,
/// the translator's EN/UR items, tweets with their state… Tapping a published
/// row opens the page on sabq.org. Read-only.
private struct RoomAgentSheet: View {
    let agent: StaffDeskAgent
    @Environment(AppModel.self) private var app
    @State private var detail: StaffDeskAgentDetail?
    @State private var failure: String?
    @State private var group: String?
    @State private var webPage: DeskWebPage?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DeskLayout.space16) {
                header
                if let detail {
                    Text(detail.summary)
                        .deskText(DeskType.button)
                        .foregroundStyle(DeskTheme.textPrimary)
                        .fixedSize(horizontal: false, vertical: true)
                    groupPicker(detail)
                    rows(detail)
                } else if let failure {
                    DeskInlineEmpty(systemImage: "exclamationmark.triangle", title: failure, message: "اسحب للأسفل وأعد فتحها بعد قليل.")
                } else {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, DeskLayout.space32)
                }
            }
            .padding(DeskLayout.space24)
        }
        .background(DeskTheme.background)
        .task { await load() }
        .refreshable { await load() }
        .fullScreenCover(item: $webPage) { page in
            SafariView(url: page.url).ignoresSafeArea()
        }
    }

    private var header: some View {
        HStack(spacing: DeskLayout.space12) {
            BotMascot(kind: agent.mascot, size: 52, state: agent.botState)
            VStack(alignment: .leading, spacing: 2) {
                Text(agent.name).deskText(DeskType.sectionHeading).foregroundStyle(DeskTheme.textPrimary)
                Text(agent.now)
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    @ViewBuilder
    private func groupPicker(_ detail: StaffDeskAgentDetail) -> some View {
        if detail.groupStyle == "tiles" {
            HStack(spacing: DeskLayout.space12) {
                ForEach(detail.groups) { g in
                    let selected = g.key == group
                    Button { group = g.key } label: {
                        VStack(spacing: 2) {
                            Text(verbatim: "\(g.count)")
                                .deskText(DeskType.statValue)
                                .monospacedDigit()
                            Text(g.label).deskText(DeskType.metaEmphasis)
                        }
                        .foregroundStyle(selected ? Color.white : DeskTheme.textPrimary)
                        .frame(maxWidth: .infinity, minHeight: 76)
                        .background(selected ? DeskInk.selected : DeskTheme.surface,
                                    in: RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous))
                        .shadow(color: DeskTheme.shadow, radius: 4, y: 1)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selected ? .isSelected : [])
                    .accessibilityLabel("\(g.label)، \(g.count)")
                }
            }
        } else if detail.groupStyle == "chips", detail.groups.count > 1 {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: DeskLayout.space8) {
                    SectionChip(title: "الكل", count: detail.items.count, isSelected: group == nil) { group = nil }
                    ForEach(detail.groups) { g in
                        SectionChip(title: g.label, count: g.count, isSelected: group == g.key) { group = g.key }
                    }
                }
                .padding(.vertical, 6)
            }
        }
    }

    @ViewBuilder
    private func rows(_ detail: StaffDeskAgentDetail) -> some View {
        let items = detail.items(in: group)
        if items.isEmpty {
            DeskInlineEmpty(systemImage: "tray", title: "لا شيء هنا اليوم", message: "سيظهر هنا كل ما ينجزه الوكيل خلال اليوم.")
        } else {
            VStack(spacing: 0) {
                ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                    if index > 0 { Divider().overlay(DeskInk.hairline).padding(.leading, DeskLayout.cardInset) }
                    AgentDetailRow(item: item) { url in webPage = DeskWebPage(url: url) }
                }
            }
            .modifier(DeskOutlinedGroup())
            if detail.truncated {
                Text("تظهر أحدث \(detail.items.count) فقط.")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            }
        }
    }

    private func load() async {
        do {
            let result = try await app.client.deskAgentToday(agentID: agent.id)
            detail = result
            failure = nil
            if result.groupStyle == "tiles" {
                if group == nil || !result.groups.contains(where: { $0.key == group }) {
                    group = result.groups.first(where: { $0.count > 0 })?.key ?? result.groups.first?.key
                }
            } else if let current = group, !result.groups.contains(where: { $0.key == current }) {
                group = nil
            }
        } catch StaffAPIError.forbidden(let message) {
            failure = message ?? "تفاصيل هذا الوكيل لقسمه فقط"
        } catch {
            if detail == nil { failure = "تعذر تحميل ما فعله اليوم" }
        }
    }
}

/// One row (polish 2026-12-01): a meta line with the time and any status, the
/// title in full ink, then who and what on separate lines. Rows without a page
/// are plain views, so they never look dimmed.
private struct AgentDetailRow: View {
    let item: StaffDeskAgentDetail.Item
    let open: (URL) -> Void

    private static let title = DeskTextRole(size: 17, weight: .semibold, style: .headline, lineSpacing: 3)
    private static let line = DeskTextRole(size: 15, weight: .regular, style: .subheadline, lineSpacing: 3)
    private static let person = DeskTextRole(size: 15, weight: .medium, style: .subheadline, lineSpacing: 0)
    private static let time = DeskTextRole(size: 15, weight: .semibold, style: .subheadline, lineSpacing: 0)

    var body: some View {
        if let url = item.publicURL {
            Button { open(url) } label: { content(linked: true) }
                .buttonStyle(.plain)
                .accessibilityHint("يفتح الصفحة على سبق")
        } else {
            content(linked: false)
        }
    }

    private func content(linked: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: DeskLayout.space8) {
                if let at = item.at {
                    Text(verbatim: RiyadhTime.timeString(at))
                        .deskText(Self.time)
                        .monospacedDigit()
                        .environment(\.layoutDirection, .leftToRight)
                        .foregroundStyle(DeskInk.link)
                        .fixedSize()
                }
                if let tag = item.tag {
                    AgentDetailTag(tag: tag)
                }
                Spacer(minLength: 0)
                if linked {
                    Image(systemName: "arrow.up.left")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(DeskInk.link)
                        .accessibilityHidden(true)
                }
            }
            Text(item.title)
                .deskText(Self.title)
                .foregroundStyle(DeskTheme.textPrimary)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
            if let person = item.person, !person.isEmpty {
                Label {
                    Text(person)
                        .deskText(Self.person)
                        .foregroundStyle(DeskTheme.textPrimary.opacity(0.8))
                } icon: {
                    Image(systemName: "person.crop.circle")
                        .font(.system(size: 14, weight: .medium))
                        .foregroundStyle(DeskInk.link)
                        .accessibilityHidden(true)
                }
                .labelStyle(.titleAndIcon)
            }
            if let subtitle = item.subtitle, !subtitle.isEmpty {
                Text(subtitle)
                    .deskText(Self.line)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .multilineTextAlignment(.leading)
                    .lineLimit(4)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.horizontal, DeskLayout.cardInset)
        .padding(.vertical, 14)
        .frame(maxWidth: .infinity, minHeight: DeskLayout.touchTarget, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

private struct AgentDetailTag: View {
    let tag: StaffDeskAgentDetail.Tag

    var body: some View {
        HStack(spacing: 4) {
            if let icon {
                Image(systemName: icon)
                    .font(.system(size: 11, weight: .semibold))
                    .accessibilityHidden(true)
            }
            Text(tag.label)
                .deskText(DeskType.metaEmphasis)
        }
        .foregroundStyle(colors.fg)
        .lineLimit(1)
        .padding(.horizontal, 10)
        .padding(.vertical, 4)
        .background(colors.bg, in: Capsule())
    }

    private var icon: String? {
        switch tag.tone {
        case "ok": return "checkmark"
        case "wait": return "clock"
        case "bad": return "exclamationmark.triangle.fill"
        default: return tag.label == "غدًا" || tag.label.contains("/") ? "calendar" : nil
        }
    }

    private var colors: (fg: Color, bg: Color) {
        switch tag.tone {
        case "ok": return (Color(red: 19 / 255, green: 115 / 255, blue: 78 / 255), Color(red: 232 / 255, green: 247 / 255, blue: 239 / 255))
        case "wait": return (Color(red: 138 / 255, green: 90 / 255, blue: 0), Color(red: 1, green: 244 / 255, blue: 224 / 255))
        case "bad": return (Color(red: 191 / 255, green: 48 / 255, blue: 56 / 255), Color(red: 253 / 255, green: 236 / 255, blue: 236 / 255))
        default: return (DeskTheme.textSecondary, Color(red: 240 / 255, green: 243 / 255, blue: 246 / 255))
        }
    }
}
