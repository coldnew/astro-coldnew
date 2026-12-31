import UserNotifications

/// Charge reminders: the page sends the coming bills; each becomes a local
/// notification at 09:00 the day before. No push server is involved.
enum Reminders {
  static let prefix = "bill:"
  /// iOS keeps at most 64 pending notifications per app.
  static let limit = 60

  /// Replaces every scheduled bill reminder with `items`; returns how many were scheduled.
  static func replace(_ items: [[String: Any]]) async -> Int {
    let center = UNUserNotificationCenter.current()
    let pending = await center.pendingNotificationRequests()
    center.removePendingNotificationRequests(
      withIdentifiers: pending.map(\.identifier).filter { $0.hasPrefix(prefix) })
    guard !items.isEmpty,
      (try? await center.requestAuthorization(options: [.alert, .sound])) == true
    else { return 0 }
    var count = 0
    for item in items.prefix(limit) {
      guard let id = item["id"] as? String, let day = item["date"] as? String,
        let title = item["title"] as? String, let body = item["body"] as? String,
        let fire = fireDate(day)
      else { continue }
      let content = UNMutableNotificationContent()
      content.title = title
      content.body = body
      content.sound = .default
      let when = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: fire)
      try? await center.add(
        UNNotificationRequest(
          identifier: prefix + id, content: content,
          trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false)))
      count += 1
    }
    NSLog("bill reminders: scheduled %d of %d", count, items.count)
    return count
  }

  /// 09:00 local on the day before `YYYY-MM-DD`; nil when that moment has passed.
  static func fireDate(_ day: String, now: Date = Date()) -> Date? {
    let parts = day.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3,
      let due = Calendar.current.date(
        from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 9)),
      let fire = Calendar.current.date(byAdding: .day, value: -1, to: due), fire > now
    else { return nil }
    return fire
  }
}

/// 陪伴's daily check-in (COMP20): one repeating notification; a tap opens `path`.
enum CheckIn {
  static let id = "companion-checkin"

  /// Schedules or removes it; false when notifications are not allowed.
  static func set(_ body: [String: Any]) async -> Bool {
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: [id])
    guard body["enabled"] as? Bool == true else { return true }
    guard let title = body["title"] as? String, let text = body["body"] as? String,
      let path = body["path"] as? String, path.hasPrefix("/"),
      let hour = body["hour"] as? Int, let minute = body["minute"] as? Int,
      (try? await center.requestAuthorization(options: [.alert, .sound])) == true
    else { return false }
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = text
    content.sound = .default
    content.userInfo = ["path": path]
    let trigger = UNCalendarNotificationTrigger(
      dateMatching: DateComponents(hour: hour, minute: minute), repeats: true)
    do {
      try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
      NSLog("companion check-in: daily at %02d:%02d", hour, minute)
      return true
    } catch { return false }
  }
}
