import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// Rejection reasons are shortcuts, not fixed text: the reviewer can select a
/// reason and add or edit the note before sending it to the agency.
struct SocialRejectionSheet: View {
    let submit: (String) async -> String?

    @Environment(\.dismiss) private var dismiss
    @State private var preset: SocialRejectionPreset?
    @State private var note = ""
    @State private var isBusy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space12) {
                    Text("اختر سببًا جاهزًا أو اكتب سببًا مخصصًا. يمكنك تعديل النص قبل الرفض.")
                        .deskText(DeskType.excerpt)
                        .foregroundStyle(DeskTheme.textSecondary)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 145), spacing: 8)], spacing: 8) {
                        ForEach(SocialRejectionPreset.allCases) { item in
                            Button {
                                preset = preset == item ? nil : item
                            } label: {
                                Text(item.title)
                                    .font(DeskFonts.app(size: 14, weight: .semibold))
                                    .foregroundStyle(preset == item ? .white : DeskTheme.textPrimary)
                                    .frame(maxWidth: .infinity, minHeight: 42)
                                    .padding(.horizontal, 8)
                                    .background(preset == item ? DeskTheme.selectedFill : DeskTheme.chipGrey,
                                                in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(preset == item ? .isSelected : [])
                        }
                    }
                    TextEditor(text: $note)
                        .font(DeskFonts.app(size: 16))
                        .scrollContentBackground(.hidden)
                        .padding(10)
                        .frame(minHeight: 150)
                        .background(DeskTheme.surface, in: RoundedRectangle(cornerRadius: DeskRadius.medium))
                        .overlay(RoundedRectangle(cornerRadius: DeskRadius.medium).stroke(DeskTheme.outline))
                        .environment(\.layoutDirection, .rightToLeft)
                    Text(verbatim: "\(reason.count) / 1000")
                        .deskText(DeskType.timestamp)
                        .foregroundStyle(DeskTheme.textTertiary)
                        .environment(\.layoutDirection, .leftToRight)
                        .frame(maxWidth: .infinity, alignment: .trailing)
                    if let error { PubErrorLine(message: error) }
                    Button {
                        send()
                    } label: {
                        HStack {
                            if isBusy { ProgressView().tint(.white) }
                            Text("ارفض التغريدة")
                        }
                    }
                    .buttonStyle(DeskPrimaryButtonStyle(destructive: true))
                    .disabled(isBusy || reason.count < 3)
                }
                .padding(DeskLayout.pageMargin)
            }
            .background(DeskTheme.background)
            .environment(\.layoutDirection, .rightToLeft)
            .navigationTitle("رفض التغريدة")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("إلغاء") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private var reason: String {
        SocialRejectionPreset.composeReason(preset: preset, note: note) ?? ""
    }

    private func send() {
        let composed = reason
        guard composed.count >= 3, !isBusy else { return }
        isBusy = true
        error = nil
        Task {
            let failure = await submit(composed)
            isBusy = false
            if let failure { error = failure } else { dismiss() }
        }
    }
}
