import SabqDeskDesign
import SabqDeskKit
import SwiftUI

struct RootView: View {
    @Environment(PublishersModel.self) private var model

    var body: some View {
        Group {
            switch model.phase {
            case .launching:
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(DeskTheme.background)
            case .signedOut:
                LoginView()
            case .twoFactorRequired:
                GateView(title: "فعّل المصادقة الثنائية",
                         message: "يلزم تفعيل المصادقة الثنائية على حسابك في سبق قبل استخدام التطبيق.")
            case .noAccess(let me):
                GateView(title: "لا يملك حسابك صلاحية الناشرين",
                         message: "\(me.displayName): يحتاج الحساب صلاحية إدارة الناشرين أو مراجعة الأخبار.")
            case .failed(let message):
                GateView(title: "تعذر فتح التطبيق", message: message, retry: true)
            case .ready:
                MainTabs()
            }
        }
        .task { await model.bootstrap() }
    }
}

/// Signed in but blocked (no access, 2FA missing, failure).
private struct GateView: View {
    @Environment(PublishersModel.self) private var model
    let title: String
    let message: String
    var retry = false

    var body: some View {
        VStack(spacing: DeskLayout.space16) {
            Spacer()
            PubEmptyState(title: title, message: message,
                          retry: retry ? { Task { await model.reloadIdentity() } } : nil)
            Button("تسجيل الخروج") { Task { await model.signOut() } }
                .buttonStyle(PillButtonStyle(kind: .soft))
            Spacer()
        }
        .frame(maxWidth: .infinity)
        .background(DeskTheme.background)
    }
}

enum PubTab: Hashable, CaseIterable {
    case today, news, agencies, requests, account

    var title: String {
        switch self {
        case .today: return "اليوم"
        case .news: return "الأخبار"
        case .agencies: return "الوكالات"
        case .requests: return "الطلبات"
        case .account: return "حسابي"
        }
    }

    var symbol: String {
        switch self {
        case .today: return "sun.max"
        case .news: return "newspaper"
        case .agencies: return "building.2"
        case .requests: return "tray.full"
        case .account: return "person.crop.circle"
        }
    }
}

/// Five tabs behind a floating pill bar (the desk's look).
private struct MainTabs: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.scenePhase) private var scenePhase
    @State private var tab: PubTab = .today
    @State private var requestsBadge = 0
    @State private var todayPath = NavigationPath()
    @State private var newsPath = NavigationPath()
    @State private var agenciesPath = NavigationPath()
    @State private var requestsPath = NavigationPath()
    @State private var pushReview: QueueRoute?

    private var atRoot: Bool {
        switch tab {
        case .today: return todayPath.isEmpty
        case .news: return newsPath.isEmpty
        case .agencies: return agenciesPath.isEmpty
        case .requests: return requestsPath.isEmpty
        case .account: return true
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            // The system tab bar is hidden on every tab (not only on the
            // TabView), or iOS 26 still draws its glass bar under ours.
            TabView(selection: $tab) {
                TodayView(path: $todayPath).tag(PubTab.today).toolbar(.hidden, for: .tabBar)
                NewsView(path: $newsPath).tag(PubTab.news).toolbar(.hidden, for: .tabBar)
                AgenciesView(path: $agenciesPath).tag(PubTab.agencies).toolbar(.hidden, for: .tabBar)
                RequestsView(path: $requestsPath, onCount: { requestsBadge = $0 }).tag(PubTab.requests).toolbar(.hidden, for: .tabBar)
                AccountView().tag(PubTab.account).toolbar(.hidden, for: .tabBar)
            }
            .toolbar(.hidden, for: .tabBar)
            if atRoot { FloatingTabBar(selection: $tab, badges: [.requests: requestsBadge]) }
        }
        .background(DeskTheme.background)
        .modifier(ToastOverlay())
        .sheet(item: $pushReview, onDismiss: {
            model.didChange(nil)
        }) { route in
            NavigationStack {
                Group {
                    switch route {
                    case .article(let id): ArticleReviewView(articleID: id)
                    case .tweet(let id): TweetReviewView(postID: id)
                    }
                }
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("إغلاق") { pushReview = nil }
                    }
                }
            }
            .environment(model)
            .modifier(ToastOverlay())
        }
        .onChange(of: model.destination, initial: true) { _, destination in
            guard let destination else { return }
            model.destination = nil
            switch destination {
            case .article(let id):
                tab = .today
                todayPath = NavigationPath()
                model.focusDecidedID = "article:\(id)"
                pushReview = .article(id)
            case .tweet(let id):
                tab = .today
                todayPath = NavigationPath()
                model.focusDecidedID = "tweet:\(id)"
                pushReview = .tweet(id)
            case .request, .application:
                pushReview = nil
                requestsPath = NavigationPath()
                model.requestTarget = destination
                model.requestRevision += 1
                tab = .requests
            case .attention:
                agenciesPath = NavigationPath()
                model.showAttention = true
                tab = .agencies
            case .today:
                pushReview = nil
                todayPath = NavigationPath()
                tab = .today
            }
        }
        .onChange(of: scenePhase) { old, next in
            if next == .background { wasAway = true }
            if next == .active {
                if wasAway { wasAway = false; model.didChange(nil) }
                Task { await model.resumePush() }
            }
        }
    }
    @State private var wasAway = false
}

extension QueueRoute: Identifiable {
    var id: String {
        switch self {
        case .article(let id): return "article:\(id)"
        case .tweet(let id): return "tweet:\(id)"
        }
    }
}

private struct FloatingTabBar: View {
    @Binding var selection: PubTab
    let badges: [PubTab: Int]

    var body: some View {
        HStack(spacing: 4) {
            ForEach(PubTab.allCases, id: \.self) { item in
                Button {
                    withAnimation(.spring(duration: 0.3)) { selection = item }
                } label: {
                    VStack(spacing: 2) {
                        Image(systemName: item.symbol)
                            .font(.system(size: 18, weight: .semibold))
                            .overlay(alignment: .topTrailing) {
                                if let count = badges[item], count > 0 {
                                    Text(verbatim: count > 99 ? "99+" : String(count))
                                        .font(DeskFonts.app(size: 10, weight: .bold))
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 5)
                                        .frame(minWidth: 16, minHeight: 16)
                                        .background(DeskTheme.danger, in: Capsule())
                                        .offset(x: 10, y: -6)
                                }
                            }
                        Text(item.title)
                            .font(DeskFonts.app(size: 11, weight: .semibold))
                    }
                    .foregroundStyle(selection == item ? DeskTheme.link : DeskTheme.textTertiary)
                    .frame(maxWidth: .infinity, minHeight: 52)
                    .background(selection == item ? DeskTheme.softBlue : .clear, in: Capsule())
                    .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(item.title)
                .accessibilityAddTraits(selection == item ? .isSelected : [])
            }
        }
        .padding(6)
        .background(.regularMaterial, in: Capsule())
        .background(DeskTheme.surface.opacity(0.7), in: Capsule())
        .shadow(color: DeskShadow.card.color.opacity(2), radius: 16, y: 6)
        .padding(.horizontal, 20)
        .padding(.bottom, 6)
    }
}
