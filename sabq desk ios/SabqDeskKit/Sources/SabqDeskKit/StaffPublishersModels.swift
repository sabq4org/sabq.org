import Foundation

// «ناشرو سبق» (2026-12-05): Codable mirrors of `/api/v1/staff/publishers/*`
// (shared/staffPublishers.ts). Optional fields keep an additive server change
// from breaking decoding.

public enum StaffPublisherQueueKind: String, Codable, Sendable, Equatable {
    case article, tweet, request
    case renewalAccepted = "renewal_accepted"
    case application
    case unknown

    public init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = StaffPublisherQueueKind(rawValue: raw) ?? .unknown
    }

    /// Short label shown next to the agency name.
    public var label: String {
        switch self {
        case .article: return "خبر"
        case .tweet: return "تغريدة"
        case .request: return "طلب"
        case .renewalAccepted: return "قبول عرض"
        case .application: return "انضمام"
        case .unknown: return "عنصر"
        }
    }
}

public struct StaffPublisherQueueItem: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var kind: StaffPublisherQueueKind
    public var entityId: String
    public var publisherId: String?
    public var agencyName: String
    public var agencyLogoUrl: String?
    public var title: String
    public var detail: String?
    public var waitingSince: Date
    public var impact: String?

    public init(id: String, kind: StaffPublisherQueueKind, entityId: String, publisherId: String? = nil,
                agencyName: String, agencyLogoUrl: String? = nil, title: String, detail: String? = nil,
                waitingSince: Date, impact: String? = nil) {
        self.id = id
        self.kind = kind
        self.entityId = entityId
        self.publisherId = publisherId
        self.agencyName = agencyName
        self.agencyLogoUrl = agencyLogoUrl
        self.title = title
        self.detail = detail
        self.waitingSince = waitingSince
        self.impact = impact
    }
}

public struct StaffPublishersHome: Codable, Sendable, Equatable {
    public struct Summary: Codable, Sendable, Equatable {
        public var waiting: Int
        public var articles: Int
        public var tweets: Int
        public var requests: Int
        public var applications: Int
        public var oldestWaitingSince: Date?
        /// News and tweets published today (Riyadh). Missing on servers before 2026-12-06.
        public var publishedToday: Int?

        public init(waiting: Int = 0, articles: Int = 0, tweets: Int = 0, requests: Int = 0,
                    applications: Int = 0, oldestWaitingSince: Date? = nil, publishedToday: Int? = nil) {
            self.waiting = waiting
            self.articles = articles
            self.tweets = tweets
            self.requests = requests
            self.applications = applications
            self.oldestWaitingSince = oldestWaitingSince
            self.publishedToday = publishedToday
        }
    }

    public struct Attention: Codable, Sendable, Equatable {
        public var needsAttention: Int
        public var agencies: Int

        public init(needsAttention: Int = 0, agencies: Int = 0) {
            self.needsAttention = needsAttention
            self.agencies = agencies
        }
    }

    public var summary: Summary
    public var queue: [StaffPublisherQueueItem]
    public var nextCursor: String?
    /// «حُسم اليوم», newest first. Missing on servers before 2026-12-06.
    public var decided: [StaffPublisherDecidedItem]?
    public var attention: Attention

    public init(summary: Summary = Summary(), queue: [StaffPublisherQueueItem] = [],
                decided: [StaffPublisherDecidedItem]? = nil, attention: Attention = Attention()) {
        self.summary = summary
        self.queue = queue
        self.decided = decided
        self.attention = attention
    }
}

