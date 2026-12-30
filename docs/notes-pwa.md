# 筆記 PWA（已退役）

2026-12-30 起 iPhone 改用原生 App（`ios/`，介面內建，見 [ios-app-plan](./ios-app-plan.md)），PWA 移除：

- 不再註冊 service worker，也沒有主畫面 manifest、啟動畫面或「立即更新」提示；設定裡的「主畫面 App」頁移除。
- `/notes-sw.js` 仍提供一支退役 worker（`notes/service-worker.js`）：已安裝舊 PWA 的瀏覽器更新到它後，會刪掉 `notes-shell-*` 與 `notes-photos-*` 快取、解除註冊並重新載入視窗。IndexedDB 裡的草稿與離線副本不動。
- `notes-shell.json` 保留：原生 App 用它比對並下載新版介面。
- `persistStorage()` 保留，請瀏覽器保留此裝置的草稿。

驗收：`scripts/verify/verify-notes-pwa.mjs` 在舊 worker 與快取存在時確認退役、草稿保留、之後不再註冊。離線讀寫由 `verify-notes-offline-*` 覆蓋，代理在離線時照樣提供建置檔，模擬 App 內建的介面。
