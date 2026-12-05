import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// «ناشرو سبق»: Sabq's own desk for the agencies (publishers) section.
/// Shares the staff API, session and design tokens with «مكتب سبق».
@main
struct SabqPublishersApp: App {
    @State private var model = PublishersModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .environment(\.layoutDirection, .rightToLeft)
                .environment(\.locale, RiyadhTime.locale)
                .tint(DeskTheme.link)
                // Light only, like the desk.
                .preferredColorScheme(.light)
        }
    }
}
