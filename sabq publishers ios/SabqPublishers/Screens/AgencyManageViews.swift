import SabqDeskDesign
import SabqDeskKit
import SwiftUI

// «إدارة الوكالة» (approved mockup 2026-12-07, screens 4–8): what the web lets
// an admin do on an agency: edit data, packages, staff, Sabq editors, tweets
// mode, suspend / activate. Admins only (`model.canDecide`).

/// Screens opened from the agency file.
enum AgencyRoute: Hashable {
    case packages(agencyID: String)
    case members(agencyID: String)
    case editors(agencyID: String)
    case news(agencyID: String, agencyName: String)
}

enum PubSocialMode {
    static let all = ["off", "approval", "direct"]

    static func label(_ mode: String?) -> String {
        switch mode {
        case "direct": return "مباشر"
        case "approval": return "بعد موافقة سبق"
        default: return "غير مفعّل"
        }
    }
}

// MARK: - «الإدارة» tab inside the agency file (mockup v4, 2026-12-12)

/// Three groups (الباقة والنشر · الفريق · الحملات الجارية) and the suspend row.
/// Admins (`model.canDecide` with `manage`) get links and actions; everyone
/// else sees the same rows read-only from the file itself.
struct AgencyAdminPane: View {
    @Environment(PublishersModel.self) private var model
    let agencyID: String
    let detail: StaffPublisherDetail
    let manage: StaffPublisherManage?
    let onEdit: () -> Void

    @State private var pickTweets = false
    @State private var confirmSuspend = false
    @State private var busy = false

    private var canManage: Bool { model.canDecide && manage != nil }
    private var agency: StaffPublisherDetail.Agency { detail.agency }
    private var isActive: Bool { manage?.profile.isActive ?? agency.isActive }
    private var socialMode: String? { manage?.profile.socialPublishMode ?? agency.socialPublishMode }

