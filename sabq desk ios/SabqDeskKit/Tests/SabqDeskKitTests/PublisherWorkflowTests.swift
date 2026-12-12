import XCTest
@testable import SabqDeskKit

final class PublisherWorkflowTests: XCTestCase {
    func testDestinationUsesSpecificRequestAndSafeFallbacks() {
        XCTAssertEqual(PublisherDestination(kind: "application", entityID: "ap-1"), .application("ap-1"))
        XCTAssertEqual(PublisherDestination(kind: "renewal_accepted", entityID: "rq2"), .request("rq2"))
        XCTAssertEqual(PublisherDestination(kind: "published", entityID: nil, articleID: "a2"), .article("a2"))
        XCTAssertEqual(PublisherDestination(kind: "tweet", entityID: "t1"), .tweet("t1"))
        XCTAssertEqual(PublisherDestination(kind: "request", entityID: "a/b"), .request(nil))
        XCTAssertEqual(PublisherDestination(kind: "summary", entityID: nil), .today)
    }

    func testBriefUsesRiyadhTimeAndOverdueOutranksRenewal() throws {
        let date = try XCTUnwrap(ISO8601DateFormatter().date(from: "2026-12-12T08:59:00Z"))
        XCTAssertEqual(PublisherBrief.greeting(at: date), "صباح الخير")
        XCTAssertEqual(PublisherBrief.greeting(at: date.addingTimeInterval(60)), "طاب يومك")
        XCTAssertEqual(PublisherBrief.greeting(at: date.addingTimeInterval(7 * 3600)), "مساء الخير")
        var home = StaffPublishersHome()
        XCTAssertEqual(PublisherBrief.priority(home, now: date), .clear)
        home.attention.needsAttention = 1
        XCTAssertEqual(PublisherBrief.priority(home, now: date), .agencies)
        home.summary.waiting = 1
        XCTAssertEqual(PublisherBrief.priority(home, now: date), .queue)
        home.queue = [.init(id: "renewal_accepted:r", kind: .renewalAccepted, entityId: "r",
                            agencyName: "مدار", title: "طلب", waitingSince: date)]
        XCTAssertEqual(PublisherBrief.priority(home, now: date), .renewal)
        home.summary.oldestWaitingSince = date.addingTimeInterval(-86400)
        XCTAssertEqual(PublisherBrief.priority(home, now: date), .overdue)
    }

    func testPreferencesCompatibleWithOldServerAndPersistMutes() throws {
        let original = Data(#"{"published":false,"pending":true,"tweets":false,"requests":true}"#.utf8)
        var prefs = try JSONDecoder().decode(StaffPublishersPushPrefs.self, from: original)
        XCTAssertFalse(prefs.published)
        XCTAssertEqual(prefs.mutedAgencyIds, [])
        XCTAssertFalse(prefs.dailyDigest)
        prefs.mutedAgencyIds = ["p2"]
        prefs.dailyDigest = true
        XCTAssertEqual(try JSONDecoder().decode(StaffPublishersPushPrefs.self, from: JSONEncoder().encode(prefs)), prefs)
    }

    func testPagingTargetHistoryAndRetryContract() async throws {
        let transport = MockTransport([
            .init(status: 200, body: #"{"items":[],"total":114,"nextCursor":"p2"}"#),
            .init(status: 200, body: #"{"requests":[],"applications":[]}"#),
            .init(status: 200, body: #"{"items":[]}"#),
            .init(status: 200, body: #"{"message":"أرسلت","mailSent":true}"#)
        ])
        let client = StaffAPIClient(configuration: .init(baseURL: URL(string: "https://example.test")!, installationID: "test"),
                                    sessionStore: InMemorySessionStore(session: .init(token: "test", expiresAt: nil, userId: "u")),
                                    transport: transport)
        let page = try await client.publisherQueue(cursor: "p1")
        XCTAssertEqual(page.nextCursor, "p2")
        XCTAssertTrue(transport.lastRequest?.url?.query?.contains("cursor=p1") == true)
        _ = try await client.publisherRequests(targetID: "ap1")
        XCTAssertEqual(transport.lastRequest?.url?.query, "targetId=ap1")
        _ = try await client.publisherRequestsHistory(targetID: "ap1")
        XCTAssertEqual(transport.lastRequest?.url?.query, "targetId=ap1")
        let result = try await client.retryPublisherApplicationInvite(id: "ap1")
        XCTAssertEqual(transport.lastRequest?.url?.path, "/api/v1/staff/publishers/applications/ap1/retry-invite")
        XCTAssertEqual(transport.lastRequest?.httpMethod, "POST")
        XCTAssertEqual(result.mailSent, true)
    }
}
