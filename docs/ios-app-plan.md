# iOS App（Swift 外殼）

`ios/` 是包住現有網頁 App 的原生 iPhone App：WKWebView 載入 notes-server，原生只補 PWA 做不到的事。網頁 App 不改，PWA 照常可用。

## 架構

- `ios/project.yml`：XcodeGen 設定（`.xcodeproj` 不進 git）；`ios/build.sh` 產生 Carryseed 可安裝的 ad-hoc 簽章 `.ipa`。
- `App/WebShell.swift`：WKWebView，`limitsNavigationsToAppBoundDomains` 加上 Info.plist 的 `WKAppBoundDomains`（`coldnew.duckdns.org`），service worker 才能在 App 裡運作；其他網站改用 Safari 開。
- `App/Bridge.swift`：網頁 `await window.webkit.messageHandlers.native.postMessage({ type })` 呼叫原生，只接受本伺服器主頁面的訊息。
- `App/AppKey.swift`：Face ID 登入。密碼登入後登入頁向伺服器要一把 App 金鑰（`/api/auth/app-key/create`），交給 App 存進鑰匙圈（Face ID 保護，換臉即失效）；之後登入頁請 App 以 Face ID 取出，換成工作階段（`/api/auth/app-key/login`）。設定 → 密碼的「移除所有 Face ID 登入」一併撤銷。
- 長按圖示：日記／筆記／帳本 快速動作（`UIApplicationShortcutItems`，類型就是路徑）；平常開啟 `/app` 啟動器。
- 之後：`PhotoUploads.swift`（背景 URLSession 上傳原圖）、`LocalPhotos.swift`（未傳完的照片以自訂網址給網頁顯示）；網頁端 `native-bridge.ts` 只在 App 裡啟用。

## 測試結果（2026-12-29，Carryseed iOS 27）

- App 開啟伺服器、密碼登入、日記正常顯示。
- `'serviceWorker' in navigator` 為 true；登入後 service worker 註冊並控制頁面，Cache Storage 可用。
- 原生訊息往返正常（網頁收到 `{ app: 'ios', version }`）。
- 飛航模式下（Safari 確認無網路）重開 App：日記與 記錄 分頁（含照片）照常顯示。`navigator.onLine` 在 WKWebView 仍回報 true，不能用來判斷離線。
- 通行密鑰（Face ID 登入）在 App 裡不能用，需 Associated Domains；改用原生 Face ID。
