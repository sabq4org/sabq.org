import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «طلب انضمام»: every detail of a join application, then the decision with
/// the web's approval settings (approved mockup 2026-12-07, screens 2–3).
struct ApplicationDetailView: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let application: StaffPublisherApplication

    @State private var endsAt = PubDay.oneYearFromToday()
    @State private var openWindow = false
    @State private var autoPublish = false
    @State private var isActive = true
    @State private var notes = ""
    @State private var confirmApprove = false
    @State private var rejecting = false
    @State private var busy = false
    @State private var actionToken = UUID()

    private var canAccept: Bool { !application.loginEmailInUse }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DeskLayout.space12) {
                header
                agencyGroup
                loginGroup
                if model.canDecide {
                    settingsGroup
                    if !canAccept {
                        PubErrorLine(message: "لا يمكن القبول قبل تغيير بريد الدخول: هو مستخدم في حساب آخر في سبق.")
                            .padding(.horizontal, 4)
                    }
                }
            }
            .padding(.horizontal, DeskLayout.pageMargin)
            .padding(.top, DeskLayout.space8)
            .padding(.bottom, model.canDecide ? 110 : DeskLayout.tabBarClearance)
        }
        .background(DeskTheme.background)
        .navigationTitle("طلب انضمام")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .safeAreaInset(edge: .bottom) { if model.canDecide { decisionBar } }
        .confirmationDialog("قبول الوكالة", isPresented: $confirmApprove, titleVisibility: .visible) {
            Button("اقبل وأنشئ الحساب") { approve() }
            Button("إلغاء", role: .cancel) {}
        } message: {
            Text("ينشأ حساب «\(application.agencyName)» ويصل بريد الدخول بكلمة مرور مؤقتة.")
        }
        .sheet(isPresented: $rejecting) {
            NoteSheet(title: "الاعتذار عن الطلب",
                      prompt: "يصل السبب للوكالة في بريد الاعتذار ويظهر في «السجل».",
                      actionTitle: "أرسل", minLength: 3, destructive: true, actionInToolbar: true) { reason in
                do {
                    _ = try await model.client.rejectPublisherApplication(id: application.id, reason: reason)
                    model.didChange("أُرسل الاعتذار")
                    dismiss()
                    return nil
                } catch {
                    if model.handle(error) { return nil }
                    return PublishersModel.message(for: error)
                }
            }
        }
    }

    // MARK: - Sections

    private var header: some View {
        HStack(spacing: 12) {
            AgencyAvatar(name: application.agencyName, logoURL: application.logoUrl, size: 64)
            VStack(alignment: .leading, spacing: 3) {
                Text(application.agencyName)
                    .deskText(DeskType.sectionHeading)
                    .foregroundStyle(DeskTheme.textPrimary)
                if let en = application.agencyNameEn, !en.isEmpty {
                    Text(verbatim: en)
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .environment(\.layoutDirection, .leftToRight)
                }
                HStack(spacing: 10) {
                    if let raw = application.logoUrl, let url = URL(string: raw), url.scheme?.hasPrefix("http") == true {
                        Link("الشعار بالحجم الكامل", destination: url)
                            .font(DeskFonts.app(size: 13, weight: .medium))
                            .foregroundStyle(DeskTheme.link)
                    }
                    if let ref = application.ref {
                        Text(verbatim: ref)
                            .deskText(DeskType.meta)
                            .monospacedDigit()
                            .foregroundStyle(DeskTheme.textSecondary)
                    }
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.top, 4)
    }

    private var agencyGroup: some View {
        PubGroup(title: "بيانات الوكالة") {
            PubRow(symbol: "person", title: "المسؤول", value: joined(application.contactPerson, application.contactPersonEn))
            PubRowDivider()
            PubRow(symbol: "envelope", title: "البريد", value: application.email, ltr: true)
            PubRowDivider()
            PubRow(symbol: "phone", title: "الجوال", value: application.phoneNumber, ltr: true)
            PubRowDivider()
            PubRow(symbol: "doc.text", title: "السجل التجاري", value: application.commercialRegistration, ltr: true)
            PubRowDivider()
            PubRow(symbol: "percent", title: "الرقم الضريبي", value: application.taxNumber, ltr: true)
            PubRowDivider()
            PubRow(symbol: "mappin.and.ellipse", title: "العنوان", value: application.address)
            PubRowDivider()
            PubRow(symbol: "clock", title: "تاريخ الطلب",
                   value: "\(PubDate.day(application.createdAt))، \(PubDate.time(application.createdAt))")
        }
    }

    private var loginGroup: some View {
        PubGroup(title: "حساب الدخول") {
            PubRow(symbol: "person", title: "الاسم",
                   value: [application.loginFirstName, application.loginLastName].compactMap { $0 }.joined(separator: " "))
            PubRowDivider()
            PubRow(symbol: "envelope", title: "بريد الدخول", value: application.loginEmail, ltr: true)
            PubRowDivider()
            PubRow(symbol: application.loginEmailInUse ? "exclamationmark.triangle" : "checkmark",
                   title: "فحص البريد",
                   value: application.loginEmailInUse ? "مستخدم في حساب آخر" : "غير مستخدم في سبق",
                   valueTone: application.loginEmailInUse ? .danger : .success)
        }
    }

    private var settingsGroup: some View {
        PubGroup(title: "عند القبول") {
            if !openWindow {
                PubDateRow(symbol: "calendar", title: "النشر متاح حتى", date: $endsAt, from: Date())
                PubRowDivider()
            }
            PubToggleRow(symbol: "infinity", title: "نشر مفتوح بلا تاريخ", isOn: $openWindow)
            PubRowDivider()
            PubToggleRow(symbol: "bolt", title: "نشر فوري بدون مراجعة", isOn: $autoPublish)
            PubRowDivider()
            PubToggleRow(symbol: "circle.fill", title: "الحساب نشط", isOn: $isActive)
            PubRowDivider()
            PubNotesField(placeholder: "ملاحظات للإدارة (اختياري)", text: $notes)
        }
    }

    private var decisionBar: some View {
        HStack(spacing: 10) {
            Button {
                confirmApprove = true
            } label: {
                HStack {
                    if busy { ProgressView().tint(.white) }
                    Text("اقبل الوكالة")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(BarPillStyle(kind: .primary))
            .disabled(!canAccept || busy)
            Button("اعتذر") { rejecting = true }
                .buttonStyle(BarPillStyle(kind: .danger))
                .frame(width: 120)
                .disabled(busy)
        }
        .padding(.horizontal, 16)
        .padding(.top, 12)
        .padding(.bottom, 8)
        .background(DeskTheme.surface.opacity(0.96).shadow(.drop(color: DeskTheme.textPrimary.opacity(0.08), radius: 9, y: -6)))
    }

    // MARK: - Actions

    private func approve() {
        guard !busy else { return }
        busy = true
        let token = UUID()
        actionToken = token
        let trimmed = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        let settings = StaffPublisherApplicationApproval(
            publishingEndsAt: openWindow ? nil : PubDay.string(endsAt),
            autoPublish: autoPublish, isActive: isActive, notes: trimmed.isEmpty ? nil : trimmed)
        Task {
            defer {
                if actionToken == token { busy = false }
            }
            do {
                let result = try await model.client.approvePublisherApplication(id: application.id, settings: settings)
                guard actionToken == token, !Task.isCancelled else { return }
                let message = result.message?.trimmingCharacters(in: .whitespacesAndNewlines)
                if mailDeliveryFailed(result) {
                    model.deliveryWarning = "قُبلت الوكالة، لكن تعذر إرسال تعليمات الترحيب. أعد المحاولة من السجل أو استخدم لوحة الويب."
                } else if result.mailSent == true {
                    model.deliveryWarning = nil
                }
                model.didChange((message?.isEmpty ?? true) ? "قُبلت الوكالة" : message)
                dismiss()
            } catch {
                guard actionToken == token, !Task.isCancelled else { return }
                model.fail(error)
            }
        }
    }

    /// Older servers did not return `mailSent`; their Arabic failure message is
    /// still a durable signal that the welcome delivery needs attention.
    private func mailDeliveryFailed(_ result: StaffPublisherActionResult) -> Bool {
        if result.mailSent == false { return true }
        let message = result.message ?? ""
        return message.contains("تعذر إرسال البريد")
            || message.contains("تعذر إرسال تعليمات الترحيب")
            || (message.contains("تعذر إرسال") && message.contains("بريد"))
    }

    private func joined(_ a: String?, _ b: String?) -> String? {
        let parts = [a, b].compactMap { $0?.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}

/// The 48pt pills of a sticky decision bar.
struct BarPillStyle: ButtonStyle {
    enum Kind { case primary, danger }
    let kind: Kind
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(DeskFonts.app(size: 16, weight: .semibold))
            .frame(maxWidth: .infinity, minHeight: 48)
            .foregroundStyle(!isEnabled ? DeskTheme.disabledInk : kind == .primary ? .white : DeskTheme.danger)
            .background(!isEnabled ? DeskTheme.disabledFill
                        : kind == .primary ? DeskTheme.buttonBlue : DeskTheme.danger.opacity(0.1),
                        in: Capsule())
            .opacity(configuration.isPressed ? 0.85 : 1)
            .contentShape(Capsule())
    }
}
