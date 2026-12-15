import Foundation
import Testing
@testable import sabq

/// يغطي حراسة `parseSabqDeepLink` (تدقيق الديون sec-1، 2026-09-23):
/// روابط sabq://، Universal Links، والمسار النسبي — يجب أن ترفض القيم
/// المشوَّهة/الخبيثة وتقبل الصيغ الصحيحة فقط.
@MainActor
struct DeepLinkValidationTests {
    private let store = NotificationsStore.shared

    /// يرمّز كل حرف خارج [A-Za-z0-9-] بالنسبة المئوية — يماثل ما يفعله
    /// متصفح/تطبيق حقيقي عند بناء رابط `sabq://article/<slug عربي>`،
    /// ويتيح تمرير slugs عربية حقيقية (بتشكيل) كسلسلة `URL(string:)` صالحة.
    private func percentEncodedSlugURL(_ slug: String) -> URL {
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-")
        let encoded = slug.addingPercentEncoding(withAllowedCharacters: allowed) ?? slug
        return URL(string: "sabq://article/\(encoded)")!
    }

    // MARK: - Archive slugs (أمثلة حقيقية من خرائط الموقع، فحص 2026-09-23)
    // راجع internal/reviews/archive-slugs.md — 567,787 slug فُحصت، والنمط
    // القديم (\p{Arabic}a-z0-9-) كان يرفض 96.3% منها لأن أرشيف سبق يستخدم
    // أبجدية nanoid (أحرف كبيرة + شرطة سفلية).

    @Test func acceptsNanoidStyleArchiveSlugs() {
        // كل هذه أمثلة حقيقية مرفوضة سابقًا: أحرف كبيرة و/أو شرطة سفلية.
        for slug in ["--0_fRl", "a_ov112", "Ab12CdE", "z3__bah", "--kzd7_", "ph4_d_0"] {
            let url = URL(string: "sabq://article/\(slug)")!
            #expect(store.parseSabqDeepLink(url: url) == .article(slug: slug))
        }
    }

    @Test func acceptsRealArchiveSlugsWithArabicDiacritics() {
        // عنوانان عربيان حقيقيان من `sitemap-news` يحملان تشكيلاً فعليًا
        // (فتحتان ً، كسرة ِ) — Unicode يصنّف التشكيل Script=Inherited لا
        // Arabic، فكان `\p{Arabic}` وحده يرفضهما.
        let slugs = [
            "تكليف-معزي-العنزي-مديرًا-لإدارة-ميناء-الخفجي-اعتبارًا-من-2026-1767645684288",
            "لوسِد-تتجاوز-توقعات-تسليم-السيارات-رغم-تباطؤ-السوق-العالمي-1767642776641",
        ]
        for slug in slugs {
            let url = percentEncodedSlugURL(slug)
            #expect(store.parseSabqDeepLink(url: url) == .article(slug: slug))
        }
    }

    // MARK: - sabq:// custom scheme

    @Test func acceptsValidArticleSlug() {
        let url = URL(string: "sabq://article/saudi-vision-2030")!
        #expect(store.parseSabqDeepLink(url: url) == .article(slug: "saudi-vision-2030"))
    }

    @Test func acceptsArabicSlug() {
        let url = URL(string: "sabq://article/%D8%B1%D8%A6%D9%8A%D8%B3-2030")!
        if case .article = store.parseSabqDeepLink(url: url) {
            // نجاح — slug عربي مقبول.
        } else {
            Issue.record("Arabic slug should be accepted")
        }
    }

    @Test func rejectsPathTraversalInSlug() {
        let url = URL(string: "sabq://article/..%2F..%2Fetc%2Fpasswd")!
        #expect(store.parseSabqDeepLink(url: url) == nil)
    }

    @Test func rejectsEmptySlug() {
        let url = URL(string: "sabq://article/")!
        #expect(store.parseSabqDeepLink(url: url) == nil)
    }

    @Test func rejectsUnknownHost() {
        let url = URL(string: "sabq://admin/1")!
        #expect(store.parseSabqDeepLink(url: url) == nil)
    }

    @Test func rejectsUnknownScheme() {
        let url = URL(string: "evil://article/some-slug")!
        #expect(store.parseSabqDeepLink(url: url) == nil)
    }

    @Test func rejectsScriptInjectionInSlug() {
        let url = URL(string: "sabq://article/%3Cscript%3Ealert(1)%3C/script%3E")!
        #expect(store.parseSabqDeepLink(url: url) == nil)
    }

    @Test func acceptsValidMatchId() {
        let url = URL(string: "sabq://match/123")!
        #expect(store.parseSabqDeepLink(url: url) == .match(id: 123))
    }

    @Test func rejectsNonNumericMatchId() {
        let url = URL(string: "sabq://match/abc")!
        #expect(store.parseSabqDeepLink(url: url) == nil)
    }

    @Test func rejectsNegativeMatchId() {
        let url = URL(string: "sabq://match/-1")!
        #expect(store.parseSabqDeepLink(url: url) == nil)
    }

    @Test func acceptsValidDraftToken() {
        let url = URL(string: "sabq://draft/abc123-def")!
        #expect(store.parseSabqDeepLink(url: url) == .draft(id: "abc123-def"))
    }

    // MARK: - Universal Links (https://sabq.org)

    @Test func acceptsUniversalLinkArticle() {
        let url = URL(string: "https://sabq.org/article/saudi-vision-2030")!
        #expect(store.parseSabqDeepLink(url: url) == .article(slug: "saudi-vision-2030"))
    }

    @Test func rejectsUniversalLinkWrongHost() {
        // مضيف مشابه لكنه ليس ضمن القائمة المسموحة — يجب أن يُرفض لا أن
        // يُقبل بافتراض "أي https معقول".
        let url = URL(string: "https://sabq.org.evil.com/article/x")!
        #expect(store.parseSabqDeepLink(url: url) == nil)
    }

    @Test func rejectsUniversalLinkMaliciousSlug() {
        let url = URL(string: "https://sabq.org/article/%3Cimg%20src=x%3E")!
        #expect(store.parseSabqDeepLink(url: url) == nil)
    }

    // MARK: - Relative path (push `deeplink` field)

    @Test func acceptsRelativeArticlePath() {
        let url = URL(string: "/article/saudi-vision-2030")!
        #expect(store.parseSabqDeepLink(url: url) == .article(slug: "saudi-vision-2030"))
    }

    @Test func rejectsRelativePathTraversal() {
        let url = URL(string: "/article/../../secret")!
        #expect(store.parseSabqDeepLink(url: url) == nil)
    }

    // MARK: - Supervisor links (sabq://editorial/*, 12-07)

    @Test func acceptsSupervisorNewsLink() {
        let url = URL(string: "sabq://editorial/news/abc-123")!
        #expect(store.parseSabqDeepLink(url: url) == .supervisorNews(id: "abc-123"))
    }

    @Test func acceptsSupervisorEditRequestLink() {
        let url = URL(string: "sabq://editorial/edit-request/r_9")!
        #expect(store.parseSabqDeepLink(url: url) == .supervisorEditRequest(id: "r_9"))
    }

    @Test func rejectsUnknownEditorialPathAndTraversal() {
        #expect(store.parseSabqDeepLink(url: URL(string: "sabq://editorial/other/1")!) == nil)
        #expect(store.parseSabqDeepLink(url: URL(string: "sabq://editorial/news/..%2Fx")!) == nil)
    }
}
