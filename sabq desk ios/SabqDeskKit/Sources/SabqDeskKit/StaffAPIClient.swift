import Foundation

public protocol HTTPTransport: Sendable {
    func send(_ request: URLRequest) async throws -> (Data, URLResponse)
}

extension URLSession: HTTPTransport {
    public func send(_ request: URLRequest) async throws -> (Data, URLResponse) {
        try await data(for: request)
    }
}

/// Client for the Sabq Desk endpoints: member auth (`/api/v1/auth/*`), the
/// staff API (`/api/v1/staff/*`) and device registration
/// (`/api/v1/members/push-token`). Uses only the personal member session;
/// bot publisher tokens are never accepted here.
public struct StaffAPIClient: Sendable {
    public static let bundleID = "com.sabq.desk"
    public static let productionBaseURL = URL(string: "https://api.sabq.org")!

    public struct Configuration: Sendable {
        public var baseURL: URL
        public var installationID: String
        public var appVersion: String?
        /// The app's bundle id, sent with login and push registration so the
        /// server can tell «مكتب سبق» from «ناشرو سبق».
        public var bundleID: String

        public init(baseURL: URL = StaffAPIClient.productionBaseURL, installationID: String, appVersion: String? = nil,
                    bundleID: String = StaffAPIClient.bundleID) {
            self.baseURL = baseURL
            self.installationID = installationID
            self.appVersion = appVersion
            self.bundleID = bundleID
        }
    }

    public let configuration: Configuration
    public let sessionStore: SessionStore
    private let transport: HTTPTransport

    public init(configuration: Configuration, sessionStore: SessionStore, transport: HTTPTransport = URLSession.shared) {
        self.configuration = configuration
        self.sessionStore = sessionStore
        self.transport = transport
    }

    public var hasSession: Bool {
        guard let session = sessionStore.load() else { return false }
        return !session.isExpired()
    }

    // MARK: - Auth

    /// `identifier` is an email when it contains `@`, otherwise a phone number.
    /// Clears any pre-existing session first so an interrupted or two-step login
    /// never falls back to a stale token in the store.
    public func login(identifier: String, password: String) async throws -> StaffLoginResult {
        sessionStore.clear()
        let trimmed = DeskInput.loginIdentifier(identifier)
        let body = LoginBody(email: trimmed.contains("@") ? trimmed : nil,
                             phone: trimmed.contains("@") ? nil : trimmed,
                             password: password,
                             deviceInfo: deviceInfo)
        let response: MemberAuthResponse = try await send("POST", "/api/v1/auth/login", body: body, authorized: false)
        return try handleAuth(response)
    }

    public func verifyTwoFactor(challengeToken: String, factor: StaffSecondFactor) async throws -> StaffSession {
        let body: VerifyBody
        switch factor {
        case .code(let code):
            body = VerifyBody(challengeToken: challengeToken, token: DeskInput.otpCode(code), backupCode: nil, deviceInfo: deviceInfo)
        case .backupCode(let code):
            body = VerifyBody(challengeToken: challengeToken, token: nil,
                              backupCode: DeskInput.backupCode(code), deviceInfo: deviceInfo)
        }
        let response: MemberAuthResponse = try await send("POST", "/api/v1/auth/verify-2fa", body: body, authorized: false)
        guard case .signedIn(let session) = try handleAuth(response) else {
            throw StaffAPIError.validation(message: response.message)
        }
        return session
    }

    /// Ends the server session; the local copy is cleared even if the call fails.
    public func logout() async {
        defer { sessionStore.clear() }
        let _: Ack? = try? await send("POST", "/api/v1/auth/logout", body: EmptyBody())
    }

    private func handleAuth(_ response: MemberAuthResponse) throws -> StaffLoginResult {
        if response.requires2FA == true, let challenge = response.challengeToken, !challenge.isEmpty {
            return .needsTwoFactor(challengeToken: challenge, message: response.message)
        }
        guard response.success == true, let token = response.token, let userId = response.user?.id else {
            throw StaffAPIError.validation(message: response.message)
        }
        let session = StaffSession(token: token, expiresAt: response.expiresAt, userId: userId)
        try sessionStore.save(session)
        return .signedIn(session)
    }