    private var packagesValue: String {
        guard let manage else {
            return agency.activeCredit.map { $0.packageName ?? ($0.isUnlimited ? "باقة مفتوحة" : "باقة محددة") } ?? "لا توجد"
        }
        let active = manage.credits.first { $0.state == "active" }
        let upcoming = manage.credits.filter { $0.state == "upcoming" }.count
        let name = active?.packageName ?? "لا توجد فعّالة"
        return upcoming > 0 ? "\(name) + \(upcoming) قادمة" : name
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DeskLayout.space12) {
            PubGroup(title: "الباقة والنشر") {
                link(.packages(agencyID: agencyID)) {
                    PubRow(symbol: "square.stack.3d.up", title: "الباقات", value: packagesValue, opens: canManage)
                }
                PubRowDivider()
                action(onEdit) {
                    PubRow(symbol: "checkmark.seal", title: "نشر الأخبار",
                           value: (manage?.profile.autoPublish ?? agency.autoPublish ?? false) ? "فوري" : "بمراجعة سبق",
                           opens: canManage)
                }
                PubRowDivider()
                action({ pickTweets = true }) {
                    PubRow(symbol: "bubble.left", title: "نشر التغريدات",
                           value: PubSocialMode.label(socialMode), opens: canManage)
                }
                if let ends = agency.publishingEndsAt {
                    PubRowDivider()
                    PubRow(symbol: "calendar.badge.clock", title: "نهاية فترة النشر",
                           value: PubDate.day(ends), ltr: true)
                }
            }

            PubGroup(title: "الفريق") {
                if let manage {
                    link(.members(agencyID: agencyID)) {
                        PubRow(symbol: "person.2", title: "أعضاء الوكالة",
                               value: "\(manage.members.count)", opens: canManage)
                    }
                    PubRowDivider()
                }
                link(.editors(agencyID: agencyID)) {
                    PubRow(symbol: "pencil.line", title: "محررو سبق للوكالة",
                           value: "\(manage?.editors.count ?? detail.editors.count)", opens: canManage)
                }
                if let contact = agency.contactPerson, !contact.isEmpty {
                    PubRowDivider()
                    PubRow(symbol: "person.text.rectangle", title: "مسؤول التواصل", value: contact)
                }
            }

            if !detail.campaigns.isEmpty {
                PubGroup(title: "الحملات الجارية") {
                    ForEach(Array(detail.campaigns.enumerated()), id: \.element.id) { index, campaign in
                        if index > 0 { PubRowDivider() }
                        PubRow(symbol: "megaphone", title: campaign.name,
                               value: ArabicCount.news(campaign.articleCount))
                    }
                }
            }

            if canManage {
                PubGroup {
                    Button { confirmSuspend = true } label: {
                        HStack {
                            PubRow(symbol: isActive ? "pause.circle" : "play.circle",
                                   title: isActive ? "إيقاف الوكالة مؤقتًا" : "تفعيل الوكالة",
                                   tone: isActive ? .danger : .success)
                            if busy { ProgressView().padding(.trailing, 14) }
                        }
                    }
                    .buttonStyle(.plain)
                    .disabled(busy)
                }
                .padding(.top, 4)
            }
        }
        .confirmationDialog("نشر التغريدات", isPresented: $pickTweets, titleVisibility: .visible) {
            ForEach(PubSocialMode.all, id: \.self) { mode in
                Button(PubSocialMode.label(mode) + (mode == socialMode ? " ✓" : "")) {
                    guard mode != socialMode else { return }
                    var update = StaffPublisherUpdate()
                    update.socialPublishMode = mode
                    save(update, fallback: "تغيّر نمط التغريدات")
                }
            }
            Button("إلغاء", role: .cancel) {}
        } message: {
            Text("«بعد موافقة سبق»: تصل تغريدات الوكالة إلى «الطلبات» قبل نشرها.")
        }
        .alert(isActive ? "إيقاف «\(agency.agencyName)»؟" : "تفعيل «\(agency.agencyName)»؟",
               isPresented: $confirmSuspend) {
            Button("إلغاء", role: .cancel) {}
            if isActive {
                Button("أوقف الوكالة", role: .destructive) { setActive(false) }
            } else {
                Button("فعّل الوكالة") { setActive(true) }
            }
        } message: {
            Text(isActive
                 ? "سيُحجب دخول كل أعضائها إلى بوابة الناشر فورًا، ويتوقف النشر، ولن تصلهم تنبيهات أو تقارير حتى إعادة التفعيل."
                 : "تعود الوكالة نشطة ويستطيع أعضاؤها الدخول والنشر.")
        }
    }

    /// A link for admins; the same row, inert, for everyone else.
    @ViewBuilder
    private func link<RowLabel: View>(_ route: AgencyRoute, @ViewBuilder label: () -> RowLabel) -> some View {
        if canManage {
            NavigationLink(value: route) { label() }.buttonStyle(.plain)
        } else {
            label()
        }
    }

    @ViewBuilder
    private func action<RowLabel: View>(_ run: @escaping () -> Void, @ViewBuilder label: () -> RowLabel) -> some View {
        if canManage {
            Button(action: run) { label() }.buttonStyle(.plain)
        } else {
            label()
        }
    }

    private func setActive(_ active: Bool) {
        var update = StaffPublisherUpdate()
        update.isActive = active
        save(update, fallback: active ? "عادت الوكالة نشطة" : "أُوقفت الوكالة")
    }

    private func save(_ update: StaffPublisherUpdate, fallback: String) {
        busy = true
        Task {
            defer { busy = false }
            do {
                let reply = try await model.client.updatePublisher(id: agencyID, update)
                model.didChange(reply.message ?? fallback)
            } catch {
                model.fail(error)
            }
        }
    }
}

// MARK: - Edit data (screen 5)

