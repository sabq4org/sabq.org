import Foundation

// «ناشرو سبق»: `/api/v1/staff/publishers/*` (docs/systems/editorial/STAFF_APP_API.md § الناشرون).
// Agency tweets reuse `socialPost(id:)` / `publishSocialPost(id:)` / `rejectSocialPost`.

extension StaffAPIClient {
    public func publishersHome() async throws -> StaffPublishersHome {
        try await send("GET", "/api/v1/staff/publishers/home")
    }

    public func publisherAgencies() async throws -> [StaffPublisherAgency] {
        let page: StaffPublisherAgenciesPage = try await send("GET", "/api/v1/staff/publishers/agencies")
        return page.agencies
    }

    public func publisherAgency(id: String) async throws -> StaffPublisherDetail {
        try await send("GET", "/api/v1/staff/publishers/agencies/\(try pathID(id))")
    }

    public func publisherArticle(id: String) async throws -> StaffPublisherArticleDetail {
        try await send("GET", "/api/v1/staff/publishers/articles/\(try pathID(id))")
    }

    public func publisherRequests(targetID: String? = nil) async throws -> StaffPublisherRequestsPage {
        var query: [URLQueryItem] = []
        if let targetID {
            query.append(URLQueryItem(name: "targetId", value: try pathID(targetID)))
        }
        return try await send("GET", "/api/v1/staff/publishers/requests", query: query)
    }

    /// «السجل»: decided requests and join applications, newest decision first.
    public func publisherRequestsHistory(targetID: String? = nil) async throws -> [StaffPublisherHistoryItem] {
        var query: [URLQueryItem] = []
        if let targetID {
            query.append(URLQueryItem(name: "targetId", value: try pathID(targetID)))
        }
        let page: StaffPublisherHistoryPage = try await send(
            "GET", "/api/v1/staff/publishers/requests/history", query: query)
        return page.items
    }

    /// تعميد مادة الوكالة ونشرها (يخصم من باقتها).
    @discardableResult
    public func approvePublisherArticle(id: String) async throws -> StaffPublisherActionResult {
        try await send("POST", "/api/v1/staff/publishers/articles/\(try pathID(id))/approve", body: EmptyBody())
    }

    /// إعادة المادة للوكالة بملاحظة (لا يخصم شيئًا).
    @discardableResult
    public func returnPublisherArticle(id: String, notes: String) async throws -> StaffPublisherActionResult {
        let text = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count >= 5 else { throw StaffAPIError.validation(message: "اكتب ملاحظة من ٥ أحرف على الأقل") }
        return try await send("POST", "/api/v1/staff/publishers/articles/\(try pathID(id))/return",
                              body: PublisherNotesBody(notes: text))
    }

    @discardableResult
    public func closePublisherRequest(id: String) async throws -> StaffPublisherActionResult {
        try await send("POST", "/api/v1/staff/publishers/requests/\(try pathID(id))/close", body: EmptyBody())
    }

    @discardableResult
    public func rejectPublisherRequest(id: String, note: String?) async throws -> StaffPublisherActionResult {
        let trimmed = note?.trimmingCharacters(in: .whitespacesAndNewlines)
        return try await send("POST", "/api/v1/staff/publishers/requests/\(try pathID(id))/reject",
                              body: PublisherNoteBody(note: (trimmed?.isEmpty ?? true) ? nil : trimmed))
    }

    @discardableResult
    public func sendPublisherOffer(requestID: String, offer: StaffPublisherOffer) async throws -> StaffPublisherActionResult {
        try await send("POST", "/api/v1/staff/publishers/requests/\(try pathID(requestID))/offer", body: offer)
    }

    @discardableResult
    public func activatePublisherRenewal(requestID: String) async throws -> StaffPublisherActionResult {
        try await send("POST", "/api/v1/staff/publishers/requests/\(try pathID(requestID))/activate", body: EmptyBody())
    }

