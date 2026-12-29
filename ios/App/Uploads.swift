import UIKit

/// Uploads the photos the page hands over through a background session, so
/// iOS finishes them after the app leaves the screen or is closed. The page
/// keeps each photo in its queue until `finished()` names it, so an unfinished
/// one is handed over again.
// shortcut: after iOS relaunches the app, a photo still uploading can be handed over and sent twice; the server keeps one copy per content hash.
@MainActor
final class Uploads: NSObject, URLSessionDataDelegate {
  static let shared = Uploads()
  /// Set by the app delegate when iOS wakes the app for finished uploads.
  var wakeDone: (() -> Void)?
  private var running: Set<String> = []
  private var done: [String] = []
  private static let folder = FileManager.default.temporaryDirectory.appending(path: "uploads")

  private lazy var session: URLSession = {
    let config = URLSessionConfiguration.background(withIdentifier: "io.github.coldnew.notes.uploads")
    config.sessionSendsLaunchEvents = true
    return URLSession(configuration: config, delegate: self, delegateQueue: .main)
  }()

  func upload(key: String, path: String, data: Data) throws {
    guard !running.contains(key) else { return }
    guard let url = URL(string: path, relativeTo: Server.origin) else { throw URLError(.badURL) }
    // A background upload reads its body from a file.
    try FileManager.default.createDirectory(at: Self.folder, withIntermediateDirectories: true)
    let file = Self.file(for: key)
    try data.write(to: file)
    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    let task = session.uploadTask(with: request, fromFile: file)
    task.taskDescription = key
    running.insert(key)
    task.resume()
  }

  /// Keys of the photos the server has accepted since the last call.
  func finished() -> [String] {
    defer { done = [] }
    return done
  }

  /// The key is the photo's link, which ends in its content hash.
  private static func file(for key: String) -> URL {
    folder.appending(path: (key as NSString).lastPathComponent)
  }

  /// Reconnects to the background session so its finished uploads are delivered.
  func reconnect() { _ = session }

  nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    MainActor.assumeIsolated {
      guard let key = task.taskDescription else { return }
      running.remove(key)
      try? FileManager.default.removeItem(at: Self.file(for: key))
      guard error == nil, let http = task.response as? HTTPURLResponse,
        (200..<300).contains(http.statusCode)
      else { return }
      done.append(key)
      // The page drops a photo from its queue only when it asks again.
      Shell.shared.webView?.announce("app-uploaded")
    }
  }

  nonisolated func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    MainActor.assumeIsolated {
      wakeDone?()
      wakeDone = nil
    }
  }
}
