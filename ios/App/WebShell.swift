import SwiftUI
import WebKit

/// The existing web app in a WKWebView; native features come in through Bridge.
struct WebShell: UIViewRepresentable {
  let start: URL
  /// Spike only: what the last page check found, shown over the page.
  var onProbe: (String) -> Void = { _ in }

  func makeCoordinator() -> Coordinator { Coordinator(onProbe: onProbe) }

  func makeUIView(context: Context) -> WKWebView {
    let config = WKWebViewConfiguration()
    config.limitsNavigationsToAppBoundDomains = true
    config.websiteDataStore = .default()
    config.allowsInlineMediaPlayback = true
    config.userContentController.addScriptMessageHandler(
      context.coordinator.bridge, contentWorld: .page, name: "native")
    let view = WKWebView(frame: .zero, configuration: config)
    view.navigationDelegate = context.coordinator
    view.uiDelegate = context.coordinator
    // The page lays itself out around the notch and home bar, as the PWA does.
    view.scrollView.contentInsetAdjustmentBehavior = .never
    view.isInspectable = true
    view.load(URLRequest(url: start))
    return view
  }

  func updateUIView(_ view: WKWebView, context: Context) {}
}

final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
  let bridge = Bridge()
  let onProbe: (String) -> Void

  init(onProbe: @escaping (String) -> Void) { self.onProbe = onProbe }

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
    // Spike check: is the service worker running, and does the bridge answer?
    webView.callAsyncJavaScript(
      """
      const sw = 'serviceWorker' in navigator;
      // The web app registers its worker after it starts: wait for it, else try once here.
      let reg = sw ? await Promise.race([navigator.serviceWorker.ready,
        new Promise((done) => setTimeout(() => done(null), 8000))]) : null;
      let error = null;
      if (sw && !reg)
        reg = await navigator.serviceWorker.register('/notes-sw.js', { scope: '/' })
          .catch((reason) => { error = String(reason); return null; });
      let bridge = null;
      try { bridge = await window.webkit.messageHandlers.native.postMessage({ type: 'ping' }); }
      catch (error) { bridge = String(error); }
      return JSON.stringify({ url: location.href, online: navigator.onLine, sw, registered: !!reg,
        controlled: !!(sw && navigator.serviceWorker.controller), caches: 'caches' in window,
        error, bridge });
      """, arguments: [:], in: nil, in: .page
    ) { [onProbe] result in
      let text: String
      switch result {
      case .success(let value): text = value as? String ?? String(describing: value)
      case .failure(let error): text = "probe failed: \(error.localizedDescription)"
      }
      NSLog("NotesProbe %@", text)
      onProbe(text)
    }
  }

  func webView(
    _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
    withError error: Error
  ) {
    NSLog("NotesProbe load failed: %@", error.localizedDescription)
    onProbe("load failed: \(error.localizedDescription)")
  }
}
