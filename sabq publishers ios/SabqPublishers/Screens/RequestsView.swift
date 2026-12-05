import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «الطلبات»: join applications, agency requests (renewal, window extension)
/// and agency tweets waiting for approval.
struct RequestsView: View {
    @Environment(PublishersModel.self) private var model
    let onCount: (Int) -> Void

    private enum Segment: Hashable { case joins, requests, tweets, history }

    @State private var segment: Segment = .requests
    @State private var page: StaffPublisherRequestsPage?
    @State private var tweets: [StaffPublisherQueueItem] = []
    @State private var history: [StaffPublisherHistoryItem]?
    @State private var historyError: String?
    @State private var error: String?
    @State private var busyID: String?
    @State private var offerFor: StaffPublisherRequest?
    @State private var rejectRequest: StaffPublisherRequest?
    @State private var rejectApplication: StaffPublisherApplication?
    @State private var confirm: PendingConfirm?

    private enum PendingConfirm: Identifiable {
        case activate(StaffPublisherRequest)
        case close(StaffPublisherRequest)
        case approve(StaffPublisherApplication)

        var id: String {
            switch self {
            case .activate(let r): return "a" + r.id
            case .close(let r): return "c" + r.id
            case .approve(let a): return "p" + a.id
            }
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space16) {
                    PubHeader(title: "الطلبات", subtitle: "انضمام وتجديد وتغريدات الوكالات")
                    segments
                    if let page {
                        switch segment {
                        case .joins: joins(page.applications)
                        case .requests: requests(page.requests)
                        case .tweets: tweetList
                        case .history: historyList
                        }
                    } else if let error {
                        PubEmptyState(title: "تعذر التحميل", message: error) { Task { await load() } }
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
                    }
                }
                .padding(.horizontal, DeskLayout.pageMargin)
                .padding(.top, DeskLayout.space8)
                .padding(.bottom, DeskLayout.tabBarClearance + 12)
            }
            .background(DeskTheme.background)
            .refreshable {
                await load()
                await loadHistory()
            }
            .navigationDestination(for: QueueRoute.self) { route in
                switch route {
                case .article(let id): ArticleReviewView(articleID: id)
                case .tweet(let id): TweetReviewView(postID: id)
                }
            }
            .toolbar(.hidden, for: .navigationBar)
        }
        .task(id: model.dataVersion) {
            await load()
            await loadHistory()
        }
        .sheet(item: $offerFor) { request in
            OfferSheet(request: request) { offer in
                do {
                    _ = try await model.client.sendPublisherOffer(requestID: request.id, offer: offer)
                    model.didChange("أُرسل العرض للوكالة")
                    return nil
                } catch {
                    if model.handle(error) { return nil }
                    return PublishersModel.message(for: error)
                }
            }
        }
        .sheet(item: $rejectRequest) { request in
            NoteSheet(title: "رفض الطلب", prompt: "ملاحظة اختيارية تصل للوكالة.",
                      actionTitle: "ارفض الطلب", destructive: true) { note in
                do {
                    _ = try await model.client.rejectPublisherRequest(id: request.id, note: note.isEmpty ? nil : note)
                    model.didChange("رُفض الطلب")
                    return nil
                } catch {
                    if model.handle(error) { return nil }
                    return PublishersModel.message(for: error)
                }
            }
        }
        .sheet(item: $rejectApplication) { application in
            NoteSheet(title: "الاعتذار عن الطلب", prompt: "سبب الاعتذار يصل للوكالة بالبريد.",
                      actionTitle: "اعتذر", minLength: 3, destructive: true) { reason in
                do {
                    _ = try await model.client.rejectPublisherApplication(id: application.id, reason: reason)
                    model.didChange("أُرسل الاعتذار")
                    return nil
                } catch {
                    if model.handle(error) { return nil }
                    return PublishersModel.message(for: error)
                }
            }
        }
        .confirmationDialog(confirmTitle, isPresented: confirmBinding, titleVisibility: .visible, presenting: confirm) { item in
            switch item {
            case .activate(let request):
                Button("تأكيد الدفع وتفعيل الباقة") { run(request.id, "فُعّلت الباقة") { try await model.client.activatePublisherRenewal(requestID: request.id) } }
            case .close(let request):
                Button("أغلق الطلب") { run(request.id, "أُغلق الطلب") { try await model.client.closePublisherRequest(id: request.id) } }
            case .approve(let application):
                Button("اقبل وأنشئ الحساب") { run(application.id, "قُبلت الوكالة وأُرسلت بيانات الدخول") { try await model.client.approvePublisherApplication(id: application.id) } }
            }
            Button("إلغاء", role: .cancel) {}
        } message: { item in
            switch item {
            case .activate(let request):
                Text(([request.offer.map(OfferTerms.summary)].compactMap { $0 } + ["تأكد أن الوكالة دفعت قبل التفعيل."])
                    .joined(separator: "\n"))
            case .close: Text("يُغلق الطلب دون إجراء.")
            case .approve(let application):
                Text("ينشأ حساب «\(application.agencyName)» ويصل بريد الدخول بكلمة مرور مؤقتة. النشر التلقائي مطفأ.")
            }
        }
    }

    // MARK: - Segments

    private var segments: some View {
        ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 8) {
            FilterChip(title: "طلبات الوكالات", count: page?.requests.count, selected: segment == .requests) { segment = .requests }
            FilterChip(title: "انضمام", count: page?.applications.count, selected: segment == .joins) { segment = .joins }
            FilterChip(title: "تغريدات", count: tweets.count, selected: segment == .tweets) { segment = .tweets }
            FilterChip(title: "السجل", count: nil, selected: segment == .history) { segment = .history }
        } }
    }

    @ViewBuilder
    private func requests(_ list: [StaffPublisherRequest]) -> some View {
        if list.isEmpty {
            PubEmptyState(title: "لا طلبات مفتوحة", message: "طلبات التجديد والتمديد تظهر هنا.")
        } else {
            LazyVStack(spacing: DeskLayout.cardGap) {
                ForEach(list) { request in requestCard(request) }
            }
        }
    }

    private func requestCard(_ request: StaffPublisherRequest) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                AgencyAvatar(name: request.agencyName, logoURL: request.logoUrl, size: 38)
                VStack(alignment: .leading, spacing: 2) {
                    Text(request.agencyName).deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textPrimary)
                    HStack(spacing: 6) {
                        PubTag(text: request.typeLabel, tone: .info)
                        PubTag(text: statusLabel(request.status), tone: request.canActivate ? .success : .neutral)
                    }
                }
                Spacer()
                WaitChip(since: request.createdAt)
            }
            if let message = request.message, !message.isEmpty {
                Text(message)
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .lineLimit(4)
            }
            if let offer = request.offer {
                OfferTerms(offer: offer)
            }
            if model.canDecide {
                HStack(spacing: 8) {
                    if request.canActivate {
                        Button("فعّل الباقة") { confirm = .activate(request) }
                            .buttonStyle(PillButtonStyle())
                    } else if request.canOffer {
                        Button(request.status == "offered" ? "عرض جديد" : "أرسل عرضًا") { offerFor = request }
                            .buttonStyle(PillButtonStyle())
                    } else {
                        Button("أغلق") { confirm = .close(request) }
                            .buttonStyle(PillButtonStyle(kind: .soft))
                    }
                    Button("ارفض") { rejectRequest = request }
                        .buttonStyle(PillButtonStyle(kind: .danger))
                    Spacer()
                    if busyID == request.id { ProgressView() }
                }
                .disabled(busyID == request.id)
            }
        }
        .deskCard()
    }

    private func statusLabel(_ status: String) -> String {
        switch status {
        case "open": return "جديد"
        case "offered": return "أُرسل العرض"
        case "accepted": return "قبلت العرض"
        default: return status
        }
    }

    @ViewBuilder
    private func joins(_ list: [StaffPublisherApplication]) -> some View {
        if list.isEmpty {
            PubEmptyState(title: "لا طلبات انضمام", message: "طلبات التسجيل من رابط «انضم ناشرًا» تظهر هنا.")
        } else {
            LazyVStack(spacing: DeskLayout.cardGap) {
                ForEach(list) { application in applicationCard(application) }
            }
        }
    }

    private func applicationCard(_ application: StaffPublisherApplication) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                AgencyAvatar(name: application.agencyName, logoURL: application.logoUrl, size: 44)
                VStack(alignment: .leading, spacing: 2) {
                    Text(application.agencyName).deskText(DeskType.rowTitle).foregroundStyle(DeskTheme.textPrimary)
                    Text(application.contactPerson).deskText(DeskType.meta).foregroundStyle(DeskTheme.textSecondary)
                }
                Spacer()
                WaitChip(since: application.createdAt)
            }
            VStack(alignment: .leading, spacing: 4) {
                if let cr = application.commercialRegistration, !cr.isEmpty {
                    Label {
                        Text(verbatim: cr).monospacedDigit()
                    } icon: {
                        Image(systemName: "doc.text")
                    }
                }
                if let address = application.address, !address.isEmpty {
                    Label(address, systemImage: "mappin.and.ellipse")
                }
            }
            .deskText(DeskType.meta)
            .foregroundStyle(DeskTheme.textSecondary)
            if application.loginEmailInUse {
                Label("بريد الدخول مستخدم في حساب آخر: لا يمكن القبول قبل تغييره.", systemImage: "exclamationmark.triangle")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.danger)
            }
            if model.canDecide {
                HStack(spacing: 8) {
                    Button("اقبل") { confirm = .approve(application) }
                        .buttonStyle(PillButtonStyle())
                        .disabled(application.loginEmailInUse)
                    Button("اعتذر") { rejectApplication = application }
                        .buttonStyle(PillButtonStyle(kind: .danger))
                    Spacer()
                    if busyID == application.id { ProgressView() }
                }
                .disabled(busyID == application.id)
            }
        }
        .deskCard()
    }

    @ViewBuilder
    private var tweetList: some View {
        if tweets.isEmpty {
            PubEmptyState(title: "لا تغريدات تنتظر", message: "تغريدات الوكالات التي تحتاج موافقة سبق تظهر هنا.")
        } else {
            LazyVStack(spacing: DeskLayout.cardGap) {
                ForEach(tweets) { item in
                    NavigationLink(value: QueueRoute.tweet(item.entityId)) {
                        VStack(alignment: .leading, spacing: 8) {
                            HStack {
                                Text(item.agencyName).deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textPrimary)
                                Spacer()
                                WaitChip(since: item.waitingSince)
                            }
                            Text(item.title)
                                .deskText(DeskType.excerpt)
                                .foregroundStyle(DeskTheme.textPrimary)
                                .lineLimit(4)
                                .multilineTextAlignment(.leading)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .deskCard()
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    // MARK: - History

    @ViewBuilder
    private var historyList: some View {
        if let history {
            if history.isEmpty {
                PubEmptyState(title: "لا شيء في السجل", message: "الطلبات بعد قبولها أو رفضها تبقى هنا مع حالتها وسببها.")
            } else {
                LazyVStack(spacing: DeskLayout.cardGap) {
                    ForEach(history) { item in historyCard(item) }
                }
            }
        } else if let historyError {
            PubEmptyState(title: "تعذر تحميل السجل", message: historyError) { Task { await loadHistory() } }
        } else {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
        }
    }

    private func historyCard(_ item: StaffPublisherHistoryItem) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 10) {
                AgencyAvatar(name: item.agencyName, logoURL: item.logoUrl, size: 38)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.agencyName).deskText(DeskType.metaEmphasis).foregroundStyle(DeskTheme.textPrimary)
                    HStack(spacing: 6) {
                        PubTag(text: item.typeLabel, tone: .info)
                        PubTag(text: item.statusLabel, tone: historyTone(item.tone))
                    }
                }
                Spacer()
            }
            if let message = item.message, !message.isEmpty {
                Text(message)
                    .deskText(DeskType.excerpt)
                    .foregroundStyle(DeskTheme.textPrimary)
                    .lineLimit(4)
            }
            if let reason = item.reason, !reason.isEmpty {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.status == "rejected" ? "السبب" : "ملاحظة سبق")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                    Text(reason)
                        .deskText(DeskType.excerpt)
                        .foregroundStyle(DeskTheme.textPrimary)
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(DeskTheme.background, in: RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous))
            }
            Text(historyDates(item))
                .deskText(DeskType.timestamp)
                .foregroundStyle(DeskTheme.textTertiary)
        }
        .deskCard()
    }

    private func historyTone(_ tone: String) -> DeskTone {
        switch tone {
        case "success": return .success
        case "danger": return .danger
        case "info": return .info
        default: return .neutral
        }
    }

    private func historyDates(_ item: StaffPublisherHistoryItem) -> String {
        var parts = ["وصل \(PubDate.day(item.createdAt))"]
        if let decided = item.decidedAt { parts.append("حُسم \(PubDate.day(decided))") }
        if let who = item.decidedBy, !who.isEmpty { parts.append(who) }
        return parts.joined(separator: " · ")
    }

    private func loadHistory() async {
        do {
            history = try await model.client.publisherRequestsHistory()
            historyError = nil
        } catch {
            if !model.handle(error) { historyError = PublishersModel.message(for: error) }
        }
    }

    // MARK: - Actions

    private var confirmTitle: String {
        switch confirm {
        case .activate: return "تفعيل الباقة"
        case .close: return "إغلاق الطلب"
        case .approve: return "قبول الوكالة"
        case nil: return ""
        }
    }

    private var confirmBinding: Binding<Bool> {
        Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } })
    }

    private func run(_ id: String, _ success: String, _ action: @escaping () async throws -> StaffPublisherActionResult) {
        busyID = id
        Task {
            defer { busyID = nil }
            do {
                let result = try await action()
                // The server's own message wins (e.g. «تعذر إرسال البريد…»).
                let message = result.message?.trimmingCharacters(in: .whitespacesAndNewlines)
                model.didChange((message?.isEmpty ?? true) ? success : message)
            } catch {
                model.fail(error)
            }
        }
    }

    private func load() async {
        do {
            async let requests = model.client.publisherRequests()
            async let home = model.client.publishersHome()
            let (loaded, homeData) = try await (requests, home)
            page = loaded
            tweets = homeData.queue.filter { $0.kind == .tweet }
            error = nil
            onCount(loaded.requests.count + loaded.applications.count + tweets.count)
        } catch {
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }
}

