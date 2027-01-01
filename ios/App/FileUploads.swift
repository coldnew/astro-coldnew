import Foundation

/// Large attachments the page copies here, then this background session
/// sends in 2 MiB chunks. Leaving the app or killing it does not restart
/// from zero: the bytes and the offset stay on disk.
/// shortcut: if iOS kills the page before the copy finishes, the File is
/// gone and the user picks it again; keep a picker copy if that happens often.
@MainActor
final class FileUploads: NSObject, URLSessionDataDelegate {
  static let shared = FileUploads()
  static let sessionId = "io.github.coldnew.notes.files"
  var wakeDone: (() -> Void)?

  private static let chunk = 2 * 1024 * 1024
  private static let folder = FileManager.default.urls(
    for: .applicationSupportDirectory, in: .userDomainMask)[0]
    .appending(path: "file-uploads")
  private static let idPattern = try! NSRegularExpression(
    pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

  private struct Job: Codable {
    var path: String
    var size: Int
    var copied: Int
    var offset: Int
    var state: String
    var result: String?
    var error: String?
  }

  private var jobs: [String: Job] = [:]
  private var replies: [Int: Data] = [:]
  private var loaded = false

  private lazy var session: URLSession = {
    let config = URLSessionConfiguration.background(withIdentifier: Self.sessionId)
    config.sessionSendsLaunchEvents = true
    config.httpCookieStorage = HTTPCookieStorage.shared
    config.httpShouldSetCookies = true
    return URLSession(configuration: config, delegate: self, delegateQueue: .main)
  }()

  func reconnect() {
    load()
    _ = session
    resumeSending()
  }

  func begin(id: String, path: String, size: Int) throws -> [String: Any] {
    try check(id)
    guard path.hasPrefix("/api/"), size > 0 else { throw URLError(.badURL) }
    load()
    if let job = jobs[id] { return snapshot(job) }
    try FileManager.default.createDirectory(at: dir(id), withIntermediateDirectories: true)
    FileManager.default.createFile(atPath: body(id).path, contents: nil)
    let job = Job(
      path: path, size: size, copied: 0, offset: 0, state: "copying", result: nil, error: nil)
    jobs[id] = job
    try save(id, job)
    return snapshot(job)
  }

  func addChunk(id: String, offset: Int, data: Data) throws {
    try check(id)
    load()
    guard var job = jobs[id], job.state == "copying" else { throw URLError(.cannotWriteToFile) }
    guard offset == job.copied, offset + data.count <= job.size, !data.isEmpty else {
      throw URLError(.cannotWriteToFile)
    }
    let handle = try FileHandle(forWritingTo: body(id))
    defer { try? handle.close() }
    try handle.seek(toOffset: UInt64(offset))
    try handle.write(contentsOf: data)
    job.copied += data.count
    jobs[id] = job
    try save(id, job)
  }

  func send(id: String) throws -> [String: Any] {
    try check(id)
    load()
    guard var job = jobs[id] else { throw URLError(.fileDoesNotExist) }
    guard job.copied == job.size else { throw URLError(.cannotWriteToFile) }
    if job.state == "copying" {
      job.state = "sending"
      jobs[id] = job
      try save(id, job)
    }
    sendNext(id)
    return snapshot(jobs[id] ?? job)
  }

  func status(id: String) throws -> [String: Any] {
    try check(id)
    load()
    guard let job = jobs[id] else { throw URLError(.fileDoesNotExist) }
    if job.state == "sending" { sendNext(id) }
    return snapshot(job)
  }

  private func resumeSending() {
    session.getAllTasks { tasks in
      MainActor.assumeIsolated {
        let running = Set(tasks.compactMap(\.taskDescription))
        for (id, job) in self.jobs where job.state == "sending" && !running.contains(id) {
          self.sendNext(id)
        }
      }
    }
  }

  private func sendNext(_ id: String) {
    guard let job = jobs[id], job.state == "sending" else { return }
    if job.offset >= job.size {
      finishFromServer(id)
      return
    }
    session.getAllTasks { tasks in
      MainActor.assumeIsolated {
        guard !tasks.contains(where: { $0.taskDescription == id }) else { return }
        self.startChunk(id)
      }
    }
  }

  private func startChunk(_ id: String) {
    guard var job = jobs[id], job.state == "sending", job.offset < job.size else { return }
    do {
      let length = min(Self.chunk, job.size - job.offset)
      let handle = try FileHandle(forReadingFrom: body(id))
      defer { try? handle.close() }
      try handle.seek(toOffset: UInt64(job.offset))
      guard let data = try handle.read(upToCount: length), data.count == length else {
        throw URLError(.cannotOpenFile)
      }
      let slice = dir(id).appending(path: "chunk")
      try data.write(to: slice)
      guard let url = chunkURL(job, id: id) else { throw URLError(.badURL) }
      var request = URLRequest(url: url)
      request.httpMethod = "POST"
      request.mainDocumentURL = Server.origin
      let task = session.uploadTask(with: request, fromFile: slice)
      task.taskDescription = id
      task.resume()
    } catch {
      job.state = "failed"
      job.error = error.localizedDescription
      jobs[id] = job
      try? save(id, job)
    }
  }

  private func finishFromServer(_ id: String) {
    guard let job = jobs[id] else { return }
    Task {
      do {
        let status = try await Self.serverStatus(id)
        if let file = status["file"] {
          self.storeResult(id, ["file": file])
        } else if let received = status["received"] as? Int {
          var next = job
          next.offset = received
          self.jobs[id] = next
          try? self.save(id, next)
          if received < next.size { self.startChunk(id) }
        } else {
          var next = job
          next.offset = 0
          self.jobs[id] = next
          try? self.save(id, next)
          self.startChunk(id)
        }
      } catch {
        // Keep the job; the next status poll tries again.
      }
    }
  }

  nonisolated func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data
  ) {
    MainActor.assumeIsolated {
      replies[dataTask.taskIdentifier, default: Data()].append(data)
    }
  }

