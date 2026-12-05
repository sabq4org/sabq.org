import XCTest

final class OpenedArticleVisitCheck: XCTestCase {
    @MainActor
    func testOpenedIndicatorAfterBackAndRelaunch() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-sabqHasCompletedOnboardingV2", "YES", "-AppleLanguages", "(ar)", "-AppleLocale", "ar_SA"]
        app.launch()
        let unopened = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'home.article.' AND NOT (label CONTAINS 'سبق فتحه')"))
        XCTAssertTrue(unopened.firstMatch.waitForExistence(timeout: 25))
        let first = unopened.firstMatch
        if !first.isHittable { app.swipeUp() }
        let id = first.identifier
        let secondID = unopened.allElementsBoundByIndex.map(\.identifier).first { $0 != id }
        first.tap()
        XCTAssertTrue(app.buttons["article.share"].waitForExistence(timeout: 6) || app.buttons["مشاركة المقال"].exists || app.buttons["حفظ المقال"].exists, "Article reader did not open")
        app.navigationBars.buttons.element(boundBy: 0).tap()
        let row = app.buttons[id]
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        XCTAssertTrue(row.label.contains("سبق فتحه"), "After return: " + row.label)
        if let secondID { XCTAssertFalse(app.buttons[secondID].label.contains("سبق فتحه")) }
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "opened-article-on-home"
        shot.lifetime = .keepAlways
        add(shot)
        app.terminate()
        app.launch()
        XCTAssertTrue(row.waitForExistence(timeout: 30))
        XCTAssertTrue(row.label.contains("سبق فتحه"), "After relaunch: " + row.label)
    }
}
