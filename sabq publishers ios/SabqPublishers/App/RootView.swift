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

    var body: some View {
        ZStack(alignment: .bottom) {
            // The system tab bar is hidden on every tab (not only on the
            // TabView), or iOS 26 still draws its glass bar under ours.
            TabView(selection: $tab) {
                TodayView(openTab: { tab = $0 }).tag(PubTab.today).toolbar(.hidden, for: .tabBar)
                NewsView().tag(PubTab.news).toolbar(.hidden, for: .tabBar)
                AgenciesView().tag(PubTab.agencies).toolbar(.hidden, for: .tabBar)
                RequestsView(onCount: { requestsBadge = $0 }).tag(PubTab.requests).toolbar(.hidden, for: .tabBar)
                AccountView().tag(PubTab.account).toolbar(.hidden, for: .tabBar)
            }
            .toolbar(.hidden, for: .tabBar)
            FloatingTabBar(selection: $tab, badges: [.requests: requestsBadge])
        }
        .modifier(ToastOverlay())
        .ignoresSafeArea(.keyboard)
        // A tapped notification: its story over the tabs, or the tab holding the item.
        .sheet(item: Binding(
            get: { model.pendingArticleID.map(PushArticle.init) },
            set: { if $0 == nil { model.closePushArticle() } else { model.pendingArticleID = $0?.id } }
        )) { article in
            NavigationStack {
                ArticleReviewView(articleID: article.id)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("اليوم") { model.closePushArticle() }
                        }
                    }
            }
            .environment(model)
        }
        .onChange(of: model.pendingTab) { _, requested in
            guard let requested else { return }
            tab = requested
            model.pendingTab = nil
        }
        .task { if let requested = model.pendingTab { tab = requested; model.pendingTab = nil } }
        // Notifications turned on in Settings while away: register again on return.
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await model.resumePush() } }
        }
    }
}

private struct PushArticle: Identifiable {
    let id: String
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
                                    Text(verbatim: "\(min(count, 99))")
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