    // MARK: - Staff

    public func me() async throws -> StaffMe {
        try await send("GET", "/api/v1/staff/me")
    }

    public func inbox(_ query: StaffInboxQuery) async throws -> StaffInboxPage {
        try await send("GET", "/api/v1/staff/inbox", query: query.queryItems)
    }

    public func unreadCounts() async throws -> StaffUnreadCounts {
        try await send("GET", "/api/v1/staff/unread-counts")
    }

    /// Every badge in one request. Older servers answer 404 (`.notFound`).
    public func counts() async throws -> StaffDeskCounts {
        try await send("GET", "/api/v1/staff/counts")
    }

    public func ticket(id: String) async throws -> StaffTicketDetail {
        try await send("GET", "/api/v1/staff/tickets/\(try pathID(id))")
    }

    public func replyToTicket(id: String, message: String, parentMessageID: String? = nil) async throws -> StaffTicketReplyResult {
        let text = message.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { throw StaffAPIError.validation(message: "نص الرسالة مطلوب") }
        return try await send("POST", "/api/v1/staff/tickets/\(try pathID(id))/reply",
                              body: ReplyBody(message: text, parentMessageId: parentMessageID))
    }

    public func setTicketStatus(id: String, status: StaffTicketStatus) async throws -> StaffTicket {
        let envelope: StaffTicketEnvelope = try await send("PATCH", "/api/v1/staff/tickets/\(try pathID(id))/status",
                                                           body: StatusBody(status: status))
        return envelope.ticket
    }

    public func socialPost(id: String) async throws -> StaffSocialDetail {
        try await send("GET", "/api/v1/staff/social/\(try pathID(id))")
    }

    public func publishSocialPost(id: String) async throws -> StaffSocialPost {
        let envelope: StaffSocialPostEnvelope = try await send("POST", "/api/v1/staff/social/\(try pathID(id))/publish",
                                                               body: EmptyBody())
        return envelope.post
    }

    public func scheduleSocialPost(id: String, at date: Date) async throws -> StaffSocialPost {
        let body = ScheduleBody(scheduledAt: RiyadhTime.isoString(date))
        let envelope: StaffSocialPostEnvelope = try await send("POST", "/api/v1/staff/social/\(try pathID(id))/schedule",
                                                               body: body)
        return envelope.post
    }

    /// `reason` is required by the server unless the editor withdraws their own
    /// post; a blank one is omitted so the server answers 400 `validation_error`.
    public func rejectSocialPost(id: String, reason: String) async throws -> StaffSocialPost {
        let trimmed = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = RejectBody(reason: trimmed.isEmpty ? nil : String(trimmed.prefix(1000)))
        let envelope: StaffSocialPostEnvelope = try await send("POST", "/api/v1/staff/social/\(try pathID(id))/reject",
                                                               body: body)
        return envelope.post
    }

    /// Back to «بانتظار القرار»: unschedules a `scheduled` post or undoes the
    /// rejection of a `canceled` one. The server refuses any other status (409).
    public func returnSocialPostToDraft(id: String) async throws -> StaffSocialPost {
        let envelope: StaffSocialPostEnvelope = try await send("POST", "/api/v1/staff/social/\(try pathID(id))/return-to-draft",
                                                               body: EmptyBody())
        return envelope.post
    }

    // MARK: - Opinion («الرأي»)

    /// The week board: seven Riyadh days from today (or `weekStart`, `YYYY-MM-DD`).
    public func opinionBoard(weekStart: String? = nil) async throws -> StaffOpinionBoard {
        let query = weekStart.map { [URLQueryItem(name: "weekStart", value: $0)] } ?? []
        return try await send("GET", "/api/v1/staff/opinion/board", query: query)
    }

    public func opinionItem(id: String) async throws -> StaffOpinionItemDetail {
        try await send("GET", "/api/v1/staff/opinion/\(try pathID(id))")
    }

