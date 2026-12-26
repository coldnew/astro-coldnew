# PWA 介面快取與安全更新

PWA01b 的軟體部分已提供靜態介面快取、離線重開提示與不強制重載的更新流程。OFF01 已加入[選擇性離線閱讀](./notes-offline.md)，只閱讀明確下載的副本；OFF02 另提供[離線正文草稿與人工核對同步](./notes-offline-editing.md)。檔案仍是正文唯一來源，現有 IndexedDB 草稿與原 requestId 儲存流程不變。

## 使用條件

Service Worker 只在安全環境註冊：HTTPS，或瀏覽器視為安全的 localhost／loopback。日常入口是 `https://coldnew.duckdns.org`（Tailscale `100.126.116.103`，443 port，見 [HTTPS 設定](./notes-https.md)）。一般 HTTP（例如 `http://100.126.116.103:4321`）仍可遠端編輯，但沒有 Service Worker，也就沒有離線功能。這是[瀏覽器的安全環境限制](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API)，不是 VPN 加密就能取代。

草稿依 origin 分開保存：HTTP 與 HTTPS 分頁的草稿互不搬移。

## 哪些東西會快取

`scripts/notes-pwa.mjs` 在 notes build 時，從 Rollup 的產物建立靜態檔白名單，產生 `/notes-sw.js` 與 `/notes-shell.json`。版本雜湊納入 worker 程式、快取政策、每份 UI 產物與公開 PWA 檔的內容；不是正式軟體 release tag。

- Cache Storage 僅含該版建置的 JS、CSS、字型、圖示、manifest 與固定的 `notes-offline.html`。初始化先完整下載這些靜態檔，確保 server 換版後，舊編輯器仍能載入它的舊版延遲資源；換版時沿用舊快取中檔名雜湊相同的 `/assets/`。另把 `/app` 頁面存為 `/__notes-app-shell`，讓各 App 離線也能開啟。下載在背景進行，不阻擋正常編輯。
- API、SSE、筆記正文、預覽、AI 設定、金鑰、跨來源請求及寫入不由 worker 快取或排隊；離線時的頁面資料由介面從 [離線鏡像](./notes-offline.md) 讀取。
- 照片例外：看過的工作區照片走網路優先，並存入另一個 Cache `notes-photos-v1`（最近 200 張、每張小於 8 MB），離線也能看；離線新增、尚未上傳的照片（`_offline/`）由 IndexedDB `notes-offline-photos` 回應。
- `/app`、`/`、`/notes`、`/note`、`/finance`、`/diary`、`/journal` 的 navigation 先用快取的 App 外殼開啟（`/finance`、`/diary` 換上各自的 manifest、標題與圖示），不必等網路；只有還沒有外殼時才走網路，5 秒沒回應或 5xx 時回傳固定離線提示。離線 API 不會收到假成功或 HTML。
- 靜態回應須成功、沒有 redirect、URL 與 MIME 相符才存入快取。快取無法使用不會阻擋線上資源；安裝失敗只移除新版本未完成的快取，保留既有可用版本。

離線畫面使用獨立的閱讀副本資料庫；OFF02 的明確編輯操作沿用既有草稿資料庫，不將本機保存冒稱伺服器已儲存。原本開著的編輯器仍沿用既有草稿／斷線重試規則，連線提示提醒使用者保留視窗並確認草稿狀態。

## 更新行為

使用穩定的 `/notes-sw.js`，註冊採 `updateViaCache: none`，server 以 JavaScript MIME、`Cache-Control: no-cache` 與根 scope 提供它；回前景或 online 時也可檢查更新。

新版完成安裝後顯示「新版介面已準備好」與「立即更新」按鈕，不自動換版、不搶走輸入焦點，也不清除草稿。按「立即更新」時，`applyNotesUpdate()` 送出 `notes-skip-waiting`，新 worker 啟用後重新載入這個視窗，未送出的文字從 `notes-drafts` 接續。不按的話，關閉所有同 origin 視窗再開啟時，瀏覽器也會自然啟用新 worker；此時只移除本功能舊版本的 Cache Storage，保留無關快取與 IndexedDB。這沿用 [Service Worker 的等待與啟用生命週期](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers)。

