import Foundation
import LocalAuthentication
import Observation
import SabqDeskKit

/// Optional, device-only protection for the already authenticated publisher app.
/// The server session remains in the Keychain and server authorization is unchanged.
@MainActor
@Observable
final class PublishersAppLockController {
    /// Publisher content is covered and re-locked on every return from background.
    private(set) var isLocked = false
    @ObservationIgnored private var backgrounded = false
    private(set) var availability: BiometricAvailability = .notAvailable
    private(set) var canAuthenticateDevice = false
    private(set) var isAuthenticating = false
    private(set) var errorMessage: String?
    private(set) var isEnabled: Bool

    private let preference: AppLockPreference
    private let hasSession: () -> Bool
    @ObservationIgnored private var autoPromptPending = false

    init(preference: AppLockPreference = AppLockPreference(), hasSession: @escaping () -> Bool) {
        self.preference = preference
        self.hasSession = hasSession
        self.isEnabled = preference.isEnabled
        refreshAvailability()
        isLocked = isGuarding
        autoPromptPending = isLocked
    }

    /// The privacy cover is also shown while the app is inactive, before a lock prompt.
    var isGuarding: Bool {
        isEnabled && hasSession()
    }

    func didEnterBackground() {
        backgrounded = true
        if isGuarding { isLocked = true }
    }

    /// Called once per active transition. A failed/cancelled prompt is not retried in a loop.
    func didBecomeActive() {
        refreshAvailability()
        if backgrounded {
            backgrounded = false
            isLocked = isGuarding
            autoPromptPending = isLocked
        }
        if isLocked, autoPromptPending {
            autoPromptPending = false
            Task { await unlock() }
        }
    }

    func sessionEnded() {
        isLocked = false
        autoPromptPending = false
        backgrounded = false
        errorMessage = nil
    }

    func unlock() async {
        guard isLocked, !isAuthenticating else { return }
        refreshAvailability()
        // If the device passcode was removed, keep the session covered and let
        // the member use the safe sign-out action on the lock screen.
        guard canAuthenticateDevice else {
            errorMessage = BiometricAvailability.passcodeNotSet.unavailableReason
            return
        }
        errorMessage = nil
        if await authenticate(reason: "افتح ناشرو سبق"), !backgrounded {
            isLocked = false
        }
    }

    /// Enabling the preference requires one successful check first.
    func setEnabled(_ enabled: Bool) async {
        errorMessage = nil
        guard enabled != isEnabled else { return }
        if enabled {
            refreshAvailability()
            guard canAuthenticateDevice else {
                errorMessage = BiometricAvailability.passcodeNotSet.unavailableReason
                return
            }
            guard await authenticate(reason: "تأكيد تفعيل قفل التطبيق") else { return }
        } else if isEnabled {
            refreshAvailability()
            guard canAuthenticateDevice else {
                errorMessage = BiometricAvailability.passcodeNotSet.unavailableReason
                return
            }
            guard await authenticate(reason: "تأكيد إيقاف قفل التطبيق") else { return }
        }
        isEnabled = enabled
        preference.isEnabled = enabled
        if !enabled { isLocked = false }
    }

    func refreshAvailability() {
        let context = LAContext()
        canAuthenticateDevice = context.canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)
        availability = Self.currentAvailability()
    }

    private func authenticate(reason: String) async -> Bool {
        isAuthenticating = true
        defer { isAuthenticating = false }
        let context = LAContext()
        context.localizedCancelTitle = "إلغاء"
        do {
            // This policy uses Face ID/Touch ID when available and falls back to the device passcode.
            return try await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason)
        } catch let error as LAError {
            switch error.code {
            case .userCancel, .appCancel, .systemCancel:
                break
            case .passcodeNotSet:
                errorMessage = BiometricAvailability.passcodeNotSet.unavailableReason
            default:
                errorMessage = "تعذر التحقق. حاول مرة أخرى."
            }
            return false
        } catch {
            errorMessage = "تعذر التحقق. حاول مرة أخرى."
            return false
        }
    }

    private static func currentAvailability() -> BiometricAvailability {
        let context = LAContext()
        var error: NSError?
        let canUseBiometrics = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error)
        let kind = BiometricKind(context.biometryType)
        if canUseBiometrics, let kind { return .available(kind) }
        guard let error, error.domain == LAErrorDomain,
              let code = LAError.Code(rawValue: error.code) else { return .notAvailable }
        switch code {
        case .biometryNotEnrolled: return .notEnrolled(kind)
        case .biometryLockout: return .lockedOut(kind)
        case .passcodeNotSet: return .passcodeNotSet
        default: return .notAvailable
        }
    }
}

private extension BiometricKind {
    init?(_ type: LABiometryType) {
        switch type {
        case .faceID: self = .faceID
        case .touchID: self = .touchID
        case .opticID: self = .opticID
        case .none: return nil
        @unknown default: return nil
        }
    }
}