struct AgencyEditSheet: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let agencyID: String
    let profile: StaffPublisherManage.Profile

    @State private var name = ""
    @State private var nameEn = ""
    @State private var contact = ""
    @State private var contactEn = ""
    @State private var email = ""
    @State private var phone = ""
    @State private var cr = ""
    @State private var tax = ""
    @State private var address = ""
    @State private var notes = ""
    @State private var openWindow = true
    @State private var endsAt = PubDay.oneYearFromToday()
    @State private var autoPublish = false
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space12) {
                    PubGroup(title: "الوكالة") {
                        PubFieldRow(label: "الاسم (عربي)", text: $name)
                        PubRowDivider()
                        PubFieldRow(label: "الاسم (إنجليزي)", text: $nameEn, ltr: true)
                        PubRowDivider()
                        PubFieldRow(label: "الشخص المسؤول", text: $contact)
                        PubRowDivider()
                        PubFieldRow(label: "الشخص المسؤول (إنجليزي)", text: $contactEn, ltr: true)
                        PubRowDivider()
                        PubFieldRow(label: "البريد", text: $email, ltr: true, keyboard: .emailAddress)
                        PubRowDivider()
                        PubFieldRow(label: "الجوال", text: $phone, ltr: true, keyboard: .phonePad)
                        PubRowDivider()
                        PubFieldRow(label: "السجل التجاري", text: $cr, ltr: true, keyboard: .numberPad)
                        PubRowDivider()
                        PubFieldRow(label: "الرقم الضريبي", text: $tax, ltr: true, keyboard: .numberPad)
                        PubRowDivider()
                        PubFieldRow(label: "العنوان", text: $address)
                    }
                    PubGroup(title: "النشر") {
                        if !openWindow {
                            PubDateRow(symbol: "calendar", title: "النشر متاح حتى", date: $endsAt)
                            PubRowDivider()
                        }
                        PubToggleRow(symbol: "infinity", title: "نشر مفتوح بلا تاريخ", isOn: $openWindow)
                        PubRowDivider()
                        PubToggleRow(symbol: "bolt", title: "نشر فوري بدون مراجعة", isOn: $autoPublish)
                    }
                    PubGroup(title: "ملاحظات للإدارة") {
                        PubNotesField(placeholder: "لا تظهر للوكالة", text: $notes)
                    }
                    PubHint(text: "الشعار يُغيَّر من لوحة الويب.")
                    if let error { PubErrorLine(message: error) }
                }
                .padding(DeskLayout.pageMargin)
            }
            .background(DeskTheme.background)
            .navigationTitle("تعديل البيانات")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy {
                        ProgressView()
                    } else {
                        Button("حفظ") { save() }
                            .fontWeight(.semibold)
                            .disabled(changes.isEmpty || name.trimmingCharacters(in: .whitespaces).count < 2)
                    }
                }
            }
        }
        .onAppear(perform: fill)
    }

    private func fill() {
        name = profile.agencyName
        nameEn = profile.agencyNameEn ?? ""
        contact = profile.contactPerson ?? ""
        contactEn = profile.contactPersonEn ?? ""
        email = profile.email ?? ""
        phone = profile.phoneNumber ?? ""
        cr = profile.commercialRegistration ?? ""
        tax = profile.taxNumber ?? ""
        address = profile.address ?? ""
        notes = profile.notes ?? ""
        autoPublish = profile.autoPublish
        if let ends = PubDay.date(profile.publishingEndsAt) {
            openWindow = false
            endsAt = ends
        } else {
            openWindow = true
        }
    }

    /// Only what changed goes to the server («حفظ» stays off until then).
    private var changes: StaffPublisherUpdate {
        var update = StaffPublisherUpdate()
        func diff(_ value: String, _ old: String?) -> String? {
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed == (old ?? "") ? nil : trimmed
        }
        update.agencyName = diff(name, profile.agencyName)
        update.agencyNameEn = diff(nameEn, profile.agencyNameEn)
        update.contactPerson = diff(contact, profile.contactPerson)
        update.contactPersonEn = diff(contactEn, profile.contactPersonEn)
        update.email = diff(DeskInput.asciiDigits(email), profile.email)
        update.phoneNumber = diff(DeskInput.asciiDigits(phone), profile.phoneNumber)
        update.commercialRegistration = diff(DeskInput.asciiDigits(cr), profile.commercialRegistration)
        update.taxNumber = diff(DeskInput.asciiDigits(tax), profile.taxNumber)
        update.address = diff(address, profile.address)
        update.notes = diff(notes, profile.notes)
        let newEnds: String? = openWindow ? nil : PubDay.string(endsAt)
        if newEnds != profile.publishingEndsAt { update.publishingEndsAt = .some(newEnds) }
        if autoPublish != profile.autoPublish { update.autoPublish = autoPublish }
        return update
    }

    private func save() {
        busy = true
        error = nil
        let update = changes
        Task {
            defer { busy = false }
            do {
                let reply = try await model.client.updatePublisher(id: agencyID, update)
                model.didChange(reply.message ?? "حُفظت التغييرات")
                dismiss()
            } catch {
                if !model.handle(error) { self.error = PublishersModel.message(for: error) }
            }
        }
    }
}

// MARK: - Loader shared by the three management screens

@MainActor
@Observable
final class AgencyManageLoader {
    var manage: StaffPublisherManage?
    var error: String?

