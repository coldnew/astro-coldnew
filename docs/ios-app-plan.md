# iOS App（Swift 外殼）

`ios/` 是包住現有網頁 App 的原生 iPhone App：WKWebView 載入 notes-server，原生只補 PWA 做不到的事。網頁 App 不改，PWA 照常可用。

## 架構

- `ios/project.yml`：XcodeGen 設定（`.xcodeproj` 不進 git）；`ios/build.sh` 產生 Carryseed 可安裝的 ad-hoc 簽章 `.ipa`。
- `App/LocalWeb.swift`：介面檔（`dist-notes`，`build.sh` 複製成 App 裡的 `web/`）由 App 自己以 `app://notes/…` 提供，沒有網路也能開啟；其他請求（`/api`、`/login`、附件）由 App 以串流轉給伺服器，登入 cookie 存在 App 的連線裡。看過的照片與待上傳的照片存在 App 的 Caches，先顯示再於背景更新（取代 service worker）。`app://` 頁面是安全環境（`isSecureContext`、`crypto.subtle`、IndexedDB 都可用），沒有 service worker；網頁在 App 裡略過 service worker 檢查（`offline-download.ts`）。
- `App/WebShell.swift`：WKWebView，只顯示 App 自己的頁面，其他網站改用 Safari 開。
- `App/Bridge.swift`：網頁 `await window.webkit.messageHandlers.native.postMessage({ type })` 呼叫原生，只接受本伺服器主頁面的訊息。
- `App/AppKey.swift`：Face ID 登入。密碼登入後登入頁向伺服器要一把 App 金鑰（`/api/auth/app-key/create`），交給 App 存進鑰匙圈（Face ID 保護，換臉即失效）；之後登入頁請 App 以 Face ID 取出，換成工作階段（`/api/auth/app-key/login`）。設定 → 密碼的「移除所有 Face ID 登入」一併撤銷。
- 長按圖示：日記／筆記／帳本 快速動作（`UIApplicationShortcutItems`，類型就是路徑）；平常開啟 `/app` 啟動器。
- 之後：`PhotoUploads.swift`（背景 URLSession 上傳原圖）、`LocalPhotos.swift`（未傳完的照片以自訂網址給網頁顯示）；網頁端 `native-bridge.ts` 只在 App 裡啟用。

## 測試結果（2026-12-29，Carryseed iOS 27）

- App 開啟伺服器、密碼登入、日記正常顯示。
- `'serviceWorker' in navigator` 為 true；登入後 service worker 註冊並控制頁面，Cache Storage 可用。
- 原生訊息往返正常（網頁收到 `{ app: 'ios', version }`）。
- 飛航模式下（Safari 確認無網路）重開 App：日記與 記錄 分頁（含照片）照常顯示。`navigator.onLine` 仍回報 true：虛擬 iPhone 開飛航模式時，連原生 `NWPathMonitor` 也回報有網路，所以這是虛擬機的限制，不是 WKWebView 的問題。網頁照舊以 service worker 離線回應與伺服器事件連線中斷判斷離線；實機若仍不準再由 App 提供網路狀態。
- 通行密鑰（Face ID 登入）在 App 裡不能用，需 Associated Domains；改用原生 Face ID。

## 第二階段：照片（2026-12-29）

- 日記照片仍先存在手機（`offline-photos.ts`）。在 App 裡，每輪上傳改交給 App（`handOff` → `Bridge` 的 `upload`），App 傳完後由 `uploaded` 告訴頁面，頁面才從佇列移除。
- `Uploads.swift` 用一般連線上傳，加上 `beginBackgroundTask`：離開 App 後 iOS 約給 30 秒把正在傳的傳完；沒傳完的照片留在頁面佇列，下次開啟再交出去。
- 沒有用背景 `URLSession`：Carryseed 虛擬 iPhone 上回報「Could not communicate with background transfer service」，之後連錯誤都不回，無法驗證。等可以在實機測試時再加。
- 沒有做原生相簿選擇器：虛擬 iPhone 的相簿交給任何 App 的照片都是 0 位元組（`loadFileRepresentation`、`loadDataRepresentation` 都一樣），網頁 `<input type=file>` 拿到空檔也是同一個原因，不是 WKWebView 的問題。實機上沿用網頁的選擇器，保留相機與「檔案」。
- 驗證方式：在暫時的 8443 測試伺服器（測試工作區）上，從 Safari 複製圖片貼進日記；App 上傳後伺服器收到 264,886 位元組、SHA-256 與檔名一致，日記顯示伺服器上的照片。

## 介面內建在 App（2026-12-29）

- 驗證：測試版把伺服器指向關閉的埠（所有請求都失敗），App 冷啟動仍開啟啟動器與日記，記錄卡片與照片照常顯示，並出現「離線中 · 修改會在連線後自動同步」。虛擬 iPhone 的飛航模式不算離線（見上），不能用來驗證。
- 介面更新（`App/UIFiles.swift`）：每次回到前景時讀伺服器的 `notes-shell.json`，版本不同就下載到 Application Support 的 `ui-<版本>/`；內容雜湊命名的 `/assets/` 檔若已在手上就直接複製，只下載有變的檔；`/notes` 存成 `notes/index.html`；最後才寫入 `notes-shell.json`，缺少它的資料夾不會被使用。下次啟動才換成新介面；下載的版本綁定當時 App 內建介面的版本，安裝新版 App 後改回 App 內建的介面。Carryseed：內建介面版本改成假的舊版後，App 下載伺服器介面，下次啟動改用 `ui-4d39c25…`。

