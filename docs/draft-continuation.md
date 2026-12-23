# 安全接續本機草稿（INC06）

同一分頁重整／重開後，若能證明草稿所有權，且本機與 server 修改不重疊，現在會自動接續。檔案仍是唯一權威正文；IndexedDB 只保存未確認內容與復原備份，不形成另一套寫入來源。

## 續作順序

1. 取得分頁所有權。支援 Web Locks 的瀏覽器使用文件生命週期的獨佔鎖，配合 IndexedDB 的 owner 紀錄；只有先前已採用此鎖的 namespace，才可以獨佔鎖證明舊 writer 已退出。舊版 namespace 仍需一次性的 `pagehide` 交接，不能只看 sessionStorage 裡的 ID。鎖仍被另一頁持有時，一律建立新 namespace。BFCache 頁面不釋放鎖；沒有時間到期或 heartbeat 接管。
2. 有待確認儲存時，先重試持久保存的原 requestId 與原內容。已知未寫入的 revision rejection 才能解除原請求，進入合併；結果不明、舊結果已被後續版本取代或格式未知時保留草稿，交由版本比較處理。
3. 原請求確認後仍讀取 server 最新頁面，避免把重試得到的版本當成之後永遠沒人改過。較新的本機輸入會另行保存，再沿用正常 revision 檢查與同步流程。
4. 沒有待確認請求且草稿基準較舊時，以穩定 page ID 重讀 server。只接受完整且相符的 base，沿用 raw source 三方合併與完整 MDX 驗證，保留未知 frontmatter 和不支援的 MDX。
5. 先建立獨立復原備份，再以 IndexedDB transaction 的 compare-and-swap 更新原草稿。只有可靠保存成功且選取、輸入與儲存狀態未變時才套用；合併稿已可靠保存並載入後才移除這份暫時備份。取消、競態或失敗會留下備份與原內容，不能讓記憶體 fallback 授權自動續作。

同段衝突、缺基準、其他／無法證明所有權的分頁、保留副本、手動合併提案、私人另存紀錄、未知請求格式、鎖定、回收與跨工作區變更都不自動接管。仍提供既有還原、版本比較與另存入口。新分頁或 browser restart 若沒有可證明的所有權，維持手動選取，不能為了減少提示而猜測草稿屬於誰。

一般 SSE、重連 hello、online、pageshow、focus 與回到 visible 都會觸發核對。這些事件只負責重新核對，不略過原請求、revision 或持久保存。清理只針對目前 owner 中已確認且內容相符的草稿，其他 writer 的相同內容不因此被刪除。

實作依據：`src/components/cms/draft-session.ts:13`、`:34`（所有權）、`src/components/cms/note-draft-resume.ts:9`、`:41`（資格／持久保存）、`src/components/cms/note-drafts.ts:253`（transaction CAS）、`src/components/cms/pending-note-save.ts:108`（確認核對），以及 `src/components/cms/CmsApp.tsx:4365`／`:3969`（還原與儲存）。正常儲存等待、檢查點、fsync 與收據語意沒有縮減。

## 驗收

```bash
rtk proxy npx --yes --package=node@24 -c 'rtk npm run notes:build'
rtk proxy npx --yes --package=node@24 -c 'rtk proxy node scripts/verify/verify-notes-draft-resume.mjs'
rtk proxy npx --yes --package=node@24 -c 'rtk proxy node scripts/verify/verify-notes-save-state.mjs'
rtk proxy npx --yes --package=node@24 -c 'rtk proxy node scripts/verify/verify-notes-local-drafts.mjs'
```

只使用暫存工作區、合成來源與 Chromium／Firefox。直接建立的草稿 fixture 用來穩定重現 crash-before-send、舊格式與未確認收據；另外以真實來源編輯器、失敗傳輸與另一連線修改，驗證回前景時原 UUID 先核對、非重疊內容再合併。Web Locks 與複製 sessionStorage 的雙分頁測試使用實際瀏覽器鎖；server 重啟沿用原 fixture、port、資產與磁碟收據。visibility／online 事件為功能模擬，沒有宣稱已驗證實機休眠、原生背景節流或 iPad。

Chromium／Firefox 的新續作、save-state、local-drafts 驗收均通過；型別檢查 0 errors／0 warnings（18 hints）、修改檔 Biome 與 notes build 通過。完整 Vitest 最後一輪 1,080/1,081 通過，既有 Git worker HTTP 測試逾時；該檔獨立重跑 29 tests 通過，未放寬限制或修改 Git 實作。重啟 harness 單獨 4 tests 通過。未修改真人筆記、使用付費模型或部署。
