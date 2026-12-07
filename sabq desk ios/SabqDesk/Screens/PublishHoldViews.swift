import SabqDeskDesign
import SabqDeskKit
import SwiftUI

// «بانتظار قرارك» (approved mockup 2026-12-07): news an editor asked to publish
// with a banned word in it, saved as a draft for the editor-in-chief. The card
// opens the same news preview, which then shows the hold banner and the hold
// buttons (انشر الآن · اعتمد الجدولة · أعده للمحرر · احذف).

/// A held draft in the «الأخبار» list.
struct HeldNewsCard: View {
    let hold: StaffPublishHoldItem

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: DeskLayout.space8) {
                HStack(spacing: 6) {
                    Image(systemName: "hand.raised.fill").font(.system(size: 10, weight: .bold))
                    Text("محجوز لكلمة محظورة")
                }
                .deskText(DeskType.tag)
                .foregroundStyle(DeskTone.warning.ink)
                .padding(.horizontal, 10)
                .padding(.vertical, 4)
                .background(DeskTone.warning.fill, in: Capsule())
                if let at = hold.createdAt {
                    Text(NewsCopy.since(at))
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textTertiary)
                }
                Spacer(minLength: 0)
            }
            Text(hold.displayTitle)
                .deskText(DeskRowType.subjectStrong)
                .foregroundStyle(DeskTheme.textPrimary)
                .lineLimit(3)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
            if !hold.words.isEmpty {
                HStack(spacing: 6) {
                    ForEach(hold.words.prefix(3), id: \.self) { word in
                        Text(word)
                            .deskText(DeskType.tag)
                            .foregroundStyle(DeskTone.warning.ink)
                            .padding(.horizontal, 9)
                            .padding(.vertical, 3)
                            .overlay(Capsule().strokeBorder(DeskTone.warning.ink.opacity(0.35), lineWidth: 1))
                    }
                    if hold.words.count > 3 {
                        Text(verbatim: "+\(hold.words.count - 3)")
                            .deskText(DeskType.meta)
                            .foregroundStyle(DeskTheme.textTertiary)
                    }
                }
            }
            Text(detailLine)
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
                .lineLimit(1)
        }
        .deskRowCard(padding: 14)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("يفتح الخبر لتقرر فيه")
    }

    private var detailLine: String {
        var parts: [String] = []
        if let name = hold.requesterLine { parts.append("طلب نشره \(name)") }
        if let at = hold.requestedScheduledAt { parts.append("طلب جدولته \(RiyadhTime.displayString(at))") }
        return parts.isEmpty ? "ينتظر قرارك" : parts.joined(separator: " · ")
    }
}

/// The amber banner on top of a held article.
struct PublishHoldBanner: View {
    let hold: StaffPublishHold

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Label("محجوز لكلمة محظورة · ينتظر قرار رئيس التحرير", systemImage: "hand.raised.fill")
                .deskText(DeskType.metaEmphasis)
            if !hold.wordsLine.isEmpty {
                Text(hold.wordsLine)
                    .deskText(DeskType.meta)
            }
            if let line = requestLine {
                Text(line)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            }
        }
        .foregroundStyle(DeskTone.warning.ink)
        .padding(.horizontal, DeskLayout.space12)
        .padding(.vertical, DeskLayout.space8 + 2)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(DeskTone.warning.fill, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    private var requestLine: String? {
        var parts: [String] = []
        if let name = hold.actorName, !name.isEmpty { parts.append("طلب نشره \(name)") }
        if let at = hold.requestedScheduledAt {
            parts.append(hold.canApproveSchedule() ? "في \(RiyadhTime.displayString(at))" : "موعده المطلوب مضى")
        }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}

/// «أعده للمحرر»: quick reasons plus an optional note.
struct HoldReturnSheet: View {
    @Environment(\.dismiss) private var dismiss
    let requester: String?
    let onConfirm: (String?) -> Void

    @State private var reasons: Set<StaffPublishHoldReturnReason> = []
    @State private var note = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    ForEach(StaffPublishHoldReturnReason.allCases) { reason in
                        Button {
                            if reasons.contains(reason) { reasons.remove(reason) } else { reasons.insert(reason) }
                        } label: {
                            HStack {
                                Text(reason.rawValue)
                                    .deskText(DeskType.excerpt)
                                    .foregroundStyle(DeskTheme.textPrimary)
                                Spacer()
                                if reasons.contains(reason) {
                                    Image(systemName: "checkmark")
                                        .foregroundStyle(DeskInk.link)
                                }
                            }
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                } header: {
                    Text("السبب")
                }

                Section {
                    TextField("ملاحظة إضافية (اختيارية)", text: $note, axis: .vertical)
                        .lineLimit(2...6)
                        .deskText(DeskType.excerpt)
                        .onChange(of: note) { _, value in
                            if value.count > 400 { note = String(value.prefix(400)) }
                        }
                } footer: {
                    Text("يبقى الخبر مسودة، ويصل \(requester ?? "المحرر") تنبيه بالسبب ليعدّله ويطلب النشر من جديد.")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                }

                Section {
                    Button("أعده للمحرر") {
                        let ordered = StaffPublishHoldReturnReason.allCases.filter { reasons.contains($0) }
                        onConfirm(StaffPublishHoldReturnReason.note(reasons: ordered, text: note))
                        dismiss()
                    }
                    .buttonStyle(DeskPrimaryButtonStyle())
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                }
            }
            .navigationTitle("إعادة الخبر للمحرر")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { dismiss() } }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