    /// قبول وكالة جديدة: يُنشأ الحساب وتصل كلمة مرور مؤقتة إلى بريدها.
    @discardableResult
    public func approvePublisherApplication(id: String,
                                            settings: StaffPublisherApplicationApproval = .init()) async throws -> StaffPublisherActionResult {
        try await send("POST", "/api/v1/staff/publishers/applications/\(try pathID(id))/approve", body: settings)
    }

    @discardableResult
    public func rejectPublisherApplication(id: String, reason: String) async throws -> StaffPublisherActionResult {
        let text = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count >= 3 else { throw StaffAPIError.validation(message: "اكتب سبب الاعتذار") }
        return try await send("POST", "/api/v1/staff/publishers/applications/\(try pathID(id))/reject",
                              body: PublisherReasonBody(reason: text))
    }

    /// إعادة إرسال تعليمات الترحيب لوكالة قُبلت. لا يعيد إنشاء كلمة مرور ولا
    /// يقبل أي بيانات اعتماد من التطبيق؛ الخادم يعيد نتيجة الإجراء نفسها.
    @discardableResult
    public func retryPublisherApplicationInvite(id: String) async throws -> StaffPublisherActionResult {
        try await send("POST", "/api/v1/staff/publishers/applications/\(try pathID(id))/retry-invite",
                       body: EmptyBody())
    }

    /// مفاتيح إشعارات «ناشرو سبق» للعضو نفسه.
    public func publishersPushPrefs() async throws -> StaffPublishersPushPrefs {
        let page: PublishersPushPrefsPage = try await send("GET", "/api/v1/staff/publishers/prefs")
        return page.prefs
    }

    /// يحفظ المفاتيح كلها ويعيد ما حفظه الخادم.
    public func savePublishersPushPrefs(_ prefs: StaffPublishersPushPrefs) async throws -> StaffPublishersPushPrefs {
        let page: PublishersPushPrefsPage = try await send("PUT", "/api/v1/staff/publishers/prefs", body: prefs)
        return page.prefs
    }
}

// MARK: - Agency management + news archive (2026-12-07)

extension StaffAPIClient {
    /// «الأخبار»: every agency story, newest first, one page at a time.
    public func publisherNews(filter: StaffPublisherNewsFilter = .all, period: StaffPublisherNewsPeriod = .all,
                              publisherID: String? = nil, search: String? = nil, cursor: String? = nil,
                              limit: Int = 30) async throws -> StaffPublisherNewsPage {
        var query = [URLQueryItem(name: "status", value: filter.rawValue),
                     URLQueryItem(name: "period", value: period.rawValue),
                     URLQueryItem(name: "limit", value: String(limit))]
        if let publisherID { query.append(URLQueryItem(name: "publisherId", value: try pathID(publisherID))) }
        let text = search?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !text.isEmpty { query.append(URLQueryItem(name: "q", value: String(text.prefix(80)))) }
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send("GET", "/api/v1/staff/publishers/news", query: query)
    }

    public func publisherManage(id: String) async throws -> StaffPublisherManage {
        try await send("GET", "/api/v1/staff/publishers/agencies/\(try pathID(id))/manage")
    }

    /// Edit data, tweets mode, suspend or activate. Returns the fresh management view.
    public func updatePublisher(id: String, _ update: StaffPublisherUpdate) async throws -> (message: String?, manage: StaffPublisherManage) {
        guard !update.isEmpty else { throw StaffAPIError.validation(message: "لا توجد تغييرات") }
        let reply: ManageEnvelope = try await send("PATCH", "/api/v1/staff/publishers/agencies/\(try pathID(id))", body: update)
        return (reply.message, reply.manage)
    }

    @discardableResult
    public func addPublisherCredit(publisherID: String, _ credit: StaffPublisherNewCredit) async throws -> StaffPublisherManage.CreditPackage {
        let reply: CreditEnvelope = try await send("POST", "/api/v1/staff/publishers/agencies/\(try pathID(publisherID))/credits", body: credit)
        return reply.credit
    }