    /// «استعراض المقال»: the body to read in the app, and the public link once published.
    public func opinionContent(id: String) async throws -> StaffOpinionContent {
        try await send("GET", "/api/v1/staff/opinion/\(try pathID(id))/content")
    }

    /// Other writers already scheduled in the same minute. Warns, never blocks.
    public func opinionSlotCheck(id: String, at date: Date) async throws -> [StaffOpinionWarning] {
        let check: StaffOpinionSlotCheck = try await send(
            "GET", "/api/v1/staff/opinion/\(try pathID(id))/slot-check",
            query: [URLQueryItem(name: "scheduledAt", value: RiyadhTime.isoString(date))])
        return check.warnings
    }

    public func scheduleOpinion(id: String, _ target: StaffOpinionScheduleTarget) async throws -> StaffOpinionScheduleResult {
        let path = "/api/v1/staff/opinion/\(try pathID(id))/schedule"
        switch target {
        case .fixedSlot:
            return try await send("POST", path, body: OpinionFixedSlotBody())
        case .at(let date):
            return try await send("POST", path, body: ScheduleBody(scheduledAt: RiyadhTime.isoString(date)))
        }
    }

    public func publishOpinion(id: String) async throws -> StaffOpinionActionResult {
        try await send("POST", "/api/v1/staff/opinion/\(try pathID(id))/publish", body: EmptyBody())
    }

    /// The note is required (3…2000 characters); the server answers 400 otherwise.
    public func returnOpinionToWriter(id: String, note: String) async throws -> StaffOpinionActionResult {
        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 3 else { throw StaffAPIError.validation(message: "اكتب ملاحظتك للكاتب") }
        return try await send("POST", "/api/v1/staff/opinion/\(try pathID(id))/return-to-writer",
                              body: OpinionNoteBody(note: String(trimmed.prefix(2000))))
    }

    /// Edits a pending opinion draft's title before scheduling (5…200 characters).
    /// The server answers 409 once the article is scheduled, published or locked.
    /// `expectedTitle` is the title the member started from: the server answers
    /// 409 when a colleague changed it meanwhile, so no edit is overwritten silently.
    public func updateOpinionTitle(id: String, title: String,
                                   expectedTitle: String? = nil) async throws -> StaffOpinionTitleResult {
        let cleaned = title.split(whereSeparator: { $0.isWhitespace || $0.isNewline }).joined(separator: " ")
        guard cleaned.count >= 5 else { throw StaffAPIError.validation(message: "العنوان قصير جداً") }
        guard cleaned.count <= 200 else { throw StaffAPIError.validation(message: "العنوان طويل جداً") }
        return try await send("PATCH", "/api/v1/staff/opinion/\(try pathID(id))/title",
                              body: OpinionTitleBody(title: cleaned, expectedTitle: expectedTitle))
    }

    /// «جهّز وجدول»: starts the server-side preparation (202) and returns its
    /// state. `nil` schedules at the writer's fixed slot. A second call while
    /// one is running returns the same job.
    public func prepareOpinion(id: String, at date: Date? = nil) async throws -> StaffOpinionPrepJob {
        let path = "/api/v1/staff/opinion/\(try pathID(id))/prepare"
        let envelope: StaffOpinionPrepEnvelope
        if let date {
            envelope = try await send("POST", path, body: ScheduleBody(scheduledAt: RiyadhTime.isoString(date)))
        } else {
            envelope = try await send("POST", path, body: EmptyBody())
        }
        return envelope.job
    }

    public func opinionPrepStatus(id: String) async throws -> StaffOpinionPrepJob {
        let envelope: StaffOpinionPrepEnvelope = try await send("GET", "/api/v1/staff/opinion/\(try pathID(id))/prepare")
        return envelope.job
    }

    // MARK: - News («الأخبار», since 2026-10-31)

    public func newsBoard(filter: StaffNewsFilter = .all) async throws -> StaffNewsBoard {
        try await send("GET", "/api/v1/staff/news", query: [URLQueryItem(name: "filter", value: filter.rawValue)])
    }

