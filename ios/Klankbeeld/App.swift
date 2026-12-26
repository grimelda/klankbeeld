import SwiftUI
import WebKit

/// Shows the Klankbeeld web page, which is packed inside the app, and gives it the microphone and files.
@main
struct KlankbeeldApp: App {
    @StateObject private var shell = Shell()

    var body: some Scene {
        WindowGroup {
            Page(web: shell.web).ignoresSafeArea().background(Color("Night").ignoresSafeArea()).preferredColorScheme(.dark)
        }
    }
}

struct Page: UIViewRepresentable {
    let web: WKWebView

    func makeUIView(context: Context) -> WKWebView { web }
    func updateUIView(_ web: WKWebView, context: Context) {}
}

/// Answers what the page asks for as it would in Safari. The page itself does not know that it is in an app.
@MainActor
final class Shell: NSObject, ObservableObject, WKURLSchemeHandler, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    // The page has a scheme of its own, which WebKit trusts with the microphone as it does https.
    private static let home = URL(string: "klankbeeld://app/index.html")!
    private static let types = [
        "html": "text/html", "js": "text/javascript", "css": "text/css", "svg": "image/svg+xml", "png": "image/png",
        "wasm": "application/wasm", "webmanifest": "application/manifest+json"
    ]

    private(set) var web: WKWebView!

    override init() {
        super.init()
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(self, forURLScheme: Self.home.scheme!)
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = []
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = UIColor(named: "Night")
        web.scrollView.contentInsetAdjustmentBehavior = .never // the page keeps clear of the notch itself
        web.scrollView.bounces = false
        web.load(URLRequest(url: Self.home))
    }

    // MARK: The files of the page

    func webView(_ webView: WKWebView, start task: any WKURLSchemeTask) {
        let url = task.request.url!, file = Bundle.main.resourceURL!.appendingPathComponent("web" + url.path)
        let data = try? Data(contentsOf: file)
        let head = ["Content-Type": Self.types[file.pathExtension] ?? "application/octet-stream", "Content-Length": "\(data?.count ?? 0)"]
        task.didReceive(HTTPURLResponse(url: url, statusCode: data == nil ? 404 : 200, httpVersion: "HTTP/1.1", headerFields: head)!)
        task.didReceive(data ?? Data())
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: any WKURLSchemeTask) {}

    // MARK: The microphone. iOS itself asks the person once.

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo,
                 type: WKMediaCaptureType, decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void) {
        decisionHandler(type == .microphone ? .grant : .deny)
    }

    // MARK: Links and saved files

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { decisionHandler(.download); return }
        guard let url = action.request.url, url.scheme != Self.home.scheme else { decisionHandler(.allow); return }
        UIApplication.shared.open(url) // links go to the browser
        decisionHandler(.cancel)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }

    /// Everything saved is in the Files app, under On My iPhone, Klankbeeld.
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename name: String,
                  completionHandler: @escaping @MainActor (URL?) -> Void) {
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0], whole = name as NSString
        var file = folder.appendingPathComponent(name), n = 2
        while FileManager.default.fileExists(atPath: file.path) {
            file = folder.appendingPathComponent("\(whole.deletingPathExtension) \(n).\(whole.pathExtension)")
            n += 1
        }
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) { tell(NSLocalizedString("Saved in Files, On My iPhone, Klankbeeld", comment: "")) }

    func download(_ download: WKDownload, didFailWithError error: any Error, resumeData: Data?) { tell(error.localizedDescription) }

    private func tell(_ text: String) {
        let note = UIAlertController(title: nil, message: text, preferredStyle: .alert)
        web.window?.rootViewController?.present(note, animated: true) {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.6) { note.dismiss(animated: true) }
        }
    }

    // MARK: When things go wrong

    /// iOS may stop the page to free memory while the app is in the background.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.load(URLRequest(url: Self.home)) }

    #if DEBUG
    /// The build runs ios/check.js in the page this way.
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard let check = ProcessInfo.processInfo.environment["CHECK"] else { return }
        Task {
            do { print("CHECK", try await webView.callAsyncJavaScript(check, contentWorld: .page) ?? "nothing") } catch { print("CHECK failed", error) }
            fflush(stdout)
        }
    }
    #endif
}