    /// New expiry day (YYYY-MM-DD).
    @discardableResult
    public func extendPublisherCredit(publisherID: String, creditID: String, expiryDate: String) async throws -> StaffPublisherManage.CreditPackage {
        let reply: CreditEnvelope = try await send(
            "PATCH", "/api/v1/staff/publishers/agencies/\(try pathID(publisherID))/credits/\(try pathID(creditID))",
            body: CreditPatchBody(expiryDate: expiryDate, isActive: nil))
        return reply.credit
    }

    @discardableResult
    public func disablePublisherCredit(publisherID: String, creditID: String) async throws -> StaffPublisherManage.CreditPackage {
        let reply: CreditEnvelope = try await send(
            "PATCH", "/api/v1/staff/publishers/agencies/\(try pathID(publisherID))/credits/\(try pathID(creditID))",
            body: CreditPatchBody(expiryDate: nil, isActive: false))
        return reply.credit
    }

    @discardableResult
    public func linkPublisherMember(publisherID: String, email: String) async throws -> StaffPublisherActionResult {
        try await send("POST", "/api/v1/staff/publishers/agencies/\(try pathID(publisherID))/members",
                       body: MemberLinkBody(email: email.trimmingCharacters(in: .whitespacesAndNewlines)))
    }

    @discardableResult
    public func createPublisherMember(publisherID: String, email: String, password: String,
                                      firstName: String, lastName: String) async throws -> StaffPublisherActionResult {
        try await send("POST", "/api/v1/staff/publishers/agencies/\(try pathID(publisherID))/members",
                       body: MemberCreateBody(email: email.trimmingCharacters(in: .whitespacesAndNewlines), password: password,
                                              firstName: firstName.trimmingCharacters(in: .whitespacesAndNewlines),
                                              lastName: lastName.trimmingCharacters(in: .whitespacesAndNewlines)))
    }

    @discardableResult
    public func removePublisherMember(publisherID: String, userID: String) async throws -> StaffPublisherActionResult {
        try await send("DELETE", "/api/v1/staff/publishers/agencies/\(try pathID(publisherID))/members/\(try pathID(userID))")
    }

    public func publisherEditorCandidates(publisherID: String, search: String) async throws -> [StaffPublisherEditorCandidate] {
        let page: CandidatesPage = try await send(
            "GET", "/api/v1/staff/publishers/agencies/\(try pathID(publisherID))/editor-candidates",
            query: [URLQueryItem(name: "q", value: String(search.prefix(80)))])
        return page.candidates
    }

    @discardableResult
    public func addPublisherEditor(publisherID: String, userID: String) async throws -> StaffPublisherActionResult {
        try await send("POST", "/api/v1/staff/publishers/agencies/\(try pathID(publisherID))/editors",
                       body: EditorGrantBody(userId: try pathID(userID)))
    }

    @discardableResult
    public func removePublisherEditor(publisherID: String, userID: String) async throws -> StaffPublisherActionResult {
        try await send("DELETE", "/api/v1/staff/publishers/agencies/\(try pathID(publisherID))/editors/\(try pathID(userID))")
    }
}

private struct PublishersPushPrefsPage: Decodable { var prefs: StaffPublishersPushPrefs }

private struct PublisherNotesBody: Encodable { var notes: String }
private struct PublisherNoteBody: Encodable { var note: String? }
private struct PublisherReasonBody: Encodable { var reason: String }
private struct ManageEnvelope: Decodable {
    var message: String?
    var manage: StaffPublisherManage
}
private struct CreditEnvelope: Decodable {
    var message: String?
    var credit: StaffPublisherManage.CreditPackage
}
private struct CreditPatchBody: Encodable {
    var expiryDate: String?
    var isActive: Bool?
}
private struct MemberLinkBody: Encodable {
    var mode = "link"
    var email: String
}
private struct MemberCreateBody: Encodable {
    var mode = "create"
    var email: String
    var password: String
    var firstName: String
    var lastName: String
}
private struct EditorGrantBody: Encodable { var userId: String }
private struct CandidatesPage: Decodable { var candidates: [StaffPublisherEditorCandidate] }
