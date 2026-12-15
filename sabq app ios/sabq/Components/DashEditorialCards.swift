import SwiftUI

/// بند «بانتظار قرارك» (خبر مراسل أو طلب تعديل) بشكل بطاقة اللوحة الواحدة،
/// لمدير المحتوى والمدير العام معًا.
struct EditorialQueueCard: View {
    let item: EditorialNewsItem

    var body: some View {
        switch item {
        case .draft(let draft):
            DashCard(
                pills: Self.draftPills(draft),
                title: draft.title,
                meta: [draft.reporterName, draft.categoryName,
                       draft.albumCount > 0 ? "\(draft.albumCount + 1) صور" : nil,
                       EditorialText.relative(draft.submittedAt)]
                    .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "),
                extra: {
                    if let lockedBy = draft.lockedBy {
                        DashNote(text: "مفتوح الآن عند \(lockedBy)")
                    }
                },
                actions: {
                    NavigationLink(value: SupervisorNewsPreviewRoute(id: draft.id)) {
                        DashActionLabel(title: "افتح وقرّر")
                    }
                    .buttonStyle(.plain)
                    Spacer(minLength: 0)
                }
            )
        case .editRequest(let request):
            DashCard(
                pills: Self.requestPills(request),
                title: request.title,
                meta: [request.requesterName, request.label ?? request.onWhat, EditorialText.relative(request.submittedAt)]
                    .compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
            ) {
                NavigationLink(value: EditRequestReviewRoute(id: request.id)) {
                    DashActionLabel(title: EditorialStates.reviewRequest)
                }
                .buttonStyle(.plain)
                Spacer(minLength: 0)
            }
        case .unknown:
            EmptyView()
        }
    }

    private static func draftPills(_ draft: EditorialNewsDraft) -> [(String, Dash.Tone)] {
        var out: [(String, Dash.Tone)] = [(draft.channel == .email ? "خبر بالبريد" : "خبر مراسل", .amber)]
        if draft.isBreaking { out.append(("عاجل", .red)) }
        return out
    }

    private static func requestPills(_ request: EditorialNewsEditRequest) -> [(String, Dash.Tone)] {
        var out: [(String, Dash.Tone)] = [("طلب تعديل", .blue)]
        if request.urgent { out.append(("عاجل", .red)) }
        return out
    }
}

/// «تصلني التنبيهات على» في «إعدادات اللوحة»: تلقائي، تطبيق سبق، مكتب سبق، الاثنان.
struct DashPushTargetRow: View {
    @Binding var me: EditorialMe?
    @State private var saving = false
    @State private var error: String?

    var body: some View {
        if let me {
            let current: EditorialPushTarget = me.pushTarget ?? .auto
            VStack(alignment: .leading, spacing: 0) {
                Menu {
                    Picker("تصلني على", selection: Binding(
                        get: { current },
                        set: { next in Task { await save(next) } }
                    )) {
                        ForEach(EditorialPushTarget.allCases) { option in
                            Text(option.title).tag(option)
                        }
                    }
                } label: {
                    DashSettingsRow(title: "تصلني التنبيهات على", value: current.title, busy: saving)
                }
                .disabled(saving)
                if let error {
                    Text(error)
                        .font(SabqFonts.app(size: 12))
                        .foregroundStyle(SabqTheme.warning)
                        .padding(.horizontal, 14)
                        .padding(.bottom, 10)
                }
            }
        }
    }

    private func save(_ target: EditorialPushTarget) async {
        guard me?.pushTarget != target else { return }
        saving = true
        error = nil
        defer { saving = false }
        do {
            let saved = try await EditorialAPI.setPushTarget(target)
            me?.pushTarget = saved
        } catch {
            self.error = error.localizedDescription
        }
    }
}