/// A news story or tweet an agency published, or Sabq decided, today.
public struct StaffPublisherDecidedItem: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    /// "article" or "tweet" (strings, so a new kind never breaks decoding).
    public var kind: String
    public var entityId: String
    public var publisherId: String?
    public var agencyName: String
    public var agencyLogoUrl: String?
    public var title: String
    /// published | approved | scheduled | returned | rejected | canceled | failed
    public var outcome: String
    public var statusLabel: String
    /// success | info | danger | neutral
    public var tone: String
    public var at: Date
    public var scheduledFor: Date?
    /// Who entered it (story author or tweet creator). Missing on servers before 2026-12-07.
    public var enteredBy: String?

    public init(id: String, kind: String, entityId: String, publisherId: String? = nil, agencyName: String,
                agencyLogoUrl: String? = nil, title: String, outcome: String, statusLabel: String, tone: String,
                at: Date, scheduledFor: Date? = nil) {
        self.id = id
        self.kind = kind
        self.entityId = entityId
        self.publisherId = publisherId
        self.agencyName = agencyName
        self.agencyLogoUrl = agencyLogoUrl
        self.title = title
        self.outcome = outcome
        self.statusLabel = statusLabel
        self.tone = tone
        self.at = at
        self.scheduledFor = scheduledFor
    }
}

public struct StaffPublisherCredit: Codable, Sendable, Equatable {
    public var packageName: String?
    public var isUnlimited: Bool
    public var totalCredits: Int
    public var remainingCredits: Int
    public var expiryDate: Date?

    public init(packageName: String? = nil, isUnlimited: Bool, totalCredits: Int, remainingCredits: Int, expiryDate: Date? = nil) {
        self.packageName = packageName
        self.isUnlimited = isUnlimited
        self.totalCredits = totalCredits
        self.remainingCredits = remainingCredits
        self.expiryDate = expiryDate
    }

    /// 0…1 share of the package still available (1 for an open package).
    public var remainingShare: Double {
        if isUnlimited { return 1 }
        guard totalCredits > 0 else { return 0 }
        return min(1, max(0, Double(remainingCredits) / Double(totalCredits)))
    }
}

public enum StaffPublisherHealth: String, Codable, Sendable, Equatable {
    case suspended
    case windowEnded = "window_ended"
    case noPackage = "no_package"
    case packageExpired = "package_expired"
    case creditsOut = "credits_out"
    case expiringSoon = "expiring_soon"
    case healthy
    case unknown

    public init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = StaffPublisherHealth(rawValue: raw) ?? .unknown
    }

    /// Badge text; nil when the agency needs no attention.
    public var badge: String? {
        switch self {
        case .suspended: return "متوقفة"
        case .windowEnded: return "انتهت فترة النشر"
        case .noPackage: return "بلا باقة"
        case .packageExpired: return "انتهت الباقة"
        case .creditsOut: return "الرصيد نفد"
        case .expiringSoon: return "قرب الانتهاء"
        case .healthy, .unknown: return nil
        }
    }

    public var needsAttention: Bool {
        switch self {
        case .creditsOut, .packageExpired, .windowEnded, .expiringSoon: return true
        default: return false
        }
    }
}

public struct StaffPublisherAgency: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var agencyName: String
    public var logoUrl: String?
    public var isActive: Bool
    public var autoPublish: Bool
    public var health: StaffPublisherHealth
    public var activeCredit: StaffPublisherCredit?
    public var lastPackageExpiry: Date?
    public var publishingEndsAt: Date?
    public var publishedArticles: Int
    public var openRequests: Int
    public var lastActivityAt: Date?
    /// «نبض» الوكالة (2026-12-12). Optional so older servers still decode.
    public var pulse: StaffPublisherPulse?

    public init(id: String, agencyName: String, logoUrl: String? = nil, isActive: Bool = true, autoPublish: Bool = false,
                health: StaffPublisherHealth = .healthy, activeCredit: StaffPublisherCredit? = nil,
                lastPackageExpiry: Date? = nil, publishingEndsAt: Date? = nil, publishedArticles: Int = 0,
                openRequests: Int = 0, lastActivityAt: Date? = nil, pulse: StaffPublisherPulse? = nil) {
        self.id = id
        self.agencyName = agencyName
        self.logoUrl = logoUrl
        self.isActive = isActive
        self.autoPublish = autoPublish
        self.health = health
        self.activeCredit = activeCredit
        self.lastPackageExpiry = lastPackageExpiry
        self.publishingEndsAt = publishingEndsAt
        self.publishedArticles = publishedArticles
        self.openRequests = openRequests
        self.lastActivityAt = lastActivityAt
        self.pulse = pulse
    }
}