    public func newsPreview(id: String) async throws -> StaffNewsPreview {
        let envelope: StaffNewsPreviewEnvelope = try await send("GET", "/api/v1/staff/news/\(try pathID(id))")
        return envelope.article
    }

    public func newsCategories() async throws -> [StaffNewsCategory] {
        let envelope: StaffNewsCategoriesEnvelope = try await send("GET", "/api/v1/staff/news/categories")
        return envelope.categories
    }

    /// `expectedUpdatedAt` is the preview's `updatedAt`: a colleague's save in
    /// between answers 409 instead of being overwritten.
    public func publishNews(id: String, expectedUpdatedAt: String?, categoryID: String? = nil) async throws -> StaffNewsActionResult {
        try await send("POST", "/api/v1/staff/news/\(try pathID(id))/publish",
                       body: NewsDecisionBody(expectedUpdatedAt: expectedUpdatedAt, categoryId: categoryID))
    }

    public func scheduleNews(id: String, at date: Date, expectedUpdatedAt: String?,
                             categoryID: String? = nil) async throws -> StaffNewsActionResult {
        try await send("POST", "/api/v1/staff/news/\(try pathID(id))/schedule",
                       body: NewsDecisionBody(scheduledAt: RiyadhTime.isoString(date),
                                              expectedUpdatedAt: expectedUpdatedAt, categoryId: categoryID))
    }

    /// The note is required (3…2000 characters); the server answers 400 otherwise.
    public func returnNewsToReporter(id: String, note: String) async throws -> StaffNewsActionResult {
        let trimmed = note.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 3 else { throw StaffAPIError.validation(message: "اكتب ملاحظتك للمراسل") }
        return try await send("POST", "/api/v1/staff/news/\(try pathID(id))/return",
                              body: OpinionNoteBody(note: String(trimmed.prefix(2000))))
    }

    public func editRequest(id: String) async throws -> StaffEditRequestDetail {
        try await send("GET", "/api/v1/staff/news/edit-requests/\(try pathID(id))")
    }

    /// Applies the chosen fields; `regenerate` refreshes the summary and SEO
    /// when the title or text changed (needs `articles.ai_generate`).
    public func approveEditRequest(id: String, fields: [StaffEditRequestField], updateLine: String? = nil,
                                   regenerate: Bool = false) async throws -> StaffEditRequestApproveResult {
        let line = updateLine?.trimmingCharacters(in: .whitespacesAndNewlines)
        return try await send("POST", "/api/v1/staff/news/edit-requests/\(try pathID(id))/approve",
                              body: EditRequestApproveBody(fields: fields.filter { $0 != .unknown }.map(\.rawValue),
                                                           updateLine: line?.isEmpty == false ? line : nil,
                                                           regenerate: regenerate))
    }

    public func rejectEditRequest(id: String, reason: String) async throws {
        let trimmed = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= 3 else { throw StaffAPIError.validation(message: "اكتب سبب الرفض ليصل للمراسل") }
        let _: Ack = try await send("POST", "/api/v1/staff/news/edit-requests/\(try pathID(id))/reject",
                                    body: EditRequestRejectBody(reason: String(trimmed.prefix(1000))))
    }

    // MARK: - Notifications (the bell)

    /// «التنبيهات», newest first. `category` nil = «الكل».
    public func notifications(category: StaffNotificationCategory? = nil, cursor: String? = nil,
                              limit: Int = 30) async throws -> StaffNotificationsPage {
        var query = [URLQueryItem(name: "category", value: category?.rawValue ?? "all"),
                     URLQueryItem(name: "limit", value: String(limit)),
                     Self.notificationsContract]
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send("GET", "/api/v1/staff/notifications", query: query)
    }

    /// The bell's number and the latest notification (the home line).
    public func notificationsUnread() async throws -> StaffNotificationsUnread {
        try await send("GET", "/api/v1/staff/notifications/unread", query: [Self.notificationsContract])
    }

