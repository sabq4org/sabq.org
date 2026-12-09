import XCTest
@testable import SabqDeskKit

/// «شبكة البوتات» (2026-12-01): decoding of /api/v1/staff/agent-studio and the
/// capability that moves the network to the first tab.
final class AgentStudioTests: XCTestCase {
    private let decoder = StaffJSON.makeDecoder()

    func testHomeDecodesStudioRoomAndCatalog() throws {
        let json = """
        {
          "capabilities": {"view": true, "chat": true, "manage": false},
          "studio": {
            "ready": true, "paused": false, "costTodayUsd": 0.42, "costMonthUsd": 6.1,
            "counts": {"running": 1, "waiting": 2, "error": 0, "paused": 1},
            "agents": [{
              "id": "11111111-2222-3333-4444-555555555555", "slug": "drafts", "name": "مراقب المسودات",
              "avatarKey": "sprout", "roleDescription": "يتابع المواد", "modelId": "claude-haiku-5-5",
              "status": "active", "state": "waiting", "stateDetail": "4 مواد تنتظر",
              "lastMessage": null, "lastActivityAt": "2026-12-01T07:02:00.000Z", "nextRunAt": null,
              "costTodayUsd": 0.08, "costMonthUsd": 1.2, "monthlyBudgetUsd": 5, "dailyRunLimit": 100,
              "usedToday": 3, "pausedReason": null, "consecutiveFailures": 0,
              "assignments": [{"capabilityKey": "drafts_review", "schedule": "h3", "isEnabled": true, "nextRunAt": null, "lastRunAt": null}]
            }, {
              "id": "b2", "name": "بوت جديد", "state": "something_new", "status": "paused"
            }]
          },
          "room": {"generatedAt": "2026-12-01T10:00:00.000Z", "agents": [
            {"id": "tweets", "name": "بوت التغريدات", "mascot": "cloud", "role": "يقترح", "state": "working", "now": "يكتب", "today": 4, "lastAt": null}
          ]},
          "catalog": [{"key": "drafts_review", "labelAr": "المسودات والمراجعة", "sampleQuestionAr": "وش أقدم مادة؟"}],
          "models": [{"modelId": "claude-haiku-5-5", "label": "Claude Haiku 5.5"}]
        }
        """
        let home = try decoder.decode(StaffAgentStudioHome.self, from: Data(json.utf8))
        XCTAssertEqual(home.capabilities, .init(view: true, chat: true, manage: false))
        XCTAssertEqual(home.studio.counts.waiting, 2)
        XCTAssertEqual(home.studio.agents.count, 2)
        let bot = home.studio.agents[0]
        XCTAssertEqual(bot.state, .waiting)
        XCTAssertEqual(bot.enabledTasks.first?.scheduleLabel, "كل 3 ساعات")
        XCTAssertEqual(home.capability("drafts_review")?.sampleQuestionAr, "وش أقدم مادة؟")
        XCTAssertEqual(home.modelLabel("claude-haiku-5-5"), "Claude Haiku 5.5")
        // Unknown state reads as idle; a sparse row still decodes.
        XCTAssertEqual(home.studio.agents[1].state, .idle)
        XCTAssertTrue(home.studio.agents[1].isPaused)
        XCTAssertEqual(home.room?.agents.first?.botState, .running)
    }

    func testAgentDetailDecodesRowsGroupsAndFilters() throws {
        let json = """
        {"id": "publisher", "name": "بوت النشر", "mascot": "drop", "role": "ينشر", "generatedAt": "2026-12-01T11:00:00.000Z",
         "summary": "3 أخبار نُشرت اليوم · من محررَين", "groupStyle": "chips",
         "groups": [{"key": "علي الحازمي", "label": "علي الحازمي", "count": 2}, {"key": "فايز", "label": "فايز", "count": 1}],
         "items": [
           {"id": "a1", "title": "أمير الرياض يدشن", "subtitle": "محليات", "person": "علي الحازمي", "at": "2026-12-01T10:58:00.000Z",
            "tag": null, "group": "علي الحازمي", "url": "https://sabq.org/article/riyadh"},
           {"id": "a2", "title": "الهلال يتأهل", "subtitle": null, "person": "علي الحازمي", "at": "2026-12-01T09:00:00Z",
            "tag": {"label": "نُشرت", "tone": "ok"}, "group": "علي الحازمي", "url": "javascript:alert(1)"},
           {"id": "a3", "title": "طقس", "person": "فايز", "group": "فايز"}
         ], "truncated": false}
        """
        let detail = try decoder.decode(StaffDeskAgentDetail.self, from: Data(json.utf8))
        XCTAssertEqual(detail.summary, "3 أخبار نُشرت اليوم · من محررَين")
        XCTAssertEqual(detail.groupStyle, "chips")
        XCTAssertEqual(detail.groups.map(\.count), [2, 1])
        XCTAssertEqual(detail.items.count, 3)
        XCTAssertEqual(detail.items(in: nil).count, 3)
        XCTAssertEqual(detail.items(in: "فايز").map(\.id), ["a3"])
        XCTAssertNotNil(detail.items[0].at)
        XCTAssertEqual(detail.items[0].publicURL?.host, "sabq.org")
        // Only https pages open from the sheet.
        XCTAssertNil(detail.items[1].publicURL)
        XCTAssertEqual(detail.items[1].tag, .init(label: "نُشرت", tone: "ok"))
        XCTAssertNil(detail.items[2].at)
    }

