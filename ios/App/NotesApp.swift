import SwiftUI
import UserNotifications

enum Server {
  static let origin = URL(string: "https://coldnew.duckdns.org")!
}

@main
struct NotesApp: App {
  @UIApplicationDelegateAdaptor private var delegate: AppDelegate
  @StateObject private var shell = Shell.shared

  var body: some Scene {
    WindowGroup {
      ZStack {
        WebShell(shell: shell).ignoresSafeArea()
        if let problem = shell.problem {
          ProblemView(message: problem) { shell.retry() }
        }
      }
    }
  }
}

/// What the app shows and where it goes; the web view reports into it.
@MainActor
final class Shell: ObservableObject {
  static let shared = Shell()

  /// Shown over the page when the server cannot be reached and nothing is kept offline.
  @Published var problem: String?
  weak var webView: WKWebViewProxy?

  /// The /app launcher, unless the app was opened from a quick action.
  var startURL = LocalWeb.origin.appendingPathComponent("app")

  func retry() {
    problem = nil
    webView?.reload(or: startURL)
  }

  /// A quick action: open that app (path is the shortcut type, e.g. /diary).
  func open(path: String) {
    guard path.hasPrefix("/"), let url = URL(string: LocalWeb.origin.absoluteString + path)
    else { return }
    startURL = url
    problem = nil
    webView?.go(to: startURL)
  }
}

/// SwiftUI has no quick-action hook: a scene delegate receives them.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    MainActor.assumeIsolated {
      Uploads.shared.reconnect()
      FileUploads.shared.reconnect()
    }
    return true
  }

  // Shown even while the app is open.
  func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification
  ) async -> UNNotificationPresentationOptions {
    NSLog("notification shown: %@", notification.request.identifier)
    return [.banner, .sound]
  }

  // A tapped notification that names a page (陪伴's check-in) opens it.
  func userNotificationCenter(
    _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
  ) async {
    guard let path = response.notification.request.content.userInfo["path"] as? String else {
      return
    }
    await MainActor.run { Shell.shared.open(path: path) }
  }

  func application(
    _ application: UIApplication, configurationForConnecting session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let config = UISceneConfiguration(name: nil, sessionRole: session.role)
    config.delegateClass = SceneDelegate.self
    return config
  }

  // iOS woke the app because background uploads finished.
  func application(
    _ application: UIApplication, handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) {
    MainActor.assumeIsolated {
      if identifier == FileUploads.sessionId {
        FileUploads.shared.wakeDone = completionHandler
        FileUploads.shared.reconnect()
      } else {
        Uploads.shared.wakeDone = completionHandler
        Uploads.shared.reconnect()
      }
    }
  }
}

final class SceneDelegate: NSObject, UIWindowSceneDelegate {
  // Cold start: runs before the web view is made, so it only changes the start page.
  func scene(
    _ scene: UIScene, willConnectTo session: UISceneSession,
    options: UIScene.ConnectionOptions
  ) {
    if let item = options.shortcutItem {
      MainActor.assumeIsolated { Shell.shared.open(path: item.type) }
    }
  }

  func sceneDidBecomeActive(_ scene: UIScene) {
    Task { @MainActor in await UIFiles.update() }
  }

  func windowScene(
    _ windowScene: UIWindowScene, performActionFor item: UIApplicationShortcutItem,
    completionHandler: @escaping (Bool) -> Void
  ) {
    MainActor.assumeIsolated { Shell.shared.open(path: item.type) }
    completionHandler(true)
  }
}

/// The part of the web view Shell needs, so Shell does not hold WebKit types.
@MainActor
protocol WKWebViewProxy: AnyObject {
  func reload(or url: URL)
  func go(to url: URL)
  /// Fires a plain event on the page's window.
  func announce(_ event: String)
}

struct ProblemView: View {
  let message: String
  let retry: () -> Void

  var body: some View {
    VStack(spacing: 16) {
      Image(systemName: "wifi.exclamationmark")
        .font(.system(size: 44))
        .foregroundStyle(.secondary)
      Text("連不上筆記伺服器")
        .font(.title3.bold())
      Text("請確認 Tailscale 已連線，再試一次。")
        .foregroundStyle(.secondary)
      Text(message)
        .font(.footnote)
        .foregroundStyle(.tertiary)
        .multilineTextAlignment(.center)
      Button("重試", action: retry)
        .buttonStyle(.borderedProminent)
    }
    .padding(32)
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .background(Color(.systemGroupedBackground))
  }
}
