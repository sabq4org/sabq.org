import SabqDeskDesign
import SabqDeskKit
import SwiftUI
import UIKit
import UserNotifications

/// «حسابي»: who is signed in, what they may do here, the notification
/// switches, and sign-out.
struct AccountView: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    @State private var confirmSignOut = false
    /// iOS-level permission; the switches below mean nothing while it is off.
    @State private var systemAllowsAlerts = true

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space16) {
                    PubHeader(title: "حسابي")
                    if let me = model.me { identity(me) }
                    notifications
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
                .padding(.bottom, DeskLayout.tabBarClearance + 12)
            }
            .background(DeskTheme.background)
            .toolbar(.hidden, for: .navigationBar)
        }
        .task {
            await refreshSystemPermission()
            if model.pushPrefs == nil { await model.loadPushPrefs() }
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
            VStack(spacing: 0) {
                pushToggle("الأخبار المنشورة", detail: "كل خبر تنشره وكالة، باسمها", \.published)
                Divider().overlay(DeskTheme.hairline)
                pushToggle("أخبار تنتظر التعميد", detail: "خبر أرسلته وكالة لسبق", \.pending)
                Divider().overlay(DeskTheme.hairline)
                pushToggle("التغريدات", detail: "تغريدة وكالة تنتظر الموافقة", \.tweets)
                Divider().overlay(DeskTheme.hairline)
                pushToggle("الطلبات والانضمام", detail: "طلبات الوكالات والتجديد والانضمام", \.requests)
            }
            .background(DeskCardBackground(radius: DeskRadius.large))
            .disabled(model.pushPrefs == nil || model.isSavingPushPrefs)
            .opacity(systemAllowsAlerts ? 1 : 0.55)
        }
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
