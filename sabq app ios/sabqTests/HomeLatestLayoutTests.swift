import XCTest
@testable import sabq

final class HomeLatestLayoutTests: XCTestCase {
    private func article(_ id: String) throws -> Article {
        let data = try JSONEncoder().encode(["id": id, "title": "خبر " + id, "slug": "news-" + id])
        return Article.from(try JSONDecoder().decode(APIArticle.self, from: data))
    }

    func testLeadSkipsReadStoriesAndKeepsOrder() throws {
        let list = try ["a", "b", "c", "d", "e"].map(article)
        let read: Set<String> = ["a", "c"]
        XCTAssertEqual(HomeLatestLayout.leadIDs(from: list, count: 3) { read.contains($0.id) }, ["b", "d", "e"])
    }

    func testLeadFillsWithReadWhenTooFewUnread() throws {
        let list = try ["a", "b", "c", "d"].map(article)
        let read: Set<String> = ["a", "b", "c"]
        XCTAssertEqual(HomeLatestLayout.leadIDs(from: list, count: 3) { read.contains($0.id) }, ["a", "b", "d"])
    }

    func testLeadNeverPullsStoriesBeyondWindow() throws {
        let list = try ["a", "b", "c", "d", "e", "f", "g", "h"].map(article)
        let read: Set<String> = ["a", "b", "c", "d", "e"]
        // نافذة 6: يصعد «f» فقط، ويُكمل بالمقروء الأحدث بدل «g» و«h» الأقدم.
        XCTAssertEqual(HomeLatestLayout.leadIDs(from: list, count: 3) { read.contains($0.id) }, ["a", "b", "f"])
    }

    func testDividersOnlyWhenPeriodChanges() {
        let cal = HomeLatestLayout.riyadhCalendar
        let now = cal.date(from: DateComponents(year: 2026, month: 12, day: 5, hour: 16))!
        let dates = [-0.5, -0.8, -2, -5, -20, -30].map { now.addingTimeInterval($0 * 3_600) }
        let labels = HomeLatestLayout.dividerLabels(for: dates, now: now, calendar: cal)
        XCTAssertEqual(labels, ["خلال الساعة الأخيرة", nil, "قبل ساعات", "في وقت سابق اليوم", "أمس", nil])
    }

    func testNoDividersForSinglePeriod() {
        let now = Date()
        let dates = [now.addingTimeInterval(-60), now.addingTimeInterval(-600)]
        XCTAssertEqual(HomeLatestLayout.dividerLabels(for: dates, now: now), [nil, nil])
    }
}
