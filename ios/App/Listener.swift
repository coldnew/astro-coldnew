import AVFoundation
import Speech

/// Hold-to-talk for 陪伴: listens in Traditional Chinese until stopped, then gives the words.
@MainActor
enum Listener {
  private static let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "zh-TW"))
  private static let engine = AVAudioEngine()
  private static var request: SFSpeechAudioBufferRecognitionRequest?
  private static var task: SFSpeechRecognitionTask?
  private static var heard = ""
  private static var finished: CheckedContinuation<String, Never>?

  /// Nil when listening started, else why not (shown to the user).
  static func start() async -> String? {
    stopNow()
    let speech = await withCheckedContinuation { done in
      SFSpeechRecognizer.requestAuthorization { done.resume(returning: $0) }
    }
    guard speech == .authorized else { return "請在「設定」允許 App 使用語音辨識" }
    guard await AVAudioApplication.requestRecordPermission() else {
      return "請在「設定」允許 App 使用麥克風"
    }
    guard let recognizer, recognizer.isAvailable else { return "語音辨識現在無法使用" }
    do {
      let session = AVAudioSession.sharedInstance()
      guard session.isInputAvailable else { return "這台裝置沒有可用的麥克風" }
      try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .duckOthers])
      try session.setActive(true, options: .notifyOthersOnDeactivation)
      let request = SFSpeechAudioBufferRecognitionRequest()
      request.shouldReportPartialResults = true
      let input = engine.inputNode
      input.removeTap(onBus: 0)
      input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) {
        buffer, _ in request.append(buffer)
      }
      engine.prepare()
      try engine.start()
      heard = ""
      Self.request = request
      task = recognizer.recognitionTask(with: request) { result, error in
        Task { @MainActor in
          if let result { heard = result.bestTranscription.formattedString }
          if error != nil || result?.isFinal == true { finish() }
        }
      }
      return nil
    } catch {
      stopNow()
      return "麥克風無法使用：\(error.localizedDescription)"
    }
  }

  /// What was heard; waits up to two seconds for the last words.
  static func stop() async -> String {
    guard request != nil else { return heard }
    engine.stop()
    engine.inputNode.removeTap(onBus: 0)
    request?.endAudio()
    return await withCheckedContinuation { done in
      finished = done
      Task { @MainActor in
        try? await Task.sleep(for: .seconds(2))
        finish()
      }
    }
  }

  private static func finish() {
    let words = heard
    stopNow()
    finished?.resume(returning: words)
    finished = nil
  }

  private static func stopNow() {
    if engine.isRunning {
      engine.stop()
      engine.inputNode.removeTap(onBus: 0)
    }
    task?.cancel()
    task = nil
    request = nil
    // Back to playback so her voice is not routed to the earpiece.
    try? AVAudioSession.sharedInstance().setCategory(.playback)
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }
}
