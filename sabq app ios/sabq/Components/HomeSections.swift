import SwiftUI

// MARK: - رأس القسم الموحّد في الرئيسية
//
// سطر واحد لكل أقسام الرئيسية: العنوان، ثم سياق قصير اختياري، ثم رابط
// «الكل». بلا مربع أيقونة ولا جملة فرعية — كان لكل قسم رأس بشكل مختلف
// (نموذج الرئيسية المعتمد 2026-10-09).

struct HomeSectionHeader<Link: View>: View {
    @Environment(\.homeSideColumn) private var compactType
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    let title: String
    var context: String? = nil
    var showsLiveDot: Bool = false
    @ViewBuilder var link: () -> Link

    var body: some View {
        let layout = dynamicTypeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: SabqLayout.space8))
            : AnyLayout(HStackLayout(alignment: .center, spacing: SabqLayout.space12))
        return layout {
            HStack(alignment: .center, spacing: 8) {
                Capsule(style: .continuous)
                    .fill(SabqTheme.primary)
                    .frame(width: 4, height: 18)
                    .accessibilityHidden(true)

                Text(title)
                    .font(SabqType.sectionHeading.scaled(compactType).font)
                    .foregroundStyle(SabqTheme.textPrimary)
                    .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)
                    .accessibilityAddTraits(.isHeader)
            }

            if let context {
                HStack(spacing: 6) {
                    if showsLiveDot {
                        Circle()
                            .fill(SabqTheme.leaf)
                            .frame(width: 7, height: 7)
                    }
                    Text(context)
                        .font(SabqType.meta.scaled(compactType).font)
                        .foregroundStyle(SabqTheme.textTertiary)
                        .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 1)
                }
            }

            Spacer(minLength: 8)

            link()
        }
    }
}

extension HomeSectionHeader where Link == EmptyView {
    init(title: String, context: String? = nil, showsLiveDot: Bool = false) {
        self.init(title: title, context: context, showsLiveDot: showsLiveDot) { EmptyView() }
    }
}

/// نص رابط «الكل ‹» في رأس القسم.
struct HomeSectionLinkLabel: View {
    @Environment(\.homeSideColumn) private var compactType
    var title: String = "عرض الكل"

    var body: some View {
        HStack(spacing: 2) {
            Text(title)
                .font(SabqType.tag.scaled(compactType).font)
            Image(systemName: "chevron.left")
                .font(SabqType.tag.scaled(compactType).font)
        }
        .foregroundStyle(SabqTheme.primary)
        .fixedSize(horizontal: false, vertical: true)
        .frame(minHeight: SabqLayout.touchTarget)
    }
}

/// حاوية الأقسام المنتقاة (مُقترب، الأكثر تداولًا، الرأي، آخر الأخبار): الرأس
/// الموحّد على خلفية الصفحة، ثم الصفوف على سطح تحريري مستقل بفواصل رفيعة.
struct HomeSectionCard<Link: View, Content: View>: View {
    let title: String
    var context: String? = nil
    var lazy: Bool = false
    @ViewBuilder var link: () -> Link
    @ViewBuilder var content: () -> Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HomeSectionHeader(title: title, context: context, link: link)
                .padding(.bottom, SabqLayout.space8)
            rows
                .padding(.horizontal, SabqLayout.space12)
                .sabqNewsSurface()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
    }

    @ViewBuilder private var rows: some View {
        if lazy {
            LazyVStack(alignment: .leading, spacing: 0) {
                content()
            }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                content()
            }
        }
    }
}

// MARK: - الشريط الزمني لـ«آخر الأخبار»
//
// خط عمودي على يمين القائمة، وعلى كل خبر نقطة بلون تصنيفه ووقت نشره
// بالدقيقة. بمعدل 15 خبرًا في الساعة يبقى لكل خبر وقت ثابت يميّزه بدل
// «قبل X دقيقة» المتغيّر. فاصل «أمس» يظهر فقط حين يتغيّر اليوم.

enum LatestTimelineStyle {
    static let railWidth: CGFloat = 15
    static let railLine: CGFloat = 2
    static let dotSize: CGFloat = 9
    static let gap: CGFloat = 12
    static let thumbnailWidth = NewsRowStyle.thumbnailWidth
    static let thumbnailHeight = NewsRowStyle.thumbnailHeight
    /// 112pt × 3 — التحميل المسبق في الرئيسية يستخدم السقف نفسه حتى لا تُجلب الصورة مرتين.
    static let thumbnailPixels: CGFloat = 340
    /// بداية الفاصل بين الصفوف: بعد عمود الخط مباشرة.
    static var dividerInset: CGFloat { railWidth + gap }
}