/// نشر الوكالة بتوقيت الرياض: الشهر الجاري، والفترة نفسها من الشهر الماضي، وآخر 14 يومًا (الأقدم أولًا).
public struct StaffPublisherPulse: Codable, Sendable, Equatable {
    public var publishedThisMonth: Int
    public var publishedPreviousPeriod: Int
    public var last14Days: [Int]

    public init(publishedThisMonth: Int = 0, publishedPreviousPeriod: Int = 0, last14Days: [Int] = []) {
        self.publishedThisMonth = publishedThisMonth
        self.publishedPreviousPeriod = publishedPreviousPeriod
        self.last14Days = last14Days
    }
}

public struct StaffPublisherAgenciesPage: Codable, Sendable, Equatable {
    public var agencies: [StaffPublisherAgency]
}

public struct StaffPublisherDetail: Codable, Sendable, Equatable {
    public struct Agency: Codable, Sendable, Equatable {
        public var id: String
        public var agencyName: String
        public var logoUrl: String?
        public var isActive: Bool
        /// true = «فوري»، false = «بمراجعة سبق». Optional so older payloads decode.
        public var autoPublish: Bool?
        public var health: StaffPublisherHealth
        public var activeCredit: StaffPublisherCredit?
        public var publishingEndsAt: Date?
        public var publishedArticles: Int
        public var openRequests: Int
        public var contactPerson: String?
        public var socialPublishMode: String?
        public var createdAt: Date?
    }

    public struct Stats: Codable, Sendable, Equatable {
        public var publishedThisMonth: Int
        public var averageViews30d: Int?
        /// «كل أخبار الوكالة (N)». Optional so older payloads decode.
        public var totalArticles: Int?
        /// Published per Riyadh day from the 1st to today. Absent on older servers.
        public var dailyThisMonth: [Int]?
    }

    public struct Campaign: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var articleCount: Int
    }

    public struct Editor: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
    }

    public struct Article: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var title: String
        public var status: String
        public var publisherStatus: String?
        public var publishedAt: Date?
        public var views: Int
        /// The agency employee who entered it. Absent on older servers.
        public var enteredBy: String?
    }

    public var agency: Agency
    public var stats: Stats
    public var campaigns: [Campaign]
    public var editors: [Editor]
    public var recentArticles: [Article]
}

public struct StaffPublisherArticleDetail: Codable, Sendable, Equatable {
    public struct AgencyRef: Codable, Sendable, Equatable {
        public var id: String
        public var agencyName: String
        public var logoUrl: String?
    }

    public var id: String
    public var title: String
    public var subtitle: String?
    public var excerpt: String?
    public var content: String
    public var imageUrl: String?
    public var categoryName: String?
    public var status: String
    public var publisherStatus: String?
    public var publisherReviewNotes: String?
    public var submittedAt: Date?
    public var authorName: String?
    public var agency: AgencyRef?
    public var impact: String?
    public var canDecide: Bool
}

public struct StaffPublisherRequest: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var type: String
    public var typeLabel: String
    public var status: String
    public var message: String?
    public var createdAt: Date
    public var publisherId: String
    public var agencyName: String
    public var logoUrl: String?
    public var contactPerson: String?
    public var defaultStartDate: Date?
    /// The offer Sabq sent (renewal `offered` / `accepted`); nil before it.
    public var offer: Offer?

    /// Terms as stored on the request; dates stay ISO strings.
    public struct Offer: Codable, Sendable, Equatable {
        public var packageType: String
        public var totalCredits: Int?
        public var durationMonths: Int
        public var startDate: String?
        public var price: Double?
        public var currency: String?
        public var validUntil: String?
        public var note: String?

        public var isUnlimited: Bool { packageType == "unlimited" }
    }

    /// Renewal waiting for Sabq's offer (open, or the agency asked to talk).
    public var canOffer: Bool { type == "renewal" && (status == "open" || status == "offered") }
    /// The agency accepted the offer: Sabq confirms payment and activates.
    public var canActivate: Bool { status == "accepted" }
}

