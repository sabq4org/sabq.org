import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «مراجعة خبر»: the agency's story as it will be published, what approval
/// costs the package, and the two decisions (approve / return with a note).
struct ArticleReviewView: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let articleID: String

    @State private var article: StaffPublisherArticleDetail?
    @State private var error: String?
    @State private var isApproving = false
    @State private var confirmApprove = false
    @State private var showsReturn = false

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
        .safeAreaInset(edge: .bottom) {
            if let article, isPending(article) { decisionBar(article) }
        }
        .navigationTitle("مراجعة خبر")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .task { await load() }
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
                      minLength: 5) { note in
                do {
                    _ = try await model.client.returnPublisherArticle(id: articleID, notes: note)
                    model.didChange("أُعيد الخبر للوكالة")
                    dismiss()
                    return nil
                } catch {
                    if model.handle(error) { return nil }
                    return PublishersModel.message(for: error)
                }
            }
        }
    }

    /// The story still waits for Sabq (server-side state).
    private func isWaiting(_ article: StaffPublisherArticleDetail) -> Bool {
        article.canDecide && article.status == "draft" && article.publisherStatus == "pending"
    }

    /// Waiting, and this member may decide (admin roles).
    private func isPending(_ article: StaffPublisherArticleDetail) -> Bool {
        model.canDecide && isWaiting(article)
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

            if let impact = article.impact {
                impactCard(impact, pending: isWaiting(article))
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
                if let url = article.imageUrl.flatMap(URL.init(string:)), url.scheme == "https" {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image {
                            image.resizable().scaledToFill()
                        } else {
                            DeskTheme.surfaceMuted
                        }
                    }
                    .frame(height: 200)
                    .frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .accessibilityHidden(true)
                }
                Text(article.title)
                    .font(DeskFonts.app(size: 22, weight: .bold, relativeTo: .title2))
                    .foregroundStyle(DeskTheme.textPrimary)
                if let subtitle = article.subtitle, !subtitle.isEmpty {
                    Text(subtitle).deskText(DeskType.excerpt).foregroundStyle(DeskTheme.textSecondary)
                }
                Divider().overlay(DeskTheme.hairline)
                ForEach(Array(PubHTML.paragraphs(article.content).enumerated()), id: \.offset) { _, paragraph in
                    Text(paragraph)
                        .deskText(DeskType.body)
                        .foregroundStyle(DeskTheme.textPrimary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .deskCard(radius: DeskRadius.large)

            if !isWaiting(article) {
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

    private func decisionBar(_ article: StaffPublisherArticleDetail) -> some View {
        HStack(spacing: 10) {
            Button { showsReturn = true } label: { Text("أعد للوكالة") }
                .buttonStyle(DeskSecondaryButtonStyle())
            Button { confirmApprove = true } label: {
                HStack {
                    if isApproving { ProgressView().tint(.white) }
                    Text("اعتمد وانشر")
                }
            }
            .buttonStyle(DeskPrimaryButtonStyle())
            .disabled(isApproving)
        }
        .padding(.horizontal, DeskLayout.pageMargin)
        .padding(.vertical, 10)
        .background(.regularMaterial)
    }

    private func load() async {
        do {
            article = try await model.client.publisherArticle(id: articleID)
            error = nil
        } catch {
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }

    private func approve() {
        isApproving = true
        Task {
            defer { isApproving = false }
            do {
                _ = try await model.client.approvePublisherArticle(id: articleID)
                model.didChange("اعتُمد الخبر ونُشر")
                dismiss()
            } catch {
                model.fail(error)
                await load()
            }
        }
    }
}
