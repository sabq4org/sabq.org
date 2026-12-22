import SwiftUI
import UIKit

// MARK: - الموجز

/// يقرأ مجموعة أخبار متتابعة عبر المشغّل المشترك، ويحفظ أيام إتمام الموجز.
///
/// الصوت هو الملخص الصوتي القائم لكل خبر (`/summary-audio`)، فلا توليد جديد:
/// الخادم يخزّن المقطع مرة لكل خبر.
@Observable
final class MojazBriefStore {
    static let shared = MojazBriefStore()

    private(set) var items: [Article] = []
    private(set) var index = 0
    private(set) var isActive = false
    private(set) var isFinished = false
    /// كل الأخبار تعذّر تشغيلها: يُعرض اعتذار وزر إعادة.
    private(set) var didFail = false
    var isExpanded = false

    private(set) var guestStreak = 0

    /// خبر واحد شُغّل من صفحته: لا يُحسب إتمامًا للموجز ولا يفتح شاشة النهاية.
    @ObservationIgnored private var isSingle = false
    @ObservationIgnored private var playedKeys: Set<String> = []
    private var spokenTexts: [String: String] = [:]
    @ObservationIgnored private let finishedDaysName = "mojaz_finished_days"
    @ObservationIgnored private var player: SabqAudioPlayer { .shared }
    @ObservationIgnored private var gapTask: UIBackgroundTaskIdentifier = .invalid

    private init() {
        guestStreak = Self.streak(in: storedDays())
        player.onItemFinished = { [weak self] key in self?.advance(after: key, failed: false) }
        player.onItemFailed = { [weak self] key in self?.advance(after: key, failed: true) }
    }

    var current: Article? { items.indices.contains(index) ? items[index] : nil }

    var isPlaying: Bool {
        guard let current else { return false }
        return player.isPlaying(key: Self.key(for: current))
    }

    var isPreparing: Bool {
        guard let current else { return false }
        return player.preparingKey == Self.key(for: current)
    }

    /// ما أُنجز من الخبر الحالي (0…1).
    var progress: Double {
        guard let current, player.currentKey == Self.key(for: current), player.currentDuration > 0 else { return 0 }
        return min(1, player.currentTime / player.currentDuration)
    }

    static func key(for article: Article) -> String { "mojaz:\(article.slug ?? article.id)" }

    /// ما يقرؤه الخادم حرفيًا: الملخص الذكي، وإلا المقدمة.
    static func spokenText(of article: Article) -> String {
        let summary = article.aiSummary.trimmingCharacters(in: .whitespacesAndNewlines)
        return summary.isEmpty ? article.excerpt.trimmingCharacters(in: .whitespacesAndNewlines) : summary
    }

    func text(for article: Article) -> String {
        spokenTexts[article.id] ?? Self.spokenText(of: article)
    }

    static func canPlay(_ article: Article) -> Bool {
        article.slug?.isEmpty == false && !spokenText(of: article).isEmpty
    }

    /// تقدير مدة القراءة من عدد الكلمات (سرعة النشرة ≈ 2.4 كلمة في الثانية).
    /// 0.75 ثانية للكلمة: قياس على صوت الملخصات الفعلي (53 كلمة في نحو 40 ثانية).
    static func estimatedSeconds(_ articles: [Article]) -> Double {
        articles.reduce(0) { $0 + Double(spokenText(of: $1).split(separator: " ").count) * 0.75 }
    }

    // MARK: التحكم

    func start(_ articles: [Article], at start: Int = 0, single: Bool = false) {
        let playable = articles.filter(Self.canPlay)
        guard !playable.isEmpty else { return }
        let wanted = articles.indices.contains(start) ? articles[start].id : nil
        items = playable
        index = playable.firstIndex { $0.id == wanted } ?? 0
        isSingle = single
        playedKeys = []
        isActive = true
        isFinished = false
        didFail = false
        isExpanded = true
        playCurrent()
    }

    func toggle() {
        guard let current else { return }
        if isFinished || didFail {
            start(items, single: isSingle)
        } else if let item = item(for: current) {
            player.toggle(item)
        }
    }

    func next() {
        guard index + 1 < items.count else { finish(); return }
        index += 1
        playCurrent()
    }

    func previous() {
        // بعد ثلاث ثوانٍ يعود إلى أول الخبر نفسه، كما في مشغّلات الصوت.
        if index > 0, player.currentTime < 3 { index -= 1 }
        playCurrent()
    }

