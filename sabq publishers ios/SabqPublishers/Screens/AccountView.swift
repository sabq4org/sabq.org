import SabqDeskDesign
import SabqDeskKit
import SwiftUI
import UIKit
import UserNotifications

/// «حسابي»: who is signed in, what they may do here, the notification
/// switches, and sign-out.
struct AccountView: View {
    @Environment(PublishersModel.self) private var model
    @Environment(PublishersAppLockController.self) private var appLock
    @Environment(\.scenePhase) private var scenePhase
    @State private var confirmSignOut = false
    /// iOS-level permission; the switches below mean nothing while it is off.
    @State private var systemAllowsAlerts = true
    @State private var agencies: [StaffPublisherAgency] = []
    @State private var agencySearch = ""
    @State private var agenciesExpanded = false
    @State private var agenciesLoading = false
    @State private var agenciesLoadError: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space16) {
                    PubHeader(title: "حسابي")
                    if let me = model.me { identity(me) }
                    notifications
                    privacy
                    permissions
                    Button("تسجيل الخروج") { confirmSignOut = true }
                        .buttonStyle(DeskSecondaryButtonStyle(destructive: true))
                    Text(versionLine)
                        .deskText(DeskType.timestamp)
                        .foregroundStyle(DeskTheme.textTertiary)
                        .frame(maxWidth: .infinity)
                        .environment(\.layoutDirection, .leftToRight)
                }
                .padding(.horizontal, DeskLayout.pageMargin)
                .padding(.top, DeskLayout.space8)
                .padding(.bottom, 16)
            }
            .background(DeskTheme.background)
            .toolbar(.hidden, for: .navigationBar)
        }
        .task {
            await refreshSystemPermission()
            if model.pushPrefs == nil { await model.loadPushPrefs() }
            await loadAgenciesIfNeeded()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await refreshSystemPermission() } }
        }
        .confirmationDialog("تسجيل الخروج من «ناشرو سبق»؟", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("تسجيل الخروج", role: .destructive) { Task { await model.signOut() } }
            Button("إلغاء", role: .cancel) {}
        }
    }

    private func identity(_ me: StaffMe) -> some View {
        HStack(spacing: 14) {
            Text(String(me.displayName.prefix(1)))
                .deskText(DeskType.accountAvatarInitials)
                .foregroundStyle(.white)
                .frame(width: 72, height: 72)
                .background(DeskTheme.link, in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 4) {
                Text(me.displayName)
                    .deskText(DeskType.sectionHeading)
                    .foregroundStyle(DeskTheme.textPrimary)
                Text(me.roleDisplayLabel)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            }
            Spacer()
        }
        .padding(DeskLayout.space16)
        .background(
            LinearGradient(colors: [DeskTheme.heroStart, PubColor.lavender],
                           startPoint: .topTrailing, endPoint: .bottomLeading),
            in: RoundedRectangle(cornerRadius: DeskRadius.large, style: .continuous))
    }

    // MARK: - Notifications

    private var notifications: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("الإشعارات")
                .deskText(DeskType.sectionHeading)
                .foregroundStyle(DeskTheme.textPrimary)
            if !systemAllowsAlerts {
                Button {
                    if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
                } label: {
                    HStack(spacing: 8) {
                        Image(systemName: "bell.slash")
                        Text("الإشعارات مطفأة من إعدادات الآيفون. افتح الإعدادات")
                            .deskText(DeskType.meta)
                            .multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                    }
                    .foregroundStyle(DeskTheme.warning)
                    .padding(12)
                    .background(DeskTheme.warning.opacity(0.1), in: RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous))
                }
                .buttonStyle(.plain)
            }
            if let error = model.pushPrefsError {
                prefsError(error)
            } else if model.pushPrefs == nil {
                HStack(spacing: 8) {
                    ProgressView()
                    Text("جارٍ تحميل تفضيلات الإشعارات…")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                    Spacer()
                }
                .padding(14)
                .background(DeskCardBackground(radius: DeskRadius.large))
            } else {
                VStack(spacing: 0) {
                    pushToggle("الأخبار المنشورة", detail: "كل خبر تنشره وكالة، باسمها", \.published)
                    Divider().overlay(DeskTheme.hairline)
                    pushToggle("أخبار تنتظر التعميد", detail: "خبر أرسلته وكالة لسبق", \.pending)
                    Divider().overlay(DeskTheme.hairline)
                    pushToggle("التغريدات", detail: "تغريدة وكالة تنتظر الموافقة", \.tweets)
                    Divider().overlay(DeskTheme.hairline)
                    pushToggle("الطلبات والانضمام", detail: "طلبات الوكالات والتجديد والانضمام", \.requests)
                    Divider().overlay(DeskTheme.hairline)
                    pushToggle("ملخص يومي الساعة 18:00", detail: "بتوقيت الرياض، يحلّ محل التنبيهات الفورية", \.dailyDigest)
                }
                .background(DeskCardBackground(radius: DeskRadius.large))
                .disabled(model.isSavingPushPrefs)
                .opacity(systemAllowsAlerts ? 1 : 0.55)
                agencyPreferences
                    .disabled(model.isSavingPushPrefs || !systemAllowsAlerts)
                    .opacity(systemAllowsAlerts ? 1 : 0.55)
            }
        }
    }

    private func prefsError(_ message: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Label("تعذر تحميل تفضيلات الإشعارات", systemImage: "exclamationmark.triangle")
                .deskText(DeskType.excerpt)
                .foregroundStyle(DeskTheme.danger)
            Text(message)
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textSecondary)
            Button("إعادة المحاولة") { Task { await model.loadPushPrefs() } }
                .buttonStyle(PillButtonStyle(kind: .soft))
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(DeskTheme.danger.opacity(0.08), in: RoundedRectangle(cornerRadius: DeskRadius.large, style: .continuous))
    }

    private func pushToggle(
        _ title: String,
        detail: String,
        _ key: WritableKeyPath<StaffPublishersPushPrefs, Bool>
    ) -> some View {
        Toggle(isOn: Binding(
            get: { model.pushPrefs?[keyPath: key] ?? true },
            set: { value in
                guard var prefs = model.pushPrefs else { return }
                prefs[keyPath: key] = value
                Task { await model.savePushPrefs(prefs) }
            }
        )) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).deskText(DeskType.excerpt).foregroundStyle(DeskTheme.textPrimary)
                Text(detail).deskText(DeskType.meta).foregroundStyle(DeskTheme.textSecondary)
            }
        }
        .tint(DeskTheme.link)
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .frame(minHeight: 56)
    }

    private var agencyPreferences: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button {
                withAnimation(.easeInOut(duration: 0.2)) { agenciesExpanded.toggle() }
            } label: {
                HStack(spacing: 10) {
                    Image(systemName: "building.2")
                        .foregroundStyle(DeskTheme.link)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("إشعارات الوكالات")
                            .deskText(DeskType.excerpt)
                            .foregroundStyle(DeskTheme.textPrimary)
                        Text("يمكن كتم وكالة مع استمرار ظهورها في القوائم.")
                            .deskText(DeskType.meta)
                            .foregroundStyle(DeskTheme.textSecondary)
                    }
                    Spacer()
                    Image(systemName: agenciesExpanded ? "chevron.up" : "chevron.down")
                        .foregroundStyle(DeskTheme.textTertiary)
                }
                .padding(14)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)

            if agenciesExpanded {
                Divider().overlay(DeskTheme.hairline)
                TextField("ابحث في الوكالات", text: $agencySearch)
                    .deskText(DeskType.excerpt)
                    .textFieldStyle(.roundedBorder)
                    .padding(12)
                    .environment(\.layoutDirection, .rightToLeft)
                if agenciesLoading {
                    ProgressView().frame(maxWidth: .infinity).padding(.bottom, 12)
                } else if let agenciesLoadError {
                    VStack(spacing: 8) {
                        Text(agenciesLoadError)
                            .deskText(DeskType.meta)
                            .foregroundStyle(DeskTheme.textSecondary)
                        Button("إعادة تحميل الوكالات") { Task { await loadAgencies() } }
                            .buttonStyle(PillButtonStyle(kind: .soft))
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.bottom, 12)
                } else if filteredAgencies.isEmpty {
                    Text(agencies.isEmpty ? "لا توجد وكالات" : "لا توجد نتائج مطابقة")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(14)
                } else {
                    VStack(spacing: 0) {
                        ForEach(filteredAgencies) { agency in
                            if agency.id != filteredAgencies.first?.id {
                                Divider().overlay(DeskTheme.hairline)
                            }
                            agencyToggle(agency)
                        }
                    }
                }
            }
        }
        .background(DeskCardBackground(radius: DeskRadius.large))
    }

    private func agencyToggle(_ agency: StaffPublisherAgency) -> some View {
        Toggle(isOn: Binding(
            get: { !(model.pushPrefs?.mutedAgencyIds.contains(agency.id) ?? false) },
            set: { value in updateAgencyMute(agency.id, muted: !value) }
        )) {
            HStack(spacing: 10) {
                AgencyAvatar(name: agency.agencyName, logoURL: agency.logoUrl, size: 32)
                Text(agency.agencyName)
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .lineLimit(1)
            }
        }
        .tint(DeskTheme.link)
        .padding(.horizontal, 14)
        .frame(minHeight: 52)
    }

    private var filteredAgencies: [StaffPublisherAgency] {
        let needle = agencySearch.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !needle.isEmpty else { return agencies }
        return agencies.filter { $0.agencyName.localizedCaseInsensitiveContains(needle) }
    }

    private func updateAgencyMute(_ id: String, muted: Bool) {
        guard var prefs = model.pushPrefs else { return }
        var ids = Set(prefs.mutedAgencyIds)
        if muted { ids.insert(id) } else { ids.remove(id) }
        prefs.mutedAgencyIds = ids.sorted()
        Task { await model.savePushPrefs(prefs) }
    }

    private func loadAgenciesIfNeeded() async {
        guard agencies.isEmpty else { return }
        await loadAgencies()
    }

    private func loadAgencies() async {
        guard !agenciesLoading else { return }
        agenciesLoading = true
        agenciesLoadError = nil
        defer { agenciesLoading = false }
        do {
            agencies = try await model.client.publisherAgencies()
        } catch {
            agenciesLoadError = PublishersModel.message(for: error)
        }
    }

    // MARK: - Privacy

    private var privacy: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("الخصوصية")
                .deskText(DeskType.sectionHeading)
                .foregroundStyle(DeskTheme.textPrimary)
            Toggle(isOn: Binding(
                get: { appLock.isEnabled },
                set: { value in Task { await appLock.setEnabled(value) } }
            )) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(appLockTitle)
                        .deskText(DeskType.excerpt)
                        .foregroundStyle(DeskTheme.textPrimary)
                    Text("اطلب التحقق عند العودة إلى التطبيق")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                }
            }
            .tint(DeskTheme.link)
            .disabled(!appLock.canAuthenticateDevice || appLock.isAuthenticating)
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(DeskCardBackground(radius: DeskRadius.large))
            if !appLock.canAuthenticateDevice, let reason = appLock.availability.unavailableReason {
                Text(reason)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .padding(.horizontal, 4)
            } else if let error = appLock.errorMessage {
                Text(error)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.danger)
                    .padding(.horizontal, 4)
            }
        }
    }

    private var appLockTitle: String {
        if let kind = appLock.availability.kind, appLock.availability.isAvailable {
            return "قفل التطبيق باستخدام \(kind.displayName)"
        }
        return "قفل التطبيق برمز الجهاز"
    }

    private func refreshSystemPermission() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        systemAllowsAlerts = settings.authorizationStatus != .denied
    }

    private var permissions: some View {
        VStack(spacing: 0) {
            permission("قراءة قسم الناشرين", granted: model.capabilities.canPublishers.view)
            Divider().overlay(DeskTheme.hairline)
            permission("تعميد الأخبار والطلبات", granted: model.canDecide)
            Divider().overlay(DeskTheme.hairline)
            permission("نشر تغريدات الوكالات", granted: model.canPublishTweets)
        }
        .background(DeskCardBackground(radius: DeskRadius.large))
    }

    private func permission(_ title: String, granted: Bool) -> some View {
        HStack {
            Text(title).deskText(DeskType.excerpt).foregroundStyle(DeskTheme.textPrimary)
            Spacer()
            Image(systemName: granted ? "checkmark.circle.fill" : "minus.circle")
                .foregroundStyle(granted ? DeskTheme.success : DeskTheme.textTertiary)
        }
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
        .accessibilityElement(children: .combine)
        .accessibilityValue(granted ? "مسموح" : "غير مسموح")
    }

    private var versionLine: String {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "—"
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "—"
        return "Sabq Publishers \(version) (\(build))"
    }
}
