import SabqDeskDesign
import SabqDeskKit
import SwiftUI
import UIKit
import UserNotifications

/// «ناشرو سبق»: Sabq's own desk for the agencies (publishers) section.
/// Shares the staff API, session and design tokens with «مكتب سبق».
@main
struct SabqPublishersApp: App {
    @UIApplicationDelegateAdaptor(PublishersAppDelegate.self) private var appDelegate
    @State private var model = PublishersModel.shared
    @State private var appLock = PublishersAppLockController(
        hasSession: { PublishersModel.shared.client.hasSession })

    var body: some Scene {
        WindowGroup {
            PublishersProtectedRootView()
                .environment(model)
                .environment(appLock)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, RiyadhTime.locale)
                .tint(DeskTheme.link)
                // Light only, like the desk.
                .preferredColorScheme(.light)
        }
    }
}

/// APNs registration and notification taps, bridged to `PublishersModel`.
final class PublishersAppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        if let userInfo = launchOptions?[.remoteNotification] as? [AnyHashable: Any] {
            PublishersModel.shared.open(pushPayload: userInfo)
        }
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        PublishersModel.shared.didReceivePushToken(token)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        #if DEBUG
        print("[Push] registration failed:", error.localizedDescription)
        #endif
    }

    /// Shown as a banner even with the app open; the lists refresh behind it.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification,
        withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
    ) {
        completionHandler([.banner, .list, .sound])
        Task { @MainActor in PublishersModel.shared.didChange(nil) }
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse,
        withCompletionHandler completionHandler: @escaping () -> Void
    ) {
        let userInfo = response.notification.request.content.userInfo
        completionHandler()
        Task { @MainActor in PublishersModel.shared.open(pushPayload: userInfo) }
    }
}