    func load(_ model: PublishersModel, agencyID: String) async {
        do {
            manage = try await model.client.publisherManage(id: agencyID)
            error = nil
        } catch {
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }
}

private struct ManageScaffold<Content: View>: View {
    let title: String
    let loader: AgencyManageLoader
    let reload: () async -> Void
    @ViewBuilder let content: (StaffPublisherManage) -> Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DeskLayout.space12) {
                if let manage = loader.manage {
                    content(manage)
                } else if let error = loader.error {
                    PubEmptyState(title: "تعذر التحميل", message: error) { Task { await reload() } }
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding(.top, 80)
                }
            }
            .padding(.horizontal, DeskLayout.pageMargin)
            .padding(.top, DeskLayout.space8)
            .padding(.bottom, DeskLayout.tabBarClearance)
        }
        .background(DeskTheme.background)
        .refreshable { await reload() }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
    }
}

// MARK: - Packages (screen 6)

struct AgencyPackagesView: View {
    @Environment(PublishersModel.self) private var model
    let agencyID: String

    @State private var loader = AgencyManageLoader()
    @State private var adding = false
    @State private var extending: StaffPublisherManage.CreditPackage?
    @State private var disabling: StaffPublisherManage.CreditPackage?
    @State private var busyID: String?

    var body: some View {
        ManageScaffold(title: "الباقات", loader: loader, reload: load) { manage in
            if manage.credits.isEmpty {
                PubEmptyState(title: "لا توجد باقات", message: "أضف باقة حتى تستطيع الوكالة النشر.")
            } else {
                PubGroup {
                    ForEach(Array(manage.credits.enumerated()), id: \.element.id) { index, credit in
                        packageRow(credit)
                        if index < manage.credits.count - 1 { PubRowDivider() }
                    }
                }
                .padding(.top, 6)
            }
            PubAddButton(title: "إضافة باقة") { adding = true }
        }
        .task(id: model.dataVersion) { await load() }
        .sheet(isPresented: $adding) { AddPackageSheet(agencyID: agencyID) }
        .sheet(item: $extending) { credit in ExtendPackageSheet(agencyID: agencyID, credit: credit) }
        .confirmationDialog("تعطيل الباقة", isPresented: Binding(get: { disabling != nil }, set: { if !$0 { disabling = nil } }),
                            titleVisibility: .visible, presenting: disabling) { credit in
            Button("عطّل «\(credit.packageName)»", role: .destructive) { disable(credit) }
            Button("إلغاء", role: .cancel) {}
        } message: { _ in
            Text("لن يُخصم منها بعد الآن، ولا يمكن إعادة تفعيلها من التطبيق.")
        }
    }

    private func packageRow(_ credit: StaffPublisherManage.CreditPackage) -> some View {
        let live = credit.state == "active" || credit.state == "upcoming"
        return HStack(alignment: .top, spacing: 12) {
            if live {
                CreditRing(credit: StaffPublisherCredit(packageName: credit.packageName, isUnlimited: credit.isUnlimited,
                                                        totalCredits: credit.totalCredits,
                                                        remainingCredits: credit.remainingCredits,
                                                        expiryDate: credit.expiryDate),
                           size: 46)
            } else {
                Text(verbatim: "—")
                    .font(DeskFonts.app(size: 15, weight: .bold))
                    .foregroundStyle(DeskTheme.textTertiary)
                    .frame(width: 46, height: 46)
                    .background(DeskTheme.chipGrey, in: Circle())
            }
            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 6) {
                    Text(credit.packageName)
                        .deskText(DeskType.rowTitle)
                        .foregroundStyle(live ? DeskTheme.textPrimary : DeskTheme.textSecondary)
                        .lineLimit(1)
                    PubTag(text: stateLabel(credit.state), tone: stateTone(credit.state))
                }
                Text(usageLine(credit))
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                if live, let range = dateRange(credit) {
                    Text(range)
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textTertiary)
                }
                if live {
                    HStack(spacing: 6) {
                        Button("تعديل الانتهاء") { extending = credit }
                            .buttonStyle(MiniPillStyle(kind: .soft))
                        Button("تعطيل") { disabling = credit }
                            .buttonStyle(MiniPillStyle(kind: .danger))
                        if busyID == credit.id { ProgressView() }
                    }
                    .padding(.top, 4)
                    .disabled(busyID == credit.id)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
    }

    private func usageLine(_ credit: StaffPublisherManage.CreditPackage) -> String {
        let period = AddPackageSheet.periodLabel(credit.period)
        if credit.isUnlimited { return "باقة مفتوحة · نُشر \(credit.usedCredits) · \(period)" }
        if credit.state == "active" || credit.state == "upcoming" {
            return "\(credit.remainingCredits) من \(credit.totalCredits) متبقية · \(period)"
        }
        return "استُهلكت \(credit.usedCredits) من \(credit.totalCredits) · \(period)"
    }

