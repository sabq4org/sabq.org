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

    public func publisherRequests() async throws -> StaffPublisherRequestsPage {
        try await send("GET", "/api/v1/staff/publishers/requests")
    }

    /// «السجل»: decided requests and join applications, newest decision first.
    public func publisherRequestsHistory() async throws -> [StaffPublisherHistoryItem] {
        let page: StaffPublisherHistoryPage = try await send("GET", "/api/v1/staff/publishers/requests/history")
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
    public func approvePublisherApplication(id: String) async throws -> StaffPublisherActionResult {
        try await send("POST", "/api/v1/staff/publishers/applications/\(try pathID(id))/approve",
                       body: PublisherApplicationApproveBody())
    }

    @discardableResult
    public func rejectPublisherApplication(id: String, reason: String) async throws -> StaffPublisherActionResult {
        let text = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        guard text.count >= 3 else { throw StaffAPIError.validation(message: "اكتب سبب الاعتذار") }
        return try await send("POST", "/api/v1/staff/publishers/applications/\(try pathID(id))/reject",
                              body: PublisherReasonBody(reason: text))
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

private struct PublishersPushPrefsPage: Decodable { var prefs: StaffPublishersPushPrefs }

private struct PublisherNotesBody: Encodable { var notes: String }
private struct PublisherNoteBody: Encodable { var note: String? }
private struct PublisherReasonBody: Encodable { var reason: String }
private struct PublisherApplicationApproveBody: Encodable {
    var autoPublish = false
    var isActive = true
}