    func testAgentDetailDecodesV2StatsMetaDotAndSection() throws {
        let json = """
        {"id": "duty", "name": "عين المناوبة", "groupStyle": null, "groups": [],
         "stats": [{"value": "4", "label": "تنبيهات", "tone": null}, {"value": "1", "label": "تعذّر إرساله", "tone": "bad"}],
         "items": [
           {"id": "d1", "title": "بدأ العمل", "meta": "بدأ 13:51", "metaTone": null, "dot": "green", "section": "اليوم"},
           {"id": "d2", "title": "ملخص", "person": "أ", "subtitle": "نشر 9", "metaTone": "bad", "dot": "red"},
           {"id": "d3", "title": "قديم", "person": "ب", "subtitle": "تفاصيل"}
         ], "truncated": false}
        """
        let detail = try decoder.decode(StaffDeskAgentDetail.self, from: Data(json.utf8))
        XCTAssertEqual(detail.stats.map(\.value), ["4", "1"])
        XCTAssertEqual(detail.stats[1].tone, "bad")
        XCTAssertEqual(detail.items[0].metaLine, "بدأ 13:51")
        XCTAssertEqual(detail.items[0].dot, "green")
        XCTAssertEqual(detail.items[0].section, "اليوم")
        // Older servers: no meta, so «الشخص · التفاصيل»; default dot blue.
        XCTAssertEqual(detail.items[1].metaLine, "أ · نشر 9")
        XCTAssertEqual(detail.items[1].metaTone, "bad")
        XCTAssertEqual(detail.items[2].dot, "blue")
        XCTAssertNil(detail.items[2].section)
        // A response without stats still decodes.
        let old = try decoder.decode(StaffDeskAgentDetail.self, from: Data(#"{"id": "publisher", "items": []}"#.utf8))
        XCTAssertTrue(old.stats.isEmpty)
    }

    func testRunDecodesMetricsCalloutAndNote() throws {
        let json = """
        {"title": "صحة الخادم", "summaryAr": "جيد", "lines": [], "attention": false, "status": "succeeded", "meta": "بلا تكلفة",
         "metrics": [{"label": "الذاكرة", "value": "2104", "unit": "ميجا", "tone": "warn"}, {"label": "نُشرت", "value": "39"}],
         "callout": {"text": "أقدم تعليق منذ 320 يومًا", "tone": "warn"}, "note": "يعمل منذ ساعتين"}
        """
        let run = try decoder.decode(StaffStudioRun.self, from: Data(json.utf8))
        XCTAssertEqual(run.metrics.count, 2)
        XCTAssertEqual(run.metrics[0].tone, "warn")
        XCTAssertNil(run.metrics[1].unit)
        XCTAssertEqual(run.callout?.text, "أقدم تعليق منذ 320 يومًا")
        XCTAssertEqual(run.note, "يعمل منذ ساعتين")
        let old = try decoder.decode(StaffStudioRun.self, from: Data(#"{"title": "x", "callout": null}"#.utf8))
        XCTAssertTrue(old.metrics.isEmpty)
        XCTAssertNil(old.callout)
    }

    func testMessagesDecodeRunAndActionCards() throws {
        let json = """
        {"messages": [
          {"id": "m1", "authorType": "agent", "kind": "run", "content": "", "createdAt": "2026-12-01T09:00:00Z",
           "run": {"title": "المسودات", "summaryAr": "4 مواد", "lines": ["أ"], "attention": true, "status": "succeeded", "meta": "مجدول"},
           "action": null},
          {"id": "m2", "authorType": "agent", "kind": "action", "content": "", "createdAt": "2026-12-01T10:23:00Z", "run": null,
           "action": {"id": "a1", "key": "comment_reject", "status": "pending", "summaryAr": "رفض تعليق",
                      "details": [{"label": "السبب", "value": "إساءة"}], "resultAr": null, "errorAr": null, "link": null,
                      "expiresAt": "2026-12-01T10:38:00.000Z", "decidedAt": null, "canDecide": true}}
        ]}
        """
        let page = try decoder.decode(StaffStudioMessages.self, from: Data(json.utf8))
        XCTAssertEqual(page.messages.count, 2)
        XCTAssertEqual(page.messages[0].run?.attention, true)
        let action = try XCTUnwrap(page.messages[1].action)
        XCTAssertTrue(action.canDecide)
        XCTAssertEqual(action.details.first?.value, "إساءة")
        let now = try XCTUnwrap(StaffJSON.parseDate("2026-12-01T10:24:00Z"))
        XCTAssertEqual(action.minutesLeft(now: now), 14)
    }

    func testStudioViewMakesTheNetworkTheHome() throws {
        var caps = StaffCapabilities(canSocial: .init(view: true))
        XCTAssertFalse(caps.botsHome)
        XCTAssertFalse(caps.canSystemTab)
        caps.canAgentStudio = .init(view: true)
        XCTAssertTrue(caps.botsHome)
        XCTAssertTrue(caps.canSystemTab)
        // An older server without the key keeps everything off.
        let old = try decoder.decode(StaffCapabilities.self,
                                     from: Data(#"{"canTickets": false, "canSocial": {"view": true, "publish": false, "schedule": false, "reject": false}}"#.utf8))
        XCTAssertEqual(old.canAgentStudio, .init())
    }

    func testRunCardDayLabelSeparatesOldCards() {
        // 2025-12-01 20:05 Riyadh
        let now = Date(timeIntervalSince1970: 1_764_608_700)
        XCTAssertNil(RiyadhTime.dayLabel(now.addingTimeInterval(-2 * 3600), relativeTo: now))
        XCTAssertEqual(RiyadhTime.dayLabel(now.addingTimeInterval(-26 * 3600), relativeTo: now), "أمس")
        XCTAssertEqual(RiyadhTime.dayLabel(now.addingTimeInterval(-50 * 3600), relativeTo: now), "29/11")
    }
}