    private func dateRange(_ credit: StaffPublisherManage.CreditPackage) -> String? {
        guard let start = credit.startDate else { return nil }
        guard let end = credit.expiryDate else { return "من \(PubDate.day(start))" }
        return "\(PubDate.day(start)) ← \(PubDate.day(end))"
    }

    private func stateLabel(_ state: String) -> String {
        switch state {
        case "active": return "فعّالة"
        case "upcoming": return "تبدأ لاحقًا"
        case "exhausted": return "نفدت"
        case "expired": return "منتهية"
        default: return "معطّلة"
        }
    }

    private func stateTone(_ state: String) -> DeskTone {
        switch state {
        case "active": return .success
        case "upcoming": return .info
        case "exhausted": return .warning
        default: return .neutral
        }
    }

    private func disable(_ credit: StaffPublisherManage.CreditPackage) {
        busyID = credit.id
        Task {
            defer { busyID = nil }
            do {
                try await model.client.disablePublisherCredit(publisherID: agencyID, creditID: credit.id)
                model.didChange("عُطلت الباقة")
            } catch {
                model.fail(error)
            }
        }
    }

    private func load() async { await loader.load(model, agencyID: agencyID) }
}

/// Small pill inside a package row («تعديل الانتهاء»، «تعطيل»، «فك الربط»).
struct MiniPillStyle: ButtonStyle {
    enum Kind { case soft, danger }
    let kind: Kind

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(DeskFonts.app(size: 12.5, weight: .semibold))
            .padding(.horizontal, 10)
            .frame(minHeight: 28)
            .foregroundStyle(kind == .soft ? DeskTheme.link : DeskTheme.danger)
            .background(kind == .soft ? DeskTheme.softBlue : DeskTheme.danger.opacity(0.1), in: Capsule())
            .opacity(configuration.isPressed ? 0.8 : 1)
            .contentShape(Capsule())
    }
}

struct AddPackageSheet: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let agencyID: String

    static let periods = ["monthly", "quarterly", "yearly", "one-time"]

    static func periodLabel(_ period: String) -> String {
        switch period {
        case "monthly": return "شهرية"
        case "quarterly": return "ربع سنوية"
        case "yearly": return "سنوية"
        default: return "مرة واحدة"
        }
    }

    @State private var name = ""
    @State private var unlimited = false
    @State private var credits = ""
    @State private var period = "yearly"
    @State private var start = Date()
    @State private var hasExpiry = true
    @State private var expiry = PubDay.oneYearFromToday()
    @State private var price = ""
    @State private var notes = ""
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space12) {
                    PubGroup {
                        PubFieldRow(label: "اسم الباقة", text: $name, placeholder: "مثل: باقة 2028")
                        PubRowDivider()
                        PubToggleRow(symbol: "infinity", title: "باقة مفتوحة", isOn: $unlimited)
                        if !unlimited {
                            PubRowDivider()
                            PubFieldRow(label: "عدد الأخبار", text: $credits, placeholder: "20", ltr: true, keyboard: .numberPad)
                        }
                    }
                    .padding(.top, 10)
                    Picker("الفترة", selection: $period) {
                        ForEach(Self.periods, id: \.self) { Text(Self.periodLabel($0)).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    PubGroup(title: "المدة") {
                        PubDateRow(symbol: "calendar", title: "تبدأ", date: $start)
                        PubRowDivider()
                        if !unlimited {
                            PubToggleRow(symbol: "calendar.badge.clock", title: "لها تاريخ انتهاء", isOn: $hasExpiry)
                            PubRowDivider()
                        }
                        if unlimited || hasExpiry {
                            PubDateRow(symbol: "calendar.badge.exclamationmark", title: "تنتهي", date: $expiry, from: start)
                        }
                    }
                    PubGroup(title: "السعر والملاحظات") {
                        PubFieldRow(label: "السعر (ريال)، اختياري", text: $price, ltr: true, keyboard: .decimalPad)
                        PubRowDivider()
                        PubNotesField(placeholder: "ملاحظات، اختيارية", text: $notes)
                    }
                    if let error { PubErrorLine(message: error) }
                }
                .padding(DeskLayout.pageMargin)
            }
            .background(DeskTheme.background)
            .navigationTitle("باقة جديدة")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy {
                        ProgressView()
                    } else {
                        Button("أضف") { add() }.fontWeight(.semibold).disabled(newCredit == nil)
                    }
                }
            }
        }
    }

    private var newCredit: StaffPublisherNewCredit? {
        let title = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard title.count >= 2 else { return nil }
        let count = Int(DeskInput.asciiDigits(credits).trimmingCharacters(in: .whitespaces)) ?? 0
        if !unlimited && count < 1 { return nil }
        let priceText = DeskInput.asciiDigits(price).trimmingCharacters(in: .whitespaces)
        let priceValue = Double(priceText)
        if !priceText.isEmpty && priceValue == nil { return nil }
        let withExpiry = unlimited || hasExpiry
        if withExpiry && expiry < start { return nil }
        let note = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        return StaffPublisherNewCredit(packageName: title, isUnlimited: unlimited, totalCredits: unlimited ? 0 : count,
                                       period: period, startDate: PubDay.string(start),
                                       expiryDate: withExpiry ? PubDay.string(expiry) : nil,
                                       price: priceValue, notes: note.isEmpty ? nil : note)
    }

    private func add() {
        guard let credit = newCredit else { return }
        busy = true
        error = nil
        Task {
            defer { busy = false }
            do {
                try await model.client.addPublisherCredit(publisherID: agencyID, credit)
                model.didChange("أُضيفت الباقة")
                dismiss()
            } catch {
                if !model.handle(error) { self.error = PublishersModel.message(for: error) }
            }
        }
    }
}