public struct StaffPublisherApplication: Codable, Sendable, Equatable, Identifiable, Hashable {
    public var id: String
    /// PUB-XXXX, the number the applicant sees. The detail fields are optional
    /// so a server before 2026-12-07 still decodes.
    public var ref: String?
    public var agencyName: String
    public var agencyNameEn: String?
    public var contactPerson: String
    public var contactPersonEn: String?
    public var email: String?
    public var phoneNumber: String?
    public var logoUrl: String?
    public var commercialRegistration: String?
    public var taxNumber: String?
    public var address: String?
    public var loginFirstName: String?
    public var loginLastName: String?
    public var loginEmail: String?
    public var loginEmailInUse: Bool
    public var status: String
    public var createdAt: Date
}

/// Settings sent with «اقبل الوكالة» (same as the web dialog).
public struct StaffPublisherApplicationApproval: Encodable, Sendable, Equatable {
    /// YYYY-MM-DD, or nil for an open window.
    public var publishingEndsAt: String?
    public var autoPublish: Bool
    public var isActive: Bool
    public var notes: String?

    public init(publishingEndsAt: String? = nil, autoPublish: Bool = false, isActive: Bool = true, notes: String? = nil) {
        self.publishingEndsAt = publishingEndsAt
        self.autoPublish = autoPublish
        self.isActive = isActive
        self.notes = notes
    }
}

public struct StaffPublisherRequestsPage: Codable, Sendable, Equatable {
    public var requests: [StaffPublisherRequest]
    public var applications: [StaffPublisherApplication]
}

/// «السجل»: a decided agency request or join application, with its reason.
public struct StaffPublisherHistoryItem: Codable, Sendable, Equatable, Identifiable {

    public var id: String
    /// "request" or "application" (strings, so a new kind never breaks decoding).
    public var kind: String
    public var agencyName: String
    public var logoUrl: String?
    public var typeLabel: String
    public var status: String
    public var statusLabel: String
    /// success | danger | info | neutral
    public var tone: String
    public var message: String?
    public var reason: String?
    public var createdAt: Date
    public var decidedAt: Date?
    public var decidedBy: String?
    public var mailSent: Bool?
}

public struct StaffPublisherHistoryPage: Codable, Sendable, Equatable {
    public var items: [StaffPublisherHistoryItem]
}

public struct StaffPublisherActionResult: Codable, Sendable, Equatable {
    public var mailSent: Bool?
    public var message: String?
}

/// Renewal offer the app sends; mirrors `staffPublisherOfferSchema`.
public struct StaffPublisherOffer: Encodable, Sendable, Equatable {
    public enum PackageType: String, Encodable, Sendable { case unlimited, limited }

    public var packageType: PackageType
    public var totalCredits: Int?
    public var durationMonths: Int
    public var startDate: String?
    public var price: Double?
    public var validUntil: String
    public var note: String?

    public init(packageType: PackageType, totalCredits: Int?, durationMonths: Int, startDate: Date?,
                price: Double?, validUntil: Date, note: String?) {
        self.packageType = packageType
        self.totalCredits = packageType == .limited ? totalCredits : nil
        self.durationMonths = durationMonths
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        self.startDate = startDate.map { formatter.string(from: $0) }
        self.price = price
        self.validUntil = formatter.string(from: validUntil)
        let trimmed = note?.trimmingCharacters(in: .whitespacesAndNewlines)
        self.note = (trimmed?.isEmpty ?? true) ? nil : trimmed
    }
}

