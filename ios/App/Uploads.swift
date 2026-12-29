import UIKit

/// Uploads the photos the page hands over. iOS gives the app a little time
/// to finish them after it leaves the screen; the page keeps each photo in its
/// queue until `finished()` names it, so an unfinished one is handed over again.
// shortcut: no background URLSession (unreachable on the virtual iPhone, so untested), long uploads stop ~30 s after the app leaves; add one once a real iPhone can test it.
@MainActor
final class Uploads {
  static let shared = Uploads()
  private var running: Set<String> = []
  private var done: [String] = []

  func upload(key: String, path: String, data: Data, cookies: [HTTPCookie]) throws {
    guard !running.contains(key) else { return }
    guard let url = URL(string: path, relativeTo: Server.origin) else { throw URLError(.badURL) }
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    for (name, value) in HTTPCookie.requestHeaderFields(with: cookies) {
      request.setValue(value, forHTTPHeaderField: name)
    }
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
    }
  }

  /// Keys of the photos the server has accepted since the last call.
  func finished() -> [String] {
    defer { done = [] }
    return done
  }
}
