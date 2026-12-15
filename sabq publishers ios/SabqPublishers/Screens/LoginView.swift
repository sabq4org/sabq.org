import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// Sabq staff sign-in (same account as «مكتب سبق»), then the second factor.
struct LoginView: View {
    @Environment(PublishersModel.self) private var model

    private enum Step: Equatable {
        case credentials
        case secondFactor(challengeToken: String, hint: String?)
    }

    private enum Field { case identifier, password, code }

    @State private var step: Step = .credentials
    @State private var identifier = ""
    @State private var password = ""
    @State private var code = ""
    @State private var useBackupCode = false
    @State private var isBusy = false
    @State private var errorMessage: String?
    @FocusState private var focused: Field?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DeskLayout.space16) {
                header
                switch step {
                case .credentials: credentialsForm
                case .secondFactor(_, let hint): secondFactorForm(hint: hint)
                }
                if let errorMessage { PubErrorLine(message: errorMessage) }
            }
            .padding(.horizontal, DeskLayout.space24)
            .padding(.vertical, DeskLayout.space32)
            .frame(maxWidth: 480)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(
            LinearGradient(colors: [DeskTheme.heroStart, DeskTheme.background, DeskTheme.background],
                           startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
        )
        .disabled(isBusy)
    }

    private var header: some View {
        VStack(spacing: DeskLayout.space12) {
            Image("Mascot")
                .resizable()
                .scaledToFit()
                .frame(height: 150)
                .accessibilityHidden(true)
            Text("ناشرو سبق")
                .deskText(DeskType.pageTitle)
                .foregroundStyle(DeskTheme.textPrimary)
                .accessibilityAddTraits(.isHeader)
            Text(verbatim: "SABQ PUBLISHERS")
                .font(DeskFonts.app(size: 12, weight: .semibold))
                .tracking(2)
                .foregroundStyle(DeskTheme.link)
            Text(step == .credentials
                 ? "أخبار الوكالات وتغريداتها وطلباتها في مكان واحد. سجّل دخولك بحساب سبق."
                 : (useBackupCode ? "اكتب أحد رموز الاسترداد الاحتياطية."
                    : "خطوة أخيرة: الرمز المكوّن من 6 أرقام من تطبيق المصادقة."))
                .deskText(DeskType.excerpt)
                .foregroundStyle(DeskTheme.textSecondary)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .padding(.bottom, DeskLayout.space8)
    }

    private var credentialsForm: some View {
        VStack(alignment: .leading, spacing: DeskLayout.space12) {
            TextField("البريد الإلكتروني أو رقم الجوال", text: $identifier)
                .textContentType(.username)
                .keyboardType(.emailAddress)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focused, equals: .identifier)
                .submitLabel(.next)
                .onSubmit { focused = .password }
                .modifier(DeskInputSurface())
            SecureField("كلمة المرور", text: $password)
                .textContentType(.password)
                .focused($focused, equals: .password)
                .submitLabel(.go)
                .onSubmit(signIn)
                .modifier(DeskInputSurface())
            Button(action: signIn) { busyLabel("تسجيل الدخول") }
                .buttonStyle(DeskPrimaryButtonStyle())
                .disabled(identifier.trimmingCharacters(in: .whitespaces).isEmpty || password.isEmpty)
        }
    }

    private func secondFactorForm(hint: String?) -> some View {
        VStack(alignment: .leading, spacing: DeskLayout.space12) {
            TextField(useBackupCode ? "رمز الاسترداد" : "000000", text: $code)
                .textContentType(.oneTimeCode)
                .keyboardType(useBackupCode ? .asciiCapable : .numberPad)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .multilineTextAlignment(.center)
                .font(DeskFonts.app(size: 24, weight: .semibold))
                .monospacedDigit()
                .environment(\.layoutDirection, .leftToRight)
                .focused($focused, equals: .code)
                .onSubmit(verify)
                .modifier(DeskInputSurface())
            if let hint, !useBackupCode {
                Text(hint)
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            }
            Button(action: verify) { busyLabel("تحقق") }
                .buttonStyle(DeskPrimaryButtonStyle())
                .disabled(!isCodeComplete)
            HStack {
                Button(useBackupCode ? "استخدام رمز التطبيق" : "استخدام رمز احتياطي") {
                    useBackupCode.toggle()
                    code = ""
                    errorMessage = nil
                }
                Spacer()
                Button("رجوع") {
                    step = .credentials
                    code = ""
                    errorMessage = nil
                }
            }
            .deskText(DeskType.metaEmphasis)
            .foregroundStyle(DeskTheme.link)
        }
        .onAppear { focused = .code }
        .onChange(of: code) { _, value in
            if !useBackupCode, DeskInput.otpCode(value).count == 6, !isBusy { verify() }
        }
    }

    private var isCodeComplete: Bool {
        useBackupCode ? code.trimmingCharacters(in: .whitespaces).count >= 6 : DeskInput.otpCode(code).count == 6
    }

    private func busyLabel(_ title: String) -> some View {
        HStack(spacing: DeskLayout.space8) {
            if isBusy { ProgressView().tint(.white) }
            Text(title)
        }
    }

    private func signIn() {
        guard !isBusy else { return }
        errorMessage = nil
        isBusy = true
        Task {
            defer { isBusy = false }
            do {
                switch try await model.client.login(identifier: identifier, password: password) {
                case .needsTwoFactor(let challenge, let hint):
                    password = ""
                    step = .secondFactor(challengeToken: challenge, hint: hint)
                case .signedIn:
                    password = ""
                    await model.reloadIdentity()
                }
            } catch {
                errorMessage = PublishersModel.message(for: error)
            }
        }
    }

    private func verify() {
        guard !isBusy, isCodeComplete, case .secondFactor(let challenge, _) = step else { return }
        errorMessage = nil
        isBusy = true
        let factor: StaffSecondFactor = useBackupCode ? .backupCode(code) : .code(DeskInput.otpCode(code))
        Task {
            defer { isBusy = false }
            do {
                _ = try await model.client.verifyTwoFactor(challengeToken: challenge, factor: factor)
                await model.reloadIdentity()
            } catch {
                code = ""
                errorMessage = PublishersModel.message(for: error)
            }
        }
    }
}
