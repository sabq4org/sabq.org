import SwiftUI
import WebKit
import UIKit
import Combine

// MARK: - HTML editor controller
//
// Bridges SwiftUI ↔ a `contenteditable` WKWebView. The toolbar runs
// `document.execCommand` formatting through `exec`/`formatBlock`, and the
// editor screen pulls the final HTML on save via `currentHTML()`. The article
// body is TipTap HTML on the server, so editing it as HTML preserves the
// existing formatting and lets admins re-format it.
@MainActor
final class SabqHTMLEditorController: ObservableObject {
    /// التنسيقات النشطة عند المؤشر (عريض، H2، قائمة…) لإضاءة أزرار الشريط.
    @Published var active: Set<String> = []

    // Assigned from the representable's (nonisolated) makeUIView on the main
    // thread; `nonisolated(unsafe)` lets that assignment compile while the
    // @MainActor methods below read it safely.
    fileprivate nonisolated(unsafe) weak var webView: WKWebView?

    /// Run a `document.execCommand` (bold, italic, insertUnorderedList, …).
    /// القيمة تُهرَّب عبر JSON (نفس مسار setHTML) — التهريب اليدوي السابق
    /// كان يفوّت الأسطر الجديدة و"</script>" داخل القيمة.
    func exec(_ command: String, value: String? = nil) {
        let js: String
        if let value {
            let json = (try? JSONSerialization.data(withJSONObject: [value]))
                .flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
            js = "document.execCommand('\(command)', false, (\(json))[0]);"
        } else {
            js = "document.execCommand('\(command)', false, null);"
        }
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    /// Wrap the current block in a tag, e.g. "H2", "H3", "BLOCKQUOTE", "P".
    func formatBlock(_ tag: String) {
        exec("formatBlock", value: "<\(tag.lowercased())>")
    }

    /// تراجع / إعادة / مسح التنسيق / فاصل — أوامر بلا قيمة.
    func undo() { exec("undo") }
    func redo() { exec("redo") }

    /// إدراج رابط على النص المحدد (أو النص نفسه إن لم يُحدَّد شيء).
    func insertLink(_ url: String) {
        let json = (try? JSONSerialization.data(withJSONObject: [url]))
            .flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
        let js = """
        (function(){var u=(\(json))[0];var s=window.getSelection();
        if(s&&s.toString().length){document.execCommand('createLink',false,u);}
        else{document.execCommand('insertHTML',false,'<a href="'+u.replace(/"/g,'&quot;')+'">'+u.replace(/</g,'&lt;')+'</a>');}
        window.sabqNotify&&window.sabqNotify();})();
        """
        webView?.evaluateJavaScript(js, completionHandler: nil)
    }

    /// Insert an image at the caret.
    func insertImage(_ url: String) {
        exec("insertImage", value: url)
    }

    /// Replace the editor's content (used after AI rewrite / proofread apply).
    func setHTML(_ html: String) {
        let json = (try? JSONSerialization.data(withJSONObject: [html]))
            .flatMap { String(data: $0, encoding: .utf8) } ?? "[\"\"]"
        // json is a 1-element JSON array; take [0] to get a safely-escaped string literal.
        webView?.evaluateJavaScript("document.getElementById('sabq-editor').innerHTML = (\(json))[0]; window.sabqNotify && window.sabqNotify();", completionHandler: nil)
    }

    /// Pull the latest HTML out of the editable body.
    func currentHTML() async -> String {
        await withCheckedContinuation { continuation in
            guard let webView else { continuation.resume(returning: ""); return }
            webView.evaluateJavaScript("document.getElementById('sabq-editor').innerHTML") { result, _ in
                continuation.resume(returning: (result as? String) ?? "")
            }
        }
    }
}

// MARK: - HTML editor view

/// `contenteditable` rich-text surface. Loads `initialHTML`, reports live
/// changes through `onChange`, and exposes formatting via `controller`.
struct SabqHTMLEditor: UIViewRepresentable {
    let initialHTML: String
    let controller: SabqHTMLEditorController
    /// نص فارغ الحقل.
    var placeholder: String = "اكتب نص الخبر هنا…"
    var onChange: (String) -> Void = { _ in }

