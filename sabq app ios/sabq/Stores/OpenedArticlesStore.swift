import Foundation
import Observation

/// Local to this device. Only the reader records a visit; feed impressions do not.
@MainActor @Observable
final class OpenedArticlesStore {
    enum Status { case unseen, opened, updated }

    static let shared = OpenedArticlesStore()

    private struct Visit: Codable {
        let title: String
        let subtitle: String?
        let openedAt: Date
        let editorialModifiedAt: Date?
    }

    private let defaults: UserDefaults
    private let storageKey = "sabq.openedArticles.v1"
    private var visits: [String: Visit]

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        visits = defaults.data(forKey: storageKey)
            .flatMap { try? JSONDecoder().decode([String: Visit].self, from: $0) } ?? [:]
    }

    func status(for article: Article) -> Status {
        guard let visit = visits[article.id] else { return .unseen }
        if article.title != visit.title { return .updated }
        if let subtitle = article.subtitle, let previous = visit.subtitle, subtitle != previous { return .updated }
        if let revision = article.editorialModifiedAt, revision > (visit.editorialModifiedAt ?? visit.openedAt) {
            return .updated
        }
        return .opened
    }

    func record(_ article: Article) {
        guard !article.id.isEmpty, !article.title.isEmpty else { return }
        visits[article.id] = Visit(title: article.title, subtitle: article.subtitle,
                                   openedAt: Date(), editorialModifiedAt: article.editorialModifiedAt)
        if visits.count > 500, let oldest = visits.min(by: { $0.value.openedAt < $1.value.openedAt }) {
            visits.removeValue(forKey: oldest.key)
        }
        if let data = try? JSONEncoder().encode(visits) {
            defaults.set(data, forKey: storageKey)
        }
    }
}
