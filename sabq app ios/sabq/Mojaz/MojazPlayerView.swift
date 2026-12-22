import SwiftUI

/// الموجز كاملًا: صورة الخبر، ونصه يتلوّن كلمةً كلمة مع الصوت، ثم شاشة النهاية.
struct MojazPlayerView: View {
    @Environment(AuthStore.self) private var authStore
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private let brief = MojazBriefStore.shared
    private let loyalty = MojazLoyaltyStore.shared
    @State private var pull: CGFloat = 0
    @State private var showLogin = false

    var body: some View {
        ZStack {
            backdrop
            VStack(spacing: 0) {
                header
                if brief.isFinished {
                    ending
                } else if let article = brief.current {
                    story(article)
                }
            }
        }
        .offset(y: pull)
        .gesture(
            DragGesture(minimumDistance: 20)
                .onChanged { pull = max(0, $0.translation.height) }
                .onEnded { value in
                    if value.predictedEndTranslation.height > 260 { brief.collapse() }
                    withAnimation(.spring(response: 0.36, dampingFraction: 0.85)) { pull = 0 }
                }
        )
        .sabqRTL()
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape) { brief.collapse() }
        .sheet(isPresented: $showLogin) { LoginSheet() }
        .task(id: brief.isFinished) {
            if brief.isFinished { await loyalty.load(isLoggedIn: authStore.isLoggedIn, maxAge: 0) }
        }
    }

    // MARK: الخلفية والرأس

    private var backdrop: some View {
        Color(mojaz: 0xEEF7FE)
            .overlay {
                if let article = brief.current {
                    MojazPhoto(article: article, pixels: 160)
                        .blur(radius: 60)
                        .saturation(1.6)
                        .id(article.id)
                        .transition(.opacity)
                }
            }
            .overlay {
                LinearGradient(
                    stops: [
                        .init(color: Color(mojaz: 0xF4FAFF, opacity: 0.62), location: 0),
                        .init(color: Color(mojaz: 0xF4FAFF, opacity: 0.9), location: 0.52),
                        .init(color: Color(mojaz: 0xF4FAFF, opacity: 0.94), location: 1),
                    ],
                    startPoint: .top, endPoint: .bottom
                )
            }
            .clipped()
            .ignoresSafeArea()
            .animation(.easeInOut(duration: 0.6), value: brief.index)
            .accessibilityHidden(true)
    }

    private var header: some View {
        HStack(spacing: 14) {
            Button { brief.collapse() } label: {
                Image(systemName: "chevron.down")
                    .font(.system(size: 18, weight: .bold))
                    .foregroundStyle(MojazColor.text)
                    .frame(width: 46, height: 46)
                    .mojazGlass(Circle())
                    .contentShape(Circle())
            }
            .buttonStyle(.mojazPress)
            .accessibilityLabel("تصغير الموجز")

            HStack(spacing: 5) {
                ForEach(brief.items.indices, id: \.self) { i in
                    let share = brief.isFinished || i < brief.index ? 1 : (i == brief.index ? brief.progress : 0)
                    GeometryReader { geo in
                        Capsule()
                            .fill(Color(mojaz: 0x3C6E96, opacity: 0.2))
                            .overlay(alignment: .leading) {
                                Capsule()
                                    .fill(MojazColor.action)
                                    .frame(width: geo.size.width * share)
                            }
                            .clipShape(Capsule())
                    }
                    .frame(height: 6)
                    // حركة متجددة أثناء الإغلاق تمنع اكتمال خروج المشغّل من الشاشة.
                    .animation(brief.isExpanded ? .linear(duration: 0.5) : nil, value: share)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("الخبر \(brief.index + 1) من \(brief.items.count)")
        }
        .padding(.horizontal, 20)
        .padding(.top, 6)
    }

    // MARK: الخبر

    private func story(_ article: Article) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            MojazPhoto(article: article, pixels: 1200)
                .frame(maxWidth: .infinity)
                .frame(minHeight: 150, maxHeight: 230)
                .clipShape(RoundedRectangle(cornerRadius: 34, style: .continuous))
                .aiImageBadgeOverlay(
                    isVisible: article.isAiGeneratedImage, model: article.aiImageModel,
                    inset: 14, corner: .topLeading
                )
                .shadow(color: Color(mojaz: 0x144673).opacity(0.2), radius: 20, y: 16)
                .id(article.id)
                .transition(.opacity)

            Text(article.title)
                .mojazFont(15, .bold)
                .lineSpacing(4)
                .lineLimit(2)
                .foregroundStyle(MojazColor.link)
                .padding(.top, 22)
                .padding(.horizontal, 4)

            if brief.didFail {
                VStack(alignment: .leading, spacing: 8) {
                    Text("تعذّر تشغيل الصوت الآن")
                        .mojazFont(25, .heavy)
                        .foregroundStyle(MojazColor.text)
                    Text("اضغط زر التشغيل للمحاولة مرة أخرى.")
                        .mojazFont(18)
                        .foregroundStyle(MojazColor.secondary)
                }
                .padding(.top, 14)
                .padding(.horizontal, 4)
                Spacer(minLength: 0)
            } else {
                MojazKaraoke(text: brief.text(for: article), isPlaying: brief.isExpanded && brief.isPlaying && !brief.isPreparing)
                    .id(article.id)
                    .padding(.horizontal, 4)
            }

            if SabqAudioPlayer.shared.provider(for: MojazBriefStore.key(for: article)) == "humain" {
                Text("الصوت عبر HUMAIN")
                    .mojazFont(13)
                    .foregroundStyle(MojazColor.secondary)
                    .frame(maxWidth: .infinity)
                    .padding(.top, 8)
            }

            controls.padding(.top, 14).padding(.bottom, 16)
        }
        .padding(.horizontal, 20)
        .padding(.top, 18)
        .animation(.easeInOut(duration: 0.35), value: brief.index)
    }

    /// التالي على اليسار لأن الأخبار تتقدم يسارًا.
    private var controls: some View {
        HStack(spacing: 26) {
            sideButton("backward.end.fill", label: "الخبر السابق") { brief.previous() }
            Button {
                SabqHaptics.medium()
                brief.toggle()
            } label: {
                MojazPlayGlyph(isPlaying: brief.isPlaying, isPreparing: brief.isPreparing, size: 30)
                    .frame(width: 84, height: 84)
                    .background {
                        Circle()
                            .fill(MojazColor.buttonGradient)
                            .shadow(color: MojazColor.action.opacity(0.42), radius: 16, y: 14)
                    }
                    .contentShape(Circle())
            }
            .buttonStyle(.mojazPress)
            .accessibilityLabel(brief.isPlaying ? "إيقاف مؤقت" : "تشغيل")
            sideButton("forward.end.fill", label: "الخبر التالي") { brief.next() }
        }
        .frame(maxWidth: .infinity)
    }

    private func sideButton(_ symbol: String, label: String, action: @escaping () -> Void) -> some View {
        Button {
            SabqHaptics.light()
            action()
        } label: {
            Image(systemName: symbol)
                .font(.system(size: 21, weight: .bold))
                .foregroundStyle(MojazColor.text)
                .frame(width: 58, height: 58)
                .mojazGlass(Circle())
                .contentShape(Circle())
        }
        .buttonStyle(.mojazPress)
        .accessibilityLabel(label)
    }

    // MARK: النهاية

    private var streak: Int {
        authStore.isLoggedIn ? max(1, loyalty.summary?.streakDays ?? brief.guestStreak) : max(1, brief.guestStreak)
    }

    private var ending: some View {
        ScrollView(showsIndicators: false) {
            VStack(spacing: 0) {
                Text(verbatim: "\(streak)")
                    .mojazFont(112, .heavy)
                    .monospacedDigit()
                    .foregroundStyle(MojazColor.action)
                    .contentTransition(.numericText(value: Double(streak)))
                    .frame(height: 118)
                Text(MojazCopy.streakUnit(streak))
                    .mojazFont(30, .heavy)
                    .foregroundStyle(MojazColor.text)
                Text("أنهيت موجزك اليوم")
                    .mojazFont(18)
                    .foregroundStyle(MojazColor.secondary)
                    .padding(.top, 8)
                MojazWeekStrip(streak: streak)
                    .padding(.top, 30)
                Button {
                    if authStore.isLoggedIn { brief.collapse() } else { showLogin = true }
                } label: {
                    Text(authStore.isLoggedIn ? "أكمل التصفح" : "سجّل واجمع نقاطك")
                        .mojazFont(18, .heavy)
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .frame(height: 60)
                        .background {
                            Capsule()
                                .fill(MojazColor.buttonGradient)
                                .shadow(color: MojazColor.action.opacity(0.38), radius: 15, y: 14)
                        }
                        .contentShape(Capsule())
                }
                .buttonStyle(.mojazPress)
                .padding(.top, 36)
                Button {
                    if authStore.isLoggedIn { brief.toggle() } else { brief.collapse() }
                } label: {
                    Text(authStore.isLoggedIn ? "أعد الموجز" : "لاحقًا")
                        .mojazFont(16, .bold)
                        .foregroundStyle(MojazColor.link)
                        .frame(minWidth: 120, minHeight: 52)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .padding(.top, 6)
            }
            .padding(.horizontal, 24)
            .padding(.top, 72)
        }
        .scrollBounceBehavior(.basedOnSize)
        .onAppear { SabqHaptics.medium() }
    }
}

