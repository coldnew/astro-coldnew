import AVFoundation

/// 陪伴's voice in the App (COMP11). Web speech inside WKWebView cannot open
/// iOS's voice database and falls back to basic voices; the app process gets
/// every installed voice, enhanced and premium ones included.
@MainActor
final class Voice: NSObject, AVSpeechSynthesizerDelegate {
  static let shared = Voice()
  private let synth = AVSpeechSynthesizer()
  /// Each line's reply waits until it is finished (true) or cut off (false).
  private var waiting: [ObjectIdentifier: (Bool) -> Void] = [:]

  override private init() {
    super.init()
    synth.delegate = self
  }

  /// Chinese voices, best quality first.
  static func list() -> [[String: Any]] {
    AVSpeechSynthesisVoice.speechVoices()
      .filter { $0.language.hasPrefix("zh") }
      .sorted {
        if $0.quality != $1.quality { return $0.quality.rawValue > $1.quality.rawValue }
        return $0.language == "zh-TW" && $1.language != "zh-TW"
      }
      .map { voice in
        let quality = voice.quality == .premium ? "高音質" : voice.quality == .enhanced ? "加強" : ""
        return [
          "id": voice.identifier,
          "name": "\(voice.name)（\(voice.language)\(quality.isEmpty ? "" : "，\(quality)")）",
        ]
      }
  }

  func say(_ body: [String: Any], done: @escaping (Bool) -> Void) {
    guard let text = body["text"] as? String, !text.isEmpty else { return done(false) }
    if body["queue"] as? Bool != true { stop() }
    try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio)
    try? AVAudioSession.sharedInstance().setActive(true)
    let line = AVSpeechUtterance(string: text)
    line.voice =
      (body["voice"] as? String).flatMap(AVSpeechSynthesisVoice.init(identifier:))
      ?? AVSpeechSynthesisVoice(language: "zh-TW")
    // Web speech's rate 1 is normal; AVSpeech's normal is 0.5.
    let rate = Float(body["rate"] as? Double ?? 1) * AVSpeechUtteranceDefaultSpeechRate
    line.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, rate))
    line.pitchMultiplier = Float(min(2, max(0.5, body["pitch"] as? Double ?? 1)))
    waiting[ObjectIdentifier(line)] = done
    synth.speak(line)
  }

  func stop() {
    synth.stopSpeaking(at: .immediate)
    // Queued utterances may never start or receive a delegate callback.
    let pending = waiting.values
    waiting.removeAll()
    for reply in pending { reply(false) }
  }

  nonisolated func speechSynthesizer(_ synth: AVSpeechSynthesizer, didFinish line: AVSpeechUtterance) {
    let id = ObjectIdentifier(line)
    Task { @MainActor in self.waiting.removeValue(forKey: id)?(true) }
  }

  nonisolated func speechSynthesizer(_ synth: AVSpeechSynthesizer, didCancel line: AVSpeechUtterance) {
    let id = ObjectIdentifier(line)
    Task { @MainActor in self.waiting.removeValue(forKey: id)?(false) }
  }
}