舊視窗還開著時必須保留舊版資源；新舊版會暫時同時占用儲存空間。若空間不足，新版安裝失敗會保留舊版，不透過刪草稿或強制換版解決。安裝／更新提示可自行關閉；再次開啟新版本仍依瀏覽器生命週期進行。

## 驗收方式

```sh
rtk proxy npx --yes --package=node@24 -c 'rtk npm run notes:build'
rtk proxy npx --yes --package=node@24 -c 'rtk proxy vitest run scripts/notes-pwa.test.ts src/components/cms/notes-pwa.test.ts scripts/lib/notes-harness.test.ts scripts/notes-transport.test.ts scripts/allowed-clients.test.ts --maxWorkers=2'
rtk proxy npx --yes --package=node@24 -c 'rtk proxy node scripts/verify/verify-notes-pwa.mjs'
```

新腳本使用隔離工作區與獨立資產快照，在 Chromium／Firefox／WebKit iPad 模擬驗證實際 Service Worker。斷線透過 loopback 代理切斷既有 TCP／SSE 並拒絕新請求，不只切換 navigator flags。驗證未確認草稿跨離線重開保留、API 無離線假回應、Cache Storage URL／內容無私密 fixture、不同 worker 版本等待所有舊分頁退出後更新，且整個過程不重載編輯器。

另以 HTTP 非 localhost 驗證安全環境門檻，以及獨立 Node TLS／臨時 CA 驗證 HTTPS 註冊與安裝。瀏覽器僅在該次測試忽略臨時憑證錯誤；Node 請求驗證測試 CA，不更改 OS 信任。這不能替代實際 iPad 安裝、憑證信任、原生背景節流與休眠驗收。

實作入口：`notes/service-worker.js` 的 fetch handler（請求／快取界線）、`scripts/notes-pwa.mjs`（產物版本與白名單）、`src/components/cms/notes-pwa.ts`（註冊、`applyNotesUpdate`、`persistStorage` 申請持久儲存）、`src/components/cms/NotesPwaStatus.tsx`（連線、更新提示，以及每個 App 共用的「N 項待同步」清單與「立即同步」）。公開 Astro 建置不註冊此 worker。

本輪驗收：相關 5 files／20 tests 通過；Chromium／Firefox／WebKit iPad 模擬、非 localhost HTTP 與實際 TLS 的新驗收通過；既有 save-state 與無標題編輯的 Chromium／Firefox 回歸通過。notes build、修改檔 Biome 與 Astro check（0 errors／0 warnings、19 hints）通過。本輪沒有跑 Lighthouse 或完整 Vitest suite；manifest／圖示由真實瀏覽器與快取安裝查核，實機項目仍保留。


## 查看此裝置狀態

開啟「伺服器設定 → 主畫面 App」，可查看目前 origin、瀏覽器分頁／獨立 App 視窗，以及離線啟動提示的狀態。這是此瀏覽器的能力與 worker 生命週期狀態，不是已下載筆記、儲存空間永不被清除或原生安裝完成的保證。

「檢查介面更新」只呼叫本程式 registration 的 `update()`，不重載、不刪除 IndexedDB 或 Cache Storage；找到新版時一樣用「立即更新」或關閉所有舊視窗套用。讀取或更新被拒時顯示失敗，不冒稱最新版本。相關行為依 [MDN update()](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/update)；Safari 指引參考 [Apple 主畫面網頁 App 說明](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26)。

PWA02 入口：`src/components/cms/NotesPwaSettings.tsx:21`；狀態與其他 worker 隔離：`src/components/cms/pwa-readiness.ts:11`。驗收腳本為 `scripts/verify/verify-notes-pwa-settings.mjs`；iOS standalone 屬性以模擬驗證，真正從主畫面開啟仍由 PWA01b-D 驗收。
