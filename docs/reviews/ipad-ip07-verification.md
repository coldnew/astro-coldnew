# IP07 外接鍵盤與觸控板

2026-11-14：已補上 WebKit iPad 的 ⌘ 按鍵與滑鼠 hover 檢查，並修正刪除線誤觸立即儲存。實體 Magic Keyboard／iPadOS 攔截尚待確認，IP07 維持未勾選。

## 修正

原本外層的儲存處理只比對 Meta／Ctrl 與 `s`，沒有排除 Shift／Alt，也沒有檢查子控制是否已處理。選字按 `⌘⇧S` 套用刪除線時，會同時呼叫立即儲存。

現在只有未被處理、沒有 Shift／Alt 的 `⌘S`／`Ctrl+S` 才立即儲存。刪除線維持既有自動儲存流程。保留輸入法組字保護、草稿與既有儲存 API。

依據：[CmsApp.tsx:6498](../../src/components/cms/CmsApp.tsx#L6498)、[ShortcutHelp.tsx:12](../../src/components/cms/ShortcutHelp.tsx#L12)。

## 自動化

先建置，再執行完整 iPad 檢查；也可只跑鍵盤檢查（仍保留 manifest 與 Split View 檢查）：

```sh
rtk npm run notes:build
rtk proxy node scripts/verify/verify-notes-ipad.mjs
rtk proxy env IPAD_CHECK=keyboard node scripts/verify/verify-notes-ipad.mjs
```

使用隔離私人筆記，WebKit iPad Pro 11 直向／橫向涵蓋：

- `⌘K` 開快速搜尋；選字後的同一快捷鍵開連結編輯，不開快速搜尋。
- `⌘B` 粗體與 `⌘⇧S` 刪除線；監看 save request，確認刪除線不觸發立即儲存。先讓前次自動儲存完成，再觀察 150ms；正常自動儲存延遲為 900ms。
- `⌘/` 轉成標題 2、`⌘D` 複製，`⌘⇧↑↓` 移動後核對所有段落內容與順序。
- `⌘F` 開頁內尋找，`⌘S` 送出成功的 save request，`⌘⇧/` 開／關既有快捷鍵說明。
- 在 primary pointer 為 coarse 的 iPad 設定下，使用滑鼠移動模擬觸控板；即使游標在另一段，hover 的段落仍出現正確區塊把手並可點開選單。
- 重載後確認標題、粗體、連結、複製段落、追加文字及未知 frontmatter 保留。

測試使用 `⌘←／⌘→` 移動到行首／行尾；等待原生選取與 Slate 的畫面同步。連結編輯既有的 selection restore 有 frame／80ms fallback，測試等待它結束後才操作下一段。

本輪完整 `verify-notes-ipad.mjs` 通過：直／橫向的鍵盤、既有可視範圍、拖曳、多選、圖片流程，另有 Split View 507／678／1024px 與慢速開頁檢查。鍵盤聚焦入口亦通過。

Chromium／Firefox 另執行 `rtk proxy node scripts/verify/verify-notes-blocks.mjs`，涵蓋既有桌面區塊快捷鍵、轉換、拖曳入口、儲存重載與手機操作。修改檔 Biome、notes build 通過；Astro check 仍只有既有未追蹤 `_xrt.test.ts` 的兩個型別錯誤。

## 實機限制

Playwright 直接把按鍵交給 WebKit，無法證明 iPadOS／Safari 沒有攔截，也不會連接真正的 Magic Keyboard 或呈現長按 ⌘ 的系統清單。工作區既有 `⌘⇧/` 說明不等同系統清單；本次沒有宣稱已加入原生清單。

依 [Safari 回歸清單 K01–K03](./ipad-safari-checklist.md#外接鍵盤與觸控板ip07) 在實機直／橫向補驗，記錄被系統攔截的按鍵與觸控板行為。IP07 保留待實機。
