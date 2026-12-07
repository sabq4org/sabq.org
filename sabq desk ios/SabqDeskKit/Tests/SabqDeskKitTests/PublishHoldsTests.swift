import XCTest
@testable import SabqDeskKit

/// «بانتظار قرارك» (12-07): held drafts with a banned word.
final class PublishHoldsTests: XCTestCase {
    private let decoder = StaffJSON.makeDecoder()

    private static let board = #"""
    { "canApprove": true, "pending": [
      { "id": "h1", "articleId": "a1", "language": "ar", "articleTitle": "خبر عن الطقس", "words": ["كلمة", "أخرى"],
        "requestedStatus": "scheduled", "requestedScheduledAt": "2026-12-07T09:00:00.000Z", "actorLabel": "غير معروف",
        "actorName": null, "surface": "dashboard", "status": "pending", "createdAt": "2026-12-07T06:00:00.000Z" },
      { "id": "h2", "articleId": "a2", "articleTitle": "  ", "actorName": "محرر الصباح", "createdAt": "2026-12-07T06:10:00.000Z" }
    ] }
    """#

    private func makeClient(_ replies: [MockTransport.Reply]) -> (StaffAPIClient, MockTransport) {
        let transport = MockTransport(replies)
        let client = StaffAPIClient(configuration: .init(baseURL: URL(string: "https://api.example.test")!,
                                                         installationID: "install-1", appVersion: "1.0",
                                                         bundleID: "com.sabq.desk"),
                                    sessionStore: InMemorySessionStore(session: StaffSession(token: "t", expiresAt: nil, userId: "u1")),
                                    transport: transport)
        return (client, transport)
    }

    func testBoardDecodesAndHidesUnknownRequester() throws {
        let board = try decoder.decode(StaffPublishHoldsBoard.self, from: Self.board.data)
        XCTAssertTrue(board.canApprove)
        XCTAssertEqual(board.pending.map(\.id), ["h1", "h2"])
        XCTAssertNil(board.pending[0].requesterLine)
        XCTAssertEqual(board.pending[1].requesterLine, "محرر الصباح")
        XCTAssertEqual(board.pending[1].displayTitle, "خبر بلا عنوان")
        XCTAssertTrue(board.pending[1].words.isEmpty)
    }

    func testOlderServerPreviewHasNoHold() throws {
        let preview = try decoder.decode(StaffNewsPreview.self, from: #"""
        {"id":"a1","title":"خبر","status":"draft","content":"","albumImages":[],"isBreaking":false,
         "channel":"app","summaryReady":false,"seoReady":false}
        """#.data)
        XCTAssertNil(preview.publishHold)
    }

    func testPreviewCarriesHoldAndScheduleRule() throws {
        let preview = try decoder.decode(StaffNewsPreview.self, from: #"""
        {"id":"a1","title":"خبر","status":"draft","content":"","albumImages":[],"isBreaking":false,
         "channel":"app","summaryReady":false,"seoReady":false,
         "publishHold":{"id":"h1","words":["كلمة","أخرى"],"requestedScheduledAt":"2026-12-07T09:00:00.000Z",
                        "actorName":"محرر","createdAt":"2026-12-07T06:00:00.000Z","canApprove":true}}
        """#.data)
        let hold = try XCTUnwrap(preview.publishHold)
        XCTAssertTrue(hold.canApprove)
        XCTAssertEqual(hold.wordsLine, "ورد فيه «كلمة» و«أخرى»")
        let at = try XCTUnwrap(hold.requestedScheduledAt)
        XCTAssertTrue(hold.canApproveSchedule(now: at.addingTimeInterval(-60)))
        XCTAssertFalse(hold.canApproveSchedule(now: at.addingTimeInterval(60)))
    }

    func testReturnNoteJoinsReasonsAndText() {
        XCTAssertNil(StaffPublishHoldReturnReason.note(reasons: [], text: "  "))
        XCTAssertEqual(StaffPublishHoldReturnReason.note(reasons: [.rewordTerm], text: " غيّرها إلى كلمة أخرى "),
                       "غيّر المصطلح المحظور، غيّرها إلى كلمة أخرى")
    }

    func testRequestsHitTheRightPaths() async throws {
        let (client, transport) = makeClient([
            .init(status: 200, body: Self.board),
            .init(status: 200, body: #"{"hold":{"id":"h1"}}"#),
            .init(status: 200, body: #"{"hold":{"id":"h1"}}"#),
        ])
        let board = try await client.publishHolds()
        XCTAssertEqual(transport.lastRequest?.url?.path, "/api/v1/staff/holds")
        XCTAssertEqual(board.pending.count, 2)
        try await client.decidePublishHold(id: "h1", decision: .schedule)
        XCTAssertEqual(transport.lastRequest?.httpMethod, "POST")
        XCTAssertEqual(transport.lastRequest?.url?.path, "/api/v1/staff/holds/h1/decide")
        XCTAssertEqual(jsonObject(transport.lastRequest?.httpBody)["action"] as? String, "schedule")
        try await client.returnPublishHold(id: "h1", note: "غيّر المصطلح المحظور")
        XCTAssertEqual(transport.lastRequest?.url?.path, "/api/v1/staff/holds/h1/return")
        XCTAssertEqual(jsonObject(transport.lastRequest?.httpBody)["note"] as? String, "غيّر المصطلح المحظور")
    }
}
