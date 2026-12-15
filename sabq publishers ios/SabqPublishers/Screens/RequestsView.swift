import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «الطلبات»: join applications, agency requests (renewal, window extension)
/// and agency tweets waiting for approval.
struct RequestsView: View {
    @Binding var path: NavigationPath
    @Environment(PublishersModel.self) private var model
    let onCount: (Int) -> Void

    private enum Segment: Hashable { case joins, requests, tweets, history }

    @State private var segment: Segment = .requests
    @State private var page: StaffPublisherRequestsPage?
    @State private var tweetTotal = 0
    @State private var tweetCursor: String?
    @State private var tweetFailure: String?
    @State private var loadingTweets = false
    @State private var tweets: [StaffPublisherQueueItem] = []
    @State private var history: [StaffPublisherHistoryItem]?
    @State private var historyError: String?
    @State private var error: String?
    @State private var busyID: String?
    @State private var offerFor: StaffPublisherRequest?
    @State private var rejectRequest: StaffPublisherRequest?
    @State private var confirm: PendingConfirm?
    @State private var requestLoadToken = UUID()
    @State private var historyLoadToken = UUID()
    @State private var actionToken = UUID()
    @State private var initialSegmentSelected = false
    @State private var targetScrollID: String?
    @State private var targetError: String?

    private enum PendingConfirm: Identifiable {
        case activate(StaffPublisherRequest)
        case close(StaffPublisherRequest)
        case retryInvite(StaffPublisherHistoryItem)

        var id: String {
            switch self {
            case .activate(let r): return "a" + r.id
            case .close(let r): return "c" + r.id
            case .retryInvite(let item): return "i" + item.id
            }
        }
    }