    /// `v=2`: this build knows the «رسائل» tab, so the server may include it.
    static let notificationsContract = URLQueryItem(name: "v", value: "2")

    /// «تعليم الكل كمقروء».
    public func markNotificationsSeen() async throws {
        let _: Ack = try await send("POST", "/api/v1/staff/notifications/seen", body: EmptyBody())
    }

    /// «مسح الكل»: hides everything recorded so far from this member only, in
    /// one tab or (nil) in every tab they can see. Colleagues keep their rows.
    public func clearNotifications(category: StaffNotificationCategory? = nil) async throws {
        let _: Ack = try await send("POST", "/api/v1/staff/notifications/clear",
                                    body: ClearNotificationsBody(category: category?.rawValue ?? "all", v: 2))
    }

    /// «مسح» on one row: hides it from this member only.
    public func clearNotification(id: String) async throws {
        let _: Ack = try await send("DELETE", "/api/v1/staff/notifications/\(try pathID(id))")
    }

    /// Opening one notification marks only it.
    public func markNotificationRead(id: String) async throws {
        let _: Ack = try await send("POST", "/api/v1/staff/notifications/\(try pathID(id))/read", body: EmptyBody())
    }

    // MARK: - System (admins)

    /// «حالة النظام»: AI model health and monthly budgets. 403 without `canSystemHealth`.
    public func systemHealth() async throws -> StaffSystemHealth {
        try await send("GET", "/api/v1/staff/system/health")
    }

    /// «تنبيهات الإدارة», urgent first. 403 without `canAdminAlerts`.
    public func adminAlerts() async throws -> StaffAdminAlerts {
        try await send("GET", "/api/v1/staff/alerts")
    }

    public func alertPrefs() async throws -> StaffAlertPrefs {
        try await send("GET", "/api/v1/staff/me/alert-prefs")
    }

    /// Sends only the switches being changed; returns both as stored.
    public func updateAlertPrefs(_ update: StaffAlertPrefsUpdate) async throws -> StaffAlertPrefs {
        try await send("PUT", "/api/v1/staff/me/alert-prefs", body: update)
    }

    // MARK: - Bots network (agent studio, 2026-12-01)

    /// A chat turn runs up to five model calls plus tools on the server, so it
    /// may take well over the default 30 s.
    public static let botTurnTimeout: TimeInterval = 120

    /// «شبكة البوتات»: the studio's bots, the agents room and the task catalog. 403 without `canAgentStudio.view`.
    public func agentStudio() async throws -> StaffAgentStudioHome {
        try await send("GET", "/api/v1/staff/agent-studio")
    }

    public func botMessages(botID: String) async throws -> [StaffStudioMessage] {
        let page: StaffStudioMessages = try await send("GET", "/api/v1/staff/agent-studio/agents/\(try pathID(botID))/messages")
        return page.messages
    }

    /// Sends a message; the reply (and any «نفّذ» card) comes back in the whole conversation.
    public func sendBotMessage(botID: String, text: String) async throws -> [StaffStudioMessage] {
        let page: StaffStudioMessages = try await send("POST", "/api/v1/staff/agent-studio/agents/\(try pathID(botID))/messages",
                                                       body: StudioMessageBody(text: text), timeout: Self.botTurnTimeout)
        return page.messages
    }

    /// «شغّل الآن» for one of the bot's tasks.
    public func runBotTask(botID: String, capabilityKey: String) async throws -> [StaffStudioMessage] {
        let page: StaffStudioMessages = try await send("POST", "/api/v1/staff/agent-studio/agents/\(try pathID(botID))/run",
                                                       body: StudioRunBody(capabilityKey: capabilityKey), timeout: Self.botTurnTimeout)
        return page.messages
    }

