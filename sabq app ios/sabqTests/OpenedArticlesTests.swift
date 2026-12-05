import XCTest
@testable import sabq

@MainActor
final class OpenedArticlesTests: XCTestCase {
    func testReadingStateSurvivesRelaunchAndRecognizesEditorialChanges() throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let store = OpenedArticlesStore(defaults: defaults)
        var original = try article(title: "الخبر الأول")
        original.editorialModifiedAt = Date(timeIntervalSince1970: 100)
        XCTAssertEqual(store.status(for: original), .unseen)
        store.record(original)
        let reopened = OpenedArticlesStore(defaults: defaults)
        XCTAssertEqual(reopened.status(for: original), .opened)

        var revised = original
        revised.editorialModifiedAt = Date(timeIntervalSince1970: 200)
        XCTAssertEqual(reopened.status(for: revised), .updated)
        reopened.record(revised)
        XCTAssertEqual(reopened.status(for: revised), .opened)

        let newHeadline = try article(title: "تطور جديد في الخبر")
        XCTAssertEqual(reopened.status(for: newHeadline), .updated)
        reopened.record(newHeadline)
        XCTAssertEqual(reopened.status(for: newHeadline), .opened)
        XCTAssertEqual(reopened.status(for: try article(id: "two", title: original.title)), .unseen)
    }

    private func article(id: String = "one", title: String) throws -> Article {
        let data = try JSONEncoder().encode(["id": id, "title": title, "slug": "news-" + id])
        return Article.from(try JSONDecoder().decode(APIArticle.self, from: data))
    }
}