  nonisolated func urlSession(
    _ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?
  ) {
    MainActor.assumeIsolated {
      guard let id = task.taskDescription, var job = jobs[id] else { return }
      let data = replies.removeValue(forKey: task.taskIdentifier) ?? Data()
      try? FileManager.default.removeItem(at: dir(id).appending(path: "chunk"))
      if let error {
        // Stay in sending: a later reconnect or status poll retries this offset.
        job.error = error.localizedDescription
        jobs[id] = job
        try? save(id, job)
        return
      }
      let http = task.response as? HTTPURLResponse
      let json = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
      if http?.statusCode == 401 {
        job.state = "failed"
        job.error = "請重新登入"
        jobs[id] = job
        try? save(id, job)
        return
      }
      if let file = json?["file"] {
        storeResult(id, ["file": file])
        return
      }
      if http?.statusCode == 200, json?["pending"] as? Bool == true {
        job.offset = json?["received"] as? Int ?? (job.offset + Self.chunk)
        job.error = nil
        jobs[id] = job
        try? save(id, job)
        sendNext(id)
        return
      }
      // Offset mismatch or a lost session: ask the server where it is.
      finishFromServer(id)
    }
  }

  nonisolated func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    MainActor.assumeIsolated {
      wakeDone?()
      wakeDone = nil
    }
  }

  private func storeResult(_ id: String, _ payload: [String: Any]) {
    guard var job = jobs[id] else { return }
    job.state = "done"
    job.offset = job.size
    job.error = nil
    job.result = String(data: (try? JSONSerialization.data(withJSONObject: payload)) ?? Data(), encoding: .utf8)
    jobs[id] = job
    try? save(id, job)
    try? FileManager.default.removeItem(at: body(id))
    Shell.shared.webView?.announce("app-file-uploaded")
  }

  private func snapshot(_ job: Job) -> [String: Any] {
    var out: [String: Any] = [
      "copied": job.copied, "offset": job.offset, "size": job.size, "state": job.state,
    ]
    if let error = job.error { out["error"] = error }
    if let result = job.result, let data = result.data(using: .utf8),
      let json = try? JSONSerialization.jsonObject(with: data)
    {
      out["result"] = json
    }
    return out
  }

  private func chunkURL(_ job: Job, id: String) -> URL? {
    guard var parts = URLComponents(string: job.path) else { return nil }
    var items = (parts.queryItems ?? []).filter {
      !["upload", "offset", "size"].contains($0.name)
    }
    items.append(URLQueryItem(name: "upload", value: id))
    items.append(URLQueryItem(name: "offset", value: String(job.offset)))
    items.append(URLQueryItem(name: "size", value: String(job.size)))
    parts.queryItems = items
    guard let relative = parts.string else { return nil }
    return URL(string: relative, relativeTo: Server.origin)
  }

  private static func serverStatus(_ id: String) async throws -> [String: Any] {
    guard
      let url = URL(
        string: "/api/workspace/upload/file?upload=\(id)", relativeTo: Server.origin)
    else { throw URLError(.badURL) }
    var request = URLRequest(url: url)
    request.mainDocumentURL = Server.origin
    let (data, response) = try await URLSession.shared.data(for: request)
    let http = response as? HTTPURLResponse
    if http?.statusCode == 404 { return [:] }
    guard http?.statusCode == 200,
      let json = try JSONSerialization.jsonObject(with: data) as? [String: Any]
    else { throw URLError(.badServerResponse) }
    return json
  }

  private func load() {
    guard !loaded else { return }
    loaded = true
    try? FileManager.default.createDirectory(at: Self.folder, withIntermediateDirectories: true)
    let ids =
      (try? FileManager.default.contentsOfDirectory(atPath: Self.folder.path)) ?? []
    for id in ids {
      guard
        let data = try? Data(contentsOf: dir(id).appending(path: "job.json")),
        let job = try? JSONDecoder().decode(Job.self, from: data)
      else { continue }
      jobs[id] = job
    }
  }

  private func save(_ id: String, _ job: Job) throws {
    try JSONEncoder().encode(job).write(to: dir(id).appending(path: "job.json"))
  }

  private func check(_ id: String) throws {
    let range = NSRange(id.startIndex..., in: id)
    guard Self.idPattern.firstMatch(in: id, range: range) != nil else {
      throw URLError(.badURL)
    }
  }

  private func dir(_ id: String) -> URL { Self.folder.appending(path: id) }
  private func body(_ id: String) -> URL { dir(id).appending(path: "body") }
}
