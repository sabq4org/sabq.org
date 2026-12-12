import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «مراجعة خبر»: keeps one navigation destination and swaps the child content
/// in place after a decision, so the review stack never grows recursively.
struct ArticleReviewView: View {
    let articleID: String
    @State private var currentArticleID: String

    init(articleID: String) {
        self.articleID = articleID
        _currentArticleID = State(initialValue: articleID)
    }

    var body: some View {
        ArticleReviewDetailView(articleID: currentArticleID) { nextID in
            currentArticleID = nextID
        }
        .id(currentArticleID)
    }
}

private struct ArticleReviewDetailView: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    let articleID: String
    let onOpenNext: (String) -> Void

    @State private var article: StaffPublisherArticleDetail?
    @State private var review: StaffPublisherReview?
    @State private var error: String?
    @State private var isDecisionInFlight = false
    @State private var confirmApprove = false
    @State private var showsReturn = false
    @AppStorage("publishers.autoAdvance") private var autoAdvance = true
    @State private var hasDecided = false
    @State private var nextArticleID: String?
    @State private var isFindingNext = false
    @State private var nextFailed = false

    var body: some View {
        ScrollView {
            if let article {
                content(article)
            } else if let error {
                PubEmptyState(title: "تعذر فتح الخبر", message: error) { Task { await load() } }
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 80)
            }
        }
        .background(DeskTheme.background)
        .environment(\.layoutDirection, .rightToLeft)
        .safeAreaInset(edge: .bottom) {
            if let article, isPending(article) {
                decisionBar
            } else if hasDecided {
                nextBar
            }
        }
        .navigationTitle("مراجعة خبر")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .task(id: articleID) { await load() }
        .task(id: presenceKey) { await keepPresenceWhileReviewing() }
        .confirmationDialog("اعتماد الخبر ونشره؟", isPresented: $confirmApprove, titleVisibility: .visible) {
            Button("اعتمد وانشر") { approve() }
            Button("إلغاء", role: .cancel) {}
        } message: {
            Text(article?.impact ?? "")
        }
        .sheet(isPresented: $showsReturn) {
            NoteSheet(title: "إعادة للوكالة",
                      prompt: "اكتب للوكالة ما يلزم تعديله. تصلها الملاحظة مع الخبر.",
                      actionTitle: "أعد الخبر",
                      minLength: 5,
                      suggestions: [
                          "يرجى إضافة مصدر موثوق للأرقام الواردة في الخبر.",
                          "يرجى مراجعة العنوان والتأكد من مطابقته للمحتوى.",
                          "يرجى تدقيق الأسماء والأرقام وإعادة إرسال الخبر.",
                          "يرجى استكمال المعلومات الأساسية وإعادة الإرسال."
                      ]) { note in
                guard beginDecision() else { return "يوجد قرار آخر قيد التنفيذ" }
                do {
                    _ = try await model.client.returnPublisherArticle(id: articleID, notes: note)
                    await decisionSucceeded(message: "أُعيد الخبر للوكالة")
                    return nil
                } catch {
                    endDecision()
                    if model.handle(error) { return nil }
                    return PublishersModel.message(for: error)
                }
            }
        }
    }

    private func isWaiting(_ article: StaffPublisherArticleDetail) -> Bool {
        article.canDecide && article.status == "draft" && article.publisherStatus == "pending"
    }

    private func isPending(_ article: StaffPublisherArticleDetail) -> Bool {
        model.canDecide && isWaiting(article) && !hasDecided
    }

    private func content(_ article: StaffPublisherArticleDetail) -> some View {
        VStack(alignment: .leading, spacing: DeskLayout.space16) {
            if let agency = article.agency {
                HStack(spacing: 10) {
                    AgencyAvatar(name: agency.agencyName, logoURL: agency.logoUrl, size: 40)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(agency.agencyName)
                            .deskText(DeskType.metaEmphasis)
                            .foregroundStyle(DeskTheme.textPrimary)
                        Text([article.authorName, article.categoryName].compactMap { $0 }.joined(separator: " · "))
                            .deskText(DeskType.meta)
                            .foregroundStyle(DeskTheme.textSecondary)
                    }
                    Spacer()
                    if let submitted = article.submittedAt { WaitChip(since: submitted) }
                }
            }

            if !hasDecided, let impact = article.impact {
                impactCard(impact, pending: isWaiting(article))
            }

            if !hasDecided, isWaiting(article), let reviewers = review?.reviewers {
                PublisherReviewPresenceCard(reviewers: reviewers.filter { $0.id != model.me?.id })
            }

            if let notes = article.publisherReviewNotes, !notes.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("ملاحظة سابقة للوكالة").deskText(DeskType.tag).foregroundStyle(DeskTheme.warning)
                    Text(notes).deskText(DeskType.excerpt).foregroundStyle(DeskTheme.textPrimary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(12)
                .background(DeskTheme.amberTint, in: RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).stroke(DeskTheme.amberOutline))
            }

            VStack(alignment: .leading, spacing: DeskLayout.space12) {
                if let url = article.imageUrl.flatMap(URL.init(string:)), url.scheme?.lowercased() == "https" {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image { image.resizable().scaledToFit() }
                        else { DeskTheme.surfaceMuted }
                    }
                    .frame(maxHeight: 240)
                    .frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .accessibilityLabel("الصورة الرئيسية للخبر")
                }
                Text(article.title)
                    .font(DeskFonts.app(size: 22, weight: .bold, relativeTo: .title2))
                    .foregroundStyle(DeskTheme.textPrimary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let subtitle = article.subtitle, !subtitle.isEmpty {
                    Text(subtitle)
                        .deskText(DeskType.excerpt)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                Divider().overlay(DeskTheme.hairline)
                PublisherReviewHTMLView(html: article.content)
            }
            .deskCard(radius: DeskRadius.large)

            if let previous = review?.previous {
                PublisherReviewComparison(previous: previous, currentTitle: article.title, currentContent: article.content)
            }

            if hasDecided {
                Label("نجح القرار. يمكنك فتح المادة التالية من الزر أدناه.", systemImage: "checkmark.circle.fill")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.success)
            } else if !isWaiting(article) {
                Label("هذا الخبر لم يعد بانتظار المراجعة.", systemImage: "checkmark.circle")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            } else if !model.canDecide {
                Label("القرار لمدير النظام. يمكنك القراءة فقط.", systemImage: "lock")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            }
        }
        .padding(DeskLayout.pageMargin)
        .padding(.bottom, 24)
    }

    private func impactCard(_ impact: String, pending: Bool) -> some View {
        let blocked = impact.contains("لن يمر") || impact.contains("نفد")
        return HStack(spacing: 10) {
            Image(systemName: blocked ? "exclamationmark.octagon.fill" : "creditcard.fill")
                .font(.system(size: 20))
                .foregroundStyle(blocked ? DeskTheme.danger : DeskTheme.link)
            VStack(alignment: .leading, spacing: 2) {
                Text(pending ? "أثر التعميد على الباقة" : "الباقة")
                    .deskText(DeskType.tag)
                    .foregroundStyle(DeskTheme.textSecondary)
                Text(impact)
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(blocked ? DeskTheme.danger : DeskTheme.textPrimary)
            }
            Spacer()
        }
        .padding(12)
        .background(blocked ? DeskTheme.danger.opacity(0.08) : DeskTheme.softBlue,
                    in: RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private var decisionBar: some View {
        VStack(spacing: 8) {
            Toggle("افتح الخبر التالي تلقائيًا بعد نجاح القرار", isOn: $autoAdvance)
                .font(DeskFonts.app(size: 13, weight: .medium))
                .tint(DeskTheme.success)
                .disabled(isDecisionInFlight)
            HStack(spacing: 10) {
                Button { guard !isDecisionInFlight else { return }; showsReturn = true } label: { Text("أعد للوكالة") }
                    .buttonStyle(DeskSecondaryButtonStyle())
                    .disabled(isDecisionInFlight)
                Button { guard !isDecisionInFlight else { return }; confirmApprove = true } label: {
                    HStack {
                        if isDecisionInFlight { ProgressView().tint(.white) }
                        Text("اعتمد وانشر")
                    }
                }
                .buttonStyle(DeskPrimaryButtonStyle())
                .disabled(isDecisionInFlight || article?.impact?.contains("لن يمر") == true)
            }
        }
        .padding(.horizontal, DeskLayout.pageMargin)
        .padding(.vertical, 10)
        .background(.regularMaterial)
    }

    private var nextBar: some View {
        VStack(spacing: 8) {
            Toggle("افتح الخبر التالي تلقائيًا", isOn: $autoAdvance)
                .font(DeskFonts.app(size: 13, weight: .medium))
                .tint(DeskTheme.success)
            if isFindingNext {
                ProgressView("نبحث عن خبر بانتظار المراجعة…")
                    .font(DeskFonts.app(size: 13))
            } else if nextFailed {
                Button("تعذر تحميل الخبر التالي · أعد المحاولة") { Task { await findNext() } }
                    .deskText(DeskType.metaEmphasis).frame(minHeight: 44)
            } else if nextArticleID == nil {
                Text("لا توجد مواد أخرى بانتظار المراجعة")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            } else {
                Button("التالي") { openNext() }
                    .buttonStyle(DeskPrimaryButtonStyle())
                    .frame(maxWidth: .infinity)
            }
        }
        .padding(.horizontal, DeskLayout.pageMargin)
        .padding(.vertical, 10)
        .background(.regularMaterial)
    }

    private var presenceKey: String {
        let pending = article.map { isWaiting($0) } ?? false
        return "\(articleID):\(scenePhase == .active):\(pending):\(hasDecided)"
    }

    private func keepPresenceWhileReviewing() async {
        guard scenePhase == .active,
              model.canDecide,
              let currentArticle = article,
              isWaiting(currentArticle),
              !hasDecided else { return }

        await setPresence(active: true)
        while !Task.isCancelled {
            do { try await Task.sleep(for: .seconds(45)) } catch { break }
            guard !Task.isCancelled,
                  scenePhase == .active,
                  model.canDecide,
                  let currentArticle = article,
                  isWaiting(currentArticle),
                  !hasDecided else { break }
            await setPresence(active: true)
        }
        // A cancelled task is the cleanup path when the fixed child is
        // replaced, the app backgrounds, or the article is decided.
        Task { await setPresence(active: false) }
    }

    private func load() async {
        do {
            article = try await model.client.publisherArticle(id: articleID)
            do { review = try await model.client.publisherArticleReview(id: articleID) }
            catch { review = nil; model.handle(error) }
            error = nil
        } catch {
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }

    private func setPresence(active: Bool) async {
        do {
            let reviewers = try await model.client.setPublisherArticlePresence(id: articleID, active: active)
            if active { review?.reviewers = reviewers }
        } catch {
            // Presence is advisory. A temporary heartbeat failure must not
            // hide or block the material itself.
            if !active { return }
            _ = model.handle(error)
        }
    }

    private func beginDecision() -> Bool {
        guard !isDecisionInFlight, !hasDecided else { return false }
        isDecisionInFlight = true
        return true
    }

    private func endDecision() {
        isDecisionInFlight = false
    }

    private func approve() {
        guard beginDecision() else { return }
        Task {
            do {
                _ = try await model.client.approvePublisherArticle(id: articleID)
                await decisionSucceeded(message: "اعتُمد الخبر ونُشر")
            } catch {
                endDecision()
                model.fail(error)
                await load()
            }
        }
    }

    private func decisionSucceeded(message: String) async {
        endDecision()
        hasDecided = true
        model.didChange(message)
        await findNext()
        if autoAdvance, nextArticleID != nil { openNext() }
    }

    private func findNext() async {
        guard !isFindingNext else { return }
        isFindingNext = true
        nextFailed = false
        defer { isFindingNext = false }
        do {
            let page = try await model.client.publisherNews(filter: .pending, period: .all, limit: 30)
            nextArticleID = page.items.first {
                $0.id != articleID &&
                $0.status == "draft" &&
                $0.publisherStatus == "pending" &&
                $0.bucket == "pending"
            }?.id
        } catch {
            nextArticleID = nil
            if !model.handle(error) { nextFailed = true }
        }
    }

    private func openNext() {
        guard let nextArticleID, nextArticleID != articleID else { return }
        onOpenNext(nextArticleID)
    }
}
