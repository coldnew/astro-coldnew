# iOS App（Swift 外殼）

`ios/` 是包住現有網頁 App 的原生 iPhone App：WKWebView 載入 notes-server，原生只補 PWA 做不到的事。PWA 已於 2026-12-30 移除（使用者以 iloader 自行簽署 App）。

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
- 飛航模式下（Safari 確認無網路）重開 App：日記與 記錄 分頁（含照片）照常顯示。`navigator.onLine` 仍回報 true，連原生 `NWPathMonitor` 也回報有網路。Carryseed 跑的是真的 iOS，所以不能當成虛擬機的限制；原因未查明（可能是 Carryseed 的飛航模式不切斷它自己的網路）。網頁照舊以伺服器事件連線中斷與請求失敗判斷離線，不依賴 `navigator.onLine`。
- 通行密鑰（Face ID 登入）在 App 裡不能用，需 Associated Domains；改用原生 Face ID。

## 第二階段：照片（2026-12-29）

- 日記照片仍先存在手機（`offline-photos.ts`）。在 App 裡，每輪上傳改交給 App（`handOff` → `Bridge` 的 `upload`），App 傳完後由 `uploaded` 告訴頁面，頁面才從佇列移除。
- `Uploads.swift` 用一般連線上傳，加上 `beginBackgroundTask`：離開 App 後 iOS 約給 30 秒把正在傳的傳完；沒傳完的照片留在頁面佇列，下次開啟再交出去。
- 照片用背景 `URLSession`（`Uploads.swift`）上傳：iOS 在 App 離開畫面甚至被系統結束後仍會傳完，傳完時喚醒 App 回報。之前 Carryseed 回報「Could not communicate with background transfer service」，開啟「Develop on this device」並重開裝置後，`nsurlsessiond` 正常運作。Carryseed：在測試工作區貼上 1.1 MB 照片後立刻回主畫面，約 1 秒內伺服器收到完整檔案（雜湊相符），回到 App 時「待同步」已清除。尚未驗證：上傳中被系統結束、上傳超過 30 秒的大檔。
- 沒有做原生相簿選擇器：Carryseed 的相簿交給 App 的照片都是 0 位元組，連 Apple 自己的 Safari 用「照片圖庫」選檔也拿到 0 位元組（相簿裡同一張照片是正常的 22 KB JPEG），所以問題在相簿選擇器這一層，不是我們的程式。拷貝貼上的圖片有內容，可以用來測試加照片。
- 驗證方式：在暫時的 8443 測試伺服器（測試工作區）上，從 Safari 複製圖片貼進日記；App 上傳後伺服器收到 264,886 位元組、SHA-256 與檔名一致，日記顯示伺服器上的照片。

## 介面內建在 App（2026-12-29）

- 驗證：測試版把伺服器指向關閉的埠（所有請求都失敗），App 冷啟動仍開啟啟動器與日記，記錄卡片與照片照常顯示，並出現「離線中 · 修改會在連線後自動同步」。當時 Carryseed 的飛航模式沒讓 App 斷線（見上；重開裝置後已正常），所以離線測試改用停掉測試伺服器。
- 介面更新（`App/UIFiles.swift`）：每次回到前景時讀伺服器的 `notes-shell.json`，版本不同就下載到 Application Support 的 `ui-<版本>/`；內容雜湊命名的 `/assets/` 檔若已在手上就直接複製，只下載有變的檔；`/notes` 存成 `notes/index.html`；最後才寫入 `notes-shell.json`，缺少它的資料夾不會被使用。下次啟動才換成新介面；下載的版本綁定當時 App 內建介面的版本，安裝新版 App 後改回 App 內建的介面。Carryseed：內建介面版本改成假的舊版後，App 下載伺服器介面，下次啟動改用 `ui-4d39c25…`。

## Carryseed 測試：離線加照片（2026-12-29）

測試版 App 指向只放測試工作區的伺服器（8443 埠），停掉伺服器當作離線，在編輯器貼上圖片：

- 離線貼上的照片立刻顯示；伺服器回來後約 5 秒內頁面與照片都送到，照片大小與 SHA-256 都正確，「待同步」提示自己消失。
- 修正一：網頁把照片放進佇列後就讓編輯器顯示，App 稍後才拿到照片，第一次載入失敗且不重試，顯示「圖片無法載入」。改為等 App 收下照片才回傳。
- 修正二：App 傳完一張照片，網頁要下次詢問才會移出佇列，而沒有東西觸發下次詢問，「1 張照片待同步」會一直留著。App 現在傳完就通知網頁（`app-uploaded` 事件）。
- 修正三：照片檢視器的關閉鈕在狀態列裡，iPhone 把那裡的點按當成「捲到頂端」，關不掉檢視器。關閉鈕移到狀態列下方。
- 修正四：待同步提示的關閉鈕用 float，`max-content` 寬度沒算到它，文字被擠成一字一行。關閉鈕改為固定在角落並預留空間。
- 修正五：貼上的照片常插到頁面最後或下一個區塊之後：iPhone 上 Yoopta 的 `path.current` 可能是空的，或指向先前點過的區塊（貼上選單下方的圖片）。`belowCaret` 改為先看瀏覽器游標所在的區塊，貼上也改用它。Carryseed：游標在「11:28」行尾貼上，照片緊接在該行之後。
- 未重現：捲過幾張照片後畫面停止重繪。開啟「Develop on this device」後重試沒有再發生（快速 0.2 秒的滑動本來就不會捲動，不是當掉）；系統記錄有 11 次 WebKit `SharedMemoryHandle::takeOwnershipOfMemory` 失敗，與畫面沒有更新相符，屬於 WebKit 內部，不是我們的程式。
- 記錄裡每 15 秒一次「Socket is not connected」：同頁連線的心跳重用了伺服器已關閉的連線，URLSession 會自動重送，同頁連線照常確認，不用處理。
- 修正六：剛安裝的 App 用密碼登入後又回到登入頁。App 轉送請求時沿用 WebKit 的 `mainDocumentURL`（`app://notes`），URLSession 把每個請求都當成跨站，`SameSite=Lax` 的登入 cookie 不會送出。轉送時改把 `mainDocumentURL` 設成伺服器。Carryseed：刪除 App 後重裝，密碼登入進到啟動器，日記正常載入，強制結束再開仍是登入狀態。
- 2026-12-29 重開裝置（開啟 Develop on this device）後再測飛航模式：開啟飛航模式後回到 App 的日記編輯頁，網頁立刻顯示「離線中 · 修改會在連線後自動同步」。上面「飛航模式下仍回報有網路」是當時裝置狀態造成，已不重現。