    func collapse() {
        isExpanded = false
        if isFinished || didFail { close() }
    }

    func close() {
        if let current { player.stopIfCurrent(key: Self.key(for: current)) }
        endGap()
        isActive = false
        isExpanded = false
        isFinished = false
        didFail = false
        items = []
        index = 0
    }

    // MARK: التتابع

    private func playCurrent() {
        guard let current, let item = item(for: current) else { return }
        didFail = false
        isFinished = false
        player.play(item)
        loadExactText(for: current)
    }

    /// يُستدعى من المشغّل عند نهاية خبر أو فشل تحميله، ويعيد الخبر التالي.
    private func advance(after key: String, failed: Bool) -> SabqAudioPlayer.Item? {
        guard isActive, let current, Self.key(for: current) == key else { return nil }
        if !failed { playedKeys.insert(key) }
        guard index + 1 < items.count, let next = item(for: items[index + 1]) else {
            endGap()
            if playedKeys.isEmpty {
                didFail = true
            } else {
                finish()
            }
            return nil
        }
        index += 1
        beginGap()
        loadExactText(for: items[index])
        return next
    }

    private func finish() {
        if let current { player.stopIfCurrent(key: Self.key(for: current)) }
        guard !isSingle else { close(); return }
        recordFinishedDay()
        isFinished = true
        isExpanded = true
    }

    private func item(for article: Article) -> SabqAudioPlayer.Item? {
        guard let slug = article.slug,
              let encoded = slug.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed),
              let url = URL(string: "\(URLConstants.publicAPI)/articles/\(encoded)/summary-audio?tts=tafqit-v2")
        else { return nil }
        return SabqAudioPlayer.Item(
            key: Self.key(for: article),
            url: url,
            title: article.title,
            subtitle: "موجزك من سبق",
            artworkURL: article.imageURL.flatMap(URL.init(string:)),
            delivery: .download
        )
    }

    /// قوائم الأخبار قد تحمل نصًا أقدم من صفحة الخبر؛ النص الظاهر يتبع المسموع.
    private func loadExactText(for article: Article) {
        guard let slug = article.slug, spokenTexts[article.id] == nil else { return }
        Task { [weak self] in
            let detail: Article?
            if let entry = ArticleDetailCache.shared.entry(for: slug), entry.isFresh() {
                detail = entry.article
            } else {
                detail = await NewsService.fetchArticleDetail(slug: slug)?.article
            }
            guard let self, let detail else { return }
            let text = Self.spokenText(of: detail)
            if !text.isEmpty { self.spokenTexts[article.id] = text }
            if self.current?.id == article.id, self.isPlaying { self.endGap() }
        }
    }

    /// بين خبرين والشاشة مقفلة: مهلة خلفية قصيرة حتى يصل المقطع التالي.
    private func beginGap() {
        endGap()
        gapTask = UIApplication.shared.beginBackgroundTask(withName: "mojaz-next-story") { [weak self] in
            MainActor.assumeIsolated { self?.endGap() }
        }
    }

    private func endGap() {
        guard gapTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(gapTask)
        gapTask = .invalid
    }

    // MARK: أيام الإتمام (للزائر؛ العضو تُقرأ سلسلته من الخادم)

    private func storedDays() -> [Int] {
        UserDefaults.standard.array(forKey: finishedDaysName) as? [Int] ?? []
    }

    private static func dayNumber(_ date: Date) -> Int {
        let parts = SabqFormatters.riyadhCalendar.dateComponents([.year, .month, .day], from: date)
        return (parts.year ?? 0) * 10_000 + (parts.month ?? 0) * 100 + (parts.day ?? 0)
    }

    private func recordFinishedDay() {
        var days = storedDays()
        let today = Self.dayNumber(Date())
        if !days.contains(today) { days.append(today) }
        days = Array(days.suffix(400))
        UserDefaults.standard.set(days, forKey: finishedDaysName)
        guestStreak = Self.streak(in: days)
    }

    /// الأيام المتتالية المنتهية اليوم، أو أمس إن لم يُسمع موجز اليوم بعد.
    static func streak(in days: [Int], today: Date = Date()) -> Int {
        let known = Set(days)
        let calendar = SabqFormatters.riyadhCalendar
        var cursor = today
        if !known.contains(dayNumber(cursor)) {
            cursor = calendar.date(byAdding: .day, value: -1, to: cursor) ?? cursor
        }
        var count = 0
        while known.contains(dayNumber(cursor)) {
            count += 1
            guard let previous = calendar.date(byAdding: .day, value: -1, to: cursor) else { break }
            cursor = previous
        }
        return count
    }
}

