import Foundation

// «بانتظار قرارك»: أخبار طُلب نشرها وفيها كلمة محظورة، فحُفظت مسودة تنتظر رئيس التحرير.
// `/api/v1/staff/holds*` (docs/systems/editorial/STAFF_APP_API.md § الأخبار المحجوزة).

/// The hold attached to one article in its preview.
public struct StaffPublishHold: Codable, Sendable, Equatable, Hashable {
    public var id: String
    public var words: [String]
    /// The time the editor asked for, when they asked to schedule.
    public var requestedScheduledAt: Date?
    public var actorName: String?
    public var createdAt: Date?
    /// This user can decide (editor-in-chief or holder of articles.approve_held).
    public var canApprove: Bool

    public init(id: String, words: [String], requestedScheduledAt: Date? = nil, actorName: String? = nil,
                createdAt: Date? = nil, canApprove: Bool = false) {
        self.id = id
        self.words = words
        self.requestedScheduledAt = requestedScheduledAt
        self.actorName = actorName
        self.createdAt = createdAt
        self.canApprove = canApprove
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        words = try c.decodeIfPresent([String].self, forKey: .words) ?? []
        requestedScheduledAt = try c.decodeIfPresent(Date.self, forKey: .requestedScheduledAt)
        actorName = try c.decodeIfPresent(String.self, forKey: .actorName)
        createdAt = try c.decodeIfPresent(Date.self, forKey: .createdAt)
        canApprove = try c.decodeIfPresent(Bool.self, forKey: .canApprove) ?? false
    }

    /// «اعتمد الجدولة» only while the requested time is still ahead.
    public func canApproveSchedule(now: Date = Date()) -> Bool {
        guard let at = requestedScheduledAt else { return false }
        return at > now
    }

    /// «ورد فيه «كلمة» و«كلمة»».
    public var wordsLine: String {
        words.isEmpty ? "" : "ورد فيه " + words.map { "«\($0)»" }.joined(separator: " و")
    }
}

/// One row of «بانتظار قرارك».
public struct StaffPublishHoldItem: Codable, Sendable, Equatable, Identifiable, Hashable {
    public var id: String
    public var articleId: String
    public var articleTitle: String?
    public var words: [String]
    public var requestedScheduledAt: Date?
    public var actorName: String?
    public var actorLabel: String?
    public var createdAt: Date?

    public init(id: String, articleId: String, articleTitle: String? = nil, words: [String] = [],
                requestedScheduledAt: Date? = nil, actorName: String? = nil, actorLabel: String? = nil,
                createdAt: Date? = nil) {
        self.id = id
        self.articleId = articleId
        self.articleTitle = articleTitle
        self.words = words
        self.requestedScheduledAt = requestedScheduledAt
        self.actorName = actorName
        self.actorLabel = actorLabel
        self.createdAt = createdAt
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(String.self, forKey: .id)
        articleId = try c.decode(String.self, forKey: .articleId)
        articleTitle = try c.decodeIfPresent(String.self, forKey: .articleTitle)
        words = try c.decodeIfPresent([String].self, forKey: .words) ?? []
        requestedScheduledAt = try c.decodeIfPresent(Date.self, forKey: .requestedScheduledAt)
        actorName = try c.decodeIfPresent(String.self, forKey: .actorName)
        actorLabel = try c.decodeIfPresent(String.self, forKey: .actorLabel)
        createdAt = try c.decodeIfPresent(Date.self, forKey: .createdAt)
    }

    /// Who asked to publish: the name, else the role label; never «غير معروف».
    public var requesterLine: String? {
        let name = actorName?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !name.isEmpty { return name }
        let label = actorLabel?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return label.isEmpty || label == "غير معروف" ? nil : label
    }

    public var displayTitle: String {
        let title = articleTitle?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return title.isEmpty ? "خبر بلا عنوان" : title
    }
}

public struct StaffPublishHoldsBoard: Codable, Sendable, Equatable {
    public var canApprove: Bool
    public var pending: [StaffPublishHoldItem]

    public init(canApprove: Bool = false, pending: [StaffPublishHoldItem] = []) {
        self.canApprove = canApprove
        self.pending = pending
    }

    public init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        canApprove = try c.decodeIfPresent(Bool.self, forKey: .canApprove) ?? false
        pending = try c.decodeIfPresent([StaffPublishHoldItem].self, forKey: .pending) ?? []
    }
}

public enum StaffPublishHoldDecision: String, Codable, Sendable {
    case publish
    case schedule
    case delete
}

/// Quick reasons on «أعده للمحرر» (the note is optional).
public enum StaffPublishHoldReturnReason: String, CaseIterable, Sendable, Identifiable {
    case rewordTerm = "غيّر المصطلح المحظور"
    case needsSource = "يحتاج مصدرًا أوضح"
    case notForNow = "لا يُنشر الآن"

    public var id: String { rawValue }

    /// The note sent to the server: chosen reasons, then the free text.
    public static func note(reasons: [StaffPublishHoldReturnReason], text: String) -> String? {
        var parts = reasons.map(\.rawValue)
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmed.isEmpty { parts.append(trimmed) }
        let joined = parts.joined(separator: "، ")
        return joined.isEmpty ? nil : String(joined.prefix(500))
    }
}

private struct PublishHoldDecideBody: Encodable {
    var action: String
}

private struct PublishHoldReturnBody: Encodable {
    var note: String?
}

private struct PublishHoldResultEnvelope: Decodable {}

extension StaffAPIClient {
    public func publishHolds() async throws -> StaffPublishHoldsBoard {
        try await send("GET", "/api/v1/staff/holds")
    }

    /// انشر الآن / اعتمد الجدولة / احذف (أرشفة قابلة للاسترجاع).
    public func decidePublishHold(id: String, decision: StaffPublishHoldDecision) async throws {
        let _: PublishHoldResultEnvelope = try await send(
            "POST", "/api/v1/staff/holds/\(try pathID(id))/decide",
            body: PublishHoldDecideBody(action: decision.rawValue))
    }

    /// أعده للمحرر: يبقى مسودة، ويصل المحرر تنبيه بالسبب.
    public func returnPublishHold(id: String, note: String?) async throws {
        let _: PublishHoldResultEnvelope = try await send(
            "POST", "/api/v1/staff/holds/\(try pathID(id))/return",
            body: PublishHoldReturnBody(note: note))
    }
}
