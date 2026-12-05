import Foundation
import Observation
import SabqDeskKit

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

    private(set) var phase: Phase = .launching
    /// Bumped after any decision so every tab reloads its data.
    private(set) var dataVersion = 0
    /// One-line confirmation shown at the bottom («اعتُمد الخبر»).
    var toast: String?
    /// The toast reports a failure (red icon) rather than a confirmation.
    private(set) var toastIsError = false

    let client: StaffAPIClient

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
        } catch {
            if !handle(error) {
                phase = .failed(message: Self.message(for: error))
            }
        }
    }

    func signOut() async {
        await client.logout()
        toast = nil
        phase = .signedOut
    }

    /// Applies errors that end the session. Returns true when consumed.
    @discardableResult
    func handle(_ error: Error) -> Bool {
        guard let error = error as? StaffAPIError else { return false }
        switch error {
        case .unauthorized:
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
