import XCTest
@testable import SabqDeskKit

/// «ناشرو سبق»: decoding, request paths and the wait bands.
final class PublishersTests: XCTestCase {
    static let home = """
    {
      "summary": { "waiting": 3, "articles": 1, "tweets": 1, "requests": 0, "applications": 1,
                   "oldestWaitingSince": "2026-12-05T08:00:00.000Z" },
      "queue": [
        { "id": "application:ap1", "kind": "application", "entityId": "ap1", "publisherId": null,
          "agencyName": "لمسة", "title": "طلب انضمام وكالة جديدة", "detail": "المسؤول: سارة",
          "waitingSince": "2026-12-04T09:00:00.000Z", "impact": null },
        { "id": "article:a1", "kind": "article", "entityId": "a1", "publisherId": "p1",
          "agencyName": "مدار", "title": "خبر", "detail": null,
          "waitingSince": "2026-12-05T10:00:00Z", "impact": "يخصم خبرًا واحدًا · يبقى 31 من 50" },
        { "id": "future:x", "kind": "something_new", "entityId": "x", "agencyName": "أفق", "title": "؟",
          "waitingSince": "2026-12-05T11:00:00.000Z" }
      ],
      "attention": { "needsAttention": 2, "agencies": 5 }
    }
    """

    static let agencies = """
    { "agencies": [
      { "id": "p1", "agencyName": "مدار", "logoUrl": null, "isActive": true, "autoPublish": false,
        "health": "expiring_soon",
        "activeCredit": { "packageName": "50", "isUnlimited": false, "totalCredits": 50, "remainingCredits": 31,
                          "expiryDate": "2027-03-30T00:00:00.000Z" },
        "lastPackageExpiry": null, "publishingEndsAt": null, "publishedArticles": 19, "openRequests": 0,
        "lastActivityAt": "2026-12-05T10:00:00.000Z" },
      { "id": "p2", "agencyName": "صدى", "isActive": false, "autoPublish": false, "health": "brand_new_state",
        "activeCredit": null, "publishedArticles": 0, "openRequests": 0 }
    ] }
    """

    private func makeClient(_ replies: [MockTransport.Reply]) -> (StaffAPIClient, MockTransport) {
        let transport = MockTransport(replies)
        let client = StaffAPIClient(configuration: .init(baseURL: URL(string: "https://api.example.test")!,
                                                         installationID: "install-1", appVersion: "1.0",
                                                         bundleID: "com.sabq.publishers"),
                                    sessionStore: InMemorySessionStore(session: StaffSession(token: "t", expiresAt: nil, userId: "u1")),
                                    transport: transport)
        return (client, transport)
    }

    func testHomeDecodesAndToleratesUnknownKinds() throws {
        let home = try StaffJSON.makeDecoder().decode(StaffPublishersHome.self, from: Data(Self.home.utf8))
        XCTAssertEqual(home.summary.waiting, 3)
        XCTAssertEqual(home.queue.map(\.kind), [.application, .article, .unknown])
        XCTAssertEqual(home.queue[1].impact, "يخصم خبرًا واحدًا · يبقى 31 من 50")
        XCTAssertEqual(home.attention.needsAttention, 2)
        // A server before «حُسم اليوم» sends neither field.
        XCTAssertNil(home.decided)
        XCTAssertNil(home.summary.publishedToday)
    }

    func testHomeDecodesDecidedToday() throws {
        let json = """
        { "summary": { "waiting": 0, "articles": 0, "tweets": 0, "requests": 0, "applications": 0,
                       "oldestWaitingSince": null, "publishedToday": 1 },
          "queue": [],
          "decided": [
            { "id": "article:a1", "kind": "article", "entityId": "a1", "publisherId": "p1", "agencyName": "الأفق",
              "agencyLogoUrl": "https://media.sabq.org/logos/ofoq.png",
              "title": "خبر", "outcome": "published", "statusLabel": "نشرته الوكالة", "tone": "success",
              "at": "2026-12-06T18:42:00.000Z", "scheduledFor": null },
            { "id": "poll:x", "kind": "poll", "entityId": "x", "agencyName": "مدار",
              "title": "نوع جديد", "outcome": "something_new", "statusLabel": "؟", "tone": "violet",
              "at": "2026-12-06T18:00:00.000Z" }
          ],
          "attention": { "needsAttention": 0, "agencies": 5 } }
        """
        let home = try StaffJSON.makeDecoder().decode(StaffPublishersHome.self, from: Data(json.utf8))
        XCTAssertEqual(home.summary.publishedToday, 1)
        XCTAssertEqual(home.decided?.map(\.id), ["article:a1", "poll:x"])
        XCTAssertEqual(home.decided?.first?.statusLabel, "نشرته الوكالة")
        XCTAssertEqual(home.decided?.first?.agencyLogoUrl, "https://media.sabq.org/logos/ofoq.png")
        XCTAssertNil(home.decided?.last?.agencyLogoUrl)
        XCTAssertNil(home.decided?.last?.publisherId)
    }

