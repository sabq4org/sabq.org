import XCTest
@testable import SabqDeskKit

final class PublisherReviewTests: XCTestCase {
    private func makeClient(_ replies: [MockTransport.Reply]) -> (StaffAPIClient, MockTransport) {
        let transport = MockTransport(replies)
        let client = StaffAPIClient(
            configuration: .init(
                baseURL: URL(string: "https://api.example.test")!,
                installationID: "install-1",
                appVersion: "1.0",
                bundleID: "com.sabq.publishers"),
            sessionStore: InMemorySessionStore(session: StaffSession(token: "t", expiresAt: nil, userId: "u1")),
            transport: transport)
        return (client, transport)
    }

    func testReviewDecodesPreviousRevisionAndReviewers() async throws {
        let body = #"""
        {
          "previous": { "title": "العنوان السابق", "content": "<p>المتن السابق</p>", "at": "2026-12-12T08:00:00.000Z" },
          "reviewers": [{ "id": "u2", "name": "نورة العتيبي" }]
        }
        """#
        let (client, transport) = makeClient([.init(status: 200, body: body)])

        let review = try await client.publisherArticleReview(id: "article-1")

        XCTAssertEqual(transport.lastRequest?.httpMethod, "GET")
        XCTAssertEqual(transport.lastRequest?.url?.path, "/api/v1/staff/publishers/articles/article-1/review")
        XCTAssertEqual(review.previous?.title, "العنوان السابق")
        XCTAssertEqual(review.previous?.content, "<p>المتن السابق</p>")
        XCTAssertEqual(review.reviewers, [StaffPublisherReviewer(id: "u2", name: "نورة العتيبي")])
    }

    func testPresenceUsesBooleanBodyAndReturnsReviewers() async throws {
        let (client, transport) = makeClient([
            .init(status: 200, body: #"{"reviewers":[{"id":"u2","name":"نورة العتيبي"}]}"#),
            .init(status: 200, body: #"{"reviewers":[]}"#)
        ])

        let active = try await client.setPublisherArticlePresence(id: "article-1", active: true)
        XCTAssertEqual(transport.lastRequest?.httpMethod, "POST")
        XCTAssertEqual(transport.lastRequest?.url?.path, "/api/v1/staff/publishers/articles/article-1/presence")
        XCTAssertEqual(jsonObject(transport.lastRequest?.httpBody)["active"] as? Bool, true)
        XCTAssertEqual(active.first?.name, "نورة العتيبي")

        _ = try await client.setPublisherArticlePresence(id: "article-1", active: false)
        XCTAssertEqual(jsonObject(transport.lastRequest?.httpBody)["active"] as? Bool, false)
    }

    func testReviewAndPresenceRejectUnsafeIDsBeforeNetwork() async {
        let (client, transport) = makeClient([])

        do {
            _ = try await client.publisherArticleReview(id: "../article")
            XCTFail("expected invalid id")
        } catch {}
        do {
            _ = try await client.setPublisherArticlePresence(id: "article?id=1", active: true)
            XCTFail("expected invalid id")
        } catch {}

        XCTAssertTrue(transport.requests.isEmpty)
    }
}
