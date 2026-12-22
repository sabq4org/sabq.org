import SwiftUI

private enum MojazTab: CaseIterable {
    case home, live, account

    /// يعيد استخدام تبويبات التطبيق نفسها، فتبقى الروابط العميقة ومكدّساتها كما هي.
    var appTab: AppTab {
        switch self {
        case .home: .home
        case .live: .explore
        case .account: .profile
        }
    }

    var title: String {
        switch self {
        case .home: "الرئيسية"
        case .live: "مباشر"
        case .account: "حسابي"
        }
    }

    var symbol: String {
        switch self {
        case .home: "house"
        case .live: "dot.radiowaves.left.and.right"
        case .account: "person"
        }
    }

    init(_ tab: AppTab) {
        switch tab {
        case .home: self = .home
        case .explore: self = .live
        case .bookmarks, .profile: self = .account
        }
    }
}

/// حاوية تصميم «موجزك»: ثلاثة أقسام، وزر تشغيل، ومشغّل يرافق القارئ بينها.
struct MojazShell: View {
    let path: (AppTab) -> Binding<NavigationPath>

    @Environment(SabqNavigationState.self) private var navigation
    @Environment(ArticlesStore.self) private var articlesStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var mounted: Set<MojazTab> = [.home]
    @Namespace private var zoom
    private let brief = MojazBriefStore.shared
    private let shell = MojazShellState.shared

    private var selected: MojazTab { MojazTab(navigation.selectedTab) }

