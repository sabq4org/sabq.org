import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// One studio bot: its chat, «شغّل الآن», its tasks, and the «نفّذ / إلغاء»
/// cards it raises (approved mockup 2026-12-01). «نفّذ» passes Face ID first,
/// and the server lets only the member who asked decide. Creating or editing
/// a bot, its schedule and budget stay on the web.
struct BotChatView: View {
    @Environment(AppModel.self) private var app
    @Environment(AppLockController.self) private var appLock
    @State private var bot: StaffStudioBot
    let home: StaffAgentStudioHome
    /// Tells the network to reload after something here changed.
    let onChange: () -> Void

    @State private var messages: [StaffStudioMessage] = []
    @State private var loaded = false
    @State private var draft = ""
    @State private var isSending = false
    @State private var deciding: String?
    @State private var errorText: String?
    @State private var confirmPause = false
    @FocusState private var composerFocused: Bool

    init(bot: StaffStudioBot, home: StaffAgentStudioHome, onChange: @escaping () -> Void) {
        _bot = State(initialValue: bot)
        self.home = home
        self.onChange = onChange
    }

    private var canChat: Bool { home.capabilities.chat }
    private var canManage: Bool { home.capabilities.manage }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: DeskLayout.space12) {
                    header
                    if let errorText { ErrorLine(message: errorText) }
                    if !loaded {
                        HStack { Spacer(); ProgressView(); Spacer() }.padding(.vertical, DeskLayout.space24)
                    } else if messages.isEmpty {
                        Text("لا محادثة بعد. اسأله أو شغّل إحدى مهامه.")
                            .deskText(DeskType.meta)
                            .foregroundStyle(DeskTheme.textSecondary)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, DeskLayout.space16)
                    }
                    ForEach(messages) { message in
                        messageView(message).id(message.id)
                    }
                    if isSending {
                        HStack(spacing: DeskLayout.space8) {
                            BotMascot(kind: bot.avatarKey, size: 24)
                            ProgressView().controlSize(.small)
                            Text("يعمل…").deskText(DeskType.meta).foregroundStyle(DeskTheme.textSecondary)
                        }
                        .id("typing")
                    }
                }
                .padding(.horizontal, DeskLayout.pageMargin)
                .padding(.vertical, DeskLayout.space12)
            }
            .scrollDismissesKeyboard(.interactively)
            .onChange(of: messages.last?.id) { _, last in
                guard let last else { return }
                withAnimation { proxy.scrollTo(last, anchor: .bottom) }
            }
            .onChange(of: isSending) { _, sending in
                if sending { withAnimation { proxy.scrollTo("typing", anchor: .bottom) } }
            }
            .safeAreaInset(edge: .bottom) {
                if canChat { composer }
            }
        }
        .background(DeskTheme.background)
        .navigationTitle(bot.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .toolbar(.hidden, for: .tabBar)
        .toolbar {
            if canManage {
                ToolbarItem(placement: .primaryAction) {
                    Button(bot.isPaused ? "استئناف" : "إيقاف") {
                        if bot.isPaused { Task { await setPaused(false) } } else { confirmPause = true }
                    }
                    .disabled(isSending)
                }
            }
        }
        .confirmationDialog("إيقاف \(bot.name)؟", isPresented: $confirmPause, titleVisibility: .visible) {
            Button("إيقاف مؤقت", role: .destructive) { Task { await setPaused(true) } }
            Button("تراجع", role: .cancel) {}
        } message: {
            Text("تتوقف تشغيلاته المجدولة حتى تستأنفه. المحادثة تبقى متاحة.")
        }
        .task {
            // Poll while open so a run started elsewhere, or a card expiring, shows up.
            while !Task.isCancelled {
                await loadMessages()
                try? await Task.sleep(for: .seconds(8))
            }
        }
    }

    // MARK: - Header

    private var header: some View {
        VStack(alignment: .leading, spacing: DeskLayout.space12) {
            HStack(spacing: DeskLayout.space12) {
                BotMascot(kind: bot.avatarKey, size: 56, state: bot.state)
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: DeskLayout.space8) {
                        Text(bot.name)
                            .deskText(DeskType.sectionHeading)
                            .foregroundStyle(DeskTheme.textPrimary)
                            .lineLimit(1)
                        BotStateChip(state: bot.state)
                    }
                    if !bot.roleDescription.isEmpty {
                        Text(bot.roleDescription)
                            .deskText(DeskType.meta)
                            .foregroundStyle(DeskTheme.textSecondary)
                            .lineLimit(2)
                    }
                    Text(metaLine)
                        .deskText(DeskType.timestamp)
                        .foregroundStyle(DeskTheme.textTertiary)
                        .lineLimit(2)
                }
            }
            if bot.isPaused {
                Text(pausedText)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            }
            if canChat, !bot.enabledTasks.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: DeskLayout.space8) {
                        ForEach(Array(bot.enabledTasks.enumerated()), id: \.offset) { index, task in
                            Button {
                                Task { await runTask(task.capabilityKey) }
                            } label: {
                                Label(index == 0 ? "شغّل الآن: \(taskLabel(task.capabilityKey))" : taskLabel(task.capabilityKey),
                                      systemImage: index == 0 ? "play.fill" : "play")
                                    .lineLimit(1)
                            }
                            .buttonStyle(DeskPillButtonStyle(primary: index == 0))
                            .disabled(isSending)
                        }
                    }
                }
                .padding(.horizontal, -DeskLayout.pageMargin)
                .contentMargins(.horizontal, DeskLayout.pageMargin, for: .scrollContent)
            }
        }
        .padding(.bottom, DeskLayout.space4)
    }

    private var metaLine: String {
        var parts: [String] = []
        if !bot.modelId.isEmpty { parts.append(home.modelLabel(bot.modelId)) }
        parts.append("اليوم \(BotsNetworkView.usd(bot.costTodayUsd))")
        if let budget = bot.monthlyBudgetUsd {
            parts.append("الشهر \(BotsNetworkView.usd(bot.costMonthUsd)) من \(BotsNetworkView.usd(budget))")
        }
        if let limit = bot.dailyRunLimit { parts.append("\(bot.usedToday)/\(limit) تشغيل") }
        return parts.joined(separator: " · ")
    }

    private var pausedText: String {
        switch bot.pausedReason {
        case "budget": return "موقوف لأنه بلغ ميزانيته الشهرية."
        case "failures": return "موقوف بعد تعثر متكرر. راجع آخر رسالة ثم استأنفه."
        default: return "موقوف. لا تعمل مهامه المجدولة حتى يُستأنف."
        }
    }

    private func taskLabel(_ key: String) -> String {
        home.capability(key)?.labelAr ?? key
    }

    // MARK: - Messages

    @ViewBuilder
    private func messageView(_ message: StaffStudioMessage) -> some View {
        if let action = message.action, message.kind == "action" {
            actionCard(action)
        } else if let run = message.run, message.kind == "run" {
            runCard(run)
        } else if message.kind == "error" {
            Label(message.content, systemImage: "exclamationmark.triangle")
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.danger)
                .padding(DeskLayout.space12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(red: 253 / 255, green: 236 / 255, blue: 236 / 255),
                            in: RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous))
        } else if message.authorType == "system" {
            Text(message.content)
                .deskText(DeskType.timestamp)
                .foregroundStyle(DeskTheme.textSecondary)
                .padding(.horizontal, 10)
                .padding(.vertical, 4)
                .background(DeskInk.chip, in: Capsule())
                .frame(maxWidth: .infinity)
        } else if message.authorType == "user" {
            HStack {
                Spacer(minLength: 48)
                Text(message.content)
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(BotInk.userBubble, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .textSelection(.enabled)
            }
        } else {
            HStack(alignment: .top, spacing: DeskLayout.space8) {
                BotMascot(kind: bot.avatarKey, size: 28)
                Text(message.content)
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(DeskTheme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                    .shadow(color: DeskTheme.shadow, radius: 4, y: 1)
                    .textSelection(.enabled)
                Spacer(minLength: 32)
            }
        }
    }

    private func runCard(_ run: StaffStudioRun) -> some View {
        VStack(alignment: .leading, spacing: DeskLayout.space8) {
            HStack(spacing: DeskLayout.space8) {
                Circle()
                    .fill(run.status == "failed" ? BotInk.error : (run.attention ? BotInk.waiting : BotInk.running))
                    .frame(width: 8, height: 8)
                Text(run.title).deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textPrimary)
                Spacer(minLength: 0)
                if run.status == "running" { ProgressView().controlSize(.small) }
            }
            if !run.summaryAr.isEmpty {
                Text(run.summaryAr).deskText(DeskType.excerpt).foregroundStyle(DeskTheme.textPrimary)
            }
            ForEach(Array(run.lines.prefix(6).enumerated()), id: \.offset) { _, line in
                Text("• \(line)")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !run.meta.isEmpty {
                Text(run.meta).deskText(DeskType.timestamp).foregroundStyle(DeskTheme.textTertiary)
            }
        }
        .padding(DeskLayout.space16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .modifier(DeskOutlinedGroup())
    }

    private func actionCard(_ action: StaffStudioAction) -> some View {
        let pending = action.status == "pending"
        return VStack(alignment: .leading, spacing: DeskLayout.space12) {
            HStack(spacing: DeskLayout.space8) {
                Image(systemName: "hand.raised.fill").foregroundStyle(BotInk.waiting)
                Text(pending ? "يحتاج قرارك" : actionStatusLabel(action.status))
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(DeskTheme.textSecondary)
                Spacer(minLength: 0)
                if pending, let minutes = action.minutesLeft() {
                    Text("ينتهي خلال \(minutes) د")
                        .deskText(DeskType.timestamp)
                        .foregroundStyle(DeskTheme.textTertiary)
                }
            }
            Text(action.summaryAr)
                .deskText(DeskRowType.name)
                .foregroundStyle(DeskTheme.textPrimary)
                .fixedSize(horizontal: false, vertical: true)
            if !action.details.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    ForEach(Array(action.details.enumerated()), id: \.offset) { _, detail in
                        HStack(alignment: .firstTextBaseline, spacing: DeskLayout.space8) {
                            Text(detail.label).deskText(DeskType.meta).foregroundStyle(DeskTheme.textSecondary)
                            Text(detail.value)
                                .deskText(DeskType.meta)
                                .foregroundStyle(DeskTheme.textPrimary)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
            }
            if let result = action.resultAr, !result.isEmpty {
                Text(result).deskText(DeskType.meta).foregroundStyle(DeskTheme.success)
            }
            if let error = action.errorAr, !error.isEmpty {
                Text(error).deskText(DeskType.meta).foregroundStyle(DeskTheme.danger)
            }
            if pending {
                if action.canDecide {
                    HStack(spacing: DeskLayout.space8) {
                        Button {
                            Task { await decide(action, confirm: true) }
                        } label: {
                            if deciding == action.id { ProgressView().tint(Color.white) } else { Label("نفّذ", systemImage: "faceid") }
                        }
                        .buttonStyle(DeskPillButtonStyle(primary: true))
                        Button("إلغاء") { Task { await decide(action, confirm: false) } }
                            .buttonStyle(DeskPillButtonStyle(primary: false))
                    }
                    .disabled(deciding != nil)
                } else {
                    Text("يقرره من طلبه فقط.")
                        .deskText(DeskType.timestamp)
                        .foregroundStyle(DeskTheme.textTertiary)
                }
            }
        }
        .padding(DeskLayout.space16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(pending ? DeskTheme.amberTint : DeskTheme.surface,
                    in: RoundedRectangle(cornerRadius: DeskRadius.large, style: .continuous))
        .overlay {
            if pending {
                RoundedRectangle(cornerRadius: DeskRadius.large, style: .continuous)
                    .stroke(DeskTheme.amberOutline, lineWidth: 1)
            }
        }
    }

    private func actionStatusLabel(_ status: String) -> String {
        switch status {
        case "running": return "قيد التنفيذ"
        case "executed": return "نُفّذ"
        case "failed": return "تعذر التنفيذ"
        case "cancelled": return "أُلغي"
        case "expired": return "انتهت مهلته"
        default: return status
        }
    }

    // MARK: - Composer

    private var composer: some View {
        VStack(spacing: DeskLayout.space8) {
            if draft.isEmpty, !sampleQuestions.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: DeskLayout.space8) {
                        ForEach(sampleQuestions, id: \.self) { question in
                            Button {
                                draft = question
                                composerFocused = true
                            } label: {
                                Text(question)
                                    .deskText(DeskType.meta)
                                    .foregroundStyle(DeskInk.link)
                                    .padding(.horizontal, 12)
                                    .frame(minHeight: 34)
                                    .background(DeskTheme.surface, in: Capsule())
                                    .overlay(Capsule().stroke(DeskTheme.skyOutline, lineWidth: 1))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .contentMargins(.horizontal, DeskLayout.pageMargin, for: .scrollContent)
                .padding(.horizontal, -DeskLayout.pageMargin)
            }
            HStack(alignment: .bottom, spacing: DeskLayout.space8) {
                TextField("اسأل \(bot.name)", text: $draft, axis: .vertical)
                    .lineLimit(1...5)
                    .deskText(DeskType.excerpt)
                    .focused($composerFocused)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(DeskTheme.surface, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                    .shadow(color: DeskTheme.shadow, radius: 4, y: 1)
                Button {
                    Task { await send() }
                } label: {
                    Image(systemName: "arrow.up")
                        .font(.system(size: 17, weight: .bold))
                        .frame(width: 44, height: 44)
                        .background(canSend ? DeskInk.action : DeskTheme.disabledFill, in: Circle())
                        .foregroundStyle(canSend ? Color.white : DeskTheme.disabledInk)
                }
                .disabled(!canSend)
                .accessibilityLabel("إرسال")
            }
        }
        .padding(.horizontal, DeskLayout.pageMargin)
        .padding(.vertical, DeskLayout.space8)
        .background(DeskTheme.background.shadow(.drop(color: .black.opacity(0.04), radius: 6, y: -2)))
    }

    private var canSend: Bool {
        !isSending && !draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// One sample question per task the bot has, from the studio catalog.
    private var sampleQuestions: [String] {
        var seen = Set<String>()
        return bot.enabledTasks.compactMap { home.capability($0.capabilityKey)?.sampleQuestionAr }
            .filter { !$0.isEmpty && seen.insert($0).inserted }
    }

    // MARK: - Actions

    private func loadMessages() async {
        do {
            let fresh = try await app.client.botMessages(botID: bot.id)
            if fresh != messages {
                if loaded, fresh.count > messages.count { errorText = nil }
                messages = fresh
            }
            loaded = true
        } catch {
            guard !Task.isCancelled else { return }
            loaded = true
            if !app.handle(error) { errorText = Self.message(error) }
        }
    }

    private func send() async {
        let text = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        draft = ""
        // Show the question at once; the server's copy replaces it.
        messages.append(StaffStudioMessage(id: "local-\(UUID().uuidString)", authorType: "user", content: text))
        await perform(restoreDraft: text) { try await app.client.sendBotMessage(botID: bot.id, text: text) }
    }

    private func runTask(_ key: String) async {
        await perform { try await app.client.runBotTask(botID: bot.id, capabilityKey: key) }
    }

    private func setPaused(_ paused: Bool) async {
        await perform { try await app.client.setBotPaused(botID: bot.id, paused: paused) }
    }

    /// «نفّذ» passes Face ID (or the passcode) first; «إلغاء» does not.
    private func decide(_ action: StaffStudioAction, confirm: Bool) async {
        if confirm {
            switch await appLock.confirmSensitiveAction(reason: "تأكيد تنفيذ طلب البوت") {
            case .confirmed: break
            case .cancelled: return
            case .failed(let message):
                errorText = message
                return
            }
        }
        deciding = action.id
        defer { deciding = nil }
        await perform { try await app.client.decideBotAction(botID: bot.id, actionID: action.id, confirm: confirm) }
    }

    private func perform(restoreDraft: String? = nil, _ call: () async throws -> [StaffStudioMessage]) async {
        errorText = nil
        isSending = true
        defer { isSending = false }
        do {
            messages = try await call()
            await refreshBot()
            onChange()
        } catch {
            if case .network? = error as? StaffAPIError {
                // The server may still finish (a long chat turn): keep the question,
                // reload instead of handing it back, so a resend never repeats it.
                errorText = "لم يصل الرد بعد. سيظهر هنا حين يكتمل."
                await loadMessages()
                return
            }
            messages.removeAll { $0.id.hasPrefix("local-") }
            if let restoreDraft, draft.isEmpty { draft = restoreDraft }
            if !app.handle(error) { errorText = Self.message(error) }
        }
    }

    /// Keeps the header (state, cost, paused) current after an action.
    private func refreshBot() async {
        guard let home = try? await app.client.agentStudio(),
              let fresh = home.studio.agents.first(where: { $0.id == bot.id }) else { return }
        bot = fresh
    }

    private static func message(_ error: Error) -> String {
        (error as? StaffAPIError)?.userMessage ?? error.localizedDescription
    }
}