/// The terms of the offer on a request, so Sabq checks them before activating.
private struct OfferTerms: View {
    let offer: StaffPublisherRequest.Offer

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("العرض المرسل").deskText(DeskType.tag).foregroundStyle(DeskTheme.textSecondary)
            Text(Self.summary(offer))
                .deskText(DeskType.metaEmphasis)
                .foregroundStyle(DeskTheme.textPrimary)
            if let note = offer.note, !note.isEmpty {
                Text(note).deskText(DeskType.meta).foregroundStyle(DeskTheme.textSecondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(DeskTheme.softBlue, in: RoundedRectangle(cornerRadius: 12))
    }

    static func summary(_ offer: StaffPublisherRequest.Offer) -> String {
        var parts: [String] = []
        parts.append(offer.isUnlimited ? "باقة مفتوحة" : "\(offer.totalCredits ?? 0) خبر")
        parts.append("\(offer.durationMonths) شهر")
        if let start = date(offer.startDate) { parts.append("تبدأ \(start)") }
        if let price = offer.price {
            let currency = (offer.currency ?? "SAR") == "SAR" ? "ر.س" : (offer.currency ?? "")
            parts.append("\(price.formatted(.number.precision(.fractionLength(0...2)).locale(Locale(identifier: "en_US")))) \(currency)")
        }
        if let until = date(offer.validUntil) { parts.append("صالح حتى \(until)") }
        return parts.joined(separator: " · ")
    }

    private static func date(_ iso: String?) -> String? {
        guard let iso else { return nil }
        let withFraction = ISO8601DateFormatter()
        withFraction.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let date = withFraction.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else { return nil }
        return PubDate.day(date)
    }
}

/// Renewal offer: package, duration, price and how long the offer stands.
private struct OfferSheet: View {
    let request: StaffPublisherRequest
    let submit: (StaffPublisherOffer) async -> String?

