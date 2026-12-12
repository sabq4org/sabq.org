import Foundation

/// The additive response from `GET /api/v1/staff/publishers/agencies/:id/insights`.
/// All labels and calculations come from the server; the app only presents them.
public struct StaffPublisherInsights: Codable, Sendable, Equatable {
    public enum Confidence: String, Codable, Sendable, Equatable { case high, limited, insufficient }

    /// A future-proof representation for the renewal offer. The app does not
    /// need to know every offer field to render the activity history.
    public enum JSONValue: Codable, Sendable, Equatable {
        case string(String), number(Double), bool(Bool), object([String: JSONValue]), array([JSONValue]), null

        public init(from decoder: Decoder) throws {
            let container = try decoder.singleValueContainer()
            if container.decodeNil() { self = .null; return }
            if let value = try? container.decode(Bool.self) { self = .bool(value); return }
            if let value = try? container.decode(Int.self) { self = .number(Double(value)); return }
            if let value = try? container.decode(Double.self) { self = .number(value); return }
            if let value = try? container.decode(String.self) { self = .string(value); return }
            if let value = try? container.decode([String: JSONValue].self) { self = .object(value); return }
            if let value = try? container.decode([JSONValue].self) { self = .array(value); return }
            throw DecodingError.dataCorruptedError(in: container, debugDescription: "Unsupported JSON value")
        }

        public func encode(to encoder: Encoder) throws {
            var container = encoder.singleValueContainer()
            switch self {
            case .string(let value): try container.encode(value)
            case .number(let value): try container.encode(value)
            case .bool(let value): try container.encode(value)
            case .object(let value): try container.encode(value)
            case .array(let value): try container.encode(value)
            case .null: try container.encodeNil()
            }
        }
    }

    public struct Agency: Codable, Sendable, Equatable {
        public var id: String
        public var name: String
        public var logoUrl: String?
        public var isActive: Bool
        public var autoPublish: Bool
        public var health: String
        public var suspendedUntil: String?
        public var publishingWindow: PublishingWindow
    }

    public struct PublishingWindow: Codable, Sendable, Equatable {
        public var endsAt: String?
        public var isOpen: Bool
        public var source: String
    }

    public struct Period: Codable, Sendable, Equatable {
        public var timezone: String
        public var now: String
        public var from: String
        public var to: String
        public var previousFrom: String
        public var previousTo: String
        public var comparableDays: Int
        public var partial: Bool
    }

    public struct PublishingPeriod: Codable, Sendable, Equatable {
        public var published: Int
        public var views: Int
        public var avgViews: Double?
        public var medianViews: Double?
    }

    public struct Comparison: Codable, Sendable, Equatable {
        public var publishedDelta: Int
        public var publishedPct: Double?
        public var viewsDelta: Int
        public var viewsPct: Double?
    }

    public struct Sample: Codable, Sendable, Equatable {
        public var currentArticles: Int
        public var previousArticles: Int
        public var confidence: Confidence
    }

    public struct ReworkReason: Codable, Sendable, Equatable, Identifiable {
        public var code: String
        public var label: String
        public var count: Int
        public var share: Double?
        public var id: String { code }
    }

    public struct Rework: Codable, Sendable, Equatable {
        public var returnedCount: Int
        public var totalSubmitted: Int
        public var rate: Double?
        public var definition: String
        public var reasons: [ReworkReason]
        public var confidence: Confidence
    }

    public struct Publishing: Codable, Sendable, Equatable {
        public var current: PublishingPeriod
        public var previous: PublishingPeriod
        public var comparison: Comparison
        public var sample: Sample
        public var rework: Rework
    }

    public enum PackageStatus: String, Codable, Sendable, Equatable { case active, upcoming, expired, inactive }

    public struct Package: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var name: String
        public var totalCredits: Int
        public var usedCredits: Int
        public var remainingCredits: Int
        public var isUnlimited: Bool
        public var startDate: String
        public var expiryDate: String?
        public var status: PackageStatus
    }

    public struct Consumption: Codable, Sendable, Equatable {
        public var usedInCurrentPackage: Int
        public var refundedInCurrentPackage: Int
        public var netUsed: Int
        public var avgPerDay: Double?
        public var observedDays: Int
        public var confidence: Confidence
    }

    public enum RunwayStatus: String, Codable, Sendable, Equatable {
        case unlimited, days, insufficientSample = "insufficient_sample", exhausted, noPackage = "no_package"
    }

    public struct Runway: Codable, Sendable, Equatable {
        public var status: RunwayStatus
        public var estimatedDays: Int?
        public var estimatedExhaustionAt: String?
        public var method: String
    }

    public struct Renewal: Codable, Sendable, Equatable {
        public var due: Bool
        public var daysUntilExpiry: Int?
        public var nextPackageStart: String?
        public var request: Request?

        public struct Request: Codable, Sendable, Equatable {
            public var id: String
            public var status: String
        }
    }

    public struct Credit: Codable, Sendable, Equatable {
        public var packages: [Package]
        public var consumption: Consumption
        public var runway: Runway
        public var renewal: Renewal
    }

    public struct RecentPublish: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var title: String
        public var publishedAt: String
        public var views: Int
        public var creditAction: String?
    }

    public struct CreditEvent: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var actionType: String
        public var creditsChanged: Int
        public var creditsAfter: Int
        public var articleId: String?
        public var createdAt: String
        public var notes: String?
    }

    public struct RenewalEvent: Codable, Sendable, Equatable, Identifiable {
        public var id: String
        public var status: String
        public var createdAt: String
        public var handledAt: String?
        public var offer: JSONValue
    }

    public struct Decision: Codable, Sendable, Equatable, Identifiable {
        public var source: String
        public var id: String
        public var kind: String
        public var status: String
        public var title: String?
        public var summary: String?
        public var at: String
    }

    public struct Inactivity: Codable, Sendable, Equatable {
        public var daysSinceLastPublish: Int?
        public var daysSinceLastSubmission: Int?
        public var isIdle: Bool
        public var idleAfterDays: Int
    }

    public struct Activity: Codable, Sendable, Equatable {
        public var recentPublishes: [RecentPublish]
        public var creditEvents: [CreditEvent]
        public var renewals: [RenewalEvent]
        public var decisions: [Decision]
        public var inactivity: Inactivity
    }

    public struct Recommendation: Codable, Sendable, Equatable, Identifiable {
        public var code: String
        public var priority: String
        public var title: String
        public var body: String
        public var evidence: [String]
        public var id: String { code }
    }

    public var agency: Agency
    public var period: Period
    public var publishing: Publishing
    public var credit: Credit
    public var activity: Activity
    public var recommendations: [Recommendation]
    public var generatedAt: String

    /// An endpoint can return a valid envelope with no history for a new agency.
    public var isEmpty: Bool {
        publishing.current.published == 0 && publishing.previous.published == 0 &&
            publishing.rework.totalSubmitted == 0 && credit.packages.isEmpty &&
            activity.recentPublishes.isEmpty && activity.creditEvents.isEmpty && activity.decisions.isEmpty && activity.renewals.isEmpty
    }

    public var hasInsufficientData: Bool {
        publishing.sample.confidence == .insufficient ||
            publishing.rework.confidence == .insufficient ||
            credit.consumption.confidence == .insufficient ||
            credit.runway.status == .insufficientSample
    }
}
