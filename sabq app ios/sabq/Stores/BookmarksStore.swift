import SwiftUI

@Observable
final class BookmarksStore {
    private(set) var bookmarkedIDs: Set<String> = []
    private(set) var cachedArticles: [String: Article] = [:]
    /// ترتيب الحفظ، الأحدث أولًا. الصفحة تُعرض بترتيب الحفظ لا بتاريخ النشر:
    /// القارئ يبحث عمّا حفظه للتو (بلاغ المالك 2026-10-31). الخادم يرجع
    /// `articleIds` مرتبة بـ `bookmarks.createdAt` تنازليًا فتُعتمد عند المزامنة.
    private(set) var savedOrder: [String] = []

    private let storageKey = "sabq_bookmarks_v1"
    private let articleCacheKey = "sabq_bookmarks_articles_v1"
    private let orderDefaultsName = "sabq_bookmarks_order_v1"

    init() {
        if let data = UserDefaults.standard.data(forKey: storageKey),
           let decoded = try? JSONDecoder().decode(Set<String>.self, from: data) {
            bookmarkedIDs = decoded
        }
        if let data = UserDefaults.standard.data(forKey: articleCacheKey),
           let decoded = try? JSONDecoder().decode([CachedArticle].self, from: data) {
            for cached in decoded {
                cachedArticles[cached.id] = cached.toArticle()
            }
        }
        if let data = UserDefaults.standard.data(forKey: orderDefaultsName),
           let decoded = try? JSONDecoder().decode([String].self, from: data) {
            savedOrder = decoded.filter { bookmarkedIDs.contains($0) }
        }
    }

    func isBookmarked(_ articleID: String) -> Bool {
        bookmarkedIDs.contains(articleID)
    }

    func toggle(_ articleID: String, article: Article? = nil) {
        let wasBookmarked = bookmarkedIDs.contains(articleID)
        if wasBookmarked {
            bookmarkedIDs.remove(articleID)
            cachedArticles.removeValue(forKey: articleID)
            savedOrder.removeAll { $0 == articleID }
        } else {
            bookmarkedIDs.insert(articleID)
            if let article { cachedArticles[articleID] = article }
            savedOrder.removeAll { $0 == articleID }
            savedOrder.insert(articleID, at: 0)
        }
        persist()
        persistArticleCache()
        // This event confirms the local bookmark state, including offline use.
        SabqAnalytics.bookmarkToggle(id: articleID, isBookmarked: !wasBookmarked)
        // Sync to server via the v1 Bearer-token endpoints. The old
        // call to /articles/:id/bookmark used Passport auth and
        // silently 401'd for iOS, so bookmarks never reached the DB.
        Task {
            do {
                if wasBookmarked {
                    try await APIClient.shared.deleteRaw(path: "/bookmarks/\(articleID)")
                } else {
                    try await APIClient.shared.postRaw(path: "/bookmarks/\(articleID)")
                }
            } catch {
                // Best-effort — local state is authoritative; server
                // catches up on next syncFromServer.
            }
        }
    }