    func makeCoordinator() -> Coordinator {
        Coordinator(onChange: onChange, initialHTML: initialHTML, controller: controller)
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.userContentController.add(context.coordinator, name: "htmlChanged")
        config.userContentController.add(context.coordinator, name: "formatState")
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.keyboardDismissMode = .interactive
        webView.navigationDelegate = context.coordinator
        controller.webView = webView
        // المستند يُحمَّل فارغًا والجسم يُحقن بعد التحميل عبر setHTML
        // (innerHTML بمسار JSON-escaping): إدراج innerHTML لا يشغّل وسوم
        // <script> بخلاف الحقن في القالب وقت التحليل — يقطع XSS المخزَّن
        // المباشر من محتوى مقال دُسّ فيه سكربت (يبقى خطر onerror/onload
        // في السمات؛ التعقيم الكامل مسؤولية الخادم).
        webView.loadHTMLString(Self.document(placeholder: placeholder), baseURL: nil)
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "htmlChanged")
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "formatState")
    }

    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        let onChange: (String) -> Void
        let initialHTML: String
        weak var controller: SabqHTMLEditorController?

        init(onChange: @escaping (String) -> Void,
             initialHTML: String,
             controller: SabqHTMLEditorController) {
            self.onChange = onChange
            self.initialHTML = initialHTML
            self.controller = controller
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            controller?.setHTML(initialHTML)
        }

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            if message.name == "htmlChanged", let html = message.body as? String {
                onChange(html)
            } else if message.name == "formatState", let list = message.body as? [String] {
                let set = Set(list)
                let editor = self.controller
                Task { @MainActor [weak editor] in
                    if editor?.active != set { editor?.active = set }
                }
            }
        }
    }

    /// The editable HTML document — RTL, Arabic system font, light/dark aware.
    /// يُبنى فارغًا دائمًا؛ الجسم يصل لاحقًا عبر setHTML (انظر makeUIView).
    private static func document(placeholder: String) -> String {
        let ph = placeholder.replacingOccurrences(of: "\\", with: "").replacingOccurrences(of: "\"", with: "")
        return """
        <!doctype html>
        <html dir="rtl" lang="ar">
        <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
        <style>
          /* ألوان رموز SabqTheme (textPrimary/Secondary/Tertiary، primary، outline). */
          :root {
            color-scheme: light dark;
            --ink: #0F1B27; --ink2: #4A5866; --ink3: #5E6B78;
            --link: #0A5F94; --rule: #D3DAE0;
          }
          @media (prefers-color-scheme: dark) {
            :root { --ink: #EEF3F7; --ink2: #A3B1BF; --ink3: #8B9AA9; --link: #66C7FF; --rule: #34414F; }
          }
          html, body { margin: 0; padding: 0; background: transparent; }
          #sabq-editor {
            font-family: -apple-system, "SF Arabic", system-ui, sans-serif;
            font-size: 17px; line-height: 1.9;
            padding: 16px; min-height: 280px;
            direction: rtl; text-align: right;
            outline: none; -webkit-user-select: text;
            color: var(--ink);
          }
          #sabq-editor h2 { font-size: 22px; font-weight: 700; margin: 0.6em 0 0.3em; }
          #sabq-editor h3 { font-size: 20px; font-weight: 700; margin: 0.6em 0 0.3em; }
          #sabq-editor p { margin: 0 0 0.9em; }
          #sabq-editor ul, #sabq-editor ol { padding-inline-start: 24px; }
          #sabq-editor blockquote {
            border-inline-start: 3px solid var(--rule); margin: 0.6em 0;
            padding-inline-start: 12px; color: var(--ink2);
          }
          #sabq-editor img { max-width: 100%; height: auto; border-radius: 12px; }
          #sabq-editor a { color: var(--link); }
          #sabq-editor ol { list-style: decimal; }
          #sabq-editor hr { border: 0; border-top: 1px solid var(--rule); margin: 1em 0; }
          #sabq-editor:empty:before {
            content: "\(ph)"; color: var(--ink3);
          }
        </style>
        </head>
        <body>
        <div id="sabq-editor" contenteditable="true"></div>
        <script>
          var ed = document.getElementById('sabq-editor');
          try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) {}
          function notify() {
            try { window.webkit.messageHandlers.htmlChanged.postMessage(ed.innerHTML); } catch (e) {}
          }
          window.sabqNotify = notify;
          function state() {
            var on = [];
            ['bold','italic','underline','strikeThrough','insertUnorderedList','insertOrderedList','justifyCenter','justifyFull'].forEach(function (c) {
              try { if (document.queryCommandState(c)) on.push(c); } catch (e) {}
            });
            try { var b = String(document.queryCommandValue('formatBlock') || '').toLowerCase(); if (b) on.push('block:' + b); } catch (e) {}
            var n = window.getSelection() && window.getSelection().anchorNode;
            while (n && n !== ed) { if (n.nodeName === 'A') { on.push('link'); break; } n = n.parentNode; }
            try { window.webkit.messageHandlers.formatState.postMessage(on); } catch (e) {}
          }
          ed.addEventListener('input', function () { notify(); state(); });
          ed.addEventListener('blur', notify);
          document.addEventListener('selectionchange', state);
          // اللصق من Word/المواقع: نص نظيف بفقرات، بلا ألوان وخطوط غريبة.
          ed.addEventListener('paste', function (e) {
            var t = (e.clipboardData || window.clipboardData).getData('text/plain');
            if (!t) return;
            e.preventDefault();
            var esc = function (s) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); };
            var parts = t.split(/\\n\\s*\\n|\\r\\n\\s*\\r\\n/).map(function (p) { return p.trim(); }).filter(Boolean);
            var html = parts.length > 1 ? parts.map(function (p) { return '<p>' + esc(p).replace(/\\n/g, '<br>') + '</p>'; }).join('') : esc(t).replace(/\\n/g, '<br>');
            document.execCommand('insertHTML', false, html);
            notify();
          });
        </script>
        </body>
        </html>
        """
    }
}
