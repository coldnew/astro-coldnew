import UIKit

/// Uploads the photos the page hands over. iOS gives the app a little time
/// to finish them after it leaves the screen; the page keeps each photo in its
/// queue until `finished()` names it, so an unfinished one is handed over again.
// shortcut: no background URLSession (it failed to start on Carryseed), long uploads stop ~30 s after the app leaves; add one once it works there.
@MainActor
final class Uploads {
  static let shared = Uploads()
  private var running: Set<String> = []
  private var done: [String] = []

  func upload(key: String, path: String, data: Data) throws {
    guard !running.contains(key) else { return }
    guard let url = URL(string: path, relativeTo: Server.origin) else { throw URLError(.badURL) }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    running.insert(key)
    let extraTime = UIApplication.shared.beginBackgroundTask(withName: "upload")
    Task {
      defer {
        running.remove(key)
        UIApplication.shared.endBackgroundTask(extraTime)
      }
      guard let (_, response) = try? await URLSession.shared.upload(for: request, from: data),
        let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode)
      else { return }
      done.append(key)
      // The page drops a photo from its queue only when it asks again.
      Shell.shared.webView?.announce("app-uploaded")
    }
  }

  /// Keys of the photos the server has accepted since the last call.
  func finished() -> [String] {
    defer { done = [] }
    return done
  }
}
