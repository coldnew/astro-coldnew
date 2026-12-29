import SwiftUI

enum Server {
  static let origin = URL(string: "https://coldnew.duckdns.org")!
}

@main
struct NotesApp: App {
  @State private var probe = ""

  var body: some Scene {
    WindowGroup {
      WebShell(start: Server.origin.appendingPathComponent("diary")) { probe = $0 }
        .ignoresSafeArea()
        .overlay(alignment: .bottom) {
          // Spike only: the page check result; tap to hide.
          if !probe.isEmpty {
            Text(probe)
              .font(.system(size: 11, design: .monospaced))
              .padding(8)
              .background(.yellow.opacity(0.9))
              .padding(.bottom, 90)
              .onTapGesture { probe = "" }
          }
        }
    }
  }
}
