#if DEBUG
import SabqDeskDesign
import SabqDeskKit
import SwiftUI

// Simulator screenshots of the agents room V2 (approved mockup boards 11–16,
// 2026-12-01). Debug builds only: canned rows, no real people's data.

enum DeskAgentShots {
    static func agent(for scene: DeskScreenshotScene) -> StaffDeskAgent? {
        switch scene {
        case .agentpublisher:
            return StaffDeskAgent(id: "publisher", name: "بوت النشر", mascot: "drop", role: "ينشر مسودات «نشر سبق» المعتمدة.")
        case .agentduty:
            return StaffDeskAgent(id: "duty", name: "عين المناوبة", mascot: "ghost", role: "يتابع فجوات النشر والمناوبة وينبه المسؤول.")
        case .agentschedule:
            return StaffDeskAgent(id: "schedule", name: "مراقب الجدولة", mascot: "sun", role: "ينشر الأخبار والتغريدات المجدولة في موعدها.")
        case .agenttranslator:
            return StaffDeskAgent(id: "translator", name: "المترجم", mascot: "sprout", role: "يترجم الأخبار المختارة إلى الإنجليزية والأردية.")
        default:
            return nil
        }
    }

    static func bot(for scene: DeskScreenshotScene) -> StaffStudioBot? {
        switch scene {
        case .chatserver:
            return StaffStudioBot(id: "bot-server", name: "مراقب الخادم", avatarKey: "flame", roleDescription: "يتابع صحة الخادم والقاعدة.")
        case .chatcomments:
            return StaffStudioBot(id: "bot-comments", name: "مشرف التعليقات", avatarKey: "cloud", roleDescription: "يلخّص طابور التعليقات والمسودات.")
        default:
            return nil
        }
    }
}

/// A grey room behind the sheet, as the network screen looks under it.
struct DeskAgentSheetShot: View {
    let agent: StaffDeskAgent
    @State private var shown = true

    var body: some View {
        DeskTheme.background
            .ignoresSafeArea()
            .sheet(isPresented: $shown) {
                RoomAgentSheet(agent: agent)
                    .presentationDetents([.fraction(0.9), .large])
                    .presentationDragIndicator(.visible)
            }
    }
}

extension DeskPreviewTransport {
    nonisolated static func agentShotJSON(path: String) -> String {
        if path.hasPrefix("/api/v1/staff/agent-studio/agents/") {
            return path.contains("bot-server") ? serverMessagesJSON : commentsMessagesJSON
        }
        let id = path.dropFirst("/api/v1/staff/agents/".count).split(separator: "/").first.map(String.init) ?? ""
        switch id {
        case "publisher": return publisherJSON
        case "duty": return dutyJSON
        case "schedule": return scheduleJSON
        case "translator": return translatorJSON
        default: return "{}"
        }
    }

    nonisolated static let publisherJSON = """
    {"id":"publisher","name":"بوت النشر","mascot":"drop","role":"ينشر مسودات «نشر سبق» المعتمدة.","summary":"",
     "groupStyle":"chips","truncated":false,
     "groups":[{"key":"حساب البوت العام","label":"حساب البوت العام","count":6},{"key":"صحيفة سبق","label":"صحيفة سبق","count":2},{"key":"محرر","label":"محرر","count":1}],
     "stats":[{"value":"9","label":"أخبار اليوم","tone":null},{"value":"3","label":"محررين","tone":null},{"value":"18:22","label":"آخر نشر","tone":null}],
     "items":[
      {"id":"p1","title":"أوامر إخلاء في لوس أنجلوس وإعلان الطوارئ مع اقتراب عاصفة تهدد بفيضانات","at":"2026-12-01T15:22:00.000Z","group":"حساب البوت العام","url":"https://sabq.org/article/preview-1","meta":"العالم · حساب البوت العام","dot":"blue","section":"مساءً"},
      {"id":"p2","title":"12 فرصة عقارية بمزاد بروج مكة","at":"2026-12-01T15:00:00.000Z","group":"صحيفة سبق","url":"https://sabq.org/article/preview-2","meta":"محليات · صحيفة سبق","dot":"blue","section":"مساءً"},
      {"id":"p3","title":"برعاية نائب أمير منطقة مكة المكرمة.. محافظ جدة يدشّن مركز المحاكاة والمهارات السريرية","at":"2026-12-01T14:36:00.000Z","group":"حساب البوت العام","url":"https://sabq.org/article/preview-3","meta":"مناطق · حساب البوت العام","dot":"blue","section":"مساءً"},
      {"id":"p4","title":"عبدالله صالح كامل يدعو إلى تحويل «مجمع الفقه الإسلامي الدولي» لمؤسسة مستدامة","at":"2026-12-01T13:47:00.000Z","group":"حساب البوت العام","url":"https://sabq.org/article/preview-4","meta":"محليات · حساب البوت العام","dot":"blue","section":"مساءً"},
      {"id":"p5","title":"الهيئة العامة للطيران المدني تصدر تقرير أداء المطارات لشهر نوفمبر","at":"2026-12-01T07:10:00.000Z","group":"محرر","url":"https://sabq.org/article/preview-5","meta":"اقتصاد · محرر","dot":"blue","section":"صباحًا"}
     ]}
    """

