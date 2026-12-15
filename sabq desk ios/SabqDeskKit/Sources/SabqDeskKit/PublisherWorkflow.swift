import Foundation

/// Shared by push taps and the shortcuts on «اليوم».
public enum PublisherDestination: Equatable, Sendable {
    case today, attention
    case article(String), tweet(String), application(String?), request(String?)

    public init(kind: String?, entityID: String?, articleID: String? = nil) {
        func cleaned(_ value: String?) -> String? {
            guard let value, (1...64).contains(value.utf8.count),
                  value.utf8.allSatisfy({ (48...57).contains($0) || (65...90).contains($0)
                      || (97...122).contains($0) || $0 == 45 || $0 == 95 }) else { return nil }
            return value
        }
        if let id = cleaned(articleID) { self = .article(id); return }
        let id = cleaned(entityID)
        switch kind {
        case "application": self = .application(id)
        case "renewal_accepted", "request": self = .request(id)
        case "article", "published": self = id.map(Self.article) ?? .today
        case "tweet": self = id.map(Self.tweet) ?? .today
        default: self = .today
        }
    }
}

public struct StaffPublisherQueuePage: Decodable, Sendable {
    public let items: [StaffPublisherQueueItem]
    public let total: Int
    public let nextCursor: String?
}

extension StaffAPIClient {
    public func publisherQueue(cursor: String? = nil, tweetsOnly: Bool = false) async throws -> StaffPublisherQueuePage {
        var query = [URLQueryItem(name: "limit", value: "50")]
        if tweetsOnly { query.append(URLQueryItem(name: "kind", value: "tweet")) }
        if let cursor { query.append(URLQueryItem(name: "cursor", value: cursor)) }
        return try await send("GET", "/api/v1/staff/publishers/queue", query: query)
    }
}

public enum PublisherBrief {
    public enum Priority: String, Sendable { case overdue, renewal, queue, agencies, clear }

    public static func greeting(at date: Date = Date()) -> String {
        switch RiyadhTime.calendar.component(.hour, from: date) {
        case 4..<12: return "صباح الخير"
        case 12..<18: return "طاب يومك"
        default: return "مساء الخير"
        }
    }

    public static func priority(_ home: StaffPublishersHome, now: Date = Date()) -> Priority {
        if let oldest = home.summary.oldestWaitingSince, PublisherWait.level(since: oldest, now: now) == .late {
            return .overdue
        }
        if home.queue.contains(where: { $0.kind == .renewalAccepted }) { return .renewal }
        if home.summary.waiting > 0 { return .queue }
        if home.attention.needsAttention > 0 { return .agencies }
        return .clear
    }

    /// Deterministic suggestions, never sends newsroom content to a model.
    public static func recommendation(_ home: StaffPublishersHome, now: Date = Date()) -> String {
        let published = home.summary.publishedToday.map { $0 > 0 ? "نُشر اليوم \($0). " : "" } ?? ""
        switch priority(home, now: now) {
        case .overdue: return published + "ابدأ بالأقدم، تجاوز الانتظار 24 ساعة."
        case .renewal: return "قُبل عرض تجديد. تحقّق من الدفع قبل تفعيل الباقة."
        case .queue: return published + "ابدأ بأقدم عنصر في قائمة الانتظار."
        case .agencies: return "الطابور فارغ. راجع الوكالات التي تحتاج انتباهًا."
        case .clear: return "لا توجد قرارات معلّقة أو تنبيهات باقات حاليًا."
        }
    }
}
