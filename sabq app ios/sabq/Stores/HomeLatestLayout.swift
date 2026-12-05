import Foundation

/// ترتيب «آخر الأخبار» في الرئيسية: الأخبار الثلاثة العلوية وفواصل الوقت في «بقية الأخبار».
/// منطق صرف بلا واجهة كي يُختبر.
nonisolated enum HomeLatestLayout {
    /// الأخبار العلوية: أحدث ما لم يُقرأ بترتيب النشر. الخبر المقروء ينزل إلى «بقية
    /// الأخبار» في مكانه الزمني، والمحدَّث بعد القراءة يُعامل كغير مقروء. إن قلّ غير
    /// المقروء عن العدد تُكمل الأخبار المقروءة بترتيبها.
    /// `window`: لا يُرقّى إلى الأعلى إلا خبر من أحدث `window` أخبار، كي لا يصعد
    /// خبر قديم بساعات مكان خبر قُرئ للتو (ملاحظة المالك 2026-12-05).
    static func leadIDs(from articles: [Article], count: Int, window: Int? = nil, isRead: (Article) -> Bool) -> [String] {
        let pool = articles.prefix(window ?? count * 2)
        let unread = pool.filter { !isRead($0) }.prefix(count).map(\.id)
        guard unread.count < count else { return unread }
        let chosen = Set(unread)
        let fill = articles.lazy.filter { !chosen.contains($0.id) }.prefix(count - unread.count).map(\.id)
        let picked = chosen.union(fill)
        return articles.map(\.id).filter { picked.contains($0) }
    }

    enum Period: Hashable {
        case lastHour, fewHours, earlierToday, yesterday, day(Date)
    }

    static func period(of date: Date, now: Date, calendar: Calendar = riyadhCalendar) -> Period {
        let age = now.timeIntervalSince(date)
        if age < 3_600 { return .lastHour }
        if age < 3 * 3_600 { return .fewHours }
        if calendar.isDate(date, inSameDayAs: now) { return .earlierToday }
        if let y = calendar.date(byAdding: .day, value: -1, to: now), calendar.isDate(date, inSameDayAs: y) {
            return .yesterday
        }
        return .day(calendar.startOfDay(for: date))
    }

    static func label(for period: Period) -> String {
        switch period {
        case .lastHour: "خلال الساعة الأخيرة"
        case .fewHours: "قبل ساعات"
        case .earlierToday: "في وقت سابق اليوم"
        case .yesterday: "أمس"
        case .day(let d): dayFormatter.string(from: d)
        }
    }

    /// عنوان الفاصل قبل كل صف، أو nil حين لا تتغير الفترة. لا فواصل إن كانت القائمة كلها في فترة واحدة.
    static func dividerLabels(for dates: [Date], now: Date, calendar: Calendar = riyadhCalendar) -> [String?] {
        let periods = dates.map { period(of: $0, now: now, calendar: calendar) }
        guard Set(periods).count > 1 else { return periods.map { _ in nil } }
        return periods.indices.map { i in
            i == 0 || periods[i] != periods[i - 1] ? label(for: periods[i]) : nil
        }
    }

    static let riyadhCalendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Asia/Riyadh") ?? .current
        return c
    }()

    private static let dayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "ar-SA-u-ca-gregory-nu-latn")
        f.timeZone = TimeZone(identifier: "Asia/Riyadh")
        f.dateFormat = "EEEE d MMMM"
        return f
    }()
}
