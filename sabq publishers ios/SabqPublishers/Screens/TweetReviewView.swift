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
    @State private var isDecisionInFlight = false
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
        .environment(\.layoutDirection, .rightToLeft)
        .safeAreaInset(edge: .bottom) {
            if let detail, !detail.isWithdrawnBySender {
                let actions = model.capabilities.socialActions(for: detail.post.status)
                if !actions.isEmpty { decisionBar(actions: actions) }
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
            SocialRejectionSheet { reason in
                guard beginDecision() else { return "يوجد قرار آخر قيد التنفيذ" }
                do {
                    _ = try await model.client.rejectSocialPost(id: postID, reason: reason)
                    model.didChange("رُفضت التغريدة")
                    endDecision()
                    dismiss()
                    return nil
                } catch {
                    endDecision()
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
                    PubTag(text: statusLabel(detail), tone: statusTone(detail))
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
                    .environment(\.layoutDirection, .rightToLeft)
                if let url = (detail.preview.imageUrl ?? detail.post.imageUrl).flatMap(URL.init(string:)),
                   url.scheme?.lowercased() == "https" {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image { image.resizable().scaledToFit() } else { DeskTheme.surfaceMuted }
                    }
                    .frame(maxHeight: 220)
                    .frame(maxWidth: .infinity)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .accessibilityLabel("صورة التغريدة")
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

            if detail.post.status == .failed {
                failureCard(detail)
            }

            if let article = detail.article, let title = article.title {
                Label(title, systemImage: "link")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .lineLimit(2)
            }
        }
        .padding(DeskLayout.pageMargin)
    }

    private func failureCard(_ detail: StaffSocialDetail) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("فشل النشر على X", systemImage: "exclamationmark.triangle.fill")
                .deskText(DeskType.metaEmphasis)
                .foregroundStyle(DeskTheme.danger)
            if let lastError = detail.post.lastError, !lastError.isEmpty {
                Text(lastError)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            if let attempt = detail.attempts.sorted(by: { $0.createdAt > $1.createdAt }).first {
                if detail.post.lastError?.isEmpty != false, let reason = attempt.errorMessage, !reason.isEmpty {
                    Text(reason).deskText(DeskType.meta).foregroundStyle(DeskTheme.textSecondary)
                }
                Text("آخر محاولة " + PubDate.day(attempt.createdAt) + " · \u{2066}" + PubDate.time(attempt.createdAt) + "\u{2069}")
                    .deskText(DeskType.timestamp).foregroundStyle(DeskTheme.textSecondary)
                if attempt.retryable == true {
                    Text("يمكن إعادة المحاولة من زر «أعد النشر على X» بعد التأكد من صحة النص.")
                        .deskText(DeskType.timestamp)
                        .foregroundStyle(DeskTheme.link)
                        .frame(maxWidth: .infinity, alignment: .leading)
                } else if attempt.retryable == false {
                    Text("راجع سبب الرفض أعلاه وعدّل المقترح من مصدره قبل إعادة المحاولة.")
                        .deskText(DeskType.timestamp)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                Text("لم يسجل الخادم محاولة تفصيلية لهذا الفشل.")
                    .deskText(DeskType.timestamp)
                    .foregroundStyle(DeskTheme.textSecondary)
                Text("يمكنك إعادة المحاولة إذا كان المقترح صالحًا للنشر.")
                    .deskText(DeskType.timestamp)
                    .foregroundStyle(DeskTheme.link)
            }
            if !detail.preview.valid {
                Text("لا يمكن إعادة النشر قبل تقصير النص إلى الحد المسموح.")
                    .deskText(DeskType.timestamp)
                    .foregroundStyle(DeskTheme.danger)
            }
        }
        .padding(12)
        .background(DeskTheme.danger.opacity(0.08), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(DeskTheme.danger.opacity(0.25)))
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

    private func statusTone(_ detail: StaffSocialDetail) -> DeskTone {
        switch detail.post.status {
        case .failed: return .danger
        case .published: return .success
        case .canceled: return .neutral
        default: return .warning
        }
    }

    private func decisionBar(actions: SocialActionSet) -> some View {
        HStack(spacing: 10) {
            if actions.reject {
                Button { guard !isDecisionInFlight else { return }; showsReject = true } label: { Text("ارفض") }
                    .buttonStyle(DeskSecondaryButtonStyle(destructive: true))
                    .disabled(isDecisionInFlight)
            }
            if actions.publish {
                Button { guard !isDecisionInFlight else { return }; confirmPublish = true } label: {
                    HStack {
                        if isDecisionInFlight { ProgressView().tint(.white) }
                        Text(detail?.post.status == .failed ? "أعد النشر على X" : "انشر على X")
                    }
                }
                .buttonStyle(DeskPrimaryButtonStyle())
                .disabled(isDecisionInFlight || detail?.preview.valid == false)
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

    private func beginDecision() -> Bool {
        guard !isDecisionInFlight else { return false }
        isDecisionInFlight = true
        return true
    }

    private func endDecision() { isDecisionInFlight = false }

    private func publish() {
        guard beginDecision() else { return }
        Task {
            do {
                _ = try await model.client.publishSocialPost(id: postID)
                model.didChange("نُشرت التغريدة")
                endDecision()
                dismiss()
            } catch {
                endDecision()
                model.fail(error)
                await load()
            }
        }
    }
}
