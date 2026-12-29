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
    case "hasKey":
      replyHandler(AppKey.exists ? "saved" : AppKey.available ? "none" : "unavailable", nil)
    case "saveKey":
      guard let key = body["key"] as? String else { return replyHandler(nil, "no key") }
      replyHandler(AppKey.save(key), nil)
    case "unlock":
      Task { @MainActor in
        if let key = await AppKey.unlock() { replyHandler(key, nil) } else {
          replyHandler(nil, "已取消 Face ID")
        }
      }
    case "forgetKey":
      AppKey.forget()
      replyHandler(true, nil)
    default:
      replyHandler(nil, "unknown message \(type)")
    }
  }
}
