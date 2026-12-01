import Foundation

// «شبكة البوتات» (2026-12-01): Codable mirrors of `/api/v1/staff/agent-studio/*`
// (server/routes/staffAgentStudio.ts, DTOs in shared/agentStudio.ts and
// shared/deskAgents.ts). States and kinds stay strings so a new server value
// never breaks decoding; the app maps them with fallbacks.

// MARK: - Home

public struct StaffAgentStudioHome: Decodable, Sendable, Equatable {
    public var capabilities: StaffCapabilities.AgentStudio
    public var studio: StaffStudioOverview
    /// «وكلاء سبق الآليون» (the web desk's agents room). Nil when hidden or unreadable.
    public var room: StaffDeskRoom?
    public var catalog: [StaffStudioCapabilityInfo]
    public var models: [StaffStudioModelInfo]

    public init(capabilities: StaffCapabilities.AgentStudio = .init(), studio: StaffStudioOverview = .init(),
                room: StaffDeskRoom? = nil, catalog: [StaffStudioCapabilityInfo] = [],
                models: [StaffStudioModelInfo] = []) {
        self.capabilities = capabilities
        self.studio = studio
        self.room = room
        self.catalog = catalog
        self.models = models
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        capabilities = (try? c.decodeIfPresent(StaffCapabilities.AgentStudio.self, forKey: .capabilities)) ?? .init()
        studio = try c.decode(StaffStudioOverview.self, forKey: .studio)
        room = try? c.decodeIfPresent(StaffDeskRoom.self, forKey: .room)
        catalog = (try? c.decodeIfPresent([StaffStudioCapabilityInfo].self, forKey: .catalog)) ?? []
        models = (try? c.decodeIfPresent([StaffStudioModelInfo].self, forKey: .models)) ?? []
    }

    private enum CodingKeys: String, CodingKey { case capabilities, studio, room, catalog, models }

    public func capability(_ key: String) -> StaffStudioCapabilityInfo? { catalog.first { $0.key == key } }

    public func modelLabel(_ id: String) -> String {
        models.first { $0.modelId == id }?.label ?? id
    }
}

public struct StaffStudioCapabilityInfo: Codable, Sendable, Equatable, Identifiable {
    public var key: String
    public var labelAr: String
    public var sampleQuestionAr: String
    public var id: String { key }

    public init(key: String, labelAr: String, sampleQuestionAr: String) {
        self.key = key
        self.labelAr = labelAr
        self.sampleQuestionAr = sampleQuestionAr
    }
}

public struct StaffStudioModelInfo: Codable, Sendable, Equatable {
    public var modelId: String
    public var label: String
}

// MARK: - Studio

/// How a bot or agent looks on the network. Unknown server values read as `.idle`.
public enum StaffBotState: String, Sendable, Equatable {
    case idle, running, waiting, error, paused

    public init(server raw: String?) {
        self = StaffBotState(rawValue: raw ?? "") ?? .idle
    }

    public var label: String {
        switch self {
        case .idle: return "جاهز"
        case .running: return "يعمل الآن"
        case .waiting: return "يحتاج انتباهك"
        case .error: return "متعثر"
        case .paused: return "موقوف"
        }
    }
}

public struct StaffStudioOverview: Decodable, Sendable, Equatable {
    public struct Counts: Codable, Sendable, Equatable {
        public var running: Int
        public var waiting: Int
        public var error: Int
        public var paused: Int

        public init(running: Int = 0, waiting: Int = 0, error: Int = 0, paused: Int = 0) {
            self.running = running
            self.waiting = waiting
            self.error = error
            self.paused = paused
        }

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            running = try c.decodeIfPresent(Int.self, forKey: .running) ?? 0
            waiting = try c.decodeIfPresent(Int.self, forKey: .waiting) ?? 0
            error = try c.decodeIfPresent(Int.self, forKey: .error) ?? 0
            paused = try c.decodeIfPresent(Int.self, forKey: .paused) ?? 0
        }

