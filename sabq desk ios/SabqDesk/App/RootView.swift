import SabqDeskDesign
import SabqDeskKit
import SwiftUI

struct RootView: View {
    @Environment(AppModel.self) private var model
    @Environment(AppLockController.self) private var appLock
    @Environment(\.scenePhase) private var scenePhase

    @State private var lockWindow = AppLockWindowPresenter()

    var body: some View {
        content
            .accessibilityHidden(appLock.isLocked)
            // In-tree cover as a fallback; the window above also covers sheets.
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
            // Badges stay fresh while the desk is on screen: every 60 seconds,
            // stopped by backgrounding, the lock, or signing out.
            .task(id: autoRefreshes) {
                guard autoRefreshes else { return }
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(60))
                    if Task.isCancelled { return }
                    await model.refreshUnread()
                }
            }
    }

    private var autoRefreshes: Bool {
        scenePhase == .active && !appLock.isLocked && model.me != nil
    }

    /// The optional local Face ID lock sits above everything (including the
    /// launch spinner) but never replaces the server login or 2FA screens.
    private var cover: AppLockCover {
        if appLock.isLocked { return .lock }
        if scenePhase != .active, appLock.isGuarding, !appLock.isAuthenticating { return .privacy }
        return .none
    }

    @ViewBuilder
    private var coverView: some View {
        switch cover {
        case .lock: AppLockView()
        case .privacy: AppPrivacyCover()
        case .none: EmptyView()
        }
    }

    private var content: some View {
        Group {
            switch model.phase {
            case .launching:
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            case .signedOut:
                LoginView()
            case .twoFactorRequired(let message):
                TwoFactorRequiredView(message: message)
            case .noAccess:
                NoAccessView()
            case .failed(let message):
                LaunchFailedView(message: message)
            case .ready:
                MainTabView()
            }
        }
        .background(DeskTheme.background)
        .task { await model.bootstrap() }
    }
}