private struct ExtendPackageSheet: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let agencyID: String
    let credit: StaffPublisherManage.CreditPackage

    @State private var expiry = Date()
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: DeskLayout.space12) {
                PubGroup(title: credit.packageName) {
                    PubDateRow(symbol: "calendar.badge.clock", title: "تنتهي في", date: $expiry, from: credit.startDate)
                }
                PubHint(text: "تبقى الباقة صالحة حتى نهاية اليوم المختار بتوقيت الرياض.")
                if let error { PubErrorLine(message: error) }
                Spacer()
            }
            .padding(DeskLayout.pageMargin)
            .background(DeskTheme.background)
            .navigationTitle("تعديل الانتهاء")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else { Button("حفظ") { save() }.fontWeight(.semibold) }
                }
            }
        }
        .presentationDetents([.medium])
        .onAppear { expiry = credit.expiryDate ?? PubDay.oneYearFromToday() }
    }

    private func save() {
        busy = true
        error = nil
        Task {
            defer { busy = false }
            do {
                try await model.client.extendPublisherCredit(publisherID: agencyID, creditID: credit.id,
                                                             expiryDate: PubDay.string(expiry))
                model.didChange("عُدّل تاريخ الانتهاء")
                dismiss()
            } catch {
                if !model.handle(error) { self.error = PublishersModel.message(for: error) }
            }
        }
    }
}

// MARK: - Agency staff (screen 7)

struct AgencyMembersView: View {
    @Environment(PublishersModel.self) private var model
    let agencyID: String

    @State private var loader = AgencyManageLoader()
    @State private var adding = false
    @State private var unlinking: StaffPublisherManage.Member?

    var body: some View {
        ManageScaffold(title: "موظفو الوكالة", loader: loader, reload: load) { manage in
            if !manage.members.isEmpty {
                PubGroup {
                    ForEach(Array(manage.members.enumerated()), id: \.element.id) { index, member in
                        HStack(spacing: 10) {
                            PubInitialAvatar(name: member.name)
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(member.name).deskText(DeskType.excerpt).foregroundStyle(DeskTheme.textPrimary)
                                    if member.isOwner { PubTag(text: "المالك", tone: .info) }
                                }
                                if let email = member.email {
                                    Text(verbatim: email)
                                        .deskText(DeskType.meta)
                                        .foregroundStyle(DeskTheme.textSecondary)
                                        .environment(\.layoutDirection, .leftToRight)
                                }
                            }
                            Spacer(minLength: 8)
                            if !member.isOwner {
                                Button("فك الربط") { unlinking = member }
                                    .buttonStyle(MiniPillStyle(kind: .danger))
                            }
                        }
                        .padding(.horizontal, 14)
                        .frame(minHeight: 58)
                        if index < manage.members.count - 1 { PubRowDivider() }
                    }
                }
                .padding(.top, 6)
            }
            PubAddButton(title: "إضافة موظف") { adding = true }
            PubHint(text: "الموظف يدخل بوابة الوكالة ويُخصم ما ينشره من باقتها.")
        }
        .task(id: model.dataVersion) { await load() }
        .sheet(isPresented: $adding) { AddMemberSheet(agencyID: agencyID) }
        .confirmationDialog("فك الربط", isPresented: Binding(get: { unlinking != nil }, set: { if !$0 { unlinking = nil } }),
                            titleVisibility: .visible, presenting: unlinking) { member in
            Button("فك ربط \(member.name)", role: .destructive) { unlink(member) }
            Button("إلغاء", role: .cancel) {}
        } message: { _ in
            Text("لن يدخل بوابة الوكالة بعد الآن. حسابه في سبق يبقى.")
        }
    }

    private func unlink(_ member: StaffPublisherManage.Member) {
        Task {
            do {
                let result = try await model.client.removePublisherMember(publisherID: agencyID, userID: member.id)
                model.didChange(result.message ?? "فُك الربط")
            } catch {
                model.fail(error)
            }
        }
    }

    private func load() async { await loader.load(model, agencyID: agencyID) }
}