/// الخط العمودي خلف نقاط الشريط الزمني — يوضع خلف القائمة كاملة. القائمة على
/// سطح `sabqNewsSurface` الأبيض، فحلقات النقاط بلون السطح لتقطع الخط.
struct LatestTimelineRail: View {
    var body: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(SabqTheme.outline.opacity(0.65))
                .frame(width: 1.5)
                .frame(width: LatestTimelineStyle.railWidth)
            Spacer(minLength: 0)
        }
        .padding(.top, 14)
        .accessibilityHidden(true)
    }
}

/// سطر «الآن 10:58 ص · تتحدّث تلقائيًا» أعلى الخط.
struct LatestTimelineNowRow: View {
    @Environment(\.homeSideColumn) private var compactType
    var body: some View {
        TimelineView(.everyMinute) { context in
            HStack(spacing: LatestTimelineStyle.gap - 2) {
                PulsingDot(color: SabqTheme.leaf)
                    .frame(width: LatestTimelineStyle.railWidth, height: 18)
                Text("الآن \(SabqFormatters.riyadhHourMinute.string(from: context.date)) \(SabqFormatters.riyadhPeriod.string(from: context.date)) · تتحدّث تلقائيًا")
                    .font(SabqType.tag.scaled(compactType).font)
                    .foregroundStyle(SabqTheme.leaf)
                    .monospacedDigit()
                Spacer(minLength: 0)
            }
            .padding(.bottom, 2)
        }
    }
}

/// فاصل اليوم داخل الشريط: «أمس · الخميس 8 أكتوبر».
struct LatestTimelineDayDivider: View {
    @Environment(\.homeSideColumn) private var compactType
    let date: Date

    private var label: String {
        let cal = SabqFormatters.riyadhCalendar
        let full = SabqFormatters.riyadhWeekdayDay.string(from: date)
        if cal.isDateInYesterday(date) { return "أمس · \(full)" }
        return full
    }

    var body: some View {
        HStack(spacing: LatestTimelineStyle.gap) {
            Circle()
                .strokeBorder(SabqTheme.tertiaryInk, lineWidth: 2)
                .background(Circle().fill(SabqTheme.surface))
                .frame(width: 11, height: 11)
                .frame(width: LatestTimelineStyle.railWidth)
            Text(label)
                .font(SabqType.metaEmphasis.scaled(compactType).font)
                .foregroundStyle(SabqTheme.secondaryInk)
                .fixedSize()
            Rectangle()
                .fill(SabqTheme.outline)
                .frame(height: 1)
        }
        .padding(.top, 14)
        .padding(.bottom, 2)
        .accessibilityElement(children: .combine)
    }
}

/// صف خبر في الشريط الزمني: نقطة التصنيف، ثم الوقت والتصنيف والعنوان، ثم الصورة.
struct LatestTimelineRow: View {
    @Environment(\.homeSideColumn) private var compactType
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    let article: Article
    var isNew: Bool = false