    @Environment(\.dismiss) private var dismiss
    @State private var unlimited = false
    @State private var credits = 30
    @State private var months = 3
    @State private var price = ""
    @State private var startDate = Date()
    @State private var validUntil = Calendar.current.date(byAdding: .day, value: 7, to: Date()) ?? Date()
    @State private var note = ""
    @State private var isBusy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("نوع الباقة", selection: $unlimited) {
                        Text("محددة").tag(false)
                        Text("مفتوحة").tag(true)
                    }
                    .pickerStyle(.segmented)
                    if !unlimited {
                        Stepper(value: $credits, in: 1...10_000, step: 5) {
                            Text("عدد الأخبار: \(credits)")
                        }
                    }
                    Stepper(value: $months, in: 1...36) {
                        Text("المدة: \(months) شهر")
                    }
                    DatePicker("تبدأ", selection: $startDate, displayedComponents: .date)
                } header: {
                    Text(request.agencyName)
                }
                Section("السعر والعرض") {
                    TextField("السعر (ريال)، اختياري", text: $price)
                        .keyboardType(.decimalPad)
                    DatePicker("العرض صالح حتى", selection: $validUntil, in: Date()..., displayedComponents: .date)
                    TextField("ملاحظة للوكالة، اختيارية", text: $note, axis: .vertical)
                        .lineLimit(2...4)
                }
                if let error {
                    Section { PubErrorLine(message: error) }
                }
            }
            .font(DeskFonts.app(size: 16))
            .navigationTitle("عرض تجديد")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("أرسل") { send() }.disabled(isBusy || priceValue == nil)
                }
            }
        }
        .onAppear { if let start = request.defaultStartDate { startDate = start } }
    }

    /// nil = invalid text; .some(nil) = no price.
    private var priceValue: Double?? {
        let text = DeskInput.asciiDigits(price).trimmingCharacters(in: .whitespaces)
        if text.isEmpty { return .some(nil) }
        guard let value = Double(text), value >= 0 else { return nil }
        return .some(value)
    }

    private func send() {
        guard let priceValue else { return }
        isBusy = true
        error = nil
        let offer = StaffPublisherOffer(packageType: unlimited ? .unlimited : .limited,
                                        totalCredits: unlimited ? nil : credits,
                                        durationMonths: months, startDate: startDate,
                                        price: priceValue, validUntil: endOfDay(validUntil), note: note)
        Task {
            let failure = await submit(offer)
            isBusy = false
            if let failure { error = failure } else { dismiss() }
        }
    }

    private func endOfDay(_ date: Date) -> Date {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = RiyadhTime.timeZone
        let start = calendar.startOfDay(for: date)
        return calendar.date(byAdding: DateComponents(hour: 23, minute: 59), to: start) ?? date
    }
}