// MARK: - النص المتزامن

/// يوزّع مدة المقطع على الكلمات بحسب طولها ووقفات الترقيم. المشغّل يبلّغ
/// موضعه كل نصف ثانية، فنكمل بين النبضتين بالساعة حتى يتحرك اللون بسلاسة.
private struct MojazKaraoke: View {
    private struct Word: Identifiable {
        let id: Int
        let text: String
        /// نهاية الكلمة من مدة المقطع (0…1).
        let end: Double
    }

    let isPlaying: Bool
    private let words: [Word]
    private let player = SabqAudioPlayer.shared
    @State private var tick = Date()

    init(text: String, isPlaying: Bool) {
        self.isPlaying = isPlaying
        let parts = text.split(whereSeparator: \.isWhitespace).map(String.init)
        let weights = parts.map { part -> Double in
            var weight = Double(part.count) + 1.5
            if let last = part.last {
                if ".؟!".contains(last) { weight += 7 } else if "،؛:".contains(last) { weight += 3.5 }
            }
            return weight
        }
        let total = max(1, weights.reduce(0, +))
        var sum = 0.0
        words = parts.indices.map { i in
            sum += weights[i]
            return Word(id: i, text: parts[i], end: sum / total)
        }
    }

    var body: some View {
        TimelineView(.animation(minimumInterval: 0.12, paused: !isPlaying)) { context in
            let active = activeIndex(at: context.date)
            ScrollViewReader { proxy in
                ScrollView(showsIndicators: false) {
                    MojazWordFlow(spacing: 7, lineHeight: 42) {
                        ForEach(words) { word in
                            Text(word.text)
                                .mojazFont(25, .heavy)
                                .foregroundStyle(color(of: word.id, active: active))
                                .id(word.id)
                        }
                    }
                    .padding(.top, 24)
                    .padding(.bottom, 60)
                }
                .scrollDisabled(isPlaying)
                .onChange(of: active) { _, index in
                    guard MojazBriefStore.shared.isExpanded else { return }
                    withAnimation(.easeInOut(duration: 0.4)) {
                        proxy.scrollTo(max(0, index), anchor: UnitPoint(x: 0.5, y: 0.42))
                    }
                }
            }
        }
        .frame(maxHeight: .infinity)
        .mask {
            VStack(spacing: 0) {
                // السطر الخارج من الأعلى يتلاشى بدل أن يُقصّ من نصفه.
                Color.clear.frame(height: 16)
                LinearGradient(colors: [.clear, .black], startPoint: .top, endPoint: .bottom)
                    .frame(height: 16)
                LinearGradient(
                    stops: [.init(color: .black, location: 0), .init(color: .black, location: 0.7), .init(color: .clear, location: 1)],
                    startPoint: .top, endPoint: .bottom
                )
            }
        }
        .onChange(of: player.currentTime) { _, _ in tick = Date() }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(words.map(\.text).joined(separator: " "))
    }

