import SwiftUI

/// «يهمك الآن»: خبر كبير بصورته وخبران بجانبه.
struct MojazBento: View {
    let articles: [Article]

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            NavigationLink(value: articles[0]) {
                GeometryReader { geo in
                    MojazPhotoCard(article: articles[0], width: geo.size.width, height: 300)
                }
                .frame(height: 300)
            }
            .buttonStyle(.mojazPress)
            .frame(maxWidth: .infinity)

            VStack(spacing: 14) {
                small(articles[1])
                small(articles[2])
            }
            .frame(width: 132)
        }
    }

    private func small(_ article: Article) -> some View {
        NavigationLink(value: article) {
            VStack(alignment: .leading, spacing: 8) {
                MojazPhoto(article: article, pixels: 420)
                    .frame(height: 70)
                    .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                Text(article.title)
                    .mojazFont(14, .semibold)
                    .lineSpacing(4)
                    .lineLimit(4)
                    .multilineTextAlignment(.leading)
                    .foregroundStyle(MojazColor.text)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .contentShape(Rectangle())
            .accessibilityElement(children: .combine)
        }
        .buttonStyle(.mojazPress)
    }
}

struct MojazWideCard: View {
    let article: Article

    var body: some View {
        MojazPhoto(article: article, pixels: 1200)
            .frame(maxWidth: .infinity)
            .frame(height: 290)
            .overlay(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 5) {
                    Text(article.categoryTitle)
                        .mojazFont(14, .bold)
                        .foregroundStyle(MojazColor.link)
                    Text(article.title)
                        .mojazFont(19, .heavy)
                        .lineSpacing(5)
                        .lineLimit(3)
                        .multilineTextAlignment(.leading)
                        .foregroundStyle(MojazColor.text)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 17)
                .padding(.vertical, 14)
                .mojazGlass(RoundedRectangle(cornerRadius: 26, style: .continuous), floats: false)
                .padding(10)
            }
            .clipShape(RoundedRectangle(cornerRadius: 34, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: 34, style: .continuous))
            .aiImageBadgeOverlay(
                isVisible: article.isAiGeneratedImage, model: article.aiImageModel,
                inset: 14, corner: .topLeading
            )
            .shadow(color: MojazColor.shadow.opacity(0.10), radius: 15, y: 10)
            .accessibilityElement(children: .combine)
    }
}

// MARK: - توقّع قمة الجولة

struct MojazPredictionCard: View {
    @Environment(AuthStore.self) private var authStore
    private let sports = MojazSportsStore.shared

    @State private var home = 0
    @State private var away = 0
    @State private var isLocked = false
    @State private var isSaving = false
    @State private var failure: String?
    @State private var showLogin = false
    @State private var submitAfterLogin = false

