import SwiftUI

/// مراجعة طلب تعديل من المراسل: كل حقل بقبله وبعده، واختيار ما يُطبَّق،
/// وسطر «تحديث:» اختياري، وإعادة توليد الموجز والسيو، أو الرفض مع سبب.
/// نفس خدمة الويب و«مكتب سبق» (/editorial/news/edit-requests/:id).
struct EditRequestReviewView: View {
    let id: String

    @State private var review: EditRequestReview?
    @State private var error: EditorialError?
    @State private var selected: Set<EditRequestField> = []
    @State private var updateLine = ""
    @State private var regenerate = true
    @State private var busy = false
    @State private var actionError: String?
    @State private var showReject = false
    @State private var rejectReason = ""
    @State private var doneMessage: String?
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        ScrollView(showsIndicators: false) {
            VStack(alignment: .leading, spacing: 12) {
                EdHeaderCard(title: "استعراض طلب تعديل", status: statusLabel, tone: statusTone) { dismiss() }
                if let review {
                    content(review)
                } else {
                    EditorialStatusView(error: error, loading: error == nil) { Task { await load() } }
                }
            }
            .padding(.horizontal, 14)
            .padding(.top, 4)
            .padding(.bottom, 24)
        }
        .background(Dash.canvas.ignoresSafeArea())
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if let review { actionBar(review) }
        }
        .sabqRTL()
        .toolbar(.hidden, for: .navigationBar)
        .task { await load() }
        .sheet(isPresented: $showReject) { rejectSheet }
    }

    private var statusLabel: String? {
        guard let review else { return nil }
        if doneMessage != nil { return "أُغلق" }
        if review.request.isPending { return "بانتظار قرارك" }
        return review.request.status == "approved" ? "معتمد" : "مغلق"
    }

    private var statusTone: Dash.Tone {
        guard let review, doneMessage == nil else { return .gray }
        if review.request.isPending { return .amber }
        return review.request.status == "approved" ? .green : .gray
    }

    @ViewBuilder
    private func content(_ review: EditRequestReview) -> some View {
        EdCard {
            Text([review.request.requesterName,
                  EditorialText.relative(review.request.createdAt),
                  review.article.status == "published" ? "على خبر منشور" : "على مسودة"]
                .filter { !$0.isEmpty }.joined(separator: " · "))
                .font(SabqFonts.app(size: 12.5))
                .foregroundStyle(Ed.muted)
            Text(review.article.title)
                .font(SabqFonts.app(size: 18, weight: .bold))
                .foregroundStyle(Ed.ink)
                .fixedSize(horizontal: false, vertical: true)
            if review.request.urgent {
                Text("عاجل")
                    .font(SabqFonts.app(size: 11.5, weight: .semibold))
                    .foregroundStyle(Dash.Tone.red.fg)
                    .padding(.horizontal, 10).padding(.vertical, 2)
                    .background(Capsule().fill(Dash.Tone.red.bg))
            }
            if let note = review.request.note, !note.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    Text("سبب المراسل")
                        .font(SabqFonts.app(size: 12))
                        .foregroundStyle(Ed.faint)
                    Text("«\(note)»")
                        .font(SabqFonts.app(size: 14))
                        .foregroundStyle(Ed.ink)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Ed.well))
            }
        }

        if !review.fields.isEmpty {
            EdCard(title: "التعديلات", trailing: review.request.isPending ? "المس لاختيار ما يُطبَّق" : nil) {
                VStack(spacing: 0) {
                    ForEach(review.fields) { field in
                        if field != review.fields.first { EdHairline() }
                        fieldRow(field, review: review)
                    }
                }
            }
        }

        if review.request.isPending && !review.fields.isEmpty {
            EdCard(title: "عند الاعتماد") {
                EdFieldLabel(text: "سطر «تحديث:» للقارئ (اختياري)")
                EdWellField(placeholder: "تحديث: عُدّل … وفق …", text: $updateLine, lines: 1...3)
                EdToggleRow(title: "أعد توليد الموجز والسيو", isOn: $regenerate, divider: false)
            }
        }

        if review.hasMissingParagraphs {
            Text("بعض الفقرات تغيّرت في الخبر منذ الطلب، ولن تُطبَّق إلا من محرر الويب.")
                .font(SabqFonts.app(size: 12.5, weight: .semibold))
                .foregroundStyle(Dash.Tone.amber.fg)
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(Dash.Tone.amber.bg))
        }
    }

    private func fieldRow(_ field: EditRequestField, review: EditRequestReview) -> some View {
        let isOn = selected.contains(field)
        return Button {
            guard review.request.isPending else { return }
            if isOn { selected.remove(field) } else { selected.insert(field) }
        } label: {
            HStack(alignment: .top, spacing: SabqLayout.space12) {
                Image(systemName: isOn ? "checkmark.circle.fill" : "circle")
                    .font(SabqFonts.app(size: 20, weight: .regular))
                    .foregroundStyle(isOn ? Dash.blue : Ed.line)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: SabqLayout.space4) {
                    Text(field.title)
                        .font(SabqFonts.app(size: 12.5, weight: .semibold))
                        .foregroundStyle(Ed.muted)
                    fieldBody(field, review: review)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.vertical, SabqLayout.space12)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }

    @ViewBuilder
    private func fieldBody(_ field: EditRequestField, review: EditRequestReview) -> some View {
        let proposed = review.request.proposed
        switch field {
        case .title:
            beforeAfter(review.article.title, proposed.title)
        case .subtitle:
            beforeAfter(review.article.subtitle, proposed.subtitle)
        case .content:
            ForEach(review.contentEdits, id: \.self) { edit in
                beforeAfter(edit.before, edit.after.isEmpty ? "(حذف الفقرة)" : edit.after)
                if !edit.found {
                    Text("الفقرة لم تعد موجودة في الخبر")
                        .sabqText(SabqType.timestamp)
                        .foregroundStyle(SabqTheme.warning)
                }
            }
            if let append = proposed.appendParagraph, !append.isEmpty {
                Text("فقرة جديدة: \(append)")
                    .sabqText(SabqType.excerpt)
                    .foregroundStyle(SabqTheme.success)
                    .fixedSize(horizontal: false, vertical: true)
            }
        case .imageUrl:
            HStack(spacing: SabqLayout.space8) {
                EditorialThumbnail(url: EditorialURL.https(review.article.imageUrl), size: 56).opacity(0.5)
                Image(systemName: "arrow.left").foregroundStyle(SabqTheme.textTertiary)
                EditorialThumbnail(url: EditorialURL.https(proposed.imageUrl), size: 56)
            }
        case .albumImages:
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: SabqLayout.space8) {
                    ForEach(proposed.albumAdd ?? [], id: \.self) { url in
                        EditorialThumbnail(url: EditorialURL.https(url), size: 56)
                    }
                }
            }
        case .unknown:
            EmptyView()
        }
    }

    /// «قبل» مشطوب على خلفية حمراء هادئة، و«بعد» على خلفية خضراء.
    private func beforeAfter(_ before: String?, _ after: String?) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if let before, !before.isEmpty {
                Text(before)
                    .font(SabqFonts.app(size: 14))
                    .foregroundStyle(Dash.Tone.red.fg.opacity(0.8))
                    .strikethrough()
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 10).padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Dash.Tone.red.bg))
            }
            if let after, !after.isEmpty {
                Text(after)
                    .font(SabqFonts.app(size: 14, weight: .semibold))
                    .foregroundStyle(Dash.Tone.green.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 10).padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Dash.Tone.green.bg))
            }
        }
    }

    @ViewBuilder
    private func actionBar(_ review: EditRequestReview) -> some View {
        VStack(spacing: 0) {
            if let actionError, doneMessage == nil {
                Text(actionError)
                    .font(SabqFonts.app(size: 12.5, weight: .semibold))
                    .foregroundStyle(Dash.Tone.red.fg)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    .background(Dash.Tone.red.bg)
            }
            if let doneMessage {
                Label(doneMessage, systemImage: "checkmark.circle.fill")
                    .font(SabqFonts.app(size: 14.5, weight: .bold))
                    .foregroundStyle(Dash.Tone.green.fg)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background(Dash.Tone.green.bg.ignoresSafeArea(edges: .bottom))
            } else if review.request.isPending {
                if review.fields.isEmpty {
                    // طلب قديم بملاحظة فقط: اعتماده لا يغيّر شيئًا في الخبر ويبلّغ
                    // المراسل أنه اعتُمد. الخادم يرفض هذه الطلبات من 12-07.
                    EdBottomBar(
                        meta: "ملاحظة بلا تعديل في الخبر. ارفضها واطلب من المراسل أن يعدّل الخبر نفسه.",
                        primaryTitle: "ارفض مع سبب",
                        primaryDisabled: busy,
                        onPrimary: { showReject = true }
                    )
                } else {
                    EdBottomBar(
                        ready: "\(selected.count)/\(review.fields.count)",
                        meta: "المحدد فقط يُطبَّق",
                        secondaryTitle: "ارفض",
                        onSecondary: { showReject = true },
                        primaryTitle: EditRequestReview.approveTitle(selected: selected.count, total: review.fields.count),
                        primaryLoading: busy,
                        primaryDisabled: selected.isEmpty,
                        onPrimary: { Task { await approve(review) } }
                    )
                }
            } else {
                Text(review.request.status == "approved" ? "اعتُمد هذا الطلب" : "أُغلق هذا الطلب")
                    .font(SabqFonts.app(size: 13.5, weight: .semibold))
                    .foregroundStyle(Ed.muted)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background(Ed.card.ignoresSafeArea(edges: .bottom))
            }
        }
    }

    private var rejectSheet: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: SabqLayout.space16) {
                Text("السبب يصل للمراسل مع الإشعار.")
                    .sabqText(SabqType.meta)
                    .foregroundStyle(SabqTheme.textSecondary)
                EdWellField(placeholder: "سبب الرفض", text: $rejectReason, lines: 3...8)
                EditorialActionButton(title: "ارفض الطلب", style: .danger, busy: busy,
                                      enabled: rejectReason.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3) {
                    Task { await reject() }
                }
                Spacer()
            }
            .padding(SabqLayout.pageMargin)
            .navigationTitle("رفض الطلب")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { showReject = false } } }
            .sabqRTL()
        }
        .presentationDetents([.medium, .large])
    }

    private func load() async {
        do {
            let data = try await EditorialAPI.editRequestReview(id: id)
            review = data
            selected = Set(data.fields)
            error = nil
        } catch let e as EditorialError {
            error = e
        } catch {
            self.error = .message(error.localizedDescription)
        }
    }

    private func approve(_ review: EditRequestReview) async {
        busy = true
        defer { busy = false }
        let all = selected.count == review.fields.count
        let ordered = review.fields.filter { selected.contains($0) }
        do {
            let result = try await EditorialAPI.approveEditRequest(
                id: id, fields: all ? nil : ordered, updateLine: updateLine, regenerate: regenerate
            )
            actionError = nil
            doneMessage = result.regenerating == true ? "طُبّق التعديل، والموجز والسيو قيد التوليد" : "طُبّق التعديل"
        } catch {
            actionError = error.localizedDescription
        }
    }

    private func reject() async {
        busy = true
        defer { busy = false }
        do {
            try await EditorialAPI.rejectEditRequest(id: id, reason: rejectReason.trimmingCharacters(in: .whitespacesAndNewlines))
            actionError = nil
            showReject = false
            doneMessage = "رُفض الطلب وأُبلغ المراسل"
        } catch {
            actionError = error.localizedDescription
            showReject = false
        }
    }
}