/// Up to five tabs (approved redesign 2026-10-25, desk v2; «الرأي» concept C
/// 2026-10-28; «الأخبار» 2026-10-31): المكتب for tweet proposals, الأخبار for
/// reporter news and edit requests, الرأي for opinion drafts on the week's
/// fixed slots, الرسائل for contributors' messages, النظام for admins (alerts
/// and system health), حسابي for the account. A member sees only the tabs
/// their permissions open; with five work tabs «حسابي» moves to the header
/// avatar and opens as a sheet, so iOS never folds a tab into «المزيد».
struct MainTabView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase

    enum Tab: Hashable { case desk, news, opinion, messages, system, account }
    /// Screenshot scenes open a given tab; nil picks the first allowed one.
    var initialTab: Tab?
    @State private var tab: Tab = .desk
    @State private var systemSection: SystemSection = .alerts

    var body: some View {
        TabView(selection: $tab) {
            // «البوتات» leads the tab bar for studio members (decision 2026-12-01).
            if model.capabilities.botsHome {
                systemTab
            }
            if model.capabilities.canSocial.view {
                DeskView(openAccount: openAccount)
                    .tabItem { Label("المكتب", systemImage: "tray.full") }
                    .badge(model.unread.social)
                    .tag(Tab.desk)
            }
            if model.capabilities.canNews {
                NewsView(openAccount: openAccount)
                    .tabItem { Label("الأخبار", systemImage: "doc.text") }
                    .badge(model.newsPending)
                    .tag(Tab.news)
            }
            if model.capabilities.canOpinion.view {
                OpinionView(openAccount: openAccount)
                    .tabItem { Label("الرأي", systemImage: "square.and.pencil") }
                    .badge(model.opinionPending)
                    .tag(Tab.opinion)
            }
            if model.capabilities.canTickets {
                MessagesView()
                    .tabItem { Label("الرسائل", systemImage: "bubble.left.and.bubble.right") }
                    .badge(model.unread.tickets)
                    .tag(Tab.messages)
            }
            if model.capabilities.canSystemTab, !model.capabilities.botsHome {
                systemTab
            }
            if !model.capabilities.accountInHeader {
                SettingsView()
                    .tabItem { Label("حسابي", systemImage: "person.crop.circle") }
                    .tag(Tab.account)
            }
        }
        .tint(DeskInk.link)
        .sheet(isPresented: Binding(get: { model.showsNotifications },
                                    set: { model.showsNotifications = $0 })) {
            NotificationsView()
                .onDisappear { Task { await model.refreshNotifications() } }
        }
        .fullScreenCover(item: Binding(get: { model.pendingArticleURL.map(DeskWebPage.init(url:)) },
                                       set: { model.pendingArticleURL = $0?.url })) { page in
            SafariView(url: page.url).ignoresSafeArea()
        }
        .sheet(isPresented: Binding(get: { model.showsAccount },
                                    set: { model.showsAccount = $0 })) {
            SettingsView()
        }
        .onAppear {
            tab = initialTab ?? firstTab
            if model.capabilities.botsHome {
                systemSection = .bots
            } else if !model.capabilities.canAdminAlerts {
                systemSection = .health
            }
            route(model.pendingLink)
        }
        .onChange(of: model.pendingLink) { _, link in route(link) }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await model.refreshUnread() } }
        }
    }

    /// «النظام», or «البوتات» when the bots network is the home.
    private var systemTab: some View {
        let bots = model.capabilities.botsHome
        return SystemView(section: $systemSection, openTab: { tab = $0 }, openAccount: openAccount)
            .tabItem {
                Label(bots ? "البوتات" : "النظام", systemImage: bots ? "circle.hexagongrid" : "waveform.path.ecg")
            }
            .badge(model.urgentAlerts)
            .tag(Tab.system)
    }

    /// The header avatar: the tab when it exists, else the account sheet.
    private func openAccount() {
        if model.capabilities.accountInHeader {
            model.showsAccount = true
        } else {
            tab = .account
        }
    }

    private var firstTab: Tab {
        let caps = model.capabilities
        if caps.botsHome { return .system }
        if caps.canSocial.view { return .desk }
        if caps.canNews { return .news }
        if caps.canOpinion.view { return .opinion }
        if caps.canTickets { return .messages }
        if caps.canSystemTab { return .system }
        return .account
    }

    private func route(_ link: DeskDeepLink?) {
        let caps = model.capabilities
        switch link {
        case .social?: if caps.canSocial.view { tab = .desk }
        case .ticket?: if caps.canTickets { tab = .messages }
        case .opinion?:
            // OpinionView consumes the link and scrolls to the article.
            if caps.canOpinion.view {
                tab = .opinion
            } else {
                model.pendingLink = nil
            }
        case .systemHealth?:
            // Host-only links have no list screen to consume them.
            model.pendingLink = nil
            if caps.canSystemHealth {
                systemSection = .health
                tab = .system
            }
        case .alerts?:
            model.pendingLink = nil
            if caps.canAdminAlerts {
                systemSection = .alerts
                tab = .system
            }
        case .balances?, .balance?:
            // SystemView consumes the link and pushes the balance screens.
            if caps.canSystemHealth {
                systemSection = .health
                tab = .system
            } else {
                model.pendingLink = nil
            }
        case .news?, .editRequest?:
            // NewsView consumes the link and opens the preview or the request.
            if caps.canNews {
                tab = .news
            } else {
                model.pendingLink = nil
            }
        case .notifications?:
            model.pendingLink = nil
            if model.canOpenNotifications { model.showsNotifications = true }
        case .morningDigest?:
            // «موجز الصباح»: أول تبويب يراه العضو، حيث بطاقة ما ينتظره.
            model.pendingLink = nil
            if caps.botsHome { systemSection = .bots }
            tab = firstTab
        case nil: break
        }
    }
}

struct NoAccessView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        DeskMessageView(title: "لا تملك صلاحية المكتب",
                        message: "يحتاج حسابك صلاحية الاستفسارات أو سجل النشر الاجتماعي أو مراجعة مقالات الرأي. تواصل مع مدير النظام.") {
            Button("تسجيل الخروج") { Task { await model.signOut() } }
                .buttonStyle(DeskSecondaryButtonStyle())
        }
    }
}

struct LaunchFailedView: View {
    @Environment(AppModel.self) private var model
    let message: String

    var body: some View {
        DeskMessageView(title: "تعذر التحميل", message: message) {
            VStack(spacing: DeskLayout.space12) {
                Button("إعادة المحاولة") { Task { await model.reloadIdentity() } }
                    .buttonStyle(DeskPrimaryButtonStyle())
                Button("تسجيل الخروج") { Task { await model.signOut() } }
                    .buttonStyle(DeskSecondaryButtonStyle())
            }
        }
    }
}
