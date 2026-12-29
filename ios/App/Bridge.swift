import WebKit

/// Messages from the page: `await window.webkit.messageHandlers.native.postMessage({ type })`.
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    // Only our own server's top page may ask for native features.
    guard message.frameInfo.isMainFrame,
      message.frameInfo.securityOrigin.host == Server.origin.host,
      let body = message.body as? [String: Any], let type = body["type"] as? String
    else {
      replyHandler(nil, "refused")
      return
    }
    switch type {
    case "ping":
      replyHandler(
        [
          "app": "ios",
          "version": Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "",
        ], nil)
    default:
      replyHandler(nil, "unknown message \(type)")
    }
  }
}
