import CryptoKit
import UniformTypeIdentifiers
import WebKit

/// The web app's UI files come from inside the app (`app://notes/…`), so it
/// opens with no network. Every other request (`/api`, `/login`, attachments)
/// is passed on to the server, streamed, so live events keep arriving.
final class LocalWeb: NSObject, WKURLSchemeHandler, URLSessionDataDelegate {
  static let scheme = "app"
  static let origin = URL(string: "app://notes")!
  /// The paths the server answers with notes/index.html (asset-routes.mjs).
  static let pages: Set<String> = [
    "/", "/app", "/notes", "/note", "/finance", "/diary", "/journal", "/companion", "/cms",
  ]
  static var folder: URL { UIFiles.folder }

  private lazy var session = URLSession(
    configuration: .default, delegate: self, delegateQueue: .main)
  // Main thread only: WebKit and the session delegate both call in on it.
  private var forwarded: [Int: WKURLSchemeTask] = [:]
  private var tasks: [ObjectIdentifier: URLSessionTask] = [:]
  private var keeping: [Int: (path: String, data: Data)] = [:]
  // WebKit hands an app:// response to fetch() only when it is complete, so a
  // streamed reply is also passed to the page line by line as `app-stream`.
  private var relays: [Int: (id: String, view: WKWebView, data: Data)] = [:]

