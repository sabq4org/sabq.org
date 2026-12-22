import SwiftUI

struct MojazLiveView: View {
    @Environment(ArticlesStore.self) private var articlesStore
    @Environment(SabqNavigationState.self) private var navigation
    @Environment(\.scenePhase) private var scenePhase
    private let sports = MojazSportsStore.shared
    @State private var cover: Article?
    @State private var openedFixture: RsFixture?

    private var isVisible: Bool { navigation.selectedTab == .explore }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView(showsIndicators: false) {
                VStack(spacing: 0) {
                    header.id("top")
                    if !sports.fixtures.isEmpty {
                        scoreCard
                            .padding(.horizontal, 20)
                            .padding(.top, -210)
                    } else if sports.hasLoaded {
                        Text("لا مباريات الآن")
                            .mojazFont(20, .heavy)
                            .foregroundStyle(MojazColor.text)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 40)
                            .mojazCard(radius: 36)
                            .padding(.horizontal, 20)
                            .padding(.top, -150)
                    }
                    if sports.standings.count >= 5 { race.padding(.top, 34) }
                    if sports.contest != nil { nextMatch.padding(.top, 30) }
                    if sports.hasLoaded { links.padding(.top, 14) }
                    Color.clear.frame(height: 180)
                }
            }
            .ignoresSafeArea(edges: .top)
            .refreshable { await sports.load(force: true) }
            .onReceive(NotificationCenter.default.publisher(for: .sabqHomeScrollToTop)) { _ in
                withAnimation { proxy.scrollTo("top", anchor: .top) }
            }
        }
        .background(MojazColor.background.ignoresSafeArea())
        .sabqRTL()
        .sabqScreen("Explore")
        .sheet(item: $openedFixture) { RoshnMatchCenter(fixtureId: $0.id) }
        .task {
            let result = await articlesStore.loadCategoryArticles(slug: ArticleCategory.sports.slug)
            cover = result.articles.first(where: MojazHomeFeed.hasPhoto)
        }
        .task(id: "\(isVisible)-\(scenePhase == .active)") { await follow() }
    }

    /// كل 30 ثانية أثناء مباراة جارية والشاشة ظاهرة، وإلا كل خمس دقائق.
    private func follow() async {
        guard isVisible, scenePhase == .active else { return }
        await sports.load()
        while !Task.isCancelled {
            let isLive = sports.fixtures.contains { $0.status.live }
            try? await Task.sleep(for: .seconds(isLive ? 30 : 300))
            guard !Task.isCancelled else { return }
            await sports.load(force: true)
        }
    }

    private var header: some View {
        ZStack(alignment: .topLeading) {
            Group {
                if let cover {
                    MojazPhoto(article: cover, pixels: 1400)
                } else {
                    MojazColor.pale
                }
            }
            .overlay {
                LinearGradient(
                    stops: [
                        .init(color: Color(mojaz: 0x0B7BC1, opacity: 0.4), location: 0),
                        .init(color: Color(mojaz: 0x0B7BC1, opacity: 0), location: 0.4),
                        .init(color: MojazColor.background, location: 1),
                    ],
                    startPoint: .top, endPoint: .bottom
                )
            }
            Text("مباشر")
                .mojazFont(34, .heavy)
                .foregroundStyle(.white)
                .shadow(color: Color(mojaz: 0x0A4A78, opacity: 0.45), radius: 8)
                .padding(.top, 62)
                .padding(.horizontal, 20)
                .accessibilityAddTraits(.isHeader)
        }
        .frame(height: 430)
        .clipped()
    }

    // MARK: النتائج

    private var scoreCard: some View {
        VStack(spacing: 0) {
            ForEach(Array(sports.fixtures.enumerated()), id: \.element.id) { offset, fixture in
                if offset > 0 { Rectangle().fill(Color(mojaz: 0xD5E3EE)).frame(height: 1).padding(.vertical, 14) }
                Button { openedFixture = fixture } label: {
                    if offset == 0 { mainMatch(fixture) } else { smallMatch(fixture) }
                }
                .buttonStyle(.mojazPress)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(spoken(fixture))
                .accessibilityAddTraits(.isButton)
            }
        }
        .padding(20)
        .mojazGlass(RoundedRectangle(cornerRadius: 36, style: .continuous))
    }

    private func mainMatch(_ fixture: RsFixture) -> some View {
        VStack(spacing: 12) {
            HStack {
                Text(verbatim: "دوري روشن، \(fixture.round)")
                    .mojazFont(15, .bold)
                    .foregroundStyle(MojazColor.link)
                Spacer(minLength: 8)
                Text(status(fixture))
                    .mojazFont(15, fixture.status.live ? .heavy : .regular)
                    .foregroundStyle(fixture.status.live ? MojazColor.numeral : MojazColor.secondary)
            }
            HStack(spacing: 6) {
                name(fixture.home.name, size: 24, edge: .leading)
                score(fixture, size: 62, ink: MojazColor.numeral, dash: 14)
                name(fixture.away.name, size: 24, edge: .trailing)
            }
        }
        .contentShape(Rectangle())
    }

    private func smallMatch(_ fixture: RsFixture) -> some View {
        HStack(spacing: 6) {
            name(fixture.home.name, size: 19, edge: .leading)
            score(fixture, size: 30, ink: MojazColor.text, dash: 10)
            name(fixture.away.name, size: 19, edge: .trailing)
        }
        .frame(minHeight: 44)
        .contentShape(Rectangle())
    }

    private func name(_ text: String, size: CGFloat, edge: Alignment) -> some View {
        Text(text)
            .mojazFont(size, size > 20 ? .heavy : .bold)
            .foregroundStyle(MojazColor.text)
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .frame(maxWidth: .infinity, alignment: edge)
    }

    @ViewBuilder
    private func score(_ fixture: RsFixture, size: CGFloat, ink: Color, dash: CGFloat) -> some View {
        if fixture.started {
            HStack(spacing: size > 40 ? 14 : 10) {
                Text(verbatim: "\(fixture.goals.home ?? 0)")
                Capsule().fill(Color(mojaz: 0xA9D6F2)).frame(width: dash, height: 5)
                Text(verbatim: "\(fixture.goals.away ?? 0)")
            }
            .mojazFont(size, .heavy)
            .monospacedDigit()
            .foregroundStyle(ink)
            .fixedSize()
        } else {
            Text(fixture.kickoff.map { SabqFormatters.localTime.string(from: $0) } ?? "")
                .mojazFont(size > 40 ? 34 : 22, .heavy)
                .monospacedDigit()
                .foregroundStyle(ink)
                .fixedSize()
        }
    }

    private func status(_ fixture: RsFixture) -> String {
        if fixture.status.live, let minute = fixture.status.elapsed { return "الدقيقة \(minute)" }
        if let day = fixture.kickoff, !SabqFormatters.riyadhCalendar.isDateInToday(day) {
            let label = SabqFormatters.riyadhDayMonth.string(from: day)
            return fixture.status.finished ? "\(fixture.status.label)، \(label)" : label
        }
        return fixture.status.label
    }

    private func spoken(_ fixture: RsFixture) -> String {
        guard fixture.started else { return "\(fixture.home.name) و\(fixture.away.name)، \(status(fixture))" }
        return "\(fixture.home.name) \(fixture.goals.home ?? 0)، \(fixture.away.name) \(fixture.goals.away ?? 0)، \(status(fixture))"
    }

    // MARK: الصدارة

    private var race: some View {
        let top = Array(sports.standings.prefix(5))
        let best = Double(top.first?.points ?? 0)
        let least = Double(top.last?.points ?? 0)
        return VStack(spacing: 8) {
            MojazSectionTitle(title: "صراع الصدارة").padding(.bottom, 6)
            ForEach(top) { row in
                let share = best > least ? (Double(row.points) - least) / (best - least) : 1
                HStack(spacing: 14) {
                    Text(verbatim: "\(row.rank)")
                        .mojazFont(17, .bold)
                        .foregroundStyle(MojazColor.secondary)
                        .frame(width: 18, alignment: .leading)
                    GeometryReader { geo in
                        Text(row.team.name)
                            .mojazFont(17, .heavy)
                            .lineLimit(1)
                            .foregroundStyle(row.rank == 1 ? Color.white : MojazColor.text)
                            .padding(.horizontal, 18)
                            .frame(width: geo.size.width * (0.58 + 0.42 * share), height: 44, alignment: .leading)
                            .background(row.rank == 1 ? MojazColor.selected : MojazColor.pale, in: Capsule())
                    }
                    .frame(height: 44)
                    Text(verbatim: "\(row.points)")
                        .mojazFont(20, .heavy)
                        .monospacedDigit()
                        .foregroundStyle(MojazColor.text)
                        .frame(minWidth: 28, alignment: .trailing)
                }
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(row.rank)، \(row.team.name)، \(MojazCopy.points(row.points))")
            }
        }
        .padding(.horizontal, 20)
    }

    // MARK: القمة القادمة

    private var nextMatch: some View {
        let meta = sports.contest?.metadata
        return VStack(alignment: .leading, spacing: 6) {
            Text("القمة القادمة").mojazFont(15, .bold)
            Text(verbatim: "\(meta?.home?.name ?? "") و\(meta?.away?.name ?? "")")
                .mojazFont(28, .heavy)
            if let date = sports.contest?.locksAtDate {
                let parts = [
                    SabqFormatters.riyadhWeekdayDay.string(from: date),
                    SabqFormatters.localTime.string(from: date),
                    meta?.venue ?? "",
                ]
                Text(parts.filter { !$0.isEmpty }.joined(separator: "، ")).mojazFont(15)
            }
            Button {
                navigation.paths[.home] = NavigationPath()
                navigation.selectedTab = .home
                Task {
                    try? await Task.sleep(for: .milliseconds(350))
                    MojazShellState.shared.predictionRequest += 1
                }
            } label: {
                Text("توقّع النتيجة")
                    .mojazFont(17, .heavy)
                    .foregroundStyle(MojazColor.link)
                    .frame(maxWidth: .infinity)
                    .frame(height: 50)
                    .background(Color.white, in: Capsule())
                    .contentShape(Capsule())
            }
            .buttonStyle(.mojazPress)
            .padding(.top, 12)
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .background {
            RoundedRectangle(cornerRadius: 34, style: .continuous)
                .fill(MojazColor.predictionGradient)
                .shadow(color: MojazColor.action.opacity(0.32), radius: 20, y: 16)
        }
        .padding(.horizontal, 20)
    }

    private var links: some View {
        NavigationLink(value: RoshnRoute()) {
            Text("كل مباريات دوري روشن")
                .mojazFont(16, .heavy)
                .foregroundStyle(MojazColor.link)
                .frame(maxWidth: .infinity)
                .frame(height: 54)
                .background(MojazColor.soft, in: Capsule())
                .contentShape(Capsule())
        }
        .buttonStyle(.mojazPress)
        .padding(.horizontal, 20)
    }
}