private struct AddMemberSheet: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let agencyID: String

    @State private var createNew = false
    @State private var email = ""
    @State private var first = ""
    @State private var last = ""
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space12) {
                    Picker("", selection: $createNew) {
                        Text("حساب موجود").tag(false)
                        Text("حساب جديد").tag(true)
                    }
                    .pickerStyle(.segmented)
                    .padding(.top, 10)
                    PubGroup {
                        if createNew {
                            PubFieldRow(label: "الاسم الأول", text: $first)
                            PubRowDivider()
                            PubFieldRow(label: "اسم العائلة", text: $last)
                            PubRowDivider()
                        }
                        PubFieldRow(label: createNew ? "البريد" : "بريد الحساب في سبق", text: $email,
                                    placeholder: "name@example.com", ltr: true, keyboard: .emailAddress)
                        if createNew {
                            PubRowDivider()
                            PubFieldRow(label: "كلمة مرور مؤقتة (8 أحرف على الأقل)", text: $password, placeholder: "••••••••",
                                        ltr: true, secure: true)
                        }
                    }
                    PubHint(text: createNew
                            ? "يُنشأ حساب جديد مربوط بالوكالة. أرسل له كلمة المرور بنفسك."
                            : "الحساب يجب أن يكون مسجلًا في سبق وغير مربوط بوكالة أخرى.")
                    if let error { PubErrorLine(message: error) }
                }
                .padding(DeskLayout.pageMargin)
            }
            .background(DeskTheme.background)
            .navigationTitle("إضافة موظف")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إلغاء") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    if busy { ProgressView() } else { Button("أضف") { add() }.fontWeight(.semibold).disabled(!valid) }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private var valid: Bool {
        let mail = email.trimmingCharacters(in: .whitespaces)
        guard mail.contains("@"), mail.contains(".") else { return false }
        guard createNew else { return true }
        return first.trimmingCharacters(in: .whitespaces).count >= 2
            && last.trimmingCharacters(in: .whitespaces).count >= 2
            && password.count >= 8
    }

    private func add() {
        busy = true
        error = nil
        Task {
            defer { busy = false }
            do {
                let result = createNew
                    ? try await model.client.createPublisherMember(publisherID: agencyID, email: email, password: password,
                                                                   firstName: first, lastName: last)
                    : try await model.client.linkPublisherMember(publisherID: agencyID, email: email)
                model.didChange(result.message ?? "أُضيف الموظف")
                dismiss()
            } catch {
                if !model.handle(error) { self.error = PublishersModel.message(for: error) }
            }
        }
    }
}

// MARK: - Sabq editors (same shape as staff)

struct AgencyEditorsView: View {
    @Environment(PublishersModel.self) private var model
    let agencyID: String

    @State private var loader = AgencyManageLoader()
    @State private var adding = false
    @State private var removing: StaffPublisherManage.Editor?