    /// «نفّذ» (`confirm`) or «إلغاء» (`cancel`) on a pending action card.
    public func decideBotAction(botID: String, actionID: String, confirm: Bool) async throws -> [StaffStudioMessage] {
        let page: StaffStudioMessages = try await send(
            "POST", "/api/v1/staff/agent-studio/agents/\(try pathID(botID))/actions/\(try pathID(actionID))/decide",
            body: StudioDecideBody(decision: confirm ? "confirm" : "cancel"), timeout: Self.botTurnTimeout)
        return page.messages
    }

    /// Pause or resume a bot (`canAgentStudio.manage`).
    public func setBotPaused(botID: String, paused: Bool) async throws -> [StaffStudioMessage] {
        let page: StaffStudioMessages = try await send("PATCH", "/api/v1/staff/agent-studio/agents/\(try pathID(botID))/status",
                                                       body: StudioStatusBody(status: paused ? "paused" : "active"))
        return page.messages
    }

    /// What one agent of the room did today (publisher: news and who published them;
    /// translator: EN/UR items…). 403 when the agent belongs to a section the user cannot see.
    public func deskAgentToday(agentID: String) async throws -> StaffDeskAgentDetail {
        try await send("GET", "/api/v1/staff/agents/\(try pathID(agentID))/today")
    }

    // MARK: - Model balances (admins)

    /// «أرصدة النماذج», most urgent first. 403 without `canSystemHealth`.
    public func systemBalances() async throws -> StaffAIBalances {
        try await send("GET", "/api/v1/staff/system/balances")
    }

    /// One provider with its 30-day series and top-up history.
    public func systemBalance(provider: String) async throws -> StaffAIBalance {
        try await send("GET", "/api/v1/staff/system/balances/\(try balanceProvider(provider))")
    }

    /// «احفظ الرصيد»: a new top-up, the dashboard balance, or Gemini's budget.
    public func topUpBalance(provider: String, _ topup: StaffBalanceTopup) async throws -> StaffAIBalance {
        try await send("POST", "/api/v1/staff/system/balances/\(try balanceProvider(provider))/topup", body: topup)
    }

    /// «حدود التنبيه»: the low threshold (critical is a quarter of it).
    public func updateBalanceThreshold(provider: String, threshold: Double) async throws -> StaffAIBalance {
        try await send("PUT", "/api/v1/staff/system/balances/\(try balanceProvider(provider))/threshold",
                       body: StaffBalanceThresholdUpdate(threshold: threshold))
    }

    private func balanceProvider(_ provider: String) throws -> String {
        guard DeskBalanceCopy.isKnownProvider(provider) else { throw StaffAPIError.notFound(message: nil) }
        return provider
    }

    // MARK: - Push

    public func registerPushToken(_ token: String, deviceName: String?, osVersion: String?) async throws {
        let body = PushTokenBody(token: token,
                                 deviceName: deviceName,
                                 osVersion: osVersion,
                                 appVersion: configuration.appVersion,
                                 locale: Locale.current.language.languageCode?.identifier ?? "ar",
                                 timezone: TimeZone.current.identifier,
                                 bundleId: configuration.bundleID,
                                 installationId: configuration.installationID)
        let _: Ack = try await send("POST", "/api/v1/members/push-token", body: body)
    }

    public func unregisterPushToken(_ token: String) async throws {
        let _: Ack = try await send("DELETE", "/api/v1/members/push-token", body: TokenOnlyBody(token: token))
    }

    // MARK: - Transport