    private var isAtRoot: Bool {
        let depth = path(selected.appTab).wrappedValue.count
        return depth == 0 || (depth == 1 && shell.isSearchVisible)
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            ForEach(MojazTab.allCases, id: \.self) { tab in
                if mounted.contains(tab) || tab == selected {
                    page(tab)
                        .opacity(tab == selected ? 1 : 0)
                        .allowsHitTesting(tab == selected)
                        .accessibilityHidden(tab != selected)
                }
            }

            if isAtRoot {
                chrome
                    // حاوية بكامل الارتفاع حتى يبقى الشريط خلف لوحة المفاتيح لا فوقها.
                    .frame(maxHeight: .infinity, alignment: .bottom)
                    .ignoresSafeArea(.keyboard, edges: .bottom)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }

            if brief.isExpanded {
                MojazPlayerView()
                    // الإزاحة الإضافية تغطي منطقة الأمان العليا فلا يبقى رأس المشغّل ظاهرًا.
                    .transition(reduceMotion ? .opacity : .move(edge: .bottom).combined(with: .offset(y: 140)))
                    .zIndex(5)
            }
        }
        .background(MojazColor.background.ignoresSafeArea())
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .animation(.spring(response: 0.42, dampingFraction: 0.86), value: isAtRoot)
        .animation(.spring(response: 0.46, dampingFraction: 0.88), value: brief.isExpanded)
        .animation(.spring(response: 0.42, dampingFraction: 0.84), value: brief.isActive)
        .onChange(of: navigation.selectedTab) { _, tab in mounted.insert(MojazTab(tab)) }
        .environment(\.mojazZoomNamespace, zoom)
    }

    private func page(_ tab: MojazTab) -> some View {
        SabqTabNavigation(path: path(tab.appTab), usesReaderColumns: false) {
            Group {
                switch tab {
                case .home: MojazHomeView()
                case .live: MojazLiveView()
                case .account: MojazAccountView()
                }
            }
            .toolbar(.hidden, for: .navigationBar)
            .modifier(MojazDestinations())
        }
        .environment(\.mojazZoomNamespace, zoom)
    }

    // MARK: الشريط السفلي

    private var chrome: some View {
        VStack(spacing: 10) {
            if brief.isActive { MojazMiniPlayer() }
            HStack(spacing: 10) {
                HStack(spacing: 0) {
                    ForEach(MojazTab.allCases, id: \.self) { tabButton($0) }
                }
                .padding(7)
                .frame(height: 68)
                .mojazGlass(Capsule())

                if !brief.isActive {
                    Button {
                        SabqHaptics.medium()
                        brief.start(MojazHomeFeed.lead(from: articlesStore))
                    } label: {
                        Image(systemName: "play.fill")
                            .font(.system(size: 27))
                            .foregroundStyle(MojazColor.numeral)
                            .frame(width: 68, height: 68)
                            .mojazGlass(Circle())
                            .contentShape(Circle())
                    }
                    .buttonStyle(.mojazPress)
                    .accessibilityLabel("شغّل موجزك")
                    .transition(.scale.combined(with: .opacity))
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 34)
        .background(alignment: .bottom) {
            VStack(spacing: 0) {
                LinearGradient(
                    colors: [MojazColor.background.opacity(0), MojazColor.background],
                    startPoint: .top, endPoint: .bottom
                )
                .frame(height: 130)
                // يغطي ما تحت الشريط حتى حافة الشاشة.
                MojazColor.background.frame(height: 60)
            }
            .padding(.bottom, -60)
            .allowsHitTesting(false)
        }
    }

    private func tabButton(_ tab: MojazTab) -> some View {
        let isOn = tab == selected && !shell.isSearchVisible
        return Button {
            SabqHaptics.selection()
            if tab == selected {
                if path(tab.appTab).wrappedValue.isEmpty {
                    NotificationCenter.default.post(name: .sabqHomeScrollToTop, object: nil)
                } else {
                    path(tab.appTab).wrappedValue = NavigationPath()
                }
            } else {
                withAnimation(.spring(response: 0.38, dampingFraction: 0.74)) {
                    navigation.selectedTab = tab.appTab
                }
            }
        } label: {
            HStack(spacing: 9) {
                Image(systemName: tab.symbol)
                    .font(.system(size: 22, weight: isOn ? .semibold : .medium))
                if isOn {
                    Text(tab.title)
                        .mojazFont(16, .heavy)
                        .lineLimit(1)
                        .fixedSize()
                }
            }
            .foregroundStyle(isOn ? Color.white : Color(mojaz: 0x3B4C5E))
            .padding(.horizontal, isOn ? 22 : 0)
            .frame(maxWidth: isOn ? nil : .infinity)
            .frame(height: 54)
            .background {
                if isOn {
                    Capsule()
                        .fill(MojazColor.selected)
                        .shadow(color: MojazColor.action.opacity(0.38), radius: 10, y: 8)
                }
            }
            .contentShape(Capsule())
        }
        .buttonStyle(.plain)
        .layoutPriority(isOn ? 1 : 0)
        .accessibilityLabel(tab.title)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}

/// وجهات لا وجود لها في التصميم السابق.
enum MojazRoute: Hashable {
    case explore, settings, search, bookmarks
}

private struct MojazDestinations: ViewModifier {
    func body(content: Content) -> some View {
        content.navigationDestination(for: MojazRoute.self) { route in
            switch route {
            case .explore: ExploreView()
            case .settings: SettingsView()
            case .bookmarks: BookmarksView()
            case .search: MojazSearchView()
            }
        }
    }
}

// MARK: - المشغّل المصغّر

private struct MojazMiniPlayer: View {
    private let brief = MojazBriefStore.shared

    var body: some View {
        if let article = brief.current {
            HStack(spacing: 12) {
                Button {
                    brief.isExpanded = true
                } label: {
                    HStack(spacing: 12) {
                        MojazPhoto(article: article, pixels: 180)
                            .frame(width: 50, height: 50)
                            .clipShape(Circle())
                        VStack(alignment: .leading, spacing: 2) {
                            Text(verbatim: "موجزك، \(brief.index + 1) من \(brief.items.count)")
                                .mojazFont(13, .bold)
                                .foregroundStyle(MojazColor.link)
                            Text(article.title)
                                .mojazFont(15, .bold)
                                .foregroundStyle(MojazColor.text)
                                .lineLimit(1)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityHint("يفتح الموجز كاملًا")

                Button {
                    SabqHaptics.light()
                    brief.toggle()
                } label: {
                    MojazPlayGlyph(isPlaying: brief.isPlaying, isPreparing: brief.isPreparing, size: 19)
                        .frame(width: 50, height: 50)
                        .background(MojazColor.selected, in: Circle())
                }
                .buttonStyle(.mojazPress)
                .accessibilityLabel(brief.isPlaying ? "إيقاف مؤقت" : "تشغيل")
            }
            .padding(8)
            .mojazGlass(Capsule())
            .gesture(
                DragGesture(minimumDistance: 18).onEnded { value in
                    if value.translation.height < -20 { brief.isExpanded = true }
                    if value.translation.height > 24 { brief.close() }
                }
            )
            .accessibilityAction(named: "إغلاق الموجز") { brief.close() }
            .transition(.move(edge: .bottom).combined(with: .opacity))
        }
    }
}

struct MojazPlayGlyph: View {
    let isPlaying: Bool
    let isPreparing: Bool
    let size: CGFloat

    var body: some View {
        if isPreparing {
            ProgressView().tint(.white)
        } else {
            Image(systemName: isPlaying ? "pause.fill" : "play.fill")
                .font(.system(size: size, weight: .bold))
                .foregroundStyle(.white)
                .contentTransition(.symbolEffect(.replace))
        }
    }
}
