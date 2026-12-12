import Foundation
import SabqDeskDesign
import SabqDeskKit
import SwiftUI

/// A deliberately small native HTML preview for agency material.
///
/// It never creates a web view and never evaluates HTML. Only text, HTTPS
/// images, HTTP(S) links and simple tables are emitted as SwiftUI views; script,
/// tracking and executable/media tags are discarded before tokenisation.
struct PublisherReviewHTMLView: View {
    let html: String

    var body: some View {
        let blocks = PublisherReviewHTMLParser.parse(html)
        LazyVStack(alignment: .leading, spacing: 12) {
            if blocks.isEmpty {
                Text("لا يوجد محتوى للمعاينة")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            } else {
                ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
                    PublisherReviewBlockView(block: block)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .environment(\.layoutDirection, .rightToLeft)
    }
}

private struct PublisherReviewBlockView: View {
    let block: PublisherReviewHTMLBlock

    var body: some View {
        switch block {
        case .text(let text):
            Text(text)
                .deskText(DeskType.body)
                .foregroundStyle(DeskTheme.textPrimary)
                .frame(maxWidth: .infinity, alignment: .leading)
        case .image(let url, let alt):
            AsyncImage(url: url) { phase in
                if let image = phase.image {
                    image.resizable().scaledToFit()
                } else if phase.error != nil {
                    Label("تعذر تحميل الصورة", systemImage: "photo.badge.exclamationmark")
                        .deskText(DeskType.meta)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .frame(maxWidth: .infinity, minHeight: 100)
                } else {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 100)
                }
            }
            .frame(maxWidth: .infinity)
            .background(DeskTheme.surfaceMuted, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(alignment: .bottomLeading) {
                if let alt, !alt.isEmpty {
                    Text(alt)
                        .deskText(DeskType.timestamp)
                        .foregroundStyle(DeskTheme.textSecondary)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 8))
                        .padding(8)
                }
            }
            .accessibilityLabel(alt ?? "صورة من الخبر")
        case .link(let label, let url):
            Link(destination: url) {
                Label(label.isEmpty ? url.absoluteString : label, systemImage: "link")
                    .deskText(DeskType.body)
                    .foregroundStyle(DeskTheme.link)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        case .table(let rows):
            ScrollView(.horizontal, showsIndicators: false) {
                VStack(alignment: .trailing, spacing: 0) {
                    ForEach(Array(rows.enumerated()), id: \.offset) { rowIndex, row in
                        HStack(alignment: .top, spacing: 0) {
                            ForEach(Array(row.enumerated()), id: \.offset) { _, cell in
                                Text(cell)
                                    .deskText(rowIndex == 0 ? DeskType.metaEmphasis : DeskType.meta)
                                    .foregroundStyle(DeskTheme.textPrimary)
                                    .multilineTextAlignment(.leading)
                                    .frame(minWidth: 120, alignment: .leading)
                                    .padding(.horizontal, 10)
                                    .padding(.vertical, 8)
                                    .background(rowIndex == 0 ? DeskTheme.softBlue : DeskTheme.surface)
                                    .overlay(alignment: .bottom) {
                                        Divider().overlay(DeskTheme.hairline)
                                    }
                            }
                        }
                    }
                }
                .environment(\.layoutDirection, .rightToLeft)
            }
            .background(DeskTheme.surface, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(DeskTheme.hairline))
            .accessibilityElement(children: .contain)
            .accessibilityLabel("جدول داخل الخبر")
        }
    }
}

enum PublisherReviewHTMLBlock: Equatable, Sendable {
    case text(String)
    case image(URL, String?)
    case link(String, URL)
    case table([[String]])
}

enum PublisherReviewHTMLParser {
    private static let unsafeTags = #"(?is)<(script|style|noscript|iframe|object|embed|canvas|video|audio|source|track|svg|form|input|button|meta|link)\b[^>]*>.*?</\1\s*>"#
    private static let tokenPattern = #"(?is)<[^>]*>"#