// MARK: - النقاط

@Observable
final class MojazLoyaltyStore {
    static let shared = MojazLoyaltyStore()
    private init() {}

    private(set) var summary: LoyaltySummary?
    private(set) var rewards: [LoyaltyReward] = []
    @ObservationIgnored private var loadedAt: Date?

    var totalPoints: Int? { summary?.points?.totalPoints }

    func load(isLoggedIn: Bool, maxAge: TimeInterval = 60) async {
        guard isLoggedIn else {
            summary = nil
            rewards = []
            loadedAt = nil
            return
        }
        if summary != nil, let loadedAt, Date().timeIntervalSince(loadedAt) < maxAge { return }
        async let freshSummary = try? APIClient.shared.fetchLoyaltySummary()
        async let freshRewards = try? APIClient.shared.fetchLoyaltyRewards()
        let (newSummary, newRewards) = await (freshSummary, freshRewards)
        if let newSummary {
            summary = newSummary
            loadedAt = Date()
        }
        if let newRewards { rewards = newRewards.rewards }
    }
}

// MARK: - دوري روشن والتوقعات

@Observable
final class MojazSportsStore {
    static let shared = MojazSportsStore()
    private init() {}

    static let competition = "rsl-2026"

    private(set) var fixtures: [RsFixture] = []
    private(set) var standings: [RsStandingRow] = []
    private(set) var contest: PredContest?
    private(set) var prize: Int?
    private(set) var hasLoaded = false
    @ObservationIgnored private var loadedAt: Date?

    func load(maxAge: TimeInterval = 60, force: Bool = false) async {
        if !force, hasLoaded, let loadedAt, Date().timeIntervalSince(loadedAt) < maxAge { return }
        async let matchesCall = try? APIClient.shared.fetchRoshnMatches(ignoreCache: force)
        async let standingsCall = try? APIClient.shared.fetchRoshnStandings(ignoreCache: force)
        async let contestsCall = try? APIClient.shared.fetchPredContests(slug: Self.competition, ignoreCache: force)
        let (buckets, table, contests) = await (matchesCall, standingsCall, contestsCall)
        if let buckets { fixtures = Self.featured(buckets) }
        if let table { standings = table.sorted { $0.rank < $1.rank } }
        if let contests {
            let picked = Self.topContest(contests, standings: standings)
            if picked?.id != contest?.id { prize = nil }
            contest = picked
        }
        hasLoaded = true
        loadedAt = Date()
        if let contest, prize == nil {
            let rule = try? await APIClient.shared.fetchPredContestRule(contestId: contest.id)
            prize = rule?.params?.basePool
        }
    }

    /// المباشر أولًا، ثم مباريات اليوم، ثم آخر يوم لُعب.
    static func featured(_ buckets: RsMatchBuckets) -> [RsFixture] {
        if !buckets.live.isEmpty { return Array(buckets.live.prefix(3)) }
        if !buckets.today.isEmpty { return Array(buckets.today.prefix(3)) }
        let results = buckets.results.sorted { $0.timestamp > $1.timestamp }
        guard let latest = results.first else {
            return Array(buckets.upcoming.sorted { $0.timestamp < $1.timestamp }.prefix(2))
        }
        let day = latest.date.prefix(10)
        return Array(results.filter { $0.date.prefix(10) == day }.prefix(3))
    }

    /// «قمة الجولة»: أقرب جولة مفتوحة، ومنها المباراة الأقرب إلى صدارة الترتيب.
    static func topContest(_ contests: [PredContest], standings: [RsStandingRow], now: Date = Date()) -> PredContest? {
        let open = contests
            .filter { $0.isMatchScore && $0.isOpen && ($0.locksAtDate ?? .distantPast) > now }
            .sorted { ($0.locksAtDate ?? .distantFuture) < ($1.locksAtDate ?? .distantFuture) }
        guard let first = open.first else { return nil }
        let ranks = Dictionary(standings.map { ($0.team.name, $0.rank) }, uniquingKeysWith: { a, _ in a })
        func weight(_ contest: PredContest) -> Int {
            let home = contest.metadata?.home?.name.flatMap { ranks[$0] } ?? 20
            let away = contest.metadata?.away?.name.flatMap { ranks[$0] } ?? 20
            return home + away
        }
        return open
            .filter { $0.metadata?.round == first.metadata?.round }
            .min { weight($0) < weight($1) }
    }
}
