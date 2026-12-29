import SwiftUI

enum Server {
  static let origin = URL(string: "https://coldnew.duckdns.org")!
}

@main
struct NotesApp: App {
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

  var startURL: URL { Server.origin.appendingPathComponent("diary") }

  func retry() {
    problem = nil
    webView?.reload(or: startURL)
  }
}

/// The part of the web view Shell needs, so Shell does not hold WebKit types.
@MainActor
protocol WKWebViewProxy: AnyObject {
  func reload(or url: URL)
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
