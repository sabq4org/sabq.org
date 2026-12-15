import XCTest
@testable import SabqDeskKit

final class StaffPublisherInsightsTests: XCTestCase {
    private func makeClient(_ replies: [MockTransport.Reply]) -> (StaffAPIClient, MockTransport) {
        let transport = MockTransport(replies)
        let client = StaffAPIClient(
            configuration: .init(baseURL: URL(string: "https://api.example.test")!,
                                 installationID: "install-1", appVersion: "1.0"),
            sessionStore: InMemorySessionStore(session: StaffSession(token: "t", expiresAt: nil, userId: "u1")),
            transport: transport)
        return (client, transport)
    }

    private let response = #"""
    {
      "agency": { "id": "p1", "name": "مدار", "logoUrl": null, "isActive": true,
        "autoPublish": false, "health": "healthy", "suspendedUntil": null,
        "publishingWindow": { "endsAt": null, "isOpen": true, "source": "package" } },
      "period": { "timezone": "Asia/Riyadh", "now": "2026-12-12T10:00:00.000Z",
        "from": "2026-12-01T21:00:00.000Z", "to": "2026-12-12T10:00:00.000Z",
        "previousFrom": "2026-11-20T08:00:00.000Z", "previousTo": "2026-12-01T21:00:00.000Z",
        "comparableDays": 10, "partial": true },
      "publishing": {
        "current": { "published": 14, "views": 28420, "avgViews": 2030, "medianViews": 1900 },
        "previous": { "published": 11, "views": 22100, "avgViews": 2009, "medianViews": 1800 },
        "comparison": { "publishedDelta": 3, "publishedPct": 27.3, "viewsDelta": 6320, "viewsPct": 28.6 },
        "sample": { "currentArticles": 14, "previousArticles": 11, "confidence": "high" },
        "rework": { "returnedCount": 2, "totalSubmitted": 16, "rate": 0.125,
          "definition": "publisherStatus=needs_changes", "reasons": [
            { "code": "publisher_needs_changes", "label": "ملاحظات فريق سبق", "count": 2, "share": 1 }
          ], "confidence": "high" }
      },
      "credit": {
        "packages": [{ "id": "c1", "name": "باقة سنوية", "totalCredits": 50, "usedCredits": 33,
          "remainingCredits": 17, "isUnlimited": false, "startDate": "2026-03-02T00:00:00.000Z",
          "expiryDate": "2027-03-02T00:00:00.000Z", "status": "active" }],
        "consumption": { "usedInCurrentPackage": 33, "refundedInCurrentPackage": 0,
          "netUsed": 33, "avgPerDay": 0.34, "observedDays": 98, "confidence": "high" },
        "runway": { "status": "days", "estimatedDays": 50,
          "estimatedExhaustionAt": "2027-01-31T10:00:00.000Z", "method": "credit_used" },
        "renewal": { "due": false, "daysUntilExpiry": 80, "nextPackageStart": null,
          "request": null }
      },
      "activity": {
        "recentPublishes": [{ "id": "a1", "title": "خبر", "publishedAt": "2026-12-11T10:00:00.000Z", "views": 4200, "creditAction": "credit_used" }],
        "creditEvents": [{ "id": "l1", "actionType": "credit_used", "creditsChanged": -1, "creditsAfter": 17,
          "articleId": "a1", "createdAt": "2026-12-11T10:00:00.000Z", "notes": null }],
        "renewals": [{ "id": "r1", "status": "accepted", "createdAt": "2026-01-01T10:00:00.000Z", "handledAt": null,
          "offer": { "packageType": "limited" } }],
        "decisions": [{ "source": "article", "id": "e1", "kind": "approved", "status": "approved",
          "title": "خبر", "summary": null, "at": "2026-12-11T10:00:00.000Z" }],
        "inactivity": { "daysSinceLastPublish": 1, "daysSinceLastSubmission": 1, "isIdle": false, "idleAfterDays": 14 }
      },
      "recommendations": [{ "code": "monitor_runway", "priority": "medium", "title": "راقب الرصيد",
        "body": "تابع الاستهلاك", "evidence": ["33 خصمًا"] }],
      "generatedAt": "2026-12-12T10:00:00.000Z"
    }
    """#

    func testInsightsDecodeMonthlyReworkRunwayAndHistory() throws {
        let insights = try StaffJSON.makeDecoder().decode(StaffPublisherInsights.self, from: Data(response.utf8))
        XCTAssertEqual(insights.agency.name, "مدار")
        XCTAssertEqual(insights.publishing.current.published, 14)
        XCTAssertEqual(insights.publishing.rework.reasons.first?.label, "ملاحظات فريق سبق")
        XCTAssertEqual(insights.credit.runway.status, .days)
        XCTAssertEqual(insights.credit.runway.estimatedDays, 50)
        XCTAssertEqual(insights.activity.renewals.first?.offer, .object(["packageType": .string("limited")]))
        XCTAssertFalse(insights.isEmpty)
        XCTAssertFalse(insights.hasInsufficientData)
    }

    func testEmptyInsightsAreDistinctFromInsufficientSample() throws {
        let empty = response
            .replacingOccurrences(of: "\"published\": 14", with: "\"published\": 0")
            .replacingOccurrences(of: "\"views\": 28420", with: "\"views\": 0")
            .replacingOccurrences(of: "\"published\": 11", with: "\"published\": 0")
            .replacingOccurrences(of: "\"views\": 22100", with: "\"views\": 0")
        let decoded = try StaffJSON.makeDecoder().decode(StaffPublisherInsights.self, from: Data(empty.utf8))
        XCTAssertTrue(decoded.isEmpty == false, "A package and a history row still make this a non-empty file")
        XCTAssertFalse(decoded.hasInsufficientData)

        var insufficient = decoded
        insufficient.publishing.sample = .init(currentArticles: 0, previousArticles: 0, confidence: .insufficient)
        XCTAssertTrue(insufficient.hasInsufficientData)
    }

    func testClientUsesInsightsPathAndRejectsUnsafeID() async throws {
        let (client, transport) = makeClient([.init(status: 200, body: response)])
        _ = try await client.publisherAgencyInsights(id: "p1")
        XCTAssertEqual(transport.lastRequest?.url?.path, "/api/v1/staff/publishers/agencies/p1/insights")

        do {
            _ = try await client.publisherAgencyInsights(id: "../other")
            XCTFail("expected invalid id")
        } catch {
            XCTAssertEqual(error as? StaffAPIError, .notFound(message: nil))
        }
        XCTAssertEqual(transport.requests.count, 1)
    }
}