    nonisolated static let dutyJSON = """
    {"id":"duty","name":"عين المناوبة","mascot":"ghost","role":"يتابع فجوات النشر والمناوبة وينبه المسؤول.","summary":"",
     "groupStyle":null,"groups":[],"truncated":false,
     "stats":[{"value":"4","label":"تنبيهات","tone":null},{"value":"2","label":"بداية عمل","tone":null},{"value":"1","label":"تعذّر إرساله","tone":"bad"}],
     "items":[
      {"id":"d1","title":"بدأ العمل","at":"2026-12-01T11:00:00.000Z","meta":"محرر المساء بدأ على لوحة التحكم 13:51، ووردية تبدأ 14:00.","dot":"green","section":"اليوم"},
      {"id":"d2","title":"ملخص نهاية الوردية","at":"2026-12-01T11:00:00.000Z","meta":"محرر الصباح (08:00–14:00): نشر 42، الحضور 81%، وسيط الاستجابة 9 دقائق، أطول انقطاع 15 دقيقة.","dot":"blue","section":"اليوم"},
      {"id":"d3","title":"بدأ العمل","at":"2026-12-01T05:00:00.000Z","meta":"محرر الصباح بدأ على لوحة التحكم 07:56، ووردية تبدأ 08:00.","dot":"green","section":"اليوم"},
      {"id":"d4","title":"ملخص نهاية الوردية","at":"2026-11-30T23:00:00.000Z","meta":"محرر الليل (18:00–02:00): نشر 9 مواد. · تعذّر الإرسال","metaTone":"bad","tag":{"label":"تعذّر الإرسال","tone":"bad"},"dot":"red","section":"اليوم"}
     ]}
    """

    nonisolated static let scheduleJSON = """
    {"id":"schedule","name":"مراقب الجدولة","mascot":"sun","role":"ينشر الأخبار والتغريدات المجدولة في موعدها.","summary":"",
     "groupStyle":"chips","truncated":false,
     "groups":[{"key":"opinion","label":"رأي","count":11},{"key":"news","label":"خبر","count":5}],
     "stats":[{"value":"16","label":"مجدولة","tone":null},{"value":"18:15","label":"التالية","tone":null},{"value":"3","label":"غدًا","tone":null}],
     "items":[
      {"id":"s1","title":"7,619 شركة ترفيه وأكثر من 1,431 مستثمرًا في المملكة بالربع الثالث من 2026","at":"2026-12-01T15:15:00.000Z","group":"news","meta":"خبر · محليات · صحيفة سبق","dot":"blue","section":"اليوم"},
      {"id":"s2","title":"اتحاد إذاعات الدول العربية يحيي اليوم العالمي للتضامن مع الشعب الفلسطيني","at":"2026-12-01T15:30:00.000Z","group":"news","meta":"خبر · العالم","dot":"blue","section":"اليوم"},
      {"id":"s3","title":"«استشارة مجانية».. لماذا قد تكلّفك أكثر مما تتخيل؟","at":"2026-12-01T16:00:00.000Z","group":"opinion","meta":"رأي · بقلم كاتب رأي","dot":"purple","section":"اليوم"},
      {"id":"s4","title":"إرث الدولة ومسؤولية المهنة","at":"2026-12-02T05:30:00.000Z","group":"opinion","meta":"رأي · بقلم كاتب رأي","dot":"purple","section":"غدًا"},
      {"id":"s5","title":"حين تصبح البيانات لغة المدينة","at":"2026-12-02T06:30:00.000Z","group":"opinion","meta":"رأي · بقلم كاتب رأي","dot":"purple","section":"غدًا"}
     ]}
    """

