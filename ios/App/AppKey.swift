import Foundation
import LocalAuthentication
import Security

/// The sign-in key from /api/auth/app-key/create, kept in the Keychain behind
/// Face ID: reading it is the Face ID check. A new face enrolled drops it.
enum AppKey {
  private static let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "notes-app-key",
    kSecAttrAccount as String: Server.origin.host ?? "",
  ]

  static func save(_ key: String) -> Bool {
    forget()
    guard
      let access = SecAccessControlCreateWithFlags(
        nil, kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly, .biometryCurrentSet, nil)
    else { return false }
    var item = query
    item[kSecValueData as String] = Data(key.utf8)
    item[kSecAttrAccessControl as String] = access
    return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
  }

  /// Face ID is set up, so a key can be kept.
  static var available: Bool {
    LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
  }

  /// What this device calls its biometrics: an iPad Air has Touch ID.
  static var biometryName: String {
    let context = LAContext()
    _ = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
    switch context.biometryType {
    case .touchID: return "Touch ID"
    case .opticID: return "Optic ID"
    default: return "Face ID"
    }
  }

  /// True when a key is kept, without asking for Face ID.
  static var exists: Bool {
    let context = LAContext()
    context.interactionNotAllowed = true
    var probe = query
    probe[kSecUseAuthenticationContext as String] = context
    let status = SecItemCopyMatching(probe as CFDictionary, nil)
    return status == errSecSuccess || status == errSecInteractionNotAllowed
  }

  /// Asks for Face ID, then returns the key; nil when cancelled or missing.
  static func unlock() async -> String? {
    let context = LAContext()
    context.localizedReason = "登入筆記"
    var read = query
    read[kSecReturnData as String] = true
    read[kSecUseAuthenticationContext as String] = context
    // SecItemCopyMatching blocks while Face ID is up: keep it off the main thread.
    return await Task.detached {
      var data: CFTypeRef?
      guard SecItemCopyMatching(read as CFDictionary, &data) == errSecSuccess,
        let data = data as? Data
      else { return nil }
      return String(data: data, encoding: .utf8)
    }.value
  }

  static func forget() { SecItemDelete(query as CFDictionary) }
}