    /// Merge server bookmarks into local state. Called once on login /
    /// app launch when a session is active. Server is the union source:
    /// any ID the server has that local doesn't → add locally; any ID
    /// local has that server doesn't → push to server. This two-way
    /// merge ensures a reinstall recovers old bookmarks AND preserves
    /// any that were saved while offline.
    ///
    /// Also fetches article metadata for any IDs that don't have a
    /// cached Article (e.g., after a reinstall), so the Bookmarks tab
    /// can render titles and images without waiting for the home feed
    /// to load.
    func syncFromServer() {
        Task {
            do {
                struct BookmarkArticle: Decodable {
                    let id: String
                    let title: String?
                    let slug: String?
                    let imageUrl: String?
                    let categoryName: String?
                    let publishedAt: String?
                }
                struct BookmarksResponse: Decodable {
                    let success: Bool
                    let articleIds: [String]
                    let articles: [BookmarkArticle]?
                }
                let response = try await APIClient.shared.get(
                    BookmarksResponse.self,
                    path: "/bookmarks"
                )
                let serverSet = Set(response.articleIds)
                let localSet = bookmarkedIDs

                let toAddLocally = serverSet.subtracting(localSet)
                for id in toAddLocally {
                    bookmarkedIDs.insert(id)
                }

                let toPushToServer = localSet.subtracting(serverSet)
                for id in toPushToServer {
                    try? await APIClient.shared.postRaw(path: "/bookmarks/\(id)")
                }

                // الترتيب: ما حُفظ محليًا ولم يصل الخادم بعد أولًا (أحدث
                // بالتعريف)، ثم ترتيب الخادم بتاريخ الحفظ.
                let localOnly = savedOrder.filter { toPushToServer.contains($0) }
                let missingLocalOnly = toPushToServer.subtracting(localOnly)
                savedOrder = localOnly + Array(missingLocalOnly) + response.articleIds
                persist()

                // Hydrate article metadata from the response so the
                // Bookmarks tab can render titles + images even after a
                // reinstall (no local cache). The server JOIN returns
                // enough fields to build a minimal Article shell.
                var didUpdateCache = false
                for item in response.articles ?? [] {
                    // الخادم يرسل أجزاء الثانية (`.000Z`) التي يرفضها
                    // ISO8601DateFormatter الافتراضي، فكان التاريخ يسقط إلى
                    // «الآن» ويُخزَّن خطأً دائمًا («قبل أسبوع» لخبر يناير).
                    let serverDate = item.publishedAt.flatMap { SabqFormatters.parseISO8601($0) }
                    let imageURL = item.imageUrl.flatMap { $0.isEmpty ? nil : URLConstants.absolutize($0) }
                    if let cached = cachedArticles[item.id] {
                        // إصلاح الكاش القديم المخزَّن بالتاريخ الخاطئ أو بلا صورة.
                        let needsDate = serverDate.map { abs($0.timeIntervalSince(cached.publishDate)) > 60 } ?? false
                        let needsImage = (cached.imageURL?.hasPrefix("http") != true) && imageURL != nil
                        if needsDate || needsImage {
                            cachedArticles[item.id] = cached.replacing(
                                publishDate: needsDate ? serverDate : nil,
                                imageURL: needsImage ? imageURL : nil
                            )
                            didUpdateCache = true
                        }
                    } else {
                        let date = serverDate ?? .distantPast
                        let category = ArticleCategory.allCases.first { $0.title == item.categoryName } ?? .saudi
                        cachedArticles[item.id] = Article(
                            id: item.id,
                            title: item.title ?? "",
                            excerpt: "",
                            aiSummary: "",
                            body: "",
                            bodyHTML: "",
                            category: category,
                            author: "",
                            publishDate: date,
                            isBreaking: false,
                            isFeatured: false,
                            tags: [],
                            imageURL: imageURL,
                            slug: item.slug,
                            articleURL: nil
                        )
                        didUpdateCache = true
                    }
                }
                if didUpdateCache { persistArticleCache() }
            } catch {
                // Offline or not logged in — keep local state as-is
            }
        }
    }

    func cacheArticle(_ article: Article) {
        cachedArticles[article.id] = article
        persistArticleCache()
    }

    func bookmarkedArticles(from allArticles: [Article]) -> [Article] {
        let articlesById = Dictionary(allArticles.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        var result: [Article] = []
        var didUpdateCache = false
        for id in bookmarkedIDs {
            if let article = articlesById[id] {
                result.append(article)
                if cachedArticles[id]?.title != article.title {
                    cachedArticles[id] = article
                    didUpdateCache = true
                }
            } else if let cached = cachedArticles[id] {
                result.append(cached)
            }
        }
        if didUpdateCache { persistArticleCache() }
        let rank = Dictionary(savedOrder.enumerated().map { ($1, $0) }, uniquingKeysWith: { first, _ in first })
        return result.sorted { lhs, rhs in
            switch (rank[lhs.id], rank[rhs.id]) {
            case let (l?, r?): return l < r
            case (_?, nil): return true
            case (nil, _?): return false
            case (nil, nil): return lhs.publishDate > rhs.publishDate
            }
        }
    }

    /// Wipe in-memory + on-disk state. Called by the Settings "مسح البيانات
    /// المحلية" action — without this, clearing UserDefaults from outside
    /// leaves the store's `@Observable` view of bookmarks untouched until
    /// the next launch, so the bookmarks page kept showing the old list
    /// in the same session.
    func clear() {
        bookmarkedIDs.removeAll()
        cachedArticles.removeAll()
        savedOrder.removeAll()
        UserDefaults.standard.removeObject(forKey: storageKey)
        UserDefaults.standard.removeObject(forKey: orderDefaultsName)
        UserDefaults.standard.removeObject(forKey: articleCacheKey)
    }

    /// مسح فعلي للمحفوظات محلياً ومن الخادم (للمستخدم المسجّل) حتى لا تعود
    /// تلقائياً عند زيارة تبويب «محفوظاتي».
    func clearIncludingServer() async {
        var idsToDelete = bookmarkedIDs
        await MainActor.run { clear() }

        guard APIClient.shared.hasSession else { return }

        struct ServerBookmarksIDs: Decodable {
            let articleIds: [String]
        }
        if let remote = try? await APIClient.shared.get(ServerBookmarksIDs.self, path: "/bookmarks") {
            idsToDelete.formUnion(remote.articleIds)
        }

        let ids = Array(idsToDelete)
        guard !ids.isEmpty else { return }

        // حذف متوازٍ محدود (6 طلبات بالتوازي) لعدم إرهاق الخادم ولإتمامه خلال ثوانٍ.
        let maxConcurrent = 6
        await withTaskGroup(of: Void.self) { group in
            var index = 0
            while index < min(maxConcurrent, ids.count) {
                let id = ids[index]
                group.addTask {
                    try? await APIClient.shared.deleteRaw(path: "/bookmarks/\(id)")
                }
                index += 1
            }
            while await group.next() != nil {
                if index < ids.count {
                    let id = ids[index]
                    group.addTask {
                        try? await APIClient.shared.deleteRaw(path: "/bookmarks/\(id)")
                    }
                    index += 1
                }
            }
        }
        await MainActor.run { clear() }
    }

    private func persist() {
        if let data = try? JSONEncoder().encode(bookmarkedIDs) {
            UserDefaults.standard.set(data, forKey: storageKey)
        }
        if let data = try? JSONEncoder().encode(savedOrder) {
            UserDefaults.standard.set(data, forKey: orderDefaultsName)
        }
    }

    private func persistArticleCache() {
        let toCache = bookmarkedIDs.compactMap { id -> CachedArticle? in
            guard let article = cachedArticles[id] else { return nil }
            return CachedArticle(from: article)
        }
        if let data = try? JSONEncoder().encode(toCache) {
            UserDefaults.standard.set(data, forKey: articleCacheKey)
        }
    }
}

/// ميتاداتا فقط — بلا `body`: كان النص الكامل لكل مقال محفوظ يُرمَّز إلى
/// UserDefaults عند كل toggle ويُفكّ عند كل إقلاع (ملف plist بعدة ميغابايت
/// لمن لديه مئات المحفوظات)، بينما شاشة التفاصيل تعيد الجلب من الـ API أصلًا.
/// الكاش القديم المخزَّن بمفتاح body يظل يُفكّ بنجاح (المفاتيح الزائدة تُتجاهل).
private struct CachedArticle: Codable {
    let id: String
    let title: String
    let excerpt: String
    let categoryRaw: String
    let author: String
    let publishDate: Date
    let isBreaking: Bool
    let isFeatured: Bool
    let tags: [String]
    let imageURL: String?
    let slug: String?
    let articleURL: String?

