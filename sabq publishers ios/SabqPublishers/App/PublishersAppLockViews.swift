import SabqDeskDesign
import SabqDeskKit
import SwiftUI
import UIKit

enum PublishersAppLockCover: Equatable {
    case none
    case lock
    case privacy
}

/// Root wrapper kept outside RootView so the lock also covers every sheet presented by it.
struct PublishersProtectedRootView: View {
    @Environment(PublishersModel.self) private var model
    @Environment(PublishersAppLockController.self) private var appLock
    @Environment(\.scenePhase) private var scenePhase
    @State private var lockWindow = PublishersAppLockWindowPresenter()

    var body: some View {
        RootView()
            .accessibilityHidden(appLock.isLocked)
            .overlay { coverView }
            .onChange(of: scenePhase, initial: true) { _, phase in
                switch phase {
                case .active: appLock.didBecomeActive()
                case .background: appLock.didEnterBackground()
                default: break
                }
            }
            .onChange(of: model.phase) { _, phase in
                if phase == .signedOut { appLock.sessionEnded() }
            }
            .onChange(of: cover, initial: true) { _, cover in
                lockWindow.update(cover, model: model, lock: appLock)
            }
    }

    private var cover: PublishersAppLockCover {
        if appLock.isLocked { return .lock }
        if scenePhase != .active, appLock.isGuarding, !appLock.isAuthenticating { return .privacy }
        return .none
    }

    @ViewBuilder
    private var coverView: some View {
        switch cover {
        case .lock: PublishersAppLockView()
        case .privacy: PublishersPrivacyCover()
        case .none: EmptyView()
        }
    }
}

/// Separate window cover protects sheets and confirmation dialogs as the app leaves the screen.
@MainActor
final class PublishersAppLockWindowPresenter {
    private var window: UIWindow?

    func update(_ cover: PublishersAppLockCover, model: PublishersModel, lock: PublishersAppLockController) {
        guard cover != .none else {
            dismiss()
            return
        }
        let root = Self.rootView(for: cover, model: model, lock: lock)
        if let host = window?.rootViewController as? UIHostingController<AnyView> {
            host.rootView = root
            window?.isHidden = false
            return
        }
        guard let scene = Self.windowScene else { return }
        let window = UIWindow(windowScene: scene)
        window.windowLevel = .alert + 1
        let host = UIHostingController(rootView: root)
        host.view.backgroundColor = .clear
        window.rootViewController = host
        window.makeKeyAndVisible()
        self.window = window
    }

    private func dismiss() {
        guard let window else { return }
        window.isHidden = true
        let scene = window.windowScene
        self.window = nil
        scene?.windows.first { $0.windowLevel == .normal && !$0.isHidden }?.makeKey()
    }

    private static var windowScene: UIWindowScene? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        return scenes.first { $0.activationState == .foregroundActive }
            ?? scenes.first { $0.activationState == .foregroundInactive }
            ?? scenes.first
    }

    private static func rootView(for cover: PublishersAppLockCover,
                                 model: PublishersModel,
                                 lock: PublishersAppLockController) -> AnyView {
        let content: AnyView = cover == .lock
            ? AnyView(PublishersAppLockView())
            : AnyView(PublishersPrivacyCover())
        return AnyView(
            content
                .environment(model)
                .environment(lock)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, RiyadhTime.locale)
                .tint(DeskTheme.link)
        )
    }
}

struct PublishersAppLockView: View {
    @Environment(PublishersModel.self) private var model
    @Environment(PublishersAppLockController.self) private var lock

    var body: some View {
        VStack(spacing: DeskLayout.space16) {
            Spacer(minLength: DeskLayout.space24)
            Image("Mascot")
                .resizable()
                .scaledToFit()
                .frame(width: 160, height: 160)
                .accessibilityHidden(true)
            VStack(spacing: 2) {
                Text("ناشرو سبق")
                    .deskText(DeskType.pageTitle)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .accessibilityAddTraits(.isHeader)
                Text(verbatim: "SABQ PUBLISHERS")
                    .font(DeskFonts.app(size: 12, weight: .semibold))
                    .tracking(2)
                    .foregroundStyle(DeskTheme.link)
            }
            Text("المحتوى محمي. افتح التطبيق للمتابعة.")
                .deskText(DeskType.excerpt)
                .foregroundStyle(DeskTheme.textSecondary)
                .multilineTextAlignment(.center)
            if let message = lock.errorMessage {
                Text(message)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.danger)
                    .multilineTextAlignment(.center)
            }
            Spacer(minLength: DeskLayout.space16)
            VStack(spacing: DeskLayout.space12) {
                Button {
                    Task { await lock.unlock() }
                } label: {
                    HStack(spacing: DeskLayout.space8) {
                        if lock.isAuthenticating {
                            ProgressView().tint(Color.white)
                        } else {
                            Image(systemName: unlockSymbol)
                        }
                        Text(unlockTitle)
                    }
                }
                .buttonStyle(DeskPrimaryButtonStyle())
                .disabled(lock.isAuthenticating)

                Button("تسجيل الخروج") { Task { await model.signOut() } }
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .frame(minHeight: DeskLayout.touchTarget)
                    .disabled(lock.isAuthenticating)
            }
            .padding(.bottom, DeskLayout.space16)
        }
        .padding(.horizontal, DeskLayout.space24)
        .frame(maxWidth: 520)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(DeskTheme.background)
    }

    private var unlockTitle: String {
        if lock.errorMessage != nil { return "إعادة المحاولة" }
        if let kind = lock.availability.kind, lock.availability.isAvailable {
            return "افتح بـ \(kind.displayName)"
        }
        return "افتح برمز الجهاز"
    }

    private var unlockSymbol: String {
        lock.availability.kind?.systemImage ?? "lock.open"
    }
}

struct PublishersPrivacyCover: View {
    var body: some View {
        VStack(spacing: DeskLayout.space12) {
            Image("Mascot")
                .resizable()
                .scaledToFit()
                .frame(width: 128, height: 128)
                .accessibilityHidden(true)
            Text("ناشرو سبق")
                .deskText(DeskType.sectionHeading)
                .foregroundStyle(DeskTheme.textPrimary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(DeskTheme.background)
    }
}