    var body: some View {
        NavigationStack(path: $path) {
            ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space16) {
                    PubHeader(title: "الطلبات", subtitle: "انضمام وتجديد وتغريدات الوكالات")
                    if let warning = model.deliveryWarning {
                        deliveryWarning(warning)
                    }
                    if let targetError {
                        PubErrorLine(message: targetError)
                    }
                    segments
                    if let page {
                        switch segment {
                        case .joins: joins(page.applications)
                        case .requests: requests(page.requests)
                        case .tweets: tweetList
                        case .history: historyList
                        }
                    } else if let error {
                        PubEmptyState(title: "تعذر التحميل", message: error) { Task { await reloadForTarget() } }
                    } else {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 60)
                    }
                }
                .padding(.horizontal, DeskLayout.pageMargin)
                .padding(.top, DeskLayout.space8)
                .padding(.bottom, 16)
            }
            .background(DeskTheme.background)
            .refreshable {
                await reloadForTarget()
            }
            .onChange(of: targetScrollID) { _, id in
                guard let id else { return }
                Task {
                    try? await Task.sleep(for: .milliseconds(50))
                    guard !Task.isCancelled else { return }
                    withAnimation { proxy.scrollTo(id, anchor: .center) }
                }
            }
            }
            .navigationDestination(for: QueueRoute.self) { route in
                switch route {
                case .article(let id): ArticleReviewView(articleID: id)
                case .tweet(let id): TweetReviewView(postID: id)
                }
            }
            .navigationDestination(for: StaffPublisherApplication.self) { application in
                ApplicationDetailView(application: application)
            }
            .toolbar(.hidden, for: .navigationBar)
        }
        .task(id: [model.dataVersion, model.requestRevision]) {
            await reloadForTarget()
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
        .confirmationDialog(confirmTitle, isPresented: confirmBinding, titleVisibility: .visible, presenting: confirm) { item in
            switch item {
            case .activate(let request):
                Button("تأكيد الدفع وتفعيل الباقة") { run(request.id, "فُعّلت الباقة") { try await model.client.activatePublisherRenewal(requestID: request.id) } }
            case .close(let request):
                Button("أغلق الطلب") { run(request.id, "أُغلق الطلب") { try await model.client.closePublisherRequest(id: request.id) } }
            case .retryInvite(let item):
                Button("أعد إرسال تعليمات الترحيب") { retryInvite(item) }
            }
            Button("إلغاء", role: .cancel) {}
        } message: { item in
            switch item {
            case .activate(let request):
                Text(([request.offer.map { OfferTerms.summary($0) }].compactMap { $0 } + ["تأكد أن الوكالة دفعت قبل التفعيل."])
                    .joined(separator: "\n"))
            case .close: Text("يُغلق الطلب دون إجراء.")
            case .retryInvite: Text("سيُعاد إرسال تعليمات الترحيب فقط، ولن تُنشأ كلمة مرور أو تُرسل بيانات اعتماد جديدة.")
            }
        }
    }

    // MARK: - Segments

    private var segments: some View {
        ScrollView(.horizontal, showsIndicators: false) { HStack(spacing: 8) {
            FilterChip(title: "طلبات الوكالات", count: page?.requests.count, selected: segment == .requests) { segment = .requests }
            FilterChip(title: "انضمام", count: page?.applications.count, selected: segment == .joins) { segment = .joins }
            FilterChip(title: "تغريدات", count: tweetTotal, selected: segment == .tweets) { segment = .tweets }
            FilterChip(title: "السجل", count: nil, selected: segment == .history) { segment = .history }
        } }
    }

    @ViewBuilder
    private func requests(_ list: [StaffPublisherRequest]) -> some View {
        if list.isEmpty {
            PubEmptyState(title: "لا طلبات مفتوحة", message: "طلبات التجديد والتمديد تظهر هنا.")
        } else {
            LazyVStack(spacing: DeskLayout.cardGap) {
                ForEach(list) { request in
                    requestCard(request).id("request:\(request.id)")
                }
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
                ForEach(list) { application in
                    applicationCard(application).id("application:\(application.id)")
                }
            }
        }
    }

    /// The whole card opens the application; the decision is taken inside it.
    private func applicationCard(_ application: StaffPublisherApplication) -> some View {
        NavigationLink(value: application) {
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
                Divider().overlay(DeskTheme.hairline)
                HStack {
                    Text("افتح الطلب للمراجعة")
                        .font(DeskFonts.app(size: 14, weight: .semibold))
                        .foregroundStyle(DeskTheme.link)
                    Spacer()
                    Image(systemName: "chevron.left")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(DeskTheme.textTertiary)
                }
            }
            .multilineTextAlignment(.leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            .deskCard()
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder
    private var tweetList: some View {
        if let tweetFailure {
            PubEmptyState(title: "تعذر تحميل التغريدات", message: tweetFailure) { Task { await load() } }
        } else if tweets.isEmpty && tweetTotal == 0 {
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
            if tweets.count < tweetTotal {
                Button(loadingTweets ? "جارٍ التحميل…" : "عرض المزيد") { Task { await moreTweets() } }
                    .buttonStyle(PillButtonStyle(kind: .soft))
                    .disabled(loadingTweets)
                    .task { if tweets.isEmpty { await moreTweets() } }
            }
        }
    }

    private func moreTweets() async {
        guard !loadingTweets, tweetTotal > tweets.count else { return }
        let token = requestLoadToken
        let cursor = tweetCursor
        loadingTweets = true
        defer { loadingTweets = false }
        do {
            let next = try await model.client.publisherQueue(cursor: cursor, tweetsOnly: true)
            guard token == requestLoadToken, !Task.isCancelled else { return }
            let known = Set(tweets.map(\.id))
            tweets += next.items.filter { $0.kind == .tweet && !known.contains($0.id) }
            tweetCursor = next.nextCursor
            tweetTotal = next.nextCursor == nil ? tweets.count : next.total
        } catch {
            guard token == requestLoadToken, !Task.isCancelled else { return }
            if !model.handle(error) { tweetFailure = PublishersModel.message(for: error) }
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
                    ForEach(history) { item in
                        historyCard(item).id("history:\(item.kind):\(item.id)")
                    }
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
            if item.kind == "application", item.mailSent == false {
                VStack(alignment: .leading, spacing: 8) {
                    PubErrorLine(message: "تعذّر إرسال تعليمات الترحيب إلى بريد الوكالة.")
                    if model.canDecide {
                        Button("أعد إرسال تعليمات الترحيب") { confirm = .retryInvite(item) }
                            .buttonStyle(PillButtonStyle(kind: .soft))
                            .disabled(busyID != nil)
                    }
                }
                .padding(10)
                .background(DeskTheme.danger.opacity(0.06), in: RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous))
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

    @discardableResult
    private func loadHistory() async -> Bool {
        await loadHistory(targetID: nil)
    }

    @discardableResult
    private func loadHistory(targetID: String?) async -> Bool {
        let token = UUID()
        historyLoadToken = token
        do {
            let loaded = try await model.client.publisherRequestsHistory(targetID: targetID)
            guard !Task.isCancelled, token == historyLoadToken else { return false }
            history = loaded
            historyError = nil
            return true
        } catch {
            guard !Task.isCancelled, token == historyLoadToken else { return false }
            history = nil
            if !model.handle(error) { historyError = PublishersModel.message(for: error) }
            return false
        }
    }

    // MARK: - Actions

    private var confirmTitle: String {
        switch confirm {
        case .activate: return "تفعيل الباقة"
        case .close: return "إغلاق الطلب"
        case .retryInvite: return "إعادة إرسال تعليمات الترحيب"
        case nil: return ""
        }
    }

    private var confirmBinding: Binding<Bool> {
        Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } })
    }

    private func run(_ id: String, _ success: String, _ action: @escaping () async throws -> StaffPublisherActionResult) {
        guard busyID == nil else { return }
        let token = UUID()
        actionToken = token
        busyID = id
        Task {
            defer {
                if actionToken == token { busyID = nil }
            }
            do {
                let result = try await action()
                guard actionToken == token, !Task.isCancelled else { return }
                // The server's own message wins (e.g. «تعذر إرسال البريد…»).
                let message = result.message?.trimmingCharacters(in: .whitespacesAndNewlines)
                model.didChange((message?.isEmpty ?? true) ? success : message)
            } catch {
                guard actionToken == token, !Task.isCancelled else { return }
                model.fail(error)
            }
        }
    }

    private func retryInvite(_ item: StaffPublisherHistoryItem) {
        guard model.canDecide, busyID == nil, item.kind == "application" else { return }
        let token = UUID()
        actionToken = token
        busyID = item.id
        Task {
            defer {
                if actionToken == token { busyID = nil }
            }
            do {
                let result = try await model.client.retryPublisherApplicationInvite(id: item.id)
                guard actionToken == token, !Task.isCancelled else { return }
                if result.mailSent == true {
                    model.deliveryWarning = nil
                    model.didChange("أُعيد إرسال تعليمات الترحيب")
                } else {
                    model.deliveryWarning = "قُبلت الوكالة، لكن تعذر إرسال تعليمات الترحيب. أعد المحاولة لاحقًا أو استخدم لوحة الويب."
                    let message = result.message?.trimmingCharacters(in: .whitespacesAndNewlines)
                    model.didChange((message?.isEmpty ?? true) ? "تعذر إرسال تعليمات الترحيب" : message)
                }
            } catch {
                guard actionToken == token, !Task.isCancelled else { return }
                model.fail(error)
            }
        }
    }

    private func load() async {
        _ = await load(target: model.requestTarget)
    }

    @discardableResult
    private func load(target: PublisherDestination?) async -> Bool {
        let token = UUID()
        requestLoadToken = token
        targetError = nil
        let targetID = targetID(for: target)
        async let requestsResultTask = fetchRequests(targetID: targetID)
        async let homeResultTask = fetchHome()
        let (requestsResult, homeResult) = await (requestsResultTask, homeResultTask)
        guard !Task.isCancelled, token == requestLoadToken else { return false }
        guard case .success(let loaded) = requestsResult else {
            page = nil
            if case .failure(let requestError) = requestsResult, !model.handle(requestError) {
                error = PublishersModel.message(for: requestError)
            }
            return false
        }
        page = loaded
        error = nil
        switch homeResult {
        case .success(let homeData):
            tweets = homeData.queue.filter { $0.kind == .tweet }
            tweetTotal = homeData.summary.tweets
            tweetCursor = homeData.nextCursor
            tweetFailure = nil
        case .failure(let failure):
            if model.handle(failure) { return false }
            tweetFailure = PublishersModel.message(for: failure)
            tweetTotal = 0
            // The requests screen remains usable when the optional home/queue
            // endpoint is unavailable; do not discard its successful result.
            tweets = []
        }
        if !initialSegmentSelected {
            initialSegmentSelected = true
            if case .application = target {
                segment = .joins
            } else if case .request = target {
                segment = .requests
            } else if loaded.requests.isEmpty, !loaded.applications.isEmpty {
                // Do not show an empty requests segment when the only work
                // waiting is a join application.
                segment = .joins
            }
        }
        onCount(loaded.requests.count + loaded.applications.count + tweetTotal)
        return true
    }

    private func fetchRequests(targetID: String?) async -> Result<StaffPublisherRequestsPage, Error> {
        do { return .success(try await model.client.publisherRequests(targetID: targetID)) }
        catch { return .failure(error) }
    }

    private func fetchHome() async -> Result<StaffPublishersHome, Error> {
        do { return .success(try await model.client.publishersHome()) }
        catch { return .failure(error) }
    }

    private func reloadForTarget() async {
        let target = model.requestTarget
        targetScrollID = nil
        let targetID = targetID(for: target)
        guard await load(target: target), !Task.isCancelled else { return }
        guard target == model.requestTarget else { return }
        if let targetID, page?.applications.contains(where: { $0.id == targetID }) == true ||
            page?.requests.contains(where: { $0.id == targetID }) == true {
            resolveTarget(target)
            _ = await loadHistory()
            return
        }
        guard await loadHistory(), !Task.isCancelled, target == model.requestTarget else {
            if target != nil && target == model.requestTarget { targetError = historyError }
            return
        }
        if let targetID, history?.contains(where: { $0.id == targetID }) != true {
            let recent = history ?? []
            guard await loadHistory(targetID: targetID), !Task.isCancelled, target == model.requestTarget else {
                if target == model.requestTarget { targetError = historyError }
                return
            }
            history = (history ?? []) + recent
        }
        resolveTarget(target)
    }

    private func targetID(for destination: PublisherDestination?) -> String? {
        switch destination {
        case .application(let id), .request(let id): return id
        default: return nil
        }
    }

    private func resolveTarget(_ destination: PublisherDestination?) {
        guard let destination else { return }
        switch destination {
        case .application(let id):
            guard let id else { segment = .joins; model.requestTarget = nil; return }
            if let application = page?.applications.first(where: { $0.id == id }) {
                segment = .joins
                targetScrollID = "application:\(id)"
                if path.isEmpty { path.append(application) }
            } else if history?.contains(where: { $0.kind == "application" && $0.id == id }) == true {
                segment = .history
                targetScrollID = "history:application:\(id)"
            } else {
                targetError = "لم نعثر على طلب الانضمام في الطلبات أو السجل."
            }
        case .request(let id):
            guard let id else { segment = .requests; model.requestTarget = nil; return }
            if page?.requests.contains(where: { $0.id == id }) == true {
                segment = .requests
                targetScrollID = "request:\(id)"
            } else if history?.contains(where: { $0.kind == "request" && $0.id == id }) == true {
                segment = .history
                targetScrollID = "history:request:\(id)"
            } else {
                targetError = "لم نعثر على طلب الوكالة في الطلبات أو السجل."
            }
        default:
            break
        }
        model.requestTarget = nil
    }

    private func deliveryWarning(_ message: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(DeskTheme.danger)
            Text(message)
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textPrimary)
                .multilineTextAlignment(.leading)
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(DeskTheme.danger.opacity(0.08), in: RoundedRectangle(cornerRadius: DeskRadius.medium, style: .continuous))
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
