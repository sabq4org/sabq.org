import SwiftUI

/// بحث بصياغة سؤال: الجواب خلاصة أقرب خبر منشور مع مصدره، بلا توليد نص جديد.
struct MojazSearchView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(ArticlesStore.self) private var store
    @FocusState private var isFocused: Bool
    @State private var query = ""
    @State private var results: [Article] = []
    @State private var total = 0
    @State private var searchedQuery = ""
    @State private var isSearching = false
    @State private var didFail = false
    @State private var attempt = 0
    @State private var keywords: [String] = []

    private var trimmed: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        VStack(spacing: 0) {
            field.padding(.horizontal, 20).padding(.top, 6).padding(.bottom, 14)
            ScrollView(showsIndicators: false) {
                VStack(alignment: .leading, spacing: 0) {
                    if trimmed.count < 2 { suggestions } else { answers }
                    Color.clear.frame(height: 150)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .scrollDismissesKeyboard(.immediately)
        }
        .background {
            MojazColor.background
                .overlay(alignment: .top) {
                    LinearGradient(
                        colors: [Color(mojaz: 0xDDF0FD), MojazColor.background],
                        startPoint: .top, endPoint: .bottom
                    )
                    .frame(height: 300)
                }
                .ignoresSafeArea()
        }
        .toolbar(.hidden, for: .navigationBar)
        .sabqRTL()
        .sabqScreen("Search")
        .onAppear { MojazShellState.shared.isSearchVisible = true }
        .onDisappear { MojazShellState.shared.isSearchVisible = false }
        .task {
            // قائمة الرئيسية قد تصل بلا كلمات رائجة، فنطلبها من مصدرها.
            if keywords.isEmpty { keywords = (try? await APIClient.shared.fetchTrendingKeywords()) ?? [] }
        }
        .task(id: "\(trimmed)#\(attempt)") { await search() }
    }

    private var field: some View {
        HStack(spacing: 14) {
            HStack(spacing: 10) {
                Image(systemName: "magnifyingglass")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(MojazColor.secondary)
                    .accessibilityHidden(true)
                TextField("ابحث أو اسأل سبق", text: $query)
                    .mojazFont(18)
                    .foregroundStyle(MojazColor.text)
                    .focused($isFocused)
                    .submitLabel(.search)
                    .autocorrectionDisabled()
                if !query.isEmpty {
                    Button { query = "" } label: {
                        Image(systemName: "xmark")
                            .font(.system(size: 14, weight: .bold))
                            .foregroundStyle(MojazColor.secondary)
                            .frame(width: 44, height: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("مسح")
                }
            }
            .padding(.leading, 18)
            .padding(.trailing, query.isEmpty ? 18 : 4)
            .frame(height: 56)
            .mojazCard(radius: 28)
            .onTapGesture { isFocused = true }

            Button("إغلاق") { dismiss() }
                .mojazFont(16, .bold)
                .foregroundStyle(MojazColor.link)
                .frame(minHeight: 44)
        }
    }

    // MARK: قبل السؤال

    private var topics: [String] {
        Array((keywords.isEmpty ? store.trendingKeywords : keywords).filter { !$0.isEmpty }.prefix(4))
    }

    private var suggestions: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("اسأل، وسبق تجيبك\nمن أخبارها")
                .mojazFont(28, .heavy)
                .lineSpacing(6)
                .foregroundStyle(MojazColor.text)
                .padding(.horizontal, 20)
                .padding(.top, 14)

            if !topics.isEmpty {
                VStack(alignment: .leading, spacing: 10) {
                    ForEach(topics, id: \.self) { topic in
                        Button {
                            isFocused = false
                            query = topic
                        } label: {
                            Text(verbatim: "ما آخر أخبار \(topic)؟")
                                .mojazFont(17, .semibold)
                                .foregroundStyle(MojazColor.text)
                                .multilineTextAlignment(.leading)
                                .padding(.horizontal, 20)
                                .padding(.vertical, 12)
                                .frame(minHeight: 52)
                                .mojazCard(radius: 26)
                                .contentShape(RoundedRectangle(cornerRadius: 26, style: .continuous))
                        }
                        .buttonStyle(.mojazPress)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 20)
            }

            let trending = store.trendingArticles.filter(MojazHomeFeed.hasPhoto).prefix(6)
            if !trending.isEmpty {
                MojazSectionTitle(title: "يبحثون عنه الآن")
                    .padding(.horizontal, 20).padding(.top, 34).padding(.bottom, 14)
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 14) {
                        ForEach(Array(trending)) { article in
                            NavigationLink(value: article) {
                                MojazPhotoCard(article: article, width: 210, height: 230)
                            }
                            .buttonStyle(.mojazPress)
                        }
                    }
                    .padding(.horizontal, 20)
                    .padding(.bottom, 24)
                }
            }
        }
    }

    // MARK: الجواب

    @ViewBuilder
    private var answers: some View {
        if results.isEmpty {
            Group {
                if isSearching || searchedQuery != trimmed && !didFail {
                    ProgressView()
                } else if didFail {
                    VStack(spacing: 14) {
                        Text("تعذّر البحث الآن").mojazFont(20, .heavy)
                        Button("حاول مرة أخرى") { attempt += 1 }
                            .mojazFont(16, .heavy)
                            .foregroundStyle(MojazColor.link)
                            .frame(minHeight: 44)
                    }
                } else {
                    VStack(spacing: 8) {
                        Text("لم نجد خبرًا عن هذا").mojazFont(20, .heavy)
                        Text("جرّب كلمات أقل أو اسمًا أوضح.")
                            .mojazFont(16)
                            .foregroundStyle(MojazColor.secondary)
                    }
                }
            }
            .foregroundStyle(MojazColor.text)
            .frame(maxWidth: .infinity)
            .padding(.top, 80)
        } else {
            VStack(alignment: .leading, spacing: 0) {
                if let first = results.first, !MojazBriefStore.spokenText(of: first).isEmpty { answerCard(first) }
                Text(MojazCopy.results(max(total, results.count)))
                    .mojazFont(15)
                    .foregroundStyle(MojazColor.secondary)
                    .padding(.top, 22)
                    .padding(.bottom, 12)
                LazyVStack(spacing: 18) {
                    ForEach(results) { article in
                        NavigationLink(value: article) { resultRow(article) }
                            .buttonStyle(.mojazPress)
                    }
                }
            }
            .padding(.horizontal, 20)
            .opacity(isSearching ? 0.5 : 1)
        }
    }

    private func answerCard(_ article: Article) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(MojazBriefStore.spokenText(of: article))
                .mojazFont(19, .semibold)
                .lineSpacing(9)
                .foregroundStyle(MojazColor.text)
                .fixedSize(horizontal: false, vertical: true)
            NavigationLink(value: article) {
                HStack(spacing: 12) {
                    MojazPhoto(article: article, pixels: 200)
                        .frame(width: 58, height: 58)
                        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
                    VStack(alignment: .leading, spacing: 3) {
                        Text(verbatim: "من خبر سبق، \(article.relativeDate)")
                            .mojazFont(13, .bold)
                            .foregroundStyle(MojazColor.link)
                        Text(article.title)
                            .mojazFont(15, .bold)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                            .foregroundStyle(MojazColor.text)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .padding(10)
                .background(MojazColor.soft, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
            }
            .buttonStyle(.mojazPress)
        }
        .padding(20)
        .mojazCard(radius: 32)
    }

    private func resultRow(_ article: Article) -> some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                Text(article.title)
                    .mojazFont(17, .bold)
                    .lineSpacing(3)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                    .foregroundStyle(MojazColor.text)
                Text(verbatim: "\(article.categoryTitle)، \(article.relativeDate)")
                    .mojazFont(14)
                    .foregroundStyle(MojazColor.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            MojazPhoto(article: article, pixels: 300)
                .frame(width: 92, height: 82)
                .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    /// محرك البحث يطابق الكلمات: أدوات السؤال تُحذف قبل الإرسال.
    static func searchTerms(from question: String) -> String {
        let fillers: Set<String> = [
            "ما", "ماذا", "متى", "أين", "وين", "من", "هل", "كم", "كيف", "لماذا", "ليش", "ليه",
            "هو", "هي", "آخر", "أخبار", "اخبار", "عن", "في", "على", "اخر", "وش", "ايش",
        ]
        let cleaned = question.replacingOccurrences(of: "؟", with: " ").replacingOccurrences(of: "?", with: " ")
        let words = cleaned.split(separator: " ").map(String.init)
        let isQuestion = question.contains("؟") || question.contains("?")
            || words.first.map { ["ما", "ماذا", "متى", "أين", "وين", "هل", "كم", "كيف", "لماذا", "ليش", "وش", "ايش"].contains($0) } == true
        guard isQuestion else { return words.joined(separator: " ") }
        let kept = words.filter { !fillers.contains($0) }
        return (kept.isEmpty ? words : kept).joined(separator: " ")
    }

    private func search() async {
        let asked = trimmed
        guard asked.count >= 2 else {
            results = []
            searchedQuery = ""
            isSearching = false
            didFail = false
            return
        }
        guard asked != searchedQuery || didFail else { return }
        try? await Task.sleep(for: .milliseconds(350))
        guard !Task.isCancelled else { return }
        isSearching = true
        didFail = false
        do {
            let found = try await NewsService.searchResult(query: Self.searchTerms(from: asked))
            guard !Task.isCancelled else { return }
            results = found.articles
            total = found.total
            searchedQuery = asked
            SabqAnalytics.searchSucceeded(query: asked)
        } catch {
            guard !Task.isCancelled else { return }
            results = []
            didFail = true
        }
        isSearching = false
    }
}
