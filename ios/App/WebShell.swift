import SwiftUI
import WebKit

/// The existing web app in a WKWebView; native features come in through Bridge.
struct WebShell: UIViewRepresentable {
  let shell: Shell

  func makeCoordinator() -> Coordinator { Coordinator(shell: shell) }

  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.setURLSchemeHandler(LocalWeb(), forURLScheme: LocalWeb.scheme)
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
    // A long-pressed link shows no Safari preview. The edge swipe back is the
    // page's own (ios-gestures.ts), which opens the pages list like Notes.
    view.allowsLinkPreview = false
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

  func announce(_ event: String) {
    evaluateJavaScript("dispatchEvent(new Event('\(event)'))")
  }
}

final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
  let bridge = Bridge()
  let shell: Shell

  init(shell: Shell) { self.shell = shell }

  // Other sites open in Safari: the web view only shows the app's own pages.
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    if action.targetFrame?.isMainFrame != false, let url = action.request.url,
      ["http", "https"].contains(url.scheme)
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

  // alert / confirm / prompt as native alerts. Without these WebKit answers
  // every confirm() with "cancel", so deletes and leaving a draft did nothing.
  func webView(
    _ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void
  ) {
    let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
    alert.addAction(UIAlertAction(title: "好", style: .default) { _ in completionHandler() })
    present(alert, from: webView, otherwise: completionHandler)
  }

  func webView(
    _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
    initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void
  ) {
    let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
    alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(false) })
    alert.addAction(UIAlertAction(title: "確定", style: .default) { _ in completionHandler(true) })
    present(alert, from: webView) { completionHandler(false) }
  }

  func webView(
    _ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
    defaultText: String?, initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping (String?) -> Void
  ) {
    let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
    alert.addTextField { $0.text = defaultText }
    alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(nil) })
    alert.addAction(
      UIAlertAction(title: "確定", style: .default) { _ in
        completionHandler(alert.textFields?.first?.text ?? "")
      })
    present(alert, from: webView) { completionHandler(nil) }
  }

  /// Shows the alert over whatever is on screen; `otherwise` answers when nothing can host it.
  private func present(
    _ alert: UIAlertController, from view: UIView, otherwise: @escaping () -> Void
  ) {
    var top = view.window?.rootViewController
    while let next = top?.presentedViewController { top = next }
    guard let top else { return otherwise() }
    top.present(alert, animated: true)
  }

  // iOS ended the page's process (memory pressure): load it again.
  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    webView.reload()
  }
}