/// «منذ 5h 20m» style wait text, in Latin digits.
public enum PublisherWait {
    public static func text(since date: Date, now: Date = Date()) -> String {
        let minutes = max(0, Int(now.timeIntervalSince(date) / 60))
        if minutes < 60 { return "\(minutes)m" }
        let hours = minutes / 60
        if hours < 48 { return "\(hours)h \(minutes % 60)m" }
        return "\(hours / 24)d"
    }

    /// Calm under 12 hours, warning under 24, late after (same bands as the web queue).
    public enum Level: Sendable, Equatable { case calm, warning, late }

    public static func level(since date: Date, now: Date = Date()) -> Level {
        let hours = now.timeIntervalSince(date) / 3600
        if hours < 12 { return .calm }
        if hours < 24 { return .warning }
        return .late
    }
}

/// Notification switches in «حسابي» (all on by default, server-side).
public struct StaffPublishersPushPrefs: Codable, Sendable, Equatable {
    /// A story an agency published (approved by Sabq or published directly).
    public var published: Bool
    /// An agency story waiting for approval.
    public var pending: Bool
    /// An agency tweet waiting for approval.
    public var tweets: Bool
    /// Agency requests, accepted renewals and join applications.
    public var requests: Bool

    public var mutedAgencyIds: [String]
    public var dailyDigest: Bool

    public init(from decoder: Decoder) throws {
        let values = try decoder.container(keyedBy: CodingKeys.self)
        self.init(published: try values.decode(Bool.self, forKey: .published),
                  pending: try values.decode(Bool.self, forKey: .pending),
                  tweets: try values.decode(Bool.self, forKey: .tweets),
                  requests: try values.decode(Bool.self, forKey: .requests),
                  mutedAgencyIds: try values.decodeIfPresent([String].self, forKey: .mutedAgencyIds) ?? [],
                  dailyDigest: try values.decodeIfPresent(Bool.self, forKey: .dailyDigest) ?? false)
    }

    public init(published: Bool = true, pending: Bool = true, tweets: Bool = true, requests: Bool = true,
                mutedAgencyIds: [String] = [], dailyDigest: Bool = false) {
        self.mutedAgencyIds = mutedAgencyIds
        self.dailyDigest = dailyDigest
        self.published = published
        self.pending = pending
        self.tweets = tweets
        self.requests = requests
    }
}


// MARK: - Agency management (2026-12-07)

/// Everything «إدارة الوكالة» edits; admins only.
public struct StaffPublisherManage: Codable, Sendable, Equatable {
    public struct Profile: Codable, Sendable, Equatable {
        public var agencyName: String
        public var agencyNameEn: String?
        public var contactPerson: String?
        public var contactPersonEn: String?
        public var email: String?
        public var phoneNumber: String?
        public var commercialRegistration: String?
        public var taxNumber: String?
        public var address: String?
        public var notes: String?
        /// YYYY-MM-DD, nil = open window.
        public var publishingEndsAt: String?
        public var autoPublish: Bool
        public var isActive: Bool
        /// "off" | "approval" | "direct".
        public var socialPublishMode: String
    }

    public struct CreditPackage: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var packageName: String
        public var isUnlimited: Bool
        public var totalCredits: Int
        public var usedCredits: Int
        public var remainingCredits: Int
        public var period: String
        public var startDate: Date?
        public var expiryDate: Date?
        public var isActive: Bool
        public var price: Double?
        public var notes: String?
        /// "active" | "upcoming" | "exhausted" | "expired" | "disabled".
        public var state: String
    }

    public struct Member: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var email: String?
        public var isOwner: Bool
    }

    public struct Editor: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var role: String?
        public var publishedThisMonth: Int
    }

    public var profile: Profile
    public var credits: [CreditPackage]
    public var members: [Member]
    public var editors: [Editor]
}