        private enum CodingKeys: String, CodingKey { case running, waiting, error, paused }
    }

    public var ready: Bool
    /// The whole studio is paused from the web: scheduled runs stop, chat still works.
    public var paused: Bool
    public var agents: [StaffStudioBot]
    public var counts: Counts
    public var costTodayUsd: Double
    public var costMonthUsd: Double

    public init(ready: Bool = true, paused: Bool = false, agents: [StaffStudioBot] = [], counts: Counts = .init(),
                costTodayUsd: Double = 0, costMonthUsd: Double = 0) {
        self.ready = ready
        self.paused = paused
        self.agents = agents
        self.counts = counts
        self.costTodayUsd = costTodayUsd
        self.costMonthUsd = costMonthUsd
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        ready = try c.decodeIfPresent(Bool.self, forKey: .ready) ?? true
        paused = try c.decodeIfPresent(Bool.self, forKey: .paused) ?? false
        agents = try c.decodeIfPresent([StaffStudioBot].self, forKey: .agents) ?? []
        counts = (try? c.decodeIfPresent(Counts.self, forKey: .counts)) ?? Counts()
        costTodayUsd = try c.decodeIfPresent(Double.self, forKey: .costTodayUsd) ?? 0
        costMonthUsd = try c.decodeIfPresent(Double.self, forKey: .costMonthUsd) ?? 0
    }

    private enum CodingKeys: String, CodingKey { case ready, paused, agents, counts, costTodayUsd, costMonthUsd }
}

public struct StaffStudioAssignment: Decodable, Sendable, Equatable {
    public var capabilityKey: String
    public var schedule: String
    public var isEnabled: Bool
    public var nextRunAt: Date?

    public init(capabilityKey: String, schedule: String = "manual", isEnabled: Bool = true, nextRunAt: Date? = nil) {
        self.capabilityKey = capabilityKey
        self.schedule = schedule
        self.isEnabled = isEnabled
        self.nextRunAt = nextRunAt
    }

    /// «كل 30 دقيقة»… (AGENT_SCHEDULE_LABELS on the web).
    public var scheduleLabel: String {
        switch schedule {
        case "m30": return "كل 30 دقيقة"
        case "h1": return "كل ساعة"
        case "h3": return "كل 3 ساعات"
        case "daily": return "يوميًا 9:00"
        default: return "يدويًا"
        }
    }
}

public struct StaffStudioBot: Decodable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var avatarKey: String
    public var roleDescription: String
    public var modelId: String
    /// `active` | `paused` (the switch); `state` is what the network shows.
    public var status: String
    public var state: StaffBotState
    public var stateDetail: String
    public var lastMessage: String?
    public var lastActivityAt: Date?
    public var nextRunAt: Date?
    public var costTodayUsd: Double
    public var costMonthUsd: Double
    public var monthlyBudgetUsd: Double?
    public var dailyRunLimit: Int?
    public var usedToday: Int
    /// `manual` | `failures` | `budget`.
    public var pausedReason: String?
    public var assignments: [StaffStudioAssignment]

    public init(id: String, name: String, avatarKey: String = "star", roleDescription: String = "",
                modelId: String = "", status: String = "active", state: StaffBotState = .idle,
                stateDetail: String = "", lastMessage: String? = nil, lastActivityAt: Date? = nil,
                nextRunAt: Date? = nil, costTodayUsd: Double = 0, costMonthUsd: Double = 0,
                monthlyBudgetUsd: Double? = nil, dailyRunLimit: Int? = nil, usedToday: Int = 0,
                pausedReason: String? = nil, assignments: [StaffStudioAssignment] = []) {
        self.id = id
        self.name = name
        self.avatarKey = avatarKey
        self.roleDescription = roleDescription
        self.modelId = modelId
        self.status = status
        self.state = state
        self.stateDetail = stateDetail
        self.lastMessage = lastMessage
        self.lastActivityAt = lastActivityAt
        self.nextRunAt = nextRunAt
        self.costTodayUsd = costTodayUsd
        self.costMonthUsd = costMonthUsd
        self.monthlyBudgetUsd = monthlyBudgetUsd
        self.dailyRunLimit = dailyRunLimit
        self.usedToday = usedToday
        self.pausedReason = pausedReason
        self.assignments = assignments
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        avatarKey = try c.decodeIfPresent(String.self, forKey: .avatarKey) ?? "star"
        roleDescription = try c.decodeIfPresent(String.self, forKey: .roleDescription) ?? ""
        modelId = try c.decodeIfPresent(String.self, forKey: .modelId) ?? ""
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? "active"
        state = StaffBotState(server: try c.decodeIfPresent(String.self, forKey: .state))
        stateDetail = try c.decodeIfPresent(String.self, forKey: .stateDetail) ?? ""
        lastMessage = try c.decodeIfPresent(String.self, forKey: .lastMessage)
        lastActivityAt = try? c.decodeIfPresent(Date.self, forKey: .lastActivityAt)
        nextRunAt = try? c.decodeIfPresent(Date.self, forKey: .nextRunAt)
        costTodayUsd = try c.decodeIfPresent(Double.self, forKey: .costTodayUsd) ?? 0
        costMonthUsd = try c.decodeIfPresent(Double.self, forKey: .costMonthUsd) ?? 0
        monthlyBudgetUsd = try c.decodeIfPresent(Double.self, forKey: .monthlyBudgetUsd)
        dailyRunLimit = try c.decodeIfPresent(Int.self, forKey: .dailyRunLimit)
        usedToday = try c.decodeIfPresent(Int.self, forKey: .usedToday) ?? 0
        pausedReason = try c.decodeIfPresent(String.self, forKey: .pausedReason)
        assignments = (try? c.decodeIfPresent([StaffStudioAssignment].self, forKey: .assignments)) ?? []
    }

    private enum CodingKeys: String, CodingKey {
        case id, name, avatarKey, roleDescription, modelId, status, state, stateDetail, lastMessage
        case lastActivityAt, nextRunAt, costTodayUsd, costMonthUsd, monthlyBudgetUsd, dailyRunLimit
        case usedToday, pausedReason, assignments
    }

    public var isPaused: Bool { status == "paused" }
    public var enabledTasks: [StaffStudioAssignment] { assignments.filter(\.isEnabled) }
}

