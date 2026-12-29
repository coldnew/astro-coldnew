import Foundation

/// Which copy of the web UI the app serves. The copy inside the app always
/// works; a newer one is downloaded while connected and used from the next launch.
// shortcut: a new UI shows only after the app is started again, not while it stays open; tell the page to offer 立即更新 if that is too slow.
enum UIFiles {
  private static let support = FileManager.default.urls(
    for: .applicationSupportDirectory, in: .userDomainMask)[0]
  private static let bundled = Bundle.main.bundleURL.appendingPathComponent("web")
  /// A download is tied to the copy inside the app it replaced: a newly
  /// installed app starts again from its own copy.
  private static let base = version(of: bundled) ?? ""

  /// Chosen once, at launch.
  static let folder: URL = {
    let defaults = UserDefaults.standard
    if defaults.string(forKey: "uiBase") == base, let name = defaults.string(forKey: "ui") {
      let folder = support.appendingPathComponent(name, isDirectory: true)
      if complete(folder) { return folder }
    }
    return bundled
  }()

  private struct Manifest: Decodable {
    let version: String
    let precache: [String]
  }

  private static func complete(_ folder: URL) -> Bool {
    FileManager.default.fileExists(atPath: folder.appendingPathComponent("notes-shell.json").path)
  }

  private static func version(of folder: URL) -> String? {
    guard let data = try? Data(contentsOf: folder.appendingPathComponent("notes-shell.json"))
    else { return nil }
    return try? JSONDecoder().decode(Manifest.self, from: data).version
  }

  private static func get(_ path: String) async throws -> Data {
    let (data, response) = try await URLSession.shared.data(
      from: Server.origin.appendingPathComponent(String(path.dropFirst())))
    guard (response as? HTTPURLResponse)?.statusCode == 200 else {
      throw URLError(.badServerResponse)
    }
    return data
  }

  private static var checking = false

  /// Downloads the server's UI when it differs from the newest copy here.
  @MainActor
  static func update() async {
    guard !checking else { return }
    checking = true
    defer { checking = false }
    guard let data = try? await get("/notes-shell.json"),
      let shell = try? JSONDecoder().decode(Manifest.self, from: data)
    else { return }
    let defaults = UserDefaults.standard
    let name = "ui-\(shell.version)"
    let next = support.appendingPathComponent(name, isDirectory: true)
    if shell.version == version(of: folder) || (complete(next) && defaults.string(forKey: "ui") == name) {
      return
    }
    let files = FileManager.default
    try? files.removeItem(at: next)
    do {
      // Built assets are named by their contents: one already here is the same file.
      for path in shell.precache where path.hasPrefix("/") && !path.contains("..") {
        let target = next.appendingPathComponent(String(path.dropFirst()))
        try files.createDirectory(
          at: target.deletingLastPathComponent(), withIntermediateDirectories: true)
        let kept = folder.appendingPathComponent(String(path.dropFirst()))
        if path.hasPrefix("/assets/"), files.fileExists(atPath: kept.path) {
          try files.copyItem(at: kept, to: target)
        } else {
          try await get(path).write(to: target)
        }
      }
      // The page itself is not in the list; /notes is notes/index.html unchanged.
      let page = next.appendingPathComponent("notes/index.html")
      try files.createDirectory(at: page.deletingLastPathComponent(), withIntermediateDirectories: true)
      try await get("/notes").write(to: page)
      // Written last: a folder without it is never used.
      try data.write(to: next.appendingPathComponent("notes-shell.json"))
    } catch {
      try? files.removeItem(at: next)
      return
    }
    defaults.set(name, forKey: "ui")
    defaults.set(base, forKey: "uiBase")
    // Older downloads, except the one in use until the next launch.
    for old in (try? files.contentsOfDirectory(at: support, includingPropertiesForKeys: nil)) ?? []
    where old.lastPathComponent.hasPrefix("ui-") && old.lastPathComponent != name
      && old.standardizedFileURL != folder.standardizedFileURL
    {
      try? files.removeItem(at: old)
    }
  }
}
