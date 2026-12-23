# iPad 本機草稿續傳

2026-11-14：使用者回報一直停在本機草稿。已重現並修正「連線失敗後未恢復自動儲存」的路徑；沒有操作真人草稿或清除瀏覽器儲存。

## 原因與修正

原本 savePost 遇到網路錯誤就設定 saveError，自動儲存 effect 看到它會停止；online 只更新提示，回到 Safari 也沒有續傳入口。隔離 WebKit iPad 測試先讓 save fetch 真正失敗，再恢復可連線；修正前 10 秒內伺服器仍未收到更新。

現在透過 [use-save-reconnect.ts](../../src/components/cms/use-save-reconnect.ts) 喚醒已核准的原請求：

- 只允許合法、屬於目前筆記的 pending receipt；透過原 requestId、原 revision、原正文與 frontmatter 重送，沿用伺服器的去重與衝突核對，不重新建立請求來繞過衝突。
- online、pageshow、回到可見頁面及 focus 時可立即核對；Wi-Fi／VPN 恢復未發 online 時，前景以 3、10、30 秒退避，之後維持 30 秒上限。背景不排重試 timer，已有儲存時不重疊送出。
- 先確認原請求，再沿用原有自動儲存流程送等待期間的新編輯；伺服器有效確認前不標示儲存成功、不刪除草稿。
- 本分頁自動還原的合法 pending receipt 可先核對原請求；其他保留草稿仍走既有選擇／套用流程，未來版本的紀錄不猜測重送。
- 連線失敗與等待逾時可恢復；HTTP 拒絕、409、JSON／確認格式錯誤、未知格式、本機草稿保存逾時維持停止與人工處理。衝突／合併／復原模式、已刪筆記或載入另一頁時不自動續傳。

沒有變更草稿格式、清除 IndexedDB 或將舊草稿直接覆蓋進伺服器。[pending-note-save.ts](../../src/components/cms/pending-note-save.ts) 仍要求回傳相符識別碼及有效的筆記／revision。

## 驗證

```sh
rtk npm run notes:build
rtk proxy env IPAD_CHECK=save node scripts/verify/verify-notes-ipad.mjs
rtk proxy node scripts/verify/verify-notes-ipad.mjs
rtk proxy node scripts/verify/verify-notes-save-state.mjs
rtk proxy npx vitest run src/components/cms/pending-note-save.test.ts src/components/cms/save-state.test.ts src/components/cms/note-drafts.test.ts
rtk npx astro check
```

WebKit iPad Pro 11 直／橫向用隔離私人筆記，僅攔截 save route 製造真正 fetch 失敗，其餘服務讀取照常。確認：

1. 失敗時伺服器不變、最新內容和 pending receipt 留在 IndexedDB。
2. 恢復連線自動重送相同 requestId 與原正文；較新編輯在原請求確認後另行儲存。
3. pageshow、背景／前景、無 online 事件的退避均可恢復；隱藏時沒有重試要求。
4. 重載後第一筆核對仍是持久化的原 requestId；完整新內容最後送達。
5. 伺服器已有其他修改時呈現衝突，停止自動重試，雙方正文與未知 frontmatter 保留。
6. 停用 randomUUID，實際走既有 getRandomValues UUID fallback，覆蓋私網 HTTP 的識別碼路徑。

23 個儲存／草稿單元測試，以及既有 Chromium／Firefox save-state 的確認遺失、建立／重載、逾時、無效確認、最新編輯、明確重試與本機儲存失敗標示回歸通過。WebKit 的生命週期與網路狀態以事件模擬，不代表已操作實體 iPad 鎖定螢幕或真正 BFCache。

本輪完整 verify:ipad 亦通過直／橫向、鍵盤／選字／拖曳／多選／圖片、Split View 507／678／1024px 與慢速開頁；notes build、修改檔 Biome、diff check 及 Astro check 通過（0 errors、0 warnings、18 hints）。

實機依 [Safari 清單 C10](./ipad-safari-checklist.md#核心操作) 驗證：暫時斷線後繼續輸入、恢復網路、切 App／鎖定再回來，並在 Mac 核對文字已落盤。若顯示另一種錯誤，保留草稿與錯誤文字，不能以清除瀏覽資料作為修復。