/// Hashed by id so a bot can drive a navigation push while its fields refresh.
extension StaffStudioBot: Hashable {
    public func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

// MARK: - Agents room

public struct StaffDeskRoom: Decodable, Sendable, Equatable {
    public var generatedAt: Date?
    public var agents: [StaffDeskAgent]

    public init(generatedAt: Date? = nil, agents: [StaffDeskAgent] = []) {
        self.generatedAt = generatedAt
        self.agents = agents
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        generatedAt = try? c.decodeIfPresent(Date.self, forKey: .generatedAt)
        agents = try c.decodeIfPresent([StaffDeskAgent].self, forKey: .agents) ?? []
    }

    private enum CodingKeys: String, CodingKey { case generatedAt, agents }
}

/// One automated Sabq agent (tweets, scheduling, push…), read-only.
public struct StaffDeskAgent: Decodable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var mascot: String
    public var role: String
    /// `working` | `waiting` | `idle` | `unknown`.
    public var state: String
    /// «ماذا يفعل الآن».
    public var now: String
    public var today: Int?

    public init(id: String, name: String, mascot: String = "star", role: String = "", state: String = "idle",
                now: String = "", today: Int? = nil) {
        self.id = id
        self.name = name
        self.mascot = mascot
        self.role = role
        self.state = state
        self.now = now
        self.today = today
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        mascot = try c.decodeIfPresent(String.self, forKey: .mascot) ?? "star"
        role = try c.decodeIfPresent(String.self, forKey: .role) ?? ""
        state = try c.decodeIfPresent(String.self, forKey: .state) ?? "idle"
        now = try c.decodeIfPresent(String.self, forKey: .now) ?? ""
        today = try? c.decodeIfPresent(Int.self, forKey: .today)
    }

    private enum CodingKeys: String, CodingKey { case id, name, mascot, role, state, now, today }

    /// The room's state on the network: working = running, waiting/idle = idle, unknown = error.
    public var botState: StaffBotState {
        switch state {
        case "working": return .running
        case "unknown": return .error
        default: return .idle
        }
    }
}

// MARK: - Agent detail («ماذا فعل اليوم»، 2026-12-01)