    private func color(of id: Int, active: Int) -> Color {
        if id == active { return MojazColor.numeral }
        return id < active ? MojazColor.text : Color(mojaz: 0x93A6B8)
    }

    private func activeIndex(at date: Date) -> Int {
        guard player.currentDuration > 0 else { return -1 }
        let drift = isPlaying ? min(0.5, max(0, date.timeIntervalSince(tick))) : 0
        let share = (player.currentTime + drift) / player.currentDuration
        return words.first { $0.end > share }?.id ?? words.count
    }
}

/// أسطر بارتفاع ثابت ومسافة كلمات مستقلة عن مسافة الأسطر.
private struct MojazWordFlow: Layout {
    let spacing: CGFloat
    let lineHeight: CGFloat

    private func lines(_ width: CGFloat, _ subviews: Subviews) -> [CGPoint] {
        var x: CGFloat = 0
        var row = 0
        return subviews.map { view in
            let size = view.sizeThatFits(.unspecified)
            if x > 0, x + size.width > width { x = 0; row += 1 }
            defer { x += size.width + spacing }
            return CGPoint(x: x, y: CGFloat(row) * lineHeight)
        }
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? 320
        let last = lines(width, subviews).last?.y ?? 0
        return CGSize(width: width, height: last + lineHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (view, origin) in zip(subviews, lines(bounds.width, subviews)) {
            view.place(at: CGPoint(x: bounds.minX + origin.x, y: bounds.minY + origin.y), proposal: .unspecified)
        }
    }
}
