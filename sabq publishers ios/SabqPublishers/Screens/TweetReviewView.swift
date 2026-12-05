import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// An agency tweet waiting for approval, through the desk's social endpoints.
struct TweetReviewView: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let postID: String

    @State private var detail: StaffSocialDetail?
    @State private var error: String?
    @State private var isPublishing = false
    @State private var confirmPublish = false
    @State private var showsReject = false

    var body: some View {
        ScrollView {
            if let detail {
                content(detail)
            } else if let error {
                PubEmptyState(title: "تعذر فتح التغريدة", message: error) { Task { await load() } }
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.top, 80)
            }
        }
        .background(DeskTheme.background)
        .safeAreaInset(edge: .bottom) {
            if let detail, detail.post.status.isActionable, !detail.isWithdrawnBySender,
               model.canPublishTweets || model.canRejectTweets {
                decisionBar
            }
        }
        .navigationTitle("تغريدة وكالة")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .task { await load() }
        .confirmationDialog("نشر التغريدة على حساب سبق في X؟", isPresented: $confirmPublish,
                            titleVisibility: .visible) {
            Button("انشر الآن") { publish() }
            Button("إلغاء", role: .cancel) {}
        }
        .sheet(isPresented: $showsReject) {
            NoteSheet(title: "رفض التغريدة",
                      prompt: "سبب الرفض يصل للوكالة.",
                      actionTitle: "ارفض",
                      minLength: 3,
                      destructive: true) { reason in
                do {
                    _ = try await model.client.rejectSocialPost(id: postID, reason: reason)
                    model.didChange("رُفضت التغريدة")
                    dismiss()
                    return nil
                } catch {
                    if model.handle(error) { return nil }
                    return PublishersModel.message(for: error)
                }
            }
        }
    }

    private func content(_ detail: StaffSocialDetail) -> some View {
        VStack(alignment: .leading, spacing: DeskLayout.space16) {
            if let agency = detail.agency {
                HStack(spacing: 10) {
                    AgencyAvatar(name: agency.name ?? "وكالة", logoURL: nil, size: 40)
                    Text(agency.name ?? "وكالة")
                        .deskText(DeskType.metaEmphasis)
                        .foregroundStyle(DeskTheme.textPrimary)
                    Spacer()
                    PubTag(text: statusLabel(detail), tone: detail.post.status.isActionable ? .warning : .neutral)
                }
            }
            VStack(alignment: .leading, spacing: DeskLayout.space12) {
                HStack(spacing: 8) {
                    Image("SabqLogo")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 34, height: 34)
                        .clipShape(Circle())
                        .accessibilityHidden(true)
                    Text("صحيفة سبق").deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textPrimary)
                }
                Text(detail.preview.composedText)
                    .deskText(DeskType.body)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if let url = (detail.preview.imageUrl ?? detail.post.imageUrl).flatMap(URL.init(string:)),
                   url.scheme == "https" {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() } else { DeskTheme.surfaceMuted }
                    }
                    .frame(height: 180)
                    .frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .accessibilityHidden(true)
                }
                HStack {
                    Text(verbatim: "\(detail.preview.weightedLength) / \(detail.preview.maxLength)")
                        .monospacedDigit()
                        .environment(\.layoutDirection, .leftToRight)
                    if !detail.preview.valid {
                        Text("أطول من المسموح").foregroundStyle(DeskTheme.danger)
                    }
                }
                .deskText(DeskType.timestamp)
                .foregroundStyle(DeskTheme.textTertiary)
            }
            .deskCard(radius: DeskRadius.large)

            if let article = detail.article, let title = article.title {
                Label(title, systemImage: "link")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .lineLimit(2)
            }
        }
        .padding(DeskLayout.pageMargin)
    }

    private func statusLabel(_ detail: StaffSocialDetail) -> String {
        if detail.isWithdrawnBySender { return "سحبتها الوكالة" }
        switch detail.post.status {
        case .draft: return "بانتظار الموافقة"
        case .scheduled: return "مجدولة"
        case .processing: return "قيد النشر"
        case .published: return "نُشرت"
        case .failed: return "تعذر النشر"
        case .canceled: return "مرفوضة"
        case .unknown: return "—"
        }
    }

    private var decisionBar: some View {
        HStack(spacing: 10) {
            if model.canRejectTweets {
                Button { showsReject = true } label: { Text("ارفض") }
                    .buttonStyle(DeskSecondaryButtonStyle(destructive: true))
            }
            if model.canPublishTweets {
                Button { confirmPublish = true } label: {
                    HStack {
                        if isPublishing { ProgressView().tint(.white) }
                        Text("انشر على X")
                    }
                }
                .buttonStyle(DeskPrimaryButtonStyle())
                .disabled(isPublishing || detail?.preview.valid == false)
            }
        }
        .padding(.horizontal, DeskLayout.pageMargin)
        .padding(.vertical, 10)
        .background(.regularMaterial)
    }

    private func load() async {
        do {
            detail = try await model.client.socialPost(id: postID)
            error = nil
        } catch {
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }

    private func publish() {
        isPublishing = true
        Task {
            defer { isPublishing = false }
            do {
                _ = try await model.client.publishSocialPost(id: postID)
                model.didChange("نُشرت التغريدة")
                dismiss()
            } catch {
                model.fail(error)
                await load()
            }
        }
    }
}