    func makeRequest(_ method: String, _ path: String, query: [URLQueryItem] = [], body: Data? = nil,
                     authorized: Bool = true, timeout: TimeInterval = 30) throws -> URLRequest {
        guard var components = URLComponents(url: configuration.baseURL.appendingPathComponent(path),
                                             resolvingAgainstBaseURL: false) else {
            throw StaffAPIError.validation(message: nil)
        }
        if !query.isEmpty { components.queryItems = query }
        guard let url = components.url else { throw StaffAPIError.validation(message: nil) }

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.cachePolicy = .reloadIgnoringLocalCacheData
        request.timeoutInterval = timeout
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(configuration.installationID, forHTTPHeaderField: "X-Installation-Id")
        if let body {
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        if authorized {
            guard let session = sessionStore.load(), !session.isExpired() else {
                sessionStore.clear()
                throw StaffAPIError.unauthorized(message: nil)
            }
            request.setValue("Bearer \(session.token)", forHTTPHeaderField: "Authorization")
        }
        return request
    }

    func send<Response: Decodable>(_ method: String, _ path: String, query: [URLQueryItem] = [],
                                           authorized: Bool = true) async throws -> Response {
        try await perform(makeRequest(method, path, query: query, authorized: authorized), authorized: authorized)
    }

    func send<Response: Decodable, Body: Encodable>(_ method: String, _ path: String, body: Body,
                                                             authorized: Bool = true,
                                                             timeout: TimeInterval = 30) async throws -> Response {
        let data = try StaffJSON.makeEncoder().encode(body)
        return try await perform(makeRequest(method, path, body: data, authorized: authorized, timeout: timeout),
                                 authorized: authorized)
    }

    private func perform<Response: Decodable>(_ request: URLRequest, authorized: Bool) async throws -> Response {
        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await transport.send(request)
        } catch {
            throw StaffAPIError.network(message: error.localizedDescription)
        }
        guard let http = response as? HTTPURLResponse else {
            throw StaffAPIError.network(message: "no HTTP response")
        }
        guard (200..<300).contains(http.statusCode) else {
            let error = StaffAPIError.from(status: http.statusCode, data: data)
            if authorized, error.requiresSignIn { sessionStore.clear() }
            throw error
        }
        do {
            return try StaffJSON.makeDecoder().decode(Response.self, from: data)
        } catch {
            throw StaffAPIError.decoding(message: String(describing: error))
        }
    }

    /// Ids come from push payloads and URLs; anything outside the id alphabet
    /// is refused before it reaches a request path.
    func pathID(_ id: String) throws -> String {
        guard DeskDeepLink.isValidID(id) else { throw StaffAPIError.notFound(message: nil) }
        return id
    }

    private var deviceInfo: DeviceInfo {
        DeviceInfo(platform: "ios", app: configuration.bundleID, appVersion: configuration.appVersion,
                   installationId: configuration.installationID)
    }
}

// MARK: - Request bodies

struct EmptyBody: Encodable {}

private struct ClearNotificationsBody: Encodable {
    var category: String
    var v: Int
}
private struct Ack: Decodable {}

private struct DeviceInfo: Encodable {
    var platform: String
    var app: String
    var appVersion: String?
    var installationId: String
}

private struct LoginBody: Encodable {
    var email: String?
    var phone: String?
    var password: String
    var deviceInfo: DeviceInfo
}

private struct VerifyBody: Encodable {
    var challengeToken: String
    var token: String?
    var backupCode: String?
    var deviceInfo: DeviceInfo
}

private struct ReplyBody: Encodable {
    var message: String
    var parentMessageId: String?
}

private struct StatusBody: Encodable {
    var status: StaffTicketStatus
}

private struct ScheduleBody: Encodable {
    var scheduledAt: String
}

private struct OpinionFixedSlotBody: Encodable {
    var mode = "fixed_slot"
}

private struct OpinionTitleBody: Encodable {
    var title: String
    var expectedTitle: String?
}

private struct OpinionNoteBody: Encodable {
    var note: String
}

private struct RejectBody: Encodable {
    var reason: String?
}

private struct PushTokenBody: Encodable {
    var token: String
    var provider = "apns"
    var platform = "ios"
    var deviceName: String?
    var osVersion: String?
    var appVersion: String?
    var locale: String
    var timezone: String
    var bundleId: String
    var installationId: String
}

private struct TokenOnlyBody: Encodable {
    var token: String
}

private struct NewsDecisionBody: Encodable {
    var scheduledAt: String?
    var expectedUpdatedAt: String?
    var categoryId: String?
}

private struct EditRequestApproveBody: Encodable {
    var fields: [String]
    var updateLine: String?
    var regenerate: Bool
}

private struct EditRequestRejectBody: Encodable {
    var reason: String
}