  func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
    guard let url = task.request.url else { return }
    if url.path == "/native/file-chunk" {
      keepChunk(task, url: url)
    } else if let file = Self.file(for: url.path) {
      serve(file, to: task, url: url)
    } else if let photo = Self.photoPath(task.request), let file = Self.keptPhoto(photo) {
      serve(file, to: task, url: url, type: Self.type(of: photo))
      // Shown at once, refreshed for next time; a queued photo is not on the server yet.
      if !photo.hasPrefix("_offline/") { refresh(photo, url: url) }
    } else {
      forward(task, url: url, view: webView)
    }
  }

  func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {
    guard let running = tasks.removeValue(forKey: ObjectIdentifier(task)) else { return }
    forwarded[running.taskIdentifier] = nil
    running.cancel()
  }

  /// A UI file inside `folder`, or nil when the server should answer.
  static func file(for path: String) -> URL? {
    let page = path.count > 1 && path.hasSuffix("/") ? String(path.dropLast()) : path
    let relative = pages.contains(page) ? "notes/index.html" : String(path.dropFirst())
    // No service worker: the app keeps the UI itself.
    guard !relative.isEmpty, relative != "notes-sw.js" else { return nil }
    let root = folder.standardizedFileURL.path + "/"
    let file = folder.appendingPathComponent(relative).standardizedFileURL
    guard file.path.hasPrefix(root),
      (try? file.resourceValues(forKeys: [.isRegularFileKey]))?.isRegularFile == true
    else { return nil }
    return file
  }

  static func type(of path: String) -> String {
    let ext = (path as NSString).pathExtension
    return ext == "webmanifest"
      ? "application/manifest+json"
      : UTType(filenameExtension: ext)?.preferredMIMEType ?? "application/octet-stream"
  }

  /// The page copies a large file here in ArrayBuffer chunks; the App then
  /// uploads it in the background. Not forwarded to the server.
  private func keepChunk(_ task: WKURLSchemeTask, url: URL) {
    let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems
    let id = items?.first(where: { $0.name == "id" })?.value ?? ""
    let offset = Int(items?.first(where: { $0.name == "offset" })?.value ?? "") ?? -1
    var data = task.request.httpBody ?? Data()
    if data.isEmpty, let stream = task.request.httpBodyStream {
      data = Data(reading: stream)
    }
    Task { @MainActor in
      do {
        try FileUploads.shared.addChunk(id: id, offset: offset, data: data)
        task.didReceive(
          HTTPURLResponse(
            url: url, statusCode: 200, httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": "application/json"])!)
        task.didReceive(Data(#"{"ok":true}"#.utf8))
        task.didFinish()
      } catch {
        task.didReceive(
          HTTPURLResponse(
            url: url, statusCode: 400, httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": "application/json"])!)
        task.didReceive(Data(#"{"error":"chunk"}"#.utf8))
        task.didFinish()
      }
    }
  }

  private func serve(_ file: URL, to task: WKURLSchemeTask, url: URL, type: String? = nil) {
    guard let data = try? Data(contentsOf: file) else {
      return task.didFailWithError(URLError(.fileDoesNotExist))
    }
    let type = type ?? Self.type(of: file.path)
    task.didReceive(
      HTTPURLResponse(
        url: url, statusCode: 200, httpVersion: "HTTP/1.1",
        headerFields: ["Content-Type": type, "Cache-Control": "no-cache"])!)
    task.didReceive(data)
    task.didFinish()
  }

  private func forward(_ task: WKURLSchemeTask, url: URL, view: WKWebView) {
    var request = task.request
    request.url = Self.server(url)
    // As app://notes the page is another site, and URLSession leaves out the SameSite session cookie.
    request.mainDocumentURL = Server.origin
    if request.httpBody == nil, let stream = task.request.httpBodyStream {
      request.httpBodyStream = nil
      request.httpBody = Data(reading: stream)
    }
    // The page's own origin means nothing to the server.
    request.setValue(nil, forHTTPHeaderField: "Origin")
    let running = session.dataTask(with: request)
    forwarded[running.taskIdentifier] = task
    if let photo = Self.photoPath(task.request) { keeping[running.taskIdentifier] = (photo, Data()) }
    if let id = task.request.value(forHTTPHeaderField: "X-Stream-Relay") {
      relays[running.taskIdentifier] = (id, view, Data())
    }
    tasks[ObjectIdentifier(task)] = running
    running.resume()
  }

  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void
  ) {
    guard let task = forwarded[dataTask.taskIdentifier], let http = response as? HTTPURLResponse,
      let page = task.request.url
    else { return completionHandler(.cancel) }
    var headers = http.allHeaderFields as? [String: String] ?? [:]
    headers["Set-Cookie"] = nil  // kept by URLSession's cookie storage
    if http.statusCode != 200 || !(http.mimeType ?? "").hasPrefix("image/") {
      keeping[dataTask.taskIdentifier] = nil
    }
    task.didReceive(
      HTTPURLResponse(
        url: page, statusCode: http.statusCode, httpVersion: "HTTP/1.1", headerFields: headers)!)
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    forwarded[dataTask.taskIdentifier]?.didReceive(data)
    keeping[dataTask.taskIdentifier]?.data.append(data)
    relay(dataTask.taskIdentifier, data)
  }

  /// Complete lines only, so no character is cut in half.
  private func relay(_ task: Int, _ data: Data) {
    guard var relay = relays[task] else { return }
    relay.data.append(data)
    guard let end = relay.data.lastIndex(of: 0x0A) else {
      relays[task] = relay
      return
    }
    let lines = String(decoding: relay.data[...end], as: UTF8.self)
    relay.data = Data(relay.data[relay.data.index(after: end)...])
    relays[task] = relay
    guard
      let json = try? JSONSerialization.data(withJSONObject: ["id": relay.id, "text": lines]),
      let detail = String(data: json, encoding: .utf8)
    else { return }
    relay.view.evaluateJavaScript("dispatchEvent(new CustomEvent('app-stream',{detail:\(detail)}))")
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?)
  {
    let kept = keeping.removeValue(forKey: task.taskIdentifier)
    relays[task.taskIdentifier] = nil
    guard let page = forwarded.removeValue(forKey: task.taskIdentifier) else { return }
    tasks[ObjectIdentifier(page)] = nil
    if let error { return page.didFailWithError(error) }
    if let kept { Self.keepPhoto(kept.path, kept.data) }
    page.didFinish()
  }

  // Photos stay on the phone, so they show at once and with no network (what
  // the service worker did for the PWA).
  // shortcut: no size limit, iOS empties Caches when the phone runs low; add one if it grows too big.
  static let photos = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
    .appendingPathComponent("photos", isDirectory: true)

  /// The workspace path of a photo the page asks for, or nil for anything else.
  static func photoPath(_ request: URLRequest) -> String? {
    guard request.httpMethod ?? "GET" == "GET", request.value(forHTTPHeaderField: "Range") == nil,
      let url = request.url, url.path == "/api/workspace/assets",
      let path = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?
        .first(where: { $0.name == "path" })?.value,
      ["jpg", "jpeg", "png", "webp", "gif", "heic", "avif"]
        .contains((path as NSString).pathExtension.lowercased())
    else { return nil }
    return path
  }

  private static func photoFile(_ path: String) -> URL {
    photos.appendingPathComponent(
      SHA256.hash(data: Data(path.utf8)).map { String(format: "%02x", $0) }.joined())
  }

  static func keptPhoto(_ path: String) -> URL? {
    let file = photoFile(path)
    return FileManager.default.fileExists(atPath: file.path) ? file : nil
  }

  static func keepPhoto(_ path: String, _ data: Data) {
    guard !data.isEmpty else { return }
    try? FileManager.default.createDirectory(at: photos, withIntermediateDirectories: true)
    try? data.write(to: photoFile(path), options: .atomic)
  }

  /// The same path and query on the server.
  static func server(_ url: URL) -> URL? {
    var parts = URLComponents(url: url, resolvingAgainstBaseURL: false)
    parts?.scheme = Server.origin.scheme
    parts?.host = Server.origin.host
    parts?.port = Server.origin.port
    return parts?.url
  }

  private func refresh(_ photo: String, url: URL) {
    guard let server = Self.server(url) else { return }
    URLSession.shared.dataTask(with: server) { data, response, _ in
      guard let data, let http = response as? HTTPURLResponse, http.statusCode == 200,
        (http.mimeType ?? "").hasPrefix("image/")
      else { return }
      Self.keepPhoto(photo, data)
    }.resume()
  }
}

extension Data {
  fileprivate init(reading stream: InputStream) {
    self.init()
    stream.open()
    defer { stream.close() }
    var buffer = [UInt8](repeating: 0, count: 64 * 1024)
    while stream.hasBytesAvailable {
      let count = stream.read(&buffer, maxLength: buffer.count)
      guard count > 0 else { break }
      append(buffer, count: count)
    }
  }
}