/// GET /api/v1/staff/agents/:id/today — what one agent did today, row by row.
public struct StaffDeskAgentDetail: Decodable, Sendable, Equatable {
    public var id: String
    public var name: String
    public var mascot: String
    public var role: String
    public var summary: String
    /// `chips` (filter by person/status) | `tiles` (EN/UR switch) | nil.
    public var groupStyle: String?
    public var groups: [Group]
    /// The three numbers at the top of the sheet (V2, 2026-12-01). Empty on older servers.
    public var stats: [Stat]
    public var items: [Item]
    public var truncated: Bool

    public struct Stat: Decodable, Sendable, Equatable, Identifiable {
        public var value: String
        public var label: String
        /// `bad` (red label) or nil.
        public var tone: String?
        public var id: String { label }

        public init(value: String, label: String, tone: String? = nil) {
            self.value = value
            self.label = label
            self.tone = tone
        }
    }

    public struct Group: Decodable, Sendable, Equatable, Identifiable {
        public var key: String
        public var label: String
        public var count: Int
        public var id: String { key }

        public init(key: String, label: String, count: Int) {
            self.key = key
            self.label = label
            self.count = count
        }

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            key = try c.decode(String.self, forKey: .key)
            label = try c.decodeIfPresent(String.self, forKey: .label) ?? key
            count = (try? c.decodeIfPresent(Int.self, forKey: .count)) ?? 0
        }

        private enum CodingKeys: String, CodingKey { case key, label, count }
    }

    public struct Tag: Decodable, Sendable, Equatable {
        public var label: String
        /// `ok` | `wait` | `bad` | `neutral`.
        public var tone: String

        public init(label: String, tone: String = "neutral") {
            self.label = label
            self.tone = tone
        }
    }

    public struct Item: Decodable, Sendable, Equatable, Identifiable {
        public var id: String
        public var title: String
        public var subtitle: String?
        public var person: String?
        public var at: Date?
        public var tag: Tag?
        public var group: String?
        public var url: String?
        /// The grey line under the title, ready from the server (V2). Nil on older servers.
        public var meta: String?
        /// `bad` | `wait` | nil — colours the grey line.
        public var metaTone: String?
        /// Timeline dot: `blue` | `green` | `purple` | `red`.
        public var dot: String
        /// Section heading that starts with this row («مساءً»، «غدًا»…), or nil.
        public var section: String?

        public init(id: String, title: String, subtitle: String? = nil, person: String? = nil, at: Date? = nil,
                    tag: Tag? = nil, group: String? = nil, url: String? = nil, meta: String? = nil,
                    metaTone: String? = nil, dot: String = "blue", section: String? = nil) {
            self.id = id
            self.title = title
            self.subtitle = subtitle
            self.person = person
            self.at = at
            self.tag = tag
            self.group = group
            self.url = url
            self.meta = meta
            self.metaTone = metaTone
            self.dot = dot
            self.section = section
        }

        public init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            id = try c.decode(String.self, forKey: .id)
            title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
            subtitle = try c.decodeIfPresent(String.self, forKey: .subtitle)
            person = try c.decodeIfPresent(String.self, forKey: .person)
            at = try? c.decodeIfPresent(Date.self, forKey: .at)
            tag = try? c.decodeIfPresent(Tag.self, forKey: .tag)
            group = try c.decodeIfPresent(String.self, forKey: .group)
            url = try c.decodeIfPresent(String.self, forKey: .url)
            meta = try? c.decodeIfPresent(String.self, forKey: .meta)
            metaTone = try? c.decodeIfPresent(String.self, forKey: .metaTone)
            dot = (try? c.decodeIfPresent(String.self, forKey: .dot)) ?? "blue"
            section = try? c.decodeIfPresent(String.self, forKey: .section)
        }

        private enum CodingKeys: String, CodingKey {
            case id, title, subtitle, person, at, tag, group, url, meta, metaTone, dot, section
        }

        /// The grey line: the server's ready line, else «الشخص · التفاصيل» (older servers).
        public var metaLine: String? {
            if let meta, !meta.isEmpty { return meta }
            let parts = [person, subtitle].compactMap { $0 }.filter { !$0.isEmpty }
            return parts.isEmpty ? nil : parts.joined(separator: " · ")
        }

        /// Only an https page on the open web is opened from the sheet.
        public var publicURL: URL? {
            guard let url, let parsed = URL(string: url), parsed.scheme == "https" else { return nil }
            return parsed
        }
    }

    public init(id: String, name: String, mascot: String = "star", role: String = "", summary: String = "",
                groupStyle: String? = nil, groups: [Group] = [], stats: [Stat] = [], items: [Item] = [],
                truncated: Bool = false) {
        self.id = id
        self.name = name
        self.mascot = mascot
        self.role = role
        self.summary = summary
        self.groupStyle = groupStyle
        self.groups = groups
        self.stats = stats
        self.items = items
        self.truncated = truncated
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        name = try c.decodeIfPresent(String.self, forKey: .name) ?? ""
        mascot = try c.decodeIfPresent(String.self, forKey: .mascot) ?? "star"
        role = try c.decodeIfPresent(String.self, forKey: .role) ?? ""
        summary = try c.decodeIfPresent(String.self, forKey: .summary) ?? ""
        groupStyle = try c.decodeIfPresent(String.self, forKey: .groupStyle)
        groups = (try? c.decodeIfPresent([Group].self, forKey: .groups)) ?? []
        stats = (try? c.decodeIfPresent([Stat].self, forKey: .stats)) ?? []
        items = try c.decodeIfPresent([Item].self, forKey: .items) ?? []
        truncated = (try? c.decodeIfPresent(Bool.self, forKey: .truncated)) ?? false
    }

    private enum CodingKeys: String, CodingKey {
        case id, name, mascot, role, summary, groupStyle, groups, stats, items, truncated
    }

    /// Rows in the selected group (nil = all).
    public func items(in group: String?) -> [Item] {
        guard let group else { return items }
        return items.filter { $0.group == group }
    }
}