    var body: some View {
        HStack(alignment: .top, spacing: LatestTimelineStyle.gap) {
            Circle()
                .fill(article.category.tint)
                .frame(width: LatestTimelineStyle.dotSize, height: LatestTimelineStyle.dotSize)
                .overlay(Circle().stroke(SabqTheme.surface, lineWidth: 3))
                .background(
                    Circle()
                        .fill(isNew ? article.category.tint.opacity(0.18) : .clear)
                        .frame(width: LatestTimelineStyle.dotSize + 7, height: LatestTimelineStyle.dotSize + 7)
                )
                .frame(width: LatestTimelineStyle.railWidth)
                .padding(.top, 5)
                .accessibilityHidden(true)

            // الوقت والتصنيف فوق، ثم العنوان والصورة في صف واحد كي تبدأ الصورة
            // مع أول سطر من العنوان (ملاحظة المالك 2026-10-09).
            VStack(alignment: .leading, spacing: 5) {
                kicker
                HStack(alignment: .top, spacing: LatestTimelineStyle.gap) {
                    SabqRTLText(
                        article.title,
                        uiFont: SabqType.rowTitle.scaled(compactType).uiFont,
                        color: SabqTheme.textPrimary,
                        lineLimit: dynamicTypeSize.isAccessibilitySize ? 0 : NewsRowStyle.compactTitleLines,
                        lineSpacing: SabqType.rowTitle.scaled(compactType).lineSpacing,
                        textStyle: SabqType.rowTitle.scaled(compactType).uiTextStyle
                    )
                    .frame(maxWidth: .infinity, alignment: .leading)

                    thumbnail
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 12)
        .contentShape(Rectangle())
    }

    private var kicker: some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text(SabqFormatters.riyadhHourMinute.string(from: article.publishDate))
                    .font(SabqType.timestamp.font)
                    .foregroundStyle(SabqTheme.textPrimary)
                    .monospacedDigit()
                Text(SabqFormatters.riyadhPeriod.string(from: article.publishDate))
                    .font(SabqType.timestamp.font)
                    .foregroundStyle(SabqTheme.textTertiary)
            }
            if isNew {
                Text("جديد")
                    .font(SabqType.tag.scaled(compactType).font)
                    .foregroundStyle(SabqTheme.leaf)
            }
            Text(article.categoryTitle)
                .font(SabqType.tag.scaled(compactType).font)
                .foregroundStyle(article.category.tint)
                .lineLimit(1)
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private var thumbnail: some View {
        Group {
            if let urlString = article.imageURL, let url = URL(string: urlString) {
                FocalCachedAsyncImage(url: url, focalPoint: article.imageFocalPoint, maxPixelSize: LatestTimelineStyle.thumbnailPixels, fitsMismatchedAspect: true) {
                    placeholder
                }
            } else {
                placeholder
                    .environment(\.sabqImageLoadFailed, true)
            }
        }
        .frame(width: LatestTimelineStyle.thumbnailWidth, height: LatestTimelineStyle.thumbnailHeight)
        .clipShape(RoundedRectangle(cornerRadius: NewsRowStyle.thumbnailRadius, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NewsRowStyle.thumbnailRadius, style: .continuous)
                .strokeBorder(SabqTheme.separator, lineWidth: 0.75)
        )
        .aiImageBadgeOverlay(
            isVisible: article.isAiGeneratedImage,
            model: article.aiImageModel,
            inset: 4,
            sizeScale: 0.65
        )
        .padding(.top, 4)
    }

    private var placeholder: some View {
        SabqImagePlaceholder()
    }
}

// MARK: - صف الرأي

/// صف رأي يقوده الكاتب: صورته، ثم اسمه الكامل والوقت، ثم العنوان في سطرين.
/// كل الصفوف متساوية بلا مقال بارز (قرار المالك 2026-10-09).
struct OpinionWriterRow: View {
    @Environment(\.homeSideColumn) private var compactType
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    let opinion: OpinionArticle

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            OpinionAuthorAvatar(name: opinion.authorName, imageURL: opinion.authorImageURL, size: compactType ? 44 : 64)
                .overlay(Circle().stroke(SabqTheme.surface, lineWidth: 2))

            // الهاتف: العنوان أولًا ثم اسم الكاتب والزمن تحته (طلب المالك 2026-12-05).
            VStack(alignment: .leading, spacing: 4) {
                SabqRTLText(
                    opinion.title,
                    uiFont: SabqType.rowTitle.scaled(compactType).uiFont,
                    color: SabqTheme.textPrimary,
                    lineLimit: dynamicTypeSize.isAccessibilitySize ? 0 : 2,
                    lineSpacing: SabqType.rowTitle.scaled(compactType).lineSpacing,
                    textStyle: SabqType.rowTitle.scaled(compactType).uiTextStyle
                )

                if !compactType {
                    Text("\(nameText)\(timeText)")
                        .lineLimit(dynamicTypeSize.isAccessibilitySize ? nil : 2)
                }

                if compactType {
                    // عمود الأقسام: ترتيب مُقترب نفسه — العنوان، فالاسم، فالزمن بخط صغير
                    nameText.lineLimit(1)
                        .padding(.top, SabqLayout.space4)
                    Text(opinion.relativeDate)
                        .font(SabqType.timestamp.font)
                        .foregroundStyle(SabqTheme.textTertiary)
                        .lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, SabqLayout.rowPadding)
        .contentShape(Rectangle())
    }

    private var nameText: Text {
        Text(opinion.authorName)
            .font(SabqType.metaEmphasis.scaled(compactType).font)
            .foregroundStyle(SabqTheme.primary)
    }

    private var timeText: Text {
        Text(" · \(opinion.relativeDate)")
            .font(SabqType.timestamp.font)
            .foregroundStyle(SabqTheme.textTertiary)
    }
}

/// فاصل صفوف الرأي على السطح التحريري.
struct OpinionRowDivider: View {
    var body: some View {
        Rectangle()
            .fill(SabqTheme.separator)
            .frame(height: 1)
    }
}