    func testAgenciesDecodeWithCreditShare() async throws {
        let (client, transport) = makeClient([.init(status: 200, body: Self.agencies)])
        let agencies = try await client.publisherAgencies()
        XCTAssertEqual(transport.lastRequest?.url?.path, "/api/v1/staff/publishers/agencies")
        XCTAssertEqual(agencies.count, 2)
        XCTAssertEqual(agencies[0].health, .expiringSoon)
        XCTAssertEqual(agencies[0].activeCredit?.remainingShare ?? 0, 0.62, accuracy: 0.001)
        XCTAssertEqual(agencies[1].health, .unknown)
        XCTAssertNil(agencies[1].health.badge)
    }

    func testApproveAndReturnHitTheRightPaths() async throws {
        let (client, transport) = makeClient([.init(status: 200, body: #"{"message":"ok"}"#),
                                              .init(status: 200, body: #"{"message":"ok"}"#)])
        try await client.approvePublisherArticle(id: "a1")
        XCTAssertEqual(transport.lastRequest?.httpMethod, "POST")
        XCTAssertEqual(transport.lastRequest?.url?.path, "/api/v1/staff/publishers/articles/a1/approve")
        try await client.returnPublisherArticle(id: "a1", notes: "أضف مصدر الأرقام")
        XCTAssertEqual(transport.lastRequest?.url?.path, "/api/v1/staff/publishers/articles/a1/return")
        XCTAssertEqual(jsonObject(transport.lastRequest?.httpBody)["notes"] as? String, "أضف مصدر الأرقام")
    }

    func testReturnRefusesAShortNoteBeforeTheNetwork() async {
        let (client, transport) = makeClient([])
        do {
            try await client.returnPublisherArticle(id: "a1", notes: " ok ")
            XCTFail("expected validation error")
        } catch {
            XCTAssertEqual(error as? StaffAPIError, .validation(message: "اكتب ملاحظة من ٥ أحرف على الأقل"))
        }
        XCTAssertTrue(transport.requests.isEmpty)
    }

    func testBadIdsNeverReachAPath() async {
        let (client, transport) = makeClient([])
        do {
            _ = try await client.publisherArticle(id: "../x")
            XCTFail("expected not found")
        } catch {}
        XCTAssertTrue(transport.requests.isEmpty)
    }

    func testCapabilitiesDecodeWithAndWithoutPublishers() throws {
        let decoder = StaffJSON.makeDecoder()
        let old = try decoder.decode(StaffCapabilities.self,
                                     from: Data(#"{"canTickets":false,"canSocial":{"view":false,"publish":false,"schedule":false,"reject":false}}"#.utf8))
        XCTAssertEqual(old.canPublishers, .init())
        let new = try decoder.decode(StaffCapabilities.self,
                                     from: Data(#"{"canTickets":false,"canSocial":{"view":false,"publish":false,"schedule":false,"reject":false},"canPublishers":{"view":true,"decide":true}}"#.utf8))
        XCTAssertEqual(new.canPublishers, .init(view: true, decide: true))
    }

    func testOfferDropsCreditsForOpenPackages() {
        let offer = StaffPublisherOffer(packageType: .unlimited, totalCredits: 50, durationMonths: 12, startDate: nil,
                                        price: 1000, validUntil: Date(timeIntervalSince1970: 0), note: "  ")
        XCTAssertNil(offer.totalCredits)
        XCTAssertNil(offer.note)
        XCTAssertEqual(offer.validUntil, "1970-01-01T00:00:00.000Z")
    }

    func testWaitBands() {
        let now = Date(timeIntervalSince1970: 100_000)
        XCTAssertEqual(PublisherWait.text(since: now.addingTimeInterval(-40 * 60), now: now), "40m")
        XCTAssertEqual(PublisherWait.text(since: now.addingTimeInterval(-(5 * 3600 + 20 * 60)), now: now), "5h 20m")
        XCTAssertEqual(PublisherWait.level(since: now.addingTimeInterval(-3600), now: now), .calm)
        XCTAssertEqual(PublisherWait.level(since: now.addingTimeInterval(-13 * 3600), now: now), .warning)
        XCTAssertEqual(PublisherWait.level(since: now.addingTimeInterval(-30 * 3600), now: now), .late)
    }
}