    init(from article: Article) {
        id = article.id
        title = article.title
        excerpt = article.excerpt
        categoryRaw = article.category.rawValue
        author = article.author
        publishDate = article.publishDate
        isBreaking = article.isBreaking
        isFeatured = article.isFeatured
        tags = article.tags
        imageURL = article.imageURL
        slug = article.slug
        articleURL = article.articleURL
    }

    func toArticle() -> Article {
        Article(
            id: id,
            title: title,
            excerpt: excerpt,
            // Bookmarks predate the dedicated aiSummary field; we'd have to
            // migrate the persisted store to keep it. The article detail
            // refetches the full article anyway, so leaving it empty just
            // means the smart-summary card falls back to `excerpt` for the
            // brief moment between opening a bookmark and the fetch landing.
            aiSummary: "",
            // النص والـ HTML يُعاد جلبهما من الـ API عند فتح المقال.
            body: "",
            bodyHTML: "",
            category: ArticleCategory(rawValue: categoryRaw) ?? .saudi,
            author: author,
            publishDate: publishDate,
            isBreaking: isBreaking,
            isFeatured: isFeatured,
            tags: tags,
            imageURL: imageURL,
            slug: slug,
            articleURL: articleURL
        )
    }
}

private extension Article {
    /// نسخة بتاريخ نشر و/أو صورة مصحّحين من الخادم، والباقي كما هو.
    func replacing(publishDate newDate: Date?, imageURL newImage: String?) -> Article {
        var copy = Article(
            id: id,
            title: title,
            excerpt: excerpt,
            aiSummary: aiSummary,
            body: body,
            bodyHTML: bodyHTML,
            category: category,
            author: author,
            publishDate: newDate ?? publishDate,
            isBreaking: isBreaking,
            isFeatured: isFeatured,
            tags: tags,
            imageURL: newImage ?? imageURL,
            slug: slug,
            articleURL: articleURL
        )
        copy.categoryLabel = categoryLabel
        copy.categoryId = categoryId
        copy.authorImageURL = authorImageURL
        copy.authorRole = authorRole
        copy.authorSlug = authorSlug
        copy.isAuthorVerified = isAuthorVerified
        copy.editorialModifiedAt = editorialModifiedAt
        copy.isReading = isReading
        copy.imageFocalPoint = imageFocalPoint
        copy.isAiGeneratedImage = isAiGeneratedImage
        copy.aiImageModel = aiImageModel
        copy.viewsCount = viewsCount
        copy.articleType = articleType
        copy.weeklyPhotos = weeklyPhotos
        copy.mediaAssets = mediaAssets
        copy.whatsappCta = whatsappCta
        copy.subtitle = subtitle
        copy.updateLines = updateLines
        copy.videoURL = videoURL
        copy.videoThumbnailURL = videoThumbnailURL
        return copy
    }
}
