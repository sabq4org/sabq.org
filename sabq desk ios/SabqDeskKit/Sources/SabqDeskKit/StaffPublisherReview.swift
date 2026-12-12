import Foundation

/// The read-only extras for an agency article review. The previous snapshot is
/// returned only when the server can prove that it predates the current copy.
public struct StaffPublisherReviewPrevious: Codable, Sendable, Equatable {
    public var title: String
    public var content: String
    public var at: Date

    public init(title: String, content: String, at: Date) {
        self.title = title
        self.content = content
        self.at = at
    }
}

public struct StaffPublisherReviewer: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String

    public init(id: String, name: String) {
        self.id = id
        self.name = name
    }
}

public struct StaffPublisherReview: Codable, Sendable, Equatable {
    public var previous: StaffPublisherReviewPrevious?
    public var reviewers: [StaffPublisherReviewer]

    public init(previous: StaffPublisherReviewPrevious? = nil,
                reviewers: [StaffPublisherReviewer] = []) {
        self.previous = previous
        self.reviewers = reviewers
    }
}

public extension StaffAPIClient {
    /// Additional review data for an agency article: a proven prior revision
    /// and the currently active reviewers. This is intentionally separate from
    /// `publisherArticle(id:)` so old article-detail consumers remain stable.
    func publisherArticleReview(id: String) async throws -> StaffPublisherReview {
        try await send("GET", "/api/v1/staff/publishers/articles/\(try pathID(id))/review")
    }

    /// Renews or clears this member's temporary presence on the article.
    /// The server returns the current reviewer list after either operation.
    func setPublisherArticlePresence(id: String, active: Bool) async throws -> [StaffPublisherReviewer] {
        let response: StaffPublisherPresenceResponse = try await send(
            "POST", "/api/v1/staff/publishers/articles/\(try pathID(id))/presence",
            body: StaffPublisherPresenceBody(active: active))
        return response.reviewers
    }
}

private struct StaffPublisherPresenceBody: Encodable {
    let active: Bool
}

private struct StaffPublisherPresenceResponse: Decodable {
    let reviewers: [StaffPublisherReviewer]
}
