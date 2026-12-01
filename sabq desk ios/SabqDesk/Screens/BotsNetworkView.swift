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
                .presentationDetents([.fraction(0.9), .large])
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

/// One of Sabq's automated agents: what it did today (approved mockup V2,
/// boards 11–14, 2026-12-01). Header, a strip of three numbers, the filter
/// (chips or EN|UR switch), then a quiet timeline: time, a thin rail with a
/// coloured dot, the title and one grey line. Rows with a page open it. Read-only.
struct RoomAgentSheet: View {
    let agent: StaffDeskAgent
    @Environment(AppModel.self) private var app
    @State private var detail: StaffDeskAgentDetail?
    @State private var failure: String?
    @State private var group: String?
    @State private var webPage: DeskWebPage?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                header
                if let detail {
                    if !detail.stats.isEmpty {
                        AgentStatsStrip(stats: detail.stats)
                            .padding(.top, 16)
                    }
                    groupPicker(detail)
                        .padding(.top, 12)
                    timeline(detail)
                } else if let failure {
                    DeskInlineEmpty(systemImage: "exclamationmark.triangle", title: failure, message: "اسحب للأسفل وأعد فتحها بعد قليل.")
                        .padding(.top, 24)
                } else {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, DeskLayout.space32)
                }
            }
            .padding(.horizontal, 18)
            .padding(.top, 24)
            .padding(.bottom, 32)
        }
        .background(AgentInk.sheet)
        .task { await load() }
        .refreshable { await load() }
        .fullScreenCover(item: $webPage) { page in
            SafariView(url: page.url).ignoresSafeArea()
        }
    }

    private var header: some View {
        HStack(spacing: 12) {
            BotMascot(kind: agent.mascot, size: 44, state: agent.botState)
                .frame(width: 44, height: 44)
            VStack(alignment: .leading, spacing: 2) {
                Text(agent.name)
                    .deskText(AgentType.name)
                    .foregroundStyle(AgentInk.ink)
                let role = detail?.role ?? agent.role
                if !role.isEmpty {
                    Text(role)
                        .deskText(AgentType.meta)
                        .foregroundStyle(AgentInk.grey)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func groupPicker(_ detail: StaffDeskAgentDetail) -> some View {
        if detail.groupStyle == "tiles" {
            AgentSegmented(groups: detail.groups, selection: $group)
        } else if detail.groupStyle == "chips", detail.groups.count > 1 {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    AgentChip(title: "الكل", count: detail.items.count, isSelected: group == nil) { group = nil }
                    ForEach(detail.groups) { g in
                        AgentChip(title: g.label, count: g.count, isSelected: group == g.key) { group = g.key }
                    }
                }
                .padding(.vertical, 2)
            }
        }
    }

    @ViewBuilder
    private func timeline(_ detail: StaffDeskAgentDetail) -> some View {
        let items = detail.items(in: group)
        if items.isEmpty {
            DeskInlineEmpty(systemImage: "tray", title: "لا شيء هنا اليوم", message: "سيظهر هنا كل ما ينجزه الوكيل خلال اليوم.")
        } else {
            VStack(alignment: .leading, spacing: 0) {
                ForEach(Array(Self.sections(items).enumerated()), id: \.offset) { index, section in
                    if let title = section.title {
                        Text(title)
                            .deskText(AgentType.section)
                            .foregroundStyle(AgentInk.grey)
                            .padding(.horizontal, 4)
                            .padding(.top, index == 0 ? 0 : 12)
                            .padding(.bottom, 6)
                            .accessibilityAddTraits(.isHeader)
                    }
                    VStack(spacing: 0) {
                        ForEach(Array(section.items.enumerated()), id: \.element.id) { i, item in
                            AgentTimelineRow(item: item, isFirst: i == 0, isLast: i == section.items.count - 1,
                                             english: detail.id == "translator" && item.group == "en") { url in
                                webPage = DeskWebPage(url: url)
                            }
                        }
                    }
                    .padding(.vertical, 4)
                    .background(AgentInk.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .shadow(color: AgentInk.shadow, radius: 3, y: 1)
                }
                if detail.truncated {
                    Text("تظهر أحدث \(detail.items.count) فقط.")
                        .deskText(AgentType.meta)
                        .foregroundStyle(AgentInk.grey)
                        .padding(.top, 10)
                        .padding(.horizontal, 4)
                }
            }
        }
    }

    /// Consecutive rows under the same heading; a row without one stays in the current section.
    static func sections(_ items: [StaffDeskAgentDetail.Item]) -> [(title: String?, items: [StaffDeskAgentDetail.Item])] {
        var out: [(title: String?, items: [StaffDeskAgentDetail.Item])] = []
        for item in items {
            if let last = out.last, item.section == nil || item.section == last.title {
                out[out.count - 1].items.append(item)
            } else {
                out.append((title: item.section, items: [item]))
            }
        }
        return out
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

/// Colours of the V2 sheet, exactly as in the approved mockup.
enum AgentInk {
    static let sheet = DeskTheme.background // #F4F7FB
    static let card = DeskTheme.surface
    static let ink = DeskTheme.textPrimary // #1B2B3A
    static let grey = Color(red: 107 / 255, green: 122 / 255, blue: 137 / 255) // #6B7A89
    static let faint = Color(red: 138 / 255, green: 151 / 255, blue: 164 / 255) // #8A97A4
    static let hairline = DeskInk.hairline // #EEF2F6
    static let rail = Color(red: 230 / 255, green: 236 / 255, blue: 242 / 255) // #E6ECF2
    static let chevron = Color(red: 182 / 255, green: 192 / 255, blue: 202 / 255) // #B6C0CA
    static let time = DeskInk.link // #0B6FA8
    static let selected = DeskInk.selected // #1E9BE6
    static let red = Color(red: 191 / 255, green: 48 / 255, blue: 56 / 255) // #BF3038
    static let amber = Color(red: 138 / 255, green: 90 / 255, blue: 0) // #8A5A00
    static let amberFill = Color(red: 1, green: 246 / 255, blue: 224 / 255) // #FFF6E0
    static let redFill = Color(red: 253 / 255, green: 236 / 255, blue: 236 / 255)
    static let segmentTrack = Color(red: 233 / 255, green: 238 / 255, blue: 243 / 255) // #E9EEF3
    static let segmentIdle = Color(red: 58 / 255, green: 74 / 255, blue: 89 / 255) // #3A4A59
    static let shadow = Color(red: 27 / 255, green: 43 / 255, blue: 58 / 255).opacity(0.05)

    static func dot(_ name: String) -> Color {
        switch name {
        case "green": return Color(red: 47 / 255, green: 158 / 255, blue: 107 / 255) // #2F9E6B
        case "purple": return Color(red: 139 / 255, green: 123 / 255, blue: 216 / 255) // #8B7BD8
        case "red": return Color(red: 214 / 255, green: 69 / 255, blue: 80 / 255) // #D64550
        case "amber": return Color(red: 217 / 255, green: 154 / 255, blue: 30 / 255) // #D99A1E
        default: return DeskInk.selected // #1E9BE6
        }
    }
}

/// Type sizes of the V2 sheet and run cards (regular and medium weights; semibold only for names and numbers).
enum AgentType {
    static let name = DeskTextRole(size: 19, weight: .semibold, style: .title3, lineSpacing: 0)
    static let meta = DeskTextRole(size: 13, weight: .regular, style: .footnote, lineSpacing: 3)
    static let statValue = DeskTextRole(size: 22, weight: .semibold, style: .title2, lineSpacing: 0)
    static let small = DeskTextRole(size: 12, weight: .regular, style: .caption, lineSpacing: 0)
    static let section = DeskTextRole(size: 12, weight: .medium, style: .caption, lineSpacing: 0)
    static let chip = DeskTextRole(size: 13, weight: .medium, style: .footnote, lineSpacing: 0)
    static let time = DeskTextRole(size: 13, weight: .medium, style: .footnote, lineSpacing: 0)
    static let title = DeskTextRole(size: 15, weight: .medium, style: .subheadline, lineSpacing: 5)
    static let segment = DeskTextRole(size: 14, weight: .medium, style: .subheadline, lineSpacing: 0)
    static let segmentIdle = DeskTextRole(size: 14, weight: .regular, style: .subheadline, lineSpacing: 0)
}

/// One white rounded strip with three numbers split by hairlines.
private struct AgentStatsStrip: View {
    let stats: [StaffDeskAgentDetail.Stat]

    private static let title = DeskTextRole(size: 17, weight: .semibold, style: .headline, lineSpacing: 3)
    private static let line = DeskTextRole(size: 15, weight: .regular, style: .subheadline, lineSpacing: 3)
    private static let person = DeskTextRole(size: 15, weight: .medium, style: .subheadline, lineSpacing: 0)
    private static let time = DeskTextRole(size: 15, weight: .semibold, style: .subheadline, lineSpacing: 0)

    var body: some View {
        HStack(spacing: 0) {
            ForEach(Array(stats.prefix(3).enumerated()), id: \.offset) { index, stat in
                if index > 0 {
                    Rectangle().fill(AgentInk.hairline).frame(width: 1)
                }
                VStack(spacing: 2) {
                    Text(verbatim: stat.value)
                        .deskText(AgentType.statValue)
                        .monospacedDigit()
                        .environment(\.layoutDirection, .leftToRight)
                        .foregroundStyle(AgentInk.ink)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    Text(stat.label)
                        .deskText(AgentType.small)
                        .foregroundStyle(stat.tone == "bad" ? AgentInk.red : AgentInk.grey)
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .padding(.horizontal, 8)
                .accessibilityElement(children: .combine)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
        .background(AgentInk.card, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .shadow(color: AgentInk.shadow, radius: 3, y: 1)
    }
}

/// A pill filter: label then a quieter count; selected is Sabq blue with white text.
private struct AgentChip: View {
    let title: String
    let count: Int
    let isSelected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 5) {
                Text(title)
                Text(verbatim: "\(count)")
                    .monospacedDigit()
                    .opacity(0.75)
            }
            .deskText(AgentType.chip)
            .foregroundStyle(isSelected ? Color.white : AgentInk.ink)
            .padding(.horizontal, 12)
            .padding(.vertical, 7)
            .background(isSelected ? AgentInk.selected : AgentInk.card, in: Capsule())
            .shadow(color: AgentInk.shadow, radius: 2, y: 1)
            .padding(.vertical, 6)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isSelected ? .isSelected : [])
        .accessibilityLabel("\(title)، \(count)")
    }
}

/// The translator's English | اردو switch.
private struct AgentSegmented: View {
    let groups: [StaffDeskAgentDetail.Group]
    @Binding var selection: String?

    var body: some View {
        HStack(spacing: 0) {
            ForEach(groups) { g in
                let selected = g.key == selection
                Button { selection = g.key } label: {
                    HStack(spacing: 4) {
                        Text(g.label)
                            .deskText(selected ? AgentType.segment : AgentType.segmentIdle)
                            .foregroundStyle(selected ? AgentInk.ink : AgentInk.segmentIdle)
                        Text(verbatim: "\(g.count)")
                            .deskText(selected ? AgentType.segment : AgentType.segmentIdle)
                            .monospacedDigit()
                            .foregroundStyle(AgentInk.grey)
                    }
                    .frame(maxWidth: .infinity, minHeight: 36)
                    .background {
                        if selected {
                            RoundedRectangle(cornerRadius: 10, style: .continuous)
                                .fill(AgentInk.card)
                                .shadow(color: Color.black.opacity(0.06), radius: 1, y: 1)
                        }
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selected ? .isSelected : [])
                .accessibilityLabel("\(g.label)، \(g.count)")
            }
        }
        .padding(3)
        .background(AgentInk.segmentTrack, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        .animation(.easeOut(duration: 0.18), value: selection)
    }
}

/// One timeline row: time column, rail with a coloured dot, the title and one
/// grey line, and a faint chevron only when the row opens a page.
private struct AgentTimelineRow: View {
    let item: StaffDeskAgentDetail.Item
    let isFirst: Bool
    let isLast: Bool
    let english: Bool
    let open: (URL) -> Void

    var body: some View {
        if let url = item.publicURL {
            Button { open(url) } label: { content }
                .buttonStyle(.plain)
                .accessibilityHint("يفتح الصفحة على سبق")
        } else {
            content
        }
    }

    private var content: some View {
        HStack(alignment: .top, spacing: 10) {
            Text(verbatim: item.at.map { RiyadhTime.timeString($0) } ?? "")
                .deskText(AgentType.time)
                .monospacedDigit()
                .foregroundStyle(AgentInk.time)
                .environment(\.layoutDirection, .leftToRight)
                .frame(width: 40, alignment: .leading)
                .padding(.top, 12)
            rail
            VStack(alignment: .leading, spacing: 3) {
                title
                if let line = item.metaLine {
                    Text(line)
                        .deskText(AgentType.meta)
                        .foregroundStyle(metaColor)
                        .multilineTextAlignment(.leading)
                        .lineLimit(3)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 11)
            if item.publicURL != nil {
                Image(systemName: "chevron.forward")
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(AgentInk.chevron)
                    .padding(.top, 14)
                    .accessibilityHidden(true)
            }
        }
        .padding(.leading, 12)
        .padding(.trailing, 14)
        .fixedSize(horizontal: false, vertical: true)
        .frame(minHeight: DeskLayout.touchTarget)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private var title: some View {
        if english {
            Text(item.title)
                .deskText(AgentType.title)
                .foregroundStyle(AgentInk.ink)
                .multilineTextAlignment(.leading)
                .lineLimit(3)
                .fixedSize(horizontal: false, vertical: true)
                .environment(\.layoutDirection, .leftToRight)
                .frame(maxWidth: .infinity, alignment: .trailing)
        } else {
            Text(item.title)
                .deskText(AgentType.title)
                .foregroundStyle(AgentInk.ink)
                .multilineTextAlignment(.leading)
                .lineLimit(3)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    /// A 1pt line through the row with a 7pt dot level with the title's first line.
    private var rail: some View {
        VStack(spacing: 0) {
            Rectangle()
                .fill(isFirst ? Color.clear : AgentInk.rail)
                .frame(width: 1, height: 17)
            Circle()
                .fill(AgentInk.dot(item.dot))
                .frame(width: 7, height: 7)
                .background(Circle().fill(AgentInk.card).frame(width: 11, height: 11))
            Rectangle()
                .fill(isLast ? Color.clear : AgentInk.rail)
                .frame(width: 1)
                .frame(maxHeight: .infinity)
        }
        .frame(width: 10)
        .frame(maxHeight: .infinity, alignment: .top)
        .accessibilityHidden(true)
    }

    private var metaColor: Color {
        switch item.metaTone {
        case "bad": return AgentInk.red
        case "wait": return AgentInk.amber
        default: return AgentInk.grey
        }
    }
}