/// A partial edit: only the non-nil keys are sent. Empty text clears a field.
public struct StaffPublisherUpdate: Encodable, Sendable, Equatable {
    public var agencyName: String?
    public var agencyNameEn: String?
    public var contactPerson: String?
    public var contactPersonEn: String?
    public var email: String?
    public var phoneNumber: String?
    public var commercialRegistration: String?
    public var taxNumber: String?
    public var address: String?
    public var notes: String?
    /// .some(nil) sends JSON null (open window); nil leaves it out.
    public var publishingEndsAt: String??
    public var autoPublish: Bool?
    public var isActive: Bool?
    public var socialPublishMode: String?

    public init() {}

    public var isEmpty: Bool { self == StaffPublisherUpdate() }

    private enum CodingKeys: String, CodingKey {
        case agencyName, agencyNameEn, contactPerson, contactPersonEn, email, phoneNumber
        case commercialRegistration, taxNumber, address, notes, publishingEndsAt, autoPublish, isActive, socialPublishMode
    }

    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encodeIfPresent(agencyName, forKey: .agencyName)
        try c.encodeIfPresent(agencyNameEn, forKey: .agencyNameEn)
        try c.encodeIfPresent(contactPerson, forKey: .contactPerson)
        try c.encodeIfPresent(contactPersonEn, forKey: .contactPersonEn)
        try c.encodeIfPresent(email, forKey: .email)
        try c.encodeIfPresent(phoneNumber, forKey: .phoneNumber)
        try c.encodeIfPresent(commercialRegistration, forKey: .commercialRegistration)
        try c.encodeIfPresent(taxNumber, forKey: .taxNumber)
        try c.encodeIfPresent(address, forKey: .address)
        try c.encodeIfPresent(notes, forKey: .notes)
        if let ends = publishingEndsAt {
            if let ends { try c.encode(ends, forKey: .publishingEndsAt) } else { try c.encodeNil(forKey: .publishingEndsAt) }
        }
        try c.encodeIfPresent(autoPublish, forKey: .autoPublish)
        try c.encodeIfPresent(isActive, forKey: .isActive)
        try c.encodeIfPresent(socialPublishMode, forKey: .socialPublishMode)
    }
}

public struct StaffPublisherNewCredit: Encodable, Sendable, Equatable {
    public var packageName: String
    public var isUnlimited: Bool
    public var totalCredits: Int
    /// "monthly" | "quarterly" | "yearly" | "one-time".
    public var period: String
    /// YYYY-MM-DD.
    public var startDate: String
    public var expiryDate: String?
    public var price: Double?
    public var notes: String?

    public init(packageName: String, isUnlimited: Bool, totalCredits: Int, period: String,
                startDate: String, expiryDate: String?, price: Double?, notes: String?) {
        self.packageName = packageName
        self.isUnlimited = isUnlimited
        self.totalCredits = totalCredits
        self.period = period
        self.startDate = startDate
        self.expiryDate = expiryDate
        self.price = price
        self.notes = notes
    }
}

public struct StaffPublisherEditorCandidate: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var role: String?
    public var alreadyAdded: Bool
}

// MARK: - News archive (2026-12-07)

public struct StaffPublisherNewsItem: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var title: String
    public var publisherId: String
    public var agencyName: String
    public var agencyLogoUrl: String?
    public var status: String
    public var publisherStatus: String?
    /// "published" | "scheduled" | "pending" | "returned" | "deleted" | "other".
    public var bucket: String
    public var statusLabel: String
    /// "success" | "info" | "warning" | "danger" | "neutral".
    public var tone: String
    public var at: Date
    public var views: Int
    /// Who entered the story (its author, usually an agency employee).
    public var enteredBy: String?
}

public struct StaffPublisherNewsPage: Codable, Sendable, Equatable {
    public var items: [StaffPublisherNewsItem]
    /// Count of every match; first page only.
    public var total: Int?
    public var nextCursor: String?
}

public enum StaffPublisherNewsFilter: String, CaseIterable, Sendable {
    case all, published, scheduled, pending, returned, deleted
}

public enum StaffPublisherNewsPeriod: String, CaseIterable, Sendable {
    case all, today, week, month
}