    static func parse(_ html: String) -> [PublisherReviewHTMLBlock] {
        var source = html.replacingOccurrences(of: unsafeTags, with: "", options: .regularExpression)
        source = source.replacingOccurrences(of: #"(?is)<(script|style|noscript|iframe|object|embed|canvas|video|audio|source|track|svg|form|input|button|meta|link)\b[^>]*/>"#, with: "", options: .regularExpression)

        guard let tokenRegex = try? NSRegularExpression(pattern: tokenPattern) else {
            return plainTextBlocks(source)
        }

        var blocks: [PublisherReviewHTMLBlock] = []
        var cursor = source.startIndex
        var textBuffer = ""
        var linkURL: URL?
        var linkText = ""
        var tableRows: [[String]] = []
        var tableRow: [String] = []
        var tableCell = ""
        var inTable = false
        var inRow = false
        var inCell = false

        func appendText(_ raw: String) {
            let value = decodeEntities(raw)
            guard !value.isEmpty else { return }
            if linkURL != nil {
                linkText += value
            } else if inTable && inCell {
                tableCell += value
            } else {
                textBuffer += value
            }
        }

        func flushText() {
            let value = normalizeWhitespace(textBuffer)
            if !value.isEmpty {
                if value.unicodeScalars.allSatisfy(CharacterSet.punctuationCharacters.contains),
                   case .link(let label, let url) = blocks.last {
                    blocks[blocks.count - 1] = .link(label + value, url)
                } else {
                    blocks.append(.text(value))
                }
            }
            textBuffer = ""
        }

        func finishCell() {
            guard inCell else { return }
            tableRow.append(normalizeWhitespace(tableCell))
            tableCell = ""
            inCell = false
        }

        func finishRow() {
            finishCell()
            guard inRow else { return }
            if !tableRow.isEmpty { tableRows.append(tableRow) }
            tableRow = []
            inRow = false
        }

        func finishTable() {
            finishRow()
            guard inTable else { return }
            let nonEmpty = tableRows.filter { $0.contains { !$0.isEmpty } }
            if !nonEmpty.isEmpty { blocks.append(.table(nonEmpty)) }
            tableRows = []
            inTable = false
        }

        func processTag(_ rawTag: String) {
            let tag = rawTag.trimmingCharacters(in: .whitespacesAndNewlines)
            // `tag` is the literal HTML token, so a closing tag starts with
            // `</` (not the escaped text `<\/`).
            let closing = tag.hasPrefix("</")
            let name = tag
                .replacingOccurrences(of: #"^</?\s*"#, with: "", options: .regularExpression)
                .split(whereSeparator: { $0 == " " || $0 == "\t" || $0 == ">" || $0 == "/" })
                .first
                .map(String.init)?.lowercased() ?? ""

            if name == "table" {
                if closing { finishTable() } else { flushText(); inTable = true }
                return
            }
            if inTable {
                if name == "tr" {
                    if closing { finishRow() } else { finishRow(); inRow = true }
                    return
                }
                if name == "td" || name == "th" {
                    if closing { finishCell() } else { finishCell(); inCell = true }
                    return
                }
            }

            if name == "a" {
                if closing {
                    let label = normalizeWhitespace(linkText)
                    if inTable && inCell {
                        tableCell += label
                    } else if let url = linkURL {
                        blocks.append(.link(label, url))
                    }
                    linkURL = nil
                    linkText = ""
                } else {
                    if !(inTable && inCell) { flushText() }
                    linkURL = safeURL(attribute("href", in: tag))
                    linkText = ""
                }
                return
            }

            if name == "img" && !closing {
                flushText()
                if let url = safeURL(attribute("src", in: tag)), url.scheme?.lowercased() == "https" {
                    blocks.append(.image(url, decodeEntities(attribute("alt", in: tag) ?? "")))
                }
                return
            }

            if ["p", "div", "section", "article", "header", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "br", "hr"].contains(name) {
                if closing || name == "br" || name == "hr" { flushText() }
            }
        }

        let matches = tokenRegex.matches(in: source, range: NSRange(source.startIndex..., in: source))
        for match in matches {
            guard let range = Range(match.range, in: source) else { continue }
            appendText(String(source[cursor..<range.lowerBound]))
            processTag(String(source[range]))
            cursor = range.upperBound
        }
        appendText(String(source[cursor...]))
        if inTable { finishTable() }
        if linkURL != nil {
            if let url = linkURL { blocks.append(.link(normalizeWhitespace(linkText), url)) }
        } else {
            flushText()
        }
        return blocks
    }

    static func plainText(_ html: String) -> String {
        parse(html).compactMap {
            if case .text(let value) = $0 { return value }
            if case .link(let label, _) = $0 { return label }
            if case .table(let rows) = $0 { return rows.map { $0.joined(separator: " · ") }.joined(separator: "\n") }
            return nil
        }.joined(separator: "\n")
    }

    private static func plainTextBlocks(_ source: String) -> [PublisherReviewHTMLBlock] {
        let text = normalizeWhitespace(decodeEntities(source.replacingOccurrences(of: #"<[^>]+>"#, with: " ", options: .regularExpression)))
        return text.isEmpty ? [] : [.text(text)]
    }

    private static func normalizeWhitespace(_ value: String) -> String {
        value
            .replacingOccurrences(of: "\u{00a0}", with: " ")
            .replacingOccurrences(of: #"[ \t\r]+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func safeURL(_ value: String?) -> URL? {
        guard let value,
              let url = URL(string: decodeEntities(value.trimmingCharacters(in: .whitespacesAndNewlines))),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
              url.host != nil else { return nil }
        return url
    }

    private static func attribute(_ name: String, in tag: String) -> String? {
        let pattern = #"(?i)\b"# + NSRegularExpression.escapedPattern(for: name) + #"\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))"#
        guard let regex = try? NSRegularExpression(pattern: pattern),
              let match = regex.firstMatch(in: tag, range: NSRange(tag.startIndex..., in: tag)) else { return nil }
        for index in 1...3 {
            if let range = Range(match.range(at: index), in: tag) { return String(tag[range]) }
        }
        return nil
    }

    private static func decodeEntities(_ value: String) -> String {
        var result = value
        let entities = ["&nbsp;": " ", "&amp;": "&", "&quot;": "\"", "&#39;": "'", "&apos;": "'", "&lt;": "<", "&gt;": ">"]
        for (key, replacement) in entities { result = result.replacingOccurrences(of: key, with: replacement, options: .caseInsensitive) }
        guard let regex = try? NSRegularExpression(pattern: #"&#(x[0-9a-f]+|[0-9]+);"#, options: .caseInsensitive) else { return result }
        let matches = regex.matches(in: result, range: NSRange(result.startIndex..., in: result)).reversed()
        for match in matches {
            guard let full = Range(match.range, in: result), let valueRange = Range(match.range(at: 1), in: result) else { continue }
            let raw = String(result[valueRange])
            let scalar = raw.lowercased().hasPrefix("x")
                ? UInt32(raw.dropFirst(), radix: 16)
                : UInt32(raw, radix: 10)
            if let scalar, let unicode = UnicodeScalar(scalar) { result.replaceSubrange(full, with: String(unicode)) }
        }
        return result
    }
}

struct PublisherReviewPresenceCard: View {
    let reviewers: [StaffPublisherReviewer]

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 7) {
                Circle().fill(DeskTheme.success).frame(width: 8, height: 8)
                Text(reviewers.isEmpty ? "لا يظهر مراجع آخر الآن" : "يراجع الخبر الآن")
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(DeskTheme.textPrimary)
                Spacer()
                if !reviewers.isEmpty {
                    Text(verbatim: "\(reviewers.count)")
                        .monospacedDigit()
                        .deskText(DeskType.timestamp)
                        .foregroundStyle(DeskTheme.textSecondary)
                }
            }
            if !reviewers.isEmpty {
                Text(reviewers.map(\.name).joined(separator: "، "))
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(12)
        .background(DeskTheme.softBlue, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

struct PublisherReviewComparison: View {
    let previous: StaffPublisherReviewPrevious
    let currentTitle: String
    let currentContent: String

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "arrow.triangle.2.circlepath")
                    .foregroundStyle(DeskTheme.link)
                Text("مقارنة نسخة الإعادة")
                    .deskText(DeskType.metaEmphasis)
                    .foregroundStyle(DeskTheme.textPrimary)
                Spacer()
                Text(PubDate.day(previous.at))
                    .deskText(DeskType.timestamp)
                    .foregroundStyle(DeskTheme.textTertiary)
            }
            comparisonTitle
            comparisonBody
        }
        .padding(12)
        .background(DeskTheme.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(DeskTheme.hairline))
    }

    private var comparisonTitle: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text("العنوان")
                .deskText(DeskType.timestamp)
                .foregroundStyle(DeskTheme.textSecondary)
            if previous.title != currentTitle {
                diffLine(previous.title, tone: DeskTheme.danger, prefix: "−")
                diffLine(currentTitle, tone: DeskTheme.success, prefix: "+")
            } else {
                Text("لم يتغير")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            }
        }
    }

    private var comparisonBody: some View {
        let old = PublisherReviewHTMLParser.plainText(previous.content).split(separator: "\n", omittingEmptySubsequences: true).map(String.init)
        let current = PublisherReviewHTMLParser.plainText(currentContent).split(separator: "\n", omittingEmptySubsequences: true).map(String.init)
        let count = max(old.count, current.count)
        return VStack(alignment: .leading, spacing: 5) {
            Text("المتن")
                .deskText(DeskType.timestamp)
                .foregroundStyle(DeskTheme.textSecondary)
            if count == 0 || (old == current) {
                Text("لم يتغير")
                    .deskText(DeskType.meta)
                    .foregroundStyle(DeskTheme.textSecondary)
            } else {
                ForEach(0..<count, id: \.self) { index in
                    let oldValue = index < old.count ? old[index] : nil
                    let newValue = index < current.count ? current[index] : nil
                    if oldValue != newValue {
                        if let oldValue { diffLine(oldValue, tone: DeskTheme.danger, prefix: "−") }
                        if let newValue { diffLine(newValue, tone: DeskTheme.success, prefix: "+") }
                    }
                }
            }
        }
    }

    private func diffLine(_ value: String, tone: Color, prefix: String) -> some View {
        HStack(alignment: .top, spacing: 6) {
            Text(prefix).fontWeight(.bold).foregroundStyle(tone)
            Text(value)
                .deskText(DeskType.meta)
                .foregroundStyle(DeskTheme.textPrimary)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 5)
        .background(tone.opacity(0.08), in: RoundedRectangle(cornerRadius: 8, style: .continuous))
    }
}
