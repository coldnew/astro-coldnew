import SwiftUI
import WebKit

/// The existing web app in a WKWebView; native features come in through Bridge.
struct WebShell: UIViewRepresentable {
  let shell: Shell

  func makeCoordinator() -> Coordinator { Coordinator(shell: shell) }

  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    // With WKAppBoundDomains in Info.plist, this lets the service worker run (offline).
    config.limitsNavigationsToAppBoundDomains = true
    config.websiteDataStore = .default()
    config.allowsInlineMediaPlayback = true
    config.userContentController.addScriptMessageHandler(
      context.coordinator.bridge, contentWorld: .page, name: "native")
    let view = AppWebView(frame: .zero, configuration: config)
    view.navigationDelegate = context.coordinator
    view.uiDelegate = context.coordinator
    // The page lays itself out around the notch and home bar, as the PWA does.
    view.scrollView.contentInsetAdjustmentBehavior = .never
    view.isInspectable = true
    shell.webView = view
    view.load(URLRequest(url: shell.startURL))
    return view
  }

  func updateUIView(_ view: WKWebView, context: Context) {}
}

final class AppWebView: WKWebView, WKWebViewProxy {
  func reload(or url: URL) {
    if self.url == nil { load(URLRequest(url: url)) } else { reload() }
  }

  func go(to url: URL) { load(URLRequest(url: url)) }
}

final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
  let bridge = Bridge()
  let shell: Shell

  init(shell: Shell) { self.shell = shell }

  // Other sites open in Safari: the web view only goes to our server.
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    if action.targetFrame?.isMainFrame != false, let url = action.request.url,
      ["http", "https"].contains(url.scheme), url.host != Server.origin.host
    {
      UIApplication.shared.open(url)
      decisionHandler(.cancel)
      return
    }
    decisionHandler(.allow)
  }

  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for action: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    if let url = action.request.url { UIApplication.shared.open(url) }
    return nil
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    shell.problem = nil
  }

  // Only reached when neither the server nor the offline copy answered.
  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) {
    if (error as NSError).code == NSURLErrorCancelled { return }
    shell.problem = error.localizedDescription
  }

  // iOS ended the page's process (memory pressure): load it again.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    webView.reload()
  }
}
