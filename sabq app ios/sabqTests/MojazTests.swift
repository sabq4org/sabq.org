import Foundation
import Testing
@testable import sabq

@MainActor
struct MojazTests {
    private func day(_ value: String) -> Date { SabqFormatters.parseISO8601("\(value)T09:00:00Z")! }

    @Test func streakCountsConsecutiveDaysAcrossMonths() {
        let days = [20261129, 20261130, 20261201, 20261202]
        #expect(MojazBriefStore.streak(in: days, today: day("2026-12-02")) == 4)
    }

    @Test func streakSurvivesUntilTodayEnds() {
        #expect(MojazBriefStore.streak(in: [20261220, 20261221], today: day("2026-12-22")) == 2)
        #expect(MojazBriefStore.streak(in: [20261219, 20261220], today: day("2026-12-22")) == 0)
        #expect(MojazBriefStore.streak(in: [], today: day("2026-12-22")) == 0)
    }

    @Test func arabicCounts() {
        #expect(MojazCopy.news(1) == "خبر واحد")
        #expect(MojazCopy.news(2) == "خبران")
        #expect(MojazCopy.news(5) == "5 أخبار")
        #expect(MojazCopy.reads(11) == "11 قراءة")
        #expect(MojazCopy.points(103) == "103 نقاط")
        #expect(MojazCopy.points(100) == "100 نقطة")
        #expect(MojazCopy.briefMeta(count: 5, seconds: 130) == "5 أخبار في دقيقتين")
        #expect(MojazCopy.streakUnit(6) == "أيام متتالية")
        #expect(MojazCopy.streakUnit(12) == "يومًا متتاليًا")
    }

    @Test func questionWordsAreRemovedOnlyFromQuestions() {
        #expect(MojazSearchView.searchTerms(from: "ما آخر أخبار الهلال؟") == "الهلال")
        #expect(MojazSearchView.searchTerms(from: "أخبار الهلال") == "أخبار الهلال")
        #expect(MojazSearchView.searchTerms(from: "ماذا؟") == "ماذا")
    }
}
