import UIKit
import WebKit

/// Messages from the page: `await window.webkit.messageHandlers.native.postMessage({ type })`.
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage,
    replyHandler: @escaping (Any?, String?) -> Void
  ) {
    // Only the app's own top page may ask for native features.
    guard message.frameInfo.isMainFrame,
      message.frameInfo.securityOrigin.protocol == LocalWeb.scheme,
      message.frameInfo.securityOrigin.host == LocalWeb.origin.host,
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
          "biometry": AppKey.biometryName,
        ], nil)
    case "hasKey":
      replyHandler(AppKey.exists ? "saved" : AppKey.available ? "none" : "unavailable", nil)
    case "saveKey":
      guard let key = body["key"] as? String else { return replyHandler(nil, "no key") }
      replyHandler(AppKey.save(key), nil)
    case "unlock":
      Task { @MainActor in
        if let key = await AppKey.unlock() { replyHandler(key, nil) } else {
          replyHandler(nil, "已取消 \(AppKey.biometryName)")
        }
      }
    case "upload":
      guard let key = body["key"] as? String, let path = body["path"] as? String,
        path.hasPrefix("/api/"), let base64 = body["data"] as? String,
        let data = Data(base64Encoded: base64)
      else { return replyHandler(nil, "bad upload") }
      // The page shows a queued photo from here until the server has it.
      if key.hasPrefix("/blog/_offline/") { LocalWeb.keepPhoto(String(key.dropFirst(6)), data) }
      Task { @MainActor in
        do {
          try Uploads.shared.upload(key: key, path: path, data: data)
          replyHandler(true, nil)
        } catch { replyHandler(nil, error.localizedDescription) }
      }
    case "uploaded":
      Task { @MainActor in replyHandler(Uploads.shared.finished(), nil) }
    case "fileBegin":
      guard let id = body["id"] as? String, let path = body["path"] as? String,
        let size = (body["size"] as? NSNumber)?.intValue
      else { return replyHandler(nil, "bad file") }
      Task { @MainActor in
        do { replyHandler(try FileUploads.shared.begin(id: id, path: path, size: size), nil) }
        catch { replyHandler(nil, error.localizedDescription) }
      }
    case "fileSend":
      guard let id = body["id"] as? String else { return replyHandler(nil, "bad file") }
      Task { @MainActor in
        do { replyHandler(try FileUploads.shared.send(id: id), nil) }
        catch { replyHandler(nil, error.localizedDescription) }
      }
    case "fileStatus":
      guard let id = body["id"] as? String else { return replyHandler(nil, "bad file") }
      Task { @MainActor in
        do { replyHandler(try FileUploads.shared.status(id: id), nil) }
        catch { replyHandler(nil, error.localizedDescription) }
      }
    case "billReminders":
      guard let items = body["items"] as? [[String: Any]] else { return replyHandler(nil, "no items") }
      Task { @MainActor in replyHandler(await Reminders.replace(items), nil) }
    case "voices":
      Task { @MainActor in replyHandler(Voice.list(), nil) }
    case "speak":
      Task { @MainActor in Voice.shared.say(body) { replyHandler($0, nil) } }
    case "speakStop":
      Task { @MainActor in
        Voice.shared.stop()
        replyHandler(true, nil)
      }
    case "haptic":
      Task { @MainActor in
        switch body["kind"] as? String {
        case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
        case "warning": UINotificationFeedbackGenerator().notificationOccurred(.warning)
        case "error": UINotificationFeedbackGenerator().notificationOccurred(.error)
        case "light": UIImpactFeedbackGenerator(style: .light).impactOccurred()
        default: UISelectionFeedbackGenerator().selectionChanged()
        }
        replyHandler(true, nil)
      }
    case "listenStart":
      Task { @MainActor in
        if let problem = await Listener.start() { replyHandler(nil, problem) } else { replyHandler(true, nil) }
      }
    case "listenStop":
      Task { @MainActor in replyHandler(await Listener.stop(), nil) }
    case "checkIn":
      Task { @MainActor in replyHandler(await CheckIn.set(body), nil) }
    case "forgetKey":
      AppKey.forget()
      replyHandler(true, nil)
    default:
      replyHandler(nil, "unknown message \(type)")
    }
  }
}