    var body: some View {
        if let contest = sports.contest,
           let homeName = contest.metadata?.home?.name, let awayName = contest.metadata?.away?.name {
            VStack(spacing: 18) {
                HStack {
                    Text(verbatim: "توقّع قمة \(contest.metadata?.round ?? "الجولة")")
                    Spacer(minLength: 8)
                    if let date = contest.locksAtDate {
                        Text(verbatim: "\(SabqFormatters.riyadhDayMonth.string(from: date))، \(SabqFormatters.localTime.string(from: date))")
                    }
                }
                .mojazFont(15, .bold)

                HStack(alignment: .top, spacing: 8) {
                    column(homeName, value: $home)
                    Spacer(minLength: 0)
                    column(awayName, value: $away)
                }

                Button { submit(contest) } label: {
                    Group {
                        if isSaving {
                            ProgressView().tint(MojazColor.link)
                        } else {
                            Text(isLocked ? "ثبت توقعك، اضغط للتعديل" : "ثبّت توقعك")
                        }
                    }
                    .mojazFont(17, .heavy)
                    .foregroundStyle(MojazColor.link)
                    .frame(maxWidth: .infinity)
                    .frame(height: 52)
                    .background(Color.white, in: Capsule())
                    .contentShape(Capsule())
                }
                .buttonStyle(.mojazPress)
                .disabled(isSaving)

                if failure != nil || sports.prize != nil {
                    Text(failure ?? "\(MojazCopy.points(sports.prize ?? 0)) يتقاسمها من أصاب")
                        .mojazFont(14, .semibold)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .foregroundStyle(.white)
            .padding(20)
            .background {
                RoundedRectangle(cornerRadius: 34, style: .continuous)
                    .fill(MojazColor.predictionGradient)
                    .shadow(color: MojazColor.action.opacity(0.32), radius: 20, y: 16)
            }
            .onChange(of: contest, initial: true) { _, fresh in restore(fresh) }
            .sheet(isPresented: $showLogin, onDismiss: resumeAfterLogin) { LoginSheet() }
            .task(id: authStore.isLoggedIn) {
                // توقع العضو المحفوظ لا يصل إلا بجلسته.
                if authStore.isLoggedIn, contest.myEntry == nil { await sports.load(force: true) }
            }
        }
    }

    private func column(_ name: String, value: Binding<Int>) -> some View {
        VStack(spacing: 6) {
            Text(name)
                .mojazFont(24, .heavy)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            HStack(spacing: 0) {
                stepButton("plus", label: "زد أهداف \(name)") { value.wrappedValue = min(9, value.wrappedValue + 1) }
                Text(verbatim: "\(value.wrappedValue)")
                    .mojazFont(58, .heavy)
                    .monospacedDigit()
                    .contentTransition(.numericText(value: Double(value.wrappedValue)))
                    .frame(maxWidth: .infinity)
                    .accessibilityLabel("\(name)، \(value.wrappedValue)")
                stepButton("minus", label: "أنقص أهداف \(name)") { value.wrappedValue = max(0, value.wrappedValue - 1) }
            }
        }
        .frame(width: 140)
    }

    private func stepButton(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button {
            SabqHaptics.light()
            failure = nil
            withAnimation(.snappy) { action() }
        } label: {
            Image(systemName: symbol)
                .font(.system(size: 17, weight: .semibold))
                .frame(width: 44, height: 44)
                .background(Color.white.opacity(0.24), in: Circle())
                .contentShape(Circle())
        }
        .buttonStyle(.mojazPress)
        .disabled(isLocked || isSaving)
        .opacity(isLocked ? 0.45 : 1)
        .accessibilityLabel(label)
    }

    private func restore(_ contest: PredContest) {
        guard let saved = contest.myEntry?.payload, let savedHome = saved.predHome, let savedAway = saved.predAway else { return }
        home = savedHome
        away = savedAway
        isLocked = true
    }

    private func submit(_ contest: PredContest) {
        if isLocked {
            withAnimation(.snappy) { isLocked = false }
            return
        }
        guard authStore.isLoggedIn else {
            submitAfterLogin = true
            showLogin = true
            return
        }
        isSaving = true
        failure = nil
        Task {
            do {
                _ = try await APIClient.shared.submitPredEntry(contestId: contest.id, home: home, away: away)
                SabqHaptics.medium()
                withAnimation(.snappy) { isLocked = true }
            } catch {
                failure = "لم يُحفظ توقعك، حاول مرة أخرى"
            }
            isSaving = false
        }
    }

    private func resumeAfterLogin() {
        defer { submitAfterLogin = false }
        guard submitAfterLogin, authStore.isLoggedIn, let contest = sports.contest else { return }
        submit(contest)
    }
}

// MARK: - رقم الأسبوع

struct MojazEconomyCard: View {
    private let economy = EconomyStore.shared

    var body: some View {
        if let week = economy.snapshot?.weekly, week.totalValue > 0 {
            let previous = week.totalValue / max(0.01, 1 + week.totalChangePct / 100)
            let peak = max(previous, week.totalValue)
            NavigationLink(value: EconomyRoute()) {
                HStack(alignment: .bottom, spacing: 16) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text("إنفاق نقاط البيع في أسبوع")
                            .mojazFont(14)
                            .foregroundStyle(MojazColor.secondary)
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(EconomyFormat.trimNum(week.totalValue / 1e9, 2))
                                .mojazFont(34, .heavy)
                            Text("مليار ريال")
                                .mojazFont(16, .semibold)
                        }
                        .foregroundStyle(MojazColor.text)
                        Text(change(week.totalChangePct))
                            .mojazFont(14)
                            .foregroundStyle(MojazColor.secondary)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    HStack(alignment: .bottom, spacing: 7) {
                        bar(previous / peak, MojazColor.pale)
                        bar(week.totalValue / peak, MojazColor.action)
                    }
                    .frame(height: 78, alignment: .bottom)
                    .accessibilityHidden(true)
                }
                .padding(.vertical, 18)
                .padding(.horizontal, 20)
                .mojazCard()
                .accessibilityElement(children: .combine)
            }
            .buttonStyle(.mojazPress)
        }
    }

    private func bar(_ share: Double, _ color: Color) -> some View {
        RoundedRectangle(cornerRadius: 13, style: .continuous)
            .fill(color)
            .frame(width: 26, height: max(26, 78 * share))
    }

    private func change(_ percent: Double) -> String {
        if abs(percent) < 0.05 { return "مثل الأسبوع السابق" }
        return "\(percent < 0 ? "أقل" : "أعلى") بنسبة \(EconomyFormat.fmtPct(percent)) عن الأسبوع السابق"
    }
}