    var body: some View {
        ManageScaffold(title: "محررو سبق", loader: loader, reload: load) { manage in
            if !manage.editors.isEmpty {
                PubGroup {
                    ForEach(Array(manage.editors.enumerated()), id: \.element.id) { index, editor in
                        HStack(spacing: 10) {
                            PubInitialAvatar(name: editor.name)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(editor.name).deskText(DeskType.excerpt).foregroundStyle(DeskTheme.textPrimary)
                                Text("نشر لها هذا الشهر: \(editor.publishedThisMonth)")
                                    .deskText(DeskType.meta)
                                    .foregroundStyle(DeskTheme.textSecondary)
                            }
                            Spacer(minLength: 8)
                            Button("إزالة") { removing = editor }
                                .buttonStyle(MiniPillStyle(kind: .danger))
                        }
                        .padding(.horizontal, 14)
                        .frame(minHeight: 58)
                        if index < manage.editors.count - 1 { PubRowDivider() }
                    }
                }
                .padding(.top, 6)
            }
            PubAddButton(title: "إضافة محرر") { adding = true }
            PubHint(text: "محررو سبق المسموح لهم بالنشر باسم الوكالة من محرر الأخبار.")
        }
        .task(id: model.dataVersion) { await load() }
        .sheet(isPresented: $adding) { AddEditorSheet(agencyID: agencyID) }
        .confirmationDialog("إزالة المحرر", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }),
                            titleVisibility: .visible, presenting: removing) { editor in
            Button("أزل \(editor.name)", role: .destructive) { remove(editor) }
            Button("إلغاء", role: .cancel) {}
        } message: { _ in
            Text("أخباره السابقة تبقى محسوبة على الوكالة.")
        }
    }

    private func remove(_ editor: StaffPublisherManage.Editor) {
        Task {
            do {
                let result = try await model.client.removePublisherEditor(publisherID: agencyID, userID: editor.id)
                model.didChange(result.message ?? "أُزيل")
            } catch {
                model.fail(error)
            }
        }
    }

    private func load() async { await loader.load(model, agencyID: agencyID) }
}

private struct AddEditorSheet: View {
    @Environment(PublishersModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let agencyID: String

    @State private var query = ""
    @State private var results: [StaffPublisherEditorCandidate] = []
    @State private var searching = false
    @State private var busyID: String?
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DeskLayout.space12) {
                    HStack(spacing: 8) {
                        Image(systemName: "magnifyingglass").foregroundStyle(DeskTheme.textTertiary)
                        TextField("ابحث باسم الزميل أو بريده", text: $query)
                            .autocorrectionDisabled()
                        if searching { ProgressView() }
                    }
                    .font(DeskFonts.app(size: 16))
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .background(DeskTheme.chipGrey, in: Capsule())
                    .padding(.top, 10)
                    if !results.isEmpty {
                        PubGroup {
                            ForEach(Array(results.enumerated()), id: \.element.id) { index, person in
                                HStack(spacing: 10) {
                                    PubInitialAvatar(name: person.name)
                                    Text(person.name).deskText(DeskType.excerpt).foregroundStyle(DeskTheme.textPrimary)
                                    Spacer(minLength: 8)
                                    if person.alreadyAdded {
                                        PubTag(text: "مضاف", tone: .neutral)
                                    } else if busyID == person.id {
                                        ProgressView()
                                    } else {
                                        Button("أضف") { add(person) }.buttonStyle(MiniPillStyle(kind: .soft))
                                    }
                                }
                                .padding(.horizontal, 14)
                                .frame(minHeight: 52)
                                if index < results.count - 1 { PubRowDivider() }
                            }
                        }
                    } else if query.trimmingCharacters(in: .whitespaces).count >= 2 && !searching {
                        PubHint(text: "لا نتائج. الإضافة لمحرري فريق سبق فقط.")
                    }
                    if let error { PubErrorLine(message: error) }
                }
                .padding(DeskLayout.pageMargin)
            }
            .background(DeskTheme.background)
            .navigationTitle("إضافة محرر")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("إغلاق") { dismiss() } }
            }
        }
        .task(id: query) { await search() }
    }

    private func search() async {
        let text = query.trimmingCharacters(in: .whitespaces)
        guard text.count >= 2 else { results = []; return }
        try? await Task.sleep(for: .milliseconds(300))
        guard !Task.isCancelled else { return }
        searching = true
        defer { searching = false }
        do {
            results = try await model.client.publisherEditorCandidates(publisherID: agencyID, search: text)
            error = nil
        } catch {
            if !model.handle(error) { self.error = PublishersModel.message(for: error) }
        }
    }

    private func add(_ person: StaffPublisherEditorCandidate) {
        busyID = person.id
        Task {
            defer { busyID = nil }
            do {
                let result = try await model.client.addPublisherEditor(publisherID: agencyID, userID: person.id)
                model.didChange(result.message ?? "أُضيف")
                dismiss()
            } catch {
                if !model.handle(error) { self.error = PublishersModel.message(for: error) }
            }
        }
    }
}