    nonisolated static let translatorJSON = """
    {"id":"translator","name":"المترجم","mascot":"sprout","role":"يترجم الأخبار المختارة إلى الإنجليزية والأردية.","summary":"",
     "groupStyle":"tiles","truncated":false,
     "groups":[{"key":"en","label":"English","count":6},{"key":"ur","label":"اردو","count":7}],
     "stats":[{"value":"13","label":"ترجمة","tone":null},{"value":"6","label":"English","tone":null},{"value":"7","label":"اردو","tone":null}],
     "items":[
      {"id":"t1","title":"Saudi Air Defenses Intercept and Destroy 5 Drones Over Eastern Province","at":"2026-12-01T15:05:00.000Z","group":"en","url":"https://sabq.org/en/article/preview-1","meta":"عن: الدفاعات الجوية السعودية تعترض وتدمر 5 طائرات مسيّرة","dot":"blue"},
      {"id":"t2","title":"Saudi Services Exports Surpass SAR 260 Billion, Growing Over 10% Annually","at":"2026-12-01T13:05:00.000Z","group":"en","url":"https://sabq.org/en/article/preview-2","meta":"عن: صادرات الخدمات السعودية تتجاوز 260 مليار ريال","dot":"blue"},
      {"id":"t3","title":"Libya's High Council of State Condemns Houthi Attacks on the Kingdom","at":"2026-12-01T13:05:00.000Z","group":"en","url":"https://sabq.org/en/article/preview-3","meta":"عن: المجلس الأعلى للدولة في ليبيا يدين اعتداءات الحوثيين","dot":"blue"},
      {"id":"t4","title":"سعودی فضائی دفاع نے مشرقی صوبے پر 5 ڈرون تباہ کر دیے","at":"2026-12-01T15:06:00.000Z","group":"ur","url":"https://sabq.org/ur/article/preview-4","meta":"عن: الدفاعات الجوية السعودية تعترض وتدمر 5 طائرات مسيّرة","dot":"blue"}
     ]}
    """

    nonisolated static let serverMessagesJSON = """
    {"messages":[
      {"id":"m1","authorType":"agent","kind":"run","content":"","createdAt":"2026-12-01T14:07:00.000Z",
       "run":{"title":"صحة الخادم","summaryAr":"الذاكرة مرتفعة: 2104 ميجا","lines":[],"attention":true,"status":"succeeded","meta":"بلا تكلفة",
        "note":"يعمل منذ ساعتين · من النسخة القائدة",
        "metrics":[{"label":"استجابة القاعدة","value":"3","unit":"ملّي ثانية"},{"label":"الذاكرة","value":"2104","unit":"ميجا","tone":"warn"},{"label":"أعلى تأخر","value":"12","unit":"ملّي ثانية"},{"label":"اتصالات القاعدة","value":"23","unit":"ينتظر 0"}]}},
      {"id":"m2","authorType":"agent","kind":"run","content":"","createdAt":"2026-12-01T16:07:00.000Z",
       "run":{"title":"صحة الخادم","summaryAr":"الخادم والقاعدة بحالة جيدة","lines":[],"attention":false,"status":"succeeded","meta":"بلا تكلفة",
        "note":"يعمل منذ 7 دقائق · من النسخة القائدة",
        "metrics":[{"label":"استجابة القاعدة","value":"2","unit":"ملّي ثانية"},{"label":"الذاكرة","value":"1322","unit":"ميجا"},{"label":"أعلى تأخر","value":"8","unit":"ملّي ثانية"},{"label":"اتصالات القاعدة","value":"17","unit":"ينتظر 0"}]}}
    ]}
    """

    nonisolated static let commentsMessagesJSON = """
    {"messages":[
      {"id":"c1","authorType":"agent","kind":"run","content":"","createdAt":"2026-12-01T16:05:00.000Z",
       "run":{"title":"ملخص طابور التعليقات","summaryAr":"958 تعليقًا ينتظر قرارك","lines":[],"attention":true,"status":"succeeded","meta":"بلا تكلفة · تشغيل مجدول",
        "metrics":[{"label":"معلّقة","value":"958"},{"label":"جديدة خلال 24 ساعة","value":"40"},{"label":"نُشرت","value":"39"},{"label":"رُفضت","value":"1"}],
        "callout":{"text":"أقدم تعليق معلّق منذ 320 يومًا","tone":"warn"}}},
      {"id":"c2","authorType":"agent","kind":"run","content":"","createdAt":"2026-12-01T16:08:00.000Z",
       "run":{"title":"المسودات والمراجعة","summaryAr":"مادة واحدة تنتظر المراجعة","lines":[],"attention":false,"status":"succeeded","meta":"بلا تكلفة · تشغيل مجدول",
        "metrics":[{"label":"تنتظر المراجعة","value":"1"},{"label":"أُعيدت للكاتب","value":"0"},{"label":"نُشرت خلال 24 ساعة","value":"195"},{"label":"أقدم انتظار","value":"58","unit":"دقيقة"}]}}
    ]}
    """
}
#endif
