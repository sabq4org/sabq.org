import Foundation
import Observation
import SabqDeskKit
import UIKit
import UserNotifications

/// Session state of the app: who is signed in and what they may do.
@Observable
final class PublishersModel {
    enum Phase: Equatable {
        case launching
        case signedOut
        case twoFactorRequired
        /// Signed in, but the account cannot read the publishers section.
        case noAccess(StaffMe)
        case failed(message: String)
        case ready(StaffMe)
    }

    static let bundleID = "com.sabq.publishers"
    /// One model for the app and its delegate (APNs token, notification taps).
    static let shared = PublishersModel()

    private(set) var phase: Phase = .launching
    /// Bumped after any decision so every tab reloads its data.
    private(set) var dataVersion = 0
    /// One-line confirmation shown at the bottom («اعتُمد الخبر»).
    var toast: String?
    /// The toast reports a failure (red icon) rather than a confirmation.
    private(set) var toastIsError = false

    /// A story a notification asked to open (shown as a sheet over the tabs).
    var pendingArticleID: String?
    /// A tab a notification asked to show (tweets → today, requests → requests).
    var pendingTab: PubTab?
    /// After a notification's story closes, «اليوم» scrolls to it in «حُسم اليوم»
    /// and outlines it for a moment (decided item id, e.g. "article:<id>").
    var focusDecidedID: String?
    /// The member's notification switches («حسابي»); nil until loaded.
    var pushPrefs: StaffPublishersPushPrefs?
    /// A save is in flight: the switches stay locked so two saves never race.
    private(set) var isSavingPushPrefs = false

    let client: StaffAPIClient
    private var push = PushRegistrationState()

    init(client: StaffAPIClient? = nil) {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
        self.client = client ?? StaffAPIClient(
            configuration: .init(installationID: InstallationID.current(), appVersion: version,
                                 bundleID: Self.bundleID),
            sessionStore: KeychainSessionStore(service: "\(Self.bundleID).session"))
    }

    var me: StaffMe? {
        switch phase {
        case .ready(let me), .noAccess(let me): return me
        default: return nil
        }
    }

    var capabilities: StaffCapabilities { me?.capabilities ?? .none }
    var canDecide: Bool { capabilities.canPublishers.decide }
    var canPublishTweets: Bool { capabilities.canSocial.publish }
    var canRejectTweets: Bool { capabilities.canSocial.reject }

    func bootstrap() async {
        guard client.hasSession else {
            phase = .signedOut
            return
        }
        await reloadIdentity()
    }

    func reloadIdentity() async {
        do {
            let me = try await client.me()
            phase = me.capabilities.canPublishers.view ? .ready(me) : .noAccess(me)
            guard me.capabilities.canPublishers.view else { return }
            await requestPushAuthorization()
            await registerPushTokenIfNeeded()
        } catch {
            if !handle(error) {
                phase = .failed(message: Self.message(for: error))
            }
        }
    }

    func signOut() async {
        if let token = push.registeredToken {
            try? await client.unregisterPushToken(token)
        }
        push.resetBinding()
        await client.logout()
        toast = nil
        pushPrefs = nil
        pendingArticleID = nil
        pendingTab = nil
        focusDecidedID = nil
        phase = .signedOut
    }

    /// Applies errors that end the session. Returns true when consumed.
    @discardableResult
    func handle(_ error: Error) -> Bool {
        guard let error = error as? StaffAPIError else { return false }
        switch error {
        case .unauthorized:
            push.resetBinding()
            phase = .signedOut
            return true
        case .twoFactorRequired:
            phase = .twoFactorRequired
            return true
        default:
            return false
        }
    }

    /// Call after a decision: reloads the tabs and shows a short confirmation.
    func didChange(_ message: String?) {
        dataVersion += 1
        if let message {
            toastIsError = false
            toast = message
        }
    }

    /// Shows a failed action as a red toast, unless it ended the session.
    func fail(_ error: Error) {
        guard !handle(error) else { return }
        toastIsError = true
        toast = Self.message(for: error)
    }

    // MARK: - Push

    private func requestPushAuthorization() async {
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        switch settings.authorizationStatus {
        case .notDetermined:
            let granted = (try? await center.requestAuthorization(options: [.alert, .badge, .sound])) ?? false
            if granted { UIApplication.shared.registerForRemoteNotifications() }
        case .authorized, .provisional, .ephemeral:
            UIApplication.shared.registerForRemoteNotifications()
        default:
            break
        }
    }

    func didReceivePushToken(_ token: String) {
        push.receive(deviceToken: token)
        Task { await registerPushTokenIfNeeded() }
    }

    private func registerPushTokenIfNeeded() async {
        guard let me, me.capabilities.canPublishers.view,
              let token = push.tokenToRegister(for: me.id) else { return }
        do {
            let device = UIDevice.current
            try await client.registerPushToken(token, deviceName: device.model, osVersion: device.systemVersion)
            push.markRegistered(token: token, userID: me.id)
        } catch {
            handle(error)
        }
    }

    /// A tapped notification: open the story, or the tab that holds the item.
    func open(pushPayload userInfo: [AnyHashable: Any]) {
        if let id = userInfo["articleId"] as? String, !id.isEmpty {
            pendingArticleID = id
            return
        }
        switch userInfo["kind"] as? String {
        case "request", "renewal_accepted", "application": pendingTab = .requests
        default: pendingTab = .today
        }
        dataVersion += 1
    }

    /// Closes a notification's story and shows where it lives: «اليوم» › «حُسم اليوم».
    func closePushArticle() {
        guard let id = pendingArticleID else { return }
        pendingArticleID = nil
        focusDecidedID = "article:\(id)"
        pendingTab = .today
        dataVersion += 1
    }

    func loadPushPrefs() async {
        do {
            pushPrefs = try await client.publishersPushPrefs()
        } catch {
            if !handle(error), pushPrefs == nil { pushPrefs = StaffPublishersPushPrefs() }
        }
    }

    /// Saves one switch; on failure the switch goes back and a red toast explains.
    /// One save at a time: the switches are disabled until it returns.
    func savePushPrefs(_ prefs: StaffPublishersPushPrefs) async {
        guard !isSavingPushPrefs else { return }
        isSavingPushPrefs = true
        defer { isSavingPushPrefs = false }
        let previous = pushPrefs
        pushPrefs = prefs
        do {
            pushPrefs = try await client.savePublishersPushPrefs(prefs)
        } catch {
            pushPrefs = previous
            fail(error)
        }
    }

    /// Back in the foreground (e.g. after enabling notifications in Settings):
    /// register with APNs again so the token reaches the server.
    func resumePush() async {
        guard me?.capabilities.canPublishers.view == true else { return }
        await requestPushAuthorization()
    }

    static func message(for error: Error) -> String {
        guard let error = error as? StaffAPIError else { return error.localizedDescription }
        switch error {
        case .conflict(let message, _), .validation(let message), .forbidden(let message), .notFound(let message):
            if let message, !message.isEmpty { return message }
        default:
            break
        }
        return error.userMessage
    }
}