// MARK: - Chat

public struct StaffStudioMessages: Decodable, Sendable, Equatable {
    public var messages: [StaffStudioMessage]

    public init(messages: [StaffStudioMessage] = []) { self.messages = messages }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        messages = try c.decodeIfPresent([StaffStudioMessage].self, forKey: .messages) ?? []
    }

    private enum CodingKeys: String, CodingKey { case messages }
}

public struct StaffStudioRun: Decodable, Sendable, Equatable {
    public var title: String
    public var summaryAr: String
    public var lines: [String]
    public var attention: Bool
    /// `running` | `succeeded` | `failed`.
    public var status: String
    public var meta: String
    /// V2 (2026-12-01): numbers shown as a 2×2 grid. Empty for older runs, which keep `lines`.
    public var metrics: [Metric]
    public var callout: Callout?
    /// Short note before the cost in the footer, e.g. «يعمل منذ 7 دقائق · من النسخة القائدة».
    public var note: String?

    public struct Metric: Decodable, Sendable, Equatable {
        public var label: String
        public var value: String
        public var unit: String?
        /// `warn` (amber value) or nil.
        public var tone: String?

        public init(label: String, value: String, unit: String? = nil, tone: String? = nil) {
            self.label = label
            self.value = value
            self.unit = unit
            self.tone = tone
        }
    }

    public struct Callout: Decodable, Sendable, Equatable {
        public var text: String
        /// `warn` | `bad`.
        public var tone: String

        public init(text: String, tone: String = "warn") {
            self.text = text
            self.tone = tone
        }
    }

    public init(title: String, summaryAr: String = "", lines: [String] = [], attention: Bool = false,
                status: String = "succeeded", meta: String = "", metrics: [Metric] = [],
                callout: Callout? = nil, note: String? = nil) {
        self.title = title
        self.summaryAr = summaryAr
        self.lines = lines
        self.attention = attention
        self.status = status
        self.meta = meta
        self.metrics = metrics
        self.callout = callout
        self.note = note
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        title = try c.decodeIfPresent(String.self, forKey: .title) ?? ""
        summaryAr = try c.decodeIfPresent(String.self, forKey: .summaryAr) ?? ""
        lines = try c.decodeIfPresent([String].self, forKey: .lines) ?? []
        attention = try c.decodeIfPresent(Bool.self, forKey: .attention) ?? false
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? "succeeded"
        meta = try c.decodeIfPresent(String.self, forKey: .meta) ?? ""
        metrics = (try? c.decodeIfPresent([Metric].self, forKey: .metrics)) ?? []
        callout = try? c.decodeIfPresent(Callout.self, forKey: .callout)
        note = try? c.decodeIfPresent(String.self, forKey: .note)
    }

