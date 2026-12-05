import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «حسابي»: who is signed in, what they may do here, and sign-out.
struct AccountView: View {
    @Environment(PublishersModel.self) private var model
    @State private var confirmSignOut = false

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space16) {
                    PubHeader(title: "حسابي")
                    if let me = model.me { identity(me) }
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