    private enum CodingKeys: String, CodingKey { case title, summaryAr, lines, attention, status, meta, metrics, callout, note }
}

public struct StaffStudioAction: Decodable, Sendable, Equatable, Identifiable {
    public struct Detail: Codable, Sendable, Equatable {
        public var label: String
        public var value: String

        public init(label: String, value: String) {
            self.label = label
            self.value = value
        }
    }

    public var id: String
    /// `pending` | `running` | `executed` | `failed` | `cancelled` | `expired`.
    public var status: String
    public var summaryAr: String
    public var details: [Detail]
    public var resultAr: String?
    public var errorAr: String?
    public var expiresAt: Date?
    public var decidedAt: Date?
    /// Only the member who asked may press «نفّذ».
    public var canDecide: Bool

    public init(id: String, status: String = "pending", summaryAr: String = "", details: [Detail] = [],
                resultAr: String? = nil, errorAr: String? = nil, expiresAt: Date? = nil,
                decidedAt: Date? = nil, canDecide: Bool = false) {
        self.id = id
        self.status = status
        self.summaryAr = summaryAr
        self.details = details
        self.resultAr = resultAr
        self.errorAr = errorAr
        self.expiresAt = expiresAt
        self.decidedAt = decidedAt
        self.canDecide = canDecide
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        status = try c.decodeIfPresent(String.self, forKey: .status) ?? "pending"
        summaryAr = try c.decodeIfPresent(String.self, forKey: .summaryAr) ?? ""
        details = (try? c.decodeIfPresent([Detail].self, forKey: .details)) ?? []
        resultAr = try c.decodeIfPresent(String.self, forKey: .resultAr)
        errorAr = try c.decodeIfPresent(String.self, forKey: .errorAr)
        expiresAt = try? c.decodeIfPresent(Date.self, forKey: .expiresAt)
        decidedAt = try? c.decodeIfPresent(Date.self, forKey: .decidedAt)
        canDecide = try c.decodeIfPresent(Bool.self, forKey: .canDecide) ?? false
    }

    private enum CodingKeys: String, CodingKey {
        case id, status, summaryAr, details, resultAr, errorAr, expiresAt, decidedAt, canDecide
    }

    /// Minutes left before the card expires (at least 1), nil when unknown.
    public func minutesLeft(now: Date = Date()) -> Int? {
        guard let expiresAt else { return nil }
        return max(1, Int((expiresAt.timeIntervalSince(now) / 60).rounded(.up)))
    }
}

public struct StaffStudioMessage: Decodable, Sendable, Equatable, Identifiable {
    public var id: String
    /// `user` | `agent` | `system`.
    public var authorType: String
    /// `text` | `run` | `error` | `action`.
    public var kind: String
    public var content: String
    public var run: StaffStudioRun?
    public var action: StaffStudioAction?
    public var createdAt: Date?

    public init(id: String, authorType: String = "agent", kind: String = "text", content: String = "",
                run: StaffStudioRun? = nil, action: StaffStudioAction? = nil, createdAt: Date? = nil) {
        self.id = id
        self.authorType = authorType
        self.kind = kind
        self.content = content
        self.run = run
        self.action = action
        self.createdAt = createdAt
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        authorType = try c.decodeIfPresent(String.self, forKey: .authorType) ?? "agent"
        kind = try c.decodeIfPresent(String.self, forKey: .kind) ?? "text"
        content = try c.decodeIfPresent(String.self, forKey: .content) ?? ""
        run = try? c.decodeIfPresent(StaffStudioRun.self, forKey: .run)
        action = try? c.decodeIfPresent(StaffStudioAction.self, forKey: .action)
        createdAt = try? c.decodeIfPresent(Date.self, forKey: .createdAt)
    }

    private enum CodingKeys: String, CodingKey { case id, authorType, kind, content, run, action, createdAt }
}

// MARK: - Request bodies

struct StudioMessageBody: Encodable { var text: String }
struct StudioRunBody: Encodable { var capabilityKey: String }
struct StudioDecideBody: Encodable { var decision: String }
struct StudioStatusBody: Encodable { var status: String }
